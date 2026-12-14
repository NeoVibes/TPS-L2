// Derive connectivity from surfaces. One mesh may contain both sides of a switch,
// the two leads of a component, or separate copper islands under a single mask.
import {Matrix4, Quaternion, Vector3} from 'three';
import {tri, tree, pair, overlaps} from './wiring_geometry.mjs';
const V = (...args) => new Vector3(...args);
export function groups() {
  const parent = new Map();
  function root(a) {
    if (!parent.has(a)) parent.set(a, a);
    let x = a;
    while (parent.get(x) !== x) x = parent.get(x);
    parent.set(a, x);
    return x;
  }
  return {root, join(a,b) { parent.set(root(b), root(a)); }};
}

// Geometry in the export uses the viewer frame. Recover connected surfaces
// across duplicate shading vertices, then check for contact between shells.
function shells(chunk, positions, indices, pose) {
  const vertices = [], at = new Map(), set = groups();
  for (let i = 0; i < positions.length; i += 3) {
    const xyz = [0,1,2].map(axis => {
      const j = i + axis;
      let x = chunk.pscale ? positions[j] * chunk.pscale[axis] + chunk.pmin[axis] : positions[j];
      for (const target of chunk.deformation?.targets || []) {
        const curve = target.controlCurve;
        const w = curve?.channel === 'cells' ? curve.samples[Number(pose.value)].weight :
          target.plug?.state === pose.plug ? target.plug.samples.at(-1).weight : target.weights[pose.mode];
        x += target.positions[j] * (w - target.initial);
      }
      return x;
    });
    const key = xyz.join(',');
    if (!at.has(key)) at.set(key, V(...xyz).applyMatrix4(pose.matrix));
    vertices.push(at.get(key));
  }
  const surfaces = new Map();
  for (let i = 0; i < indices.length; i += 3) {
    const a = vertices[indices[i]];
    set.join(a,vertices[indices[i+1]]);
    set.join(a,vertices[indices[i+2]]);
  }
  for (let i = 0; i < indices.length; i += 3) {
    const a = vertices[indices[i]], key = set.root(a);
    if (!surfaces.has(key)) surfaces.set(key, []);
    surfaces.get(key).push(tri([a, vertices[indices[i+1]], vertices[indices[i+2]]]));
  }
  return [...surfaces.values()].map(tree);
}

function states(id) {
  if (/^(WIR-PB-01|BAY-060|SWT-00[2-5])$/.test(id)) return ['mode',['stop','play','ff','rew']];
  if (/^JCK-(35|36)$|^AC31-01[12]$/.test(id)) return ['dc', id.startsWith('AC') ? ['DC IN'] : ['out','DC IN']];
  if (/^JCK-2[1-4]$|^MDR-025$/.test(id)) return ['hp', id.startsWith('MDR') ? ['A','B'] : ['out','A','B']];
  if (/^TNE-02[12]$/.test(id)) return ['tone',[0,1]];
  if (/^HLT-03[12]$/.test(id)) return ['hotline',[0,1]];
  if (/^BAT-01[01]$/.test(id)) return ['cells',[false,true]];
  if (id.startsWith('AA-')) return ['cells',[true]];
  return ['fixed',[true]];
}
const circuit = /^(MB-\d01|MB-[12]02|SB-001|JB-001|BAY-060|EXT-061|VOL-0[012]\d|IC-601|MTR-03[123]|MIC-00[567]|BAT-0[12]\d|SWT-00[2-5]|TNE-0[23]\d|HLT-0[13]\d|JCK-(1[123]|2[1-4]|3[56])|MDR-025|AC31-01[12]|(?:WIR|RES|CAP|TR|THP|DIO|SVR|AA)-.+)$/;
const conductor = /tinned|tin |solder|copper|brass|plated|plating|phosphor|steel|bronze|terminal|metal|nickel|deposited collector/i;

export function contactGraph({model,raw,parts,tag}) {
  const nodes = [], edges = [];
  const packed = tag === 'model-packed';
  function array(Type,[start,length]) { return new Type(raw.buffer,raw.byteOffset+start,length); }
  for (const [id,p] of parts) {
    if (!circuit.test(id)) continue;
    const [axis,values] = states(id);
    for (const value of values) {
      const mode = axis === 'mode' ? value : 'stop', plug = axis === 'dc' || axis === 'hp' ? value : 'out';
      const [t,q,s] = p.plugPoses?.[plug]?.[1] ?? p.poses[mode], point = V(...t);
      const track = model.controls[axis]?.parts[id];
      if (track) point.add(V(...track.samples.find(i=>i.value===value).position).sub(V(...track.restPosition)));
      const matrix = new Matrix4().compose(point,new Quaternion(...q),V(...s));
      for (const c of p.meshes) {
        const mat = model.materials[c.m].name;
        if (!conductor.test(mat) || /solder mask|insulat|moulding|satin black/i.test(mat)) continue;
        const pos = array(packed ? Uint16Array : Float32Array, c.p);
        const ix = array(packed && c.indexType === 'u16' ? Uint16Array : Uint32Array, c.i);
        for (const mesh of shells(c,pos,ix,{mode,plug,matrix,value})) {
          const node = {id,land:c.wireLand,mat,axis,value,mesh,neighbors:[]};
          for (const prev of nodes) {
            if (axis === prev.axis && value !== prev.value) continue;
            if (!overlaps(mesh.box,prev.mesh.box) || !pair(mesh,prev.mesh)) continue;
            edges.push([prev,node]);
            prev.neighbors.push(node);
            node.neighbors.push(prev);
          }
          nodes.push(node);
        }
      }
    }
  }
  return {nodes, edges};
}
