import './test_setup.mjs';
import assert from 'node:assert/strict';
import {readFileSync, writeFileSync} from 'node:fs';
import {BufferGeometry, BufferAttribute, Matrix4, PerspectiveCamera, Quaternion, Vector3} from 'three';
import config from '../config/model.json' with {type:'json'};
import {geometryBuffer} from './kit_files.mjs';
import {surface, translations, closest, intersects} from './mesh-gap.mjs';
import {createBatteryHandling} from '../viewer/battery-handling.mjs';
import {createCamera, ModelOrbitControls} from '../viewer/app-camera.mjs';
import {isCell} from '../viewer/app-views.mjs';
import {batterySequence} from '../viewer/operating-pose.mjs';
import {createOperatingState, dispatchOperating} from '../viewer/operating-state.mjs';
import {createDoorMotion, applyHingePose} from '../viewer/door-motion.mjs';
import {defaultMeshes} from '../viewer/exterior.mjs';
import {deformationWeights, applyDeformationPositions} from '../viewer/native-deformation.mjs';
import {createDrive} from '../viewer/transmission.mjs';
import {fitScrew} from '../viewer/service-screws.mjs';

const started = performance.now();
const model = globalThis.portableTapePlayerData.model.meta;
assert.equal(JSON.parse(readFileSync('build/viewer-data/model.json')).source_sha256, model.source_sha256);
const parts = model.parts.map(data => {
  const poses = {};
  for (const name of ['stop','open','battery_open','battery_release']) {
    const [p,q,s] = data.poses[name];
    poses[name] = {p:new Vector3(...p),q:new Quaternion(...q),s:new Vector3(...s)};
  }
  const {p,q,s} = poses.stop;
  return {data, poses, spin:data.spin, stopMatrix:new Matrix4().compose(p,q,s),
    hinge:createDoorMotion(data), batteryHinge:createDoorMotion(data,{battery:true}),
    accessory:config.accessories.assemblies.includes(data.assembly)};
});
const {fitBelt} = createDrive(parts);
const cells = parts.filter(isCell);
assert.equal(cells.length,2);
const buffers = new Map();
const state = createOperatingState({view:'assembled', uiMode:'operate', section:'off', subsystem:'all', tour:-1, paused:true});

// Decode one packed owner at a time in world millimetres, including native
// spring displacements. Both cassette options use the same owner transforms.
function geometry(part, detailed = false) {
  const data = detailed ? model.alternatives.cassette.parts.find(p=>p.id===part.data.id) : part.data;
  const name = detailed ? 'cassette' : data.package;
  if (!buffers.has(name)) buffers.set(name,geometryBuffer(name));
  const buf = buffers.get(name);
  const load = (Type,[offset,count]) => new Type(buf.buffer,buf.byteOffset+offset,count);
  const meshes = defaultMeshes(data,model.exterior).map(m => {
    const g = new BufferGeometry();
    const positions = detailed ? load(Float32Array,m.p) :
      Float32Array.from(load(Uint16Array,m.p),(v,i)=>v*m.pscale[i%3]+m.pmin[i%3]);
    g.setAttribute('position',new BufferAttribute(positions,3));
    g.setIndex(new BufferAttribute(load(m.indexType==='u16'?Uint16Array:Uint32Array,m.i),1));
    if (!detailed) {
      g.setAttribute('normal',new BufferAttribute(load(Int16Array,m.n),3,true));
      if (m.beltS) g.setAttribute('beltS',new BufferAttribute(load(Float32Array,m.beltS),1));
      fitBelt?.(data.id,g);
      fitScrew(part,g);
    }
    const targets = m.deformation?.targets.map(t=>({positions:load(Float32Array,t.positions)}));
    return {base:g.attributes.position.array, indices:g.index.array, deformation:m.deformation, targets};
  });
  return (seated=true, progress=0) => {
    const {open,release} = batterySequence(progress);
    const {poses,batteryHinge} = part;
    const {p,q,s} = poses.stop;
    const rotation = batteryHinge ? q.clone().slerp(poses.battery_open.q,open) : q;
    const position = batteryHinge ? applyHingePose(batteryHinge,rotation) :
      data.id===config.roles.batteryLatch ? p.clone().lerp(poses.battery_release.p,release) : p;
    const matrix = new Matrix4().compose(position,rotation,s);
    const triangles = [];
    for (const {base,indices,deformation,targets} of meshes) {
      const xyz = deformation ? applyDeformationPositions(base, targets,
        deformationWeights(deformation,{...state,cells:seated,batteryRelease:release})) : base;
      const points = new Array(xyz.length/3);
      for (let i=0;i<points.length;i++) points[i] = new Vector3().fromArray(xyz,i*3).applyMatrix4(matrix);
      for (let i=0;i<indices.length;i+=3) triangles.push([points[indices[i]],points[indices[i+1]],points[indices[i+2]]]);
    }
    return surface(triangles);
  };
}

const cellTrees = cells.map(p=>geometry(p)());
const seated = translations([{move:'seated',fraction:0,offset:new Vector3()}]);
// Isolate face piercing, coplanar contact and an interior edge-to-edge
// minimum. Vertex-only distances miss the first and last cases.
{
  const tri = (...points) => surface([points.map(p=>new Vector3(...p))]);
  const a = tri([-2,0,0],[2,0,0],[0,2,0]);
  assert(intersects(a,tri([0,1,-1],[0,1,1],[0,-1,0]),seated));
  const flat = closest(a,tri([0,1,0],[0,-1,0],[1,-1,0]),seated);
  assert(!flat.crossing && flat.squared===0);
  const b = tri([0,-1,2],[0,1,2],[0,0,3]);
  const edge = closest(a,b,translations([0,.5,1].map(z=>({offset:new Vector3(0,0,z)}))));
  assert.equal(edge.squared,1);
  assert.equal(edge.sample.offset.z,1);
}
const steps = 120, refine = 8;
const views = {Front:[0,0,340],Back:[0,0,-340],Side:[340,0,0]};

// Exercise each removal and return plus all six directed changes of view.
// The controller advances on a deterministic clock. Cover samples use stroke
// fraction, since the screen's easing depends on the incoming frame times.
function paths(count, accessories=false) {
  const samples = [];
  for (const [view,position] of Object.entries(views)) {
    const state = createOperatingState({accessories, view:'assembled', uiMode:'operate', section:'off', subsystem:'all', tour:-1, paused:true});
    const stage = {camera:new PerspectiveCamera(32,1.6,.1,6000)};
    stage.camera.position.set(...position);
    stage.orbit = new ModelOrbitControls(stage.camera,null);
    const ui = {}, args = {parts,stage,state,invalidate(){},reducedMotion:{matches:false},$:id=>ui[id]??={clientHeight:600}};
    const cam = createCamera({...args,replaceCamera(camera){stage.camera=camera;}});
    const c = stage.batteries = createBatteryHandling({...args,isCell,fit:()=>cam.fitCells(),
      coverOpen:()=>state.batteryOpen,openCover:()=>dispatchOperating(state,{type:'battery-door',open:true}),
      setCells:on=>{state.cells=on;}});
    function run(name,seconds,phase) {
      const move = (accessories?'Accessories ':'') + name;
      const record = i => samples.push({move, fraction:i/count, seconds:i/count*seconds, offsets:cells.map(cell=>c.offsetFor(cell).clone())});
      record(0);
      for (let i=1;i<=count;i++) {
        c.step(seconds/count + (i===count?1e-12:0));
        record(i);
      }
      assert.equal(c.phase,phase,move);
    }
    c.request(false); c.step(0);
    run(view+' lift',.24,'moving');
    run(view+' remove',.42,'resting');
    assert(!c.moving, 'unexpected refit after removal');
    for (const [to,dir] of Object.entries(views)) if (view!==to) {
      const from = c.rest.clone();
      cam.fitCells(dir);
      assert(c.moving);
      const seconds = from.x*c.rest.x<0 ? .42 : .38;
      run(view+' to '+to,seconds,'resting');
      assert(!c.moving && c.offset.equals(c.rest));
      cam.fitCells(position);
      run(to+' to '+view,seconds,'resting');
      assert(!c.moving && c.offset.equals(c.rest));
    }
    c.request(true); c.step(0);
    run(view+' align',.42,'seating');
    run(view+' seat',.24,'idle');
    assert(state.cells && c.offset.length()===0);
  }
  return samples;
}

const contacts = new Set(['AA-001/BAT-010','AA-001/BAT-020','AA-002/BAT-011','AA-002/BAT-021']);
const rows = [], violations = [];
const routes = n => [...paths(n), ...paths(n,true)];
const coarse = routes(steps), fine = routes(steps*refine);
const origin = new Vector3();
const only = sample => translations([sample]);
const track = (samples,i) => samples.map(({offsets,...sample}) => ({...sample,offset:offsets[i]}));
const tracks = cells.map((cell,i) => {
  const rows = track(coarse,i), substeps = track(fine,i);
  const groups = Map.groupBy(substeps,s=>s.move);
  return {
    seats:Map.groupBy(rows.filter(s=>/( lift| seat)$/.test(s.move)),s=>s.move),
    all:translations(rows),
    away:translations(rows.filter(s=>!/( lift| seat)$/.test(s.move))),
    accessories:translations(rows.filter(s=>s.move.startsWith('Accessories '))),
    refine:sample=>translations(groups.get(sample.move).filter(s=>Math.abs(s.fraction-sample.fraction)<1/steps))
  };
});

// The contacts may intersect only in the contiguous part of a stroke
// where the cell is engaging them. A second contact after separation fails.
function disengage(cell, part, pair, track) {
  const ends = {};
  for (const [name,list] of track.seats) {
    let clear = false;
    for (const sample of name.endsWith(' seat') ? list.toReversed() : list) {
      if (sample.offset.lengthSq()===0) continue;
      if (!intersects(cell,part,only(sample))) clear = true;
      else if (clear) { violations.push([pair,sample]); break; }
      else ends[name] = sample.fraction;
    }
    assert(clear, pair+' never disengaged in '+name);
  }
  return ends;
}

function measure(part, detailed=false) {
  const id = part.data.id;
  const shape = geometry(part,detailed);
  const follows = channel => part.data.meshes.some(m=>m.deformation?.targets.some(t=>t.controlCurve?.channel===channel));
  const movingCover = part.batteryHinge || id===config.roles.batteryLatch || follows('battery');
  const spring = follows('cells');
  const shut = shape(), open = movingCover || spring ? shape(false,1) : shut;
  const tests = cells.map((cell,i) => {
    const pair = cell.data.id+'/'+id;
    const home = closest(cellTrees[i],shut,seated);
    const installed = Math.sqrt(home.squared);
    const intentional = contacts.has(pair);
    const best = {...home};
    if (intentional) assert(installed < .002, pair+' must meet when seated');
    if (home.crossing && !intentional) violations.push([pair,'seated']);
    return {pair,track:tracks[i],cell:cellTrees[i],installed,intentional,best};
  });
  if (movingCover) {
    // Closing uses exactly the same transforms in reverse, including latch release.
    function at(i,n) {
      const t = i/n;
      const tree = t===0 ? shut : t===1 ? open : shape(true,t);
      const sample = only({move:'cover open',fraction:t,offset:origin,closingFraction:1-t});
      for(const test of tests) closest(test.cell,tree,sample,test.best);
    }
    for(let i=1;i<=steps;i++) at(i,steps);
    for(const test of tests) {
      const mid = Math.round(test.best.sample.fraction*steps)*refine;
      for(let j=Math.max(0,mid-refine+1);j<=Math.min(steps*refine,mid+refine-1);j++) at(j,steps*refine);
    }
  }
  for (const {pair,track,cell,installed,intentional,best} of tests) {
    // The positive tips and springs are mated while the cells leave and
    // re-enter the seats. Check them like any other part once lifted.
    const path = intentional ? track.away : part.accessory ? track.accessories : track.all;
    const contactEnds = intentional ? disengage(cell,open,pair,track) : undefined;
    const moving = intentional ? closest(cell,open,path) : closest(cell,open,path,best);
    if (!moving.crossing && moving.sample.move!=='seated' && !moving.sample.move.startsWith('cover'))
      closest(cell,open,track.refine(moving.sample),moving);
    if (moving.crossing && !violations.some(([k])=>k===pair)) violations.push([pair,moving.sample]);
    assert(Number.isFinite(best.squared) && best.sample,pair+' has no measurement');
    rows.push({pair,variant:detailed?'detailed':'original',installed,minimum:Math.sqrt(best.squared),at:best.sample,contactEnds,
      crossing:best.crossing,intentional,...(intentional?{free:Math.sqrt(moving.squared),freeAt:moving.sample}:{})});
  }
  if (id==='BAT-001') {
    const intrusion = only({move:'misplaced cell',offset:new Vector3(0,2,0)});
    assert(closest(cellTrees[1],shut,intrusion).crossing,'missed a 2 mm wall intrusion');
  }
}

for (const part of parts) {
  if(isCell(part)) continue;
  measure(part);
  if (part.data.is_cassette) measure(part,true);
}
const relative = samples => translations(samples.map(({offsets,...sample}) => ({...sample,offset:offsets[0].clone().sub(offsets[1])})));
const gap = closest(cellTrees[0],cellTrees[1],relative(coarse));
closest(cellTrees[0],cellTrees[1],relative(fine.filter(s=>s.move===gap.sample.move && Math.abs(s.fraction-gap.sample.fraction)<1/steps)),gap);
if (gap.crossing) violations.push(['AA-001/AA-002',gap.sample]);
rows.push({pair:cells.map(p=>p.data.id).join('/'),minimum:Math.sqrt(gap.squared),at:gap.sample});
assert.equal(rows.length,2*(parts.length-2+model.alternatives.cassette.parts.length)+1);
assert.deepEqual(new Set(rows.filter(row=>row.intentional).map(row=>row.pair)),contacts);
const seconds = (performance.now()-started)/1000;
writeFileSync('build/cell-clearance.json',JSON.stringify({source:model.source_sha256,unit:'mm',steps,refine,seconds,
  poses:'Each move uses a local time in seconds. Cover travel uses stroke fraction, reversed for closing. Cell pair offsets are relative.',
  rows,violations},null,2)+'\n');
const tight = rows.filter(r=>!r.intentional).sort((a,b)=>a.minimum-b.minimum)[0];
console.log('Cell clearance:',rows.length,'pairs in',seconds.toFixed(2),'s. Closest:',tight.pair,tight.minimum.toFixed(4),'mm.',violations.length,'violations.');
assert.deepEqual(violations,[]);
