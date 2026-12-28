import './test_setup.mjs';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Vector3, Quaternion, Matrix4 } from 'three';
import { DOOR_PART_IDS, createDoorMotion, applyHingePose } from '../viewer/door-motion.mjs';
import { createDoorArm, doorArmPose } from '../viewer/door-arm.mjs';

const model = JSON.parse(await readFile('build/exports/model.json'));
const reference=JSON.parse(await readFile('build/exports/native-checks.json'));assert.equal(reference.native_sha256,model.source_sha256);assert(reference.native_unchanged);
const shaft = model.parts.find(p => p.id === 'HINGE-010');
assert.deepEqual(shaft.poses.stop,shaft.poses.open,'The shaft is stationary while the lid opens');
const movingDoorParts = model.parts.filter(p => p.group === 'lid and glazing' && JSON.stringify(p.poses.stop) !== JSON.stringify(p.poses.open));
assert.deepEqual(movingDoorParts.map(p => p.id).sort(), [...DOOR_PART_IDS].sort());
assert.equal(createDoorMotion(shaft),null);
const toleranceMm = .002;
assert.deepEqual(reference.doors.map(s => s.progress), Array.from({length: 191}, (_, i) => i / 190), 'the lid samples are incomplete');
let maximumAxisDriftMm = 0, maximumEndpointErrorMm = 0, maximumReferenceErrorMm = 0, oldMaximumAxisDriftMm = 0;

for (const part of movingDoorParts) {
  const motion = createDoorMotion(part);
  const stop = part.poses.stop, open = part.poses.open;
  const closedMatrixPoint = world => world.clone().sub(motion.closedPosition).applyQuaternion(motion.inverseClosedQuaternion);
  const axisLocal = closedMatrixPoint(motion.pivot);
  // Independent native evaluations provide the reference path.
  // Compare three off-axis landmarks against evaluated native matrices,
  // rather than testing the helper only against itself.
  const landmarks = [new Vector3(0,0,0),new Vector3(28.7,45.9,14.8),new Vector3(-23.45,-43.85,15.22)];
  for (let i=0;i<reference.doors.length;i++) {
    // Native Door is a control value, not the viewer's interpolation fraction.
    // Compare the same evaluated orientation so viewer timing remains independent of native travel.
    const progress=reference.doors[i].progress, referenceMatrix=new Matrix4().set(...reference.doors[i].matrices[part.id].flat());
    const q=new Quaternion(),referenceScale=new Vector3();referenceMatrix.decompose(new Vector3(),q,referenceScale);q.normalize();
    const position=applyHingePose(motion,q), axisWorld=axisLocal.clone().applyQuaternion(q).add(position);
    maximumAxisDriftMm=Math.max(maximumAxisDriftMm,axisWorld.distanceTo(motion.pivot));
    const linear=new Vector3().fromArray(stop[0]).lerp(new Vector3().fromArray(open[0]),progress);
    const oldDrift=axisLocal.clone().applyQuaternion(q).add(linear).distanceTo(motion.pivot);
    oldMaximumAxisDriftMm=Math.max(oldMaximumAxisDriftMm,oldDrift);
    for(const local of landmarks) {
      // Native matrices include the fixed unit scale; the hinge module returns world positions.
      const expected=local.clone().multiplyScalar(1/stop[2][0]).applyMatrix4(referenceMatrix);
      const actual=local.clone().applyQuaternion(q).add(position);
      maximumReferenceErrorMm=Math.max(maximumReferenceErrorMm,actual.distanceTo(expected));
    }
  }
  for(const pose of ['stop','play','ff','rew','open','eject','removed']) {
    const expected=new Vector3().fromArray(part.poses[pose][0]);
    const actual=applyHingePose(motion,new Quaternion().fromArray(part.poses[pose][1]));
    maximumEndpointErrorMm=Math.max(maximumEndpointErrorMm,actual.distanceTo(expected));
    assert.ok(actual.distanceTo(expected)<=toleranceMm,`${part.id}/${pose}: exported endpoint retained`);
  }
  // Reversal does not require a new pivot or a straight-line path between the
  // current translation and the new target. Include repeated partial reversals.
  let q=motion.closedQuaternion.clone();
  for(const [target,frames] of [[motion.openQuaternion,17],[motion.closedQuaternion,9],[motion.openQuaternion,31],[motion.closedQuaternion,200]]) {
    for(let i=0;i<frames;i++) {
      q.slerp(target,1-Math.exp(-.016*7));
      const world=axisLocal.clone().applyQuaternion(q).add(applyHingePose(motion,q));
      assert.ok(world.distanceTo(motion.pivot)<1e-9,'Reversing motion remains coaxial');
    }
  }
}
assert.ok(oldMaximumAxisDriftMm>5,'The regression exposes the former detached-hinge motion');   // 5.7 mm at the lid's 58.5°
assert.ok(maximumAxisDriftMm<1e-9);
assert.ok(maximumEndpointErrorMm<toleranceMm);
assert.ok(maximumReferenceErrorMm<toleranceMm);
// Reject a future export that really slides along its axis rather than silently
// forcing that geometry onto a hinge-only motion path.
const axial=structuredClone(movingDoorParts[0]);axial.poses.open[0][1]+=.1;
assert.throws(()=>createDoorMotion(axial),/axial motion/);
// The stop arm: at every sampled door angle the viewer puts it, and stretches its spring, where Blender does. Its head runs
// into the end of its box exactly when the door is fully open, and its slot never leaves the door's pin.
const {doorArm}=JSON.parse(await readFile('config/model.json')),data=model.parts.find(p=>p.id===doorArm.arm),lid=movingDoorParts[0],hinge=createDoorMotion(lid);
const pose=name=>({p:new Vector3().fromArray(data.poses[name][0]),q:new Quaternion().fromArray(data.poses[name][1])});
const armPart={data,poses:{stop:pose('stop')},baseP:new Vector3(),baseQ:new Quaternion()},doorPart={data:lid,hinge,baseQ:new Quaternion()},follow=createDoorArm([doorPart,armPart]);
let armError=0,springError=0,head=-Infinity;
for(const sample of reference.doors){
  const at=(id,q=new Quaternion(),s=new Vector3(),p=new Vector3())=>{new Matrix4().set(...sample.matrices[id].flat()).decompose(p,q,s);return {p,q:q.normalize()};};
  doorPart.baseQ.copy(at(lid.id).q);const stretch=follow(),native=at(doorArm.arm);
  for(const x of [0,-doorArm.length_mm]){const v=new Vector3(x,0,0),there=v.clone().applyQuaternion(native.q).add(native.p);armError=Math.max(armError,v.applyQuaternion(armPart.baseQ).add(armPart.baseP).distanceTo(there));}springError=Math.max(springError,Math.abs(stretch-sample.spring[0]));head=Math.max(head,doorArmPose(sample.progress*hinge.angle).head);
}
assert.ok(armError<toleranceMm,`the arm stands ${armError} mm from its place in Blender`);assert.ok(springError<.0005,`its spring is ${springError} off`);
assert.ok(Math.abs(hinge.angle*180/Math.PI-58.5)<.01,'the door stops where the arm stops it');assert.ok(doorArmPose(hinge.angle).head<head-5&&Math.abs(doorArmPose(hinge.angle).stretch-1)<1e-4,'the head is drawn to the end of its box');
console.log(`Door motion: ${movingDoorParts.length} parts on fixed axes; largest axis drift ${maximumAxisDriftMm} mm, endpoint error ${maximumEndpointErrorMm} mm, reference error ${maximumReferenceErrorMm} mm.`);
