// The lists are read whatever a spreadsheet did to the file, and the list the build writes reads back
// exactly, however awkward a cell is. Every list here is made up for the test.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {parseCsv, parseServiceCatalog} from '../viewer/service-catalog.mjs';
import {masterCsv, MASTER_COLUMNS} from '../tools/confirmation.mjs';

const HEADER = 'catalog_id,ref_no,part_no,description,model,category,printed_pages,model_part_ids,schematic_ref,viewer_context';
const list = (...lines) => [HEADER, ...lines].join('\n') + '\n';
const plain = list('SVC-0001,12,3-000-000-00,"Lever, play",new,mechanical,19,MEC-001 MEC-002,,', 'SVC-0002,,,Screw,former,fastener,20,,,');

/** The master list written from made-up rows, the way the build writes it, and read back as the page reads it. */
function writtenAndRead(names) {
  const rows = names.map((name, i) => ({row_id: 'P-' + String(i).padStart(4, '0'), status: 'to make', part_id: '', variant: '', name, group: '', category: '', geometry_file: '',
    manual_part_no: '', manual_ref_no: '', manual_catalog_id: 'SVC-' + i, moves: '', measured: {}}));
  const levels = new Map(rows.map(r => [r.row_id, {level: 0, features: [], required: 0, confirmed: 0}]));
  const [header, ...lines] = parseCsv(masterCsv(rows, levels, {targets: []}, []));
  return {header, names: lines.map(line => line[header.indexOf('name')]), count: lines.length};
}

test('A list saved by a spreadsheet as "CSV UTF-8" reads the same as the plain file', () => {
  const expected = parseServiceCatalog(plain);
  assert.equal(expected.length, 2, 'the made-up list has two entries');
  assert.deepEqual(parseServiceCatalog('﻿' + plain), expected, 'a byte-order mark at the start of the file must be ignored');
});

test('A list with Windows line ends reads the same as the plain file', () => {
  assert.deepEqual(parseServiceCatalog(plain.replaceAll('\n', '\r\n')), parseServiceCatalog(plain), 'CR LF line ends must not add rows or change a cell');
});

test('Every awkward cell survives being written and read back', () => {
  const awkward = ['plain', 'with, a comma', 'with "quotes"', 'two\nlines', 'old Mac\rline end', 'Windows\r\nline end', ' spaces kept ', ''];
  const back = writtenAndRead(awkward);
  assert.deepEqual(back.header, MASTER_COLUMNS, 'the header row is the list\'s columns');
  assert.equal(back.count, awkward.length, 'no cell may split its row in two');
  assert.deepEqual(back.names, awkward, 'each cell reads back as it was written');
});

test('A cell a spreadsheet would run as a formula is refused', () => {
  for (const cell of ['=1+1', '+1', '@SUM(A1)']) {
    assert.throws(() => writtenAndRead([cell]), /formula/, 'the build must refuse to write the cell ' + cell);
    assert.throws(() => parseServiceCatalog(list('SVC-0001,,,"' + cell + '",new,mechanical,,,,')), /formula/, 'the build must refuse to read the cell ' + cell);
  }
  assert.equal(writtenAndRead(['-1.5 mm', 'a = b', 'R1 + R2']).count, 3, 'ordinary cells with a minus, or with = or + inside, are fine');
});
