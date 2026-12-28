import './test_setup.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {gunzipSync} from 'node:zlib';
import * as T from 'three';
import {cassetteLift,applyArticulation,cassetteRelease,releaseCassette} from '../viewer/eject-motion.mjs';
import {mergeOwnerGeometries} from '../viewer/owner-geometry.mjs';
const model=JSON.parse(fs.readFileSync('build/exports/model.json')),packed=JSON.parse(fs.readFileSync('build/exports/model-packed.json')),p=model.parts.find(p=>p.id==='STP-003'),a=p.meshes.filter(m=>m.articulation),contact=p.ejectContact;
assert(a.length>0);assert.deepEqual(packed.parts.find(x=>x.id===p.id).meshes.map(m=>m.articulation),p.meshes.map(m=>m.articulation));
const mesh=new T.Object3D(),spec=a[0].articulation,pivot=new T.Vector3().fromArray(spec.pivot),q=new T.Vector3(9.2,42.1,3.5);let maxPivotError=0;
for(let i=0;i<=100;i++){applyArticulation(mesh,spec,i/100);mesh.updateMatrix();maxPivotError=Math.max(maxPivotError,pivot.clone().applyMatrix4(mesh.matrix).distanceTo(pivot));assert(Math.abs(mesh.quaternion.length()-1)<1e-12);}assert(maxPivotError<1e-10);applyArticulation(mesh,spec,0);assert.equal(mesh.position.length(),0);assert.equal(mesh.quaternion.w,1);
const g=new T.BoxGeometry(1,1,1);g.clearGroups();g.userData.nativeArticulation=spec;const records=[{geometry:g,materialIndex:0,ownerId:p.id},{geometry:g.clone(),materialIndex:0,ownerId:p.id}];assert.equal(mergeOwnerGeometries(records,[{opacity:1}]).length,2);
assert(cassetteLift(contact,1)>3&&cassetteLift(contact,1)<4);assert.equal(cassetteLift(contact,0),0);
for(let i=0;i<=100;i++)assert(cassetteLift(contact,i/100)>=0);
// The cassette tips out from under the liner's two hooks. Blender and the viewer follow one table: at full EJECT every
// cassette part and the spring tab stand where Blender has them.
const {path,pivot_xz_mm:[ex,ez]}=JSON.parse(fs.readFileSync('config/model.json')).cassette.release,byId=id=>model.parts.find(p=>p.id===id),raised=cassetteLift(contact,1);
for(const c of model.parts.filter(p=>p.is_cassette)){const at=k=>({p:new T.Vector3(...c.poses[k][0]),q:new T.Quaternion(...c.poses[k][1])}),mine=at('stop'),native=at('eject');
 releaseCassette(mine.p,mine.q,raised);assert(mine.p.distanceTo(native.p)<.002&&mine.q.angleTo(native.q)<1e-4,`${c.id} leaves on EJECT as it does in Blender`);}
const bend=byId('BAY-074').meshes.find(m=>m.deformation).deformation.targets[0].weights;assert(Math.abs(bend.eject-cassetteRelease(raised).tab)<.002&&bend.stop===0,'the spring tab leans back as it does in Blender');
// Its face must pass below the hooks' undersides until its back edge is out in front of them; straight up it would not.
const raw=gunzipSync(fs.readFileSync('build/exports/model.bin.gz')),points=p=>{const [t,q,s]=p.poses.stop,M=new T.Matrix4().compose(new T.Vector3(...t),new T.Quaternion(...q),new T.Vector3(...s));
 return p.meshes.flatMap(m=>{const v=new Float32Array(raw.buffer,raw.byteOffset+m.p[0],m.p[1]),o=[];for(let i=0;i<v.length;i+=3)o.push(new T.Vector3(v[i],v[i+1],v[i+2]).applyMatrix4(M));return o;});};
const hook=points(byId('BAY-010')).filter(v=>v.x<-37&&v.z>9),tip=Math.max(...hook.map(v=>v.x)),under=Math.min(...hook.map(v=>v.z)),top=Math.max(...hook.map(v=>v.z)),shell=points(byId('MEDIA-001'));
const back=Math.min(...shell.map(v=>v.x)),face=Math.max(...shell.filter(v=>v.x<back+5).map(v=>v.z)),low=Math.min(...points(byId('MEDIA-002')).filter(v=>v.x<back+5).map(v=>v.z));
assert(tip-back>1&&under>face,'the hooks reach over the seated cassette');
const room=(angle,slide,rise)=>{const c=Math.cos(angle),s=Math.sin(angle),at=(x,z)=>[ex+slide+c*(x-ex)-s*(z-ez),ez+rise+s*(x-ex)+c*(z-ez)],[fx,fz]=at(back,face),[bx,bz]=at(back,low);
 return Math.max(under-(fz+(tip-fx)*Math.tan(angle)),fx-tip,bz-top);};   // under the hook, in front of it, or above it
let least=Infinity;for(let lift=0;lift<=path.at(-1)[0]+10;lift+=.05){const r=cassetteRelease(lift);least=Math.min(least,room(r.angle,r.slide,r.rise));}
assert(least>.1,`the cassette comes within ${least} mm of a hook on its way out`);assert(room(0,0,raised)<0,'lifted straight up it would run into the hooks');
for(let i=1;i<path.length;i++)assert(path[i][0]>path[i-1][0]);const level=cassetteRelease(75);assert(level.angle===0&&level.slide===path.at(-1)[2]&&Math.abs(level.rise-75)<1e-9);
// The open door stands in the way of a straight lift. The cassette passes in front of the black plate on the door's inside and the door's free edge.
const door=byId('EXT-030'),shut=[...points(door),...points(byId('EXT-032'))],turned=(()=>{const [t,q]=door.poses.open,[t0,q0]=door.poses.stop,M=new T.Matrix4().compose(new T.Vector3(...t),new T.Quaternion(...q),new T.Vector3(1,1,1)).multiply(new T.Matrix4().compose(new T.Vector3(...t0),new T.Quaternion(...q0),new T.Vector3(1,1,1)).invert());return shut.map(v=>v.clone().applyMatrix4(M));})();
const outline=[...shell,...points(byId('MEDIA-002'))].map(v=>[v.x,v.z]),walls=turned.filter((v,i)=>shut[i].y>-57&&shut[i].y<42),angle=new T.Quaternion(...door.poses.stop[1]).angleTo(new T.Quaternion(...door.poses.open[1])),n=[Math.sin(angle),-Math.cos(angle)];
const inner=Math.max(...walls.filter((v,i)=>v.z>12).map(v=>v.x*n[0]+v.z*n[1])),reach=Math.max(...walls.map(v=>v.z));
const past=(lift,straight)=>{const r=straight?{angle:0,slide:0,rise:lift}:cassetteRelease(lift),c=Math.cos(r.angle),s=Math.sin(r.angle);let gap=Infinity,low=Infinity;for(const [x,z] of outline){const X=ex+r.slide+c*(x-ex)-s*(z-ez),Z=ez+r.rise+s*(x-ex)+c*(z-ez);gap=Math.min(gap,X*n[0]+Z*n[1]-inner);low=Math.min(low,Z);}return Math.max(gap,low-reach);};
let doorRoom=Infinity;for(let lift=6;lift<=75;lift+=1)doorRoom=Math.min(doorRoom,past(lift));
assert(doorRoom>.5,`the cassette comes within ${doorRoom} mm of the open door`);assert(past(40,true)<0,'lifted straight up it would run into the door');
console.log('EJECT MOTION PASS',JSON.stringify({ejectTiltDegrees:cassetteRelease(raised).angle*180/Math.PI,leastRoomToHooksMm:least,leastRoomToDoorMm:doorRoom}));
