// tools/compare.mjs on two small made-up kits: what only one kit has is a difference, what was not compared is said,
// and two comparisons at once do not mix.
import './test_setup.mjs';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdtempSync, mkdirSync, writeFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {gzipSync} from 'node:zlib';
import {ROOT} from '../tools/integrity.mjs';
import {compareKits, compareViews} from '../tools/compare.mjs';

const home = mkdtempSync(path.join(tmpdir(), 'tps-l2-compare-'));
const copy = v => JSON.parse(JSON.stringify(v));
// One triangle, three normals and three indices, as a full-detail export and as the page's package.
const triangle = size => Buffer.concat([Buffer.from(new Float32Array([0, 0, 0, size, 0, 0, 0, size, 0]).buffer), Buffer.from(new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]).buffer), Buffer.from(new Uint32Array([0, 1, 2]).buffer)]);
const mesh = {p: [0, 9], n: [36, 9], i: [72, 3], m: 0}, part = {id: 'PART', name: 'PART', package: 'body', poses: {stop: [[0, 0, 0]]}, spin: {}, meshes: [mesh]};
const motion = {controls: {tone: {travelMm: 3}}, active_owner_ids: ['PART']};
const working = {'native-checks.json': {frame: 1}, 'inventory.json': {helper_geometry: []}, 'motion.json': {rate: 5, native_dependencies: [], native_constraints: [], native_parenting: []}};
function kit(name, {size = 1, moves = motion, full = null, files = working} = {}) {
  const dir = path.join(home, name), view = path.join(dir, 'view/geometry'), exports = path.join(dir, 'rebuild/build/exports'), packed = gzipSync(triangle(size));
  mkdirSync(view, {recursive: true});
  const script = (id, value) => 'portableTapePlayerLoaded(' + JSON.stringify(id) + ',' + JSON.stringify(value) + ');\n';
  const entry = file => ({file, sha256: createHash('sha256').update(packed).digest('hex')});
  writeFileSync(path.join(view, 'model.js'), script('model', {meta: {parts: [part], materials: [{name: 'blue'}], alternatives: {cassette: {parts: []}}}, ...(moves ? {motion: moves} : {}), packages: {body: entry('body.js'), cassette: entry('cassette.js')}}));
  for (const id of ['body', 'cassette']) writeFileSync(path.join(view, id + '.js'), script(id, packed.toString('base64')));
  if (full) {
    mkdirSync(exports, {recursive: true});
    writeFileSync(path.join(exports, 'model.json'), JSON.stringify({parts: [part]})); writeFileSync(path.join(exports, 'model.bin.gz'), gzipSync(triangle(full)));
    for (const [file, value] of Object.entries(files)) writeFileSync(path.join(exports, file), JSON.stringify(value));
  }
  return dir;
}
try {
  const a = kit('a', {full: 1}), same = kit('same', {full: 1}), wide = kit('wide', {size: 2, full: 2}), still = kit('still', {moves: null, full: 1}), download = kit('download'), detail = kit('detail', {full: 2});
  const run = (one, two) => spawnSync(process.execPath, [path.join(ROOT, 'tools/compare.mjs'), one, two], {encoding: 'utf8'});
  let r = await compareKits(a, same);
  assert(r.equivalent && !r.notCompared.length, JSON.stringify(r.differences));
  assert.match(run(a, same).stdout, /IDENTICAL: every part, pose and motion sample/);

  // Motion that only one kit has, whichever it is, and whichever way the kits are compared.
  for (const [one, two] of [[a, still], [still, a]]) {
    r = await compareKits(one, two); assert(!r.equivalent); assert.deepEqual(r.differences.map(d => d.where), ['motion']);
    assert(!(await compareViews(path.join(one, 'view'), path.join(two, 'view'))).equivalent);
  }
  assert((await compareKits(still, still)).equivalent, 'two kits without motion are alike');
  // A list of native constraints that only one kit has.
  const lists = copy(working); delete lists['motion.json'].native_constraints;
  r = await compareKits(a, kit('no-list', {full: 1, files: lists})); assert.deepEqual(r.differences, [{where: 'motion.native_constraints', what: 'removed'}]);

  // A download has no working files. That is no difference, but the result says they were not compared.
  for (const [one, two] of [[a, download], [download, a]]) {
    r = await compareKits(one, two); assert(r.equivalent); assert.equal(r.notCompared.length, 1);
    const told = run(one, two); assert.equal(told.status, 0); assert.match(told.stdout, /NOT compared working files/); assert.doesNotMatch(told.stdout, /every part, pose and motion sample/);
  }
  // A change that only the full-detail export shows is reported, not a crash.
  const told = run(a, detail); assert.equal(told.status, 1, told.stderr); assert.equal(told.stderr, ''); assert.match(told.stdout, /PART: full detail moved up to 1\.0000 mm/);

  // Two comparisons at once.
  const [equal, unequal, again] = await Promise.all([compareKits(a, same), compareKits(a, wide), compareViews(path.join(a, 'view'), path.join(same, 'view'))]);
  assert(equal.equivalent && again.equivalent, 'an identical pair stays identical beside a different one'); assert(!unequal.equivalent);
} finally { rmSync(home, {recursive: true, force: true}); }
console.log('Comparing kits: motion on one side, missing working files, full-detail changes and two comparisons at once are reported as they are.');
