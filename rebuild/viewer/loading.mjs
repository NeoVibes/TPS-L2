// Loads geometry files when they are first needed, checks them and unpacks them.
import {loadDataFile} from './data.mjs';

const fromBase64 = text => Uint8Array.fromBase64 ? Uint8Array.fromBase64(text) : Uint8Array.from(atob(text), c => c.charCodeAt(0));

// A browser offers its checksum function only to a page it trusts: one opened from disk, served from this
// computer, or served over https. Elsewhere (plain http on a local network) a file loads unchecked, and its name is kept here.
const unchecked = [];
/** The geometry files this page loaded without being able to check them. Shown in the page's diagnostics. */
export const uncheckedFiles = () => [...unchecked];

export function createLoader(config, onProgress = () => {}) {
  const pending = new Map();
  return {load(name) {
    if (pending.has(name)) return pending.get(name);
    const entry = config.packages[name];
    const task = (async () => {
      if (!entry) throw new Error(`Unknown geometry package: ${name}`);
      onProgress(`Loading ${name}…`);
      const compressed = fromBase64(await loadDataFile(name, entry.file));
      if (crypto.subtle) {
        const digest = [...new Uint8Array(await crypto.subtle.digest('SHA-256', compressed))].map(x=>x.toString(16).padStart(2,'0')).join('');
        if(digest !== entry.sha256) throw new Error(`${name} failed its integrity check`);
      } else if (!unchecked.includes(name)) unchecked.push(name);
      if (!globalThis.DecompressionStream) throw new Error('This browser needs gzip streaming support. Use a current Chrome, Firefox or Safari.');
      return new Response(new Blob([compressed]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    })();
    pending.set(name, task);
    task.catch(() => pending.delete(name));   // a failed load can be tried again
    return task;
  }};
}
