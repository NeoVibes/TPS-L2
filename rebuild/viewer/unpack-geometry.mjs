import * as T from "three";
import {fitScrew} from "./service-screws.mjs";

// Shape keys blend on the GPU as relative morph targets, so a frame only sets their weights (app-core.mjs). Each key
// also carries its change in computed normals. The native springs and packs take computed normals at rest too, as
// the CPU blend used to leave them; the generated cassette keeps its own. Bounds are the resting shape's: three.js
// would widen them to every key at full strength, which moves Focus part; keyed meshes are never culled instead.
function setShapeKeys(g, positions, deformation, raw, computedNormals) {
  const targets = deformation.targets.map((t) => {
    if (t.encoding !== "float32") throw Error("Unsupported native shape encoding");
    const key = new Float32Array(raw, ...t.positions);
    return { ...t, positions: key };
  });
  g.userData.nativeDeformation = { ...deformation, targets };
  g.morphTargetsRelative = true;
  g.morphAttributes.position = targets.map((t) => new T.BufferAttribute(t.positions, 3));
  const keyed = new T.BufferGeometry();
  keyed.setIndex(g.index);
  const normalsOf = (p) => { keyed.setAttribute("position", new T.BufferAttribute(p, 3)); keyed.computeVertexNormals(); return keyed.attributes.normal.array.slice(); };
  const base = normalsOf(positions);
  if (computedNormals) g.setAttribute("normal", new T.BufferAttribute(base, 3));
  g.morphAttributes.normal = targets.map((t) => {
    const n = normalsOf(Float32Array.from(positions, (v, j) => v + t.positions[j]));
    return new T.BufferAttribute(Float32Array.from(n, (v, j) => v - base[j]), 3);
  });
  const keys = g.morphAttributes;
  g.morphAttributes = {}; g.computeBoundingSphere(); g.computeBoundingBox(); g.morphAttributes = keys;
}

// A package has either native quantized chunks or the generated cassette.
export function unpackGeometry(p, mesh, raw, fitBelt, detailed = false) {
  const g = new T.BufferGeometry();
  if (detailed) {
    g.setAttribute("position", new T.BufferAttribute(new Float32Array(raw, ...mesh.p), 3));
    g.setAttribute("normal", new T.BufferAttribute(new Float32Array(raw, ...mesh.n), 3));
    g.setIndex(new T.BufferAttribute(new Uint32Array(raw, ...mesh.i), 1));
    g.computeBoundingSphere();
    if (mesh.deformation) setShapeKeys(g, g.attributes.position.array, mesh.deformation, raw, false);   // tape packs and ribbon
    return g;
  }
  const source = new Uint16Array(raw, ...mesh.p), positions = new Float32Array(source.length);
  for (let j = 0; j < source.length; j++) positions[j] = source[j] * mesh.pscale[j % 3] + mesh.pmin[j % 3];
  g.setAttribute("position", new T.BufferAttribute(positions, 3));
  g.setAttribute("normal", new T.BufferAttribute(new Int16Array(raw, ...mesh.n), 3, true));
  g.setIndex(new T.BufferAttribute(mesh.indexType === "u16" ? new Uint16Array(raw, ...mesh.i) : new Uint32Array(raw, ...mesh.i), 1));
  if (mesh.beltS) g.setAttribute("beltS", new T.BufferAttribute(new Float32Array(raw, ...mesh.beltS), 1));
  fitBelt?.(p.data.id,g);
  fitScrew(p,g);
  g.computeBoundingSphere();
  if (mesh.articulation) {
    // Packing keeps assembled STOP points for measurement. Animate children
    // in the local coordinates of the native object, about their own axes.
    g.userData.nativeArticulation = mesh.articulation;
    if (mesh.articulation.rest) g.applyMatrix4(new T.Matrix4().fromArray(mesh.articulation.rest).invert());
  }
  if (mesh.deformation) setShapeKeys(g, positions, mesh.deformation, raw, true);
  return g;
}
