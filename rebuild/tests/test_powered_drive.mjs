import './test_setup.mjs';
import assert from 'node:assert/strict';
import config from '../config/model.json' with {type:'json'};
import {advanceOperating, createOperatingState, dispatchOperating, isTapeMoving, powerSource, motorCircuit, batteryReleasePosition, updateJack, AUTO_STOP, STOP_CYCLE} from '../viewer/operating-state.mjs';
import {beginStroke, engaged, KEY_TIME} from '../viewer/engagement.mjs';
import {RUN_UP, RUN_DOWN, switchTravel} from '../viewer/flywheel.mjs';
import {createDrive, createTransmission} from '../viewer/transmission.mjs';
import {driveFrame as integrateDrive,spinIncrement} from '../viewer/motion-rules.mjs';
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
assert(lift>0&&lift<1);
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

// During a direct reversal the tyre still touches the flywheel. The
// swinging gear has to reach the opposite side before either reel turns.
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
