// Fitted contact between the shutoff finger and the underside of the
// detector. Dimensions are inferred in assembled STOP coordinates (mm).
// A thin spring bears against the moulded pin. Its unloaded angle leaves
// the pin free when the rack drops into mesh.
const pin = [-15.60, 8.30], heel = [-22.77, 13.14];
const pinRadius = .24, halfWidth = .12, clearance = .005;
const freeAngle = -.565;

export function createDetectorContact(T, parts) {
  const arm = parts.find(p => p.data.id === 'STF-011');
  const detector = parts.find(p => p.data.id === 'CLT-040');
  if (!arm || !detector) return;
  let blade;
  const root = new T.Vector3(...heel, -8.50);
  const peg = new T.Vector3(...pin, -8.595).applyMatrix4(detector.stopMatrix.clone().invert());
  const toArm = arm.stopMatrix.clone().invert();
  const current = new T.Matrix4(), local = new T.Vector3();
  const z = new T.Vector3(0, 0, 1), rotation = new T.Quaternion();
  return () => {
    if (!arm.loaded || !detector.loaded) return;
    if (!blade) {
      blade = arm.group.children.find(m=>m.geometry.userData.nativeArticulation?.kind === 'contactStrip');
      if (!blade) throw Error('Missing native shut-off strip');
      blade.matrixAutoUpdate = false;
    }
    // Work in the moving arm frame before service/exploded offsets. The
    // strip is tangent to the actual pin, with compliance at its folded heel.
    current.compose(detector.baseP, detector.baseQ, detector.group.scale);
    local.copy(peg).applyMatrix4(current);
    current.compose(arm.baseP, arm.baseQ, arm.group.scale).invert();
    local.applyMatrix4(current).applyMatrix4(arm.stopMatrix).sub(root);
    const distance = Math.hypot(local.x, local.y);
    const angle = Math.atan2(local.y, local.x) +
      Math.asin(Math.min(1, (pinRadius + halfWidth + clearance) / distance));
    blade.userData.childKey = 'strip';
    blade.userData.angle = Math.max(freeAngle, angle);
    rotation.setFromAxisAngle(z, blade.userData.angle);
    blade.matrix.makeRotationFromQuaternion(rotation).setPosition(root).premultiply(toArm);
    blade.matrixWorldNeedsUpdate = true;
  };
}
