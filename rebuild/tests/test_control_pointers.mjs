import './test_setup.mjs';
import assert from 'node:assert/strict';
import { installControlPointers, bindHoldButton } from '../viewer/control-pointers.mjs';
import { projectedDragValue } from '../viewer/model-controls.mjs';
import { createServiceBench } from '../viewer/service-bench.mjs';
import { servicePlan, serviceMotion } from '../viewer/service-session.mjs';
import { Scene, PerspectiveCamera, Group } from 'three';

// A small target model that implements the event behavior relevant to this
// controller: capture-before-bubble ordering, immediate propagation stopping,
// preventDefault and pointer ownership. It is not a substitute for browser QA.
class FakeTarget {
  constructor() { this.listeners = new Map(); this.style = {}; this.captures = new Set(); this.captureLog = []; }
  addEventListener(type, callback, options = false) {
    const capture = typeof options === 'boolean' ? options : Boolean(options.capture);
    const list = this.listeners.get(type) || [];
    list.push({ callback, capture }); this.listeners.set(type, list);
  }
  emit(type, data = {}) {
    const event = { type, target: this, button: 0, pointerId: 1, clientX: 10, clientY: 20,
      defaultPrevented: false, immediateStopped: false,
      preventDefault() { this.defaultPrevented = true; },
      stopImmediatePropagation() { this.immediateStopped = true; }, ...data };
    for (const { callback } of [...(this.listeners.get(type) || [])].sort((a, b) => Number(b.capture) - Number(a.capture))) {
      callback(event); if (event.immediateStopped) break;
    }
    return event;
  }
  setPointerCapture(id) { this.captures.add(id); this.captureLog.push(['set', id]); }
  hasPointerCapture(id) { return this.captures.has(id); }
  releasePointerCapture(id) {
    if (!this.captures.delete(id)) throw new Error(`Pointer ${id} was not captured`);
    this.captureLog.push(['release', id]);
    // Immediate dispatch deliberately stresses idempotence against a reentrant
    // lostpointercapture. Browsers may deliver this after pointer-up instead.
    this.emit('lostpointercapture', { pointerId: id });
  }
}

const controls = {
  'EXT-030': { label: 'Cassette cover' },
  'MEDIA-001': { label: 'Insert cassette', cassette: true },
  'CTL-03': { label: 'Play' },
  'CTL-05': { label: 'Left volume', drag: true },
  'CTL-07': { label: 'Hot Line', hold: true },
  'CTL-08': { label: 'Tone', drag: true, toggle: true },
};
function harness(options = {}) {
  const canvas = new FakeTarget(), actions = [], inspected = [], hints = [], orbitEvents = [], orbitChanges = [];
  canvas.ownerDocument = new FakeTarget();
  let orbit = true, active = options.enabled ?? true, axis = options.axis ?? [{ x: 0, y: 100 }, { x: 0, y: 0 }];
  let hitCount = 0, currentValue = options.value ?? .5;
  // Simulate OrbitControls' existing bubble listeners. The control handlers are
  // installed after these and still must run first because they use capture.
  for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel']) canvas.addEventListener(type, event => {
    if (orbit) orbitEvents.push([type, event.pointerId]);
  });
  const api = installControlPointers({
    canvas, panMode: options.panMode, cassette: options.cassette, hitTest: event => {
      hitCount++;
      return event.hit === undefined ? { partId: options.partId ?? 'CTL-03' } : event.hit;
    },
    describe: id => controls[id] || null, enabled: () => active, value: () => currentValue,
    projectedAxis: () => axis,
    activate: (...args) => { actions.push(args); if (args[1] === 'drag') currentValue = args[2]; },
    inspect: id => inspected.push(id), hint: text => hints.push(text),
    setOrbitEnabled: enabled => { orbit = enabled; orbitChanges.push(enabled); },
  });
  return { canvas, api, get hitCount() { return hitCount; }, actions, inspected, hints, orbitEvents, orbitChanges,
    set enabled(value) { active = value; }, set axis(value) { axis = value; }, get orbit() { return orbit; } };
}

const checks = [], failures = [];
function check(name, run) {
  try { run(); checks.push(name); }
  catch (error) { failures.push({ name, message: error.message }); }
}
const approx = (a, b) => assert.ok(Math.abs(a - b) < 1e-10, `${a} != ${b}`);

check('A tap operates a control once without stealing the camera pointer', () => {
  const h = harness(), down = h.canvas.emit('pointerdown');
  assert.equal(down.defaultPrevented, false); assert.equal(down.immediateStopped, false);
  assert.equal(h.orbit, true); assert.equal(h.canvas.hasPointerCapture(1), false);
  h.canvas.emit('pointermove', { clientX: 12 });
  h.canvas.emit('pointerup', { clientX: 12 });
  assert.deepEqual(h.actions, [['CTL-03', 'click']]);
  assert.deepEqual(h.canvas.captureLog, []); assert.deepEqual(h.orbitChanges, []);
  assert.deepEqual(h.orbitEvents, [['pointerdown', 1], ['pointerup', 1]]);
  h.canvas.emit('pointerup'); h.api.cancel(); assert.equal(h.actions.length, 1);
});
check('Dragging the lid or a button turns the model, including an out-and-back drag in Parts', () => {
  for (const partId of ['EXT-030', 'CTL-03']) for (const enabled of [true, false]) {
    const h = harness({partId, enabled});
    h.canvas.emit('pointerdown');
    h.canvas.emit('pointerup', { pointerId: 77 });
    h.canvas.emit('pointermove', { clientX: 100 });
    h.canvas.emit('pointermove');
    h.canvas.emit('pointerup');
    assert.deepEqual(h.actions, []); assert.deepEqual(h.inspected, []); assert.equal(h.orbit, true);
    assert.deepEqual(h.orbitEvents.filter(e => e[1] === 1).map(e => e[0]), ['pointerdown','pointermove','pointermove','pointerup']);
    assert.equal(h.hitCount, 1);
  }
});
check('A coalesced motion or an up far from the start cancels the pending tap', () => {
  for (const end of [{clientX:60}, {getCoalescedEvents: () => [{clientX:50,clientY:20}]}]) {
    const h = harness({partId:'EXT-030'});
    h.canvas.emit('pointerdown'); h.canvas.emit('pointerup', end);
    assert.deepEqual(h.actions, []); assert.deepEqual(h.inspected, []);
  }
});
check('Pinching on the lid hands both touches to the camera and cancels the tap', () => {
  const h = harness({partId:'EXT-030'});
  for (const pointerId of [1,2]) h.canvas.emit('pointerdown', {pointerId, pointerType:'touch'});
  for (const pointerId of [2,1]) h.canvas.emit('pointermove', {pointerId, pointerType:'touch'});
  for (const pointerId of [1,2]) h.canvas.emit('pointerup', {pointerId, pointerType:'touch'});
  assert.deepEqual(h.orbitEvents, [['pointerdown',1],['pointerdown',2],['pointermove',2],['pointermove',1],['pointerup',1],['pointerup',2]]);
  assert.deepEqual(h.actions, []); assert.deepEqual(h.inspected, []); assert.equal(h.hitCount, 1);
  h.canvas.emit('pointerdown'); h.canvas.emit('pointerup');
  assert.deepEqual(h.actions, [['EXT-030','click']]);
});
check('Camera modifiers and pan mode bypass controls, inspection, and hover hit testing', () => {
  for (const partId of ['CTL-05', 'CTL-07', 'EXT-030', 'MEDIA-001']) for (const enabled of [true,false]) {
    for (const modifier of ['shiftKey', 'ctrlKey', 'metaKey', 'panMode']) {
      const h = harness({partId, enabled, panMode: () => modifier === 'panMode'});
      const event = {[modifier]:true};
      h.canvas.emit('pointermove', event); assert.equal(h.canvas.style.cursor, 'move');
      h.canvas.emit('pointerdown', event);
      h.canvas.emit('pointermove'); h.canvas.emit('pointerup');
      assert.equal(h.hitCount, 0); assert.deepEqual(h.actions, []); assert.deepEqual(h.inspected, []);
      assert.deepEqual(h.orbitEvents.map(e=>e[0]), ['pointermove','pointerdown','pointermove','pointerup']);
      assert.deepEqual(h.canvas.captureLog, []);
    }
  }
});
function looseCassette() {
  const events = [], h = harness({partId:'MEDIA-001', cassette:{
    grab(hit, event) { events.push(['grab', hit.partId, event.pointerId]); },
    move(event) { events.push(['move', event.clientX, event.clientY]); },
    release(event, moved) { events.push(['release', event.clientX, event.clientY, moved]); },
    cancel() { events.push(['cancel']); },
  }});
  h.events = events;
  return h;
}
check('A five-pixel cassette wobble is one captured tap, including a touch tap', () => {
  for (const pointerType of ['mouse','touch']) {
    const h = looseCassette(), pos = {pointerType, clientX:13, clientY:24};
    h.canvas.emit('pointerdown', {pointerType});
    assert.ok(h.canvas.hasPointerCapture(1));
    h.canvas.emit('pointermove', pos);
    h.canvas.emit('pointerup', pos);
    assert.deepEqual(h.events, [['grab','MEDIA-001',1], ['release',13,24,false]]);
    assert.deepEqual(h.actions, []); assert.deepEqual(h.orbitEvents, []);
    assert.deepEqual(h.orbitChanges, [false,true]);
    assert.deepEqual(h.canvas.captureLog, [['set',1],['release',1]]);
  }
});
check('A loose cassette tracks both axes, even back to its starting point, and drops at the release point', () => {
  const h = looseCassette();
  h.canvas.emit('pointerdown');
  h.canvas.emit('pointermove', {clientX:15});
  h.canvas.emit('pointermove', {clientX:15,clientY:21});
  h.canvas.emit('pointermove');
  h.canvas.emit('pointerup', {clientX:11,clientY:18});
  h.canvas.emit('pointerup');
  assert.deepEqual(h.events, [['grab','MEDIA-001',1],['move',15,21],['move',10,20],['release',11,18,true]]);
  assert.deepEqual(h.actions, []); assert.deepEqual(h.inspected, []);
  for (const end of [{clientX:16}, {getCoalescedEvents: () => [{clientX:16,clientY:20}]}]) {
    const h = looseCassette();
    h.canvas.emit('pointerdown'); h.canvas.emit('pointerup', end);
    assert.deepEqual(h.events.at(-1), ['release',end.clientX ?? 10,20,true]);
  }
});
check('Interruption cancels a loose cassette exactly once and restores camera control', () => {
  for (const event of ['pointercancel','lostpointercapture','external-cancel','outside','modifier']) {
    const h = looseCassette();
    h.canvas.emit('pointerdown'); h.canvas.emit('pointermove', {clientX:80});
    if (event === 'external-cancel') h.api.cancel();
    else if (event === 'outside') h.canvas.ownerDocument.emit('pointerup');
    else if (event === 'modifier') h.canvas.emit('pointerup', {shiftKey:true});
    else h.canvas.emit(event);
    h.api.cancel(); h.canvas.emit('pointerup');
    assert.deepEqual(h.events, [['grab','MEDIA-001',1],['move',80,20],['cancel']], event);
    assert.deepEqual(h.actions, []); assert.equal(h.canvas.captures.size, 0);
    assert.deepEqual(h.orbitChanges, [false,true]);
    h.canvas.emit('pointerdown', {hit:null}); h.canvas.emit('pointerup');
    assert.deepEqual(h.orbitEvents.slice(-2), [['pointerdown',1],['pointerup',1]]);
  }
});
check('A second touch on or outside the model cancels the drag without starting a turn or inserting', () => {
  for (const outside of [false,true]) {
    const h = looseCassette(), second = outside ? h.canvas.ownerDocument : h.canvas;
    h.canvas.emit('pointerdown', {pointerType:'touch'});
    h.canvas.emit('pointermove', {pointerType:'touch',clientY:80});
    second.emit('pointerdown', {pointerType:'touch',pointerId:2});
    assert.equal(h.canvas.captures.size, 0); assert.deepEqual(h.orbitChanges, [false,true]);
    for (const pointerId of [2,1]) {
      h.canvas.emit('pointermove', {pointerId,pointerType:'touch',clientY:40});
      (pointerId === 2 ? second : h.canvas).emit('pointerup', {pointerId,pointerType:'touch'});
    }
    assert.deepEqual(h.events, [['grab','MEDIA-001',1],['move',10,80],['cancel']]);
    assert.deepEqual(h.actions, []); assert.deepEqual(h.orbitEvents, []);
    h.canvas.emit('pointerdown'); h.canvas.emit('pointerup');
    assert.deepEqual(h.events.at(-1), ['release',10,20,false]);
  }
});
check('A second pointer cannot click a button while interrupting a cassette drag', () => {
  for (const click of [true,false]) {
    const h = looseCassette(), doc = h.canvas.ownerDocument;
    const button = {pointerId:2, target:new FakeTarget()};
    h.canvas.emit('pointerdown');
    h.canvas.emit('pointermove', {clientX:70});
    doc.emit('pointerdown', button);
    doc.emit('pointerup', button);
    assert(!doc.emit('click', {pointerId:-1, detail:0}).defaultPrevented);
    if (click) {
      const e = doc.emit('click', button);
      assert(e.defaultPrevented && e.immediateStopped);
    }
    h.canvas.emit('pointerup');
    doc.emit('pointerdown', button);
    doc.emit('pointerup', button);
    assert(!doc.emit('click', button).defaultPrevented, 'fresh press must work even after a missing click');
  }
});
check('Cancelled or interrupted lid taps do not operate a control', () => {
  for (const end of ['pointercancel','lostpointercapture','blur','outside']) {
    const h = harness({partId:'EXT-030'});
    h.canvas.emit('pointerdown');
    if (end === 'blur') h.api.cancel();
    else if (end === 'outside') h.canvas.ownerDocument.emit('pointerup');
    else h.canvas.emit(end);
    h.canvas.emit('pointerup');
    assert.deepEqual(h.actions, []); assert.deepEqual(h.inspected, []);
  }
});
check('Right-button input does not start a physical control gesture', () => {
  const h = harness(); const event = h.canvas.emit('pointerdown', { button: 2 });
  assert.equal(event.defaultPrevented, false); assert.equal(h.orbit, true);
  assert.equal(h.canvas.captures.size, 0); h.canvas.emit('pointerup', { button: 2 }); assert.deepEqual(h.actions, []);
});
check('Inspection and empty surfaces retain orbit; inspection clicks do not operate a control', () => {
  const h = harness({ enabled: false }); h.canvas.emit('pointerdown'); h.canvas.emit('pointerup');
  assert.deepEqual(h.inspected, ['CTL-03']); assert.deepEqual(h.actions, []);
  assert.deepEqual(h.orbitEvents, [['pointerdown', 1], ['pointerup', 1]]);
  const empty = harness(); empty.canvas.emit('pointerdown', { hit: null }); empty.canvas.emit('pointermove', { clientX: 70 }); empty.canvas.emit('pointerup', { clientX: 70 });
  assert.deepEqual(empty.actions, []); assert.deepEqual(empty.inspected, []); assert.equal(empty.orbitEvents.length, 3);
  const body = harness({ partId: 'EXT-010' }); body.canvas.emit('pointerdown'); body.canvas.emit('pointerup');
  assert.deepEqual(body.inspected, ['EXT-010']); assert.deepEqual(body.actions, []);
});
check('Dragging uses the initial value and stable projected axis rather than accumulating deltas', () => {
  const h = harness({ partId: 'CTL-05' }); h.canvas.emit('pointerdown');
  h.canvas.emit('pointermove', { clientY: -5 }); approx(h.actions.at(-1)[2], .75);
  // A re-render may project the model differently; this gesture keeps its
  // original axis and original value, preventing feedback acceleration.
  h.axis = [{ x: 0, y: 0 }, { x: 100, y: 0 }];
  h.canvas.emit('pointermove', { clientY: -20 }); approx(h.actions.at(-1)[2], .9);
  h.canvas.emit('pointermove', { clientY: 1000 }); approx(h.actions.at(-1)[2], 0);
  h.canvas.emit('pointermove', { clientY: -1000 }); approx(h.actions.at(-1)[2], 1);
  h.canvas.emit('pointerup', { clientY: -1000 }); assert.equal(h.actions.some(action => action[1] === 'click'), false);
  assert.deepEqual(h.orbitEvents, []); assert.equal(h.orbit, true);
});
check('Drag projection follows reversed and horizontal model axes; end-on axes do not change values', () => {
  for (const [axis, move, expected] of [
    [[{ x: 0, y: 0 }, { x: 0, y: 100 }], { clientY: -5 }, .25],
    [[{ x: 0, y: 0 }, { x: 100, y: 0 }], { clientX: 35 }, .75],
  ]) {
    const h = harness({ partId: 'CTL-05', axis }); h.canvas.emit('pointerdown'); h.canvas.emit('pointermove', move);
    approx(h.actions.at(-1)[2], expected); h.api.cancel();
  }
  for (const [length, moves] of [[4, 0], [4.01, 1]]) {   // an axis of 4 px or less on screen is too close to end-on to drag along
    const axis = [{ x: 0, y: 0 }, { x: length, y: 0 }], h = harness({ partId: 'CTL-05', axis }); h.canvas.emit('pointerdown'); h.canvas.emit('pointermove', { clientX: 60 });
    assert.equal(h.actions.filter(a => a[1] === 'drag').length, moves, length + ' px');
    assert.equal(projectedDragValue({ startValue: .5, start: [10, 20], current: [60, 20], axisStart: [0, 0], axisEnd: [length, 0] }), moves ? 1 : .5, 'the helper agrees at ' + length + ' px');
  }
  const endOn = harness({ partId: 'CTL-05', axis: [{ x: 0, y: 0 }, { x: 1, y: 0 }] });
  endOn.canvas.emit('pointerdown'); endOn.canvas.emit('pointermove', { clientX: 99 }); assert.deepEqual(endOn.actions, []); endOn.api.cancel();
});
check('Tone clicks toggle while volume clicks do not; a moved Tone gesture only drags', () => {
  const tone = harness({ partId: 'CTL-08' }); tone.canvas.emit('pointerdown'); tone.canvas.emit('pointermove',{clientY:17}); tone.canvas.emit('pointerup');
  assert.deepEqual(tone.actions, [['CTL-08', 'click']]);
  const volume = harness({ partId: 'CTL-05' }); volume.canvas.emit('pointerdown'); volume.canvas.emit('pointerup'); assert.deepEqual(volume.actions, []);
  const drag = harness({ partId: 'CTL-08' }); drag.canvas.emit('pointerdown'); drag.canvas.emit('pointermove', { clientY: -40 }); drag.canvas.emit('pointerup');
  assert.equal(drag.actions.length, 1); assert.equal(drag.actions[0][1], 'drag');
});
check('A held Hot Line releases outside the canvas without click, with exactly one release', () => {
  const h = harness({ partId: 'CTL-07' }); h.canvas.emit('pointerdown');
  assert.deepEqual(h.actions, [['CTL-07', 'press']]);
  h.canvas.emit('pointerleave'); assert.equal(h.orbit, false);
  // Pointer capture routes the release back to this canvas even outside bounds.
  h.canvas.emit('pointerup', { clientX: -500, clientY: 1000 });
  assert.deepEqual(h.actions, [['CTL-07', 'press'], ['CTL-07', 'release']]); assert.equal(h.orbit, true);
});
check('Pointer cancellation, lost capture and external blur/hidden cancellation release Hot Line once', () => {
  for (const event of ['pointercancel', 'lostpointercapture', 'external-cancel']) {
    const h = harness({ partId: 'CTL-07' }); h.canvas.emit('pointerdown');
    if (event === 'external-cancel') h.api.cancel(); else h.canvas.emit(event);
    assert.deepEqual(h.orbitEvents, [], 'A control cancellation cannot be delivered as an Orbit cancellation');
    h.api.cancel(); h.canvas.emit('pointerup');
    assert.deepEqual(h.actions, [['CTL-07', 'press'], ['CTL-07', 'release']], event);
    assert.equal(h.orbit, true); assert.equal(h.canvas.captures.size, 0);
  }
});
check('A second pointer cancels the owned control before handing the gesture back to orbit', () => {
  for (const partId of ['CTL-07', 'CTL-05']) {
    const h = harness({ partId }); h.canvas.emit('pointerdown'); h.canvas.emit('pointerdown', { pointerId: 2 });
    assert.equal(h.orbit, true, `${partId}: second pointer should restore orbit`);
    // Retaining the old capture lets the controller swallow stale moves/up,
    // while the new pointer begins a valid fresh orbit gesture.
    assert.equal(h.canvas.hasPointerCapture(1), true);
    if (partId === 'CTL-07') assert.deepEqual(h.actions, [['CTL-07', 'press'], ['CTL-07', 'release']]);
    h.canvas.emit('pointermove', { pointerId: 1, clientX: 99 });
    h.canvas.emit('pointermove', { pointerId: 2, clientX: 99 });
    h.canvas.emit('pointerup', { pointerId: 1 }); h.canvas.emit('pointerup', { pointerId: 2 });
    assert.equal(h.canvas.hasPointerCapture(1), false);
    assert.deepEqual(h.orbitEvents, [['pointerdown', 2], ['pointermove', 2], ['pointerup', 2]], 'The old control pointer never enters the new orbit gesture');
    assert.equal(h.actions.some(action => action[1] === 'click'), false);
  }
});
check('Starting an ordinary two-pointer orbit cancels pending inspection without stealing its capture', () => {
  const h = harness({ enabled: false }); h.canvas.emit('pointerdown');
  // A real OrbitControls listener owns this capture; the control helper must
  // not release it merely because it recorded a possible inspection click.
  h.canvas.setPointerCapture(1); h.canvas.emit('pointerdown', { pointerId: 2 });
  assert.equal(h.canvas.hasPointerCapture(1), true);
  h.canvas.emit('pointerup'); h.canvas.emit('pointerup', { pointerId: 2 });
  assert.deepEqual(h.inspected, []); assert.deepEqual(h.actions, []);
  assert.deepEqual(h.orbitEvents, [['pointerdown', 1], ['pointerdown', 2], ['pointerup', 1], ['pointerup', 2]]);
});
check('Further pointers continue the current camera gesture and controls become available after every pointer lifts', () => {
  const h = harness({ partId: 'CTL-07' }); h.canvas.emit('pointerdown');
  h.canvas.emit('pointerdown', { pointerId: 2 });
  h.canvas.emit('pointerup', { pointerId: 1 });
  h.canvas.emit('pointerdown', { pointerId: 3 });
  assert.deepEqual(h.actions, [['CTL-07', 'press'], ['CTL-07', 'release']]);
  assert.equal(h.orbit, true, 'Third finger continues orbit instead of pressing Hot Line');
  h.canvas.emit('pointerup', { pointerId: 2 }); h.canvas.emit('pointerup', { pointerId: 3 });
  h.canvas.emit('pointerdown', { pointerId: 4 }); h.canvas.emit('pointerup', { pointerId: 4 });
  assert.deepEqual(h.actions, [['CTL-07', 'press'], ['CTL-07', 'release'], ['CTL-07', 'press'], ['CTL-07', 'release']]);
});
check('Outside-canvas pinch endings and external blur reset cannot leave stale orbit ownership', () => {
  for (const ending of ['pointerup', 'pointercancel', 'external-cancel']) {
    const h = harness({ partId: 'CTL-07' }); h.canvas.emit('pointerdown', { hit: null });
    h.canvas.emit('pointerdown', { pointerId: 2 });
    h.canvas.emit('pointerup', { pointerId: 1 });
    if (ending === 'external-cancel') h.api.cancel();
    else h.canvas.ownerDocument.emit(ending, { pointerId: 2, target: new FakeTarget() });
    h.canvas.emit('pointerdown', { pointerId: 3 }); h.canvas.emit('pointerup', { pointerId: 3 });
    assert.deepEqual(h.actions, [['CTL-07', 'press'], ['CTL-07', 'release']], ending);
  }
});
check('Cancellation belonging to a different pointer cannot release the active held control', () => {
  const h = harness({ partId: 'CTL-07' }); h.canvas.emit('pointerdown');
  h.canvas.emit('pointercancel', { pointerId: 2 }); h.canvas.emit('lostpointercapture', { pointerId: 2 });
  assert.deepEqual(h.actions, [['CTL-07', 'press']]); assert.equal(h.orbit, false);
  h.canvas.emit('pointerup'); assert.deepEqual(h.actions, [['CTL-07', 'press'], ['CTL-07', 'release']]);
});
check('Hover identifies controls and clears the hint on leaving without starting a gesture', () => {
  const h = harness({ partId: 'CTL-05' }); h.canvas.emit('pointermove', {buttons: 1});
  assert.equal(h.canvas.style.cursor, 'ns-resize'); assert.match(h.hints.at(-1), /drag/);
  h.canvas.emit('pointerleave'); assert.equal(h.hints.at(-1), '');
  h.enabled = false; h.canvas.emit('pointermove'); assert.equal(h.hitCount, 1); assert.equal(h.canvas.style.cursor, 'grab'); assert.equal(h.hints.at(-1), '');
  assert.deepEqual(h.actions, []);
});
check('The accessible hold button captures primary pointers and clears each hold on release or interruption', () => {
  for (const end of ['pointerup', 'pointercancel', 'lostpointercapture', 'blur', 'external-cancel']) {
    const button = new FakeTarget(), active = [], api = bindHoldButton(button, value => active.push(value));
    button.emit('pointerdown', { button: 2 }); assert.deepEqual(active, []);
    const event = button.emit('pointerdown'); assert.equal(event.defaultPrevented, true); assert.equal(button.hasPointerCapture(1), true);
    button.emit('pointerdown'); assert.deepEqual(active, [true], 'Duplicate down must not retrigger');
    if (end === 'external-cancel') api.cancel(); else button.emit(end);
    api.cancel(); button.emit('pointerup'); assert.deepEqual(active, [true, false], end);
  }
});
check('Space/Enter hold the accessible button without key-repeat toggles and blur releases a lost keyup', () => {
  for (const code of ['Space', 'Enter']) {
    const button = new FakeTarget(), active = []; bindHoldButton(button, value => active.push(value));
    button.emit('keydown', { code: 'ArrowDown' }); assert.deepEqual(active, []);
    const event = button.emit('keydown', { code }); assert.equal(event.defaultPrevented, true);
    button.emit('keydown', { code, repeat: true }); assert.deepEqual(active, [true]);
    button.emit('keyup', { code }); assert.deepEqual(active, [true, false]);
    button.emit('keydown', { code }); button.emit('blur'); button.emit('keyup', { code });
    assert.deepEqual(active, [true, false, true, false]);
  }
});

check('Only a hold’s own pointer or key releases it, even after the transport mode changes', () => {
  const button = new FakeTarget(), active = [];
  let playing = false;
  const hold = bindHoldButton(button, value => active.push(value), () => playing);
  assert.equal(button.emit('pointerdown').defaultPrevented, false);
  assert.equal(button.emit('keydown', {code:'Enter'}).defaultPrevented, false);
  playing = true;
  button.emit('pointerdown', {pointerId:3});
  playing = false;
  button.emit('pointerup', {pointerId:2});
  button.emit('keyup', {code:'Space'});
  assert.deepEqual(active, [true]);
  button.emit('pointerup', {pointerId:3});
  assert.equal(button.hasPointerCapture(3), false);
  playing = true;
  button.emit('keydown', {code:'Space'});
  button.emit('keyup', {code:'Enter'});
  button.emit('pointercancel');
  assert.deepEqual(active, [true, false, true]);
  hold.cancel(); button.emit('keyup', {code:'Space'});
  assert.deepEqual(active, [true, false, true, false]);
});
// Pause an undo before the first tool frame, return to the player and tap
// the fully withdrawn screw after resuming. A tap must keep its direction.
{
  class Element extends FakeTarget {
    dataset = {};
    lastChild = {};
    focus() { document.activeElement = this; }
    set disabled(value) {
      this.inactive = value;
      if (value && document.activeElement === this) document.activeElement = null;
    }
    get disabled() { return this.inactive; }
    contains(node) { return node === this; }
    getBoundingClientRect() { return {left:0, top:0, width:600, height:600}; }
    append() {} replaceChildren() {} setAttribute() {} getAttribute() {} querySelector() {}
  }
  const elements = {}, $ = id => elements[id] ??= new Element();
  const parts = portableTapePlayerData.model.meta.parts.map(data => ({data, group:new Group()}));
  const camera = new PerspectiveCamera(32, 1);
  const cam = {preset() {}, to(target, position) {
    camera.position.fromArray(position);
    camera.lookAt(...target);
    camera.updateMatrixWorld();
  }};
  globalThis.document = {body:new Element(), createElement:()=>new Element(), createElementNS:()=>new Element()};
  globalThis.window = new FakeTarget();
  try {
    const firstLoad = Promise.withResolvers(), retryLoad = Promise.withResolvers();
    const loads = [firstLoad.promise, retryLoad.promise];
    const bench = createServiceBench({$, state:{speed:1}, parts, stage:{camera, scene:new Scene()}, cam,
      packages:{ensureAll:()=>loads.shift()}, views:{setDrawer() {}, setUIMode() {}}, reset() {}, prepareBench() {}, invalidate() {}});
    const slider = $('benchTravel'), go = $('benchGo'), undo = $('benchUndo'), canvas = $('canvas');
    const complete = () => { slider.value = 1000; slider.oninput({}); };
    const cancelled = bench.enter();
    bench.leave();
    assert.equal($('takeApart').disabled, false);
    const retry = bench.enter();
    firstLoad.resolve();
    await cancelled;
    assert.equal(bench.snapshot(), null, 'A cancelled load must not open the bench over a part link');
    assert.equal($('takeApart').disabled, true, 'A late completion must not unlock the pending retry');
    retryLoad.resolve();
    await retry;
    checks.push('Leaving during bench preparation cancels just that request');
    const plan = servicePlan(parts), first = plan.byKey.get(bench.snapshot().selected);
    complete();
    undo.focus();
    undo.onclick();
    assert.equal(document.activeElement, go, 'Undo hands keyboard focus to Pause');
    go.onclick();
    bench.leave();
    await bench.enter();
    assert.equal(bench.snapshot().progress, 1);
    const point = first.target.clone().addScaledVector(first.axis, serviceMotion(first, 1).travel).project(camera);
    const hit = {isPrimary:true, clientX:(1+point.x)*300, clientY:(1-point.y)*300};
    canvas.emit('pointerdown', hit);
    canvas.emit('pointerup', hit);
    bench.tick(.05); bench.tick(.05);
    const resumed = bench.snapshot();
    assert.ok(resumed.playing && resumed.progress < 1 && resumed.progress > 0);
    assert.deepEqual(resumed.completed, []);
    slider.focus();
    for (let i=0; i<plan.byKey.size && !slider.disabled; i++) complete();
    assert.equal(bench.snapshot().step, null);
    assert.equal(document.activeElement, go, 'Finishing the final lift keeps focus on the bench');
    checks.push('Interrupted undo, tap to resume and focus after finishing');
  } finally {
    delete globalThis.document;
    delete globalThis.window;
  }
}
console.log(`${failures.length ? 'FAIL' : 'PASS'}: ${checks.length} pointer-control groups passed; ${failures.length} failed`);
for (const failure of failures) console.error(`${failure.name}: ${failure.message}`);
if (failures.length) process.exitCode = 1;
