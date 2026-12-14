// Keep the PLAY return hook just clear of its seat as the arm swings.
// The existing keys span 1 mm. Ease their travel by at most 0.01 mm
// between the two measured poses, preserving both endpoints.
export const springTravel = (id, travel) => id === 'JNT-010'
  ? travel - 0.04 * travel * (1 - travel) : travel;

// The lever B spring was exported in its STOP shape. The torque model
// uses one fixed post and one hook carried by lever B. Move each wire
// cross section together to change the pitch without thinning the wire.
function prepareSpring(mesh, spring, lever) {
  const g = mesh.geometry, points = g.attributes.position, index = g.index?.array;
  if (!index || !points || g.userData.nativeDeformation || g.morphAttributes.position) return;
  // Eight quads between each pair of octagonal rings, two end caps.
  // If an edit replaces this topology, leave the replacement alone.
  const sides = 8, stride = sides * 6, spans = (index.length - 2 * (sides - 2) * 3) / stride;
  if (!Number.isInteger(spans) || spans < 2) return;
  const V = () => spring.baseP.clone().set(0, 0, 0);
  const rings = [], key = i => [points.getX(i), points.getY(i), points.getZ(i)].join(',');
  const section = new Map();
  for (let j = 0; j <= spans; ++j) {
    const centre = V();
    for (let k = 0; k < sides; ++k) {
      const i = index[Math.min(j, spans - 1) * stride + 6 * k + (j === spans ? 5 : 0)];
      if (section.has(key(i))) return;
      section.set(key(i), j);
      centre.add(V().fromBufferAttribute(points, i));
    }
    rings.push(centre.divideScalar(sides));
  }
  const hook = rings[0], post = rings.at(-1), axis = hook.clone().sub(post), span = axis.length();
  if (span < 1e-6) return;
  axis.divideScalar(span);
  const fraction = rings.map(c => c.clone().sub(post).dot(axis) / span);
  const shift = points.clone();
  for (let i = 0; i < points.count; ++i) {
    const j = section.get(key(i));
    if (j === undefined) return;
    const w = fraction[j];
    shift.setXYZ(i, axis.x * w, axis.y * w, axis.z * w);
  }
  const toSpring = spring.stopMatrix.clone().invert();
  const seat = hook.clone().applyMatrix4(spring.stopMatrix).applyMatrix4(lever.stopMatrix.clone().invert());
  const current = lever.stopMatrix.clone(), direction = V();
  g.morphTargetsRelative = true;
  g.morphAttributes.position = [shift];
  mesh.updateMorphTargets();
  mesh.frustumCulled = false;
  return () => {
    current.compose(lever.baseP, lever.baseQ, lever.group.scale);
    direction.copy(seat).applyMatrix4(current).applyMatrix4(toSpring).sub(post);
    const length = direction.length();
    if (length < 1e-6) return;
    mesh.morphTargetInfluences[0] = length - span;
    mesh.userData.deformationWeights = mesh.morphTargetInfluences;
    mesh.quaternion.setFromUnitVectors(axis, direction.divideScalar(length));
    mesh.position.copy(post).applyQuaternion(mesh.quaternion).negate().add(post);
  };
}

// Bind lazily because geometry packages can arrive after the first frame.
export function createLeverSpring(parts) {
  const spring = parts.find(p => p.data.id === 'FRL-021');
  const lever = parts.find(p => p.data.id === 'FRL-001');
  if (!lever || !spring) return;
  let bound, update;
  return () => {
    if (!bound && spring.loaded) {
      bound = true;
      if (spring.group.children.length === 1) update = prepareSpring(spring.group.children[0], spring, lever);
    }
    update?.();
  };
}
