import {lstatSync, realpathSync, statSync} from 'node:fs';
import path from 'node:path';

/** Resolve links before creating anything. Compare directory identities as realpath can preserve case aliases. */
export function outputFolder(kit, requested, names) {
  const root = statSync(kit, {bigint: true});
  const message = 'Choose an output folder outside the kit.';
  let existing = path.resolve(requested);
  if (existing === kit || existing.startsWith(kit + path.sep)) throw Error(message);
  const missing = [];
  while (!lstatSync(existing, {throwIfNoEntry: false})) {
    const parent = path.dirname(existing);
    if (parent === existing) throw Error('Output folder has no accessible parent.');
    missing.unshift(path.basename(existing));
    existing = parent;
  }
  const physical = realpathSync.native(existing);
  for (let current = physical; ; current = path.dirname(current)) {
    const info = statSync(current, {bigint: true});
    if (info.dev === root.dev && info.ino === root.ino) throw Error(message);
    if (current === path.dirname(current)) break;
  }
  const folder = path.join(physical, ...missing);
  // An existing archive or checksum could itself link back into the kit.
  for (const name of names) {
    const file = lstatSync(path.join(folder, name), {throwIfNoEntry: false});
    if (file && (!file.isFile() || file.nlink !== 1)) throw Error('Refusing to replace a link or special file: ' + name);
  }
  return folder;
}
