// Fitted contact between the shutoff finger and the underside of the
// detector. Dimensions are inferred in assembled STOP coordinates (mm).
// A thin spring bears against the moulded pin. Its unloaded angle leaves
// the pin free when the rack drops into mesh.
const pin = [-15.60, 8.30], heel = [-22.77, 13.14];
const pinRadius = .24, halfWidth = .12, clearance = .005;
const freeAngle = -.565, bladeLength = 9.84;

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
  function bind(owner, geometry, name, draws) {
    const original = owner.group.children.find(m => m.isMesh);
    const mesh = new T.Mesh(geometry, original.material);
    mesh.name = name;
    mesh.userData = {...original.userData};
    mesh.castShadow = mesh.receiveShadow = true;
    owner.group.add(mesh);
    draws?.push(mesh);
    return mesh;
  }
  return draws => {
    if (!arm.loaded || !detector.loaded) return;
    if (!blade) {
      const boss = new T.CylinderGeometry(pinRadius, pinRadius, .69, 32);
      boss.rotateX(Math.PI / 2).translate(...pin, -8.595);
      boss.applyMatrix4(detector.stopMatrix.clone().invert());
      bind(detector, boss, 'Detector contact pin', draws);
      const bentEnd = new T.Shape([
        [-22.95, 13.09], [-22.64, 12.98], [-22.16, 13.78], [-22.46, 13.94]
      ].map(([x,y]) => new T.Vector2(x,y)));
      const mount = new T.ExtrudeGeometry(bentEnd, {depth:.97, bevelEnabled:false});
      mount.translate(0, 0, -8.64).applyMatrix4(toArm);
      bind(arm, mount, 'Shutoff spring anchor', draws);
      const strip = new T.BoxGeometry(bladeLength, 2 * halfWidth, .30);
      strip.translate(bladeLength / 2, 0, 0);
      blade = bind(arm, strip, 'Shutoff contact spring', draws);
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
    rotation.setFromAxisAngle(z, Math.max(freeAngle, angle));
    blade.matrix.makeRotationFromQuaternion(rotation).setPosition(root).premultiply(toArm);
    blade.matrixWorldNeedsUpdate = true;
  };
}
