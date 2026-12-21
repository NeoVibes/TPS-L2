// Loading the geometry files and turning them into meshes: the three groups of parts, and the
// detailed cassette that can stand in for the original one.
// It owns what has been loaded and the meshes it made. It is told what to do afterwards through
// onLoaded(name), onVariant() and onFailure(error); it does not reach into the rest of the viewer.
import * as T from "three";
import {makeCassetteMaterial, applyCassetteUV} from "./cassette-materials.mjs";
import {installContact} from "./tape-contact.mjs";
import {installTapePath} from "./tape-path.mjs";
import {hasDriveSurface, makeDriveMaterial} from "./drive-materials.mjs";
import {applyBayFinish} from "./bay-finish.mjs";
import {mergeOwnerGeometries} from "./owner-geometry.mjs";
import {applyScrewFinish} from "./service-screws.mjs";
import {unpackGeometry} from "./unpack-geometry.mjs";
import {createLoader} from "./loading.mjs";

const VARIANT_TEXT = { refined: "Detailed cassette · generated clear shell, spools and tape path", original: "Original cassette · plain shell and hubs from the Blender file" };

export function createPackages({ $, state, parts, stage, metrics, motionCueEnabled, onLoaded, onVariant, onFailure }) {
  const loaded = new Set(), promises = new Map(), draws = [];   // names loaded; loads in progress; every mesh made
  let queue = Promise.resolve(), loader = null, files = {};

  /** Says which geometry files exist. Called once, when the part list has been read. */
  function open(table) {
    files = table;
    loader = createLoader({ packages: table }, (text) => {
      if (state.graphicsUnavailable) return;
      $("loadingText").textContent = text;
      $("packageStatus").textContent = text;
      $("packageStatus").hidden = false;   // shown only while something is loading
    });
  }

  /** Loads one group of parts (exterior, mechanism, electronics) unless it is loaded or loading already. */
  async function ensure(name) {
    if (state.graphicsUnavailable) return;
    if (loaded.has(name)) return;
    if (promises.has(name)) return promises.get(name);
    const job = queue.catch(() => {
    }).then(async () => {
      if (state.graphicsUnavailable) return;
      const raw = await loader.load(name), { materials } = stage;
      if (state.graphicsUnavailable) return;
      for (const p of parts.filter((p2) => p2.data.package === name)) {
        const chunks = [];
        for (const mesh of p.data.meshes) {
          const g = unpackGeometry(p, mesh, raw, stage.fitBelt);
          chunks.push({ geometry: g, materialIndex: mesh.m, ownerId: p.data.id, variant: mesh.versions?.join("+"), versions: mesh.versions });   // lettering of different exterior versions is never merged
        }
        const merged = mergeOwnerGeometries(chunks, materials), retained = new Set(merged.map((c) => c.geometry));
        for (const c of chunks) if (!retained.has(c.geometry)) c.geometry.dispose();
        for (const c of merged) {
          const m = new T.Mesh(c.geometry, materials[c.materialIndex]);
          if (/^(?:FWD|DRV|CLT|FRL|CAM|MEC|MTR|BLT|THR|HDC|RLC|FCL|FCR|LVB|LCK|SWT|STF|JNT|STP|BAY)-/.test(p.data.id)) {
            m.castShadow = !m.material.transparent;
            m.receiveShadow = true;
          }
          if (p.data.id === "BAY-010" || p.data.id === "BAY-011") applyBayFinish(m, p.data);
          m.userData = { part: p, materialIndex: c.materialIndex, variant: "original", versions: c.versions };
          if (c.geometry.morphAttributes.position) m.frustumCulled = false;   // a spring's keys can move it outside its resting bounds
          if (hasDriveSurface(p.data)) {
            p.cueTravel ??= { value: 0 };
            p.cueExposure ??= { value: 0 };
            m.userData.cueMaterials = [false, true].map((highlight) => makeDriveMaterial(materials[c.materialIndex], p.data, { highlight, enabled: motionCueEnabled, travel: p.cueTravel, exposure: p.cueExposure }));
            m.material = m.userData.cueMaterials[0];
          }
          const spec = c.geometry.userData.nativeArticulation;
          if (spec?.childKey) m.userData.childKey = spec.childKey;
          if (spec?.kind === 'reelFace' && spec.childKey === 'index') {
            const selected = m.material.clone();
            selected.color.setHex(0x80512d);
            m.userData.cueMaterials = [m.material, selected];
          }
          applyScrewFinish(p,m);
          p.group.add(m);
          draws.push(m);
        }
        p.loaded = true;
      }
      loaded.add(name);
      $("packageStatus").hidden = true;
      onLoaded(name);
    });
    queue = job;
    promises.set(name, job);
    job.catch((err) => {
      promises.delete(name);
      metrics.packageErrors.push(String(err));
      if (state.graphicsUnavailable) return;
      onFailure(err);
    });
    return job;
  }

  /** Loads the detailed cassette. */
  async function ensureCassette() {
    if (state.graphicsUnavailable) return;
    if (loaded.has("cassette")) return;
    if (promises.has("cassette")) return promises.get("cassette");
    const job = loader.load("cassette").then((raw) => {
      if (state.graphicsUnavailable) return;
      const { model, materials, highlightMaterials } = stage, alt = model.alternatives.cassette, offset = materials.length;
      for (const spec of alt.materials) {
        const material = makeCassetteMaterial(spec);
        materials.push(material);
        const h = material.clone();
        h.emissive.setRGB(0.045, 0.025, 3e-3);
        highlightMaterials.push(h);
      }
      for (const data of alt.parts) {
        const p = parts.find((p2) => p2.data.id === data.id);
        for (const mesh of data.meshes) {
          const g = unpackGeometry(p, mesh, raw, null, true);
          applyCassetteUV(g, alt.materials[mesh.m], p.data.poses.stop);
          const m = new T.Mesh(g, materials[offset + mesh.m]);
          if (g.morphAttributes.position) m.frustumCulled = false;
          m.castShadow = (alt.materials[mesh.m].transmission || 0) === 0 && (alt.materials[mesh.m].alpha ?? 1) >= 0.99;
          m.receiveShadow = true;
          m.userData = { part: p, materialIndex: offset + mesh.m, variant: "refined", semantic: alt.materials[mesh.m].semantic };
          installContact(m, mesh);
          installTapePath(m, mesh, p.data.poses.stop);
          p.group.add(m);
          draws.push(m);
        }
      }
      loaded.add("cassette");
      $("packageStatus").hidden = true;
      $("cassetteVariantStatus").textContent = VARIANT_TEXT[state.cassetteVariant];
      onLoaded("cassette");
    }).catch((err) => {
      promises.delete("cassette");
      $("packageStatus").hidden = true;
      $("cassetteVariantStatus").textContent = "Refinement unavailable; original geometry shown. Change the selection to retry.";
      metrics.packageErrors.push(String(err));
      if (state.graphicsUnavailable) return;
      throw err;
    });
    promises.set("cassette", job);
    return job;
  }

  /** Shows the detailed ("refined") or the original cassette. */
  function setCassetteVariant(value) {
    state.cassetteVariant = value;
    $("cassetteVariantStatus").textContent = VARIANT_TEXT[value];
    if (value === "refined") ensureCassette().catch(() => {
    });
    onVariant();
  }

  const ensureAll = () => Promise.allSettled([ensure("mechanism"), ensure("electronics")]);

  return { open, ensure, ensureCassette, ensureAll, setCassetteVariant, loaded, draws,
    // An optional cassette can be deferred indefinitely while the original remains usable.
    get loadingGeometry() { return ["mechanism","electronics"].some(name=>promises.has(name) && !loaded.has(name)); },
    get files() { return files; } };
}
