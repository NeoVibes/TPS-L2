import * as T from 'three';
import {createDetectorContact} from './detector-contact.mjs';

// The rocker carries the wing. Both face meshes turn with the reel shaft,
// cancelling the rock about their common axis.
export function createRearLinkage(parts) {
  const byId = new Map(parts.map(p=>[p.data.id,p]));
  const cap = byId.get('CLT-041'), reel = byId.get('DRV-104');
  const clip = byId.get('DRV-250'), axle = byId.get('DRV-100');
  if (clip && axle?.reference) {
    const center = axle.reference.center.clone().applyMatrix4(axle.stopMatrix).applyMatrix4(clip.stopMatrix.clone().invert());
    clip.reference = {axis:axle.reference.axis.clone(), center};
  }
  const contact = createDetectorContact(T,parts);
  let face;
  return () => {
    if (clip?.reference) clip.phase = axle.phase;
    contact?.();
    if (!cap?.loaded || !reel) return;
    if (!face) {
      face = cap.group.children.filter(m => m.geometry.userData.nativeArticulation?.kind === 'reelFace');
      if (face.length !== 2) throw Error('Missing native reel face or index');
      for (const mesh of face) mesh.position.fromArray(mesh.geometry.userData.nativeArticulation.rest,12);
    }
    cap.faceAngle = reel.phase;
    for (const mesh of face) mesh.rotation.z = reel.phase - cap.links[0].a;
  };
}
