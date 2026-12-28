import * as T from 'three';

const z = new T.Vector3(0,0,1);
const smooth = (t,a,b)=>T.MathUtils.smoothstep(t,a,b);
const steel = new T.MeshStandardMaterial({color:0xb4bdc4,roughness:.32,metalness:.84});
const dark = new T.MeshStandardMaterial({color:0x414848,roughness:.43,metalness:.63});
const grip = new T.MeshStandardMaterial({color:0x222c37,roughness:.71});
const collar = new T.MeshStandardMaterial({color:0xe68532,roughness:.5});
const copper = new T.MeshStandardMaterial({color:0xcf7944,roughness:.43,metalness:.62});
function mesh(parent,geometry,mat) {
  const m=new T.Mesh(geometry,mat);
  m.castShadow=m.receiveShadow=true;
  parent.add(m);
  return m;
}
const rod=(parent,r0,r1,start,end,material=steel,n=40)=>
  mesh(parent,new T.CylinderGeometry(r1,r0,end-start,n).rotateX(Math.PI/2).translate(0,0,(start+end)/2),material);
const box=(parent,w,h,d,material)=>mesh(parent,new T.BoxGeometry(w,h,d),material);

// The bit and hardware share one axis and one turn angle through the
// entire thread engagement. The handle is asymmetric so turns read at
// both high magnification and player scale.
function driver(group,spec) {
  const {drive,headDiameter:d,driveWidth,driveSpan,recessDepth}=spec;
  const w=driveWidth || d*.11, span=driveSpan || d*.62;
  if (drive==='hex') {
    // Leave an actual hexagonal cavity over the nut, including room for the tip.
    const hex = radius => Array.from({length:6},(_,i)=>{
      const a=i*Math.PI/3-spec.driveAngle;
      return new T.Vector2(radius*Math.cos(a),radius*Math.sin(a));
    });
    const shell = new T.Shape(hex(2.83));
    shell.holes.push(new T.Path(hex((driveWidth+.06)/Math.sqrt(3)).reverse()));
    mesh(group,new T.ExtrudeGeometry(shell,{bevelEnabled:false,depth:1.6}).translate(0,0,-.95),dark);
    rod(group,2.83,2.83,.65,1.8,dark,6);
    rod(group,2.83,.95,1.8,3,steel,6);
  } else {
    for (let i=0;i<(drive==='cross'?2:1);++i) {
      const wing=box(group,span*.92,w*.86,1.02+recessDepth,dark);
      wing.position.z=(1.02-recessDepth)/2+.04;
      wing.rotation.z=i*Math.PI/2;
    }
    rod(group,w*.63,.9,.24,2.8,dark,8);
  }
  rod(group,.92,.92,2.77,13.8);
  rod(group,1.18,1.37,13.7,14.6,dark);
  rod(group,1.38,2.5,14.6,16.25,collar);
  rod(group,2.55,3.08,16.25,18.2,grip);
  rod(group,3.08,3.35,18.2,40,grip);
  rod(group,3.37,3.36,40,41.35,collar);
  rod(group,3.36,3.31,41.35,48,grip);
  rod(group,3.31,2.8,48,48.65,grip);
  for (let i=0;i<12;++i) {
    const a=i*Math.PI/6;
    const rib=rod(group,.14,.14,18.4,39.8,i===0?collar:dark,8);
    rib.position.set(2.86*Math.cos(a),2.86*Math.sin(a),0);
    rib.quaternion.setFromUnitVectors(z,new T.Vector3(.013*Math.cos(a),.013*Math.sin(a),1).normalize());
  }
  return (p,motion)=>{
    group.rotation.z=spec.driveAngle+motion.angle;
    group.position.z=motion.travel+5*(1-smooth(p,0,.13));
  };
}

function iron(group) {
  const tool=new T.Group(), wick=new T.Group();
  group.add(tool,wick);
  tool.rotation.y=.52;
  rod(tool,.19,.89,0,3.5,dark);
  rod(tool,.89,1.35,3.5,6.25);
  rod(tool,1.36,1.36,6.25,9.7);
  rod(tool,1.7,1.7,9.7,10.6,dark);
  rod(tool,1.8,1.8,10.6,21);
  rod(tool,2.1,3.4,21,23,grip);
  rod(tool,3.4,3.4,23,24,collar);
  rod(tool,3.4,3.75,24,44,grip);
  // A flat braided strip bends away from the land. Solder wicks into
  // the end nearest the joint before the lead is lifted.
  const strip=box(wick,.88,7,.09,copper);
  strip.position.y=3.25;
  for (let i=0;i<38;++i) {
    const rib=box(wick,.48,.055,.05,copper);
    rib.position.set((i%2?1:-1)*.197,.16*Math.floor(i/2)*2.22,.061);
    rib.rotation.z=(i%2?1:-1)*.55;
  }
  const tin=box(wick,.84,1,.041,steel);
  wick.rotation.x=.52;
  wick.rotation.z=.68;
  const feed=new T.Group();
  feed.rotation.copy(wick.rotation);
  group.add(feed);
  rod(feed,.13,.13,0,9,steel,20).rotation.x=-Math.PI/2;
  return (p,motion,back)=>{
    // During reassembly feed fresh solder to the warmed terminal.
    wick.visible=!back;
    feed.visible=back;
    const tinLength=1.8*smooth(p,.48,.7);
    tin.visible=tinLength>.01;
    tin.scale.y=Math.max(.01,tinLength);
    tin.position.set(0,tinLength/2-.13,.099);
    const rise=1-smooth(p,.01,.18)+smooth(p,.70,1);
    tool.position.set(4*rise,0,6*rise+.16);
    wick.position.set(-3*rise,3*rise,4*rise+.06);
    feed.position.copy(wick.position);
  };
}

function tweezers(group) {
  const blades=[-1,1].map(sign=>{
    const half=new T.Group();
    group.add(half);
    rod(half,.115,.43,0,6,steel,8);
    box(half,.62,1.4,26,steel).position.z=18.9;
    return {sign,half};
  });
  return (p,motion)=>{
    for(const {sign,half} of blades) {
      const gap=1.65-.78*smooth(p,.14,.25);
      half.position.set(sign*gap,0,motion.travel+5*(1-smooth(p,0,.16)));
      half.rotation.y=-sign*gap/32;
    }
  };
}

export function createServiceTools(scene) {
  const base=new T.Group();
  base.name='Service tools';
  scene.add(base);
  let last=null, move;
  return (item,p,motion,back=false) => {
    base.visible=Boolean(item && item.kind!=='lift' && p>0 && p<1);
    if (!base.visible) return;
    if (item!==last) {
      base.traverse(o=>o.geometry?.dispose());
      base.clear();
      const group=new T.Group();
      base.add(group);
      base.position.copy(item.target);
      base.quaternion.setFromUnitVectors(z,item.axis);
      move=item.kind==='solder'?iron(group):item.kind==='clip'?tweezers(group):driver(group,item.spec);
      last=item;
    }
    base.position.copy(item.target);
    if (item.radial) base.position.addScaledVector(item.radial,motion.side);
    move(p,motion,back);
  };
}
