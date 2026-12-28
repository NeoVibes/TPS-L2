// Checks in tools/targets.mjs that once passed without evidence, run on the real measurements with one thing changed.
import './test_setup.mjs';
import assert from 'node:assert/strict';
import {VIEW, TARGETS, json} from '../tools/integrity.mjs';
import {readView} from '../tools/compare.mjs';
import {runChecks} from '../tools/targets.mjs';

const {measured, meta} = await readView(VIEW), targets = await json(TARGETS), copy = v => JSON.parse(JSON.stringify(v));
const check = (id, change = () => {}) => { const m = copy(measured), t = copy(targets); change(m.targets, id => t.targets.find(x => x.id === id)); return runChecks(t, m, meta).find(c => c.id === id); };

if (measured.targets.battery) {
  const room = 'cell.aa_diameter_max', radii = measured.targets.battery.free_radius;
  assert.equal(radii.length, 2); assert.equal(check(room).value, Math.round(2e4 * Math.min(...radii)) / 1e4);
  for (const gone of [[null, null], [radii[0], null], [null, radii[1]], [], [radii[0]], [Infinity, Infinity], [0, radii[1]]])
    assert.equal(check(room, m => { m.battery.free_radius = gone; }).status, 'no data', 'a battery channel nobody measured: ' + JSON.stringify(gone));
  assert.equal(check(room, m => { m.battery.free_radius = [6, 9]; }).status, 'fail', 'one narrow channel is enough to fail');
}

const motor = 'motor.never_reverses', real = check(motor);
assert.equal(typeof real.value, 'boolean'); assert.equal(real.status, real.value === targets.targets.find(t => t.id === motor).value ? 'pass' : 'fail');
for (const wanted of [true, false]) {
  const c = check(motor, (m, target) => { target(motor).value = wanted; });
  assert.equal(c.expected, wanted); assert.equal(c.status, c.value === wanted ? 'pass' : 'fail', 'the target decides, not the check');
}
console.log('Battery room and motor direction are judged by what was measured and what the target says.');

// Use an independent inventory. Check that a missing measurement cannot improve the result.
const good = {closed_solid: true, why_not_closed: '', shells: 1, expected_shells: 1, vertices: 4, faces: 4};
const broken = {...good, closed_solid: false, why_not_closed: 'open edges'};
const fixture = {targets: {}, parts: {BODY: good, TAPE: good, CELL: good},
  exterior: {early: {BODY: good}, intermediate: {BODY: good}}, cassette_detailed: {TAPE: good}};
const inventory = {parts: [{id: 'BODY', meshes: [{versions: ['early']}]}, {id: 'TAPE', meshes: []}, {id: 'CELL', meshes: []}],
  exterior: {default: 'later', versions: ['later', 'early', 'intermediate']}, alternatives: {cassette: {parts: [{id: 'TAPE'}]}}};
const topology = (change = () => {}) => {
  const m = copy(fixture);
  change(m);
  return runChecks({targets: []}, m, inventory).find(c => c.id === 'solids.single_closed_shell');
};
assert.equal(topology().status, 'pass');
for (const change of [
  m => { delete m.parts; }, m => { m.parts = {}; }, m => { delete m.parts.CELL; }, m => { m.parts.EXTRA = good; },
  m => { delete m.exterior.early; }, m => { delete m.exterior.intermediate.BODY; }, m => { delete m.cassette_detailed.TAPE; },
  m => { m.parts.CELL.closed_solid = 'false'; }, m => { m.parts.BODY.expected_shells = 2; },
  m => { m.parts.BODY.shells = 0; }, m => { m.parts.TAPE.faces = 0; }
]) assert.equal(topology(change).status, 'no data', String(change));
for (const change of [
  m => { m.parts.CELL = broken; }, m => { m.exterior.early.BODY = broken; }, m => { m.cassette_detailed.TAPE = broken; }
]) assert.equal(topology(change).status, 'fail', String(change));
const repeated = topology(m => { m.parts.BODY = m.exterior.early.BODY = m.cassette_detailed.TAPE = broken; });
assert.deepEqual(repeated.parts, ['BODY', 'TAPE']);
assert.equal(repeated.value, 2);
assert.deepEqual(repeated.allowed, [0, 0]);
console.log('All part owners and variants require topology results. Each affected owner counts once.');
