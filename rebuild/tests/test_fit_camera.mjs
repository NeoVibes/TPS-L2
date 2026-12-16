import './test_setup.mjs';
import assert from 'node:assert/strict';
import {Box3,Vector3,PerspectiveCamera,Matrix4,Quaternion,Group} from 'three';
import {fitBoxDistance} from '../viewer/fit-camera.mjs';
import {createCamera} from '../viewer/app-camera.mjs';
import config from '../config/model.json' with {type:'json'};
const model=globalThis.portableTapePlayerData.model.meta;
let checks=0;
for(const key of ['beltDrive','motorCutaway']){
 const context=model.inspectionContexts[key],box=new Box3();
 for(const id of context.partIds){const b=model.parts.find(p=>p.id===id).authoritativeBounds;box.union(new Box3(new Vector3(...b.min),new Vector3(...b.max)));}
 for(const aspect of [.32,.55,1,1.7,3]){
  const camera=new PerspectiveCamera(32,aspect,.01,10000),direction=new Vector3(...(key==='motorCutaway'?[.75,-.8,-.35]:[0,.2,-1])).normalize();
  camera.up.set(...(key==='motorCutaway'?[0,0,1]:[0,1,0]));
  const center=box.getCenter(new Vector3()),distance=fitBoxDistance(box,direction,camera.up,aspect);
  camera.position.copy(center).addScaledVector(direction,distance);camera.lookAt(center);camera.updateMatrixWorld();
  for(const x of [box.min.x,box.max.x])for(const y of [box.min.y,box.max.y])for(const z of [box.min.z,box.max.z]){
   const projected=new Vector3(x,y,z).project(camera);
   assert(Math.abs(projected.x)<=.820001&&Math.abs(projected.y)<=.820001&&projected.z<1);checks++;
  }
 }
}
// Use the real owner bounds, including the three lid pieces at full travel.
const parts=model.parts.map(data=>{
 const poses={};
 for(const key of ['stop','open']){
  const [p,q,s]=data.poses[key];
  poses[key]={p:new Vector3(...p),q:new Quaternion(...q),s:new Vector3(...s)};
 }
 const {p,q,s}=poses.stop;
 return {data,poses,stopMatrix:new Matrix4().compose(p,q,s),group:new Group(),
  accessory:config.accessories.assemblies.includes(data.assembly),hinge:config.roles.door.includes(data.id)};
});
const height=600,stage={camera:new PerspectiveCamera(32,1,.1,6000),cassette:{active:true,rest:new Vector3()},
 orbit:{target:new Vector3(),minDistance:6,maxDistance:12000,update(){}}};
stage.camera.position.set(0,0,340);
const state={accessories:false};
const cam=createCamera({parts,stage,state,$:()=>({clientHeight:height}),invalidate(){},reducedMotion:{matches:true},
 replaceCamera(camera){stage.camera=camera;}});
function checkFit(){
 const {camera,cassette}=stage,body=new Box3(),tape=new Box3();
 const playerWorld=new Box3(),mediaWorld=new Box3(),lid=new Box3();
 for(const {data,hinge,poses,stopMatrix,accessory} of parts){
  if(accessory&&!state.accessories)continue;
  const {min,max}=data.authoritativeBounds;
  for(const x of [min[0],max[0]])for(const y of [min[1],max[1]])for(const z of [min[2],max[2]]){
   const point=new Vector3(x,y,z);
   if(data.is_cassette)point.add(cassette.rest);
   (data.is_cassette?mediaWorld:playerWorld).expandByPoint(point);
   (data.is_cassette?tape:body).expandByPoint(point.clone().project(camera));
   if(hinge){
    lid.expandByPoint(point.clone().project(camera));
    const {p,q,s}=poses.open;
    point.applyMatrix4(stopMatrix.clone().invert()).multiply(s).applyQuaternion(q).add(p);
    playerWorld.expandByPoint(point);
    body.expandByPoint(point.project(camera));
   }
   checks++;
  }
 }
 assert(tape.min.x>body.max.x||tape.max.x<body.min.x,'cassette overlaps the player or open lid');
 assert(mediaWorld.min.x>playerWorld.max.x||mediaWorld.max.x<playerWorld.min.x,'cassette crosses the chassis on the way to rest');
 // A camera-facing drag cannot change the depth of any cassette point.
 if(camera.position.z>stage.orbit.target.z)
  assert(tape.max.z<lid.min.z,'dragging over the lid would hide the cassette');
 const bounds=body.union(tape);
 for(const p of [bounds.min,bounds.max]){
  assert(Math.abs(p.x)<=.900001&&Math.abs(p.y)<=.800001&&Math.abs(p.z)<1,'objects must fit between the stage controls');
 }
}
for(const projection of ['perspective','orthographic']){
 cam.setProjection(projection);
 // Pan the player to either side of the picture before removal.
 for(const x of [-45,45]){
  const {camera,orbit,cassette}=stage;
  orbit.target.set(x,0,0);
  camera.position.set(x,0,340);
  cam.fitCassette();
  assert(cassette.rest.x*x>0,'cassette should move to the freer side');
  checkFit();
 }
 for(const direction of [[0,0,340],[.1,.05,1],[-.1,0,1],[0,0,-1],[1,0,0],[190,0,-88],[-190,0,-88],[0,1,.0001],null]){
  if(direction)cam.fitCassette(direction);
  else cam.preset('assembled');
  const rest=stage.cassette.rest.clone();
  if(direction?.[2]===340)assert(rest.z>=20,'frontal drag needs clearance ahead of the lid');
  for(const aspect of [.48,1.6,2.5]){
   const camera=stage.camera;
   camera.aspect=aspect;
   if(camera.isOrthographicCamera){camera.right=camera.top*aspect;camera.left=-camera.right;}
   camera.updateProjectionMatrix();
   cam.refitCassette();
   assert(rest.equals(stage.cassette.rest),'resize moved the resting point');
   checkFit();
  }
 }
 const {camera,orbit}=stage;
 orbit.target.x+=8;
 camera.position.x+=8;
 const panned=camera.position.clone();
 cam.refitCassette();
 assert(camera.position.equals(panned),'resize undid a manual pan');
 cam.preset('assembled');
 cam.handleKey('+');
 const zoom=camera.zoom,position=camera.position.clone();
 cam.refitCassette();
 assert(camera.zoom===zoom&&camera.position.equals(position),'resize undid a manual zoom');
 state.accessories=true;
 cam.fitCassette([-.95,.4,.2]);
 checkFit();
 state.accessories=false;
}
console.log('Camera fit passed',checks,'projected corners');
