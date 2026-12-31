import {transmittedAngle} from './transmission.mjs';
import {engaged} from './engagement.mjs';
import {planShutoff} from './shutoff.mjs';
import {advanceTape, turnsBetween, TAPE} from './tape.mjs';
import {canAdvancePart} from './drive-motion.mjs';
import {AUTO_STOP, isTapeMoving, transportClock, windEnd} from './operating-state.mjs';

import config from '../config/model.json' with {type:'json'};
// Which parts turn, and what the shut-off lever does, in each transport mode.
// roles.tapeDragged lists, per mode, the reel side that only the tape turns: the supply side in PLAY and FF, the
// take-up side in REW. With no cassette seated nothing turns them. A stalled reel (automatic shut-off) and what
// turns with it stand still too.
const dragged = Object.fromEntries(Object.entries(config.roles.tapeDragged).map(([mode, ids]) => [mode, new Set(ids)]));
const reelDriven = new Set(config.roles.reelDriven);
export function spinStopped(id, mode, state) {
  return Boolean(state.autoStop) && reelDriven.has(id) || (state.view === 'service' || state.media !== 'loaded') && Boolean(dragged[mode]?.has(id));
}
// The shut-off lever rides the cam on the third gear whatever the mode: the gear turns in PLAY, FF and REW and keeps
// its angle in STOP, and the lever stands in the same place in all four. The forward take-up shaft pulls the detector in PLAY and FF. Only PLAY can trip.
export function shutOffStaged(role, mode) { return mode === 'play' || role === 'lever' || (mode === 'ff' && role === 'detector'); }

// Compute the interval before advancing the transport. A slow frame can span
// the end of a side, the entire auto-stop stroke or the end of a key press.
export function driveFrame(state, wallSeconds, cam = null, transmission = null) {
  const clock = transportClock(state, wallSeconds, transmission?.[state.mode]?.speed ?? 0);
  const {motor:requested, wait, coast} = clock;
  // Only the permanently coupled train can run on after the key releases.
  const mode = clock.mode === 'stop' && coast ? 'play' : clock.mode;
  const train = transmission?.[mode];
  if (!train?.shaft) {
    return {mode, motor:0, tape:0, idler:0, turns:null, train, coast:0,
      clock:{...clock, motor:0, tape:0, idler:0, coast:0, endSpeed:0},
      travel:{position:state.tapePosition, used:0, end:false}};
  }
  const speed = train.speed;
  const camDriven = Math.abs(train.rate.get(config.roles.autoStop.cam) ?? 0) > 0;
  let motor = requested, tape = clock.tape, turns = null, idler = clock.idler;
  if (!requested) return {mode,motor:0,tape:0,idler:0,turns,train,clock,coast};
  let travel = null;
  if (isTapeMoving(state) && !speed) {
    tape = 0;
    travel = {position:state.tapePosition, used:0, end:false};
  } else if (isTapeMoving(state) || clock.rollTo !== undefined) {
    const start = clock.rollTo ?? state.tapePosition;
    const step = tape ? advanceTape(start, mode, tape*speed, TAPE.windRadPerS) :
      {position:start, used:0, end:mode === 'rew' ? start === 0 : start === 1};
    turns = turnsBetween(state.tapePosition,step.position,mode);
    tape = speed > 0 ? step.used/speed : 0;
    travel = {...step, used:tape};
    if (step.end) {
      if (mode === 'play' && camDriven && engaged(state)) {
        const throughStall = wait + tape;
        motor = Math.min(requested,throughStall + (planShutoff(cam,throughStall).motor ?? AUTO_STOP.detect + AUTO_STOP.trip));
      } else if (mode !== 'play') idler -= clock.tape - tape;
    }
  } else if (windEnd(state)) {
    // A rapid second reversal can select a reel already at its limit.
    // The tyre still turns until the swinging gear reaches that reel.
    tape = 0;
    idler = state.stroke?.reversal ? Math.max(0,idler-clock.tape) : 0;
  } else if (camDriven && state.view !== 'service' && (state.autoStop || (engaged(state) && mode === 'play' && state.media === 'loaded' && state.tapePosition >= 1))) {
    tape = 0;
    const cycle = state.autoStop || planShutoff(cam,wait);
    motor = Math.min(requested, Math.max(0, wait + (cycle.motor ?? AUTO_STOP.detect + AUTO_STOP.trip) - cycle.elapsed));
  }
  idler = Math.max(0,idler - (requested-motor));
  // Without a seated cassette the clutch spindle couples as soon as the
  // tyre touches. It has no tape load to hold it until pinch engagement.
  const takeup = mode === 'play' && (state.view === 'service' || state.media !== 'loaded') ? idler : tape;
  // Backward coast on Review release cannot pull the forward detector.
  const forward = clock.rollTo < state.tapePosition ? turnsBetween(clock.rollTo,travel.position) : turns;
  const drag = mode !== 'rew' && (takeup > 0 || forward?.takeup) ?
    Math.abs(transmittedAngle(train,'DRV-104',train.shaft*takeup,forward)) : 0;
  return {mode,motor,tape,takeup,idler,turns,train,travel,clock,coast,drag};
}

const forwardIdler = new Set(['FWD-020','FWD-021','CLT-030']);
const windingTrain = new Set(['DRV-012','DRV-013','DRV-021','DRV-023']);

export function spinIncrement(part, frame, state) {
  const {mode,motor,tape,turns} = frame;
  const {data,spin} = part, rate = spin[mode];
  if (!frame.train || !(motor || frame.coast) || !rate || !canAdvancePart(data,state)) return 0;
  // The final fraction of a revolution still counts if the reel has just
  // stalled. The motor and clutch drum continue until the trip releases.
  const separated = state.view === 'service';
  if ((separated || state.media !== 'loaded') && dragged[mode]?.has(data.id)) return 0;
  const id = data.id;
  const followsTyre = mode === 'play' ? forwardIdler.has(id) : windingTrain.has(id);
  const followsReel = reelDriven.has(id) || id === 'CLT-030';
  const reelTravel = id === 'BAY-061' ? tape : (frame.takeup ?? tape);
  const seconds = followsTyre ? (frame.idler ?? motor) : followsReel ? reelTravel : motor + (frame.coast ?? 0);
  // During a changeover the loaded reel followers can turn with the
  // tape even when their incoming drive has not made contact yet.
  if (!seconds && !(turns && frame.train.reelRatio.has(id))) return 0;
  return transmittedAngle(frame.train,id,frame.train.shaft*seconds,turns);
}
