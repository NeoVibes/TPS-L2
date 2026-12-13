// Loads geometry files when they are first needed, checks them and unpacks them.
import {loadDataFile} from './data.mjs';

// Older Safari versions lack Uint8Array.fromBase64. Avoid expanding the
// entire model into a temporary array of individual JS values. All blocks
// end on a base64 quartet, with padding only in the last block.
function fromBase64(text) {
  if (Uint8Array.fromBase64) return Uint8Array.fromBase64(text);
  const block = 256 * 1024;
  const padding = text.endsWith('==') ? 2 : text.endsWith('=') ? 1 : 0;
  const out = new Uint8Array(Math.floor(text.length * 3 / 4) - padding);
  let offset = 0;
  for (let start = 0; start < text.length; start += block) {
    const bytes = atob(text.slice(start, start + block));
    for (let i = 0; i < bytes.length; i++) out[offset++] = bytes.charCodeAt(i);
  }
  return out;
}

// A browser offers its checksum function only to a page it trusts: one opened from disk, served from this
// computer, or served over https. Elsewhere (plain http on a local network) a file loads unchecked, and its name is kept here.
const unchecked = [];
/** The geometry files this page loaded without being able to check them. Shown in the page's diagnostics. */
export const uncheckedFiles = () => [...unchecked];

export function createLoader(config, onProgress = () => {}) {
  const pending = new Map();
  return {load(name) {
    if (pending.has(name)) return pending.get(name);
    const entry = Object.hasOwn(config.packages, name) && config.packages[name];
    const task = (async () => {
      if (!entry) throw new Error(`Unknown geometry package: ${name}`);
      onProgress(`Loading ${name}…`);
      // A corrupt manifest must not cause an unbounded allocation. The
      // largest raw package in this model is about 35 MiB.
      const validSize = n => Number.isSafeInteger(n) && n > 0 && n <= 128 * 1024 * 1024;
      if (!validSize(entry.bytes) || !validSize(entry.rawBytes)) throw new Error(name + ' has invalid package sizes');
      const payload = await loadDataFile(name, entry.file);
      if (typeof payload !== 'string' || payload.length !== Math.ceil(entry.bytes / 3) * 4)
        throw new Error(name + ' failed its compressed size check');
      const compressed = fromBase64(payload);
      if (compressed.byteLength !== entry.bytes) throw new Error(name + ' failed its compressed size check');
      if (crypto.subtle) {
        const digest = [...new Uint8Array(await crypto.subtle.digest('SHA-256', compressed))].map(x=>x.toString(16).padStart(2,'0')).join('');
        if(digest !== entry.sha256) throw new Error(`${name} failed its integrity check`);
      } else if (!unchecked.includes(name)) unchecked.push(name);
      if (!globalThis.DecompressionStream) throw new Error('This browser needs gzip streaming support. Use a current Chrome, Firefox or Safari.');
      const out = new Uint8Array(entry.rawBytes);
      const reader = new Blob([compressed]).stream().pipeThrough(new DecompressionStream('gzip')).getReader();
      let offset = 0;
      try {
        for (;;) {
          const {done, value} = await reader.read();
          if (done) break;
          if (value.byteLength > out.byteLength - offset) {
            await reader.cancel().catch(() => {});
            throw new Error(name + ' exceeds its declared size');
          }
          out.set(value, offset);
          offset += value.byteLength;
        }
        if (offset !== out.byteLength) throw new Error(name + ' is shorter than its declared size');
        return out.buffer;
      } finally {
        reader.releaseLock();
      }
    })();
    pending.set(name, task);
    task.catch(() => pending.delete(name));   // a failed load can be tried again
    return task;
  }};
}
