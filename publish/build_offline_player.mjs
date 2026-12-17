// Build one double-clickable player from the validated view. Run with Node 24 or newer.
import {checkKit} from '../rebuild/tools/check.mjs';
import {KIT} from '../rebuild/tools/integrity.mjs';
import {outputFolder} from './output-folder.mjs';
import {validateView} from '../rebuild/tools/view-integrity.mjs';
import {createHash} from 'node:crypto';
import {mkdir, readFile, writeFile, rename} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import assert from 'node:assert/strict';

const root = new URL('../view/',import.meta.url);
if (process.argv.length !== 3 || !/\.html$/i.test(process.argv[2]))
  throw Error('Use node publish/build_offline_player.mjs <output-file.html>');
const requested = path.resolve(process.argv[2]), name = path.basename(requested);
const folder = outputFolder(KIT, path.dirname(requested), [name]);
async function read(file) {
  const bytes = await readFile(new URL(file, root));
  if (file !== 'build-record.json') {
    assert.equal(createHash('sha256').update(bytes).digest('hex'), record.outputs[file].sha256, file + ' changed during assembly');
  }
  return bytes.toString('utf8');
}
const {errors, warnings} = await checkKit();
if (errors.length || warnings.length) throw Error([...errors, ...warnings].join('\n'));
const {record} = await validateView(fileURLToPath(root));
const replace = (source, tag, content) => {
  assert.equal(source.split(tag).length,2,'Expected one '+tag);
  return source.replace(tag,()=>content);
};
async function payload(name,file) {
  const path = 'geometry/'+file;
  assert.ok(Object.hasOwn(record.outputs,path));
  const js = (await read(path)).trim();
  const prefix = 'portableTapePlayerLoaded('+JSON.stringify(name)+',';
  assert.ok(js.startsWith(prefix) && js.endsWith(');'),file);
  return JSON.parse(js.slice(prefix.length,-2));
}

// Keep compressed data inert. Read each block on demand, including on retries.
// The existing loader still checks the compressed bytes before inflating them.
const model = await payload('model','model.js');
const blocks = ['<script id="offline-model" type="application/json">'+JSON.stringify(model).replaceAll('<','\\u003c')+'</script>'];
const assets = {...model.packages,music:model.meta.music};
for(const [name,entry] of Object.entries(assets)){
  assert.match(name,/^[a-z0-9-]+$/);
  const base64 = await payload(name,entry.file);
  const bytes = Buffer.from(base64,'base64');
  assert.equal(bytes.toString('base64'),base64);
  assert.equal(bytes.length,entry.bytes);
  assert.equal(createHash('sha256').update(bytes).digest('hex'),entry.sha256);
  blocks.push('<script type="application/octet-stream" data-player-asset="'+name+'">'+base64+'</script>');
}
blocks.push('<script>'+String(function initialiseOfflinePlayer(){
  const blocks = Object.create(null);
  for (const block of document.querySelectorAll('[data-player-asset]')) {
    Object.defineProperty(blocks,block.dataset.playerAsset,{get:()=>block.textContent});
  }
  window.portableTapePlayerData = Object.create(blocks);
  const model = document.getElementById('offline-model');
  window.portableTapePlayerLoaded('model',JSON.parse(model.textContent));
  model.remove();
}).replace(/^function /,'(function ')+')();</script>');

let html = await read('index.html');
html = replace(html,'<script src="theme-init.js"></script>','<script>'+await read('theme-init.js')+'</script>');
html = replace(html,'<script src="geometry/model.js"></script>',blocks.join('\n'));
assert.doesNotMatch(html,/<script\b[^>]*\bsrc\s*=/i);
const digests = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(match =>
  "'sha256-"+createHash('sha256').update(match[1].replace(/\r\n?/g,'\n')).digest('base64')+"'");
assert.equal(digests.length,5);
html = html.replace(/script-src 'self' [^;]+;/,()=> 'script-src '+digests.join(' ')+';');
assert.ok(html.includes('script-src '+digests.join(' ')+';'));
assert.ok(html.includes("connect-src 'none'"));
// Reject a concurrent rebuild between checking and reading the inputs.
assert.deepEqual(JSON.parse(await read('build-record.json')), record);
const destination = outputFolder(KIT, folder, [name]);
await mkdir(destination,{recursive:true});
const output = path.join(destination, name);
const temp = output+'.'+process.pid+'.tmp';
await writeFile(temp,html,{flag:'wx'});
await rename(temp,output);
console.log('Created '+output+' ('+Buffer.byteLength(html)+' bytes)');
console.log(model.meta.parts.length+' parts, verified '+Object.keys(assets).join(', '));
console.log('SHA-256 '+createHash('sha256').update(html).digest('hex'));
