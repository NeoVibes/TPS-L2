// Keep the PLAY return hook just clear of its seat as the arm swings.
// The existing keys span 1 mm. Ease their travel by at most 0.01 mm
// between the two measured poses, preserving both endpoints.
export const springTravel = (id, travel) => id === 'JNT-010'
  ? travel - 0.04 * travel * (1 - travel) : travel;

// Each cross section translates as a unit in the native stretch key.
// Rotate the entire wire about the fixed post before presentation offsets.
function prepareSpring(mesh, spring, lever) {
  const spec = mesh.geometry.userData.nativeArticulation;
  if (spec?.kind !== 'leverSpring' || !(spec.unit > 0) || mesh.morphTargetInfluences?.length !== 1)
    throw Error('Missing native lever spring or stretch key');
  const V = () => spring.baseP.clone();
  const post = V().fromArray(spec.post), hook = V().fromArray(spec.hook);
  const axis = hook.clone().sub(post), span = axis.length();
  axis.divideScalar(span);
  const toSpring = spring.stopMatrix.clone().invert();
  const seat = hook.clone().applyMatrix4(spring.stopMatrix).applyMatrix4(lever.stopMatrix.clone().invert());
  const current = lever.stopMatrix.clone(), direction = V();
  mesh.userData.post = spec.post;
  return () => {
    current.compose(lever.baseP, lever.baseQ, lever.group.scale);
    direction.copy(seat).applyMatrix4(current).applyMatrix4(toSpring).sub(post);
    const length = direction.length();
    if (length < 1e-6) return;
    mesh.userData.stretch = (length - span) / spec.unit;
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
