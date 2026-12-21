// A fragment carries only the public inspection state. Keep the source page, media,
// playback state, appearance and device preferences out of the payload.
import {copyTarget} from "./part-information.mjs";
import {SIDE_SECONDS} from "./tape.mjs";

export const demonstrations = {
  exploded: {view:"exploded"},
  bench: {bench:true},
  "tape-path": {transport:true, tapeSide:true},
  // Leave 0.24 s of tape. Start one 40° pitch farther around the cam so the
  // stalled rack can use the 320° entry after normal or reduced run-up.
  autostop: {transport:true, tapeSide:false, speed:.25, position:1 - .24/SIDE_SECONDS, phase:4.15 + 2*Math.PI/9}
};

export function viewFragment(state, {camera,orbit}) {
  const view = {
    v:1, view:state.view, position:camera.position.toArray(), target:orbit.target.toArray(),
    up:camera.up.toArray(), projection:state.projection, zoom:camera.zoom,
    extent:camera.isOrthographicCamera ? camera.top : null,
    exterior:state.exterior, opacity:state.shellOpacity, cassette:state.cassetteVariant,
    context:state.contextKey || null, part:state.selected?.data.id || null,
    isolate:Boolean(state.isolate), accessories:Boolean(state.accessories),
    spread:Math.max(state.explode,state.radial)
  };
  if (view.context === "transport") for (const k of ["tapeSide","driveClose","boardsFitted"]) view[k] = Boolean(state[k]);
  return "#view=" + encodeURIComponent(JSON.stringify(view));
}

export function shareAddress(fragment, page, offline) {
  if (offline || copyTarget("",page).kind === "id") return fragment;
  const url = new URL(page.origin);
  url.pathname = page.pathname;
  return url.href + fragment;
}

const between = (x, min, max) => Number.isFinite(x) && x >= min && x <= max;
const vector = v => Array.isArray(v) && v.length === 3 && v.every(n => between(n,-24000,24000));
export function readView(raw, model) {
  if (!raw || raw.length > 1600) return null;
  let v;
  try { v = JSON.parse(raw); } catch { return null; }
  if (v?.v !== 1 || !["assembled","service","catalog","exploded"].includes(v.view) ||
      !["original","refined"].includes(v.cassette) || !model.exterior.versions.includes(v.exterior) ||
      !Number.isInteger(v.opacity) || !between(v.opacity,0,100) || !between(v.spread,0,1) ||
      Boolean(v.spread) !== ["catalog","exploded"].includes(v.view) ||
      (v.part !== null && !model.parts.some(p=>p.id === v.part)) ||
      (v.context !== null && (v.view !== "assembled" || typeof v.context !== "string" ||
        (v.context !== "transport" && !Object.hasOwn(model.inspectionContexts,v.context)))) ||
      (v.isolate && !v.part)) return null;
  const flags = ["isolate","accessories"];
  if (v.context === "transport") flags.push("tapeSide","driveClose","boardsFitted");
  const allowed = new Set(["v","view","position","target","up","projection","zoom","extent",
    "exterior","opacity","cassette","context","part","spread",...flags]);
  if (Object.keys(v).some(k=>!allowed.has(k)) || flags.some(k=>typeof v[k] !== "boolean")) return null;
  if (![v.position,v.target,v.up].every(vector) || Math.abs(Math.hypot(...v.up)-1)>1e-6) return null;
  const offset = v.position.map((n,i)=>n-v.target[i]), radius = Math.hypot(...offset);
  if (!between(radius,5.99999,12000.00001) ||
      Math.abs(offset.reduce((dot,n,i)=>dot+n*v.up[i],0)/radius) >= 1-1e-14) return null;
  if (v.projection === "orthographic") {
    if (!between(v.zoom,.00049,2001) || !between(v.extent,1,3500) ||
        !between(v.extent/(v.zoom*Math.tan(16*Math.PI/180)),5.99999,12000.00001)) return null;
  } else if (v.projection !== "perspective" || v.zoom !== 1 || v.extent !== null) return null;
  return v;
}
