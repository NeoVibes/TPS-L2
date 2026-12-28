import './test_setup.mjs';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {createOperatingState, advanceOperating, autoStopProgress, dispatchOperating} from '../viewer/operating-state.mjs';
import {driveFrame, spinIncrement} from '../viewer/motion-rules.mjs';
import {planShutoff, camProgress, camLift, shutoffWeights} from '../viewer/shutoff.mjs';
import {createDrive} from '../viewer/transmission.mjs';
import {SIDE_SECONDS} from '../viewer/tape.mjs';

const parts = globalThis.portableTapePlayerData.model.meta.parts.map(data => ({data, spin:data.spin, phase:0}));
const {transmission, cam} = createDrive(parts);
const rate = transmission.play.rate.get(cam.data.id);
assert.equal(cam.spin.play.rate, rate);
const turn = 2*Math.PI, pitch = turn / 9;
const wrapped = a => a - turn * Math.round(a / turn);
const near = (a, b, eps = 1e-7) => assert(Math.abs(a - b) < eps, a + ' versus ' + b);
const frame = (s, dt) => {
  const f = driveFrame(s, dt, cam, transmission);
  advanceOperating(s, dt, cam, f);
  cam.phase += spinIncrement(cam, f, s);
  return f;
};
const create = seconds => createOperatingState({view:'assembled', explode:0, radial:0, mode:'play', speed:1, tapePosition:1 - seconds * transmission.play.speed / SIDE_SECONDS});
const angles = new Set();
let sampled = 0;
assert.deepEqual(planShutoff(null), {elapsed:0});
for (let i = 0; i < 1440; i++) {
  cam.phase = (i / 1440 - 2) * turn;
  const cycle = planShutoff(cam);
  const start = cam.phase + cycle.lead;
  near(wrapped(start * 9), 0);
  const slot = (Math.round(start / pitch) % 9 + 9) % 9;
  assert([8,0].includes(slot));
  angles.add(slot);
  near(cycle.motor * rate - cycle.lead, 3 * pitch);
  assert(cycle.duration > cycle.motor && cycle.lead > 0);
  for (const t of [0,.1,.4,.7,1]) {
    const progress = camProgress({...cycle, elapsed:(cycle.lead + 3*pitch*t) / rate});
    near(progress.trip, t);
    if (t >= .1) near(progress.mesh, 1);
  }
}
assert.equal(angles.size, 2);
// Check the analytic motion against the independent triangle sections
// measured in Blender. A faceted rib reaches slightly less between vertices.
const assessment = JSON.parse(readFileSync('../view/assessment-results.json', 'utf8'));
const native = assessment.checks.filter(c => c.id.startsWith('shutoff.'));
assert.equal(native.length, 8);
// This vertex-distance check is a proxy. A correct release animation does not prove physical contact.
// The reference suite separately verifies the exact distance for the shipped geometry.
const release = native.find(c => c.id === 'shutoff.piece_pushes_release_lever');
assert.deepEqual(release.allowed, [0, 0.15]);
assert.equal(release.unit, 'mm');
assert(Number.isFinite(release.value) && release.value >= 0 && release.value <= 0.9787, 'missing or wider release gap');
assert.equal(release.status, release.value <= release.allowed[1] ? 'pass' : 'fail');
for (const c of native) if (c !== release) assert.equal(c.status, 'pass', c.id);
const duty = native.find(c => c.id === 'shutoff.rib_rocks_the_lever');
assert.deepEqual(duty.allowed, [34, 40]);
assert.equal(duty.class, 'photo-measured');
assert.equal(duty.unit, '%');
let off = 0;
for (let i = 0; i < 36000; i++) if (camLift(i * turn / 36000) > 0) off++;
near(off / 360, duty.value, .2);
for (let i = 0; i <= 360; ++i) {
  const phase = i * turn/360, lift = camLift(phase);
  assert(lift>=0 && lift<=1);
  assert.equal(lift > 0, i >= 144 && i <= 274);
  if (i === 200) assert(lift > .999);
  const weights = pull => Object.fromEntries(shutoffWeights('detector', phase, {pull, mesh:0, trip:0}));
  near(weights(0).shutoff_meshed,1);
  near(weights(1).shutoff_out, lift);
  near(weights(1).play, 1-lift);
}
for (const fps of [5, 12, 30, 60, 120]) for (let i = 0; i < 360; i += 3) {
  const lead = .173;
  cam.phase = i * turn / 360;
  const start = cam.phase;
  const cycle = planShutoff(cam, lead);
  const s = create(lead);
  const expected = start + (cycle.motor + lead) * rate;
  for (let j = 0; j < fps * 8 && s.mode !== 'stop'; j++) {
    frame(s, 1 / fps);
    if (!s.autoStop) continue;
    const progress = autoStopProgress(s);
    const {mesh, trip} = progress;
    if (trip > 0 && mesh > 0) near(wrapped((cam.phase - 3 * pitch * trip) * 9), 0);
    if (s.autoStop.elapsed >= cycle.motor) near(cam.phase, expected);
    for (const role of ['lever','detector','release']) {
      const weights = shutoffWeights(role, cam.phase, progress);
      near(weights.reduce((sum, [,w]) => sum + w, 0), 1);
      assert(weights.every(([,w]) => w >= 0 && w <= 1));
    }
    sampled++;
  }
  assert.equal(s.mode, 'stop');
  near(cam.phase, expected);
  cam.phase = start;
  const coarse = create(lead);
  frame(coarse, 10);
  assert.equal(coarse.mode, 'stop');
  near(cam.phase, expected);
}
for (const speed of [.05, .5, 1, 2]) {
  cam.phase = 2.37;
  const s = create(0);
  const cycle = planShutoff(cam);
  s.speed = speed;
  frame(s, cycle.motor * .95 / speed);
  const stalled = cam.phase;
  s.cells = false;
  frame(s, 60);
  near(cam.phase, stalled);
  s.cells = true;
  dispatchOperating(s, {type:'pause', paused:true});
  frame(s, 60);
  near(cam.phase, stalled);
  dispatchOperating(s, {type:'pause', paused:false});
  frame(s, 10 / speed);
  assert.equal(s.mode, 'stop');
  near(cam.phase, 2.37 + cycle.motor * rate);
}
console.log('Shut-off verified for 1,440 initial angles and', sampled, 'stalled samples.');
