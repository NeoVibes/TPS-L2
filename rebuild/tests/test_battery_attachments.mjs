import './test_setup.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {Matrix4,Vector3,Quaternion} from 'three';
import {createDoorMotion,applyHingePose} from '../viewer/door-motion.mjs';
import {explodedAssemblyId} from '../viewer/exploded-layout.mjs';
const read=p=>JSON.parse(fs.readFileSync(p));
const model=read('build/viewer-data/model.json'),attachmentPath='build/exports/native-checks.json',native=read(attachmentPath);
assert(native.native_unchanged);assert.equal(native.native_sha256,model.source_sha256);
const ids=['EXT-040','EXT-041','EXT-042'],parts=Object.fromEntries(model.parts.map(p=>[p.id,p])),hinges=Object.fromEntries(ids.map(id=>[id,createDoorMotion(parts[id],{battery:true})]));
const target=read('../edit/targets.json').targets.find(t=>t.id==='battery_cover.open_angle');
const check=read('../view/assessment-results.json').checks.find(c=>c.target===target.id);
assert.equal(check.status,'pass');
// The register gives the image uncertainty. All three exported pieces
// must actually move through the selected angle, to export precision.
for(const id of ids) {
 const degrees=hinges[id].angle*180/Math.PI;
 assert(hinges[id].axis.x < -.999999 && Math.abs(degrees-target.value)<.001,id+' opens outwards to '+target.value+' degrees');
 assert(Math.abs(degrees-check.value)<.001,id+' agrees with the measured pose');
}
const scaled=structuredClone(parts['EXT-042']);scaled.poses.battery_open[2][1]+=0.01;assert.throws(()=>createDoorMotion(scaled,{battery:true}),/scale changes/);
let maxPointError=0,comparisons=0;
assert.deepEqual(native.battery.map(s=>s.progress),[0,.01,.05,.1,.15,.2,.25,.3,.4,.5,.6,.7,.75,.8,.9,.95,1,.8,.5,.2,0],'the battery lid samples are incomplete');
for(const sample of native.battery){
 for(const id of ids){
  const h=hinges[id],q=h.closedQuaternion.clone().slerp(h.openQuaternion,sample.progress),position=applyHingePose(h,q),m=new Matrix4().compose(position,q,new Vector3(...parts[id].poses.stop[2]));
  const expected=new Matrix4().set(...sample.matrices[id].flat());
  for(const point of [[-28,-64.6,-14.44],[3.5,-53.6,-14.38],[-12,-58,-14.4]]){
   const actual=new Vector3(...point).applyMatrix4(m),ref=new Vector3(...point).applyMatrix4(expected);maxPointError=Math.max(maxPointError,actual.distanceTo(ref));comparisons++;
  }
  assert.equal(explodedAssemblyId(parts[id]),'battery-door');
 }
}
assert(maxPointError<.002,maxPointError);
assert.deepEqual(parts['EXT-042'].service,parts['EXT-040'].service,'Applied label must remain with service lid');
const screws=['SCR-F01','SCR-F02','SCR-R01','SCR-R02','SCR-T01','SCR-T02','SCR-T03'];
for(const id of [...screws,'EXT-052','EXT-042']) assert.equal(parts[id].package,'exterior',id+' must be present in the cold-load closed-cover package');
for(const id of screws) assert.deepEqual(parts[id].poses.stop,parts[id].poses.battery_open,id+' must not move or disappear with lid operation');
console.log('BATTERY ATTACHMENTS PASS',comparisons,maxPointError);
