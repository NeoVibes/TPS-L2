import * as T from 'three';
import {screwSpecs} from './service-screws.mjs';

// The native ledger also has unbuilt fasteners. Only supply the ones
// that can be seated in a vacant modelled hole. Use a finished screw
// of the specified dimensions so its head, drive and helix stay intact.
// Each position below is the bearing face, in assembled STOP mm.
const mounts = [
  ['P-0565','base','SCR-F01','BAS-001','Control base foot screw',[-34.9,58.75,1.355],[0,0,1],0x1c1e20],
  ['P-0566','servo','BAT-050','SB-001','Servo board mounting screw',[-23.127,41.076,-12.005],[0,0,-1]],
];

export function serviceMounts(parts,stage,packages) {
  const byId=new Map(parts.map(p=>[p.data.id,p])), specs=screwSpecs(parts);
  const fitted=[];
  for(const [id,step,donor,owner,title,seat,vector,color=0xaab3bc] of mounts) {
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
      finish.color.setHex(color);
      finish.roughness=.38;finish.metalness=.76;
      const mesh=new T.Mesh(g,finish);
      mesh.castShadow=mesh.receiveShadow=true;
      mesh.userData.part=part;
      group.add(mesh);
      packages.draws.push(mesh);
    }
    part.data.authoritativeBounds={min:box.min.toArray(),max:box.max.toArray()};
    group.name=id;
    group.visible=false;
    stage.scene.add(group);
    fitted.push(part);
  }
  return fitted;
}
