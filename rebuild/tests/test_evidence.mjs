// What the page tells people about the model and its parts: the standing statements, search, the service-manual
// entries shown for a part, copied links and details, and which measurements a part's details come from.
import './test_setup.mjs';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {parseServiceCatalog} from '../viewer/service-catalog.mjs';
import {partSearchText, copyTarget, assemblySearchEntries, serviceSearchEntries, serviceEntriesForPart, serviceFields, validateServiceCatalog,
  resolvePartDetails, formatDimensions, formatPartDetails, detailPrecision, partExplanations} from '../viewer/part-information.mjs';
import {parseMasterList} from '../viewer/app-master-list.mjs';
import {PARTS, checksInPart} from '../../publish/walkthrough/parts.mjs';
import {pageHtml} from './kit_files.mjs';

const release = JSON.parse(readFileSync('config/release.json')), config = JSON.parse(readFileSync('config/model.json', 'utf8'));
const model = globalThis.portableTapePlayerData.model.meta, page = pageHtml();

// The statement of what the model is, and the notice that the serial number is made up, each appear once.
assert.deepEqual(model.fictional_serial, {value: '12345', fictional: true, part_id: 'BAT-001'}, 'the serial marking on the model is the made-up one, on the battery case');
const count = (text, needle) => text.split(needle).length - 1;
for (const [name, text] of [['README.md', readFileSync('../README.md', 'utf8')], ['the page', page]]) {
  assert.equal(count(text, release.statement), 1, name + ' says once what the model is');
  assert.equal(count(text, release.serialNotice), 1, name + ' says once that the serial number is made up');
}

// Search text: every part is found by its ID and by its name.
for (const part of model.parts) { const text = partSearchText(part); assert(text.includes(part.id) && text.includes(part.name), part.id + ' is found by its ID and its name'); }
assert.equal(partSearchText({id: 'NEW-001', name: 'New detail', group: 'Ungrouped'}), 'NEW-001 New detail Ungrouped', 'a part is searched by ID, name and group');

// "Copy link" gives a public link only from a public address; from this computer it gives the part ID, never a private address.
for (const url of ['file:///example/model.html?private=1#part=OLD', 'http://127.0.0.1:8784/model/?private=1', 'http://localhost/', 'http://[::1]/', 'http://preview.localhost/'])
  assert.deepEqual(copyTarget('BAT-001', new URL(url)), {kind: 'id', label: 'Copy part ID', text: 'BAT-001'}, 'from ' + new URL(url).host + ' only the part ID is offered for copying');
assert.deepEqual(copyTarget('BAT-001', new URL('https://example.org/model/?private=1#old')), {kind: 'link', label: 'Copy part link', text: 'https://example.org/model/#part=BAT-001'}, 'a public link carries the part and drops the rest of the address');
assert(page.includes('id="copyFallback" readonly'), 'the page has a read-only box to copy from when the browser refuses the clipboard');

// The workflows that would run on GitHub: the page is published only by hand, and each action is named by a commit.
const pages = readFileSync('../publish/github/pages.yml', 'utf8'), validate = readFileSync('../publish/github/validate.yml', 'utf8');
assert(pages.includes('workflow_dispatch:') && !/\n\s+push:/.test(pages), 'the Pages workflow starts only when a person starts it');
const chromium = validate.split(/\n  chromium:\r?\n/)[1]?.split(/\n  \S/)[0] ?? '';
// All three software jobs are mandatory. A release PR may have a release
// source or target. Push filters alone cannot identify those PRs.
assert.match(validate, /^on:\n  pull_request:\n  push:\n    branches: \[main, 'release\/\*\*'\]\npermissions:/m);
const software = validate.split('\n  software:\n')[1].split('\n  chromium:\n')[0];
assert.match(software, /^        os: \[ubuntu-24.04, macos-15, windows-2025\]$/m);
assert.doesNotMatch(software, /^    if:/m);
assert.match(software, /^      - run: npm run test:fast$/m);
const quick = validate.split('\n  quick-visit:\n')[1];
assert(quick && !quick.includes('matrix:'));
assert.match(quick, /^        run: node publish\/walkthrough\/run\.mjs --file --only=quickVisit$/m);
assert.match(quick, /^          name: quick-visit-results$/m);
assert.match(quick, /^          path: rebuild\/build\/walkthrough\/summary\.json$/m);
const condition = body => body.match(/^    if: (.+)$/m)?.[1];
assert.equal(condition(chromium), "github.event_name == 'push' || startsWith(github.head_ref, 'release/') || startsWith(github.base_ref, 'release/')");
assert.equal(condition(quick), "github.event_name == 'pull_request' && !startsWith(github.head_ref, 'release/') && !startsWith(github.base_ref, 'release/')");
for (const job of [quick, chromium]) {
  assert.match(job,/^      - run: npm ci$/m);
  assert(job.includes('--use-angle=swiftshader'));
}
assert.equal(PARTS.length, 7, 'seven Chromium jobs per mode');
assert(PARTS.every(part => part.length), 'every job must have checks');
assert.match(chromium, /^    timeout-minutes: 30$/m);
assert.match(chromium, /fail-fast: false/, 'every Chromium job must run even if another fails');
assert.match(chromium, /^\s+source: \[disk, hosted\]$/m, 'both modes run');
assert.match(chromium, new RegExp('^\\s+part: \\[' + PARTS.map((_, i) => i + 1).join(', ') + '\\]$', 'm'), 'each mode runs every part once');
assert.deepEqual([...chromium.matchAll(/- source: (\w+)\s+flag: (--\w+)/g)].map(m => m.slice(1)),
  [['disk', '--file'], ['hosted', '--hosted']], 'each mode has its own flag');
assert(chromium.includes('name: chromium (${{ matrix.source }} ${{ matrix.part }})'), 'the jobs have distinct names');
assert(chromium.includes('name: chromium-${{ matrix.source }}-${{ matrix.part }}-results'), 'the reports have distinct names');
assert(chromium.split('\n').some(line => line.trim() === 'run: node publish/walkthrough/run.mjs ${{ matrix.flag }} --part=${{ matrix.part }}'),
  'each Chromium job runs one whole part with no other filter');
// Together the parts run every walkthrough check once. A check no part names runs in the last part.
const walkthroughChecks = [...readFileSync('../publish/walkthrough/run.mjs', 'utf8').matchAll(/^  async '?([\w-]+)'?\(url/gm)].map(m => m[1]);
assert.equal(walkthroughChecks.length, 39, 'review coverage when adding or removing a check');
assert.deepEqual(PARTS.flat().sort(), [...walkthroughChecks].sort(), 'assign every walkthrough check explicitly and exactly once');
const visitorChecks = ['quickVisit','demonstrations','viewLinks','displayCycle','evidenceFilters',
  'studio','rearScrew','headAndSockets','readout','localAudio','delayedViews'];
for (const name of visitorChecks) {
  assert.equal(walkthroughChecks.filter(check => check === name).length, 1, name + ' must exist exactly once');
  assert.equal(PARTS.flat().filter(check => check === name).length, 1, name + ' must have an explicit job');
}
assert(PARTS[3].includes('rows'), 'the rows check moved from disk part 2 to part 4');
const where = readFileSync('../publish/walkthrough/run.mjs', 'utf8').match(/^const WHERE = (.*);$/m)?.[1];
assert(where, 'the protocol restrictions are declared');
const restricted = [...where.matchAll(/'?([\w-]+)'?\s*:\s*\[\s*'hosted'\s*\]/g)].map(m => m[1]).sort();
assert.deepEqual(restricted, ['cassetteLoad', 'delayedViews', 'missing-file', 'missing-model']);
assert.equal((where.match(/:/g) || []).length, restricted.length, 'review changed mode restrictions');
for (const mode of ['file', 'hosted']) {
  const applicable = name => mode === 'hosted' || !restricted.includes(name);
  const jobs = PARTS.flatMap((_, index) => checksInPart(walkthroughChecks, index + 1).filter(applicable));
  assert.deepEqual(jobs.sort(), [...new Set(walkthroughChecks.filter(applicable))].sort(),
    'run every applicable ' + mode + ' check exactly once');
}

for (const names of [walkthroughChecks, [...walkthroughChecks, 'later']])
  assert.deepEqual(PARTS.flatMap((_, i) => checksInPart(names, i + 1)).sort(), [...names].sort(), 'each check runs in exactly one part');
assert(checksInPart([...walkthroughChecks, 'later'], PARTS.length).includes('later'), 'a check no part names runs in the last part');
assert.throws(() => checksInPart(walkthroughChecks.filter(name => name !== PARTS[0][0]), 1), /no such check/, 'a part cannot name a check that is gone');
for (const [name, text] of [['pages.yml', pages], ['validate.yml', validate]]) {
  const uses = [...text.matchAll(/^\s*(?:-\s+)?uses:\s*(\S+)/gm)].map(m => m[1]);
  assert(uses.length > 0, name + ' uses actions');
  for (const action of uses) assert.match(action, /^[\w.-]+\/[\w.-]+@[0-9a-f]{40}$/, name + ' must name ' + action + ' by a full commit ID, not a tag someone can move');
  assert.equal(count(text, 'persist-credentials: false'), uses.filter(a => a.startsWith('actions/checkout@')).length, name + ': every checkout leaves no access token in the working copy');
}

// Searching for the motor by name, type, reference or Sony's number finds the motor assembly.
for (const query of ['motor', 'MNF-1600B', 'M1', '8-835-008-11']) assert.equal(assemblySearchEntries(config.inspectionContexts, query)[0][0], 'motorAssembly', 'searching "' + query + '" finds the motor assembly');
const motor = config.inspectionContexts.motorAssembly;
assert.equal(motor.partIds.length, 31, 'the motor assembly has 31 parts'); assert.equal(new Set(motor.partIds).size, 31, 'no motor part is listed twice');
for (const id of motor.partIds) assert(model.parts.some(p => p.id === id), id + ' of the motor assembly is a part of the model');
assert(!motor.partIds.includes('MTR-006') && !motor.partIds.includes('MTR-050'), 'the motor pulley and the motor mount are not inside the motor Sony sells');

// The service-manual list: sound, and each entry finds the right model parts.
const catalog = parseServiceCatalog(readFileSync('../edit/service-manual-parts.csv', 'utf8')), registry = JSON.parse(readFileSync('config/part-ids.json', 'utf8')).records.map(r => r.id);
validateServiceCatalog(catalog, registry);
const motorEntry = serviceSearchEntries(catalog, '8-835-008-11');
assert.equal(motorEntry.length, 1, 'Sony\'s motor number finds one entry');
assert.deepEqual([motorEntry[0].refNo, motorEntry[0].schematicRefNo], ['M1', 'M901'], 'the motor entry carries both its exploded-view and its schematic reference');
assert.deepEqual(motorEntry[0].partIds.slice().sort(), motor.partIds.slice().sort(), 'the motor entry names the motor assembly\'s parts');
assert.deepEqual(serviceSearchEntries(catalog, 'M901'), motorEntry, 'the schematic reference finds the same entry');
const stopEntry = serviceSearchEntries(catalog, '3-568-726-00');
assert.equal(stopEntry.length, 1, 'the STOP/EJECT button\'s number finds one entry');
assert.deepEqual(stopEntry[0].partIds, ['CTL-04'], 'the STOP/EJECT button entry names the button');
assert.deepEqual(serviceFields(stopEntry[0]).slice(0, 3), [['Ref. No.', 'Not listed'], ['Part No.', '3-568-726-00'], ['Description', 'Button, STOP/EJECT']], 'an entry with no reference number says so');
assert.equal(serviceSearchEntries(catalog, '1-552-849-00')[0].partIds.length, 10, 'the first switch entry names its 10 parts');
assert(!serviceSearchEntries(catalog, '1-552-849-00')[0].partIds.includes('CTL-08'), 'the tone switch grip is not part of the first switch entry');
assert.equal(serviceSearchEntries(catalog, '1-553-086-00')[0].partIds.length, 11, 'the second switch entry names its 11 parts');
assert.equal(serviceSearchEntries(catalog, '3-480-135-00').length, 0, 'the belt number the manual prints by mistake finds nothing');
assert(serviceSearchEntries(catalog, '3-480-136-00').some(e => e.partIds.includes('BLT-001')), 'the corrected belt number finds the main belt');
assert(catalog.some(e => e.refNo === 'C102' && e.variant === 'former' && !e.partIds.length), 'C102 of the earlier model is listed and has no model part');
assert(catalog.some(e => e.refNo === 'C102' && e.variant === 'new' && e.partIds.includes('CAP-102')), 'C102 of this model is linked to its capacitor');
assert(serviceEntriesForPart(catalog, 'MTR-031').includes(motorEntry[0]), 'a part inside the motor shows the motor\'s entry');
assert.equal(serviceEntriesForPart(catalog, 'PRT-000001').length, 0, 'a part no entry names shows none');
assert.throws(() => validateServiceCatalog([...catalog, catalog[0]], registry), /duplicate service catalog ID/, 'the same catalogue ID twice is refused');
assert.throws(() => validateServiceCatalog([{...catalog[0], partIds: ['UNKNOWN-001']}], registry), /unissued model ID/, 'an entry naming a part ID that was never issued is refused');

// A part's details come from the measurements of the state on screen: the exterior version, or the cassette chosen.
// The made-up measurements all differ, so a wrong source shows.
const exterior = {default: 'later', versions: ['later', 'intermediate', 'early']};
const shared = {id: 'SHARED', name: 'SHARED • Shared', meshes: [{}]};
const baseCombined = {id: 'BASE', name: 'Base', meshes: [{}, {versions: ['later', 'intermediate']}]};
const altCombined = {id: 'ALT', name: 'Alternate', meshes: [{}, {versions: ['later']}]};
const cassette = {id: 'TAPE', name: 'TAPE • Cassette', is_cassette: true, meshes: [{}]};
const meta = {exterior, alternatives: {cassette: {parts: [cassette]}}};
const rec = n => ({size_mm: [n + .111, n + 10.222, n + 20.333]});
const measured = {parts: {SHARED: rec(11), BASE: rec(41), ALT: rec(71), TAPE: rec(101)},
  exterior: {early: {BASE: rec(131), ALT: rec(999)}, intermediate: {BASE: rec(999), ALT: rec(161)}}, cassette_detailed: {TAPE: rec(191)}};
const rows = [['SHARED', ''], ['BASE', 'later+intermediate'], ['BASE', 'early'], ['ALT', 'later'], ['ALT', 'intermediate+early'], ['TAPE', 'original'], ['TAPE', 'detailed']].map(([part_id, variant], i) => ({part_id, variant, confirmation_level: String(i)}));
const levels = rows.map((r, i) => 'Meaning ' + i);
for (const [part, version, choice, record, variant] of [
  ...exterior.versions.map(v => [shared, v, 'original', measured.parts.SHARED, '']),
  [baseCombined, 'intermediate', 'original', measured.parts.BASE, 'later+intermediate'],
  [baseCombined, 'early', 'original', measured.exterior.early.BASE, 'early'],
  [altCombined, 'early', 'original', measured.exterior.intermediate.ALT, 'intermediate+early'],
  [cassette, 'early', 'original', measured.parts.TAPE, 'original'],
  [cassette, 'later', 'refined', measured.cassette_detailed.TAPE, 'detailed'],
  [cassette, 'early', 'detailed', measured.cassette_detailed.TAPE, 'detailed'],
  [shared, 'unsupported', 'bad', measured.parts.SHARED, ''],
]) {
  const where = part.id + ' shown as ' + version + ' with the ' + choice + ' cassette';
  const details = resolvePartDetails({part, meta, measured, rows, levels, exterior: version, cassette: choice});
  assert.equal(details.record, record, where + ' takes its sizes from the measurements of that state');
  assert.equal(details.variant, variant, where + ' is the "' + variant + '" state');
  assert.equal(details.confirmation, rows.find(r => r.part_id === part.id && r.variant === variant), where + ' shows the level of its own row');
  assert.deepEqual(details.dimensions, [record.size_mm[0], record.size_mm[2], record.size_mm[1]], where + ' gives width, depth, height in the page\'s order');
  assert.equal(formatDimensions(details), `X ${record.size_mm[0].toFixed(1)} × Y ${record.size_mm[2].toFixed(1)} × Z ${record.size_mm[1].toFixed(1)} mm`, where + ' shows sizes to a tenth of a millimetre');
  assert(detailPrecision(details).includes(String(record.size_mm[0])), where + ' can show the size in full');
  const text = formatPartDetails(details, [], copyTarget(part.id, new URL('https://example.org/demo/?private=1')));
  assert(text.includes('Service mapping: Unknown'), where + ': copied details say when no service entry is known');
  assert(text.includes('stopped model, lid closed, cassette seated'), where + ': copied details say what state the sizes are for');
  assert(!text.includes('private=1'), where + ': copied details drop the private part of the address');
  if (part.is_cassette) assert(text.includes('does not restore cassette choice'), where + ': copied details say a link does not bring back the cassette choice');
}
// Measurements that are missing or malformed give "Dimensions unavailable", never a wrong number.
for (const bad of [undefined, {}, {size_mm: [1, 2]}, {size_mm: [1, '2', 3]}, {size_mm: [NaN, 2, 3]}, {size_mm: [-1, 2, 3]}]) {
  const d = resolvePartDetails({part: altCombined, meta, measured: {...measured, exterior: {intermediate: {ALT: bad}}}, rows, levels, exterior: 'early', cassette: 'original'});
  const what = 'a part whose measurement is ' + JSON.stringify(bad);
  assert.equal(d.record, bad, what + ' keeps the record as it is'); assert.equal(d.dimensions, null, what + ' has no sizes');
  assert.equal(d.confirmation, rows[4], what + ' still shows its level'); assert.equal(formatDimensions(d), 'Dimensions unavailable', what + ' says its sizes are unavailable');
}
// The same on the real model and its real list, for a belt, a lid with lettering and a cassette part.
const real = globalThis.portableTapePlayerData.model, realRows = parseMasterList(readFileSync('../view/master-parts.csv', 'utf8'));
for (const id of ['BLT-001', 'EXT-030', 'MEDIA-001']) for (const version of exterior.versions) for (const choice of ['original', 'refined']) {
  const d = resolvePartDetails({part: real.meta.parts.find(p => p.id === id), meta: real.meta, measured: real.measured, rows: realRows, exterior: version, cassette: choice});
  assert(d.dimensions && d.confirmation, id + ' has sizes and a level as ' + version + ' with the ' + choice + ' cassette');
  if (id === 'BLT-001') assert.equal(formatDimensions(d), 'X 66.7 × Y 19.3 × Z 4.5 mm', 'the main belt\'s size on the shipped model');
}

// The plain-words explanations and the photo requests in About name parts the model has.
assert.deepEqual(Object.keys(partExplanations), ['MTR-001', 'MEC-011', 'BAY-052', 'BAY-061', 'BAY-060'], 'five parts carry a plain-words explanation');
for (const id of Object.keys(partExplanations)) assert(model.parts.some(p => p.id === id), id + ', which has an explanation, is a part of the model');
const requests = [...page.matchAll(/<details class="photo-request">([\s\S]*?)<\/details>/g)].map(m => m[1]);
assert.equal(requests.length, 4, 'About asks for four photographs');
for (const id of requests.flatMap(text => text.match(/\b[A-Z]{2,5}-\d{3}\b/g) || [])) assert(model.parts.some(p => p.id === id), 'the photo request names ' + id + ', which must be a part of the model');
console.log('Public information: statements, search, service entries, copied links and details, and measurement sources behave as specified');
