import {delayAtKey} from './engagement.mjs';
import {TAPE, TAPE_LENGTH_MM, windVelocity} from './tape.mjs';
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
export function shaftClock(state, seconds, afterRelease = 0, modeSpeed = 1) {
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
  // Only held searches limit coast to playback speed. From latched wind,
  // brake the outgoing tape to PLAY speed (forward) or zero (backward)
  // at pinch contact. The sign can differ from the key during a reversal.
  // The first PLAY stroke can follow winding straight from STOP, before
  // the operating state has sampled the fitted capstan speed.
  const limit = TAPE.speedMmPerS*(state.mode === 'play' ? modeSpeed : state.playbackScale);
  const direction = state.mode === 'rew' ? -1 : 1;
  let rollTo, velocity;
  if (state.stroke?.velocity != null && modeSpeed > 0 && state.media === 'loaded' &&
      state.view !== 'service' && !state.autoStop) {
    const {reversal,windToPlay,velocity:incoming} = state.stroke;
    const v = reversal || windToPlay ? incoming : Math.max(-limit,Math.min(limit,incoming));
    // If the user switches back before contact, conserve the remaining
    // speed until the matching gear engages and takes up the load.
    const goal = v*direction < 0 ? 0 : reversal ? v : direction*limit;
    velocity = v;
    if (wait > 0) {
      velocity += (goal-v)*Math.min(1,seconds/delayAtKey(state));
      const distance = (v+velocity)*wait/2;
      rollTo = Math.max(0,Math.min(1,state.tapePosition+distance/TAPE_LENGTH_MM));
    }
  }
  let idler = drive.area - before(state.stroke?.idlerDelay ?? 0);
  let tape = available, windSpeed;
  if (available > 0 && state.stroke && state.view !== 'service' && state.media === 'loaded' && (state.mode === 'ff' || state.mode === 'rew')) {
    // The wind tyre slips while accelerating the loaded reels, even when
    // the flywheel is already up to speed during cue or review. Integrate
    // pickup in drive travel so frame splits agree.
    // Only a reel already travelling in the requested direction contributes
    // to initial pickup. Contact and tyre travel remain independent of coast.
    const initialWind = state.stroke.windSpeed ?? (velocity*direction > 0
      ? Math.min(1,velocity/windVelocity(state.mode,rollTo ?? state.tapePosition,modeSpeed)) : 0);
    const pickup = ramp(initialWind, available, true, windPickup);
    windSpeed = pickup.speed;
    tape = pickup.area;
    idler -= available - tape;
  }
  return {motor:drive.area, wait, idler, tape, windSpeed, rollTo, velocity,
    coast:free.area + after.area, endSpeed:after.speed};
}
