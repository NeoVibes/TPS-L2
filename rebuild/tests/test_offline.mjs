// The built page works without a network: what it runs comes from itself or its own folder, its content
// policy refuses everything else, and every geometry file loads through the real loader and matches the part list.
import './test_setup.mjs';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {VIEW, json} from '../tools/integrity.mjs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {gunzipSync} from 'node:zlib';
import {rememberFragment} from '../viewer/part-information.mjs';
import {createLoader, uncheckedFiles} from '../viewer/loading.mjs';
import {pageHtml, modelFile, geometryBytes, fakeDocument} from './kit_files.mjs';

const sha = b => createHash('sha256').update(b).digest('hex');
const html = pageHtml(), {meta: model, packages: table} = modelFile(), release = await json('config/release.json');

// A bookmarked source filename must open the built page. Keep template
// tokens out of both documents a user can open in a browser.
const shortcut = readFileSync('viewer/page.html','utf8');
assert.ok(shortcut.includes("location.replace('../../view/index.html' + location.search + location.hash)"));
assert.ok(shortcut.includes('href="../../view/index.html"'));
assert.ok(html.includes('data:image/png;base64,'+readFileSync('viewer/social-preview.png').toString('base64')));
for (const source of [shortcut,html]) assert.doesNotMatch(source,/__(STYLES|APP_JS|SHARING_METADATA|RELEASE_VERSION)__/);
assert.ok(html.includes('Licences and credits') && html.includes('Copyright (c) 2026 NeoVibes') &&
  html.includes('Copyright © 2010-2026 three.js authors') && !html.includes('__LICENCES__'));
const localPage = {href:'file:///Folder%20with%20spaces/TPS-L2.html#old', hash:'#old'};
let changes = 0;
const restricted = {replaceState(...args) {
  changes++;
  assert.equal(args[2],'file:///Folder%20with%20spaces/TPS-L2.html#context=transport');
  throw new DOMException('History unavailable','SecurityError');
}};
rememberFragment('#old',localPage,restricted);
assert.equal(changes,0);
rememberFragment('#context=transport',localPage,restricted);
assert.equal(changes,1);

// Scripts come only from the page itself or its own folder; no stylesheet or script from elsewhere.
const sources = [...html.matchAll(/<script\b[^>]*\bsrc="([^"]+)"/g)].map(m => m[1]);
assert.deepEqual(sources, ['theme-init.js', 'geometry/model.js'], 'the page loads two script files, both from its own folder');
assert(html.indexOf('<script src="theme-init.js"></script>') < html.indexOf('<body'), 'the stored light or dark choice applies in the head, before anything is painted');
assert.equal(readFileSync(path.join(VIEW, 'theme-init.js'), 'utf8'), readFileSync('viewer/theme-init.js', 'utf8'), 'theme-init.js beside the page is the source file, unchanged');
assert(!/<link[^>]+rel="stylesheet"/i.test(html), 'the page links no stylesheet; its styles are inside it');
// A link a visitor follows fetches nothing by itself, so only links may point outside the folder.
assert(!/(?:src|href)=["'](?:https?:)?\/\//i.test(html.replace(/<a\b[^>]*>/gi, '')), 'nothing but a link may name an address outside the page\'s folder');
// The repository link is the one this kit is set up with (config/release.json), spelled out in full.
if (release.repository) {
  const shown = release.repository.replace(/^https:\/\//, '');
  assert(html.includes('<a href="' + release.repository + '" target="_blank" rel="noopener noreferrer">' + shown + '</a>'), 'the page links to ' + release.repository + ' and shows the address in full');
}

// The content policy: nothing by default, no network, and only the page's own scripts. Each script written into
// the page is named by its SHA-256, so a script that got into the page any other way would not run.
const policy = Object.fromEntries(html.match(/Content-Security-Policy" content="([^"]+)"/)[1].split(';').map(part => part.trim().split(/\s+/)).map(([name, ...values]) => [name, values]));
assert.deepEqual(policy['default-src'], ["'none'"], 'what the policy does not name is refused');
assert.deepEqual(policy['connect-src'], ["'none'"], 'the page may not use the network');
assert.ok(!policy['script-src'].includes("'unsafe-inline'") && !policy['script-src'].includes("'unsafe-eval'"), 'the policy must not allow any inline script or eval: ' + policy['script-src'].join(' '));
const inline = [...html.matchAll(/<script(?![^>]*\bsrc=)(?![^>]*\btype="application\/json")[^>]*>([\s\S]*?)<\/script>/g)].map(m => m[1]);
assert.equal(inline.length, 3, 'the page writes three scripts into itself: the data loader, its fallback message and the viewer');
for (const script of inline) assert.ok(policy['script-src'].includes("'sha256-" + createHash('sha256').update(script.replace(/\r\n?/g, '\n')).digest('base64') + "'"), 'the policy must name the script that starts ' + JSON.stringify(script.slice(0, 40)));
assert.deepEqual(policy['script-src'].filter(value => !value.startsWith("'sha256-")), ["'self'"], 'besides its own scripts the page may load only files from its own folder');

const prior = globalThis.document;
try {
  globalThis.document = fakeDocument();
  const loader = createLoader({packages: table});
  for (const [name, entry] of Object.entries(table)) {
    const bytes = geometryBytes(name);
    assert.equal(sha(bytes), entry.sha256, name + ': the file\'s checksum is the one in the part list');
    assert.equal(bytes.length, entry.bytes, name + ': the file\'s size is the one in the part list');
    const decoded = Buffer.from(await loader.load(name));
    assert.deepEqual(decoded, gunzipSync(bytes), name + ': the loader unpacks the file exactly');
    assert.equal(decoded.length, entry.rawBytes, name + ': the unpacked size is the one in the part list');
  }
  assert.deepEqual(uncheckedFiles(), [], 'with checking available every file is checked');
  // Decode a multi-block package with the compatibility path used on
  // browsers without the newer native base64 API.
  const native = Object.getOwnPropertyDescriptor(Uint8Array, 'fromBase64');
  try {
    Object.defineProperty(Uint8Array, 'fromBase64', {value:undefined, configurable:true});
    const legacy = createLoader({packages: table});
    assert.deepEqual(Buffer.from(await legacy.load('exterior')),gunzipSync(geometryBytes('exterior')));
  } finally {
    if (native) Object.defineProperty(Uint8Array, 'fromBase64', native);
    else delete Uint8Array.fromBase64;
  }
  // Where the browser offers no way to check a file (a page on plain http that is not this computer),
  // the file still loads, and the page says that it was not checked.
  const realCrypto = Object.getOwnPropertyDescriptor(globalThis, 'crypto');
  Object.defineProperty(globalThis, 'crypto', {value: {}, configurable: true});
  const [name, entry] = Object.entries(table)[0];
  try {
    assert.deepEqual(Buffer.from(await createLoader({packages: table}).load(name)), gunzipSync(geometryBytes(name)), 'a file that cannot be checked still loads');
    assert.deepEqual(uncheckedFiles(), [name], 'the page records which file it could not check');
  } finally { Object.defineProperty(globalThis, 'crypto', realCrypto); }
  // A file that was changed after the build is refused.
  await assert.rejects(createLoader({packages: {[name]: {...entry, sha256: '0'.repeat(64)}}}).load(name), /integrity check/, 'a file whose checksum differs from the part list must not load');
  const withSize = change => createLoader({packages: {[name]: {...entry, ...change}}}).load(name);
  await assert.rejects(withSize({bytes:entry.bytes+1}),/compressed size/);
  await assert.rejects(withSize({rawBytes:entry.rawBytes-1}),/exceeds its declared size/);
  await assert.rejects(withSize({rawBytes:entry.rawBytes+1}),/shorter than its declared size/);
  await assert.rejects(withSize({rawBytes:Infinity}),/invalid package sizes/);
} finally { globalThis.document = prior; }

// What a link to the page shows when it is shared: the title, and the picture and address of the public page if one is set.
assert(html.includes('<title>Sony TPS-L2 — Interactive Walkman Reconstruction</title>'), 'the page has its title');
const preview = readFileSync(path.join(VIEW, 'social-preview.png'));
assert.equal(preview.readUInt32BE(16), 1200, 'the sharing picture is 1200 pixels wide');
assert.equal(preview.readUInt32BE(20), 630, 'the sharing picture is 630 pixels high');
assert.deepEqual(preview, readFileSync('viewer/social-preview.png'), 'the sharing picture beside the page is the source picture, unchanged');
const shared = Object.fromEntries([...html.matchAll(/<meta property="(og:[^"]+)" content="([^"]*)"/g)].map(m => [m[1], m[2]]));
assert.equal(shared['og:type'], 'website', 'the page says it is a website');
if (release.publicUrl) {
  assert.equal(shared['og:url'], new URL(release.publicUrl).href, 'the shared address is the public address of config/release.json');
  assert.equal(shared['og:image'], new URL('social-preview.png', release.publicUrl).href, 'the shared picture is the one beside the public page');
  assert.deepEqual([shared['og:image:width'], shared['og:image:height']], ['1200', '630'], 'the shared picture\'s stated size is its real size');
} else assert(!('og:url' in shared) && !('og:image' in shared), 'with no public address set the page names none');
assert.equal(JSON.parse(readFileSync(path.join(VIEW, 'build-record.json'))).outputs['social-preview.png'].sha256, sha(preview), 'the build record covers the sharing picture');
console.log('Offline page verified:', model.parts.length, 'parts,', Object.keys(table).length, 'geometry files');
