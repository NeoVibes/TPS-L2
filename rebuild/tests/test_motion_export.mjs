import './test_setup.mjs';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createSampler,recordScenario} from '../tools/motion-export.mjs';
import {samplePart} from '../viewer/motion-sample.mjs';

function trace(scenario) {
  const hash=createHash('sha256'), frames=[], owners={}, events=[];
  recordScenario(scenario,row=>{
    hash.update(JSON.stringify(row)+'\n');
    if (!row.changes) return;
    Object.assign(owners,row.changes);
    events.push(...row.events.map(key=>[key,row.status[key]]));
    const at=id=>owners[id];
    const child=(id,key)=>at(id).children.find(c=>c.key===key);
    frames.push({time:row.time, mode:row.status.mode, contact:row.status.contact,
      wing:at('CLT-041'), shaft:at('DRV-104').drive,
      disc:child('CLT-041','disc'), index:child('CLT-041','index'),
      strip:child('STF-011','strip'), wire:child('FRL-021','wire'), tongue:child('STP-003','tongue'),
      motor:at('MTR-004').drive, cam:row.cam, lift:row.lift});
  });
  return {hash:hash.digest('hex'),frames,events};
}
function validate(frames) {
  assert.equal(frames[0].time,0);
  for (const {wing,shaft,disc,index} of frames) {
    for (const child of [disc,index]) {
      const turn=shaft-wing.links[0][0];
      assert(Math.abs(child.angle-turn)<1e-9,child.key+' phase');
      assert(Math.abs(child.local[0]-Math.cos(turn))<1e-9 &&
        Math.abs(child.local[1]-Math.sin(turn))<1e-9,child.key+' transform');
    }
  }
}
const play=trace('play');
validate(play.frames);
assert.equal(play.hash,trace('play').hash);
assert(play.frames.at(-1).motor>150*2*Math.PI);
assert(play.frames.some(f=>f.strip.angle!==play.frames[0].strip.angle));
const frozen=play.frames.map(frame=>({...frame,disc:{...frame.disc,local:play.frames[0].disc.local}}));
assert.throws(()=>validate(frozen),/disc transform/);
const wind=trace('ff_to_rew');
// PLAY pushes lever (B) and lengthens its spring. FF and REW leave both at rest.
assert(play.frames.some(f=>f.wire.weights[0]>.3 && Math.abs(f.wire.angle)>.0001));
assert(wind.frames.every(f=>Math.abs(f.wire.weights[0])<1e-4 && Math.abs(f.wire.angle)<1e-3));
const end=trace('side_end');
assert.deepEqual(end.events.filter(([k])=>['s901','stall','camRelease'].includes(k)),
  [['s901',true],['stall',true],['s901',false],['camRelease',true],['stall',false],['camRelease',false]]);
for (const variant of ['original','detailed']) {
  const {frames,events}=trace(variant);
  assert.equal(events.filter(([key,v])=>key==='handling' && v==='seating').length,2);
  assert.equal(events.filter(([key,v])=>key==='media' && v==='removed').length,2);
  assert.equal(events.filter(([key,v])=>key==='media' && v==='loaded').length,2);
  assert(frames.some(f=>f.contact && f.tongue.angle>0 && f.lift>0));
  assert.equal(frames.at(-1).lift,0);
  assert.equal(events.filter(([key,v])=>key==='door' && v==='closed').length,3);
}
const sim=createSampler();
sim.command('open');
for(let i=0;i<120;i++) sim.tick(1/60);
const check=()=>['CLT-041','STF-011'].map(id=>samplePart(sim.byId.get(id)).children);
const before=check();
sim.command('eject');
for(let i=0;i<36;i++) {
  sim.tick(1/60);
  assert.deepEqual(check(),before);
}
console.log('Motion samples repeat, child freeze detected, stall and both cassette sequences checked.');

// The face shares its material with the wing and still has to move alone.
const cap = sim.byId.get('CLT-041');
const spec = m=>m.geometry.userData.nativeArticulation;
const pick = (part,key)=>part.group.children.find(m=>spec(m)?.childKey===key);
const disc = pick(cap,'disc'), ink = pick(cap,'index');
assert.equal(spec(disc).kind,'reelFace');
assert.equal(spec(ink).kind,'reelFace');
assert.equal(spec(pick(sim.byId.get('STF-011'),'strip')).kind,'contactStrip');
assert.equal(spec(pick(sim.byId.get('FRL-021'),'wire')).kind,'leverSpring');
const wing = cap.group.children.find(m=>!spec(m));
assert.equal(disc.userData.materialIndex,wing.userData.materialIndex);
assert.notEqual(disc.userData.materialIndex,ink.userData.materialIndex);
const lacquer = globalThis.portableTapePlayerData.model.meta.materials[ink.userData.materialIndex];
const srgb = x => Math.round((1.055*x**(1/2.4)-.055)*255);
assert.deepEqual(lacquer.color.map(srgb),[41,38,34]);
assert(Math.abs(lacquer.roughness-.68)<1e-6);
