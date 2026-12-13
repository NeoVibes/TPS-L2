import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {test} from 'node:test';
import path from 'node:path';
import {KIT, hash} from '../tools/integrity.mjs';
import {zipFiles, shippingFiles} from '../../publish/release.mjs';
import {mkdtemp, mkdir, writeFile, rm, symlink, link, realpath, stat} from 'node:fs/promises';
import os from 'node:os';
import {verifyZip} from '../../publish/verify-zip.mjs';
import {outputFolder} from '../../publish/output-folder.mjs';

test('The ZIP and standalone destinations stay outside the kit even through aliases and missing folders', async t => {
  const parent = await mkdtemp(path.join(os.tmpdir(), 'ptp-output-'));
  t.after(() => rm(parent, {recursive: true, force: true}));
  const kit = path.join(parent, 'Kit'), view = path.join(kit, 'view'), alias = path.join(parent, 'alias');
  await mkdir(view, {recursive: true});
  await symlink(view, alias, 'junction');
  const outputs = ['kit.zip', 'index.html'];
  for (const folder of [kit, view, alias, path.join(alias, 'missing', 'child')]) {
    assert.throws(() => outputFolder(kit, folder, outputs), /outside the kit/);
  }
  await assert.rejects(stat(path.join(view, 'missing')), {code: 'ENOENT'});
  const otherCase = path.join(parent, 'kit');
  if (await stat(otherCase).catch(() => null)) {
    assert.throws(() => outputFolder(kit, path.join(otherCase, 'view'), outputs), /outside the kit/);
  }
  const outside = path.join(parent, 'Kit copies');
  await mkdir(outside);
  await writeFile(path.join(outside, 'kit.zip'), 'previous archive');
  assert.equal(outputFolder(kit, outside, outputs), await realpath(outside));
  assert.equal(outputFolder(kit, path.join(outside, 'a', 'b'), outputs), path.join(await realpath(outside), 'a', 'b'));
  const source = path.join(view, 'index.html');
  await writeFile(source, 'original');
  await link(source, path.join(outside, 'index.html'));
  assert.throws(() => outputFolder(kit, outside, outputs), /link/);
});

// Equal-length names let the duplicate/name-corruption cases retain otherwise
// valid offsets. These are real source files; no build or native files are needed.
const files = ['rebuild/viewer/app-camera.mjs', 'rebuild/viewer/app-labels.mjs'];
const prefix = 'Portable Tape Player fixture';
const expected = Object.fromEntries(await Promise.all(files.map(async file => [file, hash(await readFile(path.join(KIT, file)))])));
const original = zipFiles(files, prefix, new Date('2026-01-01T00:00:00Z'));
const end = original.length - 22, directory = original.readUInt32LE(end + 16);
const nameLength = original.readUInt16LE(directory + 28), second = directory + 46 + nameLength;
const secondLocal = original.readUInt32LE(second + 42);
const corrupt = mutate => { const bytes = Buffer.from(original); mutate(bytes); return bytes; };

test('Backup, hidden and scratch files lying in the kit do not ship', async () => {
  const kit = await mkdtemp(path.join(os.tmpdir(), 'ptp-ship-'));
  try {
    await mkdir(path.join(kit, 'edit')); await mkdir(path.join(kit, 'rebuild/build'), {recursive: true});
    const stay = ['README.md~', 'edit/list.csv.bak', 'edit/list.csv.orig', 'edit/model.blend1', '.hidden', 'old.zip', 'rebuild/build/scratch.json'];
    for (const file of ['README.md', 'edit/list.csv', ...stay]) await writeFile(path.join(kit, file), 'x');
    const {ship, leftOut} = shippingFiles(kit);
    assert.deepEqual(ship, ['README.md', 'edit/list.csv'], 'only the real files ship');
    for (const file of stay.filter(f => !f.startsWith('rebuild/build'))) assert.ok(leftOut.includes(file), file + ' must be named among the files left out');
  } finally { await rm(kit, {recursive: true, force: true}); }
});

test('Classic ZIP extraction matches every validated candidate byte', async () => {
  assert.equal(await verifyZip(original, prefix, expected), files.length);
});

test('ZIP verification rejects missing/truncated central directory and end records', async () => {
  for (const bytes of [original.subarray(0, directory + 4), original.subarray(0, end), original.subarray(0, original.length - 1)]) {
    await assert.rejects(() => verifyZip(bytes, prefix, expected));
  }
  await assert.rejects(() => verifyZip(corrupt(bytes => bytes.writeUInt32LE(0, directory)), prefix, expected), /central directory/);
  for (const field of [12, 16]) await assert.rejects(() => verifyZip(corrupt(bytes => bytes.writeUInt32LE(bytes.readUInt32LE(end + field) + 1, end + field)), prefix, expected), /directory/);
});

test('ZIP verification rejects central/local name, offset, length and checksum disagreements', async () => {
  const mutations = [
    bytes => { bytes[directory + 46 + nameLength - 1] ^= 1; },
    bytes => { bytes[30 + nameLength - 1] ^= 1; },
    bytes => bytes.writeUInt32LE(1, directory + 42),
    ...[16, 20, 24].map(field => bytes => bytes.writeUInt32LE((bytes.readUInt32LE(directory + field) + 1) >>> 0, directory + field)),
  ];
  for (const mutate of mutations) await assert.rejects(() => verifyZip(corrupt(mutate), prefix, expected));
});

test('ZIP verification rejects duplicate entries and a changed candidate inventory', async () => {
  const duplicate = corrupt(bytes => {
    const name = bytes.subarray(directory + 46, directory + 46 + nameLength);
    name.copy(bytes, second + 46); name.copy(bytes, secondLocal + 30);
  });
  await assert.rejects(() => verifyZip(duplicate, prefix, expected), /duplicate/);
  const missing = {...expected}; delete missing[files[1]];
  await assert.rejects(() => verifyZip(original, prefix, missing), /inventory/);
  await assert.rejects(() => verifyZip(original, prefix, {...expected, 'extra.txt': hash('extra')}), /inventory/);
  await assert.rejects(() => verifyZip(original, prefix, {...expected, [files[1]]: hash('different bytes')}), /Packaged bytes differ/);
});

test('ZIP verification checks CRC and decompressed bytes even when both headers agree', async () => {
  const wrongCRC = corrupt(bytes => {
    const checksum = (bytes.readUInt32LE(directory + 16) ^ 1) >>> 0;
    bytes.writeUInt32LE(checksum, directory + 16); bytes.writeUInt32LE(checksum, 14);
  });
  await assert.rejects(() => verifyZip(wrongCRC, prefix, expected), /Damaged/);
  const damagedPayload = corrupt(bytes => { bytes[30 + nameLength] ^= 0xff; });
  await assert.rejects(() => verifyZip(damagedPayload, prefix, expected));
});

test('ZIP verification rejects ZIP64, multi-volume, descriptors, encryption and unsupported entries', async () => {
  const mutations = [
    bytes => { bytes.writeUInt16LE(0xffff, end + 8); bytes.writeUInt16LE(0xffff, end + 10); },
    bytes => bytes.writeUInt32LE(0xffffffff, end + 12),
    bytes => bytes.writeUInt16LE(1, end + 4),
    bytes => bytes.writeUInt16LE(1, directory + 34),
    bytes => bytes.writeUInt16LE(45, directory + 6),
    bytes => bytes.writeUInt16LE(0x0808, directory + 8),
    bytes => bytes.writeUInt16LE(0x0801, directory + 8),
    bytes => bytes.writeUInt16LE(0, directory + 10),
    bytes => bytes.writeUInt16LE(1, directory + 30),
    bytes => bytes.writeUInt32LE((0o120777 << 16) >>> 0, directory + 38),
  ];
  for (const mutate of mutations) await assert.rejects(() => verifyZip(corrupt(mutate), prefix, expected));
});
