// view/master-parts.csv lists every modelled part (each cassette part once per cassette), every piece still
// to make, and every Sony entry that is not in this unit or not part of the player, with the model's own
// sizes and each part's level.
import './test_setup.mjs';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import path from 'node:path';
import {VIEW, serviceCatalog, json, repositoryProblem} from '../tools/integrity.mjs';
import {parseCsv} from '../viewer/service-catalog.mjs';
import {readView} from '../tools/compare.mjs';
import {assess, confirmation, masterCsv, MASTER_COLUMNS, resultsRecord, targetsMarkdown} from '../tools/confirmation.mjs';
import {comparisonTargets, runChecks, targetProblems} from '../tools/targets.mjs';
import {exteriorStates} from '../viewer/exterior.mjs';

assert.equal(repositoryProblem('https://github.com/example/project'), null);
for (const bad of ['example/.', 'example/..', '../project']) assert(repositoryProblem('https://github.com/' + bad));
const text = readFileSync(path.join(VIEW, 'master-parts.csv'), 'utf8'), [header, ...lines] = parseCsv(text);
const rows = lines.map(r => Object.fromEntries(header.map((name, i) => [name, r[i]])));
assert.deepEqual(header, MASTER_COLUMNS);
assert(header.includes('level_notes') && header.includes('feature_levels') && header.includes('targets'));
// The inventory columns: what each part is, where it is stored, and the model's own sizes.
for (const column of ['part_id', 'name', 'group', 'category', 'geometry_file', 'manual_part_no', 'manual_ref_no', 'manual_catalog_id', 'model_width_mm', 'model_depth_mm', 'model_height_mm',
  'model_longest_length_mm', 'model_volume_mm3', 'closed_solid', 'why_not_closed', 'blender_objects', 'vertices', 'faces', 'moves', 'expected_shells', 'observed_shells']) assert(header.includes(column), column);
assert.equal(new Set(rows.map(r => r.row_id)).size, rows.length, 'row ids are unique');

const view = await readView(VIEW), catalog = await serviceCatalog(), modelled = rows.filter(r => r.status === 'modelled');
for (const part of view.meta.parts) {
  const mine = modelled.filter(r => r.part_id === part.id);
  if (part.is_cassette) assert.deepEqual(mine.map(r => r.variant).sort(), ['detailed', 'original'], part.id + ' has a row for each cassette');
  else {
    // A part whose lettering differs between exterior versions has a row for each distinct state; every other part has one row.
    const states = exteriorStates(part, view.meta.exterior);
    if (states.length) { assert.deepEqual(mine.map(r => r.variant), states.map(s => s.name), part.id + ' has a row for each exterior state'); assert(mine.every(r => r.row_id === part.id + '/' + r.variant)); }
    else { assert.equal(mine.length, 1, part.id); assert.equal(mine[0].row_id, part.id); assert.equal(mine[0].variant, ''); }
  }
  for (const r of mine) { assert(Number(r.model_width_mm) > 0 && Number(r.vertices) > 0, r.row_id + ' has its sizes'); assert(Number(r.confirmation_level) >= 1); assert.match(r.features_confirmed, /^\d+ of \d+$/); }
}
assert.equal(modelled.length, view.meta.parts.reduce((n, p) => n + (p.is_cassette ? 2 : Math.max(1, exteriorStates(p, view.meta.exterior).length)), 0));
assert.deepEqual([...new Set(rows.map(r => r.status))].filter(s => !['modelled', 'to make', 'not in this unit', 'not part of the player'].includes(s)), [], 'every row has one of the four statuses');
for (const r of modelled) assert.match(r.piece, /^P-\d{4,}$/, r.row_id + ' carries its piece of the ledger');
// Every Sony entry without a model part is accounted for: a row of its own when it is no piece of this player, otherwise named by a piece still to make.
const ids = new Set(view.meta.parts.map(p => p.id)), toMake = rows.filter(r => r.status === 'to make'), named = new Set(toMake.map(r => r.manual_catalog_id));
for (const e of catalog.filter(e => !e.partIds.some(id => ids.has(id)))) {
  const own = rows.find(r => r.row_id === 'manual/' + e.id);
  assert(own ? own.status.startsWith('not ') : named.has(e.id), e.id + ' (' + e.description + ', ' + e.variant + ') must be a "not" row or be named by a piece still to make');
}
for (const r of rows.filter(r => r.status.startsWith('not '))) { assert.equal(r.confirmation_level, '', r.row_id + ' is no piece of this player, so it has no level'); assert.equal(r.model_width_mm, ''); }
for (const r of toMake) { assert.equal(r.confirmation_level, '0', r.row_id); assert.match(r.row_id, /^P-\d{4,}$/); assert(r.name && r.basis, r.row_id + ' says what it is and what it is known from'); }
// The files in view/ are exactly what the current lists and model give.
const {version, exteriors} = await json('config/release.json'), again = await confirmation(view, version);
for (const [name, content] of Object.entries(again.files)) assert.equal(readFileSync(path.join(VIEW, name), 'utf8'), content, 'view/' + name + ' matches the lists in edit/');
const targets = comparisonTargets(again.targetFile);
for (const t of targets.filter(t => t.parts?.includes('BAY-052'))) assert(rows.find(r => r.row_id === 'BAY-052').targets.includes(t.id + ' ('), t.id);

// Stage a correction and two inputs in memory. Only their reference sections should change.
const source = {id:'fixture.pitch', role:'source', class:'designed', unit:'mm', value:1.2, parts:['BAY-052'], basis:'Example pitch'};
const plan = {...source, id:'planned.fixture.pitch', role:'planned', value:1.3, error:0.07, need:0.02, basis:'Revision of fixture.pitch'};
const group = {id:'fixture.head', role:'source', class:'standard', unit:'mm', parts:['MEDIA-001'], variant:'detailed',
  value:{diameter:2.8, height:0.85}, tol:.05, spec:{recess:'cross'}, basis:'Example head'};
const targetFile = {...again.targetFile, targets:[...targets, source, plan, group]};
assert.deepEqual(targetProblems(targetFile, [...ids]), []);
assert.deepEqual(comparisonTargets(targetFile), targets);
const checks = runChecks(targetFile, view.measured, view.meta), levels = assess({...again, targetFile, checks});
assert.deepEqual(checks, again.checks);
assert.deepEqual(levels, again.levels);
assert.deepEqual(resultsRecord({...again, targetFile, checks, levels, version}), resultsRecord({...again, version}));
assert.equal(masterCsv(again.rows, levels, targetFile, checks), text, 'neither role appears in the master list');
const markdown = targetsMarkdown(targetFile, checks, version, exteriors), sections = markdown.split(/^## /m);
const section = name => sections.find(s => s.startsWith(name)) || '';
assert(markdown.includes('Of ' + targets.length + ' targets,'));
assert(section('Targets').includes('capstan.diameter'));
assert.doesNotMatch(section('Targets'), /fixture\./);
assert(!section('Active sources').includes(plan.id));
assert.match(section('Active sources'), /^Active sources \(2\)/);
assert.match(section('Planned'), /^Planned \(1\)/);
for (const field of [source.id, source.basis, group.id, group.basis, 'mm', 'diameter', '2.8', 'height', '0.85', '± 0.05', 'recess', 'cross'])
  assert(section('Active sources').includes(field), 'Active sources should show ' + field);
for (const field of [plan.id, plan.basis, 'BAY-052', 'mm', '1.3', '0.07', '0.02'])
  assert(section('Planned').includes(field), 'Planned should show ' + field);
assert.doesNotMatch(section('Active sources') + section('Planned'), /\[object Object\]|\| no check \|/);

// A measured comparison for one cassette must not appear as unchecked on the other.
const detail = {id:'fixture.width', unit:'mm', class:'designed', basis:'Example width', variant:'detailed',
  measure:{size_of:'MEDIA-001', along:'width'}, value:view.measured.cassette_detailed['MEDIA-001'].size_mm[0], tol:0};
const variantFile = {...targetFile, targets:[...targetFile.targets, detail]};
const variants = parseCsv(masterCsv(again.rows, levels, variantFile, runChecks(variantFile, view.measured, view.meta)));
const about = variant => variants.find(r => r[0] === 'MEDIA-001/' + variant)[header.indexOf('targets')];
assert(about('detailed').includes('fixture.width (pass)'));
assert(!about('original').includes('fixture.width'));
console.log('Master list:', modelled.length, 'modelled rows,', toMake.length, 'to make,', rows.length - modelled.length - toMake.length, 'Sony entries that are no piece of this player; the files in view/ match the lists in edit/');
