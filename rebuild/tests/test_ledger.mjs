// The parts ledger (edit/parts-ledger.csv), its five rules, and the rows it gives the master list.
// Every list here is made up for the test.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {parseLedger, ledgerProblems, listRows, LEDGER_COLUMNS} from '../tools/confirmation.mjs';
import {parseServiceCatalog} from '../viewer/service-catalog.mjs';
import {rowDetails, summaryLine} from '../viewer/app-master-list.mjs';

const catalog = parseServiceCatalog([
  'catalog_id,ref_no,part_no,description,model,category,printed_pages,model_part_ids,schematic_ref,viewer_context',
  'SVC-0001,,3-000-001-00,"Lever, play",both,mechanical,19,LEV-001,,',
  'SVC-0002,,,"Precision, P1.4 x 2 (type 3)",both,fastener,,SCR-001,,',
  'SVC-0003,,,"Precision, P1.4 x 3 (type 1)",both,fastener,,,,',
  'SVC-0004,,1-000-004-00,"Capacitor, 10 uF",former,capacitor,23,,,',
  'SVC-0005,,,Shield paper,conditional repair,service bulletin,,,,',
  'SVC-0006,,3-000-006-00,Warranty card,both,accessory / packing,24,,,',
].join('\n') + '\n');
const parts = ['LEV-001', 'SCR-001', 'SCR-002'];
const ledger = (...lines) => parseLedger([LEDGER_COLUMNS.join(','), ...lines].join('\n') + '\n');
// piece, part_ids, name, sony_entry, sony_view, sits_on, shape_from, basis, note
const SOUND = ['P-0001,LEV-001,,,6-2 B3,,,,', 'P-0002,SCR-001,,,6-2 C1,holds LEV-001 to the chassis,,,', 'P-0003,SCR-002,,,,,,model only,no Sony callout here',
  'P-0004,,"Screw, P1.4 x 3",SVC-0003,6-2 C2,holds LEV-001,,Sony view 6-2 C2,'];
const problems = (...lines) => ledgerProblems(ledger(...lines), catalog, parts);
const one = (lines, pattern, why) => { const found = problems(...lines); assert.equal(found.filter(p => pattern.test(p)).length, 1, why + '; the problems found were: ' + JSON.stringify(found)); };

test('A ledger that agrees with the model and the service list breaks no rule', () => {
  assert.deepEqual(problems(...SOUND), [], 'every part has one row, every row is complete, every Sony entry of the player is accounted for');
});

test('Rule 1: every model part is in exactly one row', () => {
  one(SOUND.filter(l => !l.startsWith('P-0003')), /SCR-002 is in no row/, 'a model part without a row must be named');
  one([...SOUND, 'P-0005,SCR-001,,,,,,,'], /SCR-001 is in P-0002 and P-0005/, 'a part in two rows must be named with both rows');
});

test('Rule 2: every part a row names exists in the model', () => {
  one([...SOUND, 'P-0005,GHOST-001,,,,,,,'], /P-0005: GHOST-001 is not a part of the model/, 'a row naming a part the model lacks must be refused');
});

test('Rule 3: piece IDs are unique and written P-0001', () => {
  one([...SOUND, 'P-0004,,Washer,SVC-0003,,,,Sony view 6-2 C2,'], /P-0004: two rows share this piece ID/, 'a repeated piece ID must be refused');
  one([...SOUND, 'X1,,Washer,SVC-0003,,,,Sony view 6-2 C2,'], /X1: a piece ID is written P-0001/, 'a piece ID in another form must be refused');
});

test('Rule 4: a piece still to make has a name, a basis, and a Sony entry, a photograph or Sony\'s drawing', () => {
  one([...SOUND, 'P-0005,,,SVC-0003,,,,Sony view 6-2 C2,'], /P-0005: a piece still to make needs a name/, 'a nameless piece still to make must be refused');
  one([...SOUND, 'P-0005,,Washer,SVC-0003,,,,,'], /P-0005: a piece still to make needs a basis/, 'a piece still to make with no basis must be refused');
  one([...SOUND, 'P-0005,,Washer,SVC-9999,,,,Sony view 6-2 C2,'], /P-0005: SVC-9999 is not an entry/, 'a Sony entry the list does not have must be refused');
  one([...SOUND, 'P-0005,,Washer,,,,,model only,'], /P-0005: a piece still to make needs a Sony entry, a photograph, or Sony's drawing of it/, 'a piece known from nothing but the model must be refused');
  one([...SOUND, 'P-0005,,Washer,,,,,Sony view 6-2 C2,'], /P-0005: a piece known from Sony's drawing needs its view and grid cell in "sony_view"/, 'a piece resting on Sony\'s drawing must say where Sony draws it');
  assert.deepEqual(problems(...SOUND, 'P-0005,,Washer,,6-2 C2,,,Sony view 6-2 C2: drawn without a label,'), [], 'a piece Sony draws without a label is enough, given its view and cell');
  assert.deepEqual(problems(...SOUND, 'P-0005,,Foam pad,,,under the lid,,photo: one unit,'), [], 'a photograph is enough for a piece Sony does not list');
  one([...SOUND, 'P-0005,,Washer,SVC-0003,,,,a guess,'], /P-0005: its basis must begin with "Sony view"/, 'a basis must say what kind of source it is');
  one(['P-0001,LEV-001,Play lever,,,,,,', ...SOUND.slice(1)], /P-0001: a modelled piece takes its name from the model/, 'a modelled row must not repeat the model\'s name');
  one(['P-0001,LEV-001,,SVC-0001,,,,,', ...SOUND.slice(1)], /P-0001: a modelled piece takes its name from the model and its Sony entry from the service list/, 'a modelled row must not repeat the Sony link');
});

test('Rule 5: every Sony entry of the player is linked or named by a piece still to make', () => {
  const found = problems(...SOUND.slice(0, 3));
  assert.deepEqual(found.map(p => p.split(' (')[0]), ['service-manual-parts.csv: SVC-0003'], 'only the fastener nobody accounts for is a problem: the earlier model\'s capacitor, the service-bulletin paper and the warranty card are not pieces of this player');
});

test('The ledger is read whatever a spreadsheet did to it, and refuses what a spreadsheet would run', () => {
  const plain = [LEDGER_COLUMNS.join(','), ...SOUND].join('\n') + '\n';
  assert.deepEqual(parseLedger('﻿' + plain.replaceAll('\n', '\r\n')), parseLedger(plain), 'a byte-order mark and Windows line ends must change nothing');
  assert.throws(() => ledger('P-0005,,=HYPERLINK("x"),SVC-0003,,,,Sony view,'), /formula/, 'a cell beginning with = must be refused');
  assert.throws(() => ledger('P-0005,MB-001,,,,,,,Screws (P-0002, P-0003).'), /P-0005 has extra fields/, 'an unquoted comma must not silently drop the second screw reference');
  assert.equal(ledger('P-0005,MB-001,,,,,,,"Screws (P-0002, P-0003)."')[0].note, 'Screws (P-0002, P-0003).');
  assert.throws(() => parseLedger('piece,part_ids,name\nP-0001,LEV-001,\n'), /no "sony_entry", "sony_view", "sits_on", "shape_from", "basis", "note" column/, 'missing columns must be named');
  assert.deepEqual(ledger('P-0001,LEV-001 LEV-002,,,,,,,')[0].partIds, ['LEV-001', 'LEV-002'], 'one piece the model splits across parts names them all');
});

test('The master list has a status for every row, and a level only for pieces of this player', () => {
  const part = (id, name) => ({id, name: id + ' • ' + name, group: 'drive', category: 'controls', package: 'mechanism', poses: {stop: [[0]]}, meshes: []});
  const view = {meta: {parts: [part('LEV-001', 'Play lever'), part('SCR-001', 'Screw'), part('SCR-002', 'Screw')]}, measured: {parts: {}}, packageTable: {mechanism: {file: 'mechanism.js'}}};
  const rows = listRows(view, catalog, ledger(...SOUND)), row = id => rows.find(r => r.row_id === id);
  assert.deepEqual(rows.map(r => r.row_id + ' ' + r.status), ['LEV-001 modelled', 'SCR-001 modelled', 'SCR-002 modelled', 'P-0004 to make',
    'manual/SVC-0004 not in this unit', 'manual/SVC-0005 not in this unit', 'manual/SVC-0006 not part of the player'], 'modelled parts, then pieces to make, then the Sony entries that are not pieces of the player');
  assert.equal(row('LEV-001').piece, 'P-0001', 'a modelled row carries its piece');
  assert.equal(row('LEV-001').basis, 'Sony list', 'a part with a Sony link and no written basis is known from Sony\'s list');
  assert.equal(row('SCR-002').basis, 'model only', 'a written basis is shown as written');
  assert.deepEqual([row('P-0004').name, row('P-0004').manual_catalog_id, row('P-0004').category, row('P-0004').sony_view, row('P-0004').sits_on], ['Screw, P1.4 x 3', 'SVC-0003', 'fastener', '6-2 C2', 'holds LEV-001'],
    'a piece still to make carries its name, its Sony entry, where Sony draws it and what it sits on');
  assert(!rows.some(r => r.row_id === 'manual/SVC-0003'), 'a Sony entry named by a piece still to make has no row of its own');
});

test('A row\'s details say what it is, in plain words, and never "undefined"', () => {
  const levels = ['Not modelled', 'Modelled estimate'];
  const former = rowDetails({status: 'not in this unit', confirmation_level: '', manual_part_no: '1-000-004-00', manual_catalog_id: 'SVC-0004'}, levels);
  assert.equal(former.heading, 'Not in this unit', 'an entry for the earlier model is headed by what it is, not by a level');
  assert.match(former.meaning, /earlier model/, 'and says why the player does not have it');
  const toMake = rowDetails({status: 'to make', confirmation_level: '0', sony_view: '6-2 C2', sits_on: 'holds LEV-001', basis: 'Sony view 6-2 C2'}, levels);
  assert.equal(toMake.heading, 'To make · Confirmation level 0');
  assert.deepEqual(toMake.fields.map(([label]) => label), ['Where Sony draws it', 'Sits on', 'Known from'], 'a piece still to make shows where Sony draws it, what it sits on and what it is known from');
  const odd = rowDetails({status: 'modelled', confirmation_level: '9'}, levels);
  for (const shown of [former, toMake, odd]) assert(!JSON.stringify(shown).includes('undefined'), 'no detail may read "undefined": ' + JSON.stringify(shown));
  assert.equal(summaryLine([{status: 'modelled', piece: 'P-0001'}, {status: 'modelled', piece: 'P-0001'}, {status: 'modelled', piece: 'P-0002'}, {status: 'to make'}, {status: 'not in this unit'}]).split('.')[0],
    '2 pieces modelled and 1 still to make', 'two rows of one piece (two lettering states) are one piece');
});
