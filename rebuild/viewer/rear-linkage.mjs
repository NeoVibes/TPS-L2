import * as T from 'three';
import {outAngle, shoeRadius} from './shutoff.mjs';
import {createDetectorContact} from './detector-contact.mjs';

// Two independent motions share one post.
// The detector and its wing rock. The round face above them turns with
// the reel shaft. Fit these to the existing component owners in STOP mm.
function bind(owner, geometry, name, draws, source = owner.group.children[0]) {
  const mesh = new T.Mesh(geometry, source.material);
  mesh.name = name;
  mesh.userData = {...source.userData};
  mesh.castShadow = mesh.receiveShadow = true;
  owner.group.add(mesh);
  draws.push(mesh);
  return mesh;
}
function post(radius, z0, z1, x, y) {
  return new T.CylinderGeometry(radius,radius,z1-z0,48)
    .rotateX(Math.PI/2).translate(x,y,(z0+z1)/2);
}

// Leave the hub and contact pin in place, then curve the last 4 mm
// toward the guide nub. At full lift the end is still visible beside
// the large pulley, as in the recorded stroke.
function fitDetector(arm,draws) {
  const g = arm.group.children[0].geometry, p = g.attributes.position;
  const inverse = arm.stopMatrix.clone().invert();
  const {x,y} = arm.links[0].pivot, point = new T.Vector3();
  const a = -131.1*Math.PI/180, c = Math.cos(a), s = Math.sin(a);
  const start = 5.85, arc = 2, radius = arc/.715;
  function bend(t,w) {
    const b = a+Math.min(arc,t-start)/radius, tail = Math.max(0,t-start-arc);
    point.x = x+start*c+radius*(Math.sin(b)-s)+tail*Math.cos(b)-w*Math.sin(b);
    point.y = y+start*s-radius*(Math.cos(b)-c)+tail*Math.sin(b)+w*Math.cos(b);
  }
  for (let i=0;i<p.count;i++) {
    point.fromBufferAttribute(p,i).applyMatrix4(arm.stopMatrix);
    const dx=point.x-x, dy=point.y-y, t=dx*c+dy*s;
    if(t<=start) continue;
    bend(t,dy*c-dx*s);
    point.applyMatrix4(inverse);
    p.setXYZ(i,point.x,point.y,point.z);
  }
  p.needsUpdate = true;
  g.computeVertexNormals();
  g.computeBoundingSphere();
  bend(9.48,1.02);
  const guide = post(.59,-10.45,-9.03,point.x,point.y);
  bind(arm,guide.applyMatrix4(inverse),'Detector guide nub',draws);
}

// Retarget the spring's outward key to the longer stroke. Rotate and
// extend each displacement chord, leaving the anchor at the cam still.
export function fitReturnSpring(positions) {
  const source = -.04148366302251816;
  const k = Math.sin(outAngle/2)/Math.sin(source/2), a = (outAngle-source)/2;
  const x = k*Math.cos(a), y = k*Math.sin(a);
  const fitted = positions.slice();
  for (let i=0;i<positions.length;i+=3) {
    fitted[i] = x*positions[i]-y*positions[i+1];
    fitted[i+1] = y*positions[i]+x*positions[i+1];
  }
  return fitted;
}

function fitFollower(arm, draws) {
  const inverse = arm.stopMatrix.clone().invert();
  const point = new T.Vector3(), radial = new T.Vector3(.734,-.679,0).normalize();
  const g = arm.group.children[0].geometry, positions = g.attributes.position;
  const {x,y} = arm.links[0].pivot;
  // Narrow only the far shank. The larger stroke must clear
  // the pulley and rubber tyre. Preserve the eye, bearing and blade foot.
  for (let i=0; i<positions.count; i++) {
    point.fromBufferAttribute(positions,i).applyMatrix4(arm.stopMatrix);
    const t = (point.x-x)*radial.x+(point.y-y)*radial.y;
    if (t<=1.751) continue;
    const u = x+Math.min(6,t)*radial.x, v = y+Math.min(6,t)*radial.y;
    point.x = u+(point.x-u)*(.46/.70);
    point.y = v+(point.y-v)*(.46/.70);
    point.applyMatrix4(inverse);
    positions.setXYZ(i,point.x,point.y,point.z);
  }
  positions.needsUpdate = true;
  g.computeVertexNormals();
  g.computeBoundingSphere();
  // Enlarge the round contact at the end of the blade. The very same
  // radius is used by the cam contact solve in shutoff.mjs.
  const face = Math.atan2(.829,.559);
  const pad = post(shoeRadius,-5.84,-4.55,x-10.15+5.85*Math.cos(face),y+.05+5.85*Math.sin(face));
  bind(arm,pad.applyMatrix4(inverse),'Cam follower shoe',draws);

  // A tapered moulding continues from the spring eye over the blade.
  // It is part of the rigid follower, including during a trip or coast.
  const shape = new T.Shape();
  shape.moveTo(-27.56,17.18);
  shape.lineTo(-25.79,17.2);
  shape.quadraticCurveTo(-25.04,17.84,-25.08,18.78);
  shape.bezierCurveTo(-25.11,19.76,-26.14,20.37,-27.42,20.02);
  shape.lineTo(-34.62,19.55);
  shape.bezierCurveTo(-35.43,19.49,-35.46,18.32,-34.63,18.24);
  shape.lineTo(-28.52,17.96);
  shape.quadraticCurveTo(-27.85,17.94,-27.56,17.18);
  const tab = new T.ExtrudeGeometry(shape,{depth:.56,bevelEnabled:true,bevelThickness:.09,bevelSize:.08,bevelSegments:3});
  tab.translate(0,0,-7.36).applyMatrix4(inverse);
  bind(arm,tab,'Moulded shutoff finger',draws);
}

function fitCap(cap, draws) {
  const ink = cap.group.children.find(m => m.userData.materialIndex===68);
  const nylon = cap.group.children.find(m => m!==ink);
  if (!nylon || !ink) return;
  const axis = cap.links[0].pivot.clone().applyMatrix4(cap.stopMatrix.clone().invert());
  const face = new T.Shape();
  face.absarc(0,0,3.07,0,Math.PI*2,false);
  const hole = new T.Path();
  hole.absarc(0,0,.91,0,Math.PI*2,true);
  face.holes.push(hole);
  const disc = new T.ExtrudeGeometry(face,{depth:.084,curveSegments:36,bevelSegments:2,bevelThickness:.02,bevelSize:.026});
  const rotor = bind(cap,disc.translate(0,0,-10.764),'Reel shaft cap',draws,nylon);
  rotor.position.set(axis.x,axis.y,0);
  // The old lacquer was baked onto the wing. Reuse that mesh as the
  // darker round index on the moving disc, clear of the belt above it.
  ink.geometry.dispose();
  ink.geometry = post(.44,-10.804,-10.781,-1.88,-1.23);
  ink.position.copy(rotor.position);
  ink.userData.cueMaterials = [0x292622,0x80512d].map(color=>new T.MeshStandardMaterial({color,roughness:.68}));
  ink.material = ink.userData.cueMaterials[0];
  return angle => {
    cap.faceAngle = angle;
    rotor.rotation.z = ink.rotation.z = angle-cap.links[0].a;
  };
}

export function createRearLinkage(parts) {
  const byId = new Map(parts.map(p=>[p.data.id,p]));
  const arm = byId.get('STF-010'), cap = byId.get('CLT-041');
  const reel = byId.get('DRV-104'), clip = byId.get('DRV-250'), axle = byId.get('DRV-100');
  if (!arm?.links || !cap?.links || !reel) return;
  for (const id of ['CLT-040','CLT-041','CLT-042']) {
    const link = byId.get(id)?.links?.[0];
    if (link?.poses.shutoff_out) link.poses.shutoff_out.a = -link.poses.play.a;
  }
  for (const id of ['STF-010','STF-011','STF-012']) {
    const link = byId.get(id)?.links?.[0];
    if (link?.poses.shutoff_out) link.poses.shutoff_out.a = outAngle;
  }
  if (clip && axle?.reference) {
    const center = axle.reference.center.clone().applyMatrix4(axle.stopMatrix).applyMatrix4(clip.stopMatrix.clone().invert());
    clip.reference = {axis:axle.reference.axis.clone(), center};
  }
  const contact = createDetectorContact(T,parts);
  let fitted = false, spin;
  return draws => {
    if (clip?.reference) clip.phase = axle.phase;
    if (!arm.loaded || !cap.loaded) return;
    if (!fitted) {
      fitFollower(arm,draws);
      const detector = byId.get('CLT-040');
      if (detector?.loaded) fitDetector(detector,draws);
      spin = fitCap(cap,draws);
      fitted = true;
    }
    contact?.(draws);
    spin?.(reel.phase);
  };
}
