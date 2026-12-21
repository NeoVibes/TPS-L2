import {rememberFragment} from "./part-information.mjs";
import {demonstrations, readView, shareAddress, viewFragment} from "./view-link.mjs";
import config from "../config/model.json" with {type:"json"};

export function createLinks({$, state, stage, parts, views, packages, inspect, transport, cam, reset, updateParts}) {
  let ticket = 0, pending = false;
  const button = $("replayDemo");
  function show(name) {
    state.demo = name;
    button.hidden = !name;
    if (name) $(name === "bench" ? "benchReplaySlot" : "demoSlot").append(button);
  }
  function cancel() {
    ticket++;
    if (pending) {
      pending = false;
      if (/^#(demo|view)=/.test(location.hash)) rememberFragment("");
      views.sync();
    }
  }
  function exit() {
    cancel();
    show(null);
    if (/^#(demo|view)=/.test(location.hash)) rememberFragment("");
  }
  for (const type of ["pointerdown","keydown","input","change","click","wheel"]) {
    document.addEventListener(type, () => {
      stage.bench.cancelEntry();
      if (pending) cancel();
    }, {capture:true, passive:true});
  }
  function sync() {
    const spec = demonstrations[state.demo];
    if (spec && (spec.bench ? !state.benchActive : spec.transport ?
        state.contextKey !== "transport" || state.tapeSide !== spec.tapeSide || !state.driveClose :
        state.view !== spec.view || state.benchActive)) exit();
  }
  async function open(name, view, replay = false) {
    const spec = demonstrations[name];
    const id = ++ticket;
    pending = true;
    show(null);
    const address = spec ? "#demo=" + name : location.hash;
    if (spec?.bench && state.benchActive && replay) {
      stage.bench.restore();
      pending = false;
      show(name);
      rememberFragment(address);
      return;
    }
    // The bench saves and restores the session's cells and covers itself.
    stage.bench.leave();
    views.setDrawer("");
    transport.cancelCassette();
    transport.cancelCells();
    if (!spec?.bench) reset(true);
    state.paused = true;
    if (view) state.audioEnabled = false;
    views.sync();
    // No asynchronous move can win against a later gesture or fragment.
    await Promise.all([packages.ensureAll(), (view?.cassette || state.cassetteVariant) === "refined"
      ? packages.ensureCassette().catch(()=>{}) : null]);
    if (state.graphicsUnavailable || ticket !== id) return;
    if (spec?.bench) {
      await stage.bench.enter();
      if (ticket !== id || !state.benchActive) return;
      stage.bench.restore();
    } else if (spec?.view) {
      cam.setProjection("perspective");
      views.setView(spec.view);
    } else if (spec?.transport) {
      cam.setProjection("perspective");
      stage.presentation.setShell(100);
      state.speed = spec.speed ?? config.viewer.defaultSpeed;
      $("speed").value = state.speed;
      $("speedValue").textContent = state.speed.toFixed(2) + "×";
      state.tapePosition = spec.position ?? 0;
      state.tapeRevision++;
      parts.find(p=>p.data.id === config.roles.autoStop.cam).phase = spec.phase ?? 0;
      updateParts(0,null,true);
      await inspect.focusContext("transport", null, {tapeSide:spec.tapeSide, driveClose:true, boardsFitted:false});
    } else {
      views.setExterior(view.exterior, false);
      $("cassetteVariant").value = view.cassette;
      packages.setCassetteVariant(view.cassette);
      stage.presentation.setShell(view.opacity);
      if (view.context) await inspect.focusContext(view.context, view.part, view);
      else {
        views.setView(view.view);
        if (view.spread && view.spread !== 1) views.setSeparation(view.spread);
      }
      if (ticket !== id) return;
      views.setAccessories(view.accessories);
      inspect.select(parts.find(p => p.data.id === view.part) || null);
      // A copied camera always came from one of these drawers. Restore its stage width too.
      if (!view.part) views.setDrawer("explore");
      state.isolate = view.isolate;
      state.paused = true;
      state.audioEnabled = false;
      views.sync();
      updateParts(0,null,true);
      cam.restore(view);
    }
    if (ticket !== id) return;
    pending = false;
    show(name);
    rememberFragment(address);
    if (spec) cam.step(Infinity);
    if (spec?.transport && replay) transport.operate("play");
    views.sync();
  }
  function route(params) {
    if (params.has("demo")) {
      const name = params.get("demo");
      if (params.size === 1 && Object.hasOwn(demonstrations,name)) return open(name,null);
      return;
    }
    if (params.has("view")) {
      const v = readView(params.get("view"),stage.model);
      if (params.size === 1 && v) return open(null,v);
      return;
    }
    cancel();
    show(null);
    stage.bench.leave();
    views.setExterior(params.get("exterior") || stage.model.exterior.default);
    inspect.applyPartLink(params);
  }
  button.onclick = () => open(state.demo,null,true);
  for (const link of document.querySelectorAll("a[data-demo]")) link.onclick = event => {
    event.preventDefault();
    open(link.dataset.demo,null);
  };
  for (const action of document.querySelectorAll("[data-copy-view]")) action.onclick = async () => {
    const field = $(action.dataset.copyView);
    const text = shareAddress(viewFragment(state,stage), location, Boolean($("offline-model")));
    const local = text.startsWith("#");
    field.hidden = false;
    const box = field.querySelector("textarea");
    box.value = text;
    box.hidden = true;
    const message = field.querySelector("span");
    const how = local ? " Paste this fragment after the address of another copy." : "";
    try {
      await navigator.clipboard.writeText(text);
      message.textContent = (local ? "Fragment copied." : "View link copied.") + how;
    } catch {
      message.textContent = "Copy the selected text." + how;
      box.hidden = false;
      box.focus();
      box.select();
    }
  };
  return {route,exit,sync,get pending() { return pending; }};
}
