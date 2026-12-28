import './test_setup.mjs';
import {pageHtml,modelFile,geometryBytes,geometryBuffer,viewFiles,fakeDocument} from './kit_files.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {gunzipSync} from 'node:zlib';
import * as T from 'three';
import {beltTravel,advancePartAngle,stripeCoverage,wrapDistance} from '../viewer/drive-motion.mjs';
import {hasDriveSurface,makeDriveMaterial} from '../viewer/drive-materials.mjs';
import {assertInventoryCoverage} from './inventory_contract.mjs';
import {countGeometry} from './geometry_contract.mjs';
import {createDrive} from '../viewer/transmission.mjs';
import {createOperatingState} from '../viewer/operating-state.mjs';
import {tourMotion} from '../viewer/tour-timeline.mjs';
const windSpeed=JSON.parse(await (await import('node:fs/promises')).readFile(new URL('../../edit/targets.json',import.meta.url),'utf8')).targets.find(t=>t.id==='motor.speed_while_winding').value;

const read=p=>JSON.parse(fs.readFileSync(p));
const model=read('build/exports/model.json'),packed=read('build/exports/model-packed.json'),viewer=read('build/viewer-data/model.json');
assertInventoryCoverage(model);
const bytes=gunzipSync(fs.readFileSync('build/exports/model.bin.gz'));
const packedBytes=gunzipSync(fs.readFileSync('build/exports/model-packed.bin.gz'));
const array=(b,range,C=Float32Array)=>new C(b.buffer,b.byteOffset+range[0],range[1]);
const close=(a,b,t,label)=>assert.ok(Math.abs(a-b)<=t,`${label}: ${a} / ${b}`);
let triangles=0,scalars=0,seamTriangles=0,coordinateComparisons=0,phaseChecks=0;
const frozen=countGeometry(model,bytes);triangles=frozen.triangles;scalars=frozen.scalars;
for(const p of model.parts){
 if(!p.belt)continue;
 const b=p.belt,pp=packed.parts.find(q=>q.id===p.id),vp=viewer.parts.find(q=>q.id===p.id);
 assert.deepEqual(pp.belt,b);assert.deepEqual(vp.belt,b);
 const pkg=geometryBuffer(vp.package);
 assert.ok(b.loopLengthMm>120&&b.loopLengthMm<165);
 assert.ok(Object.values(b.modeledMismatchMmS).every(v=>v<.002));
 assert.equal(p.spin&&Object.keys(p.spin).length,0,'Belt path must stay rigid; only its surface cue travels');
 for(let c=0;c<p.meshes.length;c++) {
  const mesh=p.meshes[c],distance=array(bytes,mesh.beltS),packedDistance=array(packedBytes,pp.meshes[c].beltS),loadedDistance=array(pkg,vp.meshes[c].beltS);
  assert.equal(distance.length,mesh.p[1]/3);
  assert.equal(Math.min(...distance),0);close(Math.max(...distance),b.loopLengthMm,.00002,'Seam L');
  assert.equal(new Set(distance).size,b.rings+1,'Exactly one distance per native ring plus export seam');
  for(let i=0;i<distance.length;i++){assert.equal(distance[i],packedDistance[i]);assert.equal(distance[i],loadedDistance[i]);coordinateComparisons++;}
  const inds=array(bytes,mesh.i,Uint32Array),positions=array(bytes,mesh.p),zero=new Set(),end=new Set();
  for(let i=0;i<distance.length;i++) {
   const key=[...positions.subarray(i*3,i*3+3)].join(',');
   if(distance[i]===0)zero.add(key);
   if(Math.abs(distance[i]-b.loopLengthMm)<.00002)end.add(key);
  }
  assert.deepEqual(end,zero,'Export seam copies have exactly the same native positions');
  for(let i=0;i<inds.length;i+=3) {
   const s=[distance[inds[i]],distance[inds[i+1]],distance[inds[i+2]]];
   assert.ok(Math.max(...s)-Math.min(...s)<.255,'Triangle interpolates backwards across the loop seam');
   if(Math.max(...s)>b.loopLengthMm-.00002){seamTriangles++;assert.ok(Math.min(...s)>b.loopLengthMm-.255);}
  }
 }
 // Independent periodic run counting, including a mark straddling the seam.
 for(const phase of [0,.0001,b.loopLengthMm/3,b.loopLengthMm-.2,3*b.loopLengthMm]) {
  const n=32768,mask=Array.from({length:n},(_,i)=>stripeCoverage(i*b.loopLengthMm/n,phase,b.loopLengthMm,b.stripeWidthMm)>.5);
  assert.equal(mask.filter((v,i)=>v&&!mask[(i+n-1)%n]).length,1,'One complete stripe per loop');
  close(mask.filter(Boolean).length/n*b.loopLengthMm,b.stripeWidthMm,.012,'White stripe width');
  close(stripeCoverage(0,phase,b.loopLengthMm,b.stripeWidthMm),stripeCoverage(b.loopLengthMm,phase,b.loopLengthMm,b.stripeWidthMm),1e-9,'Seam appearance');
 }
 const driver=model.parts.find(q=>q.id===b.driverId),reference=new T.Vector3().fromArray(driver.spin.play.axis);
 const spin=mode=>{const r=driver.spin[mode];return r?{rate:r.rate*reference.dot(new T.Vector3().fromArray(r.axis))}:null;};
 let angle=0,oracle=0;
 const state={mode:'play',view:'assembled',media:'loaded',door:false,paused:false,explode:0,radial:0,speed:1};
 for(const event of [
  {dt:.1},{dt:1.5,speed:.05},{dt:.27,mode:'ff',speed:1},{dt:.4,mode:'rew'},
  {dt:2,paused:true},{dt:.2,paused:false,view:'service'},{dt:3,view:'exploded',radial:1},
  {dt:3,view:'catalog',radial:0,explode:1},{dt:.4,view:'assembled',explode:0,displayExplosion:.3},{dt:.31,displayExplosion:0},
  {dt:1,door:true},{dt:.2,door:false},{dt:0}, // resume after background: no hidden elapsed time
 ]) {
  Object.assign(state,event);
  const enabled=!state.paused&&!['exploded','catalog'].includes(state.view)&&!(state.displayExplosion>0)&&!(state.displayRadial>0);
  if(enabled)oracle+=spin(state.mode).rate*event.dt*state.speed;
  angle=advancePartAngle(angle,driver,spin(state.mode),state,event.dt);
  close(angle,oracle,1e-10,'Pulley accumulation');
  // Contact speed from an independently sampled native angular delta.
  const native=b.contacts.find(c=>c.owner===b.driverId);
  const speedPerPositiveAngle=native.signed_speed_mm_s.play/driver.spin.play.rate;
  const expected=wrapDistance(oracle*speedPerPositiveAngle,b.loopLengthMm);
  close(beltTravel(b,angle),expected,.002,'Travel follows native signed contact velocity');phaseChecks++;
 }
 assert.equal(beltTravel(b,0),0,'Reset clears belt travel with pulley angle');
 close(spin('ff').rate,spin('play').rate*windSpeed,1e-3,'FF does not multiply motor speed: the servo holds the motor at its PLAY speed');
 close(spin('rew').rate,spin('ff').rate,1e-8,'The motor turns the same way and as fast in REW as in FF');
 const parts=portableTapePlayerData.model.meta.parts.map(data=>({data,spin:data.spin}));
 const {transmission}=createDrive(parts);
 const installed=parts.find(part=>part.data.id===p.id).data.belt;
 const rotating=parts.filter(p=>Object.keys(p.spin).length);
 const source=createOperatingState({speed:1});
 const seekSteps=[{duration:5,mode:'play',view:'service'},{duration:3,mode:'ff',view:'service'},{duration:2,mode:'rew',view:'assembled'},{duration:4,mode:'play',view:'catalog'}];
 for(const time of [0,1,7,9,14,3,0]) {
  tourMotion(time,seekSteps,source,rotating,transmission);
  const a=rotating.find(q=>q.data.id===b.driverId).phase;
  const shaft=rotating.find(q=>q.data.id==='MTR-004').phase;
  const independent=shaft*transmission.play.perRadian.get(b.driverId);
  if(time>0)assert(shaft>0 && shaft<transmission.play.shaft*Math.min(time,10),'Switch and run-up consume some time');
  close(beltTravel(installed,a),beltTravel(installed,independent),1e-8,'Seek and separated chapters');phaseChecks++;
 }
 for(const c of b.contacts) {
  const wheel=model.parts.find(q=>q.id===c.owner);
  assert.equal(wheel.rest_when_separated,false);assert.deepEqual(wheel.service,[0,0,0],'Service must keep the entire audited drive assembled');
 }
}
assert.equal(seamTriangles,64);
const surfaces=model.parts.filter(p=>hasDriveSurface(p)&&!p.belt&&!p.motorWitness);
assert.equal(surfaces.length,14);
for (const part of surfaces) {
 const exposure={value:.2};
 const mat=makeDriveMaterial(new T.MeshStandardMaterial(),part,{exposure});
 const shader={...T.ShaderLib.standard,uniforms:{}};
 mat.onBeforeCompile(shader);
 assert.ok(shader.fragmentShader.includes('wheelSinc'));
 assert.equal(shader.uniforms.cueExposure,exposure);
 const {cueU,cueV,cueCenter}=shader.uniforms;
 assert.deepEqual(cueCenter.value.toArray(),Object.values(part.spin)[0].center);
 assert.ok(Math.abs(cueU.value.dot(cueV.value))<1e-8);
}
for(const p of model.parts.filter(p=>p.belt||p.motorWitness)) {
 const base=new T.MeshStandardMaterial({color:0x665544});
 const uniform={value:0},enabled={value:1},exposure={value:0};
 const material=makeDriveMaterial(base,p,{travel:uniform,enabled,exposure});
 const shader={uniforms:{},vertexShader:T.ShaderLib.standard.vertexShader,fragmentShader:T.ShaderLib.standard.fragmentShader};material.onBeforeCompile(shader);
 assert.ok(shader.fragmentShader.includes('cueMask'));
 assert.strictEqual(shader.uniforms.cueEnabled,enabled);
 assert.strictEqual(shader.uniforms.cueExposure,exposure);
 assert.match(shader.fragmentShader,/uniform float cueExposure;/);
 // Highlighting a running part must neither freeze the mark nor reset
 // the exposure. With no motion supplied its surface stays sharp.
 const highlighted=makeDriveMaterial(base,p,{travel:uniform,enabled,exposure,highlight:true});
 assert.strictEqual(highlighted.userData.driveCueUniforms.cueExposure,exposure);
 assert.equal(makeDriveMaterial(base,p).userData.driveCueUniforms.cueExposure.value,0);
 exposure.value=(p.belt?p.belt.contacts[0].signed_speed_mm_s.play:p.spin.play.rate)/120;
 assert.equal(uniform.value,0,'Exposure must not advance the belt phase');
 assert.equal(enabled.value,1);
 assert.ok(shader.fragmentShader.includes('fwidth'));
 if(p.belt){
  assert.strictEqual(shader.uniforms.beltTravel,uniform);assert.ok(shader.vertexShader.includes('attribute float beltS'));assert.equal(material.roughness,.88);
  assert.match(shader.fragmentShader,/float shutter = clamp\(cueExposure,-stripeWidth,stripeWidth\)/);
  assert.match(shader.fragmentShader,/vBeltS\s*-\s*beltTravel\s*\+\s*0\.5\s*\*\s*shutter/,'Centre the trailing exposure on signed belt travel');
  assert.match(shader.fragmentShader,/abs\(cueExposure\).*period\/beltLength/,'Filter grain over the distance travelled');
 }
 else {
  assert.ok(!Object.hasOwn(shader.uniforms,'beltTravel'),'Motor masks have no independent time/phase uniform');
  assert.ok(shader.vertexShader.includes('vCuePosition=position'));
  assert.match(shader.fragmentShader,/clamp\(cueExposure,-6\.283\d*,6\.283\d*\)/,'Do not sample more than a full turn');
  assert.match(shader.fragmentShader,/cueTotal\s*\/\s*float\(samples\)/,'Average the swept owner-local marks');
  const w=p.motorWitness;assert.ok(w.axis[1]<-.99,'Witness must face the exposed drive end, away from the motor housing');const axis=new T.Vector3().fromArray(w.axis),u=new T.Vector3(1,0,0).addScaledVector(axis,-axis.x).normalize();
  const point=new T.Vector3().fromArray(w.center).addScaledVector(axis,w.endProjection).addScaledVector(u,w.radiusMm*(w.kind==='shaft'?.48:.65));
  const ray=new T.Raycaster(point.clone().addScaledVector(axis,1),axis.clone().negate());
  let found=false;
  for(const mesh of p.meshes){const g=new T.BufferGeometry();g.setAttribute('position',new T.BufferAttribute(array(bytes,mesh.p),3));g.setIndex(new T.BufferAttribute(array(bytes,mesh.i,Uint32Array),1));const m=new T.Mesh(g,new T.MeshBasicMaterial({side:T.DoubleSide}));m.updateMatrixWorld();const hits=ray.intersectObject(m);if(hits.length&&hits[0].point.distanceTo(point)<.02)found=true;}
  assert.ok(found,`${p.id} witness location must intersect its exposed end face`);
  if(w.kind==='pulley') {
   assert.ok(Number.isFinite(w.backProjection)&&w.backProjection<w.endProjection);
   assert.equal(packed.parts.find(q=>q.id===p.id).motorWitness.backProjection,w.backProjection);
   assert.equal(viewer.parts.find(q=>q.id===p.id).motorWitness.backProjection,w.backProjection);
   const backPoint=new T.Vector3().fromArray(w.center).addScaledVector(axis,w.backProjection).addScaledVector(u,w.radiusMm*.72);
   const backRay=new T.Raycaster(backPoint.clone().addScaledVector(axis,-1),axis);
   let backFound=false;
   for(const mesh of p.meshes){const g=new T.BufferGeometry();g.setAttribute('position',new T.BufferAttribute(array(bytes,mesh.p),3));g.setIndex(new T.BufferAttribute(array(bytes,mesh.i,Uint32Array),1));const m=new T.Mesh(g,new T.MeshBasicMaterial({side:T.DoubleSide}));m.updateMatrixWorld();const hits=backRay.intersectObject(m);if(hits.length&&hits[0].point.distanceTo(backPoint)<.02)backFound=true;}
   assert.ok(backFound,'Lower pulley dot must intersect the opposite end face');
   assert.equal(shader.uniforms.cueBack.value,w.backProjection);
   const rimPoint=new T.Vector3().fromArray(w.center).addScaledVector(axis,w.endProjection-.375).addScaledVector(u,w.radiusMm);
   const rimRay=new T.Raycaster(rimPoint.clone().addScaledVector(u,1),u.clone().negate());
   let rimFound=false;
   for(const mesh of p.meshes){const g=new T.BufferGeometry();g.setAttribute('position',new T.BufferAttribute(array(bytes,mesh.p),3));g.setIndex(new T.BufferAttribute(array(bytes,mesh.i,Uint32Array),1));const m=new T.Mesh(g,new T.MeshBasicMaterial({side:T.DoubleSide}));m.updateMatrixWorld();const hits=rimRay.intersectObject(m);if(hits.length&&hits[0].point.distanceTo(rimPoint)<.02)rimFound=true;}
   assert.ok(rimFound,'Small lower-rim dot must intersect the actual flange');
  }
  const turned=point.clone().sub(new T.Vector3().fromArray(w.center)).applyAxisAngle(axis,.6).add(new T.Vector3().fromArray(w.center));
  assert.ok(turned.distanceTo(point)>.05,'Off-axis mark must visibly move with the owner transform');
 }
}
const context=viewer.inspectionContexts.motorCutaway;
for(const id of ['MTR-001','MTR-002','MTR-003','MTR-010','MTR-013','MTR-030','MTR-040','MTR-041'])assert.ok(!context.partIds.includes(id),'Opaque motor cover must be hidden in the cutaway');
for(const id of ['MTR-004','MTR-005','MTR-020','MTR-025','MTR-011','MTR-031','MTR-033'])assert.ok(context.partIds.includes(id),'Cutaway retains moving and stationary inspection references');
for(const pid of ['MTR-001','MTR-002','MTR-003','MTR-010','MTR-011','MTR-012','MTR-013','MTR-030','MTR-031','MTR-032','MTR-033','MTR-034','MTR-040','MTR-041','MTR-042'])if(context.partIds.includes(pid))assert.deepEqual(model.parts.find(p=>p.id===pid).spin,{},'Fixed motor part exported as rotating');
assert.equal(model.parts.filter(p=>p.belt).length,2);
assert(coordinateComparisons>0&&phaseChecks>0);
console.log(`Drive motion: ${coordinateComparisons} belt distances compared in three exports, ${phaseChecks} phase checks. The ranges of ${scalars} position and normal values and ${triangles} triangles lie inside the export; their values are not compared here.`);
