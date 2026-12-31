// node tools/motion-export.mjs OUT.ndjson [scenario ...]
// Each run starts with the assembly and local spin frames. Subsequent rows
// carry changes only. Hold absent owners at their last sample. A command
// boundary has samples on both sides, at the same wall time.
import {model, packageBuffer} from './motion-data.mjs';
import {openSync, closeSync, writeSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import * as T from 'three';
import config from '../config/model.json' with {type:'json'};
import {createMotionPart, createMotionSolver} from '../viewer/part-motion.mjs';
import {unpackGeometry} from '../viewer/unpack-geometry.mjs';
import {mergeOwnerGeometries} from '../viewer/owner-geometry.mjs';
import {createDrive} from '../viewer/transmission.mjs';
import {samplePart} from '../viewer/motion-sample.mjs';
import {createOperatingState, dispatchOperating, advanceOperating, autoStopProgress,
  motorCircuit, powerSource, windEnd} from '../viewer/operating-state.mjs';
import {beginStroke} from '../viewer/engagement.mjs';
import {switchClosed, switchTravel} from '../viewer/flywheel.mjs';
import {driveFrame} from '../viewer/motion-rules.mjs';
import {ejectTravel, cassetteLift, releaseCassette} from '../viewer/eject-motion.mjs';
import {createCassetteHandling} from '../viewer/cassette-handling.mjs';
import {controlVisualOffset} from '../viewer/model-controls.mjs';
import {installContact, pinchContact, pressTyre} from '../viewer/tape-contact.mjs';

const handling = [['play',.5],['stop',.6],['open',2],['eject',.6],['remove',1],
  ['insert',1],['close',2],['remove',2.5],['close',2],['insert',2.5],['close',2]];
export const scenarios = {
  play:[.45,[['play',4],['stop',1]]],
  ff:[.2,[['ff',4],['stop',1]]],
  rew:[.8,[['rew',4],['stop',1]]],
  cue:[.45,[['play',1],['cue',1],['resume',1]]],
  review:[.45,[['play',1],['review',1],['resume',1]]],
  ff_to_rew:[.5,[['ff',1],['rew',1],['ff',1],['stop',1]]],
  side_end:[.99998,[['play',8]]],
  wind_end:[.9995,[['ff',4],['stop',1]]],
  power_lost:[.45,[['play',1],['power-off',1],['power-on',1]]],
  stop:[.45,[['play',.5],['stop',1]]],
  original:[.45,handling,'original'], detailed:[.45,handling,'refined']
};

// Bind only meshes that contribute motion, unless a surface audit needs
// the entire installed assembly. Both paths use the packed viewer decoder.
function bind(p, fitBelt, variant, allGeometry) {
  const detailed = p.data.is_cassette && variant === 'refined';
  const data = detailed ? model.meta.alternatives.cassette.parts.find(d=>d.id===p.data.id) : p.data;
  const complete = allGeometry || ['FRL-021','CLT-040','CLT-041','STF-010','STF-011'].includes(data.id);
  const chunks = data.meshes.flatMap(mesh => {
    if (!(complete || mesh.articulation || mesh.deformation || detailed)) return [];
    const raw = packageBuffer(detailed ? 'cassette' : data.package);
    return [{geometry:unpackGeometry(p, mesh, raw, fitBelt, detailed), materialIndex:mesh.m,
      ownerId:data.id, variant:mesh.versions?.join('+'), versions:mesh.versions, mesh}];
  });
  for (const chunk of detailed ? chunks : mergeOwnerGeometries(chunks,model.meta.materials)) {
    const mesh = new T.Mesh(chunk.geometry);
    mesh.userData = {part:p, materialIndex:chunk.materialIndex, versions:chunk.versions, variant};
    const spec = chunk.geometry.userData.nativeArticulation;
    if (spec?.childKey) mesh.userData.childKey = spec.childKey;
    if (detailed) installContact(mesh,chunk.mesh);
    p.group.add(mesh);
  }
  p.loaded = true;
}

const noop = () => {};
export function createSampler({tapePosition=0, speed=1, variant='original', allGeometry=false,
  reduced=false, displayPaths=false}={}) {
  const parts = model.meta.parts.map(createMotionPart);
  const byId = new Map(parts.map(p=>[p.data.id,p]));
  const {transmission,fitBelt,cam} = createDrive(parts);
  for (const p of parts) bind(p,fitBelt,variant,allGeometry);
  const state = createOperatingState({view:'assembled', uiMode:'operate', subsystem:'all',
    section:'off', tour:-1, explode:0, radial:0, cassetteVariant:variant, speed, tapePosition,
    driveSpeed:0, motorCircuit:motorCircuit(parts)});
  const plugMotion = Object.fromEntries(Object.keys(config.accessories.plugs).map(k=>[k,{shown:'out',insertion:1}]));
  const dispatch = action => dispatchOperating(state,action);
  const cassette = createCassetteHandling({$:()=>({}),state,parts,reducedMotion:{matches:reduced},
    dispatch, invalidate:noop, fit:noop});
  // This point only serves the free glide. The physical recording holds
  // the media at the axial clearance height until seating begins.
  cassette.placeRest(new T.Vector3(125,0,0));
  const solver = createMotionSolver({state,parts,cassette,plugMotion,draws:[]});
  const shell = byId.get('MEDIA-001'), head = byId.get('BAY-060');
  const contact = parts.find(p=>p.data.ejectContact).data.ejectContact;
  const doors = parts.filter(p=>p.hinge);
  const moving = parts.filter(p=>p.keyDriven || p.reference || p.links || p.hinge || p.data.is_cassette ||
    p.group.children.length || config.roles.stopTranslation.includes(p.data.id) ||
    Object.entries(p.poses).some(([name,pose])=>['eject','shutoff_tripped','open'].includes(name) &&
      (!pose.p.equals(p.poses.stop.p) || !pose.q.equals(p.poses.stop.q))));
  let elapsed=0, clear=0;
  function tick(dt, initial=false) {
    if (!initial) beginStroke(state,dt,reduced);
    const frame = initial ? null : driveFrame(state,dt,cam,transmission);
    if (frame) advanceOperating(state,dt,cam,frame);
    solver.solve({dt,drive:frame,battery:{open:0,release:0},resetMesh:initial,
      smoothing:initial || reduced ? 1 : 1-Math.exp(-dt*config.viewer.poseSmoothingRate)});
    if (!initial) cassette.step(dt);
    const retreat = head.baseP.x-head.poses.play.p.x;
    const roller = byId.get('BAY-061');
    const pinch = pinchContact(roller, state.media==='loaded' && variant==='refined');
    const axial = ['lifting','seating'].includes(cassette.phase);
    if (axial || cassette.phase==='moving') clear = Math.max(clear,cassette.offset.z);
    for (const p of initial ? parts : moving) {
      const loose = cassette.active && p.data.is_cassette;
      if (loose) cassette.seat(p);
      solver.place(p);
      if (loose) {
        if (displayPaths || axial) cassette.carry(p);
        else releaseCassette(p.group.position, p.group.quaternion, clear);
      } else p.group.position.add(new T.Vector3(...controlVisualOffset(p.data.id,state)));
      for (const mesh of p.group.children) {
        solver.deform(p,mesh);
        if (p===roller) pressTyre(mesh,p,pinch);
        mesh.userData.followHead?.(retreat,state.media==='loaded',pinch);
      }
    }
    elapsed+=dt;
    return frame;
  }
  function command(key) {
    if (['play','ff','rew'].includes(key)) dispatch({type:'transport',mode:key});
    else if (['stop','eject'].includes(key)) dispatch({type:'stop-eject'});
    else if (key==='resume') dispatch({type:'cue-end'});
    else if (key==='cue' || key==='review') dispatch({type:'cue-start',mode:key==='cue'?'ff':'rew'});
    else if (key==='power-on' || key==='power-off') state.cells=key==='power-on';
    else if (key==='open' || key==='close') dispatch({type:'door',open:key==='open'});
    else if (key==='remove' || key==='insert') cassette.request(key==='insert');
    else throw Error('Unknown motion command '+key);
  }
  function signals() {
    const cycle=state.autoStop, e=ejectTravel(state), lift=cassetteLift(contact,e);
    const door = cassette.doorOpen ? 'open' : !state.door && doors.every(p=>
      p.baseQ.angleTo(p.hinge.closedQuaternion)<1e-4) ? 'closed' : 'moving';
    return {mode:state.mode, cue:state.cue, power:powerSource(state), s901:switchClosed(state),
      latch:state.stroke?.latch.held ?? false, keyDown:Boolean(state.stroke?.ready),
      stop:state.stopCycle?.kind ?? null, committed:Boolean(state.stopCycle?.committed),
      stall:Boolean(cycle), windEnd:windEnd(state), camRelease:Boolean(cycle && cycle.elapsed>=cycle.motor-1e-12),
      door, contact:lift>0, media:state.media, handling:cassette.phase};
  }
  function sample(previous, action) {
    const status=signals();
    const events=Object.keys(status).filter(k=>previous && previous[k]!==status[k]);
    const keys=state.stroke?.position;
    return {time:elapsed, action, events, status, tape:state.tapePosition, pull:state.detectorPull,
      travel:[keys?.play??0,keys?.ff??0,keys?.rew??0,state.stopTravel],
      cam:cam.phase, switchTravel:switchTravel(state), shutoff:autoStopProgress(state),
      lift:shell.group.position.z-shell.poses.stop.p.z};
  }
  // Start with the key at rest, including at the zero-time command boundary.
  beginStroke(state,0);
  tick(0,true);
  return {state,parts,moving,byId,cam,cassette,tick,command,sample,transmission};
}

function describe(p) {
  const frame = (axis,pivot)=>({axis:axis.toArray(),pivot:pivot.toArray()});
  return {parent:null,spin:p.reference && frame(p.reference.axis,p.reference.center),
    hinge:p.hinge && frame(p.hinge.axis,p.hinge.pivot),links:p.links?.map(l=>frame(l.axis,l.pivot)),
    children:p.group.children.flatMap(m=>{
      const a=m.geometry.userData.nativeArticulation, key=m.userData.childKey ?? a?.childKey ?? (a?'tongue':null);
      if (!key) return [];
      return [{key,parent:p.data.id,axis:a?.axis ?? (key==='wire'?null:[0,0,1])}];
    })};
}

export function recordScenario(name, emit, {speed=1,fps=60}={}) {
  if (!Object.hasOwn(scenarios,name)) throw Error('Unknown scenario '+name);
  const [tapePosition,steps,variant='original']=scenarios[name];
  const sim=createSampler({speed,tapePosition,variant});
  const last = new Map();
  let previous;
  function save(action,initial=false) {
    const frame=sim.sample(previous,action);
    previous=frame.status;
    const changes={};
    for (const p of initial ? sim.parts : sim.moving) {
      const current=samplePart(p), key=JSON.stringify(current);
      if (/\bnull\b/.test(key)) throw Error('Invalid channel for '+p.data.id);
      if (last.get(p)!==key) changes[p.data.id]=current;
      last.set(p,key);
    }
    emit({...frame,changes});
  }
  emit({scenario:name,fps,speed,variant,units:'mm, rad, s',frame:'viewer',source:model.meta.source_sha256,
    owners:Object.fromEntries(sim.parts.map(p=>[p.data.id,describe(p)]))});
  save('initial',true);
  for (const [key,seconds] of steps) {
    sim.command(key);
    save(key);
    for (let i=0;i<Math.round(seconds*fps/speed);i++) { sim.tick(1/fps); save(); }
  }
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const [file,...names]=process.argv.slice(2);
  if (!file) throw Error('Supply an output path outside the kit.');
  const fd=openSync(file,'wx');
  try {
    for (const name of names.length ? names : Object.keys(scenarios)) {
      let count=0;
      recordScenario(name,row=>{writeSync(fd,JSON.stringify(row)+'\n'); count++});
      console.log(name,count-1,'samples');
    }
  } finally {closeSync(fd)}
}
