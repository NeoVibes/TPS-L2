// Exercise See transport with the packed model, real control bindings and camera.
// The contact delay is part of the test. Waiting for engagement hid the original freeze.
import './test_setup.mjs';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {registerHooks} from 'node:module';
import {test} from 'node:test';
import * as T from 'three';
import {model} from '../tools/motion-data.mjs';
import {createSampler} from '../tools/motion-export.mjs';
import {createCamera, ModelOrbitControls, updateClipRange} from '../viewer/app-camera.mjs';
import {createViews} from '../viewer/app-views.mjs';
import {modelControlsEnabled} from '../viewer/operating-pose.mjs';
import {actionForControl} from '../viewer/model-controls.mjs';
import {dispatchOperating} from '../viewer/operating-state.mjs';
import {beltTravel} from '../viewer/drive-motion.mjs';
import {TAPE, TAPE_LENGTH_MM, packRadii} from '../viewer/tape.mjs';

// The browser build imports the service catalogue as text.
const csv = new URL('../../edit/service-manual-parts.csv', import.meta.url).href;
const hooks = registerHooks({load(url, context, next) {
  if (url !== csv) return next(url, context);
  return {format:'module', shortCircuit:true, source:'export default '+JSON.stringify(readFileSync(new URL(url),'utf8'))};
}});
const {createInspect} = await import('../viewer/app-inspect.mjs').finally(() => hooks.deregister());

const keys = {play:'CTL-03', ff:'CTL-01', rew:'CTL-02'};
const switches = [['play','ff'], ['play','rew'], ['ff','rew'], ['rew','ff'], ['ff','play'], ['rew','play']];
const rates = [60,120,85,40,30,60,25,60,30,16];
const noop = () => {};

async function seeTransport(variant) {
  const sim = createSampler({tapePosition:.5, variant, allGeometry:true});
  const {state, parts, byId} = sim;
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(32,1.4,.1,2500);
  const orbit = new ModelOrbitControls(camera,null);
  for (const p of parts) scene.add(p.group);
  // Use the production visibility filter and inspection fit. Only the page widgets,
  // materials and loading boundary are stand-ins. Finish the camera glide immediately.
  const widget = {eligible:true, sync:noop};
  const materials = model.meta.materials.map(() => new T.MeshBasicMaterial());
  const stage = {scene, camera, orbit, cassette:widget, batteries:widget, materials};
  const packages = {loaded:new Set(['cassette']), ensureAll:noop};
  const args = {$:()=>({}), state, parts, stage, packages, invalidate:noop};
  const cam = createCamera({...args, reducedMotion:{matches:true}});
  const {updateVisibility} = createViews(args);
  const views = {sync:noop, updateVisibility, setUIMode(mode) { state.uiMode=mode; }};
  const inspect = createInspect({...args, cam, views});
  await inspect.focusContext('transport',null,{tapeSide:false, driveClose:false, boardsFitted:false});
  orbit.update();
  assert.equal(state.contextKey,'transport');
  assert.ok(modelControlsEnabled(state));
  const visible = id => {
    const p = byId.get(id);
    assert.ok(p?.group.visible && p.group.children.some(m=>m.visible), id+' hidden in See transport');
    return p;
  };
  for (const id of Object.values(keys)) visible(id);
  const reels = ['MEDIA-003','MEDIA-004','BAY-031','MEDIA-005','MEDIA-006','BAY-030'].map(visible);
  // Belt meshes stay fixed. The stripe shader moves with the driving pulley's angle.
  const belts = ['BLT-001','BLT-002'].map(id => {
    const {belt} = visible(id).data, driver = byId.get(belt.driverId);
    return {id, travel:()=>beltTravel(belt,driver.displayAngle ?? driver.phase)};
  });
  return {...sim, scene, camera, orbit, reels, belts};
}

function operate(state, mode, phase='click') {
  const action = actionForControl(keys[mode],state,phase);
  assert.ok(action,mode+' '+phase);
  dispatchOperating(state,action);
  assert.equal(state.mode,phase==='release' ? 'play' : mode);
  assert.equal(state.cue,phase==='press' ? mode : null);
}

function spin(sim, from, to, tap=false) {
  const {state, camera, orbit, scene, reels, belts} = sim;
  const start = camera.position.clone();
  const sign = mode => mode==='rew' ? -1 : 1;
  let direction = sign(from), frames = 0, lastSpeed;
  assert.ok(start.z < orbit.target.z);
  // Reach the cassette during key travel. For the tap case release the key
  // before the winding gear engages, just as a short mouse click does.
  const outward = tap ? .08 : .12;
  for (const returning of [false,true]) {
    if (returning && tap) {
      operate(state,to,'release');
      to = 'play';
    }
    const duration = (returning ? .6-outward : outward)/state.speed;
    for (let t=0; t<duration-1e-10; frames++) {
      const dt = Math.min(1/rates[frames%rates.length],duration-t);
      const before = state.tapePosition, marks = belts.map(b=>b.travel());
      const angles = reels.map(p=>p.phase), rotations = reels.map(p=>p.group.quaternion.clone());
      orbit.rotateLeft(Math.PI*dt/duration);
      const drive = sim.tick(dt);
      orbit.update();
      updateClipRange(camera,orbit.target);
      scene.updateMatrixWorld(true);
      camera.updateMatrixWorld(true);
      t += dt;
      const at = (tap?'tap ':from+' -> '+to+' ')+'frame '+(frames+1)+
        (camera.position.z>orbit.target.z?' (cassette side)':' (belt side)');
      assert.ok(drive.motor>0 && state.mode===to && state.contextKey==='transport',at+' drive interrupted');
      for (const [i,b] of belts.entries()) {
        const travel = b.travel();
        assert.ok(Number.isFinite(travel) && travel!==marks[i],at+' stalled '+b.id);
      }
      // Start mid-side so a real tape limit cannot mask a freeze. A reversal passes
      // through zero speed, but these finite intervals still have signed travel.
      const after = state.tapePosition, delta = after-before;
      assert.ok(after>0 && after<1 && !state.autoStop,at+' unexpected tape limit');
      assert.ok(delta!==0,at+' belts moving with stationary tape');
      if (!frames) assert.equal(Math.sign(delta),direction,at+' lost outgoing direction');
      if (Math.sign(delta)!==direction) {
        assert.ok(direction!==sign(to) && Math.sign(delta)===sign(to),at+' unexpected reversal');
        direction = sign(to);
      }
      const a = packRadii(before), b = packRadii(after);
      for (const [i,p] of reels.entries()) {
        const id = p.data.id;
        const dr = TAPE.reels.supply.includes(id) ? a.supply-b.supply : b.takeup-a.takeup;
        const turn = dr*2*Math.PI/TAPE.thicknessMm;
        const step = p.phase-angles[i];
        assert.ok(Math.sign(step)===Math.sign(delta) && Math.abs(step-turn)<1e-8,at+' tape mismatch '+id);
        // Signed phase alone cannot catch an owner that stopped updating its mesh.
        const q = p.group.quaternion;
        assert.ok(q.angleTo(rotations[i])>1e-7,at+' stationary '+id);
        const expected = rotations[i].multiply(new T.Quaternion().setFromAxisAngle(p.reference.axis,turn));
        assert.ok(q.angleTo(expected)<1e-6,at+' rotation mismatch '+id);
      }
      lastSpeed = delta*TAPE_LENGTH_MM/(dt*state.speed);
    }
    if (!returning) assert.ok(camera.position.z>orbit.target.z,'never reached cassette');
  }
  assert.ok(camera.position.distanceTo(start)<1e-6,'incomplete 360° orbit');
  assert.equal(direction,sign(to));
  if (to==='play') assert.ok(Math.abs(lastSpeed-TAPE.speedMmPerS*sim.transmission.play.speed)<1e-5);
  else assert.ok(Math.abs(lastSpeed)>TAPE.speedMmPerS,'winding at playback speed');
  return frames;
}

async function checkCassette(variant) {
  const sim = await seeTransport(variant);
  const {state} = sim;
  const start = sim.camera.position.clone();
  for (const speed of [.05,1,2]) for (const [from,to] of switches) {
    const label = variant+' '+speed+'x '+from+' -> '+to;
    await test(label, t => {
      sim.camera.position.copy(start);
      sim.orbit.update();
      state.speed = speed;
      // Stop only between independent cases. Never insert Stop at the switch.
      t.after(() => {
        sim.command('stop');
        sim.tick(.86/speed);
        assert.equal(state.mode,'stop');
      });
      dispatchOperating(state,{type:'seek',position:.5});
      operate(state,from);
      sim.tick(.86/speed);
      assert.ok((state.tapePosition-.5)*(from==='rew'?-1:1)>0,'initial drive');
      const held = from==='play';
      operate(state,to,held?'press':'click');
      const frames = spin(sim,from,to);
      t.diagnostic(frames+' switch frames');
      if (held) {
        operate(state,to,'release');
        const resume = spin(sim,to,'play');
        operate(state,to,'press');
        const tap = spin(sim,'play',to,true);
        t.diagnostic(resume+' release frames, '+tap+' short tap frames');
      }
    });
  }
}

const {document, location} = globalThis;
try {
  globalThis.document = {body:{dataset:{}}, querySelectorAll:()=>[]};
  globalThis.location = {hash:''};
  for (const variant of ['original','refined']) await checkCassette(variant);
} finally {
  globalThis.document = document;
  globalThis.location = location;
}
