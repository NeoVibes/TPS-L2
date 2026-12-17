// Resolve drive constants once, when the module that owns the calculation
// loads. A comparison can supply a scalar without a second register entry.
import register from '../../edit/targets.json' with {type: 'json'};

export function createDriveLookup(file) {
  const byId = new Map();
  for (const row of file.targets) {
    if (typeof row.id !== 'string' || !row.id.trim() || row.id !== row.id.trim())
      throw Error('Drive register entry has an invalid or missing id');
    if (byId.has(row.id)) throw Error('Duplicate drive register id ' + row.id);
    byId.set(row.id, row);
  }
  return function driveNumber(id) {
    const row = byId.get(id), label = 'Drive input "' + id + '" ';
    if (!row) throw Error(label + 'is missing from edit/targets.json');
    if (row.role === 'planned') throw Error(label + 'is planned and cannot drive the current model');
    if (Object.hasOwn(row, 'role') && row.role !== 'source') throw Error(label + 'has unknown role "' + row.role + '"');
    if ('range' in row) throw Error(label + 'is a range, which has no single drive value');
    if (!Number.isFinite(row.value)) throw Error(label + 'must be a finite numeric scalar');
    return row.value;
  };
}

export const driveNumber = createDriveLookup(register);
