// The Parts drawer: searching, selecting and focusing parts, service-manual fields, part links,
// and the named groups of parts ("contexts") such as the motor assembly.
// It owns the service catalogue and the selection. It is given the camera, views and packages
// controllers, and three things from the core: clearTour, reset and updateParts.
import config from "../config/model.json" with { type: "json" };
import {rememberFragment, partExplanations, displayName, finderResults, resolvePartDetails, formatDimensions, detailPrecision, dimensionCaveat, formatPartDetails, copyTarget, serviceSearchEntries, serviceEntriesForPart, serviceFields} from "./part-information.mjs";
import {fitBoxDistance} from "./fit-camera.mjs";
import {parseServiceCatalog, unlinkedStatus} from "./service-catalog.mjs";
import serviceCatalogCsv from "../../edit/service-manual-parts.csv";
import * as T from "three";

const V = (a) => new T.Vector3().fromArray(a);
export const serviceCatalog = parseServiceCatalog(serviceCatalogCsv);

/** Grows a box to hold the visible meshes of a part, where they are now. */
export function expandVisiblePartBounds(box, part) {
  for (const mesh of part.group.children) if (mesh.visible && mesh.geometry) {
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
    box.union(mesh.geometry.boundingBox.clone().applyMatrix4(mesh.matrixWorld));
  }
  return box;
}
/** What the finder says of a Sony entry no model part represents, when it is not a piece of this player. */
const NOT_LINKED = { "not in this unit": "Not in this unit: Sony lists it for the earlier model or for servicing", "not part of the player": "Not part of the player" };
/** One line naming a service-manual entry: its Ref. No., Part No. and description. */
export function serviceLabel(entry) {
  return serviceFields(entry).map(([label, value]) => label + ": " + value).join(" · ");
}

// onPartShown(partId) lets the master list add the part's confirmation level to the inspector.
export function createInspect({ $, state, parts, stage, packages, cam, views, clearTour, reset, updateParts, onPartShown, detailsData }) {
  let selection = null, opener = null, collapsed = false, inspectionRevision = 0;
  const visible = element => element?.isConnected && element.getClientRects().length && !element.closest('[hidden]') && (element.tagName === 'SUMMARY' || !element.closest('details:not([open])')) && !element.disabled;
  function rememberOpener(source = document.activeElement) {
    if (!$("inspector").contains(source)) opener = [document.body, document.documentElement].includes(source) ? null : source;
  }
  function dismiss() {
    const wasOpen = !$("inspector").hidden;
    select(null);
    if (!wasOpen) return;
    const fallback = $("catalog").querySelector("summary");
    (visible(opener) ? opener : visible(fallback) ? fallback : $("canvas")).focus();
  }
  $("toggleInspector").onclick = () => {
    collapsed = !collapsed;
    // Safari blurs the body control before a pointer click without focusing the button.
    if (collapsed) $("toggleInspector").focus();
    $("inspectorBody").hidden = collapsed;
    $("toggleInspector").setAttribute("aria-expanded", String(!collapsed));
    $("toggleInspector").textContent = collapsed ? "Expand details" : "Collapse details";
  };
  // Links carry the exterior version when it is not the default one.
  const versionSuffix = () => state.exterior && state.exterior !== stage.model?.exterior?.default ? "&exterior=" + state.exterior : "";
  function clearInspectionContext() {
    inspectionRevision++;
    $("wrapFinish").hidden = true;
    $("cassetteEdge").hidden = true;
    const resumeControls = state.contextKey && state.uiMode === "inspect" && document.body.dataset.drawer !== "parts";
    state.contextIds = null;
    state.contextKey = null;
    state.boardsFitted = false;
    state.driveClose = false;
    state.tapeSide = false;
    if (resumeControls) views.setUIMode("operate");
    $("clearContext").hidden = true;
    $("contextStatus").textContent = "";
    const params = new URLSearchParams(location.hash.slice(1));
    if (params.has("context")) {
      params.delete("context");
      rememberFragment(params.size ? "#" + params : "");
    }
  }
  // A named group of parts, or null. Only the model's own groups count: the name may be any text from a link,
  // and "constructor" or "__proto__" must not find something every object has.
  // A cutaway of the actual running unit. Hide the boards and thrust
  // plates to expose the key action and both faces of the transmission.
  function transportContext() {
    const ids = parts.map(p => p.data.id).filter(id =>
      /^(?:MTR|BLT|DRV|CAM|CLT|FWD|LVB|FCL|FCR|FRL|HDC|JNT|RLC|STF|STP|SWT|SBT|LCK)-/.test(id) ||
      /^MEDIA-00[3-6]$/.test(id) || /^CTL-0[1-4]$/.test(id) || /^BAY-0[2356]/.test(id) || /^MEC-/.test(id) || ['RET-105','RET-106','THR-020'].includes(id));
    if (!ids.includes("MEC-011")) return null;
    if (state.tapeSide) return {partIds:[...ids, "MEDIA-002", "BAY-010", "BAY-011"],
      focusPartId:"BAY-060", label:"Tape path",
      description:"The cassette shell is hidden. Follow the tape from the left reel, past the head and capstan, to the right reel."};
    if (state.boardsFitted) {
      const rear = stage.model.inspectionContexts?.openBack?.partIds || [];
      return {partIds:[...new Set([...ids,...rear,"AA-001","AA-002"])],focusPartId:"MEC-011",
        label:"Rear cover off",description:"The motor at lower left drives the flywheel at right. Its smaller pulley drives the second belt."};
    }
    return {partIds: [...ids,"MEDIA-002"], focusPartId: "MEC-011", label: "Transport",
      description: "The boards and thrust bridge are hidden. Operate the four keys to follow the drive. The lock plate is shown at rest."};
  }
  // Keep the same camera, transport and tape position when exposing the
  // lower gears. Only the list of visible parts changes.
  function toggleDriveView() {
    if (state.contextKey !== "transport" || state.graphicsUnavailable) return;
    state.driveClose = !state.driveClose;
    fitInspectionContext("transport");
    views.sync();
  }
  function toggleBoards() {
    if (state.contextKey !== "transport" || state.graphicsUnavailable) return;
    state.boardsFitted = !state.boardsFitted;
    refreshTransport();
  }
  function toggleTapeSide() {
    if (state.contextKey !== "transport" || state.graphicsUnavailable) return;
    state.tapeSide = !state.tapeSide;
    state.driveClose = false;
    refreshTransport();
    fitInspectionContext("transport");
  }
  function refreshTransport() {
    const context = transportContext();
    state.contextIds = context.partIds;
    if (state.selected && !state.contextIds.includes(state.selected.data.id)) select(null);
    $("contextStatus").textContent = context.label + " · " + context.description;
    views.updateVisibility();
    views.sync();
  }
  const contextFor = (key) => key === "transport" ? transportContext() : typeof key === "string" && Object.hasOwn(stage.model?.inspectionContexts || {}, key) ? stage.model.inspectionContexts[key] : null;
  async function focusContext(key, partId = null, preset = null) {
    if (state.graphicsUnavailable) return;
    const { scene } = stage;
    if (!contextFor(key)) return;
    const live = key === "transport";
    if (!live || state.view !== "assembled" || state.tour >= 0) reset(true);
    else {
      clearInspectionContext();
      state.category = "all";
      state.subsystem = $("subsystem").value = "all";
      select(null);
    }
    if (live && preset) for (const k of ["tapeSide","driveClose","boardsFitted"]) state[k] = preset[k];
    const context = contextFor(key);   // only now: the steps above change which parts the transport shows
    views.setUIMode(live || key === "ejectMechanism" ? "operate" : "inspect");
    state.contextIds = context.partIds;
    state.contextKey = key;
    $("wrapFinish").hidden = !["openBack", "motorPlate", "motorWiring", "driveStudy", "servoPower"].includes(key);
    $("cassetteEdge").hidden = key !== "cassette";
    if (key === "ejectMechanism") {
      state.door = true;
      state.media = "removed";
      $("storyTitle").textContent = "STOP / EJECT linkage";
      $("storyText").textContent = context.description;
    }
    views.updateVisibility();
    $("contextStatus").textContent = context.label + " · " + context.partIds.length + " parts in assembled positions. " + context.description;
    $("clearContext").hidden = false;
    const revision = inspectionRevision;
    await packages.ensureAll();
    if (state.graphicsUnavailable || inspectionRevision !== revision || state.contextIds !== context.partIds) return;
    if (!live) updateParts(100, 0);
    scene.updateMatrixWorld(true);
    // a link may name the part to select within the context; otherwise the context's own focus part
    const selected = parts.find((p) => p.data.id === partId && context.partIds.includes(partId)) || parts.find((p) => p.data.id === context.focusPartId) || parts.find((p) => context.partIds.includes(p.data.id));
    if (preset?.v) return;
    select(live || key.startsWith("service:") || ["openBack", "motorPlate", "flywheelStack", "lockReturn", "servoClearance", "switchBridge", "headDetail", "motorWiring", "driveStudy", "cassetteBay", "motorAssembly", "motorCutaway", "beltDrive", "ejectMechanism"].includes(key) ? null : selected);
    fitInspectionContext(key);
    if (!preset) rememberFragment("#context=" + encodeURIComponent(key) + "&part=" + encodeURIComponent(selected?.data.id || "") + versionSuffix());
    views.sync();
  }
  function fitInspectionContext(key, angle = "three-quarter") {
    const { scene, camera } = stage, context = contextFor(key);
    if (!context) return;
    scene.updateMatrixWorld(true);
    const box = new T.Box3();
    for (const p of parts) if (context.partIds.includes(p.data.id) && !(key === "transport" && p.data.is_cassette && state.media === "removed") && (!["battery", "batteryHousing"].includes(key) || context.focusBoundsIds.includes(p.data.id))) expandVisiblePartBounds(box, p);
    const center = box.getCenter(new T.Vector3()), size = box.getSize(new T.Vector3());
    if (key === "cassette") {
      camera.up.set(-1, 0, 0);
      const halfFov = Math.tan(16 * Math.PI / 180), d = Math.max(size.x, size.y / camera.aspect) / (2 * halfFov) * 1.25;
      const direction = { front: [0, 0, 1], back: [0, 0, -1], side: [0, 1, 0.06], top: [-1, 0, 0.06], edge: [1, 0, 0.15], "three-quarter": [0.6, 0.28, 1] }[angle] || [0.6, 0.28, 1];
      cam.to(center.toArray(), center.clone().addScaledVector(V(direction).normalize(), d).toArray());
    } else if (key === "ejectMechanism") {
      box.makeEmpty();
      for (const p of parts) if (config.roles.ejectFocus.includes(p.data.id)) expandVisiblePartBounds(box, p);
      box.getCenter(center);
      camera.up.set(0, 0, 1);
      const direction = V([0.45, 0.8, 0.55]).normalize(), d = fitBoxDistance(box, direction, camera.up, camera.aspect);
      cam.to(center.toArray(), center.clone().addScaledVector(direction, d).toArray());
    } else if (key === "transport" && state.tapeSide) {
      camera.up.set(-1, 0, 0);
      // Fit the moving parts in the cassette plane. Keep the drive below
      // that plane out of the fit even though it keeps running in this view.
      const focus = state.driveClose ? ["BAY-060", "BAY-061", "HDC-040", "BAY-050"] :
        ["BAY-010", "BAY-060", "BAY-061", "MEDIA-002", "MEDIA-004", "MEDIA-006"];
      box.makeEmpty();
      for (const p of parts) if (focus.includes(p.data.id) && p.group.visible) expandVisiblePartBounds(box, p);
      box.expandByScalar(state.driveClose ? 6 : 1);
      box.getCenter(center);
      const direction = V(state.driveClose ? [-.26, .06, 1] : [-.21, -.035, 1]).normalize();
      const d = fitBoxDistance(box, direction, camera.up, camera.aspect, 32, .86);
      cam.to(center.toArray(), center.clone().addScaledVector(direction, d).toArray());
    } else if (key === "transport") {
      camera.up.set(0, -1, 0);
      if (state.driveClose) {
        box.makeEmpty();
        for (const p of parts) if (["MTR-005","BLT-001","BLT-002","MEC-011","DRV-012","DRV-020","CAM-010","DRV-023","FWD-021"].includes(p.data.id)) expandVisiblePartBounds(box, p);
        box.expandByScalar(1.5);
        box.getCenter(center);
      }
      const direction = V(state.driveClose ? [.035, -.165, -1] : [.10, .08, -1]).normalize();
      const d = fitBoxDistance(box, direction, camera.up, camera.aspect, 32, .88);
      cam.to(center.toArray(), center.clone().addScaledVector(direction, d).toArray());
    } else if (["openBack", "motorPlate", "flywheelStack", "lockReturn", "servoClearance", "switchBridge", "headDetail", "motorWiring", "driveStudy", "cassetteBay"].includes(key)) {
      // Open at the binding strips. Zooming out reveals both end boards.
      if (key === "motorWiring") {
        box.makeEmpty();
        for (const p of parts) if (["MTR-001","RET-105","RET-106","SB-102","WIR-MTR-01","WIR-MTR-02"].includes(p.data.id)) expandVisiblePartBounds(box, p);
        box.getCenter(center);
      }
      if (key === "switchBridge") {
        box.makeEmpty();
        for (const p of parts) if (p.data.id.startsWith("SWT-")) expandVisiblePartBounds(box, p);
        box.expandByScalar(3);
        box.getCenter(center);
      }
      const front = ["cassetteBay", "servoClearance", "headDetail"].includes(key);
      camera.up.set(front ? 1 : -1, 0, 0);
      const direction = V(key === "motorPlate" ? [.045,-.17,1] : key === "flywheelStack" ? [.04,.94,-.39] : key === "servoClearance" ? [-.33, .16, 1] : key === "lockReturn" ? [.52,.16,-1] : key === "switchBridge" ? [.4,.46,-1] : front ? [-.44, 0, 1] : key === "motorWiring" ? [.18,.125,-1] : [.09,.035,-1]).normalize();
      const d = fitBoxDistance(box, direction, camera.up, camera.aspect, 32, .87);
      cam.to(center.toArray(), center.clone().addScaledVector(direction, d).toArray());
    } else if (["motorAssembly", "motorCutaway"].includes(key)) {
      camera.up.set(0, 0, 1);
      const direction = V([0.75, -0.8, -0.35]).normalize(), d = fitBoxDistance(box, direction, camera.up, camera.aspect);
      cam.to(center.toArray(), center.clone().addScaledVector(direction, d).toArray());
    } else if (["battery", "batteryHousing"].includes(key)) {
      camera.up.set(0, 1, 0);
      const forward = V([0.25, -0.5, -1]).normalize(), right = new T.Vector3().crossVectors(camera.up, forward).normalize(), up = new T.Vector3().crossVectors(forward, right), tan = Math.tan(16 * Math.PI / 180);
      let distance = 0;
      for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) {
        const v = new T.Vector3(x, y, z).sub(center), depth = v.dot(forward);
        distance = Math.max(distance, depth + Math.abs(v.dot(right)) / (tan * camera.aspect * 0.8), depth + Math.abs(v.dot(up)) / (tan * 0.78));
      }
      cam.to(center.toArray(), center.clone().addScaledVector(forward, distance).toArray());
    } else {
      camera.up.set(0, 1, 0);
      const direction = V([0, 0.2, -1]).normalize(), d = fitBoxDistance(box, direction, camera.up, camera.aspect);
      cam.to(center.toArray(), center.clone().addScaledVector(direction, d).toArray());
    }
  }
  function showServiceFields(partId) {
    const target = $("partService");
    target.replaceChildren();
    // For a part whose lettering differs between exterior versions, only the manual's entry for the version on screen is shown.
    const shown = serviceEntriesForPart(serviceCatalog, partId, selection?.details.variant);

    for (const entry of shown) {
      const block = document.createElement("section"), heading = document.createElement("h3");
      heading.textContent = entry.partIds.length > 1 ? "Service item containing this component" : "Service catalog";
      block.append(heading);
      const fields = document.createElement("dl");
      for (const [label, value] of serviceFields(entry)) {
        const dt = document.createElement("dt"), dd = document.createElement("dd");
        dt.textContent = label;
        dd.textContent = value;
        fields.append(dt, dd);
      }
      block.append(fields);
      target.append(block);
    }
    target.hidden = !target.children.length;
  }
  // Recreate the same allowlisted service groups before routing a fresh link.
  function registerServiceContexts() {
    const present = new Set(parts.map(p => p.data.id));
    for (const entry of serviceCatalog) {
      if (entry.contextKey || entry.partIds.length < 2) continue;
      const active = entry.partIds.filter(id => present.has(id));
      if (active.length < 2) continue;
      stage.model.inspectionContexts["service:" + entry.id] = {
        label: entry.description, description: serviceLabel(entry), partIds: active, focusPartId: active[0]
      };
    }
  }
  async function focusServiceEntry(entry) {
    const active = entry.partIds.filter((id) => parts.some((p) => p.data.id === id));
    if (!active.length) return;
    if (entry.contextKey) {
      await focusContext(entry.contextKey);
      return;
    }
    if (active.length === 1) {
      clearTour();
      clearInspectionContext();
      views.setUIMode("inspect");
      const part = parts.find((p) => p.data.id === active[0]);
      select(part);
      await packages.ensure(part.data.package);
      if (state.selected === part) focusPart();
      views.sync();
      return;
    }
    await focusContext("service:" + entry.id);
  }
  function refreshPartInformation(part = selection) {
    if (!part) return;
    const data = part.data;
    const details = resolvePartDetails({part: data, meta: stage.model, ...detailsData(), exterior: state.exterior, cassette: state.cassetteVariant});
    selection = {data, rendered: part.group ? part : part.rendered, details};
    $("partExplanation").textContent = partExplanations[data.id] || "";
    $("partExplanation").hidden = !partExplanations[data.id];
    showServiceFields(data.id);
    onPartShown(data.id, details);
    $("partMeasure").textContent = formatDimensions(details);
    $("partCaveat").textContent = dimensionCaveat;
    $("partPrecision").textContent = detailPrecision(details);
    $("copyPartLink").textContent = copyTarget(data.id, location, versionSuffix()).label;
    $("copyPartDetails").textContent = "Copy part details";
    $("copyFallbackLabel").hidden = true;
    $("copyFallback").value = "";
    $("inspectorBody").scrollTop = 0;
  }
  function copiedDetails() {
    return selection ? formatPartDetails(selection.details, serviceCatalog, copyTarget(selection.data.id, location, versionSuffix())) : '';
  }
  function applyPartLink(params = new URLSearchParams(location.hash.slice(1))) {
    const context = params.get("context");
    if (!informationOnly && contextFor(context)) {
      focusContext(context, params.get("part"));
      return;
    }
    const id = params.get("part");
    if (id) {
      if (informationOnly) {
        const data = stage.model?.parts.find(p => p.id === id);
        if (data) showInformationOnly(data);
        return;
      }
      const p = parts.find((p2) => p2.data.id === id);
      if (p) {
        views.setUIMode("inspect");
        select(p);
        const revision = inspectionRevision;
        packages.ensure(p.data.package).then(() => { if (revision === inspectionRevision) focusPart(); }).catch(() => {
        });
      }
    }
  }
  function select(part, source) {
    inspectionRevision++;
    if (part) rememberOpener(source);
    state.selected = part;
    if (!part) { state.isolate = false; selection = null; $("copyFallback").value = ""; $("copyFallbackLabel").hidden = true; }
    $("inspector").hidden = !part;
    if (part) {
      if (document.body.dataset.drawer !== "parts") views.setDrawer("parts");   // its details are read there
      if (part.accessory && !state.accessories) views.setAccessories(true);
      if (state.contextIds && !state.contextIds.includes(part.data.id)) clearInspectionContext();
      if (state.subsystem !== "all" && state.subsystem !== part.data.group) {
        state.subsystem = "all";
        $("subsystem").value = "all";
      }
      $("partName").textContent = displayName(part.data);
      $("partId").textContent = part.data.id;
      refreshPartInformation(part);
      $("copyPartLink").textContent = copyTarget(part.data.id, location, versionSuffix()).label;
      // within an inspection context the link keeps it, so a reload shows the same parts
      const link = state.contextKey ? "#context=" + encodeURIComponent(state.contextKey) + "&part=" : "#part=";
      rememberFragment(link + encodeURIComponent(part.data.id) + versionSuffix());
      packages.ensure(part.data.package).catch(() => {
      });
    } else if (location.hash.startsWith("#part=")) rememberFragment(versionSuffix() ? "#" + versionSuffix().slice(1) : "");
    views.updateVisibility();
  }
  function focusPart() {
    if (state.graphicsUnavailable) return;
    if (!state.selected) return;
    if (!state.selected.loaded) {
      packages.ensure(state.selected.data.package).then(focusPart).catch(() => {
      });
      return;
    }
    const { scene, camera, orbit } = stage;
    scene.updateMatrixWorld(true);
    const box = expandVisiblePartBounds(new T.Box3(), state.selected);
    if (box.isEmpty()) return;
    const center = box.getCenter(new T.Vector3());
    const dir = camera.position.clone().sub(orbit.target).normalize();
    cam.to(center.toArray(), center.clone().addScaledVector(dir, Math.max(20, fitBoxDistance(box, dir, camera.up, camera.aspect))).toArray());
  }
  let componentLimit = 60, serviceLimit = 60, informationOnly = false;
  function search(append = false) {
    if (append !== true) {
      componentLimit = serviceLimit = 60;
      $("results").replaceChildren();
      $("serviceResults").replaceChildren();
    }
    const {components, services} = finderResults(stage.model?.parts || [], serviceCatalog, $("search").value);
    const renderGroup = (items, limit, listId, countId, moreId, row, noun) => {
      const list = $(listId), shown = Math.min(limit, items.length), exhausted = shown === items.length;
      for (const item of items.slice(list.children.length, shown)) list.append(row(item));
      $(countId).textContent = `Showing ${shown} of ${items.length} ${noun}`;
      const more = $(moreId);
      more.hidden = items.length <= 60;
      more.setAttribute("aria-disabled", String(exhausted));
      more.textContent = exhausted ? `All ${items.length} shown` : "Show more " + noun;
      more.onclick = () => {
        if (exhausted) return;
        if (moreId === "moreComponents") componentLimit += 60; else serviceLimit += 60;
        search(true);
      };
    };
    const visibleParts = components.filter(d=>stage.evidence?.include(d.id) ?? true);
    const visibleServices = services.filter(e=>!state.evidence || e.partIds.some(id=>stage.evidence.include(id)));
    renderGroup(visibleParts, componentLimit, "results", "searchCount", "moreComponents", data => {
      const b = document.createElement("button");
      b.type = "button"; b.className = "part-result";
      b.textContent = data.id + " · " + displayName(data) + (stage.evidence?.label(data.id) || "");
      b.onclick = () => {
        if (informationOnly) showInformationOnly(data, b);
        else { clearTour(); select(parts.find(p => p.data.id === data.id), b); focusPart(); views.sync(); }
        $("catalog").open = false;
      };
      return b;
    }, "components");
    renderGroup(visibleServices, serviceLimit, "serviceResults", "serviceCount", "moreServices", entry => {
      const active = entry.partIds.filter(id => stage.model?.parts.some(p => p.id === id));
      const b = document.createElement(informationOnly ? "p" : "button");
      b.className = "part-result";
      b.textContent = serviceLabel(entry) + " · " + (active.length ? "Model IDs: " + active.join(", ") : NOT_LINKED[unlinkedStatus(entry)] || "Not modelled yet");
      if (!informationOnly) { b.type = "button"; b.disabled = !active.length; b.onclick = () => { focusServiceEntry(entry); $("catalog").open = false; }; }
      return b;
    }, "service entries");
    $("searchEmpty").hidden = Boolean(visibleParts.length || visibleServices.length);
  }
  $("clearSearch").onclick = () => { $("search").value = ""; search(); $("search").focus(); };

  /** Shows a part's information without the 3D view. */
  function showInformationOnly(data, source) {
    inspectionRevision++;
    rememberOpener(source);
    state.selected = null;
    $("inspector").hidden = false;
    document.body.dataset.drawer = "parts";
    $("partId").textContent = data.id;
    $("partName").textContent = displayName(data);
    refreshPartInformation({ data });
    $("focus").disabled = true;
    $("isolate").disabled = true;
    rememberFragment("#part=" + encodeURIComponent(data.id) + versionSuffix());
  }

  function useFallbackSearch() {
    informationOnly = true;
    if (selection) showInformationOnly(selection.data);
    $("search").oninput = search;
    search();
    applyPartLink();
  }

  function routeLink(params) {
    if (informationOnly) applyPartLink(params);
    else stage.links?.route(params);
  }
  return { registerServiceContexts, routeLink, dismiss, toggleDriveView, toggleTapeSide, toggleBoards, copiedDetails, clearInspectionContext, focusContext, fitInspectionContext, focusServiceEntry, refreshPartInformation, applyPartLink, select, focusPart, search, useFallbackSearch, showInformationOnly };
}
