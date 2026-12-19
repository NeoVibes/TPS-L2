// The page's start-up: wires every button, menu and key to its function, then starts the viewer.
// The work itself is in the app-*.mjs modules beside this file; shared state lives in app-core.mjs.
import config from "../config/model.json" with { type: "json" };
import {copyTarget} from "./part-information.mjs";
import {TOUR_SECONDS} from "./tour-timeline.mjs";
import {GRAPHICS_CONTROLS, markGraphicsUnavailable, saveViewerPreferences, motionCueEnabled, $, state, model, camera, V, audio, metrics, invalidate, cam, reset, init, packages, transport, views, inspect, tour} from "./app-core.mjs";

for (const b of document.querySelectorAll("button[data-mode]")) transport.bindTransportButton(b);
for (const b of document.querySelectorAll("button[data-view]")) b.onclick = () => { cancelPending(); views.setView(b.dataset.view); };
for (const b of document.querySelectorAll("[data-category]")) b.onclick = () => views.focusCategory(b.dataset.category);
$("tapeSide").onclick = () => inspect.toggleTapeSide();
$("driveClose").onclick = () => inspect.toggleDriveView();
$("transportBoards").onclick = () => inspect.toggleBoards();
$("seeTransport").onclick = () => inspect.focusContext("transport");
$("inspectCassette").onclick = () => inspect.focusContext("cassette");
$("cassetteVariant").onchange = (e) => {
  if (state.graphicsUnavailable) { state.cassetteVariant = e.target.value; inspect.refreshPartInformation(); }
  else packages.setCassetteVariant(e.target.value);
};
$("batteryDoor").onclick = () => { clearTimeout(pendingCells); transport.modelAction(config.roles.batteryDoor[0], "click"); };
$("eject").onclick = transport.stopEject;
$("door").onclick = () => transport.modelAction(config.roles.door[0], "click");
$("cassette").onclick = () => transport.cassetteAction(state.media === "removed");
$("insertCassette").onclick = event => transport.cassetteAction(true, event.detail === 0);
$("insertCells").onclick = event => transport.cellsAction(true, event.detail === 0);
let pendingCells = 0;
function cancelPending() {
  clearTimeout(pendingCells);
  transport.cancelCassette();
  transport.cancelCells();
}
$("cells").onclick = event => {
  clearTimeout(pendingCells);
  tour.clear();
  const put = !state.cells;
  // In the assembled player the cells come out beside it and go back the same way.
  if (transport.cellsAction(put, event.detail === 0)) return;
  if (state.batteryOpen) views.setCells(put);
  else {
    transport.modelAction(config.roles.batteryDoor[0], "click");
    pendingCells = setTimeout(() => {
      if (state.benchActive || state.graphicsUnavailable || state.tour >= 0 || state.explode || state.radial) return;
      if (state.batteryOpen) views.setCells(put);
      views.sync();
    }, 900);
  }
};
$("takeApart").onclick = () => {
  cancelPending();
  menus.forEach(m=>m.set(false));
  if(document.body.classList.contains("solo"))setSolo(false);
  cam.bench?.enter();
};
function togglePause() {
  if (state.tour >= 0 && tour.position >= TOUR_SECONDS) {
    state.tapeRevision++;
    tour.seek(0);
  }
  transport.operation({ type: "pause" });
  views.sync();
}
$("pause").onclick = togglePause;
$("reset").onclick = () => { cancelPending(); reset(); };
$("spread").oninput = (e) => { cancelPending(); views.setSeparation(+e.target.value / 100); };
$("motionCues").onchange = (e) => {
  motionCueEnabled.value = e.target.checked ? 1 : 0;
  saveViewerPreferences();
  invalidate();
};
$("speed").oninput = (e) => {
  transport.operation({ type: "speed", value: +e.target.value });
  if (state.tour >= 0) {
    state.tapeRevision++;
    tour.seek(tour.position);
    audio.sync(state);
  }
  $("speedValue").textContent = state.speed.toFixed(2) + "×";
};
$("search").oninput = inspect.search;
$("focus").onclick = inspect.focusPart;
$("isolate").onclick = () => {
  state.isolate = !state.isolate;
  views.updateVisibility();
  inspect.focusPart();
};
$("closeInspector").onclick = () => inspect.dismiss();
$("showAll").onclick = () => {
  state.isolate = false;
  state.subsystem = "all";
  $("subsystem").value = "all";
  inspect.clearInspectionContext();
  inspect.select(null);
  views.updateVisibility();
  cam.preset(state.view);
  views.sync();
};
$("tour").onclick = () => {
  cancelPending();
  if (state.tour >= 0) {
    tour.clear();
    views.sync();
  } else {
    reset();
    if (document.body.dataset.drawer === "parts" || narrow.matches) views.setDrawer("");   // its caption shows over the model
    views.setUIMode("tour");
    tour.seek(0);
  }
};
$("tourNext").onclick = () => {
  state.tapeRevision++;
  tour.seek(tour.steps.slice(0, state.tour + 1).reduce((sum, s) => sum + s.duration, 0));
};
// The model alone: the page's rows and drawers go, and the browser's full screen is used where it has one.
function setSolo(on) {
  document.body.classList.toggle("solo", on);
  const label = on ? "Show the controls again" : "Show the model alone";
  $("fullscreen").setAttribute("aria-pressed", String(on));
  $("fullscreen").setAttribute("aria-label", label);
  $("fullscreen").title = label;
  if (on && !document.fullscreenElement) document.documentElement.requestFullscreen?.()?.catch(() => {
  });
  if (!on && document.fullscreenElement) document.exitFullscreen?.();
  invalidate();
}
$("fullscreen").onclick = () => setSolo(!document.body.classList.contains("solo"));
document.addEventListener("fullscreenchange", () => {
  if (!document.fullscreenElement) setSolo(false);
});
// The drawers, one at a time.
for (const b of document.querySelectorAll("button[data-drawer]")) b.onclick = () => views.setDrawer(document.body.dataset.drawer === b.dataset.drawer ? "" : b.dataset.drawer);
$("closeDrawer").onclick = () => views.setDrawer("");
$("viewMenu").onchange = (e) => { cancelPending(); views.setView(e.target.value); };
// The two popup menus of the bottom row. A press anywhere else closes them.
const menus = [["actionsButton", "actionsMenu"], ["moreControls", "moreMenu"]].map(([button, menu]) => {
  const set = (open) => {
    $(menu).hidden = !open;
    $(button).setAttribute("aria-expanded", String(open));
  };
  $(button).onclick = () => set($(menu).hidden);
  document.addEventListener("pointerdown", (e) => {
    if (!$(menu).hidden && !$(menu).contains(e.target) && !$(button).contains(e.target)) set(false);
  });
  return { set, get open() { return !$(menu).hidden; } };
});
// In a narrow window the version, the sound choice, the volume and the tone go into the More menu.
const narrow = matchMedia("(max-width: 939px)");
function placeControls() {
  (narrow.matches ? $("moreMenu") : $("versionSlot")).append($("exteriorVersion"));
  (narrow.matches ? $("moreMenu") : $("soundSlot")).append($("soundGroup"));
  if (!narrow.matches) menus[1].set(false);
}
narrow.addEventListener("change", placeControls);
placeControls();
$("toggleLabels").onclick = () => {
  state.labels = !state.labels;
  saveViewerPreferences();
  $("toggleLabels").setAttribute("aria-pressed", state.labels);
  invalidate();
};
$("orbitCamera").onclick = () => cam.setPanMode(false);
$("panCamera").onclick = () => cam.setPanMode(true);
$("zoomIn").onclick = () => cam.handleKey("+");
$("zoomOut").onclick = () => cam.handleKey("-");
$("fitCamera").onclick = $("homeCamera").onclick = () => {
  if (state.benchActive) return cam.bench.fit();
  transport.cancelCassette();
  transport.cancelCells();
  if (camera) state.isolate ? inspect.focusPart() : state.contextKey ? inspect.fitInspectionContext(state.contextKey) : cam.preset(state.view);
};
for (const b of document.querySelectorAll("[data-angle]")) b.onclick = () => {
  if (!camera) return;
  if (state.contextKey === "cassette") {
    inspect.fitInspectionContext("cassette", b.dataset.angle);
    return;
  }
  if (state.view === "exploded") {
    cam.fitExploded({ front: [0, 0, 1], back: [0, 0, -1], side: [1, 0, 0], top: [0, 1, 1e-3] }[b.dataset.angle]);
    return;
  }
  camera.up.set(0, 1, 0);
  const target = state.view === "catalog" ? [0, 500, 90] : [0, 0, 0], d = state.view === "catalog" ? 1850 : state.view === "service" ? 480 : 340;
  const positions = { front: [0, 0, d], back: [0, 0, -d], side: [d, 0, 0], top: [0, d, 0.01] };
  if (!positions[b.dataset.angle]) return;   // "Tape edge" belongs to the cassette view only
  transport.cancelCassette();
  transport.cancelCells();
  if (state.media === "removed" && cam.fitCassette(positions[b.dataset.angle])) return;
  if ((!state.cells || state.batteryOpen) && cam.fitCells(positions[b.dataset.angle])) return;
  cam.to(target, V(target).add(V(positions[b.dataset.angle])).toArray());
};
document.addEventListener("keydown", (e) => {
  // Escape drops loose cells back beside the player only mid-drag; otherwise it still closes menus.
  if (e.key === "Escape" && (transport.cancelCassette() || transport.draggingCells && transport.cancelCells())) { e.preventDefault(); return; }
  if (e.defaultPrevented || e.target.tagName === "SELECT") return;
  if (state.benchActive) return cam.bench.key(e);
  if (e.key === "Escape") {   // closes what is open, one thing at a time
    const menu = menus.find((m) => m.open);
    if (menu) { menu.set(false); return; }
    if (state.panMode) { cam.setPanMode(false); return; }
    if (document.body.classList.contains("solo")) { setSolo(false); return; }
    const busy = Boolean(state.selected) || state.tour >= 0 || state.isolate;
    tour.clear();
    state.isolate = false;
    inspect.dismiss();
    views.updateVisibility();
    views.sync();
    if (!busy && document.body.dataset.drawer) views.setDrawer("");
    return;
  }
  if (state.graphicsUnavailable) return;
  if (/^(INPUT|TEXTAREA|BUTTON|SUMMARY|A)$/.test(e.target.tagName)) return;
  if (e.metaKey || e.ctrlKey || e.altKey) return;   // Cmd+0, Ctrl+0 and the like belong to the browser
  if (e.code === "Space") {
    e.preventDefault();
    if(!e.repeat)togglePause();
  }
  if (e.key === "0") { cancelPending(); reset(); }
});
$("tourSeek").oninput = (e) => {
  const seconds = +e.target.value;
  views.setUIMode("tour");
  state.tapeRevision++;
  tour.seek(seconds);
  views.sync();
};
$("tourPause").onclick = togglePause;
$("projection").onchange = (e) => { transport.cancelCassette(); transport.cancelCells(); cam.setProjection(e.target.value); };
$("clearContext").onclick = () => {
  inspect.clearInspectionContext();
  inspect.select(null);
  views.updateVisibility();
  cam.preset(state.view);
};
$("subsystem").onchange = (e) => {
  state.subsystem = e.target.value;
  inspect.clearInspectionContext();
  state.isolate = false;
  packages.ensureAll();
  views.updateVisibility();
};
$("section").onchange = (e) => {
  state.section = e.target.value;
  views.updateVisibility();
  packages.ensureAll();
  views.applySection();
};
$("sectionOffset").oninput = (e) => {
  if (e.target.value === "") return;
  state.sectionOffset = Math.min(+e.target.max, Math.max(+e.target.min, +e.target.value));
  $("sectionValue").textContent = state.sectionOffset + " mm";
  views.applySection();
};
$("sectionOffset").onchange = () => { $("sectionOffset").value = state.sectionOffset; };
async function copyText(text, button, success) {
  if (!text) return;
  const selectedDetails = inspect.copiedDetails();
  try {
    await navigator.clipboard.writeText(text);
    if (selectedDetails !== inspect.copiedDetails()) return;
    button.textContent = success;
    $("copyFallbackLabel").hidden = true;
    $("copyFallback").value = "";
  } catch {
    if (selectedDetails !== inspect.copiedDetails()) return;
    $("copyFallbackLabel").hidden = false;
    $("copyFallback").value = text;
    $("copyFallback").focus();
    $("copyFallback").select();
    button.textContent = "Select and copy below";
  }
}
$("copyPartLink").onclick = () => {
  const id = $("partId").textContent;
  if (!id) return;
  const target = copyTarget(id, location, state.exterior && state.exterior !== model?.exterior?.default ? "&exterior=" + state.exterior : "");
  return copyText(target.text, $("copyPartLink"), target.kind === "id" ? "Part ID copied" : "Public link copied");
};
$("copyPartDetails").onclick = () => copyText(inspect.copiedDetails(), $("copyPartDetails"), "Part details copied");
// The page opens with the music chosen. A browser lets sound start only after a press, so the first press anywhere
// starts it; a press after the browser blocked it tries again.
function wakeSound() {
  if (state.audioEnabled && !state.graphicsUnavailable && !state.benchActive && ["off", "blocked"].includes(audio.status.state)) audio.enable(state);
}
for (const type of ["pointerdown", "keydown"]) document.addEventListener(type, wakeSound, true);
// One choice: mute, the tape's music, or the test tone. Choosing a sound turns the sound on.
$("audioSource").oninput = async (e) => {
  const value = e.target.value, on = value !== "mute";
  if (on) transport.operation({ type: "audio-source", value });
  transport.operation({ type: "audio-enable", enabled: on });
  if (on) await audio.enable(state);
  views.sync();
};
for (const channel of ["Left", "Right"]) $("volume" + channel).oninput = (e) => transport.operation({ type: "volume", channel: channel.toLowerCase(), value: +e.target.value });
$("tone").oninput = (e) => {
  transport.operation({ type: "tone", value: e.target.value });
  views.sync();
};
$("controlCamera").onchange = (e) => views.controlCloseup(e.target.value);
$("tapePosition").oninput = (e) => {
  tour.clear();
  transport.operation({ type: "seek", position: +e.target.value });
  views.sync();
};
$("retryAssets").onclick = () => {
  packages.ensureAll();
  $("retryAssets").hidden = true;
};
$("loadingRetry").onclick = () => location.reload();
$("performance").onclick = () => {
  $("performanceReadout").textContent = JSON.stringify({ device: metrics.device, firstExteriorMs: Math.round(metrics.firstExteriorMs), loaded: [...packages.loaded], sample: metrics.sampleKey, frames: metrics.frames.length, meanFrameMs: metrics.frames.length ? metrics.frames.reduce((s, v) => s + v.interval, 0) / metrics.frames.length : null, memoryBytes: performance.memory?.usedJSHeapSize || "Unavailable in this browser", downloadBytes: Object.values(packages.files).reduce((s, p) => s + p.bytes, 0), physicalPhoneTest: "Not performed" }, null, 2);
};
$("exteriorVersion").onchange = (e) => views.setExterior(e.target.value);
$("accessories").onclick = () => {
  views.setAccessories(!state.accessories);
  if (state.view === "assembled") cam.preset("assembled");   // step back to take them in, or forward again
};
for (const el of document.querySelectorAll("[data-plug]")) el.onchange = () => views.setPlug(el.dataset.plug, el.value);
window.addEventListener("hashchange", (event) => {
  // Leaving the bench resets the player and clears the current inspection URL.
  const params = new URLSearchParams(new URL(event.newURL || location.href).hash.slice(1));
  cancelPending();
  cam.bench?.leave();
  views.setExterior(params.get("exterior") || model?.exterior?.default);
  inspect.applyPartLink(params);
});
window.addEventListener("blur", transport.cancelControlHold);
$("canvas").addEventListener("webglcontextlost", (e) => {
  e.preventDefault();
  markGraphicsUnavailable("The graphics context was lost.");
});
$("canvas").addEventListener("keydown", (e) => {
  // With Cmd, Ctrl or Alt held, minus, plus and the arrows are the browser's own zoom and history keys.
  if (state.graphicsUnavailable || e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key === "Home" || e.key === "f" || e.key === "F") {
    if (state.selected && e.key !== "Home") inspect.focusPart();
    else $("fitCamera").click();
    e.preventDefault();
  } else if (!transport.draggingCassette && cam.handleKey(e.key)) e.preventDefault();
});
// Keep these actions on the same path as direct transport input.
for (const button of document.querySelectorAll("[data-step]")) button.onclick = () => {
  const {step: id, by} = button.dataset, field = $(id);
  const max = id === "tourSeek" ? TOUR_SECONDS : id === "spread" ? 100 : 1;
  const delta = Number(by) / (id === "tapePosition" ? state.tapeDuration : 1);
  // The tape display refreshes only every 15 frames while winding.
  const current = id === "tapePosition" ? state.tapePosition : Number(field.value);
  field.value = by === "min" ? 0 : by === "max" ? max : Math.max(0, Math.min(max, current + delta));
  field.dispatchEvent(new Event("input", {bubbles: true}));
};
for (const id of ["volumeLeft", "volumeRight"]) {
  for (let value = 0; value <= 100; value += 5) $(id).add(new Option(value + "%", String(value / 100)));
  $(id).value = String(state[id]);
}
$("tourDuration").textContent = TOUR_SECONDS + "-second tour ";
const speedRange = config.viewer.speedSlider;
for (let k = 0; k <= Math.round((speedRange.max - speedRange.min) / speedRange.step); ++k) {
  const speed = Number((speedRange.max - k * speedRange.step).toFixed(4));
  $("speed").add(new Option(speed === 1 ? "1× · Normal" : speed.toFixed(2) + "×", String(speed)));
}
$("speed").value = state.speed;
$("speedValue").textContent = state.speed.toFixed(2) + "×";
$("audioDuration").textContent = Math.round(state.tapeDuration / 60);
// Guard callbacks as well as native disabled controls, including synthetic events.
for (const control of document.querySelectorAll(GRAPHICS_CONTROLS)) for (const event of ["onclick", "oninput", "onchange"]) {
  const callback = control[event];
  if (callback) control[event] = function(e) { if (!state.graphicsUnavailable) return callback.call(this, e); };
}
init();
