import {driveNumber} from './drive-numbers.mjs';

// The rack stroke and the half-width of the entry window are separate
// fits, in whole pitches and sixteenths of a pitch respectively.
const turn = 2 * Math.PI, pitch = turn / driveNumber('gear.third_pinion.teeth');
const travel = driveNumber('shutoff.rack_travel') * pitch;
const entry = pitch * driveNumber('shutoff.entry_sixteenths') / 16;
const entryTeeth = [driveNumber('shutoff.first_entry_tooth'), driveNumber('shutoff.second_entry_tooth')];
const lift = driveNumber('shutoff.rack_lift');
const retract = driveNumber('shutoff.rack_retract');
const dropLimit = driveNumber('shutoff.detector_drop_limit');

const wrap = x => {
  const a = (x % turn + turn) % turn;
  return a > turn - 1e-9 ? 0 : a;
};
const clamp = x => Math.min(1, Math.max(0, x));
const ease = x => { const t = clamp(x); return t * t * (3 - 2 * t); };

// 'used' is motor time up to the stall in this frame. The drive and
// operating-state integrators must plan from exactly the same cam angle.
export function planShutoff(cam, used = 0) {
  const rate = cam?.spin?.play?.rate;
  if (!(rate > 0 && Number.isFinite(rate) && Number.isFinite(cam.phase))) return {elapsed: 0};
  const phase = cam.phase + used * rate;
  // Keep the high part of the cam clear throughout the three-pitch stroke.
  // The two entry teeth at 320° and 0° finish at 80° and 120°.
  const lead = entry + Math.min(...entryTeeth.map(i => wrap(i * pitch - phase - entry)));
  const motor = (lead + travel) / rate;
  return {elapsed: 0, lead, rate, motor, duration: motor + lift + retract};
}

export function camProgress(cycle) {
  const angle = cycle.rate * cycle.elapsed - cycle.lead;
  const returned = cycle.elapsed - cycle.motor;
  // The rack begins travelling as its teeth enter the pinion. At release
  // lift it clear of the stationary teeth before sliding it back.
  const mesh = clamp((angle + entry) / (2 * entry)) * (1 - ease(returned / lift));
  const trip = clamp(angle / travel) * (1 - ease((returned - lift) / retract));
  const detector = ease(cycle.elapsed / Math.min(dropLimit, cycle.lead / cycle.rate));
  return {stalled: true, mesh, trip, detector};
}

// Contact of the third gear's eccentric rib with the rounded blade foot.
// Local origin is the gear centre. Dimensions in mm from the exported rig.
// The return spring holds the blade at its stop while the rib clears it.
// The rib points opposite this fixed datum at phase zero. Moving the
// contact along the blade must never rotate the gear on its shaft.
const camDatum = Math.atan2(.829, .559);
const face = Math.atan2(driveNumber('shutoff.face_y'), driveNumber('shutoff.face_x'));
const pivotX = driveNumber('shutoff.pivot_x'), pivotY = driveNumber('shutoff.pivot_y');
const foot = driveNumber('shutoff.foot_distance');
const footX = foot*Math.cos(face)-pivotX, footY = foot*Math.sin(face)-pivotY;
const eccentricity = driveNumber('shutoff.cam_offset');
const ribRadius = driveNumber('shutoff.rib_radius');
// The blade carries just the working arc of the circle centred at foot.
// The measured eccentric and the three gear centres stay fixed.
export const outAngle = driveNumber('shutoff.follower_angle') * Math.PI / 180;
export const shoeRadius = Math.hypot(
  pivotX + footX*Math.cos(outAngle)-footY*Math.sin(outAngle),
  pivotY + footX*Math.sin(outAngle)+footY*Math.cos(outAngle)
) - eccentricity - ribRadius;
export function camLift(phase) {
  const x = pivotX + eccentricity*Math.cos(camDatum+phase);
  const y = pivotY + eccentricity*Math.sin(camDatum+phase);
  function clears(lift) {
    const c = Math.cos(lift*outAngle), s = Math.sin(lift*outAngle);
    const dx = x + c*footX - s*footY, dy = y + s*footX + c*footY;
    return dx*dx + dy*dy >= (ribRadius+shoeRadius)**2;
  }
  if (clears(0)) return 0;
  let lo = 0, hi = 1;
  for (let i=0;i<16;i++) {
    const mid = (lo+hi)/2;
    if (clears(mid)) hi = mid; else lo = mid;
  }
  return hi;
}

export function shutoffWeights(role, phase, stage) {
  const {mesh, trip} = stage;
  if (role === 'release') return [['play', 1 - trip], ['shutoff_tripped', trip]];
  if (role === 'detector') {
    const drop = stage.detector ?? Math.max(mesh, trip);
    // The reel drags the spring-loaded detector against the rocking
    // follower. Its travel is limited by the moving stop, never the key.
    const pulled = (stage.pull ?? 0)*(1-drop), rock = camLift(phase);
    return [['play', pulled*(1-rock)], ['shutoff_out', pulled*rock], ['shutoff_meshed', 1-pulled]];
  }
  const rock = camLift(phase);
  return [['play', (1 - rock) * (1 - mesh)], ['shutoff_out', rock * (1 - mesh)], ['shutoff_meshed', mesh]];
}
