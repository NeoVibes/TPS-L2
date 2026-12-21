// The master parts list in Inspect: every modelled part, every piece still to make, and the Sony entries
// that are not in this unit or not part of the player, with each part's confirmation level. Filter it,
// pick a row, download it, and start a submission.
// The rows come from view/master-parts.csv, which the build also embeds in the page. Nothing here
// needs the 3D view, so the list still works when graphics are unavailable.
import {displayName} from "./part-information.mjs";
import {parseCsv} from "./service-catalog.mjs";

const CASSETTE = { original: "original cassette", detailed: "detailed cassette" };
/** What a row's variant means, in words: which cassette, or which exterior versions show this state of the part. */
export const variantLabel = (variant) => CASSETTE[variant] || (variant ? variant.split("+").join(" and ") + " exterior" : "");
const showsExterior = (row, version) => !row.variant || row.variant in CASSETTE || row.variant.split("+").includes(version);
/** What a row is, in words, for the rows that are not modelled parts. */
const STATUS_WORDS = { "to make": "To make", "not in this unit": "Not in this unit", "not part of the player": "Not part of the player" };
const STATUS_MEANS = {
  "to make": "A piece of the player that the model does not have yet.",
  "not in this unit": "Sony lists this for the earlier model, or for a repair or service replacement. The player modelled here does not have it.",
  "not part of the player": "Packing, a paper or an optional item: Sony lists it, but it is not part of the player.",
};

/** The CSV text as one object per row. */
export function parseMasterList(csv) {
  const [header, ...lines] = parseCsv(csv);
  return lines.map((line) => Object.fromEntries(header.map((name, i) => [name, line[i] ?? ""])));
}

/** Rows that match the text (ID, name, part number, group) and the chosen status and level. Empty filters match everything. */
export function filterRows(rows, { text = "", status = "", level = "" } = {}) {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  return rows.filter((row) => {
    if (status && row.status !== status) return false;
    if (level !== "" && row.confirmation_level !== String(level)) return false;
    const hay = [row.row_id, row.piece, row.name, row.manual_part_no, row.manual_ref_no, row.manual_catalog_id, row.group, row.category].join(" ").toLowerCase();
    return words.every((word) => hay.includes(word));
  });
}

export function rowLabel(row) {
  // A row without a model part is named by Sony's reference and part number: several earlier-model capacitors share one number.
  const what = row.part_id || [row.manual_ref_no, row.manual_part_no].filter(Boolean).join(" · ") || row.manual_catalog_id || row.row_id;
  return (STATUS_WORDS[row.status] ? STATUS_WORDS[row.status] + " · " : "") + what + " · " + displayName({id: row.part_id, name: row.name}) + (row.variant ? " · " + variantLabel(row.variant) : "") +
    (row.confirmation_level === "" ? "" : " · level " + row.confirmation_level);
}

/**
 * What a row's details say: a heading, one sentence on what the row is, and the fields that have a value.
 * levels are the descriptions of the confirmation levels. Only parts of this unit have a level.
 */
export function rowDetails(row, levels) {
  const label = variantLabel(row.variant), status = STATUS_WORDS[row.status];
  const heading = row.confirmation_level === "" ? status || row.status
    : (label ? label[0].toUpperCase() + label.slice(1) + " · " : "") + (status ? status + " · " : "") + "Confirmation level " + row.confirmation_level;
  const described = row.confirmation_level === "" ? "" : levels[Number(row.confirmation_level)], meaning = STATUS_MEANS[row.status] || (described ? described + "." : "");
  const fields = [["Features confirmed", row.features_confirmed], ["Features", row.feature_levels], ["Why not higher", row.level_notes], ["Targets", row.targets],
    ["Where Sony draws it", row.sony_view], ["Sits on", row.sits_on], ["Known from", row.basis], ["Note", row.note],
    ...(row.status === "modelled" ? [] : [["Part No.", row.manual_part_no], ["Ref. No.", row.manual_ref_no], ["Sony entry", row.manual_catalog_id]])];
  return { heading, meaning, fields: fields.filter(([, value]) => value) };
}

/** The line above the list: pieces modelled and still to make, and what the rest of Sony's entries are. */
export function summaryLine(rows) {
  const count = (status) => rows.filter((row) => row.status === status).length;
  const pieces = new Set(rows.filter((row) => row.status === "modelled").map((row) => row.piece || row.part_id)).size;
  return pieces + " pieces modelled and " + count("to make") + " still to make. Of Sony's entries, " + count("not in this unit") + " are for the earlier model or for servicing, and " +
    count("not part of the player") + " are packing and optional items. Sizes in the list are the model's own, not measurements.";
}

/** Only construct public issue links for the service named in the UI. */
export const isWebAddress = address => typeof address === "string" &&
  /^https:\/\/github\.com\/[a-z0-9-]+\/(?!\.{1,2}\/?$)[a-z0-9_.-]+\/?$/i.test(address);

/**
 * What a contributor is asked for. kind is "confirmation" or "part". With a repository address the result
 * carries the address of the matching issue form; the part ID is the only thing put in it. Without one,
 * the text is offered for copying.
 */
export function submission(kind, row, repository) {
  const part = row ? row.part_id || row.manual_part_no || row.manual_ref_no || row.piece || "" : "";
  const privacy = "Before posting: hide serial numbers, leave out your name and address, and remove location data from photographs. An issue is public.";
  const lines = kind === "confirmation" ? [
    "Confirmation",
    "Part ID: " + part + (row?.name ? " (" + row.name + ")" : ""),
    "Cassette (only for cassette parts): " + (CASSETTE[row?.variant] || "not a cassette part"),
    "Exterior version of your player (Later, Intermediate or Early; go by the lettering): " + (row?.variant && !CASSETTE[row.variant] ? row.variant.split("+").join(" or ") : ""),
    "Feature (one measurable thing: a diameter, a thickness, a position, a travel): ",
    "Where the measurement starts and ends: ",
    "Value and units: ",
    "Method and instrument: ",
    "Requested level (2 reference material, 3 photograph with a scale, 4 measured on a part, 5 measured with supporting evidence, or \"not sure\"): ",
    "Photos or links to photos: ",
    "", privacy,
  ] : [
    "New or corrected part",
    "Part ID, or the service manual's Ref. No. or Part No.: " + part,
    "What is missing or wrong: ",
    "What it should be: ",
    "How you know (manual page, photograph or a link to one, the part in hand): ",
    "Exterior version of your player (Later, Intermediate or Early; go by the lettering): ",
    "", privacy,
  ];
  const address = isWebAddress(repository) ? repository.replace(/\/+$/, "") + "/issues/new?template=" + (kind === "confirmation" ? "confirmation.yml" : "part.yml") + (part ? "&part=" + encodeURIComponent(part) : "") : null;
  return { url: address, text: lines.join("\n") };
}

// data is {csv, levels, repository, exteriors, exteriorNote}; exterior() gives the version on screen;
// pickPart(row) shows a modelled row's part in the viewer.
export function createMasterList({ $, data, exterior, pickPart, showRow=()=>true, marker=()=>"" }) {
  const rows = parseMasterList(data.csv);
  const element = (tag, text, className) => { const e = document.createElement(tag); if (text !== undefined) e.textContent = text; if (className) e.className = className; return e; };

  /** Opens the issue form, or shows the text to copy when no repository is set. */
  function offer(kind, row, target) {
    const { url, text } = submission(kind, row, data.repository);
    if (url) { window.open(url, "_blank", "noopener,noreferrer"); return; }
    const box = $(target);
    box.hidden = false;
    box.querySelector("textarea").value = text;
    box.querySelector("textarea").focus();
    box.querySelector("textarea").select();
  }

  /** One row's details, as a block of the inspector or of the list. */
  function describe(row) {
    const {heading, meaning, fields} = rowDetails(row, data.levels), block = element("section"), list = element("dl");
    block.append(element("h3", heading));
    if (meaning) block.append(element("p", meaning));
    for (const [label, value] of fields) list.append(element("dt", label), element("dd", value));
    block.append(list);
    return block;
  }

  /** Only the canonical selected variant is shown; the master rows remain individually selectable. */
  function showPart(partId, row) {
    const mine = row ? [row] : [], target = $("partConfirmation");
    target.replaceChildren(...mine.map(describe));
    target.hidden = !mine.length;
    $("partSubmission").hidden = true;
    $("confirmPart").onclick = () => offer("confirmation", mine[0], "partSubmission");
    $("correctPart").onclick = () => offer("part", mine[0], "partSubmission");
    $("partActions").hidden = !mine.length;
  }

  /** Redraws the list for the current filters. */
  let limit = 60;
  function refresh(append = false) {
    if (append !== true) {
      limit = 60;
      $("masterResults").replaceChildren();
      $("masterDetail").replaceChildren();
      $("masterDetail").hidden = $("masterSubmission").hidden = $("masterReport").hidden = true;
      $("masterReport").onclick = null;
    }
    const found = filterRows(rows.filter(showRow), { text: $("masterSearch").value, status: $("masterStatus").value, level: $("masterLevel").value });
    const shown = Math.min(limit, found.length), exhausted = shown === found.length;
    $("masterCount").textContent = `Showing ${shown} of ${found.length} rows`;
    $("masterEmpty").hidden = found.length > 0;
    $("masterMore").hidden = found.length <= 60;
    $("masterMore").textContent = exhausted ? `All ${found.length} shown` : "Show more rows";
    $("masterMore").setAttribute("aria-disabled", String(exhausted));
    $("masterMore").onclick = () => { if (!exhausted) { limit += 60; refresh(true); } };
    $("masterResults").append(...found.slice($("masterResults").children.length, shown).map((row) => {
      const b = element("button", rowLabel(row) + marker(row.part_id), "master-row");
      b.type = "button";
      b.onclick = () => {
        $("masterDetail").replaceChildren(describe(row));
        $("masterDetail").hidden = false;
        $("masterSubmission").hidden = true;
        $("masterReport").hidden = false;
        $("masterReport").textContent = row.status === "modelled" ? "Report a correction to this part" : "Report this part";
        $("masterReport").onclick = () => offer("part", row, "masterSubmission");
        if (row.status === "modelled") pickPart(row, b);
      };
      return b;
    }));
  }

  function download() {
    const link = element("a");
    link.href = URL.createObjectURL(new Blob([data.csv], { type: "text/csv" }));
    link.download = "master-parts.csv";
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 1e4);
  }

  $("masterSummary").textContent = summaryLine(rows);
  // The exterior-version choice: one option per version, labelled with its lettering and approximate serial range.
  $("exteriorVersion").replaceChildren(...(data.exteriors || []).map((e) => { const option = element("option", e.label + " · " + e.lettering + " · " + e.serials); option.value = e.id; return option; }));
  $("exteriorNote").textContent = data.exteriorNote || "";
  $("versionKey").replaceChildren(...(data.exteriors || []).map((e) => element("li", e.label + ": " + e.lettering + ", " + e.serials)));
  $("levelKey").replaceChildren(...data.levels.map((text, level) => element("li", "Level " + level + ": " + text)));
  for (const id of ["masterSearch", "masterStatus", "masterLevel"]) $(id).oninput = refresh;
  $("masterClear").onclick = () => {
    for (const id of ["masterSearch", "masterStatus", "masterLevel"]) $(id).value = "";
    refresh(); $("masterSearch").focus();
  };
  for (const id of ["partContributionNote", "masterContributionNote"])
    $(id).textContent = isWebAddress(data.repository) ? "Opens GitHub · GitHub account required · Public submission" : "Copy the submission text below to share with the maintainer.";
  $("masterDownload").onclick = download;
  $("masterNew").onclick = () => offer("part", null, "masterSubmission");
  refresh();

  return { rows, refresh, showPart };
}
