// Load the built data before importing the control bindings, just like the page.
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {VIEW} from './integrity.mjs';

function payload(file) {
  const data = readFileSync(path.join(VIEW, 'geometry', file), 'utf8');
  return JSON.parse(data.slice(data.indexOf(',') + 1, data.lastIndexOf(')')));
}
export const model = payload('model.js');
globalThis.portableTapePlayerData ??= {model};
const cache = new Map();
export function packageBuffer(name) {
  if (!cache.has(name)) {
    const entry = model.packages[name], bytes = Buffer.from(payload(entry.file), 'base64');
    if (createHash('sha256').update(bytes).digest('hex') !== entry.sha256) throw Error('Invalid package ' + name);
    const raw = gunzipSync(bytes, {maxOutputLength:entry.rawBytes});
    if (raw.byteLength !== entry.rawBytes) throw Error('Incomplete package ' + name);
    cache.set(name, raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));
  }
  return cache.get(name);
}
