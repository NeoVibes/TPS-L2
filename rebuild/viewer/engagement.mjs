import config from '../config/model.json' with {type:'json'};
import {driveNumber} from './drive-numbers.mjs';

// Travel is expressed as weights of the exported PLAY, FF and REW poses.
// The key time is an estimate shared with STOP. Contact fractions are from
// sweeps of the fitted idler, pinch roller and winding tyre, rounded up.
export const KEY_TIME = config.viewer.stopCycle.press;
const modes = ['play','ff','rew'];
const rest = () => ({play:0,ff:0,rew:0});
const ease = x => x*x*(3-2*x);
const inverseEase = y => .5 - Math.sin(Math.asin(1-2*y)/3);
const pinchContact = driveNumber('engagement.pinch_contact');
const idlerContact = driveNumber('engagement.idler_contact');
const tyreContact = driveNumber('engagement.wind_tyre_contact');
const windMesh = driveNumber('engagement.wind_gear_mesh');

// The PLAY cap and joint finish their own stroke even when the head and
// pinch roller withdraw for cue or review. STOP cancels a held pointer
// immediately but only releases the latch at the end of the press.
function stepLatch(state, previous, seconds, snap) {
  const held = state.mode === 'play' || Boolean(state.cue) ||
    Boolean(previous?.held && state.stopCycle?.kind === 'stop' && !state.stopCycle.committed);
  const before = previous?.time ?? 0;
  const time = held ? Math.min(KEY_TIME, snap ? KEY_TIME : before + seconds)
                    : Math.max(0, snap ? 0 : before - seconds);
  const remaining = t => ease(held ? 1 - t / KEY_TIME : t / KEY_TIME);
  const left = remaining(time);
  return {held, time, alpha: left === 0 ? 1 : 1 - left / remaining(before)};
}
export function playLatchMotion(state) {
  const {held = state.mode === 'play' || Boolean(state.cue), alpha = 1} = state.stroke?.latch ?? {};
  return {held, alpha};
}

// Called once per animated frame. A new stroke can start partway through
// another. An unpowered key can still move. The tape and motor clocks are
// clipped separately by the operating state.
export function beginStroke(state, wallDt, snap = false) {
  const mode = state.mode;
  let stroke = state.stroke;
  const latch = stepLatch(state, stroke?.latch, state.paused ? 0 : wallDt * state.speed, snap);
  if (!stroke || mode !== stroke.mode) {
    const from = {...(stroke?.position ?? rest())};
    const duration = KEY_TIME * (mode === 'stop' ? Math.max(...Object.values(from)) : 1 - from[mode]);
    // A held search returns to an already latched PLAY. Pressing PLAY
    // directly from a latched wind instead brakes from the full tape speed.
    const search = (stroke?.mode === 'play' && state.cue === mode) ||
      (stroke?.cue && mode === 'play');
    const windToPlay = mode === 'play' && !stroke?.cue &&
      (stroke?.mode === 'ff' || stroke?.mode === 'rew');
    const reversal = (stroke?.mode === 'ff' && mode === 'rew') ||
      (stroke?.mode === 'rew' && mode === 'ff');
    const velocity = search || reversal || windToPlay ? stroke.velocity : undefined;
    stroke = state.stroke = {mode, cue:state.cue, reversal, windToPlay, velocity,
      duration, from, position:{...from}, elapsed:0};
  }
  stroke.latch = latch;
  const {from,position,duration} = stroke;
  const start = stroke.elapsed;
  stroke.start = start;
  stroke.snap = snap;
  stroke.elapsed = snap ? duration : Math.min(duration, start + (state.paused ? 0 : wallDt * state.speed));
  const a = duration ? ease(start/duration) : 1;
  const b = duration ? ease(stroke.elapsed/duration) : 1;
  // Interpolate from the current rigid link angle by the remaining fraction.
  stroke.alpha = b >= 1 ? 1 : (b-a)/(1-a);
  for (const key of modes) position[key] = from[key]*(1-b) + (key === mode ? b : 0);
  function wait(initial, goal) {
    if (snap || initial >= goal) return 0;
    return Math.max(0, duration * inverseEase((goal-initial)/(1-initial)) - start);
  }
  if (mode === 'play') {
    stroke.delay = wait(from.play,pinchContact);
    stroke.idlerDelay = wait(from.play,idlerContact);
  } else if (mode === 'ff' || mode === 'rew') {
    // When changing winding direction the tyre stays on the flywheel,
    // but the swinging gear must still reach its new mate.
    stroke.idlerDelay = wait(from.ff + from.rew,tyreContact);
    stroke.delay = Math.max(stroke.idlerDelay,wait(from[mode],windMesh));
  } else stroke.delay = stroke.idlerDelay = 0;
  stroke.ready = mode !== 'stop' && (snap || stroke.delay <= wallDt*state.speed + 1e-12);
  return stroke;
}
export const engaged = state => !state.stroke || (state.stroke.mode === state.mode && state.stroke.ready);
export const delayAtKey = state => state.stroke?.mode === state.mode ? state.stroke.delay : 0;
