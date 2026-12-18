import './test_setup.mjs';
import assert from 'node:assert/strict';
import {Box3, Matrix4, PerspectiveCamera, Quaternion, Vector3} from 'three';
import config from '../config/model.json' with {type: 'json'};
import {createOperatingState, dispatchOperating, powerSource} from '../viewer/operating-state.mjs';
import {createBatteryHandling} from '../viewer/battery-handling.mjs';
import {BATTERY_DOOR_PART_IDS} from '../viewer/door-motion.mjs';

// The real cells, cover and player bounds, with the cover's travel set by hand: no browser clock or timeout.
const model = globalThis.portableTapePlayerData.model.meta;
const plugAssemblies = new Set(Object.values(config.accessories.plugs).map(plug => plug.assembly));
const isCell = p => p.accessory && !plugAssemblies.has(p.data.assembly);
const parts = model.parts.map(data => {
  const poses = Object.fromEntries(Object.entries(data.poses).map(([key, [p, q, s]]) => [key,
    {p: new Vector3(...p), q: new Quaternion(...q), s: new Vector3(...s)}]));
  const {p, q, s} = poses.stop;
  return {data, poses, stopMatrix: new Matrix4().compose(p, q, s), accessory: config.accessories.assemblies.includes(data.assembly)};
});
const cells = parts.filter(isCell);
assert.equal(cells.length, 2, 'the pair of cells');
assert(parts.some(p => BATTERY_DOOR_PART_IDS.includes(p.data.id)), 'the battery cover');
const box = list => list.reduce((b, p) => b.union(new Box3(new Vector3(...p.data.authoritativeBounds.min), new Vector3(...p.data.authoritativeBounds.max))), new Box3());
const seat = box(cells), body = box(parts.filter(p => !p.accessory && !p.data.is_cassette && p.data.authoritativeBounds));

function fixture(matches, {cameraX = 1} = {}) {
  const state = createOperatingState({view: 'assembled', uiMode: 'operate', section: 'off', subsystem: 'all', tour: -1, paused: true});
  const camera = new PerspectiveCamera(32, 1, .1, 6000);
  camera.position.set(0, 0, -340 * cameraX); camera.lookAt(0, 0, 0); camera.updateMatrixWorld();
  let open = false, fits = 0;
  const ui = {}, $ = id => ui[id] ??= {focus() { ui[id].focused = true; }, setAttribute() {}};
  const c = createBatteryHandling({$, state, stage: {camera}, parts, reducedMotion: {matches}, invalidate() {}, isCell,
    coverOpen: () => state.batteryOpen && open, openCover: () => dispatchOperating(state, {type: 'battery-door', open: true}),
    setCells: on => { state.cells = on; }, fit: () => { fits++; }, hitTest: () => null});
  return {state, ui, c, cover: value => { open = value; }, fits: () => fits};
}

let cases = 0;
for (const matches of [false, true]) {
  const {state, ui, c, cover, fits} = fixture(matches);
  assert.equal(powerSource(state), 'AA');
  // Taking the cells out opens a shut cover first and waits for its exact end.
  c.request(false);
  assert.equal(c.phase, 'opening');
  assert(state.batteryOpen, 'the cover is asked to open');
  c.step(30);
  assert(state.cells, 'elapsed time alone cannot take the cells out');
  cover(true); c.step(.01);
  assert.equal(c.phase, 'lifting');
  assert.equal(state.cells, false, 'out as they leave the case');
  assert.equal(powerSource(state), null, 'no power without the cells');
  assert.equal(fits(), 1, 'the camera takes the loose cells in');
  assert(c.shown && c.active);
  c.step(1);
  assert.equal(c.phase, 'moving');
  assert(seat.max.z + c.offset.z < box(parts.filter(p => BATTERY_DOOR_PART_IDS.includes(p.data.id))).min.z, 'clear of the closed cover before moving across');
  assert.equal(c.offset.x, 0, 'no sideways move until clear of the case');
  assert.equal(c.offset.y, 0, 'the cells line up with the case once clear of the pads');
  c.step(1);
  assert.equal(c.phase, 'resting');
  assert(c.offset.equals(c.rest));
  const resting = c.restBounds();
  assert(resting.min.x > body.max.x || resting.max.x < body.min.x, 'beside the player, not in it');
  assert(!resting.intersectsBox(body));
  assert.equal(ui.batteryTools.hidden, false, 'Insert batteries shows while they are out');
  assert.equal(ui.insertCells.disabled, false);
  // A closed cover reopens before the cells go back; a reversal sends them back to rest.
  dispatchOperating(state, {type: 'battery-door', open: false}); cover(false);
  c.request(true);
  assert.equal(c.phase, 'opening');
  assert(state.batteryOpen);
  c.step(30);
  assert.equal(state.cells, false);
  dispatchOperating(state, {type: 'battery-door', open: false});
  c.step(1); c.step(1);
  assert.equal(c.phase, 'resting', 'closing the cover cancels the insertion');
  c.request(true); cover(true);
  c.step(.01); c.step(1);
  assert.equal(c.phase, 'seating');
  assert.equal(state.cells, false, 'still out until seated');
  if (!matches) {
    c.step(.1); c.cancel();
    assert.equal(c.phase, 'lifting', 'a late cancellation lifts the cells out first');
    c.step(1); c.step(1);
    assert.equal(c.phase, 'resting');
    c.request(true); c.step(.01); c.step(1);
  }
  c.step(1);
  assert.equal(c.phase, 'idle');
  assert.equal(c.offset.length(), 0);
  assert(state.cells && state.batteryOpen);
  assert.equal(powerSource(state), 'AA');
  assert.equal(ui.batteryTools.hidden, true);
  // Keyboard insertion returns focus to the stage.
  c.request(false); c.step(.01); c.step(1); c.step(1);
  c.request(true, true); c.step(.01); c.step(1); c.step(1);
  assert(state.cells && ui.canvas.focused, 'focus returns to the model');
  // Duplicate requests while moving are ignored; leaving the assembled view puts the cells away as before.
  c.request(false); c.step(.01);
  c.request(false); c.request(true);
  assert.equal(c.phase, 'lifting');
  c.step(1); c.step(1);
  state.view = 'exploded'; c.sync();
  assert.equal(c.phase, 'idle');
  assert(!c.shown && c.offset.length() === 0 && !state.cells);
  state.view = 'assembled'; c.sync();
  assert.equal(c.phase, 'resting', 'back in the player, the cells rest beside it again');
  cases++;
}
// The cells rest on the screen's right, away from a loose cassette.
for (const cameraX of [1, -1]) for (const cassette of [0, 1, -1]) {
  const stage = {camera: new PerspectiveCamera(32, 1, .1, 6000)};
  stage.camera.position.set(0, 0, -340 * cameraX); stage.camera.lookAt(0, 0, 0); stage.camera.updateMatrixWorld();
  const state = createOperatingState({view: 'assembled', uiMode: 'operate', section: 'off', subsystem: 'all', tour: -1});
  if (cassette) stage.cassette = {active: true, rest: new Vector3(cassette * 120, 0, 0)};
  const ui = {}, $ = id => ui[id] ??= {};
  let open = false;
  const d = createBatteryHandling({$, state, stage, parts, reducedMotion: {matches: true}, invalidate() {}, isCell,
    coverOpen: () => open, openCover: () => { state.batteryOpen = true; open = true; }, setCells: on => { state.cells = on; }, fit() {}, hitTest: () => null});
  d.request(false); d.step(.01); d.step(1); d.step(1);
  const right = new Vector3().setFromMatrixColumn(stage.camera.matrixWorld, 0).x >= 0 ? 1 : -1;
  const expected = cassette && cassette === right ? -right : right;
  assert.equal(Math.sign(d.rest.x), expected, `camera ${cameraX}, cassette ${cassette}`);
  cases++;
}
// A refit moves the resting place: the cells glide there with the camera, wholly behind the player and the
// open cover when they change sides. Reduced motion moves them at once.
const openCover = parts.filter(p => BATTERY_DOOR_PART_IDS.includes(p.data.id)).reduce((b, p) => {
  const {p: position, q, s} = p.poses.battery_open;
  return b.union(box([p]).applyMatrix4(new Matrix4().compose(position, q, s).multiply(p.stopMatrix.clone().invert())));
}, new Box3());
for (const matches of [false, true]) {
  const {c, cover} = fixture(matches);
  c.request(false); cover(true); c.step(.01); c.step(1); c.step(1);
  assert.equal(c.phase, 'resting');
  const right = new Vector3(-1, 0, 0);   // the fixture's camera looks at the back
  for (const [label, next, player] of [['further out', right, body.clone().expandByScalar(20)], ['the other side', right.clone().negate(), body]]) {
    const from = c.offset.clone();
    c.placeRest(next, player);
    assert(!c.rest.equals(from) && c.moving, label + ': a new resting place to glide to');
    let largest = 0, behind = false;
    for (let i = 0; i < 60 && c.moving; i++) {
      const last = c.offset.clone();
      c.step(1 / 60);
      largest = Math.max(largest, c.offset.distanceTo(last));
      const at = seat.clone().translate(c.offset);
      if (at.max.x > body.min.x && at.min.x < body.max.x) {
        behind = true;
        assert(at.max.z < Math.min(body.min.z, openCover.min.z), label + ': crosses behind the player and the open cover');
      }
    }
    assert(!c.moving && c.offset.equals(c.rest) && c.phase === 'resting', label + ': arrives and stays at rest');
    if (matches) assert.equal(largest, from.distanceTo(c.rest), label + ': reduced motion moves at once');
    else {
      assert(largest < from.distanceTo(c.rest) / 5, label + ': no jump');
      assert.equal(behind, label === 'the other side', label + ': crosses behind only when changing sides');
    }
    cases++;
  }
}
// Angle buttons cancel the current action before fitting a new view. A late
// change of destination must not move an almost finished curve wholesale.
for (const phase of ['moving', 'returning']) {
  const {c, cover, state} = fixture(false);
  c.request(false); cover(true); c.step(.01); c.step(1);
  if (phase === 'returning') {
    c.step(1);
    c.request(true); c.step(.01); c.step(.15); c.cancel();
  }
  c.step(phase === 'moving' ? .33 : .19);
  assert.equal(c.phase, phase);
  const from = c.offset.clone();
  c.cancel();
  c.placeRest(new Vector3(1, 0, 0));
  assert(from.x < 0 && c.rest.x > 0);
  const limit = from.distanceTo(c.rest) / 5;
  let crossed = false;
  for (let i = 0; i < 60 && c.moving; i++) {
    const last = c.offset.clone();
    c.step(1 / 60);
    assert(c.offset.distanceTo(last) < limit, phase + ': no jump when a preset changes sides');
    if (last.x < 0 && c.offset.x >= 0) {
      crossed = true;
      assert(seat.max.z + c.offset.z < Math.min(body.min.z, openCover.min.z), 'clear the open cover');
    }
  }
  assert(crossed && !c.moving && c.offset.equals(c.rest) && c.phase === 'resting', phase + ': reached the new side');
  assert.equal(powerSource(state), null);
  cases++;
}
// An interrupted insertion must retrace the stagger without a jump.
{
  const {c,cover} = fixture(false);
  c.request(false); cover(true); c.step(0); c.step(.24); c.step(.42);
  c.request(true); c.step(0); c.step(.42); c.step(.16);
  assert.equal(c.phase,'seating');
  const at = cells.map(p=>c.offsetFor(p).clone());
  assert(at[0].z !== at[1].z, 'one cell leads between the folded pads');
  c.cancel(); c.step(0);
  assert.equal(c.phase,'lifting');
  cells.forEach((p,i)=>assert(c.offsetFor(p).equals(at[i])));
  c.step(.24);
  assert(cells.every(p=>c.offsetFor(p).equals(c.offset)));
  cases++;
}
console.log('BATTERY HANDLING PASS', cases);
