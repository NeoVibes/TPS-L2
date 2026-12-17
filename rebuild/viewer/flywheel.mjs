import {delayAtKey} from './engagement.mjs';
import {driveNumber} from './drive-numbers.mjs';

// With S901's leaf fully deflected the fitted buttons overlap slightly.
// First contact is at 1.18 / 1.194 mm. The overtravel in the key linkage,
// run-up and drag times are estimates, in simulated seconds.
const make = driveNumber('switch.s901.make_fraction');
const closedAt = driveNumber('switch.s901.full_throw_fraction');
const windPickup = driveNumber('fr_pulley.loaded_pickup');
const tripped = state => state.autoStop?.motor != null && state.autoStop.elapsed >= state.autoStop.motor - 1e-12;
export const RUN_UP = driveNumber('flywheel.run_up');
export const RUN_DOWN = driveNumber('flywheel.coast');
const throwOf = p => p.play + p.ff + p.rew;
export function switchTravel(state) {
  if (state.mode === 'stop' || tripped(state)) return 0;
  if (!state.stroke) return 1;
  return Math.min(1, throwOf(state.stroke.position) / closedAt);
}
export const switchClosed = state => switchTravel(state) >= make;
function makeDelay(stroke) {
  if (!stroke || stroke.snap) return 0;
  const from = throwOf(stroke.from);
  if (from >= make * closedAt) return 0;
  const x = (make * closedAt - from) / (1 - from);
  const at = stroke.duration * (.5 - Math.sin(Math.asin(1 - 2*x)/3));
  return Math.max(0, at - stroke.start);
}

// Exact integral of a constant net torque up to the speed governor, or
// bearing and belt drag down to rest. Distances are full-speed seconds.
function ramp(initial, seconds, powered, rise=RUN_UP) {
  const slope = powered ? 1 / rise : -1 / RUN_DOWN;
  const limit = Number(powered);
  const t = Math.min(seconds, (limit - initial) / slope);
  const speed = t < seconds ? limit : initial + slope * t;
  return {speed, area: (initial + speed) * t / 2 + limit * (seconds - t)};
}
export function shaftClock(state, seconds, afterRelease = 0) {
  const stopped = state.mode === 'stop';
  // A pre-latched pose without an animated key stroke is already running.
  const initial = state.driveSpeed ?? Number(!stopped && (!state.stroke || throwOf(state.stroke.from) >= make*closedAt));
  if (stopped) {
    const free = ramp(initial, seconds, false);
    return {motor:0, wait:0, idler:0, tape:0, coast:free.area, endSpeed:free.speed};
  }
  // The return spring finishes the trip on its own clock once the cam stops.
  if (tripped(state))
    return {motor:seconds, wait:0, idler:0, tape:0, coast:0, endSpeed:0};
  const beforeMake = Math.min(seconds, makeDelay(state.stroke));
  const free = ramp(initial, beforeMake, false);
  const run = t => ramp(free.speed, Math.max(0, t - beforeMake), true);
  const drive = run(seconds);
  const after = ramp(drive.speed, afterRelease, false);
  const before = at => run(Math.min(seconds, at)).area;
  const wait = before(delayAtKey(state));
  const available = drive.area - wait;
  let idler = drive.area - before(state.stroke?.idlerDelay ?? 0);
  let tape = available, windSpeed;
  if (state.stroke && state.view !== 'service' && state.media === 'loaded' && (state.mode === 'ff' || state.mode === 'rew')) {
    // The wind tyre slips while accelerating the loaded reels, even when
    // the flywheel is already up to speed during cue or review. Integrate
    // pickup in drive travel so frame splits agree.
    const pickup = ramp(state.stroke.windSpeed ?? 0, available, true, windPickup);
    windSpeed = pickup.speed;
    tape = pickup.area;
    idler -= available - tape;
  }
  return {motor:drive.area, wait, idler, tape, windSpeed,
    coast:free.area + after.area, endSpeed:after.speed};
}
