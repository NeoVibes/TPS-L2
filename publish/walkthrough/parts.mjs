// The walkthrough in four parts, one GitHub job each per mode. Grouped by measured time so that each part takes
// about 20 minutes with software WebGL. When a part grows past about 25 minutes, move a check to a shorter part.
// A check no part names runs in the last part, so a new check is never left out.
export const PARTS = [
  ['model', 'cassetteEject', 'themeButton', 'opens', 'tour', 'demonstrations', 'studio', 'quickVisit'],
  ['cassetteCancel', 'parts', 'transport', 'keys', 'versions', 'localAudio', 'evidenceFilters'],
  ['cassette', 'cassetteLoad', 'actions', 'power', 'views', 'links', 'fullscreen', 'missing-model', 'no-3d', 'viewLinks', 'delayedViews', 'displayCycle'],
  ['cassettePlay', 'looseItems', 'contrast', 'bench', 'appearance', 'drawers', 'sound', 'missing-file', 'rows', 'rearScrew', 'readout', 'headAndSockets'],
];

/** The names among `names` that run in `part` (1 to PARTS.length). Fails on a name that is in two parts or is not a check. */
export function checksInPart(names, part) {
  const listed = PARTS.flat();
  const twice = listed.filter((name, i) => listed.indexOf(name) !== i);
  if (twice.length) throw Error('in more than one part: ' + twice.join(', '));
  const unknown = listed.filter(name => !names.includes(name));
  if (unknown.length) throw Error('no such check: ' + unknown.join(', '));
  if (!Number.isInteger(part) || part < 1 || part > PARTS.length) throw Error('choose a part from 1 to ' + PARTS.length);
  return names.filter(name => PARTS[part - 1].includes(name) || (part === PARTS.length && !listed.includes(name)));
}
