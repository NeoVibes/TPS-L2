// The wiring map, from the terminals and the built model: node tools/wiring-map.mjs writes edit/wiring-map.csv.
// Run it after a build whenever a wire, a board or a terminal has changed. tests/test_terminal_ports.mjs fails while the map is out of date.
import assert from 'node:assert/strict';
import {readFileSync, writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {gunzipSync} from 'node:zlib';
import {Matrix4, Quaternion, Vector3} from 'three';
import {TERMINAL_PORTS} from './integrity.mjs';

const at = file => new URL('../' + file, import.meta.url);
export const WIRING_MAP = '../edit/wiring-map.csv';
export const readPorts = () => JSON.parse(readFileSync(at(TERMINAL_PORTS), 'utf8'));
export const wireName = ({wire, core}) => core ? wire + ' ' + core : wire;
export const stopMatrix = part => new Matrix4().compose(new Vector3(...part.poses.stop[0]), new Quaternion(...part.poses.stop[1]), new Vector3(...part.poses.stop[2]));

/** The mesh that carries the current in one wire or core. */
export function conductor(model, {wire, core}) {
  const part = model.parts.find(p => p.id === wire);
  const land = wire === 'MB-001' ? 'Main board link • ' + core : wire === 'SB-001' ? 'Servo PCB • ' + core :
    core === 'board jumper' ? `D901 ${wire === 'WIR-901' ? 'yellow' : 'blue'} board jumper core` : `${wire} ${core ? core + ' ' : ''}continuous conductor`;
  const found = part.meshes.filter(m => m.wireLand === land || !core && model.materials[m.m].name === 'Harness • continuous copper');
  assert.equal(found.length, 1, wireName({wire, core}) + ' must have one conductor');
  return {part, mesh: found[0]};
}

/** The centreline of a conductor in STOP: the middle of each ring of its tube, from the end nearest `start`. */
export function centreline(model, raw, row, start) {
  const {part, mesh} = conductor(model, row), matrix = stopMatrix(part), name = wireName(row);
  const xyz = new Float32Array(raw.buffer, raw.byteOffset + mesh.p[0], mesh.p[1]), Index = mesh.indexType === 'u16' ? Uint16Array : Uint32Array;
  const triangles = new Index(raw.buffer, raw.byteOffset + mesh.i[0], mesh.i[1]);
  const points = Array.from({length: xyz.length / 3}, (_, i) => new Vector3().fromArray(xyz, i * 3).applyMatrix4(matrix));
  const joined = points.map(() => new Set());
  for (let i = 0; i < triangles.length; i += 3) for (let j = 0; j < 3; j++) {
    const a = triangles[i + j], b = triangles[i + (j + 1) % 3];
    joined[a].add(b); joined[b].add(a);
  }
  const grow = seeds => { const set = new Set(seeds); for (const i of set) for (const j of joined[i]) set.add(j); return set; };
  const middle = set => [...set].reduce((sum, i) => sum.add(points[i]), new Vector3()).divideScalar(set.size);
  const seen = new Set(), pieces = [];
  for (let i = 0; i < points.length; i++) if (!seen.has(i)) { const piece = grow([i]); for (const j of piece) seen.add(j); pieces.push(piece); }
  const [tube, ...caps] = pieces.sort((a, b) => b.size - a.size);
  assert(caps.length === 2 && caps[0].size === caps[1].size, name + ' must be one tube with two flat ends');
  if (middle(caps[0]).distanceTo(start) > middle(caps[1]).distanceTo(start)) caps.reverse();
  const rim = [...caps[0]].map(i => points[i]), done = new Set([...tube].filter(i => rim.some(p => p.equals(points[i]))));
  const line = [];
  for (let ring = new Set(done); ring.size;) {
    assert.equal(ring.size, caps[0].size, name + ' must be made of equal rings');
    line.push(middle(ring));
    const next = new Set();
    for (const i of ring) for (const j of joined[i]) if (!done.has(j)) { done.add(j); next.add(j); }
    ring = next;
  }
  assert(done.size === tube.size && line.at(-1).distanceTo(middle(caps[1])) < 1e-5, name + ' must run from end to end');
  return line;
}

/** Every wire with its ends in the model and its measured route. */
export function wiring(ports, model, raw) {
  return ports.wires.map(row => {
    const ends = row.ends.map(end => {
      const part = model.parts.find(p => p.id === end.part);
      assert(part, end.id + ' names a missing part');
      return new Vector3(...end.at).applyMatrix4(stopMatrix(part));
    });
    const line = centreline(model, raw, row, ends[0]);
    return {row, ends, line, length: line.slice(1).reduce((sum, p, i) => sum + p.distanceTo(line[i]), 0)};
  });
}

const HEAD = 'wire_id,core_or_drain,terminal_a,terminal_b,first_mesh_center_xyz_mm,last_mesh_center_xyz_mm,model_path_length_mm,median_model_jacket_od_mm,jacket_note,evidence_limit,port_a,port_b,net';
// Blender's axes: its y is the viewer's -z, its z the viewer's y.
const blender = p => [p.x, -p.z, p.y].map(v => (Math.round(v * 1000) / 1000 + 0).toFixed(3)).join(' ');
export const mapText = (ports, routes) => [HEAD, ...routes.map(({row, ends, length}) => [row.wire, row.core ?? 'single', ...row.ends.map(e => e.part + ' / ' + e.land), ...ends.map(blender), length.toFixed(2),
  row.jacket_mm?.toFixed(3) ?? '', row.jacket_note ?? '', row.limit ?? ports.limit, ...row.ends.map(e => e.id), row.net].join(','))].join('\n') + '\n';

/** The full export the build leaves in build/exports. */
export const readModel = () => ({model: JSON.parse(readFileSync(at('build/exports/model.json'), 'utf8')), raw: gunzipSync(readFileSync(at('build/exports/model.bin.gz')))});

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const ports = readPorts(), {model, raw} = readModel();
  writeFileSync(at(WIRING_MAP), mapText(ports, wiring(ports, model, raw)));
  console.log('Wrote edit/wiring-map.csv: ' + ports.wires.length + ' wires');
}
