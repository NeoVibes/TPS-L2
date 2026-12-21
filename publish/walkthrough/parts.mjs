// Keep the longest software WebGL checks (model and cassetteCancel) apart.
// Each release job covers one part in one mode. Aim for 25 minutes or less.
// An unassigned check still runs in the final part and fails the coverage test.
export const PARTS = [
  ['model', 'opens', 'quickVisit', 'tour', 'versions'],
  ['cassetteCancel', 'keys', 'themeButton'],
  ['cassette', 'cassetteLoad', 'actions', 'links', 'fullscreen', 'missing-model', 'no-3d'],
  ['cassettePlay', 'looseItems', 'contrast', 'bench', 'drawers', 'rows', 'missing-file'],
  ['rearScrew', 'localAudio', 'parts', 'evidenceFilters', 'readout', 'transport'],
  ['demonstrations', 'headAndSockets', 'studio', 'cassetteEject'],
  ['viewLinks', 'displayCycle', 'delayedViews', 'power', 'views', 'appearance', 'sound'],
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
