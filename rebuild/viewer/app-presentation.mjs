// Restore the incoming state before the next view assigns cutaways, variants and highlights.
// A material can be shared by the cabinet, switches and other solid parts.
import * as T from "three";
import {shellPart} from "./xray-parts.mjs";
import {isLettering} from "./exterior.mjs";

export function restoreShell(m) {
  const data = m.userData;
  if (!data.beforeFade) return;
  Object.assign(m, data.beforeFade);
  delete data.beforeFade;
}

export function fadeShell(m, opacity) {
  const data = m.userData, base = m.material;
  const lettering = isLettering(data, data.part?.data);
  const hide = opacity <= 2 || (lettering && opacity < 15);
  if (data.xray && (opacity === 100 || data.xrayBase !== base)) {
    data.xray.dispose();
    delete data.xray;
    delete data.xrayBase;
  }
  if (opacity === 100 || !m.visible) return;
  data.beforeFade = {material:base, visible:m.visible, castShadow:m.castShadow, renderOrder:m.renderOrder};
  if (hide) { m.visible = false; return; }
  if (!data.xray) {
    data.xrayBase = base;
    data.xray = Object.assign(base.clone(), {
      transparent:true, side:T.FrontSide, depthWrite:false, onBeforeCompile:base.onBeforeCompile
    });
    if (lettering) Object.assign(data.xray, {polygonOffset:true, polygonOffsetFactor:-1});
  }
  m.material = data.xray;
  m.material.opacity = base.opacity * (opacity / 100) ** (lettering ? 2 : 1);
  m.castShadow = false;
  m.renderOrder = lettering ? 3 : 2;
}

function studioTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1024;
  const ctx = canvas.getContext("2d");
  const gradient = ctx.createRadialGradient(498,420,25,512,456,715);
  gradient.addColorStop(0, "#684b39");
  gradient.addColorStop(.55, "#362822");
  gradient.addColorStop(1, "#140f0e");
  ctx.fillStyle = gradient;
  ctx.fillRect(0,0,1024,1024);
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  return texture;
}

export function createPresentation({$, state, packages, views, syncBackdrop}) {
  let studio;
  const studioActive = () => state.studio && state.view === "assembled" && !state.benchActive;
  function setStudio(enabled) {
    state.studio = enabled;
    $("studio").setAttribute("aria-pressed",String(enabled));
  }
  setStudio(false);
  $("studio").onclick = () => { setStudio(!state.studio); syncBackdrop(); };
  const slider = $("shellOpacity");
  function setShell(value) {
    state.shellOpacity = value;
    slider.value = value;
    $("shellPercent").textContent = value + "%";
    if (value < 100) packages.ensureAll();
  }
  setShell(100);
  for (const type of ["pointerdown", "wheel"])
    $("shellControl").addEventListener(type, event => event.stopPropagation());
  slider.oninput = () => {
    if (state.benchActive || state.graphicsUnavailable) return;
    setShell(slider.valueAsNumber);
    if (state.shellOpacity < 100 && (state.view !== "assembled" || state.contextKey))
      views.returnToShell();
    else views.updateVisibility();
  };
  return {
    get opacity() {
      return state.view === "assembled" && !state.contextIds && !state.benchActive ? state.shellOpacity : 100;
    },
    restoreShell, fadeShell, shellPart, setShell,
    backdrop(colour) { return studioActive() ? studio ??= studioTexture() : new T.Color(colour); },
    environment(base) { return studioActive() ? base * 1.12 : base; },
    reset() { setShell(100); setStudio(false); }
  };
}
