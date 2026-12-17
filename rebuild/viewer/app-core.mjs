// The scene and the frame loop: the shared state, the three.js objects, start-up, moving the parts
// each frame, and reset. It also creates the controllers and gives each what it needs:
//
//   packages   loading the geometry files            app-packages.mjs
//   transport  PLAY, FF, REW, the modelled controls  app-transport.mjs
//   cam        camera movement                       app-camera.mjs
//   labels     part and assembly labels              app-labels.mjs
//   views      view switches and page refresh        app-views.mjs
//   inspect    search, selection, part information   app-inspect.mjs
//   tour       the guided tour                       app-tour.mjs
//   masterList the parts list and confirmation       app-master-list.mjs
//
// A controller module imports nothing from here. Where two controllers call each other, the later
// one is reached through a small function such as "() => tour.clear()".
import {sessionDiagnostics} from "./session-diagnostics.mjs";
import config from "../config/model.json" with { type: "json" };
import {ejectTravel, cassetteLift, applyArticulation} from "./eject-motion.mjs";
import * as T from "three";
import {RoomEnvironment} from "three/examples/jsm/environments/RoomEnvironment.js";
import {createLeverSpring,springTravel} from "./spring-motion.mjs";
import {shutoffWeights} from "./shutoff.mjs";
import {createWindMesh} from "./gear-mesh.mjs";
import {beltTravel} from "./drive-motion.mjs";
import {createServiceBench} from "./service-bench.mjs";
import {createRearLinkage} from "./rear-linkage.mjs";
import {fitSecondaryBelt} from "./belt-fit.mjs";
import {createTransmission} from "./transmission.mjs";
import {switchTravel} from "./flywheel.mjs";
import {stepTapePath} from "./tape-path.mjs";
import {beginStroke, playLatchMotion} from "./engagement.mjs";
import {driveFrame, spinIncrement, shutOffStaged} from "./motion-rules.mjs";
import {updateOperationIndicator} from "./operation-indicator.mjs";
import {batterySequence} from "./operating-pose.mjs";
import {createCassetteHandling, OPEN_TOLERANCE} from "./cassette-handling.mjs";
import {createBatteryHandling} from "./battery-handling.mjs";
import {createDoorMotion, applyHingePose} from "./door-motion.mjs";
import {createExplodedLayout} from "./exploded-layout.mjs";
import {deformationWeights} from "./native-deformation.mjs";
import {plugTarget, stepPlug, plugMoving} from "./plug-motion.mjs";
import {CONTROL_BINDINGS, controlVisualOffset} from "./model-controls.mjs";
import {modelData, listData} from "./data.mjs";
import {createLoader, uncheckedFiles} from "./loading.mjs";
import {frameSeconds, frameState, settling} from "./frame-timing.mjs";
import {motorCircuit, createOperatingState, advanceOperating, windEnd, resetOperating, powerSource, updateJack, batteryReleasePosition, autoStopProgress} from "./operating-state.mjs";
import {createAudioEngine} from "./audio.mjs";
import {createTour} from "./app-tour.mjs";
import {createTransport} from "./app-transport.mjs";
import {createViews, syncUnavailable, GRAPHICS_CONTROLS, isCell} from "./app-views.mjs";
import {createInspect, expandVisiblePartBounds} from "./app-inspect.mjs";
import {createPackages} from "./app-packages.mjs";
import {createCamera, ModelOrbitControls, renderPixelRatio} from "./app-camera.mjs";
import {createLabels} from "./app-labels.mjs";
import {createMasterList} from "./app-master-list.mjs";
import {readPreferences, savePreferences} from "./preferences.mjs";
import {createTheme} from "./app-theme.mjs";

const preferences = readPreferences();
export {GRAPHICS_CONTROLS};
export const motionCueEnabled = { value: Number(preferences.motionCues) };
const indicatorMaterials = [];
export const $ = (id) => document.getElementById(id);
const clamp = T.MathUtils.clamp;
export const state = { ...createOperatingState({ audioEnabled: true }), uiMode: "operate", cassetteVariant: "refined", labels: preferences.labels, subsystem: "all", projection: "perspective", section: "off", sectionOffset: 0, view: "assembled", explode: 0, radial: 0, speed: config.viewer.defaultSpeed, paused: false, category: "all", selected: null, isolate: false, tour: -1, accessories: false, ...Object.fromEntries(Object.keys(config.accessories.plugs).map((key) => [key, "out"])) };
// Each accessory's plug as shown (plug-motion.mjs), and which accessory each accessory assembly belongs to.
const plugMotion = Object.fromEntries(Object.keys(config.accessories.plugs).map((key) => [key, { shown: "out", insertion: 1 }]));
const plugOf = Object.fromEntries(Object.entries(config.accessories.plugs).map(([key, plug]) => [plug.assembly, key]));
const family = (p) => p.category;
export let model;
let parts = [];
let batteryRelease = 1;
let transmission, updateRearLinkage, updateLeverSpring, solveWind, resetMesh = true;
let scene;
export let camera;
let renderer;
let rearLight, frontLight, fillLight;
export let orbit;
let raycaster;
let materials = [];
let lastTime = 0;
let loopReady = false, framePending = false;
let displayExplosion = 0;
let displayService = 0;
let displayRadial = 0;
let displayBattery = 0;
let explodedLayout;
export const V = (a) => new T.Vector3().fromArray(a);
const Q = (a) => new T.Quaternion().fromArray(a);
const tempQ = new T.Quaternion();
const tempV = new T.Vector3();
let frameNumber = 0;
let dirty = true;
let settleUntil = 0;
let highlightMaterials = [];
export const metrics = { started: performance.now(), firstExteriorMs: null, frames: [], packageErrors: [], device: navigator.userAgent };
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
export const audio = createAudioEngine({ onStatus: (message) => {
  // Shown beside the model only when it says something the sound choice does not already say.
  $("audioStatus").textContent = typeof message === "string" ? message : message.message;
  $("audioStatus").hidden = ["off", "playing"].includes(message.state) || /^Sound (ready|paused)/.test(message.message);   // the usual states need no words
}, loadMusic: async () => {
  // Only when sound is enabled with the music chosen: the data file is read, checked against the part list and
  // handed to a media element as a Blob address (the page may not fetch anything).
  const entry = modelData().meta.music, bytes = await createLoader({ packages: { music: entry } }).load("music");
  const url = URL.createObjectURL(new Blob([bytes], { type: entry.type }));
  return { url, duration: entry.durationSeconds, title: entry.title, release: () => URL.revokeObjectURL(url) };
} });
// The three.js objects, for the controllers. They are made in init(), and the camera is replaced when the
// projection changes, so controllers read them through this object when they need them.
const stage = {
  syncBackdrop,
  get scene() { return scene; }, get camera() { return camera; }, get renderer() { return renderer; }, get orbit() { return orbit; },
  get raycaster() { return raycaster; }, get model() { return model; }, get materials() { return materials; }, get highlightMaterials() { return highlightMaterials; }
};
// CSS owns theme/view colors. Reading it here also honors System without a JS theme override.
// Background changes were instant before theming; keep them on the existing render loop.
export function syncBackdrop() {
  if (!scene) return;
  scene.background.set(getComputedStyle($("stage")).getPropertyValue("--stage-backdrop").trim());
  invalidate();
}
export const theme = createTheme({onChange: syncBackdrop});
const labels = createLabels({ $, state, parts, stage });
// What follows a load: the new meshes take their place and the picture is redrawn.
export const packages = createPackages({ $, state, parts, stage, metrics, motionCueEnabled,
  onFailure: (error) => markGraphicsUnavailable(error.message),
  onLoaded: (name) => {
    views.updateVisibility();
    if (name !== "cassette") updateParts(stage.cassette.moving || stage.batteries.moving ? 0 : 10);
    invalidate();
  },
  onVariant: () => {
    views.updateVisibility();
    inspect.refreshPartInformation();
    invalidate();
  } });
export const transport = createTransport({ $, state, parts, stage, packages, audio, invalidate, clearTour: () => tour.clear(), sync: () => views.sync(),
  spread: () => ({ radial: displayRadial, explosion: displayExplosion }),
  inspectPart: (id) => {
    tour.clear();
    inspect.select(parts.find((p) => p.data.id === id));
    views.sync();
  },
  accessories: { setPlug: (key, value) => views.setPlug(key, value), setCells: (on) => views.setCells(on) },
  setOrbitEnabled: (enabled) => {
    orbit.enabled = enabled;
    if (!enabled) {
      cam.stop();
      orbit.update();
    }
  } });
export const cam = createCamera({ $, state, parts, stage, layout: () => explodedLayout, invalidate, reducedMotion, replaceCamera: (next) => { camera = next; } });
const cassette = stage.cassette = createCassetteHandling({$, state, stage, parts, reducedMotion, invalidate,
  dispatch: action => { transport.operation(action); views.sync(); },
  fit: () => cam.fitCassette(), hitTest: transport.modelHit});
const batteries = stage.batteries = createBatteryHandling({$, state, stage, parts, reducedMotion, invalidate, isCell,
  coverOpen: () => state.batteryOpen && displayBattery === 1,
  openCover: () => { transport.operation({type: "battery-door", open: true}); packages.ensureAll(); views.sync(); },
  setCells: on => views.setCells(on),
  fit: () => cam.fitCells(), hitTest: transport.modelHit});
export const views = createViews({ $, state, parts, stage, packages, cam, transport, audio, invalidate, clearTour: () => tour.clear(), tourPosition: () => tour.position, tourSteps: config.viewer.tourSteps,
  clearInspectionContext: () => inspect.clearInspectionContext(), select: (part) => inspect.select(part),
  onExterior: () => { inspect.refreshPartInformation(); } });
const catalogData = listData();
export const inspect = createInspect({ $, state, parts, stage, packages, cam, views, clearTour: () => tour.clear(), reset, updateParts, detailsData: () => ({measured: modelData().measured, rows: masterList.rows, levels: catalogData.levels}), onPartShown: (id, details) => masterList.showPart(id, details.confirmation) });
// Picking a modelled row of the parts list shows that part; a cassette row also shows its cassette.
const masterList = createMasterList({ $, data: catalogData, exterior: () => state.exterior, pickPart: (row, source) => {
  const part = parts.find((p) => p.data.id === row.part_id);
  const data = part?.data || model?.parts.find(p => p.id === row.part_id);
  if (data?.is_cassette && row.variant) {
    state.cassetteVariant = row.variant === "detailed" ? "refined" : "original";
    $("cassetteVariant").value = state.cassetteVariant;
    if (!state.graphicsUnavailable && renderer) packages.setCassetteVariant(state.cassetteVariant);
  } else if (row.variant && !row.variant.split("+").includes(state.exterior)) views.setExterior(row.variant.split("+")[0]);
  if (state.graphicsUnavailable || !renderer || !part) {
    if (data) inspect.showInformationOnly(data, source);
    return;
  }
  tour.clear();
  views.setUIMode("inspect");
  inspect.select(part, source);
  inspect.focusPart();
  views.sync();
} });
export const tour = createTour({ $, state, parts, getTransmission: () => transmission, steps: config.viewer.tourSteps, views, cam, invalidate });
export function saveViewerPreferences() {
  savePreferences({labels:state.labels,motionCues:Boolean(motionCueEnabled.value)});
}
export function invalidate() {
  dirty = true;
  // The bench moves just the tool and selected part, with no pose smoothing.
  settleUntil = state.benchActive ? 0 : performance.now() + 3e3;
  wakeRenderer();
}
// Leave the browser's animation queue empty at rest. Start the transport
// clock at the new gesture so idle time cannot become tape travel.
function wakeRenderer() {
  if (!loopReady || framePending || document.hidden || state.graphicsUnavailable) return;
  lastTime = performance.now();
  framePending = true;
  requestAnimationFrame(animate);
}
export function reset() {
  if (state.graphicsUnavailable || !renderer) return;
  transport.cancelControlHold();
  $("controlCamera").value = "";
  tour.clear();
  const sound = { audioEnabled: state.audioEnabled, audioSource: state.audioSource };   // Reset keeps the sound choice, as it keeps the appearance
  resetOperating(state);
  cam.setPanMode(false);
  Object.assign(state, sound);
  tour.rewind();
  Object.assign(state, { mode: "stop", door: false, media: "loaded", view: "assembled", explode: 0, radial: 0, speed: config.viewer.defaultSpeed, paused: false, category: "all", selected: null, isolate: false });
  for (const p of parts) p.phase = 0;
  resetMesh = true;
  $("speed").value = state.speed;
  $("speedValue").textContent = state.speed.toFixed(2) + "×";
  state.subsystem = "all";
  inspect.clearInspectionContext();
  $("subsystem").value = "all";
  state.section = "off";
  state.sectionOffset = 0;
  $("section").value = "off";
  $("sectionOffset").value = 0;
  $("sectionValue").textContent = "0 mm";
  views.applySection();
  inspect.select(null);
  views.setAccessories(false);
  displayExplosion = 0;
  displayService = 0;
  displayRadial = 0;
  displayBattery = 0;
  updateParts(100);
  cam.preset("assembled");
  views.sync();
}
// Automatic shut-off: which parts take part, and where each stands. The cam on the third gear pushes the shut-off
// lever out once a turn, in every mode (motion-rules.mjs). In PLAY, when the reel stalls, the detection lever falls
// back and the lever's teeth mesh with the gear; the gear then carries the lever along and it turns release lever C.
const shutOff = config.roles.autoStop, shutOffRole = Object.fromEntries(["lever", "detector", "release"].flatMap((role) => shutOff[role].map((id) => [id, role])));
function shutOffWeights(role) {
  const phase = parts.find((p) => p.data.id === shutOff.cam)?.phase ?? 0;
  return shutoffWeights(role, phase, {...autoStopProgress(state), pull:state.detectorPull});
}
const mixPoses = (p, weights, s) => weights.reduce((sum, [name, w]) => { const total = sum.w + w; if (w > 0) { sum.p.lerp(p.poses[name].p, w / total); sum.q.slerp(p.poses[name].q, w / total); sum.w = total; } return sum; }, { p: p.poses[weights[0][0]].p.clone(), q: p.poses[weights[0][0]].q.clone(), s, w: 0 });
// A part that rides the rig is built from what its rig members do: each member's turn and shift are blended, then applied outermost
// first to the part as it stands at STOP. That keeps a gear on its arm's arc, and turning with it, all the way from one position to the next.
const linkM = new T.Matrix4(), linkR = new T.Matrix4(), linkS = new T.Vector3(), linkShift = new T.Vector3();
function followLinks(p, weights, smoothing) {
  linkM.identity();
  for (const link of p.links) {
    let a = 0; linkShift.set(0, 0, 0);
    for (const [name, w] of weights) { a += w * link.poses[name].a; linkShift.addScaledVector(link.poses[name].t, w); }
    // The rack has a separate slide. Keep its travel independent of arm lift.
    if (p.data.id === "STF-012" && link === p.links[1] && link.poses.shutoff_tripped)
      linkShift.lerpVectors(link.poses.play.t, link.poses.shutoff_tripped.t, autoStopProgress(state).trip);
    link.a += (a - link.a) * smoothing; link.t.lerp(linkShift, smoothing);
    linkM.multiply(linkR.makeTranslation(link.t.x + link.pivot.x, link.t.y + link.pivot.y, link.t.z + link.pivot.z)).multiply(linkR.makeRotationAxis(link.axis, link.a)).multiply(linkR.makeTranslation(-link.pivot.x, -link.pivot.y, -link.pivot.z));
  }
  linkM.multiply(p.stopMatrix).decompose(p.baseP, p.baseQ, linkS);
}
// During cue/review the PLAY button, forward lever and its joint remain
// latched. The pinch roller and idler still withdraw for winding.
const playLatch = new Set(["CTL-03","FCL-001","FCL-010","FCL-011","JNT-001","JNT-010","JNT-020","LVB-001","LVB-002","LVB-010"]);
let previousTapePosition = 0;
function updateParts(dt, drive = null, snapPose = false, advanceCassette = false) {
  const smoothing = snapPose ? 1 : 1 - Math.exp(-dt * config.viewer.poseSmoothingRate), pose = transport.poseName();
  // The key and its contacts use the same eased travel, also at low speed.
  // A STOP that committed this frame begins its return on the next stroke.
  const travel = !state.stroke || state.tour >= 0 ? smoothing :
    state.stroke.mode === state.mode ? state.stroke.alpha : 0;
  // A running deck can only pull a fully seated cassette. Keep the case
  // presentation smooth but put the media on/off the shafts as a unit.
  displayService = T.MathUtils.lerp(displayService, state.view === "service" ? 1 : 0, smoothing);
  displayExplosion = T.MathUtils.lerp(displayExplosion, state.explode, smoothing);
  displayRadial = T.MathUtils.lerp(displayRadial, state.radial, smoothing);
  if (Math.abs(displayRadial - state.radial) < 1e-5) displayRadial = state.radial;
  if (Math.abs(displayExplosion - state.explode) < 1e-5) displayExplosion = state.explode;
  if (Math.abs(displayService - (state.view === "service" ? 1 : 0)) < 1e-5) displayService = state.view === "service" ? 1 : 0;
  const coverTarget = ["exploded", "catalog"].includes(state.view) ? 0 : Number(state.batteryOpen);
  displayBattery = T.MathUtils.lerp(displayBattery, coverTarget, smoothing);
  if (Math.abs(displayBattery - coverTarget) < 1e-4) displayBattery = coverTarget;   // loose cells wait for the cover's exact end
  const battery = batterySequence(displayBattery), eject = ejectTravel(state), contact = model.parts.find((p) => p.ejectContact)?.ejectContact;
  const playerParts = parts.reduce((n, q) => n + (q.accessory ? 0 : 1), 0);   // the separation stagger counts the player's parts only
  for (const key in plugMotion) { const target = plugTarget(state, key); stepPlug(plugMotion[key], target, snapPose || target !== state[key] ? Infinity : dt, config.accessories.plugSeconds); }   // hidden or separated: unplugged at once
  if (updateJack(state, plugMotion.adapter, batteryRelease)) views.sync();
  updateOperationIndicator(indicatorMaterials, state);
  // Advance the cam before sampling its follower, independent of part order.
  if (drive?.motor || drive?.coast) {
    const running = {...state, displayExplosion, displayRadial};
    for (const p of parts) p.phase += spinIncrement(p, drive, running);
  }
  const latch = playLatchMotion(state);
  for (const p of parts) {
    const latchedPart = playLatch.has(p.data.id);
    const held = latchedPart && latch.held;
    const partTravel = latchedPart && state.stroke && state.tour < 0 ? latch.alpha : travel;
    const targetPose = state.view === "service" && p.data.rest_when_separated ? "stop" : held ? "play" : pose;
    p.deformPlay = T.MathUtils.lerp(p.deformPlay || 0, held || state.mode === "play" ? 1 : 0, partTravel);
    let base = p.poses[targetPose];
    if (p.data.is_cassette && cassette.active) base = p.poses.stop;
    else if (p.data.is_cassette && state.media !== "removed" && contact) {
      base = { ...base, p: p.poses[state.door ? "open" : "stop"].p.clone() };
      base.p.z += cassetteLift(contact, eject);
    }
    if (config.roles.stopTranslation.includes(p.data.id)) base = { ...base, p: p.poses.stop.p.clone().lerp(p.poses.eject.p, state.stopTravel || 0) };
    const plug = p.accessory && plugMotion[plugOf[p.data.assembly]], plugged = plug && plug.shown !== "out" && p.plugPoses?.[plug.shown];
    if (plugged) base = { p: plugged[0].p.clone().lerp(plugged[1].p, plug.insertion), q: plugged[1].q, s: plugged[1].s };   // the plug slides straight in
    const staged = shutOffRole[p.data.id] && shutOffStaged(shutOffRole[p.data.id], state.mode) && p.poses.shutoff_tripped ? shutOffWeights(shutOffRole[p.data.id]) : null;
    if (staged && !p.links) base = mixPoses(p, staged, base.s);
    if (p.batteryHinge) {
      const q = p.poses.stop.q.clone().slerp(p.poses.battery_open.q, battery.open);
      base = { ...base, q, p: applyHingePose(p.batteryHinge, q) };
    }
    if (p.data.id === config.roles.batteryLatch) base = { ...base, p: p.poses.stop.p.clone().lerp(p.poses.battery_release.p, battery.release) };
    const follow = staged && (shutOffRole[p.data.id] !== "release" || state.autoStop) ? 1 : p.keyDriven ? partTravel : smoothing;
    if (p.links) followLinks(p, staged || [[targetPose, 1]], follow);
    else if (p.batteryHinge || p.accessory) p.baseQ.copy(base.q);   // accessories cut to their places
    else p.baseQ.slerp(base.q, follow);
    if (p.hinge) {
      p.baseQ.normalize();
      if (state.door && cassette.eligible && p.baseQ.angleTo(p.hinge.openQuaternion) <= OPEN_TOLERANCE)
        p.baseQ.copy(p.hinge.openQuaternion);
    }
    if (p.batteryHinge) applyHingePose(p.batteryHinge, p.baseQ, p.baseP);
    else if (p.hinge) applyHingePose(p.hinge, p.baseQ, p.baseP);
    else if (config.roles.instantTranslation.includes(p.data.id) || p.accessory || p.data.is_cassette && (cassette.active || state.media !== "removed" && contact)) p.baseP.copy(base.p);
    else if (!p.links) p.baseP.lerp(base.p, follow);
    p.group.scale.copy(base.s);
  }
  updateLeverSpring?.();
  updateRearLinkage?.(packages.draws);
  const indexed = solveWind?.(resetMesh || state.tour >= 0 && (state.paused || dt === 0));
  resetMesh = false;
  const head = parts.find(p => p.data.id === "BAY-060");
  const headRetreat = head ? head.baseP.x - head.poses.play.p.x : Infinity;
  // Only a real frame may commit the handoff, after the displayed hinge
  // and eject contacts are known. Loading and inspection can also call updateParts.
  if (advanceCassette) cassette.step(dt);
  if (advanceCassette) batteries.step(dt);
  const looseCells = batteries.shown;
  const loose = cassette.active;
  const seated = state.media === "loaded" && state.view === "assembled" && !displayExplosion && !displayRadial;
  for (const p of parts) {
    const a = p.reference;
    p.displayAngle = indexed?.get(p.data.id) ?? p.phase;
    if (a) {
      tempQ.setFromAxisAngle(a.axis, p.displayAngle);
      tempV.copy(a.center).applyQuaternion(tempQ).negate().add(a.center).multiply(p.group.scale).applyQuaternion(p.baseQ);
      p.group.position.copy(p.baseP).add(tempV);
      p.group.quaternion.copy(p.baseQ).multiply(tempQ);
    } else {
      p.group.position.copy(p.baseP);
      p.group.quaternion.copy(p.baseQ);
    }
    const d = p.data;
    if (loose && d.is_cassette) {
      // Replace any initial EJECT lift or residual separation with the
      // shared translation. Preserve each reel's local pivot and phase.
      p.group.position.sub(p.baseP).add(p.poses.stop.p).add(cassette.offset);
    } else {
      const delay = 0.32 * d.order / Math.max(1, playerParts - 1), progress = clamp((displayExplosion - delay) / (1 - delay), 0, 1), axial = clamp(progress / 0.45, 0, 1), fan = clamp((progress - 0.45) / 0.55, 0, 1), service = (d.is_cassette && state.mode !== "stop" ? Number(state.view === "service") : displayService) * clamp((1 - displayExplosion) / (1 - delay), 0, 1);
      p.group.position.x += d.service[0] * service + d.direction[0] * d.distance * axial + d.fan[0] * fan;
      p.group.position.y += d.service[1] * service + d.direction[1] * d.distance * axial + d.fan[1] * fan;
      p.group.position.z += d.service[2] * service + d.direction[2] * d.distance * axial + d.fan[2] * fan;
      if (explodedLayout) {
        const offset = explodedLayout.offsets[d.id];
        p.group.position.addScaledVector(V(offset), displayRadial);
      }
      if (state.view !== "exploded" && state.view !== "catalog") p.group.position.add(V(controlVisualOffset(d.id, state)));
      if (looseCells && isCell(p)) p.group.position.add(batteries.offset);   // out of the case, both cells together
    }
    for (const mesh of p.group.children) {
      const g = mesh.geometry, deformation = g?.userData.nativeDeformation;
      if (g?.userData.nativeArticulation) applyArticulation(mesh, g.userData.nativeArticulation, eject);
      mesh.userData.followHead?.(headRetreat, seated);
      if (mesh.userData.tapePath) stepTapePath(mesh, state.tapePosition, previousTapePosition, motionCueEnabled.value);
      if (!deformation) continue;
      const target = deformationWeights(deformation, { ...state, pose, playTravel: springTravel(deformation.owner,p.deformPlay), batteryRelease: battery.release, stopTravel: state.stopTravel, shutoff: config.deformation.channels.shutoff.includes(deformation.owner) ? shutOffWeights("lever") : null, plugs: plugMotion }), previous = mesh.userData.deformationWeights;
      const powerLeaf = state.stroke && (state.view === "assembled" || state.view === "service") && /^SWT-00[247]$/.test(deformation.owner);
      const weights = powerLeaf ? [switchTravel(state)] :
        target.map((v, i) => config.deformation.channels.transport.includes(deformation.owner) && previous ? T.MathUtils.lerp(previous[i], v, travel) : v);
      if (!previous || weights.some((v, i) => Math.abs(v - previous[i]) > 1e-7)) {
        weights.forEach((w, i) => { mesh.morphTargetInfluences[i] = w; });   // blended on the GPU (app-packages.mjs)
        mesh.userData.deformationWeights = weights;
      }
    }
  }
  previousTapePosition = state.tapePosition;
  // Apply a 180-degree shutter (at most 1/30 s) only while moving.
  // Tracking the actual owner angle covers normal play and continuous tour
  // time. A scrub or reset outside the physical rate gets a sharp frame.
  for (const p of parts) if (p.cueExposure) {
    const belt = p.data.belt;
    const driver = belt ? parts.find((d) => d.data.id === belt.driverId) : p;
    const phase = driver?.displayAngle ?? driver?.phase ?? 0;
    if (belt) p.cueTravel.value = beltTravel(belt, phase);
    const step = phase - (p.previousCuePhase ?? phase);
    p.previousCuePhase = phase;
    const mode = drive?.mode ?? state.mode;
    const maxStep = Math.abs(transmission?.[mode]?.rate.get(driver?.data.id) ?? driver?.spin[mode]?.rate ?? 0) * state.speed * dt;
    const moving = dt > 0 && !state.paused && (state.mode !== "stop" || drive?.coast > 0 || drive?.motor > 0) && Math.abs(step) <= maxStep + 1e-6;
    p.cueExposure.value = moving ? step * Math.min(0.5, 1 / (30 * dt)) * (belt?.mmPerDriverRadian ?? 1) : 0;
  }
}
export function markGraphicsUnavailable(message) {
  if (state.benchActive) stage.bench.leave(true);
  document.body.classList.remove("solo");
  transport.cancelControlHold();
  Object.assign(state, {graphicsUnavailable:true, mode:"stop", paused:true, audioEnabled:false, tour:-1, stopCycle:null});
  cam.stop();
  if (orbit) orbit.enabled = false;
  audio.setVisibility(false);
  $("loadingText").textContent = message + " Use the catalog, or reload to try 3D again.";
  $("catalog").open = Boolean(model);
  if (model) {
    views.setExterior(new URLSearchParams(location.hash.slice(1)).get("exterior") || model.exterior?.default);
    inspect.useFallbackSearch();
  } else {
    $("masterList").open = true;
    $("searchCount").textContent = "Component finder unavailable: model metadata did not load.";
  }
  syncUnavailable($, state, model);
}
function animate(now) {
  if (state.graphicsUnavailable || document.hidden) { framePending = false; return; }
  const wallDt = frameSeconds(now, lastTime);
  lastTime = now;
  const keyMoving = state.stroke && (state.stroke.mode !== state.mode || state.stroke.elapsed < state.stroke.duration);
  const moving = cassette.moving || batteries.moving || stage.bench?.moving || !state.paused && (keyMoving || (state.mode === "stop" && state.driveSpeed > 0 && state.explode === 0 && state.radial === 0) || Boolean(state.stopCycle) || state.tour >= 0 || (powerSource(state) && state.mode !== "stop" && state.explode === 0 && state.radial === 0));
  // Keep one final render even if the previous frame ran past the deadline.
  const { active, draw } = frameState({ now, settleUntil, dirty, moving, cameraMoving: cam.moving, plugsMoving: plugMoving(state, plugMotion) });
  if (!draw) { framePending = false; return; }
  requestAnimationFrame(animate);
  const start = performance.now();
  if (state.benchActive) stage.bench.tick(wallDt);
  else advancePlayer(now, wallDt, moving);
  cam.step(wallDt);
  orbit.update();
  cam.updateClipRange();
  drawFrame(wallDt, start, state.benchActive ? stage.bench.moving : moving, active);
}

function advancePlayer(now, wallDt, moving) {
  const thirdGear = parts.find(p => p.data.id === shutOff.cam);
  if (state.tour < 0) beginStroke(state, wallDt, reducedMotion.matches || state.explode > 0 || state.radial > 0);
  const transportStep = state.tour >= 0 ? null : driveFrame(state, wallDt, thirdGear, transmission);
  if (state.explode === 0 && state.radial === 0 && state.tour < 0) {
    const before = [state.mode, state.media, state.stopCycle?.committed, Boolean(state.stopCycle), Boolean(state.autoStop), windEnd(state), state.ejectNeedsOpenCover].join();
    advanceOperating(state, wallDt, thirdGear, transportStep);
    if (before !== [state.mode, state.media, state.stopCycle?.committed, Boolean(state.stopCycle), Boolean(state.autoStop), windEnd(state), state.ejectNeedsOpenCover].join()) views.sync();
  }
  if (state.tour >= 0 && !state.paused) tour.seek(tour.position + wallDt);
  // Pose interpolation is exponential and the camera glide has a bounded duration.
  // Both take visible wall time, including a long gap on a slow renderer.
  const { final, snapPose } = settling({ now, settleUntil, moving, reducedMotion: reducedMotion.matches });
  if (final) settleUntil = 0;
  updateParts(wallDt, transportStep, snapPose, true);
}

function drawFrame(wallDt, start, moving, active) {
  // Follow the exposed side with one shadow map. A low raking light
  // separates the stacked wheels and the belt from its pulley flange.
  const rear = state.benchActive ? camera.position.z < 0 : state.contextKey === "transport" && !state.tapeSide;
  if (rearLight.castShadow !== rear) {
    frontLight.castShadow = !rear;
    rearLight.castShadow = rear;
    scene.environmentIntensity = rear ? .49 : .8;
    fillLight.intensity = rear ? .68 : 1.3;
    rearLight.intensity = rear ? 2.65 : 1.9;
  }
  renderer.render(scene, camera);
  labels.update(displayRadial);
  if(state.benchActive)stage.bench.project();
  dirty = false;
  frameNumber++;
  const renderMs = performance.now() - start, sampleKey = state.view + "/" + state.mode;
  if (metrics.sampleKey !== sampleKey) {
    metrics.frames = [];
    metrics.sampleKey = sampleKey;
    metrics.motionSampling = false;
  }
  if (state.mode !== "stop" && !state.paused && powerSource(state)) {
    if (metrics.motionSampling) {
      metrics.frames.push({ interval: wallDt * 1e3, render: renderMs });
      if (metrics.frames.length > 180) metrics.frames.shift();
    }
    metrics.motionSampling = true;
  } else metrics.motionSampling = false;
  audio.sync(state);
  // Publish every completed render: a slow renderer can become idle before
  // the throttled UI update reaches its fifteenth frame.
  $("stage").dataset.test = JSON.stringify({ settled: !settleUntil && !moving && !cam.moving && !cassette.moving && !batteries.moving,
    cassettePhase: cassette.phase, cassetteTarget: cassette.target, cassetteOffset: cassette.offset.toArray(), doorOpen: cassette.doorOpen, cells: state.cells, cellsPhase: batteries.phase, cellsTarget: batteries.target, cellsOffset: batteries.offset.toArray(), mode: state.mode, view: state.view, door: state.door, media: state.media, batteryOpen: state.batteryOpen, batteryProgress: displayBattery, stopTravel: state.stopTravel, ejectTravel: ejectTravel(state), stopCycle: state.stopCycle?.kind || null, explode: displayExplosion, radial: displayRadial, cassetteVariant: state.cassetteVariant, cassetteReady: packages.loaded.has("cassette"), batteryCaseReady: packages.loaded.has("exterior"), paused: state.paused, tour: state.tour, visible: parts.filter((p) => p.group.visible).length, volumeLeft: state.volumeLeft, volumeRight: state.volumeRight, tone: state.tone, hotline: state.hotline, assemblyLabels: labels.visibleAssemblies(), frames: frameNumber, phase: parts.find((p) => p.data.id === "MEC-011")?.phase, draws: renderer.info.render.calls, triangles: renderer.info.render.triangles, near: camera.near, far: camera.far, pixelRatio: renderer.getPixelRatio() });
  if (frameNumber % 15 === 0 || !active) {
    $("tapePosition").value = state.tapePosition;
    $("tapeValue").textContent = Math.round(state.tapePosition * 100) + "%";
    const mean = metrics.frames.reduce((a, v) => a + v.interval, 0) / Math.max(1, metrics.frames.length);
    $("fps").textContent = state.mode === "stop" || state.paused || !powerSource(state) ? "Drawn only when something changes." :
      mean > 0 ? Math.round(1e3 / mean) + " frames a second, " + renderer.info.render.calls + " draw calls." : "Measuring frame rate…";
  }
}
// Optional read-only evidence for appearance changes; ordinary session snapshots stay small.
function appearanceSnapshot() {
  const materialSet = new Set([...materials, ...highlightMaterials]);
  const assignments = [];
  for (const p of parts) p.group.traverse(object => {
    if (!object.material) return;
    const assigned = Array.isArray(object.material) ? object.material : [object.material];
    [...assigned, ...(object.userData.cueMaterials || [])].forEach(material => materialSet.add(material));
    assignments.push({object: object.uuid, materials: assigned.map(material => material.uuid)});
  });
  const lights = [];
  scene.traverse(object => { if (object.isLight) lights.push(object.toJSON()); });
  const materialMeta = {textures: {}, images: {}}; // Compare texture identities without encoding canvas textures.
  return {
    pending: {stopCycle: state.stopCycle, autoStop: state.autoStop},
    camera: {type: camera.type, position: camera.position.toArray(), quaternion: camera.quaternion.toArray(),
      zoom: camera.zoom, projectionMatrix: camera.projectionMatrix.toArray(), target: orbit.target.toArray()},
    materials: [...materialSet].map(material => material.toJSON(materialMeta)), assignments, lights,
    renderer: {toneMapping: renderer.toneMapping, toneMappingExposure: renderer.toneMappingExposure, outputColorSpace: renderer.outputColorSpace},
    environment: {id: scene.environment?.uuid, intensity: scene.environmentIntensity, rotation: scene.environmentRotation.toArray()},
    audio: {...audio.status, source: state.audioSource}
  };
}
export async function init() {
  try {
    model = modelData().meta;
    // Account for spring preload before the battery contact opens.
    const jack = model.parts.find(p => p.id === "JCK-36");
    const curve = jack?.meshes.flatMap(m => m.deformation?.targets ?? []).find(t => t.plug?.accessory === "adapter")?.plug;
    batteryRelease = batteryReleasePosition(curve);
    state.exterior = model.exterior?.default ?? null;
    packages.open(modelData().packages);
    $("loadingText").textContent = "Opening the exterior…";
    scene = new T.Scene();
    scene.background = new T.Color();
    syncBackdrop();
    camera = new T.PerspectiveCamera(32, 1, 40, 2400);
    camera.position.set(200, 135, 340);
    renderer = new T.WebGLRenderer({ canvas: $("canvas"), antialias: true, powerPreference: "high-performance" });
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFShadowMap;
    renderer.toneMapping = T.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    const pmrem = new T.PMREMGenerator(renderer), room = new RoomEnvironment();
    scene.environment = pmrem.fromScene(room, 0.04).texture;
    scene.environmentIntensity = 0.8;
    room.dispose();
    pmrem.dispose();
    scene.add(fillLight = new T.HemisphereLight(16777215, 7370626, 1.3));
    const key = new T.DirectionalLight(16777215, 2);
    key.position.set(150, 250, 400);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    Object.assign(key.shadow.camera, { left: -95, right: 95, top: 95, bottom: -95, near: 10, far: 800 });
    key.shadow.camera.updateProjectionMatrix();
    key.shadow.bias = -6e-5;
    key.shadow.normalBias = 0.06;
    frontLight = key;
    scene.add(key);
    const back = new T.DirectionalLight(14476799, 1.9);
    back.position.set(-140, 100, -250);
    rearLight = back;
    back.shadow.mapSize.set(2048, 2048);
    Object.assign(back.shadow.camera, { left: -80, right: 80, top: 80, bottom: -80, near: 180, far: 435 });
    back.shadow.camera.updateProjectionMatrix();
    back.shadow.bias = -3e-5;
    back.shadow.normalBias = .035;
    back.shadow.radius = 2;
    scene.add(back);
    materials = model.materials.map((m) => new T.MeshStandardMaterial({ color: new T.Color().setRGB(...m.color), metalness: m.metalness, roughness: m.roughness, opacity: m.alpha, transparent: m.alpha < 0.99, depthWrite: m.alpha >= 0.99, side: T.DoubleSide }));
    explodedLayout = createExplodedLayout(model.parts, { gapMm: config.viewer.explodedGapMm });
    highlightMaterials = materials.map((m) => {
      const h = m.clone();
      h.emissive.setRGB(0.09, 0.055, 8e-3);
      return h;
    });
    model.materials.forEach((spec, i) => {
      if (spec.operationIndicator) for (const material of [materials[i], highlightMaterials[i]]) {
        material.userData.operationIndicator = spec.operationIndicator;
        indicatorMaterials.push(material);
      }
    });
    // Independent of exterior lettering. Each retaining strip has its own material.
    const selector = $("wrapFinish");
    const applyWraps = () => {
      const mode = Number(selector.value);
      model.materials.forEach((spec, i) => {
        const band = ["Motor binding • pulley end", "Motor binding • brush end"].indexOf(spec.name);
        if (band < 0) return;
        const amber = mode > band;
        for (const m of [materials[i], highlightMaterials[i]]) {
          if (amber) m.color.setRGB(...spec.color);
          else m.color.setRGB(.023, .025, .032);
          m.opacity = amber ? spec.alpha : 1;
          m.roughness = amber ? spec.roughness : .82;
          m.transparent = amber;
          m.depthWrite = !amber;
          m.needsUpdate = true;
        }
      });
      invalidate();
    };
    selector.onchange = applyWraps;
    applyWraps();
    for (const data of model.parts) {
      const group = new T.Group();
      group.name = data.id;
      scene.add(group);
      const poses = Object.fromEntries(Object.entries(data.poses).map(([k, [p2, q, s]]) => [k, { p: V(p2), q: Q(q), s: V(s) }]));
      const refdata = Object.values(data.spin)[0], reference = refdata ? { axis: V(refdata.axis).normalize(), center: V(refdata.center) } : null;
      const spin = Object.fromEntries(Object.entries(data.spin).map(([k, s]) => [k, { rate: s.rate * (config.viewer.rotationScale ?? 1) * (reference ? V(s.axis).normalize().dot(reference.axis) : 1) }]));
      const links = data.links ? data.links.map((l) => ({ pivot: V(l.pivot), axis: V(l.axis).normalize(), poses: Object.fromEntries(Object.entries(l.poses).map(([k, [a, ...t]]) => [k, { a, t: V(t) }])), a: 0, t: new T.Vector3() })) : null;
      const p = { data, group, poses, baseP: poses.stop.p.clone(), baseQ: poses.stop.q.clone(), phase: 0, reference, spin, hinge: createDoorMotion(data), batteryHinge: createDoorMotion(data, { battery: true }), family: family(data), accessory: config.accessories.assemblies.includes(data.assembly), plugPoses: data.plugPoses ? Object.fromEntries(Object.entries(data.plugPoses).map(([k, ends]) => [k, ends.map(([p2, q, s]) => ({ p: V(p2), q: Q(q), s: V(s) }))])) : null, links, stopMatrix: new T.Matrix4().compose(poses.stop.p, poses.stop.q, poses.stop.s) };
      p.keyDriven = !data.is_cassette && !p.accessory && ["play","ff","rew"].some(mode =>
        poses[mode] && (poses[mode].p.distanceToSquared(poses.stop.p) > 1e-10 || poses[mode].q.angleTo(poses.stop.q) > 1e-5));
      labels.addPart(p, () => {
        tour.clear();
        inspect.select(p);
        views.sync();
      });
      const bounds = data.authoritativeBounds, center = new T.Vector3().addVectors(V(bounds.min), V(bounds.max)).multiplyScalar(0.5);
      const inverse = new T.Matrix4().compose(poses.stop.p, poses.stop.q, poses.stop.s).invert();
      p.labelPoint = center.applyMatrix4(inverse);
      parts.push(p);
    }
    state.motorCircuit = motorCircuit(parts);
    stage.fitBelt = fitSecondaryBelt(parts);
    updateRearLinkage = createRearLinkage(parts);
    transmission = createTransmission(parts);
    // Shut-off planning samples the driven cam, including its belt ratio.
    const camGear = parts.find(p => p.data.id === shutOff.cam);
    if (camGear?.spin.play) camGear.spin.play.rate = transmission.play.rate.get(shutOff.cam) ?? 0;
    solveWind = createWindMesh(parts);
    updateLeverSpring = createLeverSpring(parts);
    orbit = new ModelOrbitControls(camera, $("canvas"));
    cam.setPanMode(false);
    orbit.addEventListener("start", () => {
      cam.stop();
      invalidate();
    });
    orbit.addEventListener("change", () => {
      dirty = true;
      wakeRenderer();
    });
    orbit.addEventListener("end", invalidate);
    raycaster = new T.Raycaster();
    const resize = () => {
      if (state.graphicsUnavailable) return;
      const r = $("stage").getBoundingClientRect();
      if (r.width < 1 || r.height < 1) return;
      const previousAspect = camera.aspect;
      renderer.setPixelRatio(renderPixelRatio(r.width, r.height, devicePixelRatio));
      renderer.setSize(r.width, r.height, false);
      camera.aspect = r.width / r.height;
      if (camera.isOrthographicCamera) {
        const extent = (camera.top - camera.bottom) / 2;
        camera.left = -extent * camera.aspect;
        camera.right = extent * camera.aspect;
      }
      camera.updateProjectionMatrix();
      if (state.benchActive && Math.abs(camera.aspect - previousAspect) > .001) stage.bench.fit();
      if (cassette.phase === "dragging") transport.cancelCassette();
      if (cassette.active) cam.refitCassette();
      if (batteries.phase === "dragging") transport.cancelCells();
      if (batteries.active) cam.refitCells();
      invalidate();
    };
    new ResizeObserver(resize).observe($("stage"));
    resize();
    cam.setProjection("perspective");
    cam.preset("assembled");
    cam.step(Infinity);   // the opening view is fitted to the stage at once, without a glide
    $("motionCues").checked = preferences.motionCues;
    $("toggleLabels").setAttribute("aria-pressed", state.labels);
    await packages.ensure("exterior");
    // A context loss can finish while the initial geometry request is pending.
    if (state.graphicsUnavailable) return;
    packages.ensureCassette().catch(() => {
    });
    metrics.firstExteriorMs = performance.now() - metrics.started;
    updateParts(10);
    views.sync();
    inspect.search();
    for (const group of [...new Set(model.parts.filter((p) => !config.accessories.assemblies.includes(p.assembly)).map((p) => p.group))]) {   // the player's subsystems; accessories are found by search
      const option = document.createElement("option");
      option.value = group;
      option.textContent = group;
      $("subsystem").append(option);
    }
    for (const key2 of ["openBack", "motorPlate", "flywheelStack", "lockReturn", "servoClearance", "switchBridge", "headDetail", "motorWiring", "driveStudy", "cassetteBay", "motorAssembly", "motorCutaway", "beltDrive", "ejectMechanism", "batteryHousing", "battery", "servoBoard", "dcPower", "jackHotline", "playbackWiring", "mainAf"]) {
      const context = model.inspectionContexts?.[key2];
      if (context) {
        const b = document.createElement("button");
        b.dataset.context = key2;
        b.textContent = context.label;
        b.onclick = () => inspect.focusContext(key2);
        $("boardContexts").append(b);
      }
    }
    views.setExterior(new URLSearchParams(location.hash.slice(1)).get("exterior"));
    inspect.applyPartLink();
    $("loading").hidden = true;
    $("shell").setAttribute("aria-busy", "false");
    audio.preload();   // the music is the chosen sound; read it now so the first press can start it
    loopReady = true;
    wakeRenderer();
    for (const group of explodedLayout.groups.filter((g) => !config.accessories.assemblies.includes(g.id))) labels.addAssembly(group, () => {   // accessories do not move apart
      inspect.select(parts.find((p) => p.data.id === group.partIds[0]));
      views.sync();
    });
    stage.bench=createServiceBench({$,state,stage,views,parts,packages,cam,reset,invalidate,
      prepareBench:()=>updateParts(0,null,true)});
    cam.bench=stage.bench;
    transport.installPointers();
    Object.defineProperty(window, "portableTapePlayer", { value: Object.freeze({ snapshot({appearance = false} = {}) {
      const values = Object.fromEntries(Object.entries(state).filter(([key2, value]) => key2 !== "selected" && (value === null || ["number", "string", "boolean"].includes(typeof value))));
      const rect = $("canvas").getBoundingClientRect();
      const controls = Object.fromEntries(Object.keys(CONTROL_BINDINGS).map((id) => {
        const p = parts.find((p2) => p2.data.id === id);
        if (!p?.loaded || !p.group.visible) return [id, null];
        const box = new T.Box3();
        expandVisiblePartBounds(box, p);
        const point = box.getCenter(new T.Vector3()).project(camera);
        const x = rect.left + (point.x + 1) * rect.width / 2, y = rect.top + (1 - point.y) * rect.height / 2;
        return [id, { x, y, inFrustum: point.z >= -1 && point.z <= 1 && point.x >= -1 && point.x <= 1 && point.y >= -1 && point.y <= 1, axis: transport.controlScreenAxis(id) }];
      }));
      const lettering = packages.draws.filter((m) => m.userData.versions).map((m) => m.userData.part.data.id + " " + m.userData.versions.join("+") + (m.visible ? " shown" : " hidden")).sort();
      return JSON.parse(JSON.stringify({ ready: !state.graphicsUnavailable, bench:stage.bench?.snapshot(), state: { ...values, powerSource: powerSource(state), selectedId: state.selected?.data.id || null }, lettering, loaded: [...packages.loaded], renderedFrames: frameNumber, packageErrors: metrics.packageErrors, diagnostics: { ...sessionDiagnostics(), integrityNotChecked: uncheckedFiles() }, audio: { ...audio.status, source: state.audioSource, music: audio.music, level: audio.level() }, plugs: plugMotion, ...(appearance ? {appearanceInvariant: appearanceSnapshot()} : {}), controls, parts: parts.map((p) => ({ id: p.data.id, visible: p.group.visible, position: p.group.position.toArray(), quaternion: p.group.quaternion.toArray(), scale: p.group.scale.toArray(), phase: p.displayAngle ?? p.phase, faceAngle:p.faceAngle, deformation: p.group.children.filter((m) => m.userData.deformationWeights).map((m) => m.userData.deformationWeights) })) }));
    } }), writable: false, configurable: false });
  } catch (err) {
    console.error(err);
    Object.defineProperty(window, "portableTapePlayerError", { value: String(err), writable: false });
    markGraphicsUnavailable(err.message);

  }
}
document.addEventListener("visibilitychange", () => {
  if (document.hidden) transport.cancelControlHold();
  lastTime = performance.now();
  audio.setVisibility(!state.graphicsUnavailable && !document.hidden);
  invalidate();
});
