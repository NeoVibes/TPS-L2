import * as T from 'three';

// Part IDs and retained components follow edit/parts-ledger.csv. The
// signed axis points out of the head in assembled STOP coordinates.
// Dimensions after it are the thickness, socket depth, tip width and
// tip span measured on the packed head, followed by the shank diameter.
// The two board screws, volume fixing and both DC foot screws have native threads.
const rows = new Map();
function group(ids, owner, axis, thickness, depth, width, span, diameter=1.4, pitch=.3) {
  for (const id of ids.split(' ')) rows.set(id, {id,owner,axis,thickness,depth,width,span,diameter,pitch});
}
group('BAS-013','BAS-001', 2,.55,.25,.30,1.30);
group('BAT-050 BAT-051','BAT-001', 3,.55,.28,.28,1.45);
group('BAY-040 BAY-041 BAY-042 BAY-043','BAY-010', 3,.55,.21,.38,1.70);
group('DRV-310 DRV-311 DRV-312','DRV-001',-3,.70,.27,.29,1.40);
group('DSA-040','DSA-030',-3,1.10,.60,.40,1.90,2,.65);
group('FCL-010','FCL-011',-3,.53,.253,.34,1.64);
group('FCR-011 FCR-012','FCR-010',-3,.70,.38,.34,1.50);
group('HDC-010','HDC-002', 3,.75,.25,.44,2,2,.4);
group('HDC-011','BAY-060', 3,.75,.25,.44,2,2,.4);
group('HDC-041','HDC-040', 3,.50,.21,.32,2.20);
group('JCK-14','BAS-001', 3,.55,.28,.216,1.30);
group('JCK-15','JB-001', 3,.75,.28,.27,2.21,2,.65);
group('JCK-31 JCK-32','JCK-03', 1,.63,.35,.44,2.06,2,.4);
group('JCK-34 JCK-41','JCK-33',-3,.67,.29,.36,1.52);
group('LCK-011','LCK-010',-3,.60,.37,.34,1.50);
group('MB-012 MB-013','MB-001',-3,.55,.28,.28,1.45);
group('MEC-014 MEC-015 MEC-016','MEC-010',-3,.65,.30,.32,1.70);
group('MTR-050','MTR-006',-2,.55,.26,.28,1.45);
group('SCR-F01 SCR-F02','GRL-001', 3,.39,.236,.23,1.30);
group('SCR-R01 SCR-R02','EXT-010',-3,.39,.236,.23,1.30);
group('SCR-T01 SCR-T02 SCR-T03','EXT-050',-1,.39,.246,.27,1.45);
group('STP-015','STP-030', 3,.30,.11,.30,1.70);
group('STP-016 STP-017','STP-001', 3,.60,.22,.30,1.70);
group('STP-032','STP-030', 3,.30,.144,.30,1.35);
group('SWT-006','SWT-001', 3,.60,.22,.30,1.70);
group('THR-003','THR-001',-3,.80,.30,.42,2.44,2.1,.4);
group('THR-010 THR-011','THR-001',-3,.65,.25,.32,1.60);
// The tapered recess on the long screw narrows toward the floor.
group('VOL-060','VOL-030', 3,1.30,.83,.36,1.10,2,.4);
group('VOL-061','VOL-060',-3,0,0,4,4,2,.4);

function describe(data) {
  const row = rows.get(data.id), b = data.authoritativeBounds;
  if (!row || !b) return;
  const {id,owner,thickness,pitch,diameter,depth,width,span} = row;
  const dim = Math.abs(row.axis)-1, axis = new T.Vector3().setComponent(dim,Math.sign(row.axis));
  const box = new T.Box3(new T.Vector3(...b.min),new T.Vector3(...b.max));
  const size = box.getSize(new T.Vector3()), total = size.getComponent(dim);
  const head = box.getCenter(new T.Vector3()).addScaledVector(axis,total/2);
  const length = Math.round((total-thickness)*1000)/1000;
  const center = head.clone().addScaledVector(axis,-thickness-length/2);
  const headDiameter = Math.max(size.getComponent((dim+1)%3),size.getComponent((dim+2)%3));
  const drive = id==='VOL-061' ? 'hex' : id==='THR-003' ? 'slot' : 'cross';
  return {id,owner,axis,center,head,diameter,pitch,length,turns:length/pitch,headDiameter,thickness,
    drive,driveAngle:drive==='hex' ? Math.PI/6 : id==='VOL-060' ? -94.5*Math.PI/180 : 0,recessDepth:depth,driveWidth:width,driveSpan:span,
    adjustment:id==='HDC-010'||id==='THR-003'};
}

export function screwSpecs(parts) {
  const specs = new Map();
  for (const part of parts) {
    const spec = describe(part.data ?? part);
    if (spec) specs.set(spec.id,spec);
  }
  return specs;
}

const clamp = t=>Math.min(1,Math.max(0,t));
const tau = 2*Math.PI;

// Replace just the smooth tube below the bearing surface. A right-hand
// helix has constant z/pitch - theta/(2*pi) along a crest. Advancing the
// screw one turn and one pitch therefore leaves its engaged teeth in place.
// Keep the original head and all recess faces, including the flat adjuster.
function thread(g, spec, frame, colors, depths) {
  const {pitch,diameter,length,thickness,id} = spec, radius = diameter/2;
  const p = g.attributes.position, n = g.attributes.normal;
  const {head,u,v,axis} = frame;
  const xyz = Array.from(p.array), indices = [], point = new T.Vector3();
  const ring = new Map();
  for (let i=0;i<p.count;i++) {
    if (Math.abs(depths[i]-thickness)>.001) continue;
    point.fromBufferAttribute(p,i).sub(head);
    const x=point.dot(u), y=point.dot(v);
    if (Math.abs(Math.hypot(x,y)-radius)>.001) continue;
    const a=(Math.atan2(y,x)+tau+.0001)%tau-.0001;
    ring.set(Math.round(a*10000),{a,i});
  }
  const edge = [...ring.values()].sort((a,b)=>a.a-b.a);
  // A different authoring mesh may already carry a thread.
  if (![48,64,96].includes(edge.length)) return;
  for (let i=0;i<g.index.count;i+=3) {
    const [a,b,c] = g.index.array.subarray(i,i+3);
    if (Math.max(depths[a],depths[b],depths[c])<=thickness+.001) indices.push(a,b,c);
  }
  function add(pos,shade) {
    colors.push(shade,shade,shade);
    return xyz.push(pos.x,pos.y,pos.z)/3-1;
  }
  const divisions = edge.length===48 ? 24 : 32, stride = edge.length/divisions;
  const samples = Math.max(16,Math.ceil(12*length/pitch));
  const base = xyz.length/3, cap = [];
  const directions = edge.filter((_,i)=>i%stride===0).map(({a})=>
    ({a,ray:u.clone().multiplyScalar(Math.cos(a)).addScaledVector(v,Math.sin(a))}));
  const tip = head.clone().addScaledVector(axis,-length-thickness);
  const pole = add(tip,.72);
  let last;
  for (let j=0;j<=samples;j++) {
    // Leave room for the short collar which joins the fine bearing ring.
    const z=(length-.038)*j/samples, back=length-z, next=[];
    for (const {a,ray} of directions) {
      const angle = z/pitch-a/tau;
      const flank = clamp((Math.abs(angle-Math.round(angle))-.06)*2.85);
      // The eject shoulder carries a smooth section under the head.
      const groove = flank*clamp((back-(id==='STP-015' ? .46 : .05))/pitch*1.5);
      const depth = Math.max(groove,clamp(1-z/(.65*pitch)));
      const r = radius-Math.min(.61*pitch,.32*radius)*depth;
      point.copy(tip).addScaledVector(axis,z).addScaledVector(ray,r);
      next.push(add(point,1-.44*depth));
      if (!j) cap.push(add(point,.72));
    }
    for (let k=0;k<divisions;k++) {
      const l=(k+1)%divisions;
      if (!j) indices.push(pole,cap[l],cap[k]);
      else indices.push(last[k],last[l],next[l],last[k],next[l],next[k]);
    }
    last=next;
  }
  // Join the native, finer bearing ring without changing the head. Use
  // a separate set of normals for the hard edge at the shoulder.
  const neck=edge.map(({i})=>add(point.fromBufferAttribute(p,i),1));
  for (let k=0;k<divisions;k++) {
    const l=(k+1)%divisions;
    indices.push(last[k],last[l],neck[l*stride]);
    for (let j=stride;j>0;j--)
      indices.push(last[k],neck[(k*stride+j)%neck.length],neck[k*stride+j-1]);
  }
  g.setIndex(indices);
  g.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
  g.deleteAttribute('normal');
  g.computeVertexNormals();
  const normals = g.attributes.normal;
  for (let i=0;i<base;i++) normals.setXYZ(i,n.getX(i),n.getY(i),n.getZ(i));
}

export function fitScrew(part,g) {
  const s=describe(part.data);
  if (!s || !g.index || g.attributes.color) return;
  const spin=new T.Quaternion().setFromUnitVectors(new T.Vector3(0,0,1),s.axis);
  const inv=part.stopMatrix.clone().invert(), head=s.head.clone().applyMatrix4(inv);
  const axis=s.axis.clone().transformDirection(inv);
  const u=new T.Vector3(1,0,0).applyQuaternion(spin).transformDirection(inv);
  if (s.drive==='cross') u.applyAxisAngle(axis,s.driveAngle);
  const v=new T.Vector3().crossVectors(axis,u);
  const p=g.attributes.position, depths=[], colors=[], point=new T.Vector3();
  for (let i=0;i<p.count;i++) {
    point.fromBufferAttribute(p,i).sub(head);
    const x=Math.abs(point.dot(u)), y=Math.abs(point.dot(v)), d=-point.dot(axis);
    depths.push(d);
    const arm=s.drive==='slot' ? y : Math.min(x,y);
    const socket=s.drive!=='hex' && arm<=s.driveWidth/2+.002 && Math.max(x,y)<=s.driveSpan/2+.012;
    const shade=socket && d<s.thickness-.01 ? 1-.975*clamp(d/s.recessDepth) : 1;
    colors.push(shade,shade,shade);
  }
  if (!['VOL-060','VOL-061','MB-012','MB-013','JCK-34','JCK-41'].includes(s.id)) thread(g,s,{head,axis,u,v},colors,depths);
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
}

// Each screw keeps its alloy or dark oxide. Local vertex colour adds
// occlusion inside the actual cut drive and in the thread roots.
export function applyScrewFinish(part,mesh) {
  if (!rows.has(part.data.id) || !mesh.geometry.attributes.color) return;
  const finish = mesh.material.clone();
  finish.vertexColors = true;
  finish.roughness = Math.max(.30,finish.roughness);
  if (finish.color.r<.05) finish.color.multiplyScalar(1.65);
  const selected=finish.clone();
  selected.emissive.setRGB(.045,.03,.006);
  mesh.userData.cueMaterials=[finish,selected];
  mesh.material=finish;
}
