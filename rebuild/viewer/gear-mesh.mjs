// The two stages on FF/REW gear A engage different wheels as its arm swings.
// Keep the arm motion exported by Blender. Modify only displayed rotations of
// the winding train, leaving both reel angles and the time integrators intact.
import {driveNumber} from './drive-numbers.mjs';

const windATeeth = driveNumber('gear.fr_gear_a.teeth');
const windASmall = driveNumber('gear.fr_gear_a_small_tier.teeth');
const windBTeeth = driveNumber('gear.fr_gear_b.teeth');
const windPinion = driveNumber('gear.fr_pulley_pinion.teeth');
const takeupTeeth = driveNumber('gear.takeup.teeth');
const supplyBTeeth = driveNumber('gear.s_gear_b.teeth');
const onset = driveNumber('gear.wind.index_onset');
const blendWidth = driveNumber('gear.wind.index_blend_width');

const TAU = 2 * Math.PI;
const wrap = x => x - TAU * Math.round(x / TAU);
const yaw = q => 2 * Math.atan2(q.z, q.w);
const axisSign = p => Math.sign(p.reference.axis.clone().applyQuaternion(p.poses.stop.q).z);
const centre = (p, pose) => p.reference.center.clone().multiply(p.poses.stop.s)
  .applyQuaternion(pose?.q ?? p.baseQ).add(pose?.p ?? p.baseP);
const bearing = v => Math.atan2(v.y, v.x);
const radial = v => Math.hypot(v.x, v.y);

export function createWindMesh(parts) {
  const angles = new Map();
  const find = id => parts.find(p => p.data.id === id);
  const [a, b, pinion, tyre, takeup, supply] = ['DRV-012', 'DRV-013', 'DRV-021', 'DRV-023', 'DRV-014', 'DRV-011'].map(find);
  const train = [a, b, pinion, tyre, takeup, supply];
  // An edited kit can omit or replace parts, axes or mode poses.
  if (train.some(p => !p?.reference || !p.poses?.stop || !p.poses.ff || !p.poses.rew ||
    Math.abs(p.reference.axis.clone().applyQuaternion(p.poses.stop.q).z) < .999)) return () => angles;
  const signA = axisSign(a);
  const mate = (wheel, mode, armTeeth, wheelTeeth) => {
    const d = centre(wheel, wheel.poses[mode]).sub(centre(a, a.poses[mode]));
    return {wheel, armTeeth, wheelTeeth, sign: axisSign(wheel), distance: radial(d), angle: bearing(d),
      a0: yaw(a.poses[mode].q), wheel0: yaw(wheel.poses[mode].q)};
  };
  const mates = [mate(takeup, 'ff', windATeeth, takeupTeeth), mate(supply, 'rew', windASmall, supplyBTeeth)];
  const driven = [[a, 1], [b, -signA * axisSign(b) * windATeeth / windBTeeth],
    [pinion, signA * axisSign(pinion) * windATeeth / windPinion], [tyre, signA * axisSign(tyre) * windATeeth / windPinion]];
  let offset = 0, lastMate, lastWeight = 0;
  return function solve(reset = false) {
    if (reset) {
      offset = 0; lastMate = undefined; lastWeight = 0;
      for (const m of mates) m.index = undefined;
    }
    // Compute both residuals before applying any shared display correction.
    // In particular, track the last displayed tooth even while clear.
    for (const m of mates) {
      const d = centre(m.wheel).sub(centre(a));
      m.clearance = radial(d) - m.distance;
      const arm = wrap(yaw(a.baseQ) - m.a0);
      const other = wrap(yaw(m.wheel.baseQ) - m.wheel0) + m.sign * m.wheel.phase;
      const swing = wrap(bearing(d) - m.angle);
      m.error = (m.armTeeth + m.wheelTeeth) * swing - m.armTeeth * (arm + signA * (a.phase + offset)) - m.wheelTeeth * other;
    }
    const active = mates.find(m => m.clearance < onset);
    // Include the clear endpoint of a release. An immediate jump to the
    // other wheel must take priority over a departing mate.
    const m = active ?? (lastWeight === 1 ? lastMate : undefined);
    let delta = 0, weight = 0;
    if (m) {
      const x = Math.max(0, Math.min(1, (onset - m.clearance) / blendWidth));
      weight = x * x * (3 - 2 * x);
      const previous = m === lastMate ? lastWeight : 0;
      // Nearest tooth at the previous displayed pose, not the new free
      // phase. Otherwise fast reversal can skip whole teeth between keys.
      if (weight === 1 || previous === 1) {
        delta = (m.error - (m.index ?? Math.round(m.error / TAU)) * TAU) / (m.armTeeth * signA);
        if (active) weight = 1;
      } else if (weight > previous) {
        delta = (weight - previous) / (1 - previous) * wrap(m.error) / (m.armTeeth * signA);
      }
    }
    for (const w of mates) w.index = Math.round((w.error - delta * w.armTeeth * signA) / TAU);
    offset += delta;
    lastMate = active; lastWeight = weight;
    for (const [p, ratio] of driven) angles.set(p.data.id, (a.phase + offset) * ratio);
    return angles;
  };
}
