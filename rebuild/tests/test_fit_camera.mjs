import './test_setup.mjs';
import assert from 'node:assert/strict';
import {Box3,Vector3,PerspectiveCamera,Matrix4,Quaternion,Group} from 'three';
import {fitBoxDistance} from '../viewer/fit-camera.mjs';
import {createCamera, ModelOrbitControls} from '../viewer/app-camera.mjs';
import {createDoorMotion} from '../viewer/door-motion.mjs';
import {createOperatingState, dispatchOperating} from '../viewer/operating-state.mjs';
import {createCassetteHandling} from '../viewer/cassette-handling.mjs';
import {createBatteryHandling} from '../viewer/battery-handling.mjs';
import {isCell} from '../viewer/app-views.mjs';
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
const shutLid=Math.max(...model.parts.filter(p=>createDoorMotion(p)).map(p=>p.authoritativeBounds.max[2]));
const tapeBack=Math.min(...model.parts.filter(p=>p.is_cassette).map(p=>p.authoritativeBounds.min[2]));
const parts=model.parts.map(data=>{
 const poses={};
 for(const key of ['stop','open','stop_removed_open','battery_open']){
  const [p,q,s]=data.poses[key];
  poses[key]={p:new Vector3(...p),q:new Quaternion(...q),s:new Vector3(...s)};
 }
 const {p,q,s}=poses.stop;
 const hinge=createDoorMotion(data);
 return {data,poses,stopMatrix:new Matrix4().compose(p,q,s),group:new Group(),baseP:p,baseQ:hinge?.openQuaternion||q,
  accessory:config.accessories.assemblies.includes(data.assembly),hinge,batteryHinge:createDoorMotion(data,{battery:true})};
});
const height=600,stage={camera:new PerspectiveCamera(32,1,.1,6000),cassette:{active:true,rest:new Vector3(),placeRest(next){this.rest.copy(next);}},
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
  if(direction?.[2]===340)assert(tapeBack+rest.z-shutLid>6.3,'frontal drag needs clearance ahead of the lid');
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

// Fit the actual displayed offsets, including both fully open covers. A finite
// projection alone is insufficient: an edge-on player can hide both cells.
function checkLoose(stage,state,label){
 const {camera,orbit,cassette,batteries}=stage;
 for(const v of [camera.position,orbit.target,cassette.rest,cassette.offset,batteries.rest,batteries.offset])
  assert(v.toArray().every(Number.isFinite),label+' non-finite position');
 assert(camera.position.distanceTo(orbit.target)<orbit.maxDistance,label+' reached the orbit limit');
 const clip=new Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
 const player=new Box3(),tape=new Box3(),cells=new Box3();
 for(const p of parts){
  if(p.accessory&&!isCell(p))continue;
  const {min,max}=p.data.authoritativeBounds;
  const box=new Box3(new Vector3(...min),new Vector3(...max));
  const open=p.hinge&&state.door?p.poses.open:p.batteryHinge&&state.batteryOpen?p.poses.battery_open:null;
  if(open)box.applyMatrix4(new Matrix4().compose(open.p,open.q,open.s).multiply(p.stopMatrix.clone().invert()));
  if(isCell(p)&&batteries.active)cells.union(box.translate(batteries.offset).applyMatrix4(clip));
  else if(p.data.is_cassette&&cassette.active)tape.union(box.translate(cassette.offset).applyMatrix4(clip));
  else player.union(box.applyMatrix4(clip));
 }
 const side=box=>box.min.x>player.max.x?1:box.max.x<player.min.x?-1:0;
 for(const [name,box] of [['player',player],['cells',cells],['cassette',tape]]){
  if(box.isEmpty())continue;
  assert([box.min,box.max].every(v=>v.toArray().every(n=>Math.abs(n)<1)),label+' offscreen '+name);
  if(box!==player)assert(side(box),label+' overlap between player and '+name);
 }
 if(cassette.active&&batteries.active)assert(side(tape)*side(cells)<0,label+' both items on one side');
}

// Remove by the same controllers as Actions. Use the exported hinge endpoints
// and a real orbit so the Back preset also exercises near-zero direction terms.
function checkRemovalOrder(projection,direction,order){
 const state=createOperatingState({accessories:false,view:'assembled',uiMode:'operate',section:'off',subsystem:'all',tour:-1});
 const stage={camera:new PerspectiveCamera(32,1.6,.1,6000)};
 stage.camera.position.set(...direction);
 stage.orbit=new ModelOrbitControls(stage.camera,null);
 const ui={},args={parts,stage,state,invalidate(){},reducedMotion:{matches:false},$:id=>ui[id]??={clientHeight:height}};
 const cam=createCamera({...args,replaceCamera(camera){stage.camera=camera;}});
 const sync=()=>{stage.cassette.sync();stage.batteries.sync();};
 const dispatch=action=>{dispatchOperating(state,action);sync();};
 stage.cassette=createCassetteHandling({...args,dispatch,fit:()=>cam.fitCassette()});
 stage.batteries=createBatteryHandling({...args,isCell,fit:()=>cam.fitCells(),coverOpen:()=>state.batteryOpen,
  openCover:()=>dispatch({type:'battery-door',open:true}),setCells:on=>{state.cells=on;sync();}});
 sync();
 cam.setProjection(projection);
 const label=[projection,direction,order.join(' then ')].join(' ');
 function settle(view){
  for(let i=0;i<60;i++){
   stage.cassette.step(1/60);stage.batteries.step(1/60);cam.step(1/60);stage.orbit.update();
  }
  cam.updateClipRange();
  checkLoose(stage,state,label+' '+view);
 }
 // The fully opened cover reaches below the closed body. Check it before
 // removal as well, when there is no loose item to trigger a camera fit.
 if(order.length===1){
  dispatch({type:'battery-door',open:true});
  assert(state.cells&&state.batteryOpen);
  assert(cam.fitCells(direction));
  settle('Back, cells installed');
  resize(.45);
  cam.fitCells([340,0,0]);
  settle('Side, cells installed');
  resize(1.6);
  cam.fitCells(direction);
  settle('Back restored');
  dispatch({type:'battery-door',open:false});
 }
 for(const name of order){
  stage[name].request(false);
  settle('after '+name);
  assert.equal(stage[name].phase,'resting',label);
 }
 function resize(aspect){
  const {camera}=stage;
  camera.aspect=aspect;
  if(camera.isOrthographicCamera){camera.right=camera.top*aspect;camera.left=-camera.right;}
  camera.updateProjectionMatrix();
  cam.refitCells();
  settle('resize '+aspect);
 }
 resize(.45);
 cam.fitCells([340,0,0]);
 settle('Side');
 resize(1.6);
 cam.setProjection(projection==='perspective'?'orthographic':'perspective');
 settle('Side after projection change');
}
assert.equal(parts.filter(isCell).length,2);
for(const projection of ['perspective','orthographic']){
 for(const z of [340,-340])for(const x of [0,.01]){
  checkRemovalOrder(projection,[x,0,z],['batteries','cassette']);
  checkRemovalOrder(projection,[x,0,z],['cassette','batteries']);
 }
 checkRemovalOrder(projection,[0,0,-340],['batteries']);
}
console.log('Camera fit passed',checks,'projected corners and loose-item checks');
