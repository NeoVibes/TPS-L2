import config from '../config/model.json' with {type:'json'};
import {createOperatingState, advanceOperating} from './operating-state.mjs';
import {driveFrame, spinIncrement} from './motion-rules.mjs';
import {beginStroke} from './engagement.mjs';

export const TOUR_DURATIONS = config.viewer.tourSteps.map(step=>step.duration);
export const TOUR_SECONDS = TOUR_DURATIONS.reduce((a,b)=>a+b,0);
export function tourLocation(seconds) {
 let time=Math.max(0,Math.min(TOUR_SECONDS,Number(seconds)||0));
 for(let index=0;index<TOUR_DURATIONS.length;index++) {
  if(time<TOUR_DURATIONS[index]||index===TOUR_DURATIONS.length-1)return {index,offset:time,ended:seconds>=TOUR_SECONDS};
  time-=TOUR_DURATIONS[index];
 }
}

// Rebuild a seek from rest, using the very same switch, motor and drive
// contacts as the live player. A chapter boundary can split a key stroke.
export function tourMotion(seconds, steps, source, rotating, transmission) {
  const {speed, cells, dcSeated, batteryBypassed, motorCircuit} = source;
  const state = createOperatingState({speed, cells, dcSeated, batteryBypassed, motorCircuit, explode:0, radial:0});
  for (const p of rotating) p.phase = 0;
  const cam = rotating.find(p => p.data.id === config.roles.autoStop.cam);
  let remaining = seconds;
  for (const step of steps) {
    const dt = Math.min(remaining,step.duration);
    if (!(dt > 0)) break;
    state.view = step.view;
    state.mode = ['exploded','catalog'].includes(step.view) ? 'stop' : step.mode;
    state.media = step.media ?? 'loaded';
    beginStroke(state,dt);
    const frame = driveFrame(state,dt,cam,transmission);
    advanceOperating(state,dt,cam,frame);
    for (const p of rotating) p.phase += spinIncrement(p,frame,state);
    remaining -= dt;
  }
  return state;
}
