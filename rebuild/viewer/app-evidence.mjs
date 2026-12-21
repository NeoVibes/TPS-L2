import {partEvidence, colours} from "./evidence.mjs";

export function createEvidence({$, state, data, views, packages, refresh}) {
  const toggle = $("evidenceView"), panel = $("evidenceOptions"), select = $("evidenceFilter");
  const cache = new Map(), tints = new WeakMap();
  let variant, cachedVariant, counts, matches, rendered;
  state.evidence = false;
  state.evidenceFilter = "all";
  const info = id => {
    if (!cache.has(id)) cache.set(id,partEvidence(data,id,variant));
    return cache.get(id);
  };
  const names = {all:"All",fail:"Failing targets",unverified:"Unverified dimensions",mixed:"Mixed evidence"};
  const element = (tag,text) => {
    const e = document.createElement(tag);
    e.textContent = text;
    return e;
  };
  for (const [name,colour] of Object.entries(colours)) {
    const label = element("li", name === "unlinked" ? "No comparison" : name);
    label.style.setProperty("--evidence",colour);
    $("evidenceKey").append(label);
  }
  for (const [key,name] of Object.entries(names)) select.add(new Option(name,key));
  function clear() {
    state.evidence = false;
    state.evidenceFilter = select.value = "all";
    panel.hidden = true;
    toggle.setAttribute("aria-pressed","false");
  }
  toggle.onclick = () => {
    if (state.evidence) clear();
    else {
      state.evidence = true;
      toggle.setAttribute("aria-pressed","true");
      panel.hidden = false;
      packages.ensureAll();
    }
    views.updateVisibility();
  };
  select.onchange = () => {
    state.evidenceFilter = select.value;
    views.updateVisibility();
  };
  $("clearEvidence").onclick = () => {
    select.value = "all";
    select.onchange();
    select.focus();
  };
  function begin() {
    variant = state.cassetteVariant === "refined" && packages.loaded.has("cassette") ? "detailed" : "original";
    if (cachedVariant !== variant) { cache.clear(); cachedVariant = variant; }
    counts = {all:0,fail:0,unverified:0,mixed:0};
    matches = new Set();
  }
  function tint(m,id,highlighted) {
    const base = m.material, existing = tints.get(m);
    // Retain selection and the live indicator, including its emissive power state.
    const colour = state.evidence && !highlighted && id !== "EXT-061" ? info(id).colour : null;
    if (existing && (!colour || existing.base !== base || existing.version !== base.version)) {
      existing.material.dispose();
      tints.delete(m);
    }
    if (!colour) return;
    if (!tints.has(m)) {
      const material = base.clone();
      material.onBeforeCompile = base.onBeforeCompile;
      material.customProgramCacheKey = base.customProgramCacheKey;
      tints.set(m,{material,base,version:base.version});
    }
    m.material = tints.get(m).material;
    m.material.color.set(colour);
  }
  function filter(p) {
    if (!state.evidence || !p.group.visible) return;
    const id = p.data.id, summary = info(id);
    if (p.group.children.some(m=>m.visible)) {
      for (const key in counts) if (summary[key]) counts[key]++;
      if (summary[state.evidenceFilter]) matches.add(id);
    }
    if (!summary[state.evidenceFilter]) p.group.visible = false;
  }
  function describe(id) {
    const box = $("partEvidence");
    box.hidden = !state.evidence || !id;
    box.replaceChildren();
    if (box.hidden) return;
    const {entries,markers,reason} = info(id);
    box.append(element("strong",[markers,reason].filter(Boolean).join(" · ")));
    if (!matches.has(id)) box.append(element("p","This selection is outside the visible results."));
    const list = document.createElement("ul");
    for (const t of entries) {
      const status = t.result === "planned" ? "Pending implementation" : t.result === "source" ? "Model input" : t.result;
      const li = element("li","");
      li.append(element("b",t.id + " · " + status),element("div",t.type + " · " + t.basis));
      list.append(li);
    }
    if (entries.length) box.append(list);
  }
  function finish() {
    $("partCount").hidden = state.evidence;
    if (state.evidence) {
      for (const o of select.options) o.text = names[o.value] + " (" + counts[o.value] + ")";
      $("evidenceCount").textContent = matches.size ? matches.size + (matches.size===1 ? " visible part" : " visible parts") : "No matching parts in this view.";
      $("clearEvidence").hidden = state.evidenceFilter === "all";
    }
    const id = state.selected?.data.id;
    const stamp = state.evidence ? [state.exterior,variant,state.evidenceFilter,id,...matches].join("|") : "";
    if (stamp !== rendered) {
      if (rendered !== undefined || state.evidence) { describe(id); refresh(); }
      rendered = stamp;
    }
  }
  function include(id) { return !state.evidence || matches.has(id); }
  function includeRow(row) {
    if (!state.evidence) return true;
    if (!row.part_id) return state.evidenceFilter === "all" && row.status === "to make";
    return include(row.part_id) && (!row.variant || row.variant === variant || row.variant.split("+").includes(state.exterior));
  }
  function label(id) {
    if (!state.evidence) return "";
    const markers = info(id).markers;
    return markers ? " · " + markers : "";
  }
  return {begin,tint,filter,finish,clear,include,includeRow,label};
}
