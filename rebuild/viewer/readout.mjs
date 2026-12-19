// Measure displacements on either side of the same solver step, never across
// a seek, a reset or a pause. Rates are per simulated second, even in slow motion.
import {powerSource} from "./operating-state.mjs";
import {switchClosed} from "./flywheel.mjs";
import {SIDE_SECONDS, TAPE_LENGTH_MM} from "./tape.mjs";

function clock(t) {
  return [Math.floor(t/60),Math.floor(t%60)].map(n=>String(n).padStart(2,"0")).join(":");
}
export function readings(state, cam, delta, seconds) {
  const power = powerSource(state);
  const mode = !power ? "NO POWER" : state.autoStop ? "AUTO-STOP" :
    state.cue ? (state.cue === "ff" ? "CUE" : "REVIEW") : state.mode.toUpperCase();
  const rate = x => seconds > 0 ? x/seconds : 0;
  const rpm = x => Math.abs(rate(x)*30/Math.PI).toFixed(1) + " rpm";
  return {
    mode, clock:clock(state.tapePosition*SIDE_SECONDS) + " / " + clock(SIDE_SECONDS),
    tape:(rate(delta[0])*TAPE_LENGTH_MM/10).toFixed(2) + " cm/s",
    motor:rpm(delta[1]), flywheel:rpm(delta[2]), supply:rpm(delta[3]), takeup:rpm(delta[4]),
    cam:((cam*180/Math.PI%360+360)%360).toFixed(1) + "°",
    switch:switchClosed(state) ? "Closed" : "Open", power:power === "AA" ? "2× AA" : power || "None"
  };
}

export function createReadout({$, state, parts}) {
  const panel = $("modelValues"), button = $("readout");
  const fields = [...panel.querySelectorAll("[data-reading]")];
  let shafts, last = -Infinity, previous;
  const sample = () => [state.tapePosition,...shafts.map(p=>p.phase)];
  function update(now,dt) {
    if (panel.hidden || !previous) return;
    const values = sample();
    const data = readings(state, values[5], values.map((n,i)=>n-previous[i]),dt*state.speed);
    for (const field of fields) {
      const key = field.dataset.reading;
      if (state.paused && state.mode !== "stop" && field.textContent && ["tape","motor","flywheel","supply","takeup"].includes(key)) continue;
      if (field.textContent !== data[key]) field.textContent = data[key];
    }
    last = now;
    previous = null;
  }
  function sync() {
    button.setAttribute("aria-pressed",String(Boolean(state.readout)));
    panel.hidden = !state.readout || state.benchActive;
    last = -Infinity;
  }
  button.onclick = () => {
    state.readout = !state.readout;
    sync();
    if (!panel.hidden) {
      shafts ??= ["MTR-004","MEC-011","MEDIA-004","MEDIA-006","CAM-010"].map(id=>parts.find(p=>p.data.id === id));
      previous = sample();
      update(performance.now(),0);
    }
  };
  return {
    sync,
    before(now,moving) {
      if (!panel.hidden && (now-last >= 1000/15 || !moving)) previous = sample();
    },
    update
  };
}
