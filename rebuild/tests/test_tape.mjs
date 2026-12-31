// The tape (viewer/tape.mjs): pack sizes, reel rates, winding and the keys that follow them, against the physics
// they stand for, and the model's own numbers they are taken from.
import './test_setup.mjs';
import {BufferAttribute, BufferGeometry, Mesh, MeshPhysicalMaterial, ShaderLib} from 'three';
import {geometryBuffer} from './kit_files.mjs';
import {installTapePath, stepTapePath} from '../viewer/tape-path.mjs';
import {installContact} from '../viewer/tape-contact.mjs';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import config from '../config/model.json' with {type: 'json'};
import {TAPE, TAPE_LENGTH_MM, SIDE_SECONDS, packRadii, reelRates, advanceTape, tapeKeyWeights, reelSystem, reelTurns} from '../viewer/tape.mjs';

const close = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} vs ${b}`);
const {emptyPackRadiusMm: Re, fullPackRadiusMm: Rf, thicknessMm: h, speedMmPerS: v, windRadPerS: wind, drumRadPerS: drum} = TAPE;
const drives = {wind, drum};

// The model's numbers: the capstan's surface speed, the spindles' winding rates and the drum's PLAY rate as exported.
const model = JSON.parse((await readFile(new URL('../../view/geometry/model.js', import.meta.url), 'utf8')).replace(/^[^{]*/, '').replace(/\);?\s*$/, ''));
const spin = id => model.meta.parts.find(p => p.id === id).spin;
const capstan = JSON.parse(await readFile(new URL('../../edit/targets.json', import.meta.url), 'utf8')).targets.find(t => t.id === 'capstan.diameter').value;
close(v, Math.abs(spin('BAY-052').play.rate) * capstan / 2, .01, 'tape speed is the capstan surface speed');
close(wind.ff, Math.abs(spin(TAPE.reels.reference.takeup).ff.rate), 1e-9, 'FF winding rate is the take-up spindle\'s');
close(wind.rew, Math.abs(spin(TAPE.reels.reference.supply).rew.rate), 1e-9, 'REW winding rate is the supply spindle\'s');
close(drum, Math.abs(spin(TAPE.reels.drum[0]).play.rate), 1e-9, 'the drum rate is the drum\'s');
assert.ok(drum > v / Re, 'the drum must turn faster than the take-up reel ever needs to, or the slipping clutch could not drive it');
assert.ok(Re > TAPE.hubRadiusMm && TAPE.thicknessMm >= .015 && TAPE.thicknessMm <= .019, 'an empty pack is on the hub; thickness within ECMA-34 4.1.3.1');
for (const side of ['supply', 'takeup']) for (const id of TAPE.reels[side]) assert.ok(model.meta.parts.some(p => p.id === id && p.spin), id + ' is a spinning part');

// Length, side and pack sizes: the tape's area is the same however it is shared.
close(TAPE_LENGTH_MM, Math.PI * (Rf ** 2 - Re ** 2) / h, 1e-6, 'tape length');
close(SIDE_SECONDS, TAPE_LENGTH_MM / v, 1e-9, 'side');
assert.deepEqual(packRadii(0), {supply: Rf, takeup: Re}); assert.deepEqual(packRadii(1), {supply: Re, takeup: Rf});
for (const p of [0, .1, .37, .5, .9, 1]) { const r = packRadii(p); close(r.supply ** 2 + r.takeup ** 2, Rf ** 2 + Re ** 2, 1e-9, 'area at ' + p); }

// Rates: in PLAY both packs' surfaces move at tape speed; winding, the driven reel keeps its rate and the other follows.
for (const p of [0, .25, .5, .75, 1]) {
  const r = packRadii(p), play = reelRates('play', p, drives), ff = reelRates('ff', p, drives), rew = reelRates('rew', p, drives);
  close(play.supply * r.supply, v, 1e-9, 'supply surface in PLAY'); close(play.takeup * r.takeup, v, 1e-9, 'take-up surface in PLAY');
  assert.ok(play.takeup < drum, 'the take-up reel slips behind its drum');
  close(ff.takeup, wind.ff, 0, 'FF drives the take-up reel'); close(ff.supply * r.supply, ff.takeup * r.takeup, 1e-9, 'one tape, one speed (FF)');
  close(rew.supply, wind.rew, 0, 'REW drives the supply reel'); close(rew.takeup * r.takeup, rew.supply * r.supply, 1e-9, 'one tape, one speed (REW)');
}
assert.deepEqual(reelRates('play', .3, {...drives, loaded: false}), {supply: 0, takeup: drum}, 'without tape the take-up reel turns with its drum');

// Winding: the exact advance against small steps of dp = ω r dt / L; the end of a side in each mode.
for (const [mode, p0] of [['ff', .1], ['rew', .8]]) {
  let p = p0; const dt = 1e-3;
  for (let i = 0; i < 20000; i++) { const r = packRadii(p); p += (mode === 'ff' ? wind.ff * r.takeup : -wind.rew * r.supply) * dt / TAPE_LENGTH_MM; }
  close(advanceTape(p0, mode, 20, wind).position, p, 2e-6, mode + ' over 20 s');
}
for (const [mode, omega] of [['ff', wind.ff], ['rew', wind.rew]]) {
  const whole = 2 * Math.PI * (Rf - Re) / (omega * h), start = mode === 'ff' ? 0 : 1;
  close(advanceTape(start, mode, whole * 2, wind).used, whole, 1e-9, mode + ' winds a side in ' + whole.toFixed(1) + ' s');
  assert.equal(advanceTape(start, mode, whole * .999, wind).end, false);
}
{ const end = advanceTape(.999, 'play', 10, wind); assert.equal(end.position, 1); assert.equal(end.end, true); close(end.used, .001 * SIDE_SECONDS, 1e-9, 'PLAY ends a side'); }
close(advanceTape(.25, 'play', 60, wind).position, .25 + 60 / SIDE_SECONDS, 1e-12, 'PLAY moves steadily');

// A reel turns once for every layer its pack gains or loses.
{ const run = reelTurns(.2, 'play', 100, {moving: true, loaded: true}), r0 = packRadii(.2), r1 = packRadii(run.position);
  let turned = 0; for (let t = 0, p = .2; t < 100; t += .001) { turned += v / packRadii(p).takeup * .001; p += .001 / SIDE_SECONDS; }
  close(run.turned.takeup, 2 * Math.PI * (r1.takeup - r0.takeup) / h, 1e-9, 'layers'); close(run.turned.takeup, turned, 1e-3, 'take-up turns over 100 s of PLAY'); }

// Keys: one key blends exactly; several share their weight between the two either side; a full pack has none.
const pack = [{tape: {side: 'takeup', radius: Re}}];
assert.deepEqual(tapeKeyWeights(pack, 1), [0]); assert.deepEqual(tapeKeyWeights(pack, 0), [1]);
const mid = packRadii(.4).takeup; close(tapeKeyWeights(pack, .4)[0], (Rf - mid) / (Rf - Re), 1e-12, 'pack key');
const ribbon = [16, 13, 10.6].map(r => ({tape: {side: 'supply', radius: r}}));
assert.deepEqual(tapeKeyWeights(ribbon, 0), [0, 0, 0]);
const at = r => { const p = 1 - (r * r - Re * Re) / (Rf * Rf - Re * Re); return tapeKeyWeights(ribbon, p).map(w => +w.toFixed(9)); };
assert.deepEqual(at(16), [1, 0, 0]); assert.deepEqual(at(14.5), [.5, .5, 0]); assert.deepEqual(at(Re), [0, 0, 1]);
close(at(18).reduce((a, b) => a + b), (Rf - 18) / (Rf - 16), 1e-9, 'between full and the first key');

// Parts: every reel part turns at its reel's rate over its exported rate; the drum only follows in REW.
const reels = reelSystem(spin), state = p => ({tapePosition: p, media: 'loaded'});
close(reels.scale('BAY-030', 'play', state(0)), v / Re / Math.abs(spin('BAY-030').play.rate), 1e-12, 'take-up spindle at the start of a side');
close(reels.scale('DRV-011', 'play', state(.5)), reels.scale('BAY-031', 'play', state(.5)), 1e-12, 'S gear B keeps its ratio to the supply reel');
assert.equal(reels.scale('CLT-030', 'play', state(.5)), 1, 'the drum keeps its own rate in PLAY');
close(reels.scale('CLT-030', 'rew', state(.5)), reels.scale('BAY-030', 'rew', state(.5)), 1e-12, 'and turns with the take-up reel in REW');
assert.equal(reels.scale('BAY-052', 'play', state(.5)), 1, 'the capstan is not a reel');
close(reels.scale('BAY-030', 'play', {tapePosition: .5, media: 'removed'}), drum / Math.abs(spin('BAY-030').play.rate), 1e-12, 'no cassette: with the drum');
assert.equal(config.deformation.channels.tape['MEDIA-004'], 'supply'); assert.equal(config.deformation.channels.tape['MEDIA-006'], 'takeup');
console.log(`tape: ${(TAPE_LENGTH_MM / 1000).toFixed(1)} m, side ${(SIDE_SECONDS / 60).toFixed(1)} min; packs, rates, winding, keys and reel parts agree with the physics and the model`);
// A key drawn at the full pack's own radius takes the whole weight there; it must not divide by nothing.
assert.deepEqual(tapeKeyWeights([{tape: {side: 'supply', radius: TAPE.fullPackRadiusMm}}], 0), [1], 'a key at the full pack radius must weigh 1 when the pack is full');

// Use the same indexed ribbon, pack shape keys and guide surfaces as the page.
{
 const bytes=geometryBuffer('cassette');
 const attr=([offset,count],type=Float32Array,n=3)=>new BufferAttribute(new type(bytes.buffer,bytes.byteOffset+offset,count),n);
 let count=0;
 const contacts=new Map();
 for (const owner of model.meta.alternatives.cassette.parts) for (const spec of owner.meshes) {
  const mesh = new Mesh(new BufferGeometry(),new MeshPhysicalMaterial()), base = mesh.material;
  const geom=mesh.geometry;
  geom.setAttribute('position',attr(spec.p));
  geom.setAttribute('normal',attr(spec.n));
  geom.setIndex(attr(spec.i,Uint32Array,1));
  if(spec.deformation) geom.morphAttributes.position=spec.deformation.targets.map(t=>attr(t.positions));
  installContact(mesh,spec);
  if(mesh.userData.followHead) contacts.set(spec.features[0].kind,mesh);
  installTapePath(mesh,spec,model.meta.parts.find(p=>p.id===owner.id).poses.stop);
  if(!mesh.userData.tapePath) { assert.equal(mesh.material,base); continue; }
  count++;
  const {kind,u} = mesh.userData.tapePath;
  for(const m of mesh.userData.cueMaterials) {
   assert.notEqual(m,base);
   const shader = {...ShaderLib.physical,uniforms:{}}; m.onBeforeCompile(shader);
   assert.ok(shader.vertexShader.includes('tapeFrame*vec4(transformed'));
   if(kind.startsWith('guide_roller')) assert.ok(shader.vertexShader.includes('guideTurn*(transformed.xy-axle)'));
   assert.ok(shader.fragmentShader.includes('cue*tapeCues'));
   assert.equal(shader.uniforms.tapeTravel,u.tapeTravel);
  }
  const p=12/TAPE_LENGTH_MM;
  stepTapePath(mesh,p,0,true);
  assert.equal(u.tapeCues.value,1);
  if(kind==='tape_ribbon') {
   close(u.tapeTravel.value,12,1e-8,'ribbon mm'); assert.ok(u.wraps.value.y>u.wraps.value.x);
  } else if(kind!=='wound_tape_pack') close(u.tapeTravel.value,12/3.9,1e-8,'roller radians');
  stepTapePath(mesh,0,p,false); assert.equal(u.tapeTravel.value,0); assert.equal(u.tapeCues.value,0);
  if(kind!=='wound_tape_pack') assert.ok(u.tapeSweep.value<0);
  stepTapePath(mesh,0,0,true); assert.equal(u.tapeSweep.value,0);
 }
 assert.equal(count,5,'two winding packs, ribbon and both roller surfaces');
 assert.equal(contacts.size,3);
 const g=contacts.get('tape_ribbon').geometry;
 const pos=g.attributes.position;
 for(const key of g.morphAttributes.position) assert.equal(key.count,pos.count);
 assert.equal(g.attributes.normal.count,pos.count);
 for(const i of g.index.array) assert.ok(i<pos.count);
 const section=y=>Array.from({length:pos.count},(_,i)=>i).filter(i=>Math.abs(pos.getY(i)-y)<1e-4 && pos.getX(i)>20).map(i=>pos.getX(i));
 for (const retreat of [4.4,.15,0,.20,4.4]) {
  for(const m of contacts.values()) m.userData.followHead(retreat,true);
  close(Math.min(...section(13.7)),21.501,.001,'ribbon tangent to capstan');
  close(Math.max(...section(-10.3)),Math.min(22.42,22.1+retreat),.001,'head approach');
  const front=20.9+contacts.get('pressure_pad').position.x;
  close(Math.min(...section(-10.3)),front,.001,'felt backing');
  const spring=contacts.get('pad_spring').geometry.attributes.position;
  let face=-Infinity;
  for(let i=0;i<spring.count;++i) if(Math.abs(spring.getY(i)+10.3)<.01) face=Math.max(face,spring.getX(i));
  close(face,front-1.05,.001,'spring behind the felt');
 }
}

// Inspect the installed, moving surfaces. Endpoint checks alone miss the old
// straight tape span that passed through the middle of the pinch roller.
{
  const {createSampler} = await import('../tools/motion-export.mjs');
  const sim = createSampler({variant:'refined', allGeometry:true, tapePosition:.45});
  const children = id => sim.byId.get(id).group.children;
  const tape = children('MEDIA-002').find(m => m.geometry.morphAttributes.position?.length);
  const indices = tape.geometry.index.array;
  function surface(mesh) {
    const points = Array.from({length:mesh.geometry.attributes.position.count}, () => mesh.position.clone());
    return () => {
      mesh.updateWorldMatrix(true, false);
      points.forEach((v,i) => mesh.getVertexPosition(i,v).applyMatrix4(mesh.matrixWorld));
      return points;
    };
  }
  const strip = surface(tape), rubber = surface(children('BAY-061')[0]), shaft = surface(children('BAY-052')[0]);
  const cross = (a,b,p) => (b.x-a.x)*(p.y-a.y) - (b.y-a.y)*(p.x-a.x);
  // Each cylinder spans the full tape width. Its projected convex hull
  // includes the contact flat in its current orientation, even during spin.
  function profile(points) {
    const sorted = points.slice().sort((a,b) => a.x-b.x || a.y-b.y);
    function chain(list) {
      const h = [];
      for (const p of list) {
        while (h.length >= 2 && cross(h.at(-2),h.at(-1),p) <= 0) h.pop();
        h.push(p);
      }
      h.pop();
      return h;
    }
    return chain(sorted).concat(chain(sorted.reverse()));
  }
  // Separating axes of both polygons. Negative means overlap in mm. A
  // vertical ribbon triangle projects to a segment and tests both normals.
  function separation(poly, other) {
    let best = -Infinity;
    for (let i=0; i<poly.length; ++i) {
      const a = poly[i], b = poly[(i+1)%poly.length], n = Math.hypot(b.x-a.x,b.y-a.y);
      if (n < 1e-9) continue;
      let distance = Infinity;
      for (const v of other) distance = Math.min(distance, -cross(a,b,v));
      best = Math.max(best, distance/n);
    }
    return best;
  }
  const gap = (a,b) => Math.max(separation(a,b), separation(b,a));
  const min = (vs,k) => Math.min(...vs.map(v=>v[k])), max = (vs,k) => Math.max(...vs.map(v=>v[k]));
  function clearance(points, ribbon) {
    assert.ok(min(points,'z') < min(ribbon,'z') && max(points,'z') > max(ribbon,'z'), 'tape off the working face');
    const h = profile(points), low = min(h,'y')-.1, high = max(h,'y')+.1;
    let closest = Infinity;
    for (let i=0; i<indices.length; i+=3) {
      const a=ribbon[indices[i]], b=ribbon[indices[i+1]], c=ribbon[indices[i+2]];
      if (Math.max(a.y,b.y,c.y)<low || Math.min(a.y,b.y,c.y)>high) continue;
      closest = Math.min(closest, gap(h, cross(a,b,c)<0 ? [a,c,b] : [a,b,c]));
    }
    return closest;
  }
  const phases = new Set();
  let minRubber=Infinity, minShaft=Infinity, oldGap;
  function inspect(held=false) {
    const t=strip(), r=rubber(), s=shaft();
    const roller=clearance(r,t), capstan=clearance(s,t);
    minRubber=Math.min(minRubber,roller);
    minShaft=Math.min(minShaft,capstan);
    if (held) {
      phases.add(r[0].x.toFixed(3));
      assert.ok(roller<.03 && capstan<.03, 'PLAY lost contact with the tape');
      if (oldGap===undefined) {
        // Negative control: bridge straight from the capstan to the outlet
        // guide using the actual outer tape edges.
        const axisY=(min(s,'y')+max(s,'y'))/2, beyond=max(r,'y')+.5;
        const outer = vs => vs.reduce((a,b)=>a.x>b.x?a:b);
        const a=outer(t.filter(p=>Math.abs(p.y-axisY)<.02)), b=outer(t.filter(p=>p.y>beyond));
        oldGap=gap(profile(r),[a,b]);
        assert.ok(oldGap<-.45,'old straight tape span escaped the collision check');
      }
    }
    return roller;
  }
  assert.ok(inspect()>1, 'roller already engaged in STOP');
  sim.command('play');
  for (let i=0;i<60;++i) { sim.tick(1/240); inspect(); }
  for (let i=0;i<30;++i) { sim.tick(1/37); inspect(true); }
  assert.ok(phases.size>20,'roller never turned through the contact patch');
  sim.command('stop');
  for (let i=0;i<120;++i) { sim.tick(1/180); inspect(); }
  assert.ok(inspect()>1,'roller did not release the tape');
  console.log('Tape surface checks: 212 poses,',phases.size,'roller phases. Smallest separations (mm):',
    {roller:minRubber,capstan:minShaft,straightSpanControl:oldGap});
  // Allow 0.1 micrometre for floating-point transforms of packed vertices.
  assert.ok(minRubber>=-.0001,'tape enters the pinch roller by '+(-minRubber)+' mm');
  assert.ok(minShaft>=-.0001,'tape enters the capstan by '+(-minShaft)+' mm');
}
