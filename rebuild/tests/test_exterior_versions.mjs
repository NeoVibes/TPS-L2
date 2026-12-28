// The three exterior versions: one choice shows exactly its own lettering, the shells are shared except the door,
// the default version is the model as it was before versions existed, and the table of versions in
// edit/targets.json says what the model shows.
import './test_setup.mjs';
import assert from 'node:assert/strict';
import {Quaternion, Vector3} from 'three';
import {VIEW, json, TARGETS, serviceCatalog} from '../tools/integrity.mjs';
import {readView, fingerprint, exteriorStateParts} from '../tools/compare.mjs';
import {shownIn, defaultMeshes, exteriorStates, defaultExteriorMeta} from '../viewer/exterior.mjs';
import {versionProblems, catalogStateProblems, listRows, fingerprintKey} from '../tools/confirmation.mjs';

const view = await readView(VIEW), meta = view.meta, exterior = meta.exterior, release = await json('config/release.json'), targetFile = await json(TARGETS);
assert(exterior.versions.length >= 2 && exterior.default === exterior.versions[0], 'the first choice is the default');
assert.deepEqual(release.exteriors.map(e => e.id), exterior.versions, 'every version has its label, in the same order');
for (const e of release.exteriors) assert(e.label && e.lettering && /about/.test(e.serials), e.id + ': serial ranges are given as approximate');
assert.match(release.exteriorNote, /lettering/i);

// Tags: lettering pieces and the doors carry them, and each names some but not all versions.
const tagged = meta.parts.flatMap(p => p.meshes.filter(m => m.versions).map(m => ({part: p.id, ...m})));
assert(tagged.length > 0);
for (const m of tagged) {
  assert(m.versions.length > 0 && m.versions.length < exterior.versions.length && m.versions.every(v => exterior.versions.includes(v)), m.piece + ': ' + m.versions);
  assert(m.piece, m.part + ': a version-specific mesh says which piece it is');
}
const positions = [...new Set(tagged.map(m => m.part))].sort();
assert.deepEqual(positions, ['EXT-010', 'EXT-020', 'EXT-030', 'GRL-001'], 'only the four exterior positions differ between versions');

// Every version shows exactly one state of each position, and the states partition the versions.
for (const id of positions) {
  const part = meta.parts.find(p => p.id === id), states = exteriorStates(part, exterior);
  assert.deepEqual(states.flatMap(s => s.versions).sort(), [...exterior.versions].sort(), id);
  assert.equal(states.filter(s => s.base).length, 1);
  for (const v of exterior.versions) assert.equal(states.filter(s => s.versions.includes(v)).length, 1, id + ' has one state in ' + v);
  // The shell itself is in every state: the untagged meshes.
  const shell = part.meshes.filter(m => !m.versions);
  assert.equal(shell.length > 0, id !== 'EXT-030', id + ': only the door has a body for each version');
  for (const s of states) for (const m of shell) assert(s.meshes.includes(m), id + ': the shell is shared');
}
assert.deepEqual(exteriorStates(meta.parts.find(p => p.id === 'BAY-052'), exterior), [], 'a part with no version-specific lettering has no states');
assert.equal(shownIn({}, 'early'), true); assert.equal(shownIn({versions: ['later']}, 'early'), false);

// The default version is the plain model: no tags, no extra materials, and its own triangle count.
const plain = defaultExteriorMeta(meta);
assert(!('exterior' in plain) && plain.parts.every(p => p.meshes.every(m => !('versions' in m) && !('piece' in m))));
assert.equal(plain.triangles, plain.parts.reduce((n, p) => n + p.meshes.reduce((k, m) => k + m.i[1] / 3, 0), 0));
assert(plain.materials.length < meta.materials.length, 'materials only other versions use come after all the others');
for (const p of meta.parts) assert.deepEqual(defaultMeshes(p, exterior).map(m => m.m).filter(i => i >= plain.materials.length), [], p.id);

// The table of versions agrees with the model, and disagreement in either direction is noticed.
assert.deepEqual(versionProblems(targetFile, meta), []);
const copy = v => JSON.parse(JSON.stringify(v));
const wrongTable = copy(targetFile); wrongTable.versions.areas.find(a => a.area === 'Back').early = wrongTable.versions.areas.find(a => a.area === 'Back').later;
assert.match(versionProblems(wrongTable, meta).join(' | '), /EXT-010.*but the model shows/);
const wrongModel = copy(meta); for (const p of wrongModel.parts) if (p.id === 'EXT-030') for (const m of p.meshes) delete m.versions;
assert.match(versionProblems(targetFile, wrongModel).join(' | '), /EXT-030.*but the model shows/);
const missing = copy(targetFile); missing.versions.areas = missing.versions.areas.filter(a => a.part !== 'GRL-001');
assert.match(versionProblems(missing, meta).join(' | '), /GRL-001 shows different lettering .* but is not in the table/);
// Nothing in the table may be called "not yet modelled": every area it lists is in the model, as the checks above show.
assert(!JSON.stringify(targetFile.versions).toLowerCase().includes('not yet modelled'));

// Fingerprints: the default state under the part's own ID, every other state under its own name.
const prints = fingerprint(view);
for (const p of exteriorStateParts(meta)) assert(prints.parts[p.id], p.id);
assert.equal(fingerprintKey('EXT-030', 'later', prints.parts), 'EXT-030');
assert.equal(fingerprintKey('EXT-030', 'intermediate+early', prints.parts), 'exterior intermediate+early EXT-030');
assert.notEqual(prints.parts['EXT-030'].shape, prints.parts['exterior intermediate+early EXT-030'].shape);
// Recolouring a piece of lettering changes the state that shows it, and nothing else.
const tinted = structuredClone(meta), green = tagged.find(m => m.versions.join() === 'intermediate' && m.part === 'GRL-001');
tinted.materials[green.m].color = [1, 0, 0];
const reprints = fingerprint({...view, meta: tinted});
assert.deepEqual(Object.keys(prints.parts).filter(id => JSON.stringify(prints.parts[id]) !== JSON.stringify(reprints.parts[id])), ['exterior intermediate GRL-001']);
assert.equal(reprints.settings, prints.settings);

// Rows and service-manual numbers follow the states.
const catalog = await serviceCatalog(), rows = listRows(view, catalog);
assert.deepEqual(catalogStateProblems(catalog, rows), []);
const row = id => rows.find(r => r.row_id === id);
assert(row('EXT-030/later').manual_part_no.includes('X-3568-711-2') && !row('EXT-030/later').manual_part_no.includes('X-3568-711-0'));
assert(row('EXT-030/intermediate+early').manual_part_no.includes('X-3568-711-0'));
assert.equal(row('EXT-020/early').manual_part_no, '', 'the manual has no separate number for the early upper panel');
const bad = copy(catalog); bad[0].partStates = {'EXT-030': ['no such state']};
assert.match(catalogStateProblems(bad, rows).join(' | '), /EXT-030\/no such state/);

// Compare the three versions in the exported geometry. Coordinates are mm in the part's own frame.
// Each part is then set where the model places it.
function points(part, mesh) {
  const [at, q, size] = part.poses.stop, turn = new Quaternion(...q);
  return drawn(part, mesh).map(p => new Vector3(...p).multiply({x: size[0], y: size[1], z: size[2]}).applyQuaternion(turn).toArray().map((v, k) => v + at[k]));
}
function drawn(part, mesh) {
  const buffer = view.packages[part.package], q = new Uint16Array(buffer.buffer.slice(buffer.byteOffset + mesh.p[0], buffer.byteOffset + mesh.p[0] + mesh.p[1] * 2)), out = [];
  for (let i = 0; i < q.length; i += 3) out.push([0, 1, 2].map(k => q[i + k] * mesh.pscale[k] + mesh.pmin[k]));
  return out;
}
function triangles(part, mesh) {
  const buffer = view.packages[part.package], pts = points(part, mesh), at = buffer.byteOffset + mesh.i[0];
  const index = mesh.indexType === 'u16' ? new Uint16Array(buffer.buffer.slice(at, at + mesh.i[1] * 2)) : new Uint32Array(buffer.buffer.slice(at, at + mesh.i[1] * 4)), out = [];
  for (let i = 0; i < index.length; i += 3) out.push([pts[index[i]], pts[index[i + 1]], pts[index[i + 2]]]);
  return out;
}
const area = faces => faces.reduce((sum, [a, b, c]) => { const u = [0, 1, 2].map(k => b[k] - a[k]), v = [0, 1, 2].map(k => c[k] - a[k]); return sum + Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 2; }, 0);
const box = pts => { const b = [[Infinity, -Infinity], [Infinity, -Infinity], [Infinity, -Infinity]]; for (const p of pts) for (const k of [0, 1, 2]) { if (p[k] < b[k][0]) b[k][0] = p[k]; if (p[k] > b[k][1]) b[k][1] = p[k]; } return b; };
// Early control keys still carry their dark lettering on the shared moulding.
{
  const id = 'GRL-001', piece = 'ART • legends print';
  const part = meta.parts.find(p => p.id === id), print = part.meshes.find(m => m.piece === piece), pb = box(points(part, print));
  const sizes = pb.map(([lo, hi]) => hi - lo), flat = sizes.indexOf(Math.min(...sizes)), plane = pb[flat][0];    // the print is flat: this is the axis it faces along
  assert(sizes[flat] < 0.005, piece + ' is flat');
  // The moulded letters under it: shell points just beneath the print, inside its outline (with a 1 mm margin).
  const shell = part.meshes.filter(m => !m.versions).flatMap(m => points(part, m)), sb = box(shell), sign = Math.sign(plane - (sb[flat][0] + sb[flat][1]) / 2);
  const under = shell.filter(p => (plane - p[flat]) * sign > 0 && (plane - p[flat]) * sign < 0.04 && [0, 1, 2].every(k => k === flat || p[k] > pb[k][0] - 1 && p[k] < pb[k][1] + 1));
  assert(under.length > 1000, piece + ' has moulded letters beneath it (' + under.length + ' points)');
  const ub = box(under);
  for (const k of [0, 1, 2]) if (k !== flat) {
    const drift = Math.abs((ub[k][0] + ub[k][1]) / 2 - (pb[k][0] + pb[k][1]) / 2);
    assert(drift < 0.05, piece + ' is centred on the moulded letters to ' + drift.toFixed(3) + ' mm');
    const wider = (pb[k][1] - pb[k][0]) - (ub[k][1] - ub[k][0]);
    assert(wider > -0.01 && wider < 0.1, piece + ' covers the moulded letters and reaches ' + wider.toFixed(3) + ' mm beyond them in all');
  }
  const gap = (plane - ub[flat][sign > 0 ? 1 : 0]) * sign;
  assert(gap > 0.005 && gap < 0.03, piece + ' sits ' + gap.toFixed(3) + ' mm outside the letters');
  const top = ub[flat][sign > 0 ? 1 : 0], faces = part.meshes.filter(m => !m.versions).flatMap(m => triangles(part, m))
    .filter(t => t.every(p => Math.abs(p[flat] - top) < 0.002 && [0, 1, 2].every(k => k === flat || p[k] > pb[k][0] - 1 && p[k] < pb[k][1] + 1)));
  const printed = area(triangles(part, print)), moulded = area(faces);
  assert(Math.abs(printed - moulded) < moulded * 0.03, piece + ' covers ' + printed.toFixed(2) + ' mm², the moulded letters ' + moulded.toFixed(2) + ' mm²');
}

// Rear lettering is registered to the flat blue panel, independently of the lettering on the front door.
// Photo estimates use its top seam at 57.6 mm, silver edge at 28.35 mm and first rib at -28.8 mm, before the panel is placed.
{
  const rear = meta.parts.find(p => p.id === 'EXT-010'), at = rear.poses.stop[0];
  const relief = rear.meshes.find(m => m.piece === 'ART • rear STEREO relief');
  const ink = rear.meshes.find(m => m.piece === 'ART • rear STEREO print');
  assert.deepEqual(relief.versions, ['later', 'intermediate']);
  assert.deepEqual(ink.versions, ['early']);
  const shell = rear.meshes.filter(m => !m.versions);
  assert(shell.some(m => m.m === relief.m) && ink.m !== relief.m, 'blue moulding and contrasting print');
  const surface = box(shell.flatMap(m => points(rear, m)))[2][0];
  assert(Math.abs(surface - at[2] + 14.84) < 0.005, 'no leftover moulding on the Early shell');
  const rb = box(points(rear, relief)), ib = box(points(rear, ink));
  assert(rb[2][1] > surface && Math.abs(surface - rb[2][0] - 0.094) < 0.005, 'blue relief meets the rear skin');
  assert(ib[2][1] - ib[2][0] < 0.005 && Math.abs(surface - ib[2][0] - 0.02) < 0.005, 'flat early print');
  const screw = meta.parts.find(p => p.id === 'SCR-R01');
  const screwEdge = box(screw.meshes.flatMap(m => points(screw, m)))[0][0];
  for (const [[left, right], [bottom, top]] of [rb, ib]) {
    assert(Math.abs(right - left - 45) < .6 && Math.abs(top - bottom - 9) < .5, 'rear STEREO size');
    assert(Math.abs(28.35 + at[0] - (left + right) / 2 - 30.4) < .5, 'offset from silver seam');
    assert(Math.abs(57.6 + at[1] - (top + bottom) / 2 - 9) < .4, 'offset from top seam');
    assert(screwEdge - right > 2 && left - at[0] + 28.8 > 3.5, 'clear of screw and first rib');
  }
  const crest = points(rear, relief).filter(p => p[2] < surface - .09);
  for (const [a, b, c] of triangles(rear, ink)) {
    const x = (a[0] + b[0] + c[0]) / 3, y = (a[1] + b[1] + c[1]) / 3;
    assert(crest.some(p => (p[0] - x) ** 2 + (p[1] - y) ** 2 < .4 ** 2), 'white outline follows the same six glyphs');
  }
}
// The door is pressed: each version has one closed sheet with its letters raised outside and hollow inside.
{
  const part = meta.parts.find(p => p.id === 'EXT-030'), of = v => part.meshes.filter(m => shownIn(m, v)), at = part.poses.stop[0];
  assert.deepEqual(of('intermediate'), of('early'));
  assert.equal(of('later').filter(m => of('early').includes(m)).length, 0, 'the two doors share nothing');
  const words = {later: [['SONY', 33.7, 5.8, -15.14, 39.75], ['WALKMAN', 40.8, 6.43, -11.22, -53.04]], early: [['STEREO', 35.1, 7.15, -14.8, 33.3]]};
  for (const version of ['later', 'early']) {
    const all = of(version), white = all.filter(m => meta.materials[m.m].name.startsWith('Artwork')), tops = white.flatMap(m => triangles(part, m)), sheet = all.filter(m => !white.includes(m)).flatMap(m => triangles(part, m));
    const solid = (version === 'later' ? view.measured.parts : view.measured.exterior[version])['EXT-030'];
    assert(solid.closed_solid && solid.shells === 1, version + ' door is one closed sheet');
    const middle = t => [0, 1, 2].map(k => (t[0][k] + t[1][k] + t[2][k]) / 3 - at[k]), level = 14.84;
    for (const t of tops) assert(Math.abs(middle(t)[2] - level - .2) < .015, version + ' letter tops stand 0.2 mm out');
    // behind every letter top the inside of the sheet is hollow by as much, so the metal keeps its thickness
    const floors = sheet.filter(t => { const [, , z] = middle(t); return z > 14.45 && z < 14.52 && Math.max(...t.map(p => p[2])) - Math.min(...t.map(p => p[2])) < .02; });
    const outside = area(tops), inside = area(floors);
    assert(inside / outside > .6 && inside / outside < 1, version + ' hollows follow the letters: ' + (inside / outside).toFixed(3));
    for (const [word, wide, high, x, y] of [...words[version], ['arrow', 7, 17.05, 10.4, -8.45]]) {
      const b = box(tops.filter(t => { const m = middle(t); return Math.abs(m[0] - x) < wide / 2 + 1 && Math.abs(m[1] - y) < high / 2 + 1; }).flat());
      assert(Math.abs(b[0][1] - b[0][0] - wide) < .1 && Math.abs(b[1][1] - b[1][0] - high) < .1, version + ' ' + word + ' size');
      assert(Math.abs((b[0][0] + b[0][1]) / 2 - at[0] - x) < .1 && Math.abs((b[1][0] + b[1][1]) / 2 - at[1] - y) < .1, version + ' ' + word + ' place');
    }
  }
  // The black plate inside hides STEREO and leaves the ends of SONY and WALKMAN in sight, as on two bare doors.
  const plate = meta.parts.find(p => p.id === 'EXT-032'), b = box(plate.meshes.flatMap(m => points(plate, m))), top = b[1][1] - at[1], foot = b[1][0] - at[1];
  assert(top > 33.3 + 7.15 / 2 && top < 39.75 + 5.8 / 2 - 2, 'plate, headphone end ' + top.toFixed(2));
  assert(foot < -53.04 + 6.43 / 2 && foot > -53.04 - 6.43 / 2 + 1, 'plate, foot end ' + foot.toFixed(2));
}
const lettering = (id, piece) => { const part = meta.parts.find(p => p.id === id), mesh = part.meshes.find(m => m.piece === piece), sizes = box(points(part, mesh)).map(([lo, hi]) => hi - lo).sort((a, b) => b - a); return {proportion: sizes[1] / sizes[0], covered: area(triangles(part, mesh)) / (sizes[0] * sizes[1])}; };
const back = lettering('EXT-010', 'ART • rear STEREO print');
assert(Math.abs(back.proportion - .207) < .003 && Math.abs(back.covered - .359) < .01, 'rear STEREO ' + JSON.stringify(back));
// On top (viewer axes: 0 across, 1 up, 2 toward the front). Positions come from one photograph of two top panels,
// scaled by the distance between the two sockets.
{
  const upper = meta.parts.find(p => p.id === 'EXT-020'), sockets = meta.parts.find(p => p.id === 'JCK-01'), green = sockets.meshes.flatMap(m => points(sockets, m));
  const top = Math.max(...green.map(p => p[1])), rings = green.filter(p => p[1] > top - 0.05);      // the green rings as seen from above
  // The small labels at the headphone sockets stand clear of the sockets in every version.
  for (const v of exterior.versions) {
    const labels = upper.meshes.filter(m => /Headphone [AB]$|GUYS/.test(m.piece || '') && shownIn(m, v));
    assert(labels.length, v + ' has labels at the headphone sockets');
    let nearest = Infinity;
    for (const m of labels) for (const p of points(upper, m)) for (const r of rings) nearest = Math.min(nearest, Math.hypot(p[0] - r[0], p[2] - r[2]));
    assert(nearest > 1 && nearest < 3, v + ': the socket labels stand ' + nearest.toFixed(2) + ' mm from the sockets');
  }
  // The OPERATION lamp, through its own hole in the panel. With the sockets 12 mm apart it reads 2.0 mm right of socket B and 13.85 mm behind them.
  const middle = (rings.reduce((s, p) => s + p[0], 0) / rings.length), [socketA, socketB] = [-1, 1].map(s => box(rings.filter(p => (p[0] - middle) * s > 0)).map(([lo, hi]) => (lo + hi) / 2)), scale = (socketB[0] - socketA[0]) / 12;
  const lamp = meta.parts.find(p => p.id === 'EXT-061'), resin = points(lamp, lamp.meshes.find(m => meta.materials[m.m].operationIndicator)), panel = upper.meshes.filter(m => !m.versions).flatMap(m => points(upper, m));
  const panelTop = Math.max(...panel.map(p => p[1])), dome = box(resin.filter(p => p[1] > panelTop)), axis = [(dome[0][0] + dome[0][1]) / 2, (dome[2][0] + dome[2][1]) / 2], stem = (dome[0][1] - dome[0][0]) / 2;
  assert(Math.abs(axis[0] - socketB[0] - 2.0 * scale) < 0.3 && Math.abs(socketB[2] - axis[1] - 13.85 * scale) < 0.3, 'the lamp is ' + (axis[0] - socketB[0]).toFixed(2) + ' mm right of socket B and ' + (socketB[2] - axis[1]).toFixed(2) + ' mm behind it');
  const rim = panel.filter(p => p[1] > panelTop - 0.7).map(p => Math.hypot(p[0] - axis[0], p[2] - axis[1])).filter(r => r < 1.2);
  assert(rim.length >= 64 && Math.min(...rim) > stem + 0.05, 'the lamp stands in a hole of its own: ' + rim.length + ' points of the panel within 1.2 mm, the nearest ' + Math.min(...rim, 9).toFixed(2) + ' mm from its axis');
  // Its label is the white lettering level with it, and ends to its left.
  const words = upper.meshes.filter(m => !m.versions).map(m => box(points(upper, m))).filter(b => b[1][1] - b[1][0] < 0.01 && Math.abs((b[2][0] + b[2][1]) / 2 - axis[1]) < 0.6);
  assert.equal(words.length, 1, 'one label is level with the lamp');
  const gap = axis[0] - stem - words[0][0][1];
  assert(gap > 1 && gap < 2.2, 'OPERATION ends ' + gap.toFixed(2) + ' mm left of the lamp');
  // Inside, the lamp's body stays clear of the servo board, above it or beside it.
  const board = meta.parts.find(p => p.id === 'SB-001'), slab = box(board.meshes.flatMap(m => points(board, m))), body = box(resin);
  const room = Math.max(...[0, 1, 2].map(k => Math.max(body[k][0] - slab[k][1], slab[k][0] - body[k][1])));
  assert(room > 0.1, 'the lamp clears the servo board by ' + room.toFixed(2) + ' mm');
}
console.log('Exterior versions:', exterior.versions.join(', '), '|', tagged.length, 'version-specific meshes on', positions.length, 'parts | table and model agree');
