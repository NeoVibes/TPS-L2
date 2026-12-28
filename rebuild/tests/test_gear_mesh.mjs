import './test_setup.mjs';
import assert from 'node:assert/strict';
import * as T from 'three';
import config from '../config/model.json' with {type:'json'};
import {createWindMesh} from '../viewer/gear-mesh.mjs';
import {reelSystem, reelTurns} from '../viewer/tape.mjs';

// Reproduce the viewer's rigid links on transitions between each pair of modes.
// Check the phase at the first possible contact of the tooth tips, through the
// rest of the swing and after the arm stops.
const model = globalThis.portableTapePlayerData.model.meta;
const lookup = id => model.parts.find(p => p.id === id);
const ids = ['DRV-012','DRV-013','DRV-021','DRV-023','DRV-014','DRV-011'];
const vector = a => new T.Vector3().fromArray(a);
const parts = ids.map(id => {
  const data = lookup(id);
  const poses = Object.fromEntries(Object.entries(data.poses).map(([key, [p, q, s]]) =>
    [key, {p: vector(p), q: new T.Quaternion().fromArray(q), s: vector(s)}]));
  const ref = Object.values(data.spin)[0];
  const reference = {axis: vector(ref.axis).normalize(), center: vector(ref.center)};
  const spin = Object.fromEntries(Object.entries(data.spin).map(([key, s]) =>
    [key, {rate: s.rate * reference.axis.dot(vector(s.axis).normalize())}]));
  const stop = poses.stop;
  return {data, reference, poses, spin, baseP: stop.p.clone(), baseQ: stop.q.clone(), phase: 0,
    stopMatrix: new T.Matrix4().compose(stop.p, stop.q, stop.s)};
});
const solve = createWindMesh(parts);
for (const p of parts) {
  assert.equal(createWindMesh(parts.filter(q => q !== p))().size, 0, 'Safe when missing ' + p.data.id);
  assert.equal(createWindMesh(parts.map(q => q === p ? {...p, reference: null} : q))().size, 0, 'Safe without a spin axis');
}
const reels = reelSystem(id => lookup(id)?.spin);
const modes = ['stop', 'play', 'ff', 'rew'];
const [gear, , , , takeup, supply] = parts;
const centre = (p, pose) => p.reference.center.clone().multiply(p.poses.stop.s)
  .applyQuaternion(pose?.q ?? p.baseQ).add(pose?.p ?? p.baseP);
const place = (p, start, end, x) => {
  const m = new T.Matrix4();
  for (const link of p.data.links || []) {
    const [a, ...t] = link.poses[start].map((v, j) => v * (1 - x) + link.poses[end][j] * x);
    const pivot = vector(link.pivot);
    m.multiply(new T.Matrix4().makeTranslation(pivot.clone().add(vector(t))))
     .multiply(new T.Matrix4().makeRotationAxis(vector(link.axis).normalize(), a))
     .multiply(new T.Matrix4().makeTranslation(pivot.clone().negate()));
  }
  m.multiply(p.stopMatrix).decompose(p.baseP, p.baseQ, new T.Vector3());
};
let frames = 0, engaged = 0;
for (const fps of [5, 12, 24, 30, 60, 120, 240]) for (const start of modes) for (const end of modes) {
  if (start === end) continue;
  const held = reelTurns(.49, start, .334, {moving: true, loaded: true});
  let pos = held.position;
  for (const p of parts) {
    p.phase = reels.phase(p.data.id, p.spin[start], start, .334, held.turned);
    place(p, start, start, 0);
  }
  solve(true);
  const tooth = {};   // the engaged tooth in the frame before: a whole-tooth slip keeps every phase check happy
  for (let j = 0; j <= fps; j++) {
    const dt = j ? 1 / fps : 0;
    const moved = reelTurns(pos, end, dt, {moving: true, loaded: true});
    pos = moved.position;
    const x = j === fps ? 1 : 1 - Math.exp(-config.viewer.poseSmoothingRate * j / fps);
    for (const p of parts) {
      p.phase += reels.phase(p.data.id, p.spin[end], end, dt, moved.turned);
      place(p, start, end, x);
    }
    const saved = parts.map(p => p.phase);
    const angles = solve();
    const [a, b, pinion, tyre, f, r] = parts.map(p => angles.get(p.data.id) ?? p.phase);
    assert.deepEqual(parts.map(p => p.phase), saved, 'Display correction preserves the integrated turns');
    assert.equal(angles.size, 4);
    assert.ok(Math.abs(a * 26 - b * 33) < 1e-8 && Math.abs(a * 26 - pinion * 28) < 1e-8 && pinion === tyre);
    for (const [mate, mode, teeth, spin] of [[takeup, 'ff', 26, f], [supply, 'rew', 15, -r]]) {
      const now = centre(mate).sub(centre(gear));
      const ref = centre(mate, mate.poses[mode]).sub(centre(gear, gear.poses[mode]));
      if (Math.hypot(now.x, now.y) - Math.hypot(ref.x, ref.y) > .61) { delete tooth[mode]; continue; }
      const swing = Math.atan2(now.y * ref.x - now.x * ref.y, now.x * ref.x + now.y * ref.y);
      const q = gear.baseQ.clone().multiply(gear.poses[mode].q.clone().invert());
      const arm = 2 * Math.atan2(q.z, q.w);
      const pitch = (teeth * (arm - a - swing) + 60 * (spin - swing)) / (2 * Math.PI);
      assert.ok(Math.abs(pitch - Math.round(pitch)) < 1e-7, [start, end, fps, j, 'teeth out of phase'].join(' '));
      assert.ok(Math.round(pitch) === (tooth[mode] ?? Math.round(pitch)), [start, end, fps, j, 'skipped a whole tooth'].join(' '));
      tooth[mode] = Math.round(pitch);
      engaged++;
    }
    frames++;
  }
}
assert.ok(engaged > 0);
console.log('Winding train aligned in', engaged, 'engaged samples across', frames, 'frames.');
