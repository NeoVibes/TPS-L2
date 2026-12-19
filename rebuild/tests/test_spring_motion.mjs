// Evaluate the same packed points, shape keys and transforms as the renderer.
import './test_setup.mjs';
import assert from 'node:assert/strict';
import * as T from 'three';
import {geometryBuffer, modelFile} from './kit_files.mjs';
import {tri, tree, pair} from './wiring_geometry.mjs';
import {createLeverSpring, springTravel} from '../viewer/spring-motion.mjs';
import {deformationWeights} from '../viewer/native-deformation.mjs';

const {meta, measured} = modelFile(), raw = geometryBuffer('mechanism');
const V = a => new T.Vector3(...a), Q = a => new T.Quaternion(...a);
const array = (type, [off, n]) => new type(raw.buffer, raw.byteOffset + off, n);
function load(id) {
  const data = meta.parts.find(p => p.id === id);
  const [x,r,s] = data.poses.stop, group = new T.Group();
  group.scale.copy(V(s));
  const stopMatrix = new T.Matrix4().compose(V(x),Q(r),V(s));
  const chunk = data.meshes[0], geometry = new T.BufferGeometry();
  const positions = Float32Array.from(array(Uint16Array, chunk.p), (v,i) => v*chunk.pscale[i%3]+chunk.pmin[i%3]);
  geometry.setAttribute('position', new T.BufferAttribute(positions, 3));
  geometry.setIndex(new T.BufferAttribute(array(chunk.indexType === 'u16' ? Uint16Array : Uint32Array, chunk.i), 1));
  if (chunk.deformation) {
    geometry.morphTargetsRelative = true;
    geometry.morphAttributes.position = chunk.deformation.targets.map(t => new T.BufferAttribute(array(Float32Array,t.positions),3));
  }
  geometry.userData.nativeArticulation = chunk.articulation;
  const mesh = new T.Mesh(geometry);
  group.add(mesh);
  return {data, group, stopMatrix, baseP: V(x), baseQ: Q(r), loaded:false, mesh, chunk};
}
const arm = load('FRL-001'), spring = load('FRL-021');
const move = createLeverSpring([arm, spring]);
move();  // Geometry arrives after startup.
spring.loaded = true;
const link = arm.data.links[0], pivot = V(link.pivot);
const {hook,post} = measured.targets.lever_b_spring;
const origin = V([...hook,-3.2]), fixed = V([...post,-3.2]);
const cap = base => {
  const sum = new T.Vector3();
  for (let i=0; i<8; ++i) sum.add(spring.mesh.getVertexPosition(base+i, new T.Vector3()));
  return sum.divideScalar(8).applyMatrix4(spring.mesh.matrix).applyMatrix4(spring.stopMatrix);
};
const n = spring.mesh.geometry.attributes.position.count;
for (const mode of ['ff','rew']) for (let tick=0; tick<=64; ++tick) {
  const i = 32-Math.abs(tick-32);
  const rotation = new T.Quaternion().setFromAxisAngle(V(link.axis).normalize(),link.poses[mode][0]*i/32);
  const turn = v => v.clone().sub(pivot).applyQuaternion(rotation).add(pivot);
  arm.baseP.copy(turn(V(arm.data.poses.stop[0])));
  arm.baseQ.copy(rotation).multiply(Q(arm.data.poses.stop[1]));
  move();
  const mesh = spring.mesh, native = spring.chunk.deformation;
  assert.equal(native.targets[0].name, 'Stretch');
  mesh.morphTargetInfluences = deformationWeights(native,{stretch:mesh.userData.stretch});
  mesh.updateMatrix();
  // Translating a ring may change pitch but must preserve its diameter.
  for (const k of [n-16,n-8]) {
    const start = j=>new T.Vector3().fromBufferAttribute(mesh.geometry.attributes.position,j);
    const live = j=>mesh.getVertexPosition(j,new T.Vector3());
    assert(Math.abs(start(k).distanceTo(start(k+4))-live(k).distanceTo(live(k+4)))<.000002);
  }
  assert(cap(n-16).distanceTo(turn(origin)) < .002, 'Hook follows the support lever');
  assert(cap(n-8).distanceTo(fixed) < .002, 'Post stays fixed');
  if (i===32) assert(Math.abs(cap(n-16).distanceTo(cap(n-8))-6) < .002);
}

const seat = load('JNT-001'), hookSpring = load('JNT-010');
const pose = (data,t) => {
  const [x,q,s] = data.poses.stop, [y,r] = data.poses.play;
  return new T.Matrix4().compose(V(x).lerp(V(y),t),Q(q).slerp(Q(r),t),V(s));
};
function surface({mesh,data},t) {
  const m = pose(data,t), ids = mesh.geometry.index.array;
  const vertices = Array.from({length:mesh.geometry.attributes.position.count}, (_,i) =>
    mesh.getVertexPosition(i,new T.Vector3()).applyMatrix4(m));
  return {vertices, ids, box:new T.Box3().setFromPoints(vertices).expandByScalar(.003)};
}
function clipped({vertices,ids}, box) {
  const triangles = [], bounds = new T.Box3();
  for (let i=0; i<ids.length; i+=3) {
    const a = vertices[ids[i]], b = vertices[ids[i+1]], c = vertices[ids[i+2]];
    if (bounds.makeEmpty().expandByPoint(a).expandByPoint(b).expandByPoint(c).intersectsBox(box)) triangles.push(tri([a,b,c]));
  }
  assert(triangles.length);
  return tree(triangles);
}
const d = hookSpring.chunk.deformation;
for (let i=0; i<=32; ++i) {
  const t = i/32, playTravel = springTravel(d.owner,t);
  if (i===0 || i===32) assert.equal(playTravel,t);
  hookSpring.mesh.morphTargetInfluences = deformationWeights(d,{pose:'play',playTravel});
  const a = surface(hookSpring,t), b = surface(seat,t);
  assert(!pair(clipped(a,b.box),clipped(b,a.box)), 'Spring crosses its seat at PLAY travel '+t);
}
console.log('Spring motion verified across PLAY, FF and REW.');
