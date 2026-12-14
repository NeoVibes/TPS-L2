// The secret scan finds each kind of sensitive value and lets ordinary kit text through.
// Samples are assembled at run time so that no real-looking key or address is ever stored in the kit.
import assert from 'node:assert/strict';
import {mkdtemp, mkdir, writeFile, rm} from 'node:fs/promises';
import {deflateRawSync, crc32, zstdCompressSync} from 'node:zlib';
import os from 'node:os';
import path from 'node:path';
import {scanText, scanBuffer, scanFiles, filesIn} from '../../publish/scan-secrets.mjs';

const j = (...parts) => parts.join('');
const rules = text => [...new Set(scanText('sample', text).map(f => f.rule))].sort();
const caught = {
  'private-key': j('-----BEGIN ', 'RSA PRIVATE', ' KEY-----'),
  'aws-key': j('AK', 'IA', 'Q3EXAMPLE7KEY2ZZ'),
  'github-token': j('gh', 'p_', 'a'.repeat(36)),
  'anthropic-key': j('sk', '-ant-', 'api03-', 'b'.repeat(30)),
  'openai-key': j('sk', '-proj-', 'c'.repeat(40)),
  'slack-token': j('xo', 'xb-', '1234567890-abcdef'),
  'google-key': j('AI', 'za', 'd'.repeat(35)),
  'stripe-key': j('sk', '_live_', 'e'.repeat(24)),
  'jwt': j('ey', 'JhbGciOiJIUzI1NiJ9', '.ey', 'JzdWIiOiIxMjM0NTY3ODkwIn0', '.', 'f'.repeat(20)),
  'url-login': j('postgres', '://admin:', 'Tr0ub4dor', '@db.internal:5432/app'),
  'password': [j('DB_', 'PASSWORD=', 'hunter2hunter2'), j('{"pass', 'word": "', 'Tr0ub4dor&3"}'), j('my', 'sql -u app -p', 'S3cretValue mydb'), j('Authorization: Bearer ', 'abcdef1234567890')],
  'root-login': [j('ssh ', 'root', '@192.0.2.10'), j('login: ', 'root')],
  'pin': j('PIN', ': ', '4821'),
  'email': j('jane.doe', '@', 'gmail', '.com'),
  'phone': j('(555) ', '867-', '5309'),
  'ssn': j('123', '-45-', '6789'),
  'card': j('4111 ', '1111 ', '1111 ', '1111'),
  'home-path': j('/Us', 'ers/', 'jdoe/Documents'),
};
for (const [rule, samples] of Object.entries(caught))
  for (const sample of [samples].flat()) assert.ok(rules('x\n' + sample + '\nx').includes(rule), rule + ' was not found in a sample');

// An address is an address whatever its ending.
// Capitals do not make an address private-data-free.
for (const address of [j('jane.doe', '@', 'MailBox', '.com'), j('jane.doe', '@', 'mailbox', '.BLOG'), j('Jane.Doe', '@', 'GMAIL', '.COM')])
  assert.ok(rules('write to ' + address + ' today').includes('email'), 'an address with capitals in its domain was not found: ' + address);
for (const ending of ['blog', 'social', 'photography', 'co.uk'])
  assert.ok(rules('write to ' + j('jane.doe', '@', 'mailbox', '.', ending) + ' today').includes('email'), 'an address ending in .' + ending + ' was not found');
// In Python the same shape multiplies matrices; there it is let through unless the ending is a common one.
const product = j('C', '@', 'world0', '.translation');
assert.deepEqual(scanText('tools/export.py', 'p = ' + product).map(f => f.rule), [], 'matrix multiplication in Python was reported as an address');
assert.ok(scanText('notes.md', 'p = ' + product).some(f => f.rule === 'email'), 'outside Python the same text is taken for an address');
assert.ok(scanText('tools/export.py', '# ' + caught.email).some(f => f.rule === 'email'), 'an address in a Python file was not found');

// Ordinary text in the kit: placeholders, no-reply and example addresses, code, numbers and versions.
const clean = [
  'password: "${DB_PASSWORD}"', 'API_KEY=<your key>', 'token = process.env.TOKEN', 'TOKEN: ${{ secrets.GITHUB_TOKEN }}',
  j('Name <12345+someone', '@users.noreply.github.com>'), j('someone', '@example.com'), j('git', '@github.com:owner/repo.git'),
  'world = M @ v.co', 'p = mat@mesh.vertices[0].co', 'icon@2x.png', 'node 24.22.0', '2026-11-09', 'pin diameter 1.60 mm', 'pin 3 of 8',
  'x = 0.4532015112830366', 'sha256 3c89ec71d5a0e4b9c8f7a6b5c4d3e2f1a0b9c8d7e6f5a4b3c2d1e0f9a8b7c6d5', '/Users/Shared/Music', 'ssh user@host',
  'Liberation Sans', 'C:\\Users\\you\\Desktop',
].join('\n');
assert.deepEqual(rules(clean), [], 'Ordinary text was reported: ' + scanText('clean', clean).map(f => f.rule + ' ' + f.sample).join(', '));

// This computer's account name is caught; CI machines skip this rule.
if (!process.env.CI && os.userInfo().username.length >= 3 && !/^(?:admin|user|runner|root)$/i.test(os.userInfo().username))
  assert.ok(rules('made by ' + os.userInfo().username).includes('this-computer'), "this computer's user name was not found");

// Files are judged by kind as well as content, binary strings are read, and ZIP entries are opened.
assert.ok(scanBuffer('.claude/settings.local.json', Buffer.from('{}')).some(f => f.rule === 'secret-file'));
assert.ok(scanBuffer('a/.env', Buffer.from('')).some(f => f.rule === 'secret-file'));
assert.ok(!scanBuffer('a/.env.example', Buffer.from('KEY=')).length);
assert.ok(scanBuffer('tag.mp3', Buffer.concat([Buffer.from([0, 1, 2, 0]), Buffer.from(caught.email), Buffer.from([0])])).some(f => f.rule === 'email'), 'strings in a binary file were not read');
const zip = (name, data) => {
  const packed = deflateRawSync(data), file = Buffer.from(name), local = Buffer.alloc(30), central = Buffer.alloc(46), end = Buffer.alloc(22);
  local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(8, 8); local.writeUInt32LE(crc32(data), 14); local.writeUInt32LE(packed.length, 18); local.writeUInt32LE(data.length, 22); local.writeUInt16LE(file.length, 26);
  central.writeUInt32LE(0x02014b50, 0); local.copy(central, 6, 4, 30); central.writeUInt32LE(0, 42);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(1, 8); end.writeUInt16LE(1, 10); end.writeUInt32LE(46 + file.length, 12); end.writeUInt32LE(30 + file.length + packed.length, 16);
  return Buffer.concat([local, file, packed, central, file, end]);
};
assert.ok(scanBuffer('kit.zip', zip('kit/notes.txt', Buffer.from(caught['github-token']))).some(f => f.name === 'kit.zip!kit/notes.txt' && f.rule === 'github-token'), 'a ZIP entry was not opened');

// A picture that still carries what the camera wrote into it (model, time, place) is reported; a bare picture is not.
const chunk = (type, data) => { const body = Buffer.concat([Buffer.from(type, 'latin1'), data]), out = Buffer.alloc(body.length + 8); out.writeUInt32BE(data.length, 0); body.copy(out, 4); out.writeUInt32BE(crc32(body), body.length + 4); return out; };
const png = (...chunks) => Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', Buffer.from([0, 0, 0, 1, 0, 0, 0, 1, 8, 0, 0, 0, 0])), ...chunks, chunk('IEND', Buffer.alloc(0))]);
const cameraBlock = Buffer.concat([Buffer.from(j('Ex', 'if'), 'latin1'), Buffer.from([0, 0, 0x4d, 0x4d, 0, 0x2a, 0, 0, 0, 8, 0, 0])]);
const jpeg = block => Buffer.concat([Buffer.from([0xff, 0xd8]), ...(block ? [Buffer.from([0xff, 0xe1, 0, block.length + 2]), block] : []), Buffer.from([0xff, 0xd9])]);
const carries = (name, bytes) => scanBuffer(name, bytes).some(f => f.rule === 'picture-data');
assert.ok(carries('photo.jpg', jpeg(cameraBlock)), 'a JPEG with a camera-data block was not reported');
assert.ok(carries('photo.png', png(chunk(j('eX', 'If'), cameraBlock.subarray(6)))), 'a PNG with a camera-data chunk was not reported');
assert.ok(carries('photo.png', png(chunk('iTXt', Buffer.from(j('XML:com.adobe', '.xmp'), 'latin1')))), 'a PNG with an editing-program data block was not reported');
assert.ok(!carries('plain.jpg', jpeg(null)) && !carries('plain.png', png()), 'a picture with no camera data was reported');
assert.ok(!carries('notes.txt', cameraBlock), 'only pictures are checked for camera data');
// Look past an earlier clean texture in a compressed model, including in a ZIP.
const native = data => zstdCompressSync(Buffer.concat([Buffer.from('BLENDER-v502\0'), png(), data]));
for (const type of ['eXIf','tEXt','iTXt','zTXt','tIME','pHYs','oFFs']) {
  const packed = native(png(chunk(type, Buffer.alloc(12))));
  assert.ok(carries('test.blend', packed) && carries('kit.zip', zip('test.blend', packed)), type);
}
assert.ok(!carries('test.blend', native(png(chunk('IDAT', Buffer.from('eXIf'))))));
assert.ok(scanBuffer('test.blend', native(Buffer.from('clean\0old.' + 'jpg\0'))).some(f => f.rule === 'media-path'));
for (const audio of [Buffer.from('ID3'), Buffer.concat([Buffer.from('TAG'), Buffer.alloc(125)])])
  assert.ok(scanBuffer('sound.mp3', audio).some(f => f.rule === 'audio-data'));
assert.equal(scanBuffer('sound.mp3', Buffer.from('sampleID3sample')).length, 0);
// A TIFF keeps the camera's make, model and serial number as tags in its own directory, not in an EXIF block.
const tiff = tags => {   // little-endian, one directory of ASCII tags at offset 8, values after it
  const head = Buffer.from([0x49, 0x49, 0x2a, 0, 8, 0, 0, 0]), count = Buffer.alloc(2), entries = [], values = [];
  count.writeUInt16LE(tags.length); let at = 8 + 2 + tags.length * 12 + 4;
  for (const [tag, text] of tags) { const e = Buffer.alloc(12), v = Buffer.from(text + '\0', 'latin1'); e.writeUInt16LE(tag, 0); e.writeUInt16LE(2, 2); e.writeUInt32LE(v.length, 4); e.writeUInt32LE(at, 8); entries.push(e); values.push(v); at += v.length; }
  return Buffer.concat([head, count, ...entries, Buffer.alloc(4), ...values]);
};
assert.ok(carries('scan.tif', tiff([[0x010f, j('Exam', 'pleCam')], [0x0110, j('Model ', 'X1')], [0xa431, j('SN', '0042')]])), 'a TIFF carrying the camera\'s make, model and serial number was not reported');
assert.ok(carries('scan.tiff', tiff([[0x013b, j('A. ', 'Person')]])), 'a TIFF carrying an author was not reported');
assert.ok(!carries('plain.tif', tiff([[0x0131, 'drawing program']])), 'a TIFF with no camera, place or author data was reported');

// A folder scan includes hidden folders, so a Claude Code settings file left in a repository is caught.
const root = await mkdtemp(path.join(os.tmpdir(), 'ptp-secret-scan-'));
try {
  await mkdir(path.join(root, '.claude'));
  await writeFile(path.join(root, '.claude/settings.local.json'), '{"permissions": {"allow": []}}');
  await writeFile(path.join(root, 'README.md'), 'Nothing to see.');
  const found = scanFiles(filesIn(root).map(f => path.join(root, f)), root);
  assert.deepEqual(found.map(f => f.name + ' ' + f.rule), ['.claude/settings.local.json secret-file']);
} finally { await rm(root, {recursive: true, force: true}); }
console.log('Secret scan: ' + Object.keys(caught).length + ' kinds of sensitive value found; placeholders, code and numbers let through; files, binary strings and ZIP entries read.');
