// Import the real page wiring with only app-core's WebGL startup boundary replaced.
// Every input/click/key below invokes the callback registered by app.js, with the
// production transport, views, camera and OrbitControls implementations behind it.
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {after, beforeEach, test} from 'node:test';
import * as T from 'three';
import {createCassetteHandling} from '../viewer/cassette-handling.mjs';
import {createBatteryHandling} from '../viewer/battery-handling.mjs';
import {createCamera, ModelOrbitControls} from '../viewer/app-camera.mjs';
import {createViews} from '../viewer/app-views.mjs';
import {createOperatingState, advanceOperating, STOP_CYCLE} from '../viewer/operating-state.mjs';
import config from '../config/model.json' with {type: 'json'};

// Exercise page controls and the two wind caps without a generated export.
const originalData = globalThis.portableTapePlayerData;
globalThis.portableTapePlayerData = {model: {motion: {controls: {}, active_owner_ids: ['CTL-01','CTL-02']}}};
const {createTransport} = await import('../viewer/app-transport.mjs');

class Target {
  constructor(dataset = {}) {
    this.dataset = dataset; this.listeners = new Map(); this.style = {}; this.value = '';
    this.attributes = {}; this.clientWidth = 800; this.clientHeight = 600;
  }
  addEventListener(type, callback) {
    const callbacks = this.listeners.get(type) || [];
    callbacks.push(callback); this.listeners.set(type, callbacks);
  }
  removeEventListener(type, callback) {
    this.listeners.set(type, (this.listeners.get(type) || []).filter(item => item !== callback));
  }
  setAttribute(key, value) { this.attributes[key] = String(value); }
  setPointerCapture() {}
  releasePointerCapture() {}
  append() {}
  add(option) { (this.items ||= []).push(option); }
  dispatchEvent(event) { return this.emit(event.type); }
  getRootNode() { return document; }
  getBoundingClientRect() { return {left: 0, top: 0, width: 800, height: 600}; }
  emit(type, values = {}) {
    const event = {target: this, button: 0, pointerId: 1, defaultPrevented: false,
      preventDefault() { this.defaultPrevented = true; }, stopPropagation() {}, stopImmediatePropagation() {}, ...values};
    this['on' + type]?.(event);
    for (const callback of this.listeners.get(type) || []) callback(event);
    return event;
  }
  click() { if (!this.disabled) this.emit('click'); }
}
const originalOption = globalThis.Option;
globalThis.Option = class { constructor(text, value) { this.text = text; this.value = value; } };
const originalDocument = globalThis.document, originalWindow = globalThis.window, originalMatchMedia = globalThis.matchMedia;
globalThis.matchMedia = () => ({matches: false, addEventListener() {}});   // the page asks whether the window is narrow
const elements = new Map(), $ = id => {
  if (!elements.has(id)) elements.set(id, new Target());
  return elements.get(id);
};
const viewButtons = ['assembled', 'service', 'exploded', 'catalog'].map(view => new Target({view}));
const transportButtons = ['play', 'ff', 'rew'].map(mode => new Target({mode}));
const steps = ['min','30','-30','max'].map(by => new Target({step: 'tapePosition', by}));
globalThis.document = Object.assign(new Target(), {body: new Target(), querySelectorAll(selector) {
  if (selector === '[data-step]') return steps;
  if (selector === 'button[data-view]') return viewButtons;
  if (selector === 'button[data-mode]') return transportButtons;
  return [];
}});
globalThis.window = new Target();
const state = {}, stage = {camera: new T.PerspectiveCamera(32, 1, .1, 6000), renderer: {clippingPlanes: []}};
$('canvas').ownerDocument = document;
stage.orbit = new ModelOrbitControls(stage.camera, $('canvas'));
stage.orbit.addEventListener('start', () => cam.stop());
const audio = {status: {state: 'disabled'}, sync() {}}, packages = {ensure: async () => {}, ensureAll() {}, loaded: new Set()};
const tour = {clear() { state.tour = -1; }, position: 0};
const invalidate = () => {}, presets = [];
const cam = createCamera({$, state, parts: [], stage, layout: () => null, invalidate,
  reducedMotion: {matches: false}, replaceCamera(next) { stage.camera = next; harness.updateCamera?.(next); }});
const realPreset = cam.preset;
cam.preset = view => { presets.push(view); realPreset(view); };
let views;
const transport = createTransport({$, state, parts: [], stage, packages, audio, invalidate,
  clearTour: tour.clear, sync: () => views.sync(), spread: () => ({radial: state.radial, explosion: state.explode}),
  inspectPart() {}, setOrbitEnabled(enabled) { stage.orbit.enabled = enabled; }});
stage.cassette = createCassetteHandling({$, state, stage, parts: [], reducedMotion: {matches:false}, invalidate,
  dispatch: action => { transport.operation(action); views.sync(); }, fit: () => cam.fitCassette(), hitTest:transport.modelHit});
stage.batteries = createBatteryHandling({$, state, stage, parts: [], reducedMotion: {matches:false}, invalidate, isCell: () => false,
  coverOpen: () => state.batteryOpen, openCover: () => { transport.operation({type: 'battery-door', open: true}); views.sync(); },
  setCells: on => views.setCells(on), fit: () => cam.fitCells(), hitTest: transport.modelHit});
views = createViews({$, state, parts: [], stage, packages, cam, transport, audio, invalidate,
  clearTour: tour.clear, tourPosition: () => 0, tourSteps: config.viewer.tourSteps, clearInspectionContext() {}, select() {}, onExterior() {}});
const harness = {$, state, model: undefined, orbit: stage.orbit, V: values => new T.Vector3().fromArray(values),
  GRAPHICS_CONTROLS: "", markGraphicsUnavailable() {}, saveViewerPreferences() {}, audio, metrics: {}, invalidate, cam, reset() {}, init() {}, packages, transport, views, inspect: {dismiss() {}}, tour,
  motionCueEnabled: {value: 1}, stage};
const harnessKey = '__portableTapePlayerInputTest';
globalThis[harnessKey] = harness;
const coreURL = new URL('../viewer/app-core.mjs', import.meta.url).href;
const hooks = registerHooks({load(url, context, nextLoad) {
  if (url !== coreURL) return nextLoad(url, context);
  const exports = Object.keys(harness).filter(key => key !== 'stage').map(key => `export const ${key} = h.${key};`).join('\n');
  return {format: 'module', shortCircuit: true, source: `const h = globalThis[${JSON.stringify(harnessKey)}];\n${exports}\nexport let camera = h.stage.camera; h.updateCamera = next => { camera = next; };`};
}});
resetFixture();
await import('../viewer/app.js');
hooks.deregister();

function resetFixture() {
  for (const key of Object.keys(state)) delete state[key];
  Object.assign(state, createOperatingState({speed: 1}), {view: 'assembled', explode: 0, radial: 0,
    uiMode: 'operate', tour: -1, category: 'all', subsystem: 'all', section: 'off', sectionOffset: 0});
  cam.stop();
  cam.setPanMode(false);
  stage.camera.up.set(0, 1, 0);
  stage.camera.position.set(0, 0, 340); stage.orbit.target.set(0, 0, 0);
  if (stage.camera.isOrthographicCamera) stage.camera.zoom = stage.camera.top / (340 * Math.tan(16 * Math.PI / 180));
  cam.setProjection('perspective');
  stage.orbit.update(); presets.length = 0;
  views.sync();
}
beforeEach(resetFixture);
after(() => {
  stage.orbit.dispose();
  if (originalOption) globalThis.Option = originalOption;
  else delete globalThis.Option;
  globalThis.document = originalDocument; globalThis.window = originalWindow; globalThis.matchMedia = originalMatchMedia;
  globalThis.portableTapePlayerData = originalData;
  delete globalThis[harnessKey];
});
const setSpread = value => { $('spread').value = String(value); return $('spread').emit('input'); };
const chooseView = view => viewButtons.find(button => button.dataset.view === view).click();
const key = value => $('canvas').emit('keydown', {key: value});
const fullStroke = STOP_CYCLE.press + STOP_CYCLE.hold + STOP_CYCLE.release;

const modeButton = mode => transportButtons.find(button => button.dataset.mode === mode);
for (const mode of ['ff', 'rew']) {
  test(`${mode} latches from STOP but pressing it during PLAY returns to playback on release or interruption`, () => {
    const button = modeButton(mode);
    assert.equal(button.emit('pointerdown').defaultPrevented, false);
    button.emit('pointerup'); button.click();
    assert.equal(state.mode, mode); assert.equal(state.cue, null);
    modeButton('play').click();
    for (const end of ['pointerup','pointercancel','lostpointercapture','blur','window-blur']) {
      assert.equal(button.emit('pointerdown', {pointerType: 'touch'}).defaultPrevented, true);
      assert.equal(state.mode, mode); assert.equal(state.cue, mode);
      if (end === 'window-blur') window.emit('blur'); else button.emit(end);
      if (end === 'pointerup') button.click();   // the browser follows pointerup with click
      assert.equal(state.mode, 'play'); assert.equal(state.cue, null);
    }
    button.emit('pointerdown');
    $('eject').click(); advanceOperating(state, fullStroke + .1);
    button.emit('pointerup'); button.emit('click', {detail:1});
    assert.equal(state.mode, 'stop', 'A late release after STOP cannot latch the old wind');
    button.emit('pointerdown'); button.emit('pointerup'); button.emit('click', {detail:1});
    assert.equal(state.mode, mode);
  });
  test(`Keyboard ${mode} holds through key repeat and releases on keyup or blur`, () => {
    const button = modeButton(mode);
    modeButton('play').click();
    for (const code of ['Space','Enter']) {
      button.emit('keydown', {code, metaKey:true}); assert.equal(state.mode, 'play');
      assert.equal(button.emit('keydown', {code}).defaultPrevented, true);
      button.emit('keydown', {code, repeat:true}); assert.equal(state.mode, mode);
      button.emit('keyup', {code}); assert.equal(state.mode, 'play');
      button.emit('keydown', {code}); button.emit('blur');
      assert.equal(state.mode, 'play'); assert.equal(state.cue, null);
    }
  });
  test(`The modelled ${mode} key follows the same hold and release policy`, () => {
    const canvas = new Target(), id = mode === 'ff' ? 'CTL-01' : 'CTL-02';
    const modelTransport = createTransport({$: key => key === 'canvas' ? canvas : $(key), state, parts: [],
      packages:{...packages,draws:[]}, audio, invalidate, clearTour: tour.clear, sync() {}, spread: () => ({}),
      stage:{...stage,raycaster:{setFromCamera() {},intersectObjects: () => [{object:{userData:{part:{data:{id}}}}}]}},
      inspectPart() {}, setOrbitEnabled() {}});
    modelTransport.installPointers();
    const point = {clientX:50,clientY:20};
    canvas.emit('pointerdown', point); canvas.emit('pointerup', point);
    assert.equal(state.mode, mode); assert.equal(state.cue, null);
    modeButton('play').click();
    for (const end of ['pointerup','pointercancel','lostpointercapture','external']) {
      canvas.emit('pointerdown', point);
      assert.equal(state.mode, mode); assert.equal(state.cue, mode);
      if (end === 'external') modelTransport.cancelControlHold();
      else canvas.emit(end, {...point,clientX:1200});
      assert.equal(state.mode, 'play'); assert.equal(state.cue, null);
    }
  });
}

for (const mode of ['play', 'stop']) for (const separateVia of ['separation control', 'catalog', 'exploded']) for (const returnVia of ['separation control', 'button']) {
  test(`${separateVia} cancels an unfinished ${mode === 'play' ? 'STOP' : 'EJECT'} before reassembly by ${returnVia}`, () => {
    state.door = true;
    transport.operation({type: 'transport', mode});
    $('eject').click();
    advanceOperating(state, STOP_CYCLE.press / 2);
    assert.ok(state.stopCycle);
    if (separateVia === 'separation control') setSpread(50); else chooseView(separateVia);
    assert.equal(state.stopCycle, null, 'The input callback must cancel the stroke immediately');
    assert.equal(state.stopTravel, 0);
    if (returnVia === 'separation control') setSpread(0); else chooseView('assembled');
    advanceOperating(state, fullStroke * 2);
    assert.equal(state.mode, 'stop'); assert.equal(state.media, 'loaded');
    assert.equal(state.stopCycle, null); assert.equal(state.stopTravel, 0);
  });
}

test('View buttons and separation both immediately cancel automatic shut-off and held controls', () => {
  for (const change of [() => setSpread(50), () => chooseView('exploded')]) {
    resetFixture(); state.tapePosition = 1;
    transport.operation({type: 'transport', mode: 'play'});
    advanceOperating(state, .1); assert.ok(state.autoStop);
    $('hotline').emit('pointerdown'); assert.equal(state.hotline, true);
    change();
    assert.equal(state.autoStop, null); assert.equal(state.hotline, false);
    assert.equal(state.mode, 'stop');
  }
});

test('Separation preserves committed ejection and the separation control’s catalog/radial mapping and camera thresholds', () => {
  state.door = true; $('eject').click(); advanceOperating(state, STOP_CYCLE.press);
  assert.equal(state.media, 'ejected');
  setSpread(5); assert.equal(state.view, 'catalog'); assert.equal(state.explode, .05);
  assert.equal(state.radial, 0); assert.deepEqual(presets, []);
  setSpread(50); assert.equal(presets.at(-1), 'catalog');
  setSpread(0); assert.equal(state.view, 'assembled'); assert.equal(presets.at(-1), 'assembled');
  assert.equal(state.media, 'ejected');
  chooseView('exploded'); setSpread(30);
  assert.equal(state.view, 'exploded'); assert.equal(state.radial, .3); assert.equal(state.explode, 0);
  setSpread(0); assert.equal(state.view, 'assembled');
  setSpread(30); assert.equal(state.view, 'catalog');
});

function projectedWidth() {
  stage.orbit.update(); stage.camera.updateMatrixWorld();
  return new T.Vector3(-10, 0, 0).project(stage.camera).distanceTo(new T.Vector3(10, 0, 0).project(stage.camera));
}
for (const projection of ['perspective', 'orthographic']) {
  test(`The actual +/- callbacks change projected size in ${projection}`, () => {
    $('projection').value = projection; $('projection').emit('change');
    const initial = projectedWidth(), position = stage.camera.position.clone();
    assert.equal(key('+').defaultPrevented, true);
    const larger = projectedWidth(); assert.ok(larger > initial, 'Plus must enlarge the projected object');
    key('-'); assert.ok(projectedWidth() < larger, 'Minus must shrink the projected object');
    if (projection === 'orthographic') assert.ok(stage.camera.position.distanceTo(position) < 1e-9);
  });

  test(`Keyboard zoom shares finite limits with the real OrbitControls wheel in ${projection}`, () => {
    cam.setProjection(projection);
    for (let i = 0; i < 500; i++) key('+');
    if (projection === 'orthographic') {
      assert.ok(Number.isFinite(stage.orbit.maxZoom));
      assert.equal(stage.camera.zoom, stage.orbit.maxZoom);
    } else assert.ok(Math.abs(stage.camera.position.distanceTo(stage.orbit.target) - stage.orbit.minDistance) < 1e-8);
    const maximum = projectedWidth();
    $('canvas').emit('wheel', {deltaY: -100, deltaMode: 0, clientX: 400, clientY: 300});
    assert.ok(Math.abs(projectedWidth() - maximum) < 1e-8);
    for (let i = 0; i < 500; i++) key('-');
    if (projection === 'orthographic') {
      assert.ok(stage.orbit.minZoom > 0); assert.equal(stage.camera.zoom, stage.orbit.minZoom);
    } else assert.ok(Math.abs(stage.camera.position.distanceTo(stage.orbit.target) - stage.orbit.maxDistance) < 1e-8);
    const minimum = projectedWidth();
    $('canvas').emit('wheel', {deltaY: 100, deltaMode: 0, clientX: 400, clientY: 300});
    assert.ok(Math.abs(projectedWidth() - minimum) < 1e-8);
  });
}

test('Keyboard input cancels the preset glide and ignores unrelated keys', () => {
  cam.to([0, 0, 0], [100, 0, 400]); assert.equal(cam.moving, true);
  assert.equal(key('x').defaultPrevented, false); assert.equal(cam.moving, true);
  key('+'); const position = stage.camera.position.clone();
  assert.equal(cam.moving, false); cam.step(1);
  assert.ok(stage.camera.position.distanceTo(position) < 1e-9);
});

test('Orthographic limits follow a preset’s new vertical frustum', () => {
  cam.setProjection('orthographic');
  cam.to([0, 0, 0], [0, 0, 600]);
  assert.ok(Math.abs(stage.orbit.minZoom - 600 / stage.orbit.maxDistance) < 1e-12);
  assert.ok(Math.abs(stage.orbit.maxZoom - 600 / stage.orbit.minDistance) < 1e-12);
});

test('Arrow keys rotate around the target without changing orthographic scale', () => {
  cam.setProjection('orthographic');
  const distance = stage.camera.position.distanceTo(stage.orbit.target), zoom = stage.camera.zoom;
  const before = stage.camera.position.clone();
  assert.equal(key('ArrowLeft').defaultPrevented, true);
  assert.ok(stage.camera.position.distanceTo(before) > 0);
  key('ArrowUp');
  assert.ok(Math.abs(stage.camera.position.distanceTo(stage.orbit.target) - distance) < 1e-9);
  assert.equal(stage.camera.zoom, zoom);
});

function drag(dx, dy, modifiers = {}) {
  const start = {clientX: 400, clientY: 300, pointerType: 'mouse', ...modifiers};
  $('canvas').emit('pointerdown', start);
  document.emit('pointermove', {...start, clientX: 400 + dx, clientY: 300 + dy});
  document.emit('pointerup', start);
}
for (const up of [[0,1,0], [0,-1,0], [1,0,0], [-1,0,0], [0,0,1], [0,0,-1]]) {
  test('Drag and arrows follow the screen with model up ' + up.join(','), () => {
    const {camera, orbit} = stage;
    camera.up.fromArray(up);
    cam.to([0,0,0], [90,125,-250]); cam.step(1); orbit.update();
    for (const [dx,dy,arrow] of [[24,0,'ArrowRight'], [0,24,'ArrowDown']]) {
      for (const move of [() => drag(dx,dy), () => key(arrow)]) {
        camera.updateMatrixWorld();
        const before = camera.position.clone(), inverse = camera.quaternion.clone().invert();
        move();
        const delta = camera.position.clone().sub(before).applyQuaternion(inverse);
        if (dx) assert.ok(delta.x < -5 && Math.abs(delta.y) < 2, 'rightward model motion');
        else assert.ok(delta.y > 5 && Math.abs(delta.x) < 2, 'downward model motion');
        const after = camera.position.clone();
        for (let i = 0; i < 20; ++i) orbit.update();
        assert.ok(after.distanceTo(camera.position) < 1e-8, 'stops on release');
      }
    }
  });
}

test('Pan moves the target one screen pixel per pointer pixel and Orbit restores rotation', () => {
  for (const modifiers of [{button: 2}, {button: 1}, {shiftKey: true}, {}]) {
    cam.setPanMode(false);
    if (!Object.keys(modifiers).length) $('panCamera').click();
    const {camera, orbit} = stage;
    camera.aspect = 800/600;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    const origin = orbit.target.clone(), before = camera.quaternion.clone();
    drag(48, 28, modifiers);
    camera.updateMatrixWorld();
    const screen = origin.project(camera);
    assert.ok(Math.abs(screen.x*400 - 48) < 1e-8 && Math.abs(screen.y*300 + 28) < 1e-8);
    assert.ok(camera.quaternion.angleTo(before) < 1e-7);
  }
  $('orbitCamera').click();
  const target = stage.orbit.target.clone();
  drag(50,0);
  assert.equal(state.panMode, false);
  assert.ok(stage.orbit.target.distanceTo(target) < 1e-9);
});

for (const projection of ['perspective','orthographic']) {
  test(projection + ' zoom stays under cursor, rejects runaway deltas and preserves framing when switching projections', () => {
    cam.setProjection(projection);
    const {camera, orbit} = stage;
    camera.updateMatrixWorld();
    const marker = new T.Vector3(38,20,0), point = marker.clone().project(camera);
    const width = projectedWidth();
    $('canvas').emit('wheel', {deltaY: -1e6, deltaMode: 0, clientX: 400*(1+point.x), clientY: 300*(1-point.y)});
    const ratio = projectedWidth()/width;
    assert.ok(ratio > 1 && ratio < 1.16);
    const after = marker.clone().project(camera);
    assert.ok(Math.hypot(point.x-after.x,point.y-after.y) < 0.003);
    const size = projectedWidth(), target = orbit.target.clone();
    cam.setProjection(projection === 'perspective' ? 'orthographic' : 'perspective');
    assert.ok(Math.abs(projectedWidth()-size) < 1e-8);
    assert.ok(orbit.target.distanceTo(target) < 1e-8);
  });
  test(projection + ' glides around the player and yields to a drag', () => {
    cam.setProjection(projection);
    const {camera, orbit} = stage;
    const width = projectedWidth();
    cam.to([0,0,0], [0,0,-340], 0.4);
    cam.step(.2); orbit.update();
    assert.ok(Math.abs(camera.position.length()-340) < 1e-6);
    assert.ok(Math.abs(camera.position.z) < 1e-5);
    drag(24,0);
    assert.equal(cam.moving, false);
    const stopped = camera.position.clone();
    cam.step(1); orbit.update();
    assert.ok(stopped.distanceTo(camera.position) < 1e-8);
    if (projection === 'orthographic') {
      cam.to([0,0,0],[0,0,680],0.4);
      assert.ok(Math.abs(camera.zoom-2) < 1e-7);
      cam.step(.4);
      assert.ok(Math.abs(projectedWidth()-width/2) < 1e-7);
    }
  });
}

test('Fit and zoom buttons leave playback alone and modified shortcuts stay with the browser', () => {
  modeButton('play').click();
  const width = projectedWidth();
  $('zoomIn').click(); assert.ok(projectedWidth() > width);
  $('zoomOut').click(); assert.ok(Math.abs(projectedWidth() - width) < 1e-8);
  for (const k of ['f', 'F', 'Home']) {
    assert.equal($('canvas').emit('keydown', {key:k,metaKey:true}).defaultPrevented, false);
    assert.equal(key(k).defaultPrevented, true);
    assert.equal(presets.pop(), 'assembled');
    assert.equal(state.mode, 'play');
  }
});

test('Motion and volume choices work with direct tape steps', () => {
  for (const [id, value] of [['speed', '0.1'], ['volumeLeft', '0.75'], ['volumeRight', '0.2']]) {
    assert.ok($(id).items.some(entry => entry.value === value));
    $(id).value = value;
    $(id).emit('input');
    assert.equal(state[id], Number(value));
  }
  steps[1].click();
  assert.ok(Math.abs(state.tapePosition * state.tapeDuration - 30) < 1e-10);
  steps[2].click(); assert.equal(state.tapePosition, 0);
  steps[3].click(); assert.equal(state.tapePosition, 1);
  steps[0].click(); assert.equal(state.tapePosition, 0);
});

for (const [mode, seconds] of [['ff', 30], ['rew', -30]]) {
  test('A relative tape step uses live travel between display updates in ' + mode, () => {
    state.tapePosition = .5;
    state.speed = 2;
    modeButton(mode).click();
    // The time display refreshes every 15 frames. At 5 fps, winding can
    // cover more than one requested step while the old value is visible.
    for (let i = 0; i < 14; i++) advanceOperating(state, .2);
    const before = state.tapePosition;
    assert.ok(Math.abs(before - Number($('tapePosition').value)) * state.tapeDuration > 30);
    steps.find(b => b.dataset.by === String(seconds)).click();
    assert.ok(Math.abs((state.tapePosition - before) * state.tapeDuration - seconds) < 1e-8);
    assert.equal(state.mode, mode);
  });
}

test('A manual tape seek ends the guided tour before it can replace the new position', () => {
  state.tour = 0;
  state.uiMode = 'tour';
  steps.find(b => b.dataset.by === 'max').click();
  assert.equal(state.tour, -1);
  assert.equal(state.tapePosition, 1);
});
