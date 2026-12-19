import './test_setup.mjs';
import assert from 'node:assert/strict';
import {viewFragment,readView,shareAddress,demonstrations} from '../viewer/view-link.mjs';
import {createOperatingState,advanceOperating,dispatchOperating} from '../viewer/operating-state.mjs';
import {driveFrame,spinIncrement} from '../viewer/motion-rules.mjs';
import {createDrive} from '../viewer/transmission.mjs';
import {planShutoff} from '../viewer/shutoff.mjs';
import {beginStroke} from '../viewer/engagement.mjs';
const model = globalThis.portableTapePlayerData.model.meta;
const vec = (...a) => ({toArray:()=>a});
const stage = {camera:{position:vec(0,0,20),up:vec(0,1,0),zoom:1},orbit:{target:vec(0,0,0)}};
const state = {view:'assembled',projection:'perspective',exterior:'early',cassetteVariant:'original',
  contextKey:'transport',tapeSide:true,boardsFitted:true,driveClose:true,shellOpacity:47,explode:0,radial:0,
  selected:{data:{id:'BAY-060'}},audioSource:'local',filename:'PRIVATE.wav',url:'blob:PRIVATE',theme:'dark'};
const fragment = viewFragment(state,stage);
assert(!/PRIVATE|blob|dark|local/.test(fragment));
const data = new URLSearchParams(fragment.slice(1)).get('view');
const v = readView(data,model);
assert(v && v.part === 'BAY-060' && v.driveClose && v.tapeSide && v.boardsFitted);
const parsed = patch => readView(JSON.stringify({...v,...patch}),model);
assert(parsed({projection:'orthographic',extent:22,zoom:3}));
for (const patch of [{v:2},{position:[0,0,0]},{target:[null,1,0]},{up:[0,0,1]},{zoom:0},{zoom:3},
  {projection:'orthographic',extent:99999},{opacity:-2},{opacity:101},{exterior:'constructor'},
  {context:'__proto__'},{part:'unknown'},{tapeSide:'no'},{boardsFitted:1},{audio:'secret'},{spread:.5}])
  assert.equal(parsed(patch),null);
for (const raw of ['', '%', 'null','{}','1e999','[]']) assert.equal(readView(raw,model),null);
const page = new URL('https://neovibes.github.io/TPS-L2/?private=1#other');
assert.equal(shareAddress(fragment,page,false),'https://neovibes.github.io/TPS-L2/'+fragment);
for (const url of ['file:///private/player.html','http://localhost:8000/secret','http://127.0.0.1/','http://[::1]/'])
  assert.equal(shareAddress(fragment,new URL(url),false),fragment);
assert.equal(shareAddress(fragment,page,true),fragment);

const parts = model.parts.map(data=>({data,spin:data.spin,phase:0}));
const {transmission,cam} = createDrive(parts);
const sweep = Array.from({length:1440},(_,i)=>{
  cam.phase=2*Math.PI*i/1440;
  return planShutoff(cam).duration;
});
const spec = demonstrations.autostop;
for (const fps of [3,12,60,120]) for (const reduced of [false,true]) {
  const s=createOperatingState({view:'assembled',explode:0,radial:0,speed:spec.speed,tapePosition:spec.position});
  cam.phase=spec.phase;
  dispatchOperating(s,{type:'transport',mode:'play'});
  let t=0,stall,motor;
  while (s.mode==='play' && t<20) {
    const dt=1/fps;
    t+=dt;
    beginStroke(s,dt,reduced);
    const f=driveFrame(s,dt,cam,transmission);
    advanceOperating(s,dt,cam,f);
    cam.phase+=spinIncrement(cam,f,s);
    if (!motor && f.motor) motor=t;
    if (!stall && s.autoStop) {
      stall=t;
      assert(s.autoStop.duration<Math.min(...sweep)+.08);
    }
  }
  assert(motor>0 && motor<stall && stall<t && t<7.1);
  assert.equal(s.mode,'stop');
  assert.equal(s.tapePosition,1);
  // First available tooth at 320°, then three pitches to the 440° release.
  assert(Math.abs(cam.phase-440*Math.PI/180)<1e-7);
}
console.log('Safe view links and short auto-stop demonstrated at both motion settings.');
