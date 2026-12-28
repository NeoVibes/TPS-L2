import './test_setup.mjs';
import assert from 'node:assert/strict';
import {createOperatingState,dispatchOperating,advanceOperating,resetOperating} from '../viewer/operating-state.mjs';
import {ejectTravel,cassetteRelease} from '../viewer/eject-motion.mjs';
import {Box3, Matrix4, Quaternion, Vector3} from 'three';
import {createDoorMotion} from '../viewer/door-motion.mjs';
import {createCassetteHandling} from '../viewer/cassette-handling.mjs';

let cases=0;
for(const view of ['assembled','service'])for(const speed of [.05,.55,1,2])for(const media of ['loaded','removed']){
 const s=createOperatingState({view,speed,media,door:true,mode:'play'});dispatchOperating(s,{type:'stop-eject'});advanceOperating(s,.09/speed);assert.equal(ejectTravel(s),0);advanceOperating(s,.6/speed);assert.equal(s.mode,'stop');assert.equal(ejectTravel(s),0);
 dispatchOperating(s,{type:'stop-eject'});advanceOperating(s,.09/speed);assert(Math.abs(ejectTravel(s)-.5)<1e-9);dispatchOperating(s,{type:'pause'});const before=JSON.stringify(s);advanceOperating(s,10);assert.equal(JSON.stringify(s),before);dispatchOperating(s,{type:'pause'});advanceOperating(s,.09/speed);assert.equal(ejectTravel(s),1);advanceOperating(s,.42/speed);assert.equal(ejectTravel(s),media==='loaded'?1:0);
 s.view='exploded';assert.equal(ejectTravel(s),0);s.view=view;assert.equal(ejectTravel(s),media==='loaded'?1:0);resetOperating(s);assert.equal(ejectTravel(s),0);cases++;
}

// Real hinge endpoints and cassette clearances, no browser clock or timeout.
const model = globalThis.portableTapePlayerData.model.meta;
function fixture(matches, media) {
  const state = createOperatingState({media, door:media==='ejected', view:'assembled', uiMode:'operate',
    section:'off', subsystem:'all', tour:-1, paused:true, tapePosition:.42});
  const parts = model.parts.filter(p=>p.is_cassette || p.ejectContact || createDoorMotion(p)).map(data=>{
    const poses = Object.fromEntries(Object.entries(data.poses).map(([key,[p,q,s]])=>[key,
      {p:new Vector3(...p), q:new Quaternion(...q), s:new Vector3(...s)}]));
    const {p,q,s} = poses.stop;
    return {data,poses,baseP:(media==='ejected'?poses.stop_ejected.p:p).clone(),baseQ:q.clone().normalize(),
      stopMatrix:new Matrix4().compose(p,q,s),hinge:createDoorMotion(data)};
  });
  const hinges = parts.filter(p=>p.hinge);
  const show = open => hinges.forEach(p=>p.baseQ.copy(open?p.hinge.openQuaternion:p.hinge.closedQuaternion));
  const ui = {}, commands = [];
  const c = createCassetteHandling({$:id=>ui[id]??={}, state, parts, reducedMotion:{matches}, invalidate(){},
    fit:()=>c.placeRest(new Vector3(120,0,25)), dispatch(action) { commands.push(action); dispatchOperating(state,action); c.sync(); }});
  return {state, hinges, show, commands, c};
}
for (const matches of [false,true]) for (const media of ['loaded','ejected']) {
  const {state, hinges, show, commands, c} = fixture(matches, media);
  c.request(false);
  c.step(30);
  assert.equal(state.media,media,'elapsed time alone cannot clear the hinge');
  show(true);
  hinges.at(-1).baseQ.copy(hinges.at(-1).hinge.closedQuaternion);
  c.step(30);
  assert.equal(state.media,media,'every part of the lid must be open');
  show(true); c.step(.01);
  assert.equal(state.media,'removed');
  assert.equal(c.phase,'lifting');
  assert.equal(c.offset.z>0,media==='ejected','start at the displayed lift');
  c.request(true);
  c.step(1);
  assert.equal(c.offset.x,cassetteRelease(c.offset.z).slide,'it leaves along the open lid, no further to the side');
  assert(c.offset.z>=65,'do not move on until clear');
  const clearance = c.offset.clone();
  c.step(1);
  assert(c.offset.equals(c.rest));
  dispatchOperating(state,{type:'door',open:false});
  show(false);
  c.request(true); c.step(99);
  assert.equal(c.phase,'opening');
  assert.equal(state.media,'removed');
  assert(c.offset.equals(c.rest));
  dispatchOperating(state,{type:'door',open:false});
  c.step(1); c.step(1);
  assert.equal(c.phase,'resting','a reversal cancels the pending insertion');
  c.request(true); show(true);
  c.step(1); c.step(1);
  assert(c.offset.equals(clearance));
  assert.equal(state.media,'removed');
  if(!matches) {
    c.step(.18); assert(c.offset.z<clearance.z && c.offset.z>0);
    c.cancel(); c.step(1);
    assert(c.offset.equals(clearance),'a late cancellation must first clear the spindles');
    c.step(1); assert(c.offset.equals(c.rest));
    c.request(true); c.step(1); c.step(1);
  }
  c.request(true); c.step(1); c.step(1);
  assert.equal(c.offset.length(),0);
  assert.equal(c.phase,'idle');
  assert.equal(state.media,'loaded');
  assert(state.door && state.paused && state.tapePosition===.42);
  assert.deepEqual(commands.filter(a=>a.type==='cassette').map(a=>a.inserted),[false,true]);
  cases++;
}
// A change of view can move the destination during removal or a cancelled
// insertion. Follow the displayed cassette, including the entire open lid.
const bounds = data => new Box3(new Vector3(...data.authoritativeBounds.min), new Vector3(...data.authoritativeBounds.max));
const tape = model.parts.filter(p=>p.is_cassette).reduce((box,p)=>box.union(bounds(p)), new Box3());
for (const phase of ['resting','moving','returning']) for (const matches of [false,true]) {
  const {state, show, hinges, c} = fixture(matches, 'loaded');
  const lid = hinges.reduce((box, h) => {
    const {p,q,s} = h.poses.open;
    return box.union(bounds(h.data).applyMatrix4(new Matrix4().compose(p,q,s).multiply(h.stopMatrix.clone().invert())));
  }, new Box3());
  c.request(false); show(true); c.step(.01); c.step(1);
  if (phase !== 'moving') c.step(1);
  if (phase === 'returning') {
    c.request(true); c.step(.01);
    if (!matches) c.step(.15);
    c.cancel();
  }
  if (!matches && phase !== 'resting') c.step(phase === 'moving' ? .33 : .19);
  assert.equal(c.phase, phase);
  for (const cross of phase === 'resting' ? [false,true] : [true]) {
    const label = [phase, matches ? 'reduced' : 'normal', cross ? 'change sides' : 'same side'].join(' ');
    const from = c.offset.clone(), destination = c.rest.clone();
    destination.x *= cross ? -1 : 1.3;
    c.cancel();  // the angle buttons cancel the current action before refitting
    c.placeRest(destination);
    assert(c.rest.equals(destination), label);
    if (!matches) assert(c.offset.equals(from) && c.moving, label + ': starts at the displayed position');
    if (phase === 'resting') assert(!c.busy, label + ': the loose cassette remains usable');
    let frames = 0, crossed = false;
    while (c.moving && frames < 60) {
      const last = c.offset.clone();
      c.step(1/60);
      frames++;
      if (!matches) assert(c.offset.distanceTo(last) < from.distanceTo(destination)/5, label + ': no jump');
      const at = tape.clone().translate(c.offset);
      if (at.min.x < lid.max.x && at.max.x > lid.min.x) {
        crossed = true;
        assert(at.min.z > lid.max.z, label + ': clear of the open lid');
      }
    }
    assert(!c.moving && c.phase === 'resting' && c.offset.equals(destination), label + ': arrives exactly');
    if (!matches) assert.equal(crossed, cross, label + ': crosses the lid only when changing sides');
    else if (phase === 'resting') assert(frames <= 1, label + ': reduced motion moves at once');
    assert.equal(state.media, 'removed');
    assert.equal(state.tapePosition, .42);
    cases++;
  }
}
// Manual seating can finish before a slow or paused key stroke. Only an
// outstanding eject is superseded. A STOP must still release PLAY.
for (const start of ['pressing','raised','empty','seating','stop']) {
  const {state, show, commands, c} = fixture(false, 'loaded');
  state.speed = .05;
  state.door = true;
  show(true);
  function press() {
    dispatchOperating(state,{type:'stop-eject'});
    advanceOperating(state,start === 'raised' ? 3.75 : 1);
    if (start === 'raised') dispatchOperating(state,{type:'pause',paused:true});
  }
  if (start === 'stop') dispatchOperating(state,{type:'transport',mode:'play'});
  if (start !== 'empty' && start !== 'seating') press();
  c.request(false);
  c.step(.01); c.step(.5); c.step(.42);
  assert.equal(c.phase,'resting');
  if (start === 'empty') press();
  c.request(true);
  c.step(.01); c.step(.42);
  if (start === 'seating') press();
  assert.equal(state.stopCycle.kind,start === 'stop' ? 'stop' : 'eject');
  c.step(.5);
  assert.deepEqual(commands.filter(a=>a.type==='cassette').map(a=>a.inserted),[false,true]);
  assert.equal(state.paused,start === 'raised');
  if (start === 'stop') assert.equal(state.stopCycle.kind,'stop');
  for (const dt of [1/60, 4, 12]) {
    advanceOperating(state,dt);
    assert.equal(ejectTravel(state),0,start);
    assert.equal(state.media,'loaded',start);
    assert(state.door);
    if (state.paused) dispatchOperating(state,{type:'pause',paused:false});
  }
  assert.equal(state.mode,'stop');
  assert.equal(state.stopCycle,null);
  cases++;
}
console.log('EJECT BEHAVIOR PASS',cases);
