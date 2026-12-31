import {shaftClock} from './flywheel.mjs';
import {engaged} from './engagement.mjs';
import {planShutoff, camProgress} from './shutoff.mjs';
import config from '../config/model.json' with {type:'json'};
import {advanceTape, SIDE_SECONDS, TAPE, windVelocity} from './tape.mjs';
import {driveNumber} from './drive-numbers.mjs';

const preload = driveNumber('dc_jack.battery_preload');
const detectorTravel = driveNumber('shutoff.detector_travel') * Math.PI / 180;

// Shared exhibit transport state. Presentation (views, sections and separation)
// deliberately lives elsewhere. These interlocks describe this demonstration,
// not a newly verified claim about the TPS-L2's concealed mechanism.
export const OPERATING_POLICY=Object.freeze(config.viewer.operatingPolicy);
// The transport modes and the way each moves the tape: forward, or back. How fast follows from the tape (tape.mjs).
const recording = value => ['local','tone'].includes(value) ? value : 'music';
export const TRANSPORT_RATES=Object.freeze({stop:0,play:1,ff:1,rew:-1});
const clamp = (value, min, max, fallback = min) => Number.isFinite(Number(value)) ? Math.max(min, Math.min(max, Number(value))) : fallback;
const defaults = () => ({
  cells: true, dcSeated: false, batteryBypassed: false,
  mode: 'stop', door: false, batteryOpen: false, media: 'loaded', paused: false, speed: config.viewer.defaultSpeed,
  tapePosition: 0, tapeDuration: SIDE_SECONDS, tapeRevision: 0,
  volumeLeft: .5, volumeRight: .5, toneTouched: true, tone: 'high', hotline: false,
  audioEnabled: false, muted: false, audioSource: 'music',   // the tape's music, or the generated test tone; not remembered
  stopCycle: null, stopTravel: 0, ejectNeedsOpenCover: false,
  autoStop: null, cue: null, stroke: null, driveSpeed: null, playbackScale: 1, detectorPull: 0,
});

// Timing and the existing 1 mm stroke are illustrative. Sony's user sequence
// establishes release first, then a separate eject press with the lid open.
export const STOP_CYCLE = Object.freeze(config.viewer.stopCycle);
// Continuity of the installed motor circuit, independent of which parts
// are visible. S901 closes the return during the stroke (shaftClock).
// The two FG leads are feedback, not the motor's power leads.
export function motorCircuit(parts) {
  const ids = new Set(parts.map(p=>p.data.id));
  const fitted = (...list) => list.every(id=>ids.has(id));
  // L601 has a winding on each brush lead. The black lead returns
  // through Q603 to common. IC601 pin 7 drives Q603 through R608.
  const feed = fitted('JCK-35','WIR-PWR-02','SB-001','WIR-611','WIR-MTR-01');
  const armature = fitted('MTR-031','MTR-025','MTR-026','MTR-027','MTR-028','MTR-029','MTR-020','MTR-032');
  const driver = fitted('IC-601','RES-608','TR-603');
  const back = fitted('WIR-MTR-02','WIR-612','WIR-PWR-07','SWT-002','SWT-004','SWT-005','SWT-003','WIR-PWR-06','JCK-13');
  const connected = feed && armature && driver && back && fitted('MTR-010');
  return {
    'DC IN': connected,
    AA: connected && fitted('AA-001','AA-002','BAT-010','BAT-011','BAT-020','BAT-021',
      'WIR-PWR-09','WIR-PWR-04','JCK-36','WIR-PWR-05')
  };
}
// The plug lifts the normally closed contact. The exact electrical
// transfer point is unknown, so DC is assumed live only when fully seated.
export function powerSource(state) {
  const source = state.dcSeated ? 'DC IN' : state.cells && !state.batteryBypassed ? 'AA' : null;
  return source && (!state.motorCircuit || state.motorCircuit[source]) ? source : null;
}
// The tab stays against the lug for the first 8.75% of the leaf travel.
// Measured on the CNJ901 model. Convert that deflection to plug travel
// using the animation curve so a change of sample rate preserves timing.
export function batteryReleasePosition(curve) {
  const samples = curve?.samples ?? [];
  const i = samples.findIndex(s => s.weight > preload);
  if (i < 0) return 1;
  if (!i) return 0;
  const a = samples[i-1], b = samples[i];
  return a.value + (b.value-a.value)*(preload-a.weight)/(b.weight-a.weight);
}
export function updateJack(state, motion, releasePosition) {
  const before = powerSource(state);
  const inside = motion?.shown === 'DC IN';
  state.dcSeated = inside && motion.insertion >= 1;
  state.batteryBypassed = inside && motion.insertion > releasePosition;
  return powerSource(state) !== before;
}

export function transportInterval(state, seconds) {
  if (state.paused || !powerSource(state) || !canTransportRun(state)) return {mode: state.mode, seconds: 0};
  const cycle = state.stopCycle;
  const available = cycle?.kind === 'stop' && !cycle.committed
    ? Math.max(0, (STOP_CYCLE.press - cycle.elapsed) / state.speed) : seconds;
  return {mode: state.mode, seconds: Math.min(seconds, available)};
}
export function transportClock(state, wallSeconds, modeSpeed = 1) {
  const {mode, seconds} = transportInterval(state, wallSeconds);
  const tail = state.stopCycle?.kind === 'stop' && !state.stopCycle.committed && seconds > 0
    ? (wallSeconds - seconds) * state.speed : 0;
  const shaft = shaftClock(state, seconds * state.speed, tail, modeSpeed);
  if (!powerSource(state)) shaft.endSpeed = 0;
  return {mode, seconds, ...shaft};
}
export function cancelStopCycle(state) { state.stopCycle = null; state.stopTravel = 0; }

// Automatic shut-off. When a side runs out in PLAY the take-up reel stalls. Nothing then drags the detection
// lever, the shut-off lever's teeth come into mesh with the third gear, the gear carries the lever along,
// and the lever lets the FWD button go. The times are those of the third gear at the rate the viewer turns it.
export const AUTO_STOP = Object.freeze(config.viewer.autoStop);
export function cancelAutoStop(state) { state.autoStop = null; }
export function autoStopProgress(state) {
  if (state.autoStop?.rate) return camProgress(state.autoStop);
  const cycle = state.autoStop, ease = (x) => { const t = Math.max(0, Math.min(1, x)); return t*t*(3-2*t); };
  return cycle ? {stalled: true, mesh: ease(cycle.elapsed / AUTO_STOP.detect), trip: ease((cycle.elapsed - AUTO_STOP.detect) / AUTO_STOP.trip)} : {stalled: false, mesh: 0, trip: 0};
}
const reelStalled = (state) => state.view !== 'service' && state.mode === 'play' && state.media === 'loaded' && state.tapePosition >= 1 - 1e-12 && canTransportRun(state);

function normalize(state) {
  state.mode = Object.hasOwn(TRANSPORT_RATES, state.mode) ? state.mode : 'stop';
  state.door = Boolean(state.door);
  state.batteryOpen = Boolean(state.batteryOpen);
  state.media = ['loaded', 'ejected', 'removed'].includes(state.media) ? state.media : 'loaded';
  state.paused = Boolean(state.paused);
  state.speed = clamp(state.speed, ...config.viewer.speedRange, config.viewer.defaultSpeed);
  state.tapePosition = clamp(state.tapePosition, 0, 1);
  state.tapeDuration = SIDE_SECONDS;   // the side the tape gives; not set from outside
  state.tapeRevision = Math.max(0, Math.floor(Number(state.tapeRevision) || 0));
  state.volumeLeft = clamp(state.volumeLeft, 0, 1, .5);
  state.volumeRight = clamp(state.volumeRight, 0, 1, .5);
  state.tone = state.tone === 'low' ? 'low' : 'high';
  for (const key of ['hotline', 'audioEnabled', 'muted', 'toneTouched']) state[key] = Boolean(state[key]);
  state.audioSource = recording(state.audioSource);
  return state;
}

export function createOperatingState(initial = {}) {
  return normalize({ ...defaults(), ...initial });
}

export function resetOperating(state) {
  // Do not overwrite camera, tour, selection, or other presentation fields.
  return Object.assign(state, defaults());
}

export function canTransportRun(state) {
  return !['exploded', 'catalog'].includes(state.view) && !(state.explode > 0 || state.radial > 0);
}

// The locked wind key does not pop up when the tape runs out. The drive
// can still turn upstream of the slipping tyre until STOP is pressed.
export function windEnd(state) {
  return state.media === 'loaded' && state.view !== 'service' &&
    ((state.mode === 'ff' && state.tapePosition >= 1) || (state.mode === 'rew' && state.tapePosition <= 0));
}
export function isTapeMoving(state) {
  return Boolean(powerSource(state)) && canTransportRun(state) && state.media === 'loaded' && state.view !== 'service' && !state.paused && state.mode !== 'stop' && !state.autoStop && engaged(state) && !windEnd(state);
}

export function dispatchOperating(state, action) {
  switch (action?.type) {
    case 'cue-start':
      if (state.mode !== 'play' || state.stopCycle || !canTransportRun(state) || !['ff','rew'].includes(action.mode)) break;
      cancelAutoStop(state);
      state.cue = state.mode = action.mode;
      state.paused = false;
      state.ejectNeedsOpenCover = false;
      break;
    case 'cue-end':
      if (!state.cue || (action.mode && action.mode !== state.cue)) break;
      if (state.mode === state.cue && !state.stopCycle && canTransportRun(state)) state.mode = 'play';
      state.cue = null;
      break;
    case 'transport':
      if (Object.hasOwn(TRANSPORT_RATES, action.mode) && (action.mode === 'stop' || canTransportRun(state))) {
        cancelStopCycle(state); cancelAutoStop(state); state.ejectNeedsOpenCover = false;
        state.cue = null;
        state.mode = action.mode;
        state.paused = false;
      }
      break;
    case 'stop-eject':
      if (!canTransportRun(state) || state.stopCycle) break;
      state.cue = null;
      state.stopCycle = {kind: state.mode === 'stop' ? 'eject' : 'stop', elapsed: 0, committed: false};
      state.stopTravel = 0; state.ejectNeedsOpenCover = false;
      state.paused = false;
      state.hotline = false;
      break;
    case 'door':
      state.ejectNeedsOpenCover = false;
      state.door = action.open === undefined ? !state.door : Boolean(action.open);
      if (!state.door && state.media === 'ejected') state.media = 'loaded';
      break;
    case 'cassette':
      if (state.door) {
        state.media = (action.inserted === undefined ? state.media === 'removed' : action.inserted) ? 'loaded' : 'removed';
      }
      break;
    case 'battery-door':
    case 'battery-latch':
      state.batteryOpen = action.open === undefined ? !state.batteryOpen : Boolean(action.open);
      break;
    case 'pause': state.paused = action.paused === undefined ? !state.paused : Boolean(action.paused); break;
    case 'seek':
      state.tapePosition = clamp(action.position, 0, 1, state.tapePosition);
      state.tapeRevision += 1;
      if (!reelStalled(state)) cancelAutoStop(state);
      break;
    case 'speed': state.speed = clamp(action.value, ...config.viewer.speedRange, state.speed); break;
    case 'volume':
      if (action.channel === 'left' || action.channel === 'right') state[action.channel === 'left' ? 'volumeLeft' : 'volumeRight'] = clamp(action.value, 0, 1);
      break;
    case 'tone': state.toneTouched = true; state.tone = action.value === 'low' ? 'low' : 'high'; break;
    case 'hotline': state.hotline = action.active === undefined ? !state.hotline : Boolean(action.active); break;
    case 'audio-enable': state.audioEnabled = action.enabled === undefined ? !state.audioEnabled : Boolean(action.enabled); break;
    case 'audio-source': state.audioSource = recording(action.value); break;   // keeps tape position, mode, speed and volume
    case 'mute': state.muted = action.muted === undefined ? !state.muted : Boolean(action.muted); break;
    case 'reset': return resetOperating(state);
    default: break;
  }
  return normalize(state);
}

export function advanceOperating(state, dt, cam = null, frame = null) {
  const seconds = Number(dt);
  if (!Number.isFinite(seconds) || seconds <= 0) return state;
  // Changes to tape/media/presentation can make an existing shut-off obsolete.
  // Reconcile it before isTapeMoving(), or the entire next interval is lost.
  if (state.autoStop && !reelStalled(state)) cancelAutoStop(state);
  const clock = frame?.clock ?? transportClock(state, seconds);
  state.driveSpeed = clock.endSpeed;
  if (frame?.train && frame.mode === 'play') state.playbackScale = frame.train.speed;
  const camDriven = frame ? Boolean(frame.train?.rate.get(config.roles.autoStop.cam)) : !cam || cam.spin?.play?.rate > 0;
  if (!camDriven) cancelAutoStop(state);
  const delay = clock.wait;
  if (clock.windSpeed !== undefined) state.stroke.windSpeed = clock.windSpeed;
  const tapeTime = clock.tape;
  let stalledFor = clock.motor / state.speed;
  let velocity = clock.rollTo === undefined ? undefined : clock.velocity;
  // A coasting tape can reach its limit before the pinch engages. Only
  // the powered interval below can start or advance automatic shut-off.
  if (clock.rollTo !== undefined) state.tapePosition = clock.rollTo;
  if (isTapeMoving(state)) {
    const moved = frame?.travel ?? advanceTape(state.tapePosition, state.mode, tapeTime, TAPE.windRadPerS);
    state.tapePosition = moved.position;
    // A frame can contain motion in both directions. The terminal rate,
    // not the net distance, determines what happens on a rapid key change.
    if (moved.used > 0) velocity = state.mode === 'play' ? TAPE.speedMmPerS*state.playbackScale :
      windVelocity(state.mode,moved.position,(frame?.train.speed ?? 1)*(clock.windSpeed ?? 1));
    if (moved.end && state.mode === 'play' && camDriven) {
      state.autoStop = planShutoff(cam,delay + moved.used);
      stalledFor = Math.max(0, (tapeTime - moved.used) / state.speed);
    }
  }
  if (state.stroke && !state.paused) {
    state.stroke.velocity = state.tapePosition > 0 && state.tapePosition < 1 ? velocity : undefined;
  }
  if (camDriven && !state.autoStop && reelStalled(state) && engaged(state) && !state.paused && powerSource(state)) {
    state.autoStop = planShutoff(cam,delay);
    stalledFor = tapeTime / state.speed;
  }
  if (state.autoStop) {
    if (!reelStalled(state)) cancelAutoStop(state);
    else if (!state.paused && powerSource(state)) {
      state.autoStop.elapsed += Math.min(stalledFor, clock.seconds) * state.speed;
      if (state.autoStop.elapsed >= (state.autoStop.motor ?? AUTO_STOP.detect + AUTO_STOP.trip) - 1e-12) state.driveSpeed = 0;
      if (state.autoStop.elapsed >= (state.autoStop.duration ?? AUTO_STOP.detect + AUTO_STOP.trip) - 1e-12) { state.mode = 'stop'; state.hotline = false; cancelAutoStop(state); }
    }
  }
  if (frame && !state.paused) {
    // Seven degrees of forward clutch travel take up the detector spring.
    // The cam limits the actual angle. A stalled wind reel cannot pull it.
    const pulled = (state.mode === 'play' || state.mode === 'ff') && powerSource(state) && !windEnd(state);
    state.detectorPull = pulled ? Math.min(1, state.detectorPull + (frame.drag ?? 0)/detectorTravel) : 0;
  }
  if (!canTransportRun(state)) cancelStopCycle(state);
  const cycle = state.stopCycle;
  if (cycle && !state.paused) {
    cycle.elapsed += seconds * state.speed;
    if (!cycle.committed && cycle.elapsed >= STOP_CYCLE.press - 1e-12) {
      if (cycle.kind === 'stop') state.mode = 'stop';
      else if (state.door && state.media === 'loaded') state.media = 'ejected';
      else if (!state.door && state.media !== 'removed') state.ejectNeedsOpenCover = true;
      cycle.committed = true;
    }
    const {press,hold,release} = STOP_CYCLE, t = cycle.elapsed;
    const linear = t < press ? t / press : t < press + hold ? 1 : Math.max(0, 1 - (t-press-hold)/release);
    state.stopTravel = linear*linear*(3-2*linear);
    if (t >= press+hold+release-1e-12) cancelStopCycle(state);
  }
  return state;
}
