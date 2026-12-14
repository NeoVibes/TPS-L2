import assert from 'node:assert/strict';
import {mkdtemp, writeFile, rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import {computerPathsIn, readBlend} from '../tools/blend_file.mjs';

// Saved viewport settings can retain an image name after a NUL terminator.
const native = await readBlend(new URL('../../edit/Portable Tape Player.blend', import.meta.url));
assert.ok(!/\.(?:jpe?g|heic|webp|png|mov|mp4)\x00/i.test(native.toString('latin1')),
  'Remove image and video filenames from the native file, including leftover bytes in layout fields');

const root = await mkdtemp(path.join(os.tmpdir(), 'ptp-blend-privacy-'));
try {
  const privateFolders = [
    ['','Users','Example Person','Documents'].join('/'),
    ['','home','example-person','project'].join('/'),
    ['C:', 'Users', 'Example Person', 'AppData', 'Local', 'Temp', 'fixture'].join('\\'),
    ['d:', 'Users', 'Example Person', 'Documents'].join('/'),
    '/private/tmp/tool-fixture-321/session', '/tmp/tool fixture/session',
    '/var/tmp/fixture', '/private/var/tmp/fixture',
    '/var/folders/ab/synthetic-session/T/fixture', '/private/var/folders/ab/synthetic-session/T/fixture',
    '/run/user/1234/fixture', 'C:\\Windows\\Temp\\fixture', 'D:/Temp/fixture', 'c:\\tmp\\fixture',
    '/tmp/portable-tape-player-private', '/tmp/portable-tape-player/private',
    '/tmp/portable-tape-player/../private',
  ];
  const neutralFolders = ['/tmp/portable-tape-player', '/tmp/portable-tape-player/',
    '/private/tmp/portable-tape-player', '/private/tmp/portable-tape-player/'];
  // Synthetic native byte fixtures avoid Blender and exercise the real reader used by checkKit.
  const nativeBytes = folders => Buffer.from('BLENDER-v502\0' + folders.join('\0') + '\0', 'latin1');
  for (const compressed of [false, true]) {
    const file = path.join(root, compressed ? 'compressed.blend' : 'plain.blend');
    const write = async folders => {
      const data = nativeBytes(folders);
      await writeFile(file, compressed ? zlib.zstdCompressSync(data) : data);
    };
    await write([...neutralFolders, '//relative/project', 'Portable Tape Player']);
    assert.deepEqual(await computerPathsIn(file), [], 'Neutral publishing folders must remain shareable');
    await write([...neutralFolders, ...privateFolders, privateFolders[0]]);
    assert.deepEqual(await computerPathsIn(file), privateFolders,
      'Home and temporary profile paths must be reported intact, including spaces, and deduplicated');
  }
  const malformed = path.join(root, 'malformed.blend'), packed = zlib.zstdCompressSync(nativeBytes([]));
  for (const bytes of [Buffer.alloc(0), Buffer.from('BLENDER'), zlib.zstdCompressSync(Buffer.from('unrelated data')),
    Buffer.concat([packed, Buffer.from('tail')]), packed.subarray(0, packed.length - 1)]) {
    await writeFile(malformed, bytes);
    await assert.rejects(() => computerPathsIn(malformed), 'A file that cannot be fully decoded must fail privacy inspection');
  }
  console.log('Blender privacy: home and temporary profiles detected; exact neutral folder allowed; undecodable files rejected.');
} finally { await rm(root, {recursive: true, force: true}); }
