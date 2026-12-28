// edit/terminal-ports.json against the built model: every wire ends where its terminal is, in every key position, and touches
// the land it names; the nets agree with the reference; the bench's solder sits on its joint; the wiring map is up to date.
import './test_setup.mjs';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Matrix4, Quaternion, Triangle, Vector3} from 'three';
import {json, openModel, pair} from './wiring_geometry.mjs';
import {WIRING_MAP, conductor, mapText, readPorts, wireName, wiring} from '../tools/wiring-map.mjs';
import {POWER_TIN} from '../viewer/service-solder.mjs';

const {model, raw, parts, get} = openModel(false), {terminals} = json('tests/reference/electrical-nets.json');
const ports = readPorts(), routes = wiring(ports, model, raw), BOARDS = ['MB-001', 'SB-001', 'JB-001'], CLOSE = .002;
const V = xyz => new Vector3(...xyz), flat = t => t.ts || [...flat(t.l), ...flat(t.r)];
const inPose = (part, pose) => { const [p, q, s] = parts.get(part).poses[pose]; return new Matrix4().compose(V(p), new Quaternion(...q), V(s)); };
const nearest = (point, tris) => tris.reduce((best, t) => {
  const q = new Triangle(...t.pts).closestPointToPoint(point, new Vector3()), d = q.distanceTo(point);
  return d < best.d ? {d, q} : best;   // a triangle squeezed to a line gives no number
}, {d: Infinity});
const reach = (tris, axis) => tris.reduce((m, t) => t.pts.reduce((n, p) => Math.max(n, p.dot(axis)), m), -Infinity), highest = (mesh, axis) => reach(flat(mesh), axis);
const slabs = new Map(BOARDS.map(id => [id, null]));
const surface = (part, wanted) => { const tris = []; for (const c of parts.get(part).meshes) { const material = model.materials[c.m].name; if (wanted(c, material)) tris.push(...flat(get(part, c.wireLand ?? null, material))); } return tris; };
const solderOf = end => end.shared ? get(end.part, '', 'tin') : get(end.part, end.land);

/** What is wrong with a list of terminals, as sentences. */
function problems(list) {
  const found = [], seen = new Set();
  list.wires.forEach((row, r) => {
    const {line} = routes[r], metal = row.core ? get(row.wire, conductor(model, row).mesh.wireLand) : get(row.wire, '', '', 'stop', null, null, true);
    row.ends.forEach((end, e) => {
      const say = text => found.push(end.id + ' ' + text), stop = inPose(end.part, 'stop'), place = V(end.at).applyMatrix4(stop), normal = V(end.normal);
      if (seen.has(end.id)) say('is used twice');
      seen.add(end.id);
      if (!end.id.startsWith(wireName(row).replaceAll(' ', '-') + '@' + end.part)) say('does not name its wire and part');
      const named = parts.get(end.part).meshes.some(c => c.wireLand === end.land);
      if (named === !!end.shared) say(named ? 'has a land of its own' : 'names a land the part does not have');
      if (place.distanceTo(line.at(e ? -1 : 0)) > CLOSE) say('is not where the wire ends');
      if (!pair(metal, solderOf(end))) say('does not touch its solder');
      for (const pose of ['play', 'ff', 'rew']) {
        const there = V(end.at).applyMatrix4(inPose(end.part, pose));
        if (place.distanceTo(there) > CLOSE && nearest(there, flat(get(row.wire, conductor(model, row).mesh.wireLand ?? null, '', pose))).d > .02) say('comes off in ' + pose.toUpperCase());
      }
      const net = terminals[end.land] ?? terminals[end.part];
      if (net && net !== row.net) say('is on ' + net + ', not ' + row.net);
      if (Math.abs(normal.length() - 1) > .001) say('needs a direction of length 1');
      normal.transformDirection(stop);
      if (BOARDS.includes(end.part)) {
        if (!slabs.get(end.part)) slabs.set(end.part, surface(end.part, (c, material) => !c.wireLand && /phenolic|solder mask/.test(material)));
        const board = slabs.get(end.part), top = reach(board, normal), middle = (top - reach(board, normal.clone().negate())) / 2;
        if (highest(solderOf(end), normal) < top) say('points away from its solder');
        else if ((place.dot(normal) < top ? 'hole' : 'surface') !== end.mount) say('is not on the ' + end.mount);
        if (end.joint) {
          const foot = V(end.joint.top).applyMatrix4(stop).dot(normal) - end.joint.height;
          if (foot < top || foot > top + .11 || foot < middle) say('has its solder bead off the board');
          if (Math.abs(highest(solderOf(end), normal) - foot - end.joint.height) > .005) say('has the wrong bead height');
        }
      } else {
        // Out of the part: 0.6 mm that way there is no bare metal within 0.3 mm. The iron comes from the same side.
        const body = surface(end.part, (c, material) => c.wireLand !== end.land && !/tin solder|joints/.test(material));
        if (nearest(place.clone().addScaledVector(normal, .6), body).d < .3) say('points into its part');
        if (end.joint && V(end.joint.approach).dot(V(end.normal)) < 0) say('is soldered from behind');
        if (end.joint && nearest(V(end.joint.top).applyMatrix4(stop), flat(solderOf(end))).d > .11) say('has its solder bead off the joint');
      }
    });
  });
  return found;
}

const ends = ports.wires.flatMap(w => w.ends), joints = ends.filter(e => e.joint);
assert.equal(ports.wires.length, 42); assert.equal(ends.length, 84); assert.equal(joints.length, 27);
assert.deepEqual(joints.map(e => e.joint.step).sort((a, b) => a - b), joints.map((_, i) => i + 1), 'one bench step for each joint');
assert.equal(model.materials[POWER_TIN].name, 'Power terminations • tin solder estimate');
assert.deepEqual(problems(ports), []);
assert(readFileSync(new URL('../' + WIRING_MAP, import.meta.url), 'utf8') === mapText(ports, routes), 'edit/wiring-map.csv is out of date: run node tools/wiring-map.mjs');

// The check itself: each of these mistakes must be found.
const plant = change => { const copy = structuredClone(ports); change(copy.wires.find(w => w.wire === 'WIR-PWR-08'), copy.wires.find(w => w.wire === 'WIR-MIC-01')); return problems(copy).join('; '); };
assert.match(plant(w => { w.ends[0].normal = [0, 0, 1]; }), /WIR-PWR-08@SB-001 points away/);
assert.match(plant((_, w) => { w.ends[0].normal = [1, 0, 0]; }), /WIR-MIC-01@MIC-005 points into/);
assert.match(plant(w => { w.net = 'negative'; }), /is on common, not negative/);
assert.match(plant(w => { w.ends[1].at[0] += .01; }), /WIR-PWR-08@MB-001 is not where the wire ends/);
assert.match(plant(w => { w.ends[1].land = 'New main wire solder WIR-PWR-01'; }), /does not touch its solder/);
assert.match(plant(w => { w.ends[1].joint.height = 1; }), /bead off the board/);
console.log('Terminals:', ends.length, 'wire ends on their lands,', joints.length, 'bench joints, and an up-to-date wiring map');
