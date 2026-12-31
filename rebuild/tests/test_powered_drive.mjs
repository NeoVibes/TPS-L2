import './test_setup.mjs';
import assert from 'node:assert/strict';
import config from '../config/model.json' with {type:'json'};
import {advanceOperating, createOperatingState, dispatchOperating, isTapeMoving, powerSource, motorCircuit, batteryReleasePosition, updateJack, AUTO_STOP, STOP_CYCLE} from '../viewer/operating-state.mjs';
import {beginStroke, engaged, KEY_TIME} from '../viewer/engagement.mjs';
import {RUN_UP, RUN_DOWN, switchTravel} from '../viewer/flywheel.mjs';
import {createDrive, createTransmission} from '../viewer/transmission.mjs';
import {driveFrame as integrateDrive,spinIncrement} from '../viewer/motion-rules.mjs';
import {createMotionPart} from '../viewer/part-motion.mjs';
import {operationIndicatorOn} from '../viewer/operation-indicator.mjs';
import {packRadii, advanceTape, TAPE} from '../viewer/tape.mjs';

import {BufferAttribute,BufferGeometry,Vector3} from 'three';
import {geometryBuffer} from './kit_files.mjs';
import {tri,tree,pair} from './wiring_geometry.mjs';

const data = portableTapePlayerData.model.meta.parts;
const byId = new Map(data.map(p=>[p.id,p]));
const freshParts = () => data.map(data=>({data,spin:data.spin}));
const installed = freshParts();
const {transmission:fixture, fitBelt:fit} = createDrive(installed);
const driveFrame=(s,dt,cam=null,train=fixture)=>integrateDrive(s,dt,cam,train);
const close = (a,b,eps=1e-7) => assert(Math.abs(a-b)<eps, a+' vs '+b);
const operating = (mode,initial={}) => createOperatingState({mode,view:'assembled',explode:0,radial:0,tapePosition:.45,...initial});
const angle = (id,f,s) => spinIncrement({data:byId.get(id),spin:byId.get(id).spin},f,s);
const curve = byId.get('JCK-36').meshes.flatMap(m=>m.deformation?.targets??[]).find(t=>t.plug?.accessory==='adapter').plug;
const lift = batteryReleasePosition(curve);
assert(Math.abs(lift-.8175)<1e-6);
assert.equal(config.viewer.rotationScale,1);
for(const mode of ['play','ff','rew']){
  const s=operating(mode);
  assert.equal(powerSource(s),'AA');
  const f=driveFrame(s,.1);
  assert(operationIndicatorOn(s) && isTapeMoving(s));
  for(const p of data) if(p.spin[mode]) assert(Number.isFinite(angle(p.id,f,s)) && angle(p.id,f,s)>0,p.id+' in '+mode);
  close(angle('MEC-011',f,s),angle('BAY-052',f,s));
  close(angle('MTR-004',f,s),angle('MTR-005',f,s));
  close(angle('MEC-011',f,s),TAPE.speedMmPerS*.1,.00001);
  updateJack(s,{shown:'DC IN',insertion:lift},lift);assert.equal(powerSource(s),'AA');
  updateJack(s,{shown:'DC IN',insertion:(lift+1)/2},lift);assert.equal(powerSource(s),null);
  updateJack(s,{shown:'DC IN',insertion:1},lift);s.cells=false;
  assert.equal(powerSource(s),'DC IN');assert(isTapeMoving(s));
  updateJack(s,{shown:'out',insertion:1},lift);
  assert(!operationIndicatorOn(s) && !isTapeMoving(s));
  const idle=driveFrame(s,3);
  for(const p of data) assert.equal(angle(p.id,idle,s),0,p.id);
  advanceOperating(s,3);assert.equal(s.tapePosition,.45);assert.equal(s.mode,mode);
  s.cells=true;advanceOperating(s,.01);assert.notEqual(s.tapePosition,.45);
  s.cells=false;
  dispatchOperating(s,{type:'stop-eject'});advanceOperating(s,1);assert.equal(s.mode,'stop');
  dispatchOperating(s,{type:'door'});dispatchOperating(s,{type:'stop-eject'});advanceOperating(s,1);
  assert.equal(s.media,'ejected');
  for(const speed of [.05,1,2]){
    const state=operating(mode,{speed});
    const start=packRadii(state.tapePosition);
    const seconds=8.53;
    const frame=driveFrame(state,seconds);
    advanceOperating(state,seconds,null,frame);
    const end=packRadii(state.tapePosition);
    for(const side of ['supply','takeup']){
      const expected=Math.abs(end[side]-start[side])*2*Math.PI/TAPE.thicknessMm;
      close(angle(TAPE.reels.reference[side],frame,state),expected);
    }
  }
}
// A complete stroke may occur in one tour seek or in dozens of frames.
for (const view of ['service','assembled']) {
  const s = operating('play',{view,media:view==='service'?'loaded':'removed',driveSpeed:0});
  beginStroke(s,.45);
  const f=driveFrame(s,.45);
  assert(f.idler>f.tape);
  close(angle('BAY-030',f,s),angle('CLT-030',f,s));
  close(angle('DRV-104',f,s),f.drag);
  close(angle('DRV-010',f,s),0);
  advanceOperating(s,.45,null,f);
  close(s.detectorPull,1);
}
for (const missing of ['BLT-001','BLT-002','MTR-004','DRV-020','FWD-021','DRV-104']) {
  const {transmission:train} = createDrive(freshParts().filter(p=>p.data.id!==missing));
  const s = operating('play'), f = driveFrame(s,1,null,train);
  advanceOperating(s,1,null,f);
  close(f.drag ?? 0,0);
  close(s.detectorPull,0);
}

const stopped=operating('play',{tapePosition:1});
advanceOperating(stopped,.01);
const stall=driveFrame(stopped,60);
close(stall.motor,AUTO_STOP.detect+AUTO_STOP.trip-.01);
assert(angle('MEC-011',stall,stopped)>0);
for(const id of config.roles.reelDriven) assert.equal(angle(id,stall,stopped),0,id);
stopped.cells=false;advanceOperating(stopped,20);
close(stopped.autoStop.elapsed,.01);
stopped.cells=true;advanceOperating(stopped,20);
assert.equal(stopped.mode,'stop');
const windingTrain=['DRV-012','DRV-013','DRV-021','DRV-023'];
for(const mode of ['ff','rew']){
 const s=operating(mode,{tapePosition:mode==='ff'?.999:.001});
 const remaining=advanceTape(s.tapePosition,mode,10,TAPE.windRadPerS).used/fixture[mode].speed;
 const f=driveFrame(s,10);
 close(f.motor,10);close(f.tape,remaining);close(f.idler,remaining);
 advanceOperating(s,10,null,f);
 assert.equal(s.mode,mode);assert.equal(s.tapePosition,mode==='ff'?1:0);
 close(angle('MEC-011',f,s)/f.motor,TAPE.speedMmPerS*fixture.play.speed,.00002);
 for(const id of windingTrain) close(angle(id,f,s),fixture[mode].rate.get(id)*remaining);
 const stalled=driveFrame(s,2);
 assert.equal(stalled.tape,0);assert.equal(stalled.idler,0);
 for(const id of [...config.roles.reelDriven,...windingTrain,'CLT-030']) assert.equal(angle(id,stalled,s),0,id);
 for(const id of ['MTR-005','MEC-011','DRV-020','DRV-022','CAM-010']) assert.ok(angle(id,stalled,s)>0,id);
 dispatchOperating(s,{type:'stop-eject'});
 close(driveFrame(s,2).motor,STOP_CYCLE.press);
 advanceOperating(s,2);assert.equal(s.mode,'stop');
 assert.equal(driveFrame(s,2).motor,0);
}

// Integrate in display order. Compare a frame spanning contact and the
// tape limit with small frames that encounter each event separately.
function runStroke(mode,speed,position,slices) {
 const state=operating(mode,{speed,tapePosition:position});
 const total={motor:0,idler:0,tape:0}, angles=new Map();
 const dt=2*KEY_TIME/(speed*slices);
 for(let i=0;i<slices;++i){
   beginStroke(state,dt);
   const frame=driveFrame(state,dt);
   advanceOperating(state,dt,null,frame);
   for(const key of Object.keys(total)) total[key]+=frame[key];
   for(const {id,spin} of data) if(spin[mode]) angles.set(id,(angles.get(id)||0)+angle(id,frame,state));
 }
 return {state,total,angles};
}
for(const mode of ['play','ff','rew']) for(const speed of [config.viewer.speedRange[0],1,2]){
 const s=operating(mode,{speed});
 const half=KEY_TIME/(2*speed);
 beginStroke(s,half);
 close(s.stroke.position[mode],.5);
 assert.equal(engaged(s),false);
 assert.equal(isTapeMoving(s),false);
 const early=driveFrame(s,half);
 assert.ok(early.motor>0 && early.motor<.001);
 assert.ok(operationIndicatorOn(s));
 const makeAt = KEY_TIME/2 - Math.sqrt(2*early.motor*RUN_UP);
 assert.ok(makeAt>.088 && makeAt<.09);
 assert.equal(early.tape,0);assert.equal(early.idler,0);
 assert.ok(angle('MTR-005',early,s)>0);
 const idlers=mode==='play'?['FWD-020','FWD-021','CLT-030']:windingTrain;
 for(const id of [...config.roles.reelDriven,...idlers]) assert.equal(angle(id,early,s),0,id);
 advanceOperating(s,half,null,early);close(s.tapePosition,.45);
 beginStroke(s,half);
 assert.ok(engaged(s)&&isTapeMoving(s));
 const late=driveFrame(s,half);
 assert.ok(late.tape>0&&late.tape<=late.idler&&late.idler<late.motor);
 for(const id of idlers) close(angle(id,late,s),fixture[mode].rate.get(id)*late.idler);
 advanceOperating(s,half,null,late);
 assert.ok(s.driveSpeed>.5 && s.driveSpeed<1);
 close(s.tapePosition,advanceTape(.45,mode,late.tape*fixture[mode].speed,TAPE.windRadPerS).position);
 const nearEnd=mode==='rew'?.00001:.99999;
 for(const position of [.45,nearEnd]){
   const once=runStroke(mode,speed,position,1), many=runStroke(mode,speed,position,97);
   close(once.state.tapePosition,many.state.tapePosition,1e-10);
   close(once.total.motor,2*KEY_TIME - makeAt - RUN_UP/2);
   close(once.state.driveSpeed,1);
   for(const key of Object.keys(once.total)) close(once.total[key],many.total[key]);
   for(const [id,theta] of once.angles) close(theta,many.angles.get(id));
   if(position===nearEnd){
     assert.equal(once.state.tapePosition,mode==='rew'?0:1);
     close(once.total.tape,advanceTape(position,mode,1,TAPE.windRadPerS).used/fixture[mode].speed);
     assert.equal(Boolean(once.state.autoStop),mode==='play');
     if(mode==='play') close(once.state.autoStop.elapsed,many.state.autoStop.elapsed);
   }
 }
}

// Inspect the leaf before contact, pause on the run-up, and check that
// a single frame can span a whole STOP press and the shaft's run-down.
function stepDrive(s, dt) {
 beginStroke(s, dt);
 const frame=driveFrame(s,dt);
 advanceOperating(s,dt,null,frame);
 return frame;
}
for(const mode of ['play','ff','rew']) {
 const s=operating(mode);
 const initial=stepDrive(s,.06);
 assert.ok(switchTravel(s)>0 && !operationIndicatorOn(s));
 assert.equal(initial.motor,0);
 assert.equal(stepDrive(s,.075).tape,0);
 assert.ok(s.driveSpeed>0 && s.driveSpeed<1);
 const v=s.driveSpeed;
 dispatchOperating(s,{type:'pause'});
 assert.equal(stepDrive(s,2).motor,0);
 close(s.driveSpeed,v);
 dispatchOperating(s,{type:'pause'});
 stepDrive(s,.4);
 close(s.driveSpeed,1);
 dispatchOperating(s,{type:'stop-eject'});
 const slow=structuredClone(s);
 const once=stepDrive(s,1);
 close(once.motor,STOP_CYCLE.press);
 close(once.coast,RUN_DOWN/2);
 close(s.driveSpeed,0);
 assert.equal(s.mode,'stop');
 let total=0;
 for(let i=0;i<100;++i){
   const before=slow.tapePosition;
   const f=stepDrive(slow,.01);
   total+=angle('MEC-011',f,slow);
   if(i===18) {
     assert.ok(f.coast>0 && slow.driveSpeed<1 && slow.driveSpeed>0);
     assert.equal(operationIndicatorOn(slow),false);
     assert.equal(slow.tapePosition,before);
     for(const id of [...config.roles.reelDriven,'FWD-021','CLT-030',...windingTrain]) close(angle(id,f,slow),0);
     for(const id of ['MTR-004','MTR-005','MEC-011','BAY-052','DRV-020','CAM-010']) assert.ok(angle(id,f,slow)>0);
   }
 }
 close(s.tapePosition,slow.tapePosition,1e-10);
 close(total,angle('MEC-011',once,s));
 close(slow.driveSpeed,0);
 assert.equal(stepDrive(slow,.1).coast,0);
}

// Cue and review start with the belts running. Only the loaded wind train
// should accelerate. The tape follows the same distance as the driving gear.
for(const mode of ['ff','rew']){
 const s=operating('play');
 stepDrive(s,.5);
 dispatchOperating(s,{type:'cue-start',mode});
 const many=structuredClone(s);
 const contact=stepDrive(s,KEY_TIME);
 close(contact.motor,KEY_TIME);
 assert.ok(s.stroke.windSpeed > 0 && s.stroke.windSpeed < 1);
 close(contact.tape,contact.idler);
 const pickup=stepDrive(s,.1);
 assert.ok(pickup.tape>contact.tape && pickup.tape<.1);
 close(s.stroke.windSpeed,1);
 for(let i=0;i<280;++i) stepDrive(many,.001);
 close(many.tapePosition,s.tapePosition,1e-10);
 close(stepDrive(s,.1).tape,.1);
}

// PLAY -> forward Cue -> PLAY: coast through both contact gaps, including
// a release before the wind key lands. A long frame can span contact.
for (const speed of [.05,1,2]) for (const hold of [.08,.15,.18,.7]) {
 const s=operating('play',{speed});
 stepDrive(s,.5/speed);
 const single=structuredClone(s);
 for (const [type,seconds] of [['cue-start',hold],['cue-end',.4]]) {
   for (const st of [single,s]) dispatchOperating(st,{type,mode:'ff'});
   stepDrive(single,seconds/speed);
   for (let i=0;i<Math.round(seconds*1000);++i) {
     const before=s.tapePosition, f=stepDrive(s,.001/speed);
     assert.ok(s.tapePosition>before && f.motor>0,'rolling '+type);
     const a=packRadii(before), b=packRadii(s.tapePosition);
     for (const side of ['supply','takeup']) {
       const radians=Math.abs(b[side]-a[side])*2*Math.PI/TAPE.thicknessMm;
       for (const id of TAPE.reels[side]) {
         close(angle(id,f,s),radians*f.train.reelRatio.get(id),1e-9);
         assert.ok(angle(id,f,s)>0,id);
       }
     }
     if (!engaged(s)) {
       assert.equal(isTapeMoving(s),false); // The audio head is still out.
       close(s.tapePosition,advanceTape(before,'play',.001*fixture.play.speed).position,1e-12);
       close(f.tape,0);close(angle('BAY-061',f,s),0);
       if (s.mode==='ff') for (const id of windingTrain) close(angle(id,f,s),0);
     }
   }
   close(single.tapePosition,s.tapePosition,1e-10);
 }
 assert.equal(s.mode,'play');
}

// Review brakes forward motion before reverse pickup. Releasing a tap
// before contact keeps the original direction. Use the actual axes here,
// since the raw winding rates are positive even on a reversed axis.
{
 const parts=data.map(createMotionPart), real=createDrive(parts).transmission;
 const hubs=parts.filter(p=>TAPE.reels.supply.includes(p.data.id)||TAPE.reels.takeup.includes(p.data.id));
 const tick=(s,dt)=>{
   beginStroke(s,dt);
   const frame=driveFrame(s,dt,null,real);
   advanceOperating(s,dt,null,frame);
   return frame;
 };
 for (const speed of [.05,1,2]) for (const hold of [.08,.15,.154,.19,1]) {
   const s=operating('play',{speed});
   tick(s,.5/speed);
   const once=structuredClone(s);
   let backward=false;
   for (const [type,seconds] of [['cue-start',hold],['cue-end',.4]]) {
     for (const st of [s,once]) dispatchOperating(st,{type,mode:'rew'});
     const full=tick(once,seconds/speed);
     const phases=hubs.map(()=>0);
     for(let i=0;i<Math.round(seconds*1000);i++) {
       const before=s.tapePosition, f=tick(s,.001/speed);
       const after=s.tapePosition;
       assert.ok(f.motor>0 && before!==after,'no dwell on '+type);
       if(after<before) backward=true;
       if(!engaged(s)) {
         assert.equal(isTapeMoving(s),false);
         close(f.tape,0);close(angle('BAY-061',f,s),0);
         if(s.mode==='rew') for(const id of windingTrain) close(angle(id,f,s),0);
         if(after<before) close(f.drag,0);
       }
       const a=packRadii(before), b=packRadii(after);
       hubs.forEach((p,j)=>{
         const id=p.data.id;
         const dr=TAPE.reels.supply.includes(id)?a.supply-b.supply:b.takeup-a.takeup;
         const actual=spinIncrement(p,f,s);
         close(actual,dr*2*Math.PI/TAPE.thicknessMm*real.play.reelRatio.get(id),1e-9);
         phases[j]+=actual;
       });
     }
     close(once.tapePosition,s.tapePosition,1e-10);
     hubs.forEach((p,j)=>close(phases[j],spinIncrement(p,full,once),1e-7));
   }
   assert.equal(backward,hold>.153);
   assert.equal(s.mode,'play');
   assert.ok(s.stroke.velocity>0);
 }
}

// No coast from rest, on a direct wind command, in an open drive or paused.
for (const mode of ['ff','rew']) for (const change of ['start','latched','power','media','service','pause','exploded']) {
 const s=operating('play');
 if(change!=='start') stepDrive(s,.5);
 dispatchOperating(s,{type:change==='latched'?'transport':'cue-start',mode});
 if(change==='power') s.cells=false;
 if(change==='media') s.media='removed';
 if(change==='service') s.view='service';
 if(change==='pause') s.paused=true;
 if(change==='exploded') s.explode=.5;
 const before=s.tapePosition;
 stepDrive(s,.04);
 assert.equal(s.tapePosition,before,change);
 if(change==='pause') {
   s.paused=false;stepDrive(s,.04);
   assert.ok(s.tapePosition>before);
 }
}

// A reel may coast to the limit. Never drive past it or trip the latch
// while the pinch is still clear, even if a single frame covers both.
for (const returning of [false,true]) {
 const s=operating('play');
 stepDrive(s,.5);
 dispatchOperating(s,{type:'cue-start',mode:'ff'});
 if(returning) { stepDrive(s,.5);dispatchOperating(s,{type:'cue-end',mode:'ff'}); }
 dispatchOperating(s,{type:'seek',position:1-1e-5});
 const single=structuredClone(s);
 const last=stepDrive(s,.05);
 assert.equal(s.tapePosition,1);
 assert.equal(s.autoStop,null);
 assert.ok(angle('BAY-030',last,s)>0);
 const stalled=stepDrive(s,.05);
 assert.equal(angle('BAY-030',stalled,s),0);
 assert.equal(s.autoStop,null);
 stepDrive(s,.1);stepDrive(single,.2);
 assert.equal(single.tapePosition,1);
 assert.equal(Boolean(s.autoStop),returning);
 if(returning) close(s.autoStop.elapsed,single.autoStop.elapsed,1e-10);
 stepDrive(s,AUTO_STOP.detect+AUTO_STOP.trip);
 assert.equal(s.mode,returning?'stop':'ff');
}

// Review may run into the beginning, or coast into either limit before
// contact. Clamp that segment first, then allow the incoming drive away.
for (const returning of [false,true]) {
 const s=operating('play');
 stepDrive(s,.5);
 dispatchOperating(s,{type:'cue-start',mode:'rew'});
 if(returning) { stepDrive(s,.5);dispatchOperating(s,{type:'cue-end',mode:'rew'}); }
 const limit=returning?0:1;
 dispatchOperating(s,{type:'seek',position:returning?1e-5:1-1e-5});
 const single=structuredClone(s);
 stepDrive(s,.05);
 assert.equal(s.tapePosition,limit);
 assert.equal(s.autoStop,null);
 const stalled=stepDrive(s,.05);
 assert.equal(angle('BAY-030',stalled,s),0);
 stepDrive(s,.2);stepDrive(single,.3);
 assert.ok(s.tapePosition>0 && s.tapePosition<1);
 close(s.tapePosition,single.tapePosition,1e-10);
}
{
 const s=operating('play');
 stepDrive(s,.5);
 dispatchOperating(s,{type:'cue-start',mode:'rew'});
 stepDrive(s,120);
 assert.equal(s.tapePosition,0);
 const stopped=stepDrive(s,.2);
 assert.ok(stopped.motor>0);
 assert.equal(angle('BAY-031',stopped,s),0);
 dispatchOperating(s,{type:'cue-end',mode:'rew'});
 stepDrive(s,.05);
 assert.equal(s.tapePosition,0);
 stepDrive(s,.2);
 assert.ok(s.tapePosition>0);
}

// Without prior reel motion the tyre still touches the flywheel, but
// neither spindle receives power before the new gear is in mesh.
for(const mode of ['ff','rew']){
 const s=operating(mode,{speed:1});
 beginStroke(s,KEY_TIME);
 dispatchOperating(s,{type:'transport',mode:mode==='ff'?'rew':'ff'});
 beginStroke(s,KEY_TIME/2);
 const f=driveFrame(s,KEY_TIME/2);
 assert.equal(f.tape,0);close(f.idler,KEY_TIME/2);
 for(const id of windingTrain) assert.ok(angle(id,f,s)>0,id);
 for(const id of config.roles.reelDriven) assert.equal(angle(id,f,s),0,id);
}

// Direct winding changes brake the moving tape while the tyre turns.
// A short tap can return to the original direction before reverse pickup.
{
 const parts=data.map(createMotionPart), real=createDrive(parts).transmission;
 const reels=parts.filter(p=>[...TAPE.reels.supply,...TAPE.reels.takeup,...TAPE.reels.drum].includes(p.data.id));
 function tick(s,seconds) {
   const dt=seconds/s.speed;
   beginStroke(s,dt);
   const f=driveFrame(s,dt,null,real);
   advanceOperating(s,dt,null,f);
   return f;
 }
 for(const speed of [.05,1,2]) for(const first of ['ff','rew']) for(const hold of [.07,.14,.4]) {
   const s=operating('stop',{speed});
   dispatchOperating(s,{type:'transport',mode:first});
   tick(s,.6);
   const single=structuredClone(s);
   for(const [mode,seconds] of [[first==='ff'?'rew':'ff',hold],[first,.4]]) {
     const initial=s.stroke.velocity;
     for(const st of [single,s]) dispatchOperating(st,{type:'transport',mode});
     const full=tick(single,seconds);
     const phases=reels.map(()=>0);
     let switches=0, last=Math.sign(initial);
     for(let i=0;i<Math.round(seconds*1000);i++) {
       const p=s.tapePosition, f=tick(s,.001), q=s.tapePosition;
       assert.ok(f.motor>0 && q!==p);
       const sign=Math.sign(q-p);
       if(sign!==last) switches++;
       last=sign;
       if(!engaged(s)) {
         assert.equal(sign,Math.sign(initial));
         close(f.tape,0); close(f.idler,f.motor);
         for(const id of windingTrain) assert.ok(angle(id,f,s)>0,id);
         if(sign<0) close(f.drag,0);
       }
       const a=packRadii(p), b=packRadii(q);
       reels.forEach((part,j)=>{
         const id=part.data.id;
         const dr=TAPE.reels.supply.includes(id)?a.supply-b.supply:b.takeup-a.takeup;
         const d=spinIncrement(part,f,s);
         close(d,dr*2*Math.PI/TAPE.thicknessMm*real.ff.reelRatio.get(id),1e-9);
         phases[j]+=d;
       });
     }
     assert.equal(switches,hold===.07?0:1);
     close(single.tapePosition,s.tapePosition,1e-10);
     close(single.stroke.velocity,s.stroke.velocity,1e-7);
     reels.forEach((part,j)=>close(phases[j],spinIncrement(part,full,single),1e-7));
   }
   assert.equal(s.mode,first);
   assert.equal(s.cue,null);
 }

 // From latched FF or REW, pressing PLAY should brake the actual tape
 // over the pinch stroke, including an interrupted wind reversal.
 for(const speed of [.05,1,2]) for(const wind of ['ff','rew']) for(const interrupt of [false,true]) {
   const s=operating('stop',{speed});
   dispatchOperating(s,{type:'transport',mode:wind});
   tick(s,.6);
   if(interrupt) {
     dispatchOperating(s,{type:'transport',mode:wind==='ff'?'rew':'ff'});
     tick(s,.06);
   }
   const incoming=s.stroke.velocity;
   assert.ok(Math.abs(incoming)>TAPE.speedMmPerS);
   dispatchOperating(s,{type:'transport',mode:'play'});
   const once=structuredClone(s), full=tick(once,.4);
   const owners=reels.filter(p=>real.play.reelRatio.has(p.data.id));
   const phase=owners.map(()=>0);
   for(let i=0;i<400;i++) {
     const before=s.tapePosition, f=tick(s,.001);
     const delta=s.tapePosition-before;
     assert.ok(delta!==0 && f.motor>0);
     if(!engaged(s)) {
       assert.equal(Math.sign(delta),Math.sign(incoming));
       if(i===0) assert.ok(Math.abs(s.stroke.velocity)>.98*Math.abs(incoming));
       assert.equal(isTapeMoving(s),false); // audio awaits pinch contact
       close(f.tape,0);close(angle('BAY-061',f,s),0);
       if(delta<0) close(f.drag,0);
     } else if(!f.clock.wait) assert.ok(delta>0);
     owners.forEach((p,j)=>{
       const step=spinIncrement(p,f,s);
       assert.equal(Math.sign(step),Math.sign(delta),p.data.id);
       phase[j]+=step;
     });
   }
   assert.equal(s.mode,'play');assert.equal(s.cue,null);
   close(s.stroke.velocity,TAPE.speedMmPerS*real.play.speed);
   close(s.tapePosition,once.tapePosition,1e-10);
   owners.forEach((p,j)=>close(phase[j],spinIncrement(p,full,once),1e-7));
 }
}

// A coast may reach a limit before pinch contact. PLAY must start away
// from the beginning or trip normally at the end, never trip early.
for(const wind of ['ff','rew']) {
 const s=operating(wind);
 stepDrive(s,.5);
 dispatchOperating(s,{type:'seek',position:wind==='ff'?1-1e-5:1e-5});
 dispatchOperating(s,{type:'transport',mode:'play'});
 const one=structuredClone(s);
 stepDrive(s,.05);
 assert.equal(s.tapePosition,wind==='ff'?1:0);
 assert.equal(s.autoStop,null);
 stepDrive(s,.25);stepDrive(one,.3);
 close(s.tapePosition,one.tapePosition,1e-10);
 if(wind==='rew') {
   assert.ok(s.tapePosition>0 && !s.autoStop);
 } else {
   close(s.autoStop.elapsed,one.autoStop.elapsed);
   stepDrive(s,AUTO_STOP.detect+AUTO_STOP.trip);
   assert.equal(s.mode,'stop');
 }
}

// Hitting the outgoing tape limit during a change and immediately
// selecting it again stops the reels, but the tyre runs until contact.
for (const mode of ['ff','rew']) {
 const s=operating(mode);
 stepDrive(s,.5);
 const end=mode==='ff'?1:0;
 dispatchOperating(s,{type:'seek',position:end?1-1e-5:1e-5});
 dispatchOperating(s,{type:'transport',mode:end?'rew':'ff'});
 stepDrive(s,.075);
 assert.equal(s.tapePosition,end);
 dispatchOperating(s,{type:'transport',mode});
 const one=structuredClone(s);
 const gap=stepDrive(s,.01);
 assert.ok(!engaged(s));
 close(gap.idler,.01);
 for (const id of config.roles.reelDriven) close(angle(id,gap,s),0);
 const contact=stepDrive(s,.3);
 close(gap.idler+contact.idler,stepDrive(one,.31).idler);
 assert.equal(s.tapePosition,end);
 close(stepDrive(s,.05).idler,0);
 dispatchOperating(s,{type:'transport',mode:end?'rew':'ff'});
 stepDrive(s,.4);
 assert.ok(s.tapePosition>0 && s.tapePosition<1);
}

// A driven pulley must respond to the input shaft and to the actual belt
// contact radius. Alter either in a test fixture, without editing the model.
{
 const parts=freshParts();
 const run=(parts,mode='play')=>{
   const s=operating(mode);
   const {transmission:train}=createDrive(parts.map(p=>({...p})));
   const frame=driveFrame(s,.05,null,train);
   const initial=s.tapePosition;
   const rotation=id=>angle(id,frame,s);
   advanceOperating(s,.05,null,frame);
   return {rotation,travel:s.tapePosition-initial};
 };
 for(const mode of ['play','ff','rew']){
   const normal=run(parts,mode);
   const half=run(parts.map(p=>p.data.id!=='MTR-004'?p:{...p,spin:{...p.spin,[mode]:{...p.spin[mode],rate:p.spin[mode].rate/2}}}),mode);
   const noDrive=run(parts.filter(p=>p.data.id!=='BLT-001'),mode);
   const noSecondary=run(parts.filter(p=>p.data.id!=='BLT-002'),mode);
   for(const id of ['MTR-004','MTR-005','MEC-011','BAY-052','DRV-022','DRV-020','DRV-015','DRV-016','CAM-010',...(mode==='play'?['CLT-030','FWD-021','BAY-061']:['DRV-021','DRV-023','DRV-012','DRV-013'])]){
     const angle=normal.rotation(id);
     assert(angle!==0,id+' should turn');
     close(half.rotation(id),angle/2);
     close(noDrive.rotation(id),id.startsWith('MTR')?angle:0);
   }
   close(noDrive.travel,0);
   close(noSecondary.rotation('MEC-011'),normal.rotation('MEC-011'));
   close(noSecondary.rotation('DRV-020'),0);
   close(noSecondary.rotation('CAM-010'),0);
   if(mode==='play')close(half.travel,normal.travel/2,1e-12);
   else close(noSecondary.rotation('DRV-021'),normal.rotation('DRV-021'));
   for(const {data:p} of installed) if(p.belt){
     const travel=Math.abs(p.belt.mmPerDriverRadian*normal.rotation(p.belt.driverId));
     for(const c of p.belt.contacts)close(Math.abs(normal.rotation(c.owner))*c.pitch_radius_mm,travel,1e-8);
   }
 }
 const bigger=parts.map(p=>p.data.id!=='BLT-001'?p:{...p,data:{...p.data, belt:{...p.data.belt,
   contacts:p.data.belt.contacts.map(c=>c.owner==='MEC-011'?{...c,pitch_radius_mm:c.pitch_radius_mm*2}:c)}}});
 close(run(bigger).rotation('DRV-020'),run(parts).rotation('DRV-020')/2);
}

// Break individual links on the installed model. Neither case visibility
// nor a stored reference animation can provide torque to a disconnected part.
{
 const all = freshParts();
 const omit = id=>all.filter(p=>p.data.id!==id);
 const powered = (parts,dcSeated=false) => operating('play',{motorCircuit:motorCircuit(parts),dcSeated});
 for(const id of ['JCK-13','JCK-35','WIR-PWR-02','WIR-PWR-06','SWT-004','SWT-005',
   'WIR-PWR-07','SB-001','IC-601','RES-608','TR-603','WIR-611','WIR-612','WIR-MTR-01','MTR-031','MTR-025','MTR-020','MTR-032','WIR-MTR-02','MTR-010']){
   for(const dc of [true,false]){
     const s=powered(omit(id),dc);
     assert.equal(powerSource(s),null,id);
     assert.equal(operationIndicatorOn(s),false,id);
     const f=stepDrive(s,1);
     assert.equal(angle('MTR-004',f,s),0,id);
     assert.equal(s.tapePosition,.45,id);
   }
 }
 for(const id of ['AA-001','AA-002','WIR-PWR-04','WIR-PWR-05','WIR-PWR-09','JCK-36']){
   const open=powered(omit(id));
   assert.equal(powerSource(open),null,id);
   assert.equal(stepDrive(open,1).motor,0);
   const dc=powered(omit(id),true);
   assert.equal(powerSource(dc),'DC IN',id);
   assert.ok(stepDrive(dc,1).motor>0);
 }
 const {transmission:altered} = createDrive(all.map(p=>p.data.id==='MTR-004'?p:{...p,
   spin:Object.fromEntries(Object.entries(p.spin).map(([mode,spin])=>[mode,{...spin,rate:spin.rate*7}]))}));
 for(const mode of ['play','ff','rew']){
   const s=operating(mode);
   const f=driveFrame(s,.5), g=driveFrame(s,.5,null,altered);
   for(const p of data) if(p.spin[mode]) close(angle(p.id,f,s),angle(p.id,g,s));
   assert.equal(spinIncrement({data:{id:'UNCONNECTED'},spin:{[mode]:{rate:100}}},g,s),0);
   const disconnected=driveFrame(s,.5,null,null);
   advanceOperating(s,.5,null,disconnected);
   assert.equal(s.tapePosition,.45);
   assert.equal(angle('MTR-004',disconnected,s),0);
   const loose=operating(mode,{view:'service'});
   const empty=operating(mode,{media:'removed'});
   for(const detached of [loose,empty]){
     const frame=driveFrame(detached,1);
     advanceOperating(detached,1,null,frame);
     assert.equal(detached.tapePosition,.45);
     for(const id of config.roles.tapeDragged[mode]) assert.equal(angle(id,frame,detached),0,id);
     for(const id of ['MEDIA-003','MEDIA-004','MEDIA-005','MEDIA-006'])assert.equal(angle(id,frame,detached),0,id);
     assert.ok(angle(mode==='rew'?'DRV-010':'DRV-014',frame,detached)>0);
   }
 }
 const end=operating('play',{tapePosition:1});
 const {transmission:noCam,cam}=createDrive(omit('DRV-016'));
 assert.equal(cam.spin.play.rate,noCam.play.rate.get(cam.data.id));
 const f=driveFrame(end,10,null,noCam);
 advanceOperating(end,10,null,f);
 assert.equal(end.autoStop,null);
 assert.equal(end.mode,'play');
 assert.equal(angle('CAM-010',f,end),0);
 assert.ok(angle('DRV-015',f,end)>0);
 assert.equal(angle('DRV-010',f,end),0);
}
// The viewer refits BLT-002 before creating the transmission. Check the live
// ratios and both fitted surfaces, since the native export has a different path.
{
 // Only the comparison to exported speeds uses the unfitted native path.
 const native=createTransmission(freshParts());
 assert.equal(typeof fit,'function');
 const band=installed.find(p=>p.data.id==='BLT-002').data;
 close(2*Math.PI/fixture.play.rate.get('CAM-010'),3.08,.0001);
 for(const mode of ['play','ff','rew']){
   for(const p of data) if(p.spin[mode])
     close(Math.abs(native[mode].rate.get(p.id))/p.spin[mode].rate,1,.00002);
   for(const id of ['MTR-005','MEC-011','DRV-022','BAY-052'])
     assert.equal(native[mode].rate.get(id),fixture[mode].rate.get(id));
   const [a,b]=band.belt.contacts.map(c=>c.pitch_radius_mm*fixture[mode].rate.get(c.owner));
   close(a,b,.0001);
 }
 const raw=geometryBuffer(band.package);
 const attr=(Type,[offset,count])=>new Type(raw.buffer,raw.byteOffset+offset,count);
 function surface(part){
   // Both parts share a stationary local frame. Only the belt texture travels.
   assert.deepEqual(part.poses,band.poses);
   assert.equal(part.package,band.package);
   const triangles=[];
   for(const m of part.meshes){
     const g=new BufferGeometry();
     const xyz=Float32Array.from(attr(Uint16Array,m.p),(v,i)=>m.pmin[i%3]+v*m.pscale[i%3]);
     g.setAttribute('position',new BufferAttribute(xyz,3));
     g.setAttribute('normal',new BufferAttribute(attr(Int16Array,m.n),3,true));
     g.setIndex(new BufferAttribute(attr(m.indexType==='u16'?Uint16Array:Uint32Array,m.i),1));
     if(m.beltS)g.setAttribute('beltS',new BufferAttribute(attr(Float32Array,m.beltS),1));
     if(part.id==='THR-002'){
       const copy=g.clone(), pos=copy.attributes.position;
       pos.setX(0,pos.getX(0)+.01);
       const changed=pos.array.slice();
       fit(part.id,copy);
       assert.deepEqual(pos.array,changed,'Do not relieve a replacement post');
     }
     fit(part.id,g);
     if(m.beltS){
       const stations=new Set(g.attributes.beltS.array);
       assert.equal(stations.size,band.belt.rings+1);
       close(Math.max(...stations),byId.get('BLT-002').belt.loopLengthMm,.00001);
     }
     const points=Array.from({length:g.attributes.position.count},(_,i)=>new Vector3().fromBufferAttribute(g.attributes.position,i));
     const ix=g.index.array;
     for(let i=0;i<ix.length;i+=3)triangles.push(tri([points[ix[i]],points[ix[i+1]],points[ix[i+2]]]));
   }
   assert(triangles.length);
   return tree(triangles);
 }
 assert(!pair(surface(band),surface(byId.get('THR-002')),.001),'Fitted BLT-002 must clear the THR-002 boss by more than 0.001 mm');
}
console.log('Circuit continuity, power, engagement, frame splitting, belt fit, gears, reel travel, wind limits and automatic shut-off verified.');
