// The running player and the motion exporter use this same owner hierarchy.
// Work in the assembled frame (millimetres). Only the page adds display offsets.
import * as T from "three";
import config from "../config/model.json" with {type:"json"};
import {operatingPose} from "./operating-pose.mjs";
import {autoStopProgress} from "./operating-state.mjs";
import {OPEN_TOLERANCE} from "./cassette-handling.mjs";
import {playLatchMotion} from "./engagement.mjs";
import {spinIncrement, shutOffStaged} from "./motion-rules.mjs";
import {ejectTravel, cassetteLift, cassetteRelease, releaseCassette, applyArticulation} from "./eject-motion.mjs";
import {createLeverSpring} from "./spring-motion.mjs";
import {shutoffWeights} from "./shutoff.mjs";
import {createWindMesh} from "./gear-mesh.mjs";
import {createRearLinkage} from "./rear-linkage.mjs";
import {switchTravel} from "./flywheel.mjs";
import {deformationWeights} from "./native-deformation.mjs";
import {createDoorMotion, applyHingePose} from "./door-motion.mjs";
import {createDoorArm} from "./door-arm.mjs";

const plugOf = Object.fromEntries(Object.entries(config.accessories.plugs).map(([key, plug]) => [plug.assembly, key]));
const family = (p) => p.category;
const V = (a) => new T.Vector3().fromArray(a);
const Q = (a) => new T.Quaternion().fromArray(a);
const tempQ = new T.Quaternion();
const tempV = new T.Vector3();

export function createMotionPart(data) {
  const group = new T.Group();
  group.name = data.id;
  const poses = Object.fromEntries(Object.entries(data.poses).map(([k, [p2, q, s]]) => [k, { p: V(p2), q: Q(q), s: V(s) }]));
  const refdata = Object.values(data.spin)[0], reference = refdata ? { axis: V(refdata.axis).normalize(), center: V(refdata.center) } : null;
  const spin = Object.fromEntries(Object.entries(data.spin).map(([k, s]) => [k, { rate: s.rate * (config.viewer.rotationScale ?? 1) * (reference ? V(s.axis).normalize().dot(reference.axis) : 1) }]));
  const links = data.links ? data.links.map((l) => ({ pivot: V(l.pivot), axis: V(l.axis).normalize(), poses: Object.fromEntries(Object.entries(l.poses).map(([k, [a, ...t]]) => [k, { a, t: V(t) }])), a: 0, t: new T.Vector3() })) : null;
  const p = { data, group, poses, baseP: poses.stop.p.clone(), baseQ: poses.stop.q.clone(), phase: 0, reference, spin, hinge: createDoorMotion(data), batteryHinge: createDoorMotion(data, { battery: true }), family: family(data), accessory: config.accessories.assemblies.includes(data.assembly), plugPoses: data.plugPoses ? Object.fromEntries(Object.entries(data.plugPoses).map(([k, ends]) => [k, ends.map(([p2, q, s]) => ({ p: V(p2), q: Q(q), s: V(s) }))])) : null, links, stopMatrix: new T.Matrix4().compose(poses.stop.p, poses.stop.q, poses.stop.s) };
  p.keyDriven = !data.is_cassette && !p.accessory && ["play","ff","rew"].some(mode =>
    poses[mode] && (poses[mode].p.distanceToSquared(poses.stop.p) > 1e-10 || poses[mode].q.angleTo(poses.stop.q) > 1e-5));
  return p;
}

export function createMotionSolver({state, parts, cassette, plugMotion, draws}) {
  const updateLeverSpring = createLeverSpring(parts);
  const updateRearLinkage = createRearLinkage(parts);
  const updateDoorArm = createDoorArm(parts);
  const solveWind = createWindMesh(parts);
  const contact = parts.find(p => p.data.ejectContact)?.data.ejectContact;
  let indexed, pose, travel, eject, release, doorArm, lift = 0;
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
  // During cue/review the PLAY button, forward lever, its joint and the spring lever remain
  // latched. The pinch roller and idler still withdraw for winding.
  const playLatch = new Set(["CTL-03","FCL-001","FCL-010","FCL-011","JNT-001","JNT-010","JNT-020","LVB-001","LVB-002","LVB-010","SPL-001"]);

  function solve({dt, drive, smoothing, battery, displayExplosion = 0, displayRadial = 0, resetMesh = false}) {
    release = battery.release;
    eject = ejectTravel(state);
    lift = state.media !== "removed" && contact ? cassetteLift(contact, eject) : 0;
    pose = operatingPose(state);
    // The key and its contacts use the same eased travel, also at low speed.
    // A STOP that committed this frame begins its return on the next stroke.
    travel = !state.stroke || state.tour >= 0 ? smoothing :
      state.stroke.mode === state.mode ? state.stroke.alpha : 0;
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
        const seat = p.poses[state.door ? "open" : "stop"];
        base = { ...base, p: seat.p.clone(), q: seat.q.clone() };
        releaseCassette(base.p, base.q, lift);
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
      else if (p.batteryHinge || p.accessory || p.data.is_cassette && (cassette.active || state.media !== "removed" && contact)) p.baseQ.copy(base.q);   // accessories cut to their places, and the cassette rides the tongue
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
    updateRearLinkage?.(draws);
    doorArm = updateDoorArm();
    indexed = solveWind?.(resetMesh || state.tour >= 0 && (state.paused || dt === 0));

  }
  function place(p) {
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
  }
  function deform(p, mesh) {
    const g = mesh.geometry, deformation = g?.userData.nativeDeformation;
    const spec = g?.userData.nativeArticulation;
    if (spec?.kind === 'ejectRocker') applyArticulation(mesh, spec, eject);
    if (!deformation) return;
    const target = deformationWeights(deformation, { ...state, pose, stretch: mesh.userData.stretch, playTravel: p.deformPlay, batteryRelease: release, doorArm, stopTravel: state.stopTravel, shutoff: config.deformation.channels.shutoff.includes(deformation.owner) ? shutOffWeights("lever") : null, plugs: plugMotion,
      cassetteTab: cassetteRelease(cassette.active ? cassette.lift : lift).tab }), previous = mesh.userData.deformationWeights;
    const powerLeaf = state.stroke && (state.view === "assembled" || state.view === "service") && /^SWT-00[247]$/.test(deformation.owner);
    const weights = powerLeaf ? [switchTravel(state)] :
      target.map((v, i) => config.deformation.channels.transport.includes(deformation.owner) && previous ? T.MathUtils.lerp(previous[i], v, travel) : v);
    if (!previous || weights.some((v, i) => Math.abs(v - previous[i]) > 1e-7)) {
      weights.forEach((w, i) => { mesh.morphTargetInfluences[i] = w; });   // blended on the GPU (app-packages.mjs)
      mesh.userData.deformationWeights = weights;
    }
  }
  return {solve, place, deform};
}
