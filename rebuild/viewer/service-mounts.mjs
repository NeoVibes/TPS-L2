import * as T from 'three';
import {screwSpecs} from './service-screws.mjs';

// The native ledger also has unbuilt fasteners. Only supply the ones
// that can be seated in a vacant modelled hole. Use a finished screw
// of the specified dimensions so its head, drive and helix stay intact.
// Each position below is the bearing face, in assembled STOP mm.
const mounts = [
  ['P-0565','jack','BAS-013','BAS-001','Control base through screw',[-37.6727,49.7836,9.315],[0,0,1]],
  ['P-0566','servo','BAY-040','SB-001','Servo board mounting screw',[-19.627,39.076,-9.265],[0,0,-1]],
  ['P-0569','main','JCK-14','MB-011','Main board eyelet screw',[-34.982,-22.783,-12.842],[0,0,-1]],
  ['P-0571','thrust','THR-011','THR-001','Bridge end screw',[27.4371,3.2506,-10.600],[0,0,-1]]
];

// Inferred support hardware for the bearing plate and bridge. The
// exposed axially drilled end stays on the chassis after its screw lifts.
function support(part, x, y, z, end, outer, inner, owner) {
  const profile=[[outer,end],[outer,z],[inner,z],[inner,end],[outer,end]];
  const geo=new T.LatheGeometry(profile.map(([a,b])=>new T.Vector2(a,b)),40)
    .rotateX(Math.PI/2).translate(x,y,0).applyMatrix4(part.stopMatrix.clone().invert());
  const m=new T.Mesh(geo,new T.MeshStandardMaterial({color:0x9ea3a8,roughness:.44,metalness:.68,side:T.DoubleSide}));
  m.userData.part=part;
  m.visible=false;
  m.castShadow=m.receiveShadow=true;
  part.group.children[0].add(m);
  owner.support=m;
}

export function serviceMounts(parts,stage,packages) {
  const byId=new Map(parts.map(p=>[p.data.id,p])), specs=screwSpecs(parts);
  const fitted=[];
  for(const [id,step,donor,owner,title,seat,vector] of mounts) {
    const source=byId.get(donor), original=specs.get(donor);
    if (!source?.loaded || !original || !byId.has(owner)) continue;
    const axis=new T.Vector3(...vector).normalize();
    const head=new T.Vector3(...seat).addScaledVector(axis,original.thickness);
    const center=head.clone().addScaledVector(axis,-original.thickness-original.length/2);
    const spec={...original,id,owner,axis,head,center};
    const orient=a=>new T.Quaternion().setFromUnitVectors(new T.Vector3(0,0,1),a);
    const transform=new T.Matrix4().makeRotationFromQuaternion(orient(axis).multiply(orient(original.axis).invert()));
    transform.setPosition(head.clone().sub(original.head.clone().applyMatrix4(transform))).multiply(source.stopMatrix);
    const group=new T.Group(),box=new T.Box3();
    const part={group,loaded:true,serviceSpec:spec,serviceStep:step,data:{id,name:title}};
    for(const m of source.group.children) {
      const g=m.geometry.clone().applyMatrix4(transform);
      g.computeBoundingBox();box.union(g.boundingBox);
      const finish=m.material.clone();
      finish.color.setHex(0xaab3bc);
      finish.roughness=.38;finish.metalness=.76;
      const mesh=new T.Mesh(g,finish);
      mesh.castShadow=mesh.receiveShadow=true;
      mesh.userData.part=part;
      group.add(mesh);
      packages.draws.push(mesh);
    }
    part.data.authoritativeBounds={min:box.min.toArray(),max:box.max.toArray()};
    if(id==='P-0571')support(byId.get('MEC-001'),seat[0],seat[1],-10.25,-2.45,.99,.70,part);
    if(id==='P-0569')support(byId.get('MEC-001'),seat[0],seat[1],-11.68,-1.05,1.36,.70,part);
    if(id==='P-0565')support(byId.get('BAS-001'),seat[0],seat[1],6.30,8.55,.798,.70,part);
    group.name=id;
    group.visible=false;
    stage.scene.add(group);
    fitted.push(part);
  }
  return fitted;
}
