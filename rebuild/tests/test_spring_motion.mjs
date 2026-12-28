// Evaluate the same packed points, shape keys and transforms as the renderer.
import './test_setup.mjs';
import assert from 'node:assert/strict';
import * as T from 'three';
import {geometryBuffer, modelFile} from './kit_files.mjs';
import {tri, tree, pair} from './wiring_geometry.mjs';
import {createLeverSpring} from '../viewer/spring-motion.mjs';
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
const {hook,post,depth} = measured.targets.lever_b_spring;
const origin = V([...hook,-depth]), fixed = V([...post,-depth]), length = origin.distanceTo(fixed);
// The wire past each hook moves as one piece. Its points tell where the hook is.
const native = spring.chunk.deformation, rest = spring.mesh.geometry.attributes.position, push = spring.mesh.geometry.morphAttributes.position[0];
const at = (a,j) => new T.Vector3().fromBufferAttribute(a,j), n = rest.count, inSpring = v => v.clone().applyMatrix4(spring.stopMatrix.clone().invert());
const unit = Math.max(...Array.from({length:n},(_,j) => at(push,j).length()));
const ends = {hook:[], post:[]};
for (let j=0; j<n; ++j) { const w = at(push,j).length()/unit; if (w > .9999) ends.hook.push(j); else if (w < .0001) ends.post.push(j); }
assert(ends.hook.length > 8 && ends.post.length > 8, 'The wire has an end past each hook');
const place = (list,held) => {
  const start = new T.Vector3(), live = new T.Vector3();
  for (const j of list) { start.add(at(rest,j)); live.add(spring.mesh.getVertexPosition(j,new T.Vector3())); }
  const offset = inSpring(held).sub(start.divideScalar(list.length));
  return live.divideScalar(list.length).add(offset).applyMatrix4(spring.mesh.matrix).applyMatrix4(spring.stopMatrix);
};
const lengths = {};
for (const mode of ['play','ff','rew']) for (let tick=0; tick<=64; ++tick) {
  const i = 32-Math.abs(tick-32);
  const rotation = new T.Quaternion().setFromAxisAngle(V(link.axis).normalize(),link.poses[mode][0]*i/32);
  const turn = v => v.clone().sub(pivot).applyQuaternion(rotation).add(pivot);
  arm.baseP.copy(turn(V(arm.data.poses.stop[0])));
  arm.baseQ.copy(rotation).multiply(Q(arm.data.poses.stop[1]));
  move();
  const mesh = spring.mesh;
  assert.equal(native.targets[0].name, 'Stretch');
  mesh.morphTargetInfluences = deformationWeights(native,{stretch:mesh.userData.stretch});
  mesh.updateMatrix();
  // Each end moves without changing its own shape.
  for (const list of Object.values(ends)) for (const j of list)
    assert(Math.abs(at(rest,j).distanceTo(at(rest,list[0]))-mesh.getVertexPosition(j,new T.Vector3()).distanceTo(mesh.getVertexPosition(list[0],new T.Vector3())))<.0003);
  const held = place(ends.hook,origin), still = place(ends.post,fixed);
  assert(held.distanceTo(turn(origin)) < .003, 'Hook follows the support lever');
  assert(still.distanceTo(fixed) < .003, 'Post stays fixed');
  if (i===32) lengths[mode] = held.distanceTo(still);
}
// The tyre rests on the flywheel in STOP, FF and REW. Only PLAY pushes the lever and lengthens the spring.
assert(Math.abs(lengths.ff-length) < .003 && Math.abs(lengths.rew-length) < .003 && lengths.play > length+.3);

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
  const t = i/32;
  hookSpring.mesh.morphTargetInfluences = deformationWeights(d,{pose:'play',playTravel:t});
  const a = surface(hookSpring,t), b = surface(seat,t);
  assert(!pair(clipped(a,b.box),clipped(b,a.box)), 'Spring crosses its seat at PLAY travel '+t);
}
// The spring between the joint arm and the spring lever keeps each hook on its own part all the way into PLAY.
const jointSpring = load('JNT-020'), springLever = load('SPL-001'), all = ({mesh},m) => surface({mesh,data:still(m)},0).vertices;
const still = m => { const p=new T.Vector3(),q=new T.Quaternion(),s=new T.Vector3(); m.decompose(p,q,s); return {poses:{stop:[p.toArray(),q.toArray(),s.toArray()],play:[p.toArray(),q.toArray(),s.toArray()]}}; };
const turned = t => { const [l] = springLever.data.links, c = V(l.pivot), [a,...shift] = l.poses.play; assert.equal(springLever.data.links.length,1);
  return new T.Matrix4().makeTranslation(...V(shift).multiplyScalar(t).add(c)).multiply(new T.Matrix4().makeRotationAxis(V(l.axis).normalize(),a*t)).multiply(new T.Matrix4().makeTranslation(...c.negate())).multiply(pose(springLever.data,0)); };
const nearest = (points,others) => Math.min(...points.map(p => others.reduce((d,o) => Math.min(d,p.distanceToSquared(o)),Infinity)))**.5;
let hooks, gaps;
for (let i=0; i<=8; ++i) {
  const t = i/8;
  jointSpring.mesh.morphTargetInfluences = deformationWeights(jointSpring.chunk.deformation,{pose:'play',playTravel:t});
  const points = all(jointSpring,pose(jointSpring.data,t));
  if (!i) { const xs = points.map(p=>p.x), lo = Math.min(...xs), hi = Math.max(...xs);
    hooks = [points.flatMap((p,j)=>p.x<lo+.5?[j]:[]), points.flatMap((p,j)=>p.x>hi-.5?[j]:[])]; }
  const now = [nearest(hooks[0].map(j=>points[j]),all(seat,pose(seat.data,t))), nearest(hooks[1].map(j=>points[j]),all(springLever,turned(t)))];
  gaps ??= now;
  now.forEach((d,j) => assert(Math.abs(d-gaps[j])<.02, 'Hook '+j+' leaves its part at PLAY travel '+t+' by '+(d-gaps[j]).toFixed(3)));
}
console.log('Spring motion verified across PLAY, FF and REW.');
