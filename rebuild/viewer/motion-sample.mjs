// Viewer axes, millimetres and radians. Owner transforms are relative to
// the assembly. Child transforms are always relative to the owner.
// Keep the unwrapped angles: a motor turns more than half a turn per tick.
export function movingChild(mesh) {
  const {childKey, post, deformationWeights} = mesh.userData;
  const spec = mesh.geometry?.userData.nativeArticulation;
  const key = childKey ?? spec?.childKey ?? (spec?.kind === 'ejectRocker' ? 'tongue' : null);
  if (!key) return null;
  if (mesh.matrixAutoUpdate) mesh.updateMatrix();
  const angle = mesh.userData.angle ?? (key === 'wire' ? 2*Math.atan2(
    Math.hypot(mesh.quaternion.x,mesh.quaternion.y,mesh.quaternion.z), mesh.quaternion.w) :
    spec?.kind === 'ejectRocker' ? 2*Math.atan2(mesh.quaternion.y,mesh.quaternion.w) : mesh.rotation.z);
  const {x,y,z} = mesh.quaternion, n = Math.hypot(x,y,z);
  const axis = key === 'wire' ? (n ? [x/n,y/n,z/n] : [0,0,0]) : spec?.axis ?? [0,0,1];
  return {key, axis, local:mesh.matrix.toArray(), angle, pivot:post ?? spec?.pivot ?? mesh.matrix.elements.slice(12,15),
    weights:deformationWeights ? [...deformationWeights] : []};
}

export function samplePart(p) {
  const children = [], shapes = [];
  for (const m of p.group.children) {
    const child = movingChild(m);
    if (child) children.push(child);
    else if (m.userData.deformationWeights) shapes.push([...m.userData.deformationWeights]);
  }
  return {position:p.group.position.toArray(), quaternion:p.group.quaternion.toArray(), scale:p.group.scale.toArray(),
    drive:p.phase, angle:p.displayAngle ?? p.phase,
    ...(p.links ? {links:p.links.map(link=>[link.a,...link.t.toArray()])} : {}),
    ...(shapes.length ? {shapes} : {}), ...(children.length ? {children} : {})};
}
