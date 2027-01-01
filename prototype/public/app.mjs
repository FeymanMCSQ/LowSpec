import { makeCombobox, modelKey, findReportedModel, hostGraphics, reportedAdapters } from "./hardware-ui.mjs";
import { initAnalytics, trackEvent } from "./analytics.mjs";
import { loadCommunityTests, matchCommunityTestsForGpu } from "./community-tests.mjs";
import { parseDxDiag } from "./dxdiag.mjs";
import { collectGameCsv, collectGameJson, copyText, formatDiscordCatalogue, saveCsv, saveJson, wireHardwareExports } from "./exports.mjs";
import {
  artwork, create, hardwareCoverageNote, number, option, post, priceText, readProfile, reviewLine, saveProfile, tagList, unknownCardParts, verdictLabel,
} from "./game-ui.mjs";

const $ = (id) => document.getElementById(id);
const viewLabels = new Map([...$("view").options].map(({ value, textContent }) => [value, textContent]));
const noEvidence = {
  best: "No strong or borderline matches for this setup and filters.",
  actionable: "No strong matches for this setup and filters.",
  tested: "No benchmark runs match this setup and filters.",
  minimum: "No games with fully confirmed minimum requirements fit this setup and filters.",
  likely: "No games have a strong hardware estimate for this setup and filters.",
  borderline: "No borderline matches for this setup and filters.",
  below: "No games have a documented shortfall for this setup and filters.",
  estimated: "No games are below estimated requirements for this setup and filters.",
  unknown: "No games have unknown evidence for this setup and filters.",
};
const selector = {};
const hardwareRequestKey = "lowspec-hardware-request";
const browseReturnKey = "lowspec-browse-return";
const titleReturnKey = "lowspec-title-return";
const spotlightKey = "lowspec-spotlight";
let spotlightGames = [];
let featuredGame;
const collectionButtons = [...$("collections").querySelectorAll("button[data-collection]")];
const quickSortButtons = [...$("quick-sort").querySelectorAll("button[data-sort]")];
let options;
let active = null;
let activeFilters = { genre: "", budget: "any" };
let titleQuery = "";
let viewBeforeTitle = null;
function syncTitleReturn() {
  try {
    if (titleQuery && viewBeforeTitle && options) {
      sessionStorage.setItem(titleReturnKey, JSON.stringify({
        snapshot: options.snapshot, configured: Boolean(active), ...activeFilters,
        title: titleQuery, view: $("view").value, viewBeforeTitle,
      }));
    } else {
      sessionStorage.removeItem(titleReturnKey);
    }
  } catch {
    // Tab storage is optional.
  }
}
const sortNotes = {
  best: "Matches your interests first, with reviews and hardware fit as supporting signals.",
  popular: "Most Steam reviews first.",
  rated: "Positive reviews adjusted for the number of ratings.",
  newest: "Latest release dates first.",
  gems: "Well-rated games with fewer reviews.",
};
const sortLabels = {
  best: "Best Match",
  popular: "Most Popular",
  rated: "Highest Rated",
  newest: "Newest",
  gems: "Hidden Gems",
};
const budgetLabels = new Map([...$("budget").options].map(({ value, textContent }) => [value, textContent]));
function syncQuickSort(sort) {
  for (const button of quickSortButtons) {
    button.setAttribute("aria-pressed", String(button.dataset.sort === sort));
  }
}
function validateYears() {
  const from = $("fromYear").value.trim();
  const to = $("toYear").value.trim();
  const error = $("ranking-error");
  if ((from && (!/^\d{4}$/.test(from) || Number(from) < 1900)) || (to && (!/^\d{4}$/.test(to) || Number(to) < 1900))) {
    error.textContent = "Enter a 4-digit release year from 1900 onward.";
    error.hidden = false;
    return false;
  }
  if (from && to && Number(from) > Number(to)) {
    error.textContent = "From year must be earlier than or equal to Through year.";
    error.hidden = false;
    return false;
  }
  error.hidden = true;
  return true;
}
function readFilters() {
  const base = { genre: $("genre").value, budget: $("budget").value };
  if ($("ranking").hidden) return base;
  const sort = $("sort").value;
  $("sort-note").textContent = sortNotes[sort];
  syncQuickSort(sort);
  const prefer = [...$("interests").querySelectorAll("input:checked")].map((el) => el.value).join(",");
  return { ...base, sort, prefer, fromYear: $("fromYear").value.trim(), toYear: $("toYear").value.trim() };
}
function setRanking(saved = {}) {
  $("sort").value = Object.hasOwn(sortNotes, saved.sort) ? saved.sort : "best";
  $("fromYear").value = saved.fromYear ?? "";
  $("toYear").value = saved.toYear ?? "";
  $("ranking-error").hidden = true;
  for (const box of $("interests").querySelectorAll("input")) box.checked = (saved.prefer || "").split(",").includes(box.value);
  $("sort-note").textContent = sortNotes[$("sort").value];
  syncQuickSort($("sort").value);
}
let isSample = false;
let result;
let pending;
let resultQuery;
let exportRequest;

function setExportControls() {
  const busy = document.querySelector(".results").getAttribute("aria-busy") === "true";
  const unavailable = !resultQuery || !result?.shown || busy || Boolean(exportRequest);
  $("export-games").disabled = unavailable;
  $("export-json").disabled = unavailable;
  $("copy-discord").disabled = !result?.items?.length || busy;
}

async function runExport(format) {
  if (!resultQuery || !result?.shown || exportRequest) return;
  const request = new AbortController();
  exportRequest = request;
  setExportControls();
  $("cancel-export").hidden = false;
  const status = $("export-status");
  status.hidden = false;
  const upper = format.toUpperCase();
  status.textContent = `Preparing ${upper}…`;
  try {
    const collector = format === "csv" ? collectGameCsv : collectGameJson;
    const output = await collector(resultQuery, {
      signal: request.signal, expectedRows: result.shown,
      onProgress: (done, total) => { status.textContent = `Exporting ${number.format(done)} of ${number.format(total)} ${total === 1 ? "game" : "games"}…`; },
    });
    request.signal.throwIfAborted();
    if (format === "csv") saveCsv(output.parts, "lowspec-games.csv");
    else saveJson(output.payload, "lowspec-games.json");
    trackEvent("export_used", { format, rows: output.rows });
    status.textContent = `Exported ${number.format(output.rows)} ${output.rows === 1 ? "game" : "games"} as ${upper}.`;
  } catch (error) {
    status.textContent = request.signal.aborted ? "Export cancelled." : error.message;
  } finally {
    exportRequest = null;
    $("cancel-export").hidden = true;
    setExportControls();
  }
}

$("cancel-export").addEventListener("click", () => exportRequest?.abort());
$("export-games").addEventListener("click", () => runExport("csv"));
$("export-json").addEventListener("click", () => runExport("json"));
$("copy-discord").addEventListener("click", async () => {
  if (!result?.items?.length) return;
  const status = $("export-status");
  status.hidden = false;
  const text = formatDiscordCatalogue(result, activeFilters, { titleQuery });
  const copied = await copyText(text);
  if (copied) trackEvent("export_used", { format: "discord", rows: Math.min(result.items.length, 10) });
  const shownCount = Math.min(result.items.length, 10);
  status.textContent = copied
    ? `Copied ${shownCount === 1 ? "1 game" : `top ${shownCount} games`} for Discord.`
    : "Could not copy automatically. Check browser clipboard permissions.";
});
function readHardwareReport() {
  const prefix = "#lowspec-hardware?";
  if (!location.hash.startsWith(prefix)) return null;
  const report = location.hash.slice(prefix.length);
  history.replaceState(null, "", location.pathname + location.search + "#hardware");
  if (report.length > 6000) return null;
  const params = new URLSearchParams(report);
  return {
    cpu: (params.get("cpu") || "").slice(0, 200),
    gpus: [...new Set(params.getAll("gpu").slice(0, 8).map((name) => name.slice(0, 200)))].filter(Boolean),
    ram: Number(params.get("ramMiB")) / 1024,
    request: params.get("request"),
  };
}

let hardwareReport = readHardwareReport();

function takeHardwareRequest(request) {
  if (!request || !/^[a-f0-9]{32}$/.test(request)) return false;
  try {
    const [token, expires] = (localStorage.getItem(hardwareRequestKey) || "").split(":");
    if (request !== token) return false;
    localStorage.removeItem(hardwareRequestKey);
    return Number(expires) > Date.now();
  } catch {
    return false;
  }
}

function applyHardwareReport(report) {
  $("hardware-options").open = true;
  const autoSearch = takeHardwareRequest(report.request);
  const cpu = findReportedModel(report.cpu, options.cpus);
  selector.cpu.prefill(cpu ? "" : report.cpu);
  if (cpu) selector.cpu.set(cpu.id);

  const gpus = reportedAdapters(report.gpus, cpu, options.gpus);
  const irisXeReported = report.gpus.some((name) => modelKey(name) === "intelirisxe");
  const choices = $("detected-gpus");
  choices.replaceChildren();
  const select = ({ name, model }) => model ? selector.gpu.set(model.id) : selector.gpu.prefill(name);
  if (gpus.length === 1) select(gpus[0]);
  else selector.gpu.prefill("");
  if (gpus.length > 1) {
    for (const gpu of gpus) {
      const button = create("button", gpu.model?.label ?? gpu.name, "secondary");
      button.type = "button";
      button.addEventListener("click", () => {
        select(gpu);
        (gpu.model ? $("find") : $("gpu")).focus();
      });
      choices.append(button);
    }
  }
  choices.hidden = gpus.length < 2;

  const ram = $("ram");
  ram.value = "";
  const memoryKnown = Number.isInteger(report.ram) && report.ram >= 1 && report.ram <= 1024;
  if (memoryKnown) {
    if (![...ram.options].some(({ value }) => value === String(report.ram))) {
      option(ram, String(report.ram), `${report.ram} GiB`);
    }
    ram.value = String(report.ram);
  }

  const missing = [
    !cpu && "processor",
    !gpus.some(({ model }) => model) && "graphics card",
    !memoryKnown && "system memory",
  ].filter(Boolean);
  const message = $("hardware-report");
  const reportedGraphics = report.gpus.length > 1 ? ` Windows reported: ${report.gpus.join(", ")}.` : "";
  const variantHint = irisXeReported && !hostGraphics("Intel Iris Xe Graphics", cpu)
    ? " Windows reported Iris Xe without the variant. Search for Iris Xe to see the 80 EU and 96 EU choices."
    : "";
  message.textContent = missing.length
    ? `LowSpec couldn’t match the reported ${missing.join(", ")}. Check the fields before searching.${reportedGraphics}${variantHint}`
    : `Review your detected hardware${gpus.length > 1 ? " and choose a graphics card" : ""}, then select Find games.${reportedGraphics}`;
  message.hidden = false;
  $("field-error").hidden = true;
  $("hardware").scrollIntoView({ block: "start" });
  if (autoSearch && cpu && gpus.length === 1 && gpus[0].model && memoryKnown) {
    message.textContent = "Used your detected hardware. You can edit these specs at any time.";
    $("profile-form").requestSubmit();
  }
}

window.addEventListener("hashchange", () => {
  if (location.hash === "#hardware") $("hardware-options").open = true;
  const report = readHardwareReport();
  if (!report) return;
  if (options) applyHardwareReport(report);
  else hardwareReport = report;
});

function card(game) {
  const box = create("article", null, "game-card");
  const link = create("a", null, "card-link");
  link.href = `/game/${game.appid}`;
  const title = create("h3", game.name, "card-title");
  title.id = `game-title-${game.appid}`;
  link.setAttribute("aria-labelledby", title.id);
  const body = create("div", null, "card-content");
  const facts = create("div", null, "card-facts");
  facts.append(reviewLine(game.reviews), create("span", priceText(game.priceCents),
    game.priceCents == null ? "price missing" : "price"));
  body.append(title, facts);
  const communityHits = matchCommunityTestsForGpu(game.appid, active?.gpu);
  const videoVerifiedPlayable = communityHits.some((h) => h.outcome === "playable");
  if (game.type) {
    if (videoVerifiedPlayable && !["below", "minimum", "tested"].includes(game.type)) {
      body.append(create("span", "Video verified", "evidence-badge tested"));
    } else {
      body.append(create("span", verdictLabel(game), `evidence-badge ${game.type}`));
    }
    const partial = unknownCardParts(game);
    if (partial && !videoVerifiedPlayable) {
      const checks = create("p", null, "card-checks");
      partial.passed.forEach((label, index) => {
        if (index > 0) checks.append(" · ");
        checks.append(create("span", `✓ ${label}`, "check-pass"));
      });
      if (partial.passed.length) checks.append(" · ");
      checks.append(create("span", partial.gapText, "check-gap"));
      body.append(checks);
    }
  }
  if (communityHits.length) {
    const anyPlayable = videoVerifiedPlayable;
    const primary = communityHits.find((h) => h.outcome === "playable") || communityHits[0];
    const label = communityHits.length > 1
      ? `${communityHits.length} video tests: ${anyPlayable ? "Ran" : "Failed"} on ${primary.gpuLabel}`
      : anyPlayable
        ? `Video proof: Ran on ${primary.gpuLabel}`
        : `Video proof: Failed on ${primary.gpuLabel}`;
    body.append(
      create("span", label, `community-card-pill ${anyPlayable ? "playable" : "failed"}`)
    );
  }
  body.append(tagList(game, 2));
  if (options.gameMetadata) link.append(artwork(game.headerImage, game.name));
  link.append(body);
  box.append(link);
  return box;
}

function setSpotlight(items, returning) {
  if (!options.gameMetadata) return;
  const hasCover = ({ headerImage }) => Boolean(headerImage);
  const laterCovers = items.slice(6).filter(hasCover);
  spotlightGames = laterCovers.length ? laterCovers : items.filter(hasCover);
  if (featuredGame) {
    $("next-feature").hidden = !spotlightGames.some(({ appid }) => appid !== featuredGame.appid);
    return;
  }

  let previous;
  try {
    const saved = JSON.parse(sessionStorage.getItem(spotlightKey));
    if (saved?.snapshot === options.snapshot && Number.isSafeInteger(saved.appid) && saved.appid > 0 &&
        typeof saved.name === "string" && typeof saved.headerImage === "string") previous = saved;
  } catch {
    // The spotlight still works if tab storage is unavailable.
  }

  const alternatives = spotlightGames.filter(({ appid }) => appid !== previous?.appid);
  const choices = alternatives.length ? alternatives : spotlightGames;
  const game = (returning && previous) || choices[Math.floor(Math.random() * choices.length)];
  if (game) displaySpotlight(game);
}

function displaySpotlight(game, announce = false) {
  featuredGame = game;
  const spotlight = $("spotlight");
  const caption = create("span", null, "spotlight-caption");
  caption.append(create("span", game.name, "spotlight-title"));
  spotlight.href = `/game/${game.appid}`;
  spotlight.setAttribute("aria-label", `Explore ${game.name}`);
  spotlight.replaceChildren(artwork(game.headerImage, game.name, { eager: true }), caption);
  spotlight.hidden = false;
  $("feature-frame").hidden = false;
  $("next-feature").hidden = !spotlightGames.some(({ appid }) => appid !== game.appid);
  if (announce) {
    $("feature-status").textContent = `Now featuring ${game.name}`;
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
      spotlight.animate([{ opacity: .55 }, { opacity: 1 }], { duration: 220, easing: "ease-out" });
    }
  }
  try {
    const { appid, name, headerImage } = game;
    sessionStorage.setItem(spotlightKey, JSON.stringify({ snapshot: options.snapshot, appid, name, headerImage }));
  } catch {
    // A tab without storage can still pick a game on each load.
  }
}

$("next-feature").addEventListener("click", () => {
  const choices = spotlightGames.filter(({ appid }) => appid !== featuredGame?.appid);
  if (!choices.length) return;
  displaySpotlight(choices[Math.floor(Math.random() * choices.length)], true);
  if ($("next-feature").hidden) $("spotlight").focus({ preventScroll: true });
});

function selectedCollection(view) {
  if (titleQuery) return null;
  const { budget, genre } = activeFilters;
  const defaultView = active ? "actionable" : "all";
  if (budget === "free" && !genre && (view === defaultView || view === "best")) return "free";
  if (genre === "Indie" && budget === "any" && (view === defaultView || view === "best")) return "indie";
  if (budget === "any") return view;
  return null;
}

function showCollection(view) {
  const collection = selectedCollection(view);
  const complete = Boolean(options?.completeCatalogue);
  const headings = {
    best: "Best for your PC",
    free: "Free to play",
    indie: "Indie games",
    actionable: "Game recommendations",
    tested: "Tested on matching hardware",
    minimum: complete ? "Strong matches" : "Meets publisher minimum",
    likely: complete ? "Likely playable" : "Likely compatible",
    borderline: complete ? "Playable with tweaks" : "Near minimum",
    unknown: complete ? "Uncertain or unassessed" : "Compatibility unknown",
    below: complete ? "Known incompatibilities" : "Below stated minimum",
    estimated: "Below estimated requirements",
    all: "Browse games",
  };
  const { genre } = activeFilters;
  const modeHeading = headings[collection] ?? (active ? headings[view] : null) ?? "Browse games";
  $("results-title").textContent = titleQuery ? "Search results"
    : genre ? `${genre} games` : modeHeading;
  const canBrowse = options.completeCatalogue || Boolean(active);
  $("collections").hidden = !canBrowse;
  $("genre-collections").hidden = !canBrowse || !options.genreCollections?.length;
  for (const button of collectionButtons) {
    const name = button.dataset.collection;
    button.hidden = (name === "indie" && !options.genres.includes("Indie")) ||
      (!active && (name === "best" || name === "actionable" || name === "borderline"));
    button.setAttribute("aria-pressed", String(name === collection));
  }
  for (const tile of $("genre-collections").querySelectorAll("button[data-genre]")) {
    tile.setAttribute("aria-pressed", String(!titleQuery && genre === tile.dataset.genre));
  }
}

function populateGenreTiles(collections) {
  const tiles = collections.filter(({ featured }) => featured).map(({ genre, headerImage }) => {
    const tile = genreButton(genre, "genre-tile");
    const cover = artwork(headerImage, genre);
    cover.setAttribute("aria-hidden", "true");
    tile.append(cover, create("span", genre, "genre-label"));
    return tile;
  });
  $("genre-tiles").replaceChildren(...tiles);
  const groups = new Map();
  for (const { genre, kind, featured, members } of collections) {
    if (featured || members < 40) continue;
    if (!groups.has(kind)) groups.set(kind, []);
    groups.get(kind).push(genreButton(genre, "secondary"));
  }
  $("genre-list").replaceChildren(...[["Genre", "Genres"], ["Subgenre", "Subgenres"], ["Mechanic", "Mechanics"]]
    .filter(([kind]) => groups.has(kind)).map(([kind, label]) => {
      const group = create("div", null, "genre-group");
      group.append(create("h3", label), ...groups.get(kind));
      return group;
    }));
  $("genre-list").append(create("p", "No matching genres.", "form-note genre-empty"));
  $("genre-list").querySelector(".genre-empty").hidden = true;
  $("more-genres").hidden = !groups.size;
}

function filterGenreList(query) {
  const needle = query.trim().toLowerCase();
  let visible = 0;
  for (const group of $("genre-list").querySelectorAll(".genre-group")) {
    let groupMatches = 0;
    for (const button of group.querySelectorAll("button[data-genre]")) {
      const match = !needle || button.dataset.genre.toLowerCase().includes(needle);
      button.hidden = !match;
      if (match) groupMatches++;
    }
    group.hidden = groupMatches === 0;
    visible += groupMatches;
  }
  const emptyNote = $("genre-list").querySelector(".genre-empty");
  if (emptyNote) emptyNote.hidden = visible > 0;
}

function renderActiveFilters() {
  const bar = $("active-filters");
  const chips = [];
  const addChip = (label, removeLabel, onRemove) => {
    const button = create("button", null, "filter-chip");
    button.type = "button";
    button.setAttribute("aria-label", removeLabel);
    button.append(create("span", label), create("span", "×", "chip-remove"));
    button.addEventListener("click", onRemove);
    chips.push(button);
  };
  if (titleQuery) {
    addChip(`Title: ${titleQuery}`, `Remove title search ${titleQuery}`, () => {
      titleQuery = "";
      $("title-query").value = "";
      if (viewBeforeTitle) {
        $("view").value = viewBeforeTitle;
        viewBeforeTitle = null;
      }
      syncTitleReturn();
      search();
    });
  }
  if (activeFilters.genre) {
    addChip(`Genre: ${activeFilters.genre}`, `Remove genre ${activeFilters.genre}`, () => {
      $("genre").value = "";
      activeFilters = readFilters();
      search();
    });
  }
  if (activeFilters.budget && activeFilters.budget !== "any") {
    const label = budgetLabels.get(activeFilters.budget) ?? activeFilters.budget;
    addChip(`Budget: ${label}`, `Remove budget ${label}`, () => {
      $("budget").value = "any";
      activeFilters = readFilters();
      search();
    });
  }
  if (activeFilters.fromYear || activeFilters.toYear) {
    const range = activeFilters.fromYear && activeFilters.toYear
      ? `${activeFilters.fromYear}–${activeFilters.toYear}`
      : activeFilters.fromYear ? `From ${activeFilters.fromYear}` : `Through ${activeFilters.toYear}`;
    addChip(`Years: ${range}`, `Remove release year filter ${range}`, () => {
      $("fromYear").value = "";
      $("toYear").value = "";
      $("ranking-error").hidden = true;
      activeFilters = readFilters();
      search();
    });
  }
  if (activeFilters.sort && activeFilters.sort !== "best") {
    const label = sortLabels[activeFilters.sort] ?? activeFilters.sort;
    addChip(`Sort: ${label}`, `Reset sort ${label} to Best Match`, () => {
      $("sort").value = "best";
      activeFilters = readFilters();
      search();
    });
  }
  if (activeFilters.prefer) {
    for (const pref of activeFilters.prefer.split(",")) {
      addChip(`Prefer: ${pref}`, `Remove preference ${pref}`, () => {
        const box = [...$("interests").querySelectorAll("input")].find((el) => el.value === pref);
        if (box) box.checked = false;
        activeFilters = readFilters();
        search();
      });
    }
  }
  bar.replaceChildren(...chips);
  bar.hidden = !chips.length;
}

function genreButton(genre, className) {
  const button = create("button", className === "genre-tile" ? null : genre, className);
  button.type = "button";
  button.dataset.genre = genre;
  return button;
}

function empty(title, message, error = false) {
  $("empty").hidden = false;
  $("empty-title").textContent = title;
  $("empty-copy").textContent = message;
  $("show-borderline").hidden = true;
  $("show-all-evidence").hidden = true;
  $("retry").hidden = !error;
  $("clear").hidden = error || (!titleQuery && !activeFilters.genre && !activeFilters.fromYear && !activeFilters.toYear && activeFilters.budget === "any" && !activeFilters.prefer);
  $("clear").textContent = titleQuery ? "Clear search and filters"
    : activeFilters.fromYear || activeFilters.toYear || activeFilters.prefer ? "Clear filters" : "Clear genre and budget";
  $("empty-sample").hidden = error || isSample;
}

function render(data, returning) {
  result = data;
  const filterCount = [activeFilters.genre, activeFilters.budget !== "any", activeFilters.prefer,
    activeFilters.fromYear, activeFilters.toYear, activeFilters.sort && activeFilters.sort !== "best"].filter(Boolean).length;
  const filtered = filterCount > 0;
  $("filter-label").textContent = filtered ? `Filters (${filterCount})` : "Filters";
  const complete = data.scope === "catalogue";
  const view = $("view");
  view.disabled = !data.profile;
  $("view-control").hidden = !data.profile;
  for (const item of view.options) {
    if (!data.profile) break;
    const count = item.value === "all" ? data.total
      : item.value === "best" ? data.actionable + data.counts.borderline
      : item.value === "actionable" ? data.actionable : data.counts[item.value] ?? 0;
    const label = complete ? ({
      borderline: "Playable with tweaks", minimum: "Strong match", likely: "Likely playable",
      below: "Known incompatibility", unknown: "Uncertain or unassessed", all: "All games",
    }[item.value] ?? viewLabels.get(item.value)) : viewLabels.get(item.value);
    item.hidden = item.value === "estimated" && !complete;
    item.textContent = `${label} (${number.format(count)})`;
    item.disabled = data.total > 0 && count === 0;
  }
  view.value = data.view;
  showCollection(data.view);
  renderActiveFilters();
  const switched = data.view !== data.requestedView;
  const notice = $("evidence-notice");
  const nonRecommendedNotes = {
    all: "Showing all evidence for these filters, including uncertain titles and known incompatibilities. Uncertain cards show which parts passed instead of guessing.",
    unknown: "Showing games with missing, unrecognised, or unverified requirements. These are not recommendations — each card shows which parts could be checked.",
    below: "Showing games with documented hardware incompatibilities. These are not recommended for this setup.",
    estimated: "Showing games where hardware estimates fall below the listed minimum. Actual playability at lower settings is unknown.",
  };
  const noticeText = switched
    ? `${noEvidence[data.requestedView]} Showing all evidence for these games instead.`
    : (data.profile && data.shown > 0 ? nonRecommendedNotes[data.view] ?? "" : "");
  notice.hidden = !noticeText;
  notice.textContent = noticeText;
  $("result-caption").textContent = !data.profile ? `${number.format(data.total)} ${data.total === 1 ? "game" : "games"}`
    : data.view === "best"
    ? `${number.format(data.actionable)} recommended, ${number.format(data.counts.borderline)} ${complete ? "playable with tweaks" : "near minimum"}`
    : data.view === "actionable"
      ? `${number.format(data.actionable)} recommended ${data.actionable === 1 ? "game" : "games"}.`
      : `${number.format(data.shown)} ${data.shown === 1 ? "game" : "games"} in this view.`;
  const borderlineNote = $("borderline-note");
  borderlineNote.hidden = data.view !== "borderline" || data.counts.borderline === 0;
  borderlineNote.textContent = complete ? "These games have some supporting evidence and unresolved hardware checks or performance estimates."
    : "100% is the listed minimum. Games near the minimum may need lower graphics settings.";
  const context = $("result-context");
  const editHardware = create("a", "Edit hardware", "edit-hardware");
  editHardware.href = "#hardware";
  context.replaceChildren(...(data.profile ? [
    create("span", isSample ? "Sample setup" : "Your setup", "context-label"),
    create("span", data.profile.cpu), create("span", data.profile.gpu), create("span", `${data.profile.ram} GiB RAM`),
    editHardware,
  ] : []));
  context.hidden = !data.profile;
  const coverage = hardwareCoverageNote(data.profile);
  $("hardware-coverage").textContent = coverage;
  $("hardware-coverage").hidden = !coverage;
  $("hardware-hint").textContent = active ? "Edit your specs" : "Add your specs";
  $("hero-hardware").textContent = active ? "Edit your specs" : "Add your specs";
  setSpotlight(data.items, returning);
  $("game-list").replaceChildren(...data.items.map(card));
  $("empty").hidden = true;
  if (!data.items.length) {
    if (titleQuery && !data.total) empty("No games match this search", "Check the title or clear your genre and budget filters.");
    else if (filtered && !data.total) empty("No games match these filters", "Try another genre, release year, or budget.");
    else if (data.profile && data.total > 0) {
      const breakdown = [
        data.counts.borderline && `${number.format(data.counts.borderline)} ${complete ? "playable with tweaks" : "near minimum"}`,
        data.counts.unknown && `${number.format(data.counts.unknown)} ${complete ? "uncertain or unassessed" : "unknown"}`,
        data.counts.estimated && `${number.format(data.counts.estimated)} below estimated requirements`,
        data.counts.below && `${number.format(data.counts.below)} ${complete ? "known incompatibilities" : "below minimum"}`,
      ].filter(Boolean);
      const summary = breakdown.length ? ` (${breakdown.join(", ")})` : "";
      empty(
        noEvidence[data.view] || "No games in this compatibility view",
        `${number.format(data.total)} ${data.total === 1 ? "game matches" : "games match"} these filters in other evidence${summary}. LowSpec keeps uncertain and incompatible titles out of recommendations unless you choose to view them.`,
      );
      if (data.view === "actionable" && data.counts.borderline > 0) {
        $("show-borderline").textContent = `Show ${number.format(data.counts.borderline)} ${complete ? "Playable with tweaks" : "Near minimum"}`;
        $("show-borderline").hidden = false;
      }
      $("show-all-evidence").textContent = `Show all ${number.format(data.total)} ${data.total === 1 ? "game" : "games"} (all evidence)`;
      $("show-all-evidence").hidden = false;
    } else if (complete) empty("No games in this view", "Choose All games to browse the full catalogue.");
    else empty("No games in this shortlist", "Check your hardware or try the example setup.");
  }
  $("pagination").hidden = data.pages < 2;
  $("previous").disabled = data.page <= 1;
  $("next").disabled = data.page >= data.pages;
  $("page-status").textContent = `Page ${number.format(data.page)} of ${number.format(data.pages)}`;
  $("page-number").value = String(data.page);
  $("page-number").max = String(data.pages);
}

async function readJson(url, signal) {
  const response = await fetch(url, { signal });
  const payload = await response.json().catch(() => {
    throw new Error("Game search is temporarily unavailable. Please try again.");
  });
  if (!response.ok) throw new Error(payload.error || "The catalogue could not be loaded.");
  return payload;
}

async function search(page = 1, scroll = false, returning = null) {
  if (!active && !options.completeCatalogue) return;
  exportRequest?.abort();
  resultQuery = null;
  setExportControls();
  pending?.abort();
  const request = new AbortController();
  pending = request;
  document.querySelector(".results").setAttribute("aria-busy", "true");
  $("result-caption").textContent = "Finding games…";
  $("pagination").hidden = true;
  $("empty").hidden = true;
  $("game-list").classList.add("is-loading");
  $("borderline-note").hidden = true;
  $("evidence-notice").hidden = true;
  $("hardware-coverage").hidden = true;
  const query = new URLSearchParams({
    ...(active ? { ...active, modernDirectX: active.modernDirectX ? "1" : "0", view: $("view").value, fallback: "0" }
      : { browse: "1" }),
    ...activeFilters, page: String(page), title: titleQuery,
  });
  try {
    const payload = await readJson(`/api/games?${query}`, request.signal);
    if (pending !== request) return;
    resultQuery = new URLSearchParams(query);
    render(payload, returning);
    if (scroll) document.querySelector(".results").scrollIntoView({ block: "start" });
    else if (returning && !location.hash) {
      const spotlight = $("spotlight");
      const target = returning.spotlight && spotlight.pathname.endsWith(`/${returning.appid}`)
        ? spotlight : $(`game-title-${returning.appid}`)?.closest("a");
      target?.focus({ preventScroll: true });
      window.scrollTo(0, returning.scrollY);
    }
  } catch (error) {
    if (request.signal.aborted) return;
    $("game-list").replaceChildren();
    $("result-caption").textContent = "Unable to load recommendations.";
    empty("Game search unavailable", error.message, true);
  } finally {
    if (pending === request) {
      $("game-list").classList.remove("is-loading");
      document.querySelector(".results").setAttribute("aria-busy", "false");
      setExportControls();
    }
  }
}

function restoreBrowse() {
  try {
    const rawBrowse = sessionStorage.getItem(browseReturnKey);
    sessionStorage.removeItem(browseReturnKey);
    const saved = rawBrowse ? JSON.parse(rawBrowse) : JSON.parse(sessionStorage.getItem(titleReturnKey));
    if (!saved || saved.snapshot !== options.snapshot) return null;
    if (saved.genre && options.genres.includes(saved.genre)) $("genre").value = saved.genre;
    if ([...$("budget").options].some(({ value }) => value === saved.budget)) $("budget").value = saved.budget;
    setRanking(saved);
    activeFilters = readFilters();
    if (options.completeCatalogue && typeof saved.title === "string") {
      titleQuery = saved.title.slice(0, 100);
      $("title-query").value = titleQuery;
    }
    const wasConfigured = rawBrowse ? saved.profile !== "null" : Boolean(saved.configured);
    if (wasConfigured === Boolean(active)) {
      if (viewLabels.has(saved.view) && (saved.view !== "estimated" || options.completeCatalogue)) {
        $("view").value = saved.view;
      }
      if (titleQuery && viewLabels.has(saved.viewBeforeTitle) && (saved.viewBeforeTitle !== "estimated" || options.completeCatalogue)) {
        viewBeforeTitle = saved.viewBeforeTitle;
      }
    }
    syncTitleReturn();
    if (rawBrowse && Number.isSafeInteger(saved.page) && saved.page >= 1) return saved;
  } catch {
    // A new search is still available with blocked or cleared tab storage.
  }
  return null;
}

document.querySelector(".workspace").addEventListener("click", (event) => {
  if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  if (event.target.closest('a[href="#hardware"]')) {
    $("hardware-options").open = true;
    $("hardware").focus({ preventScroll: true });
    return;
  }
  const card = event.target.closest(".card-link, #spotlight");
  if (!card || !result) return;
  try {
    sessionStorage.setItem(browseReturnKey, JSON.stringify({
      snapshot: options.snapshot, profile: JSON.stringify(active), ...activeFilters, title: titleQuery,
      view: result.view, viewBeforeTitle, page: result.page, scrollY: window.scrollY,
      appid: card.pathname.split("/").at(-1), spotlight: card.id === "spotlight",
    }));
  } catch {
    // The game's ordinary link still works.
  }
});

function useSample() {
  if (!options) return;
  $("hardware-report").hidden = true;
  $("detected-gpus").hidden = true;
  selector.cpu.set(options.defaults.cpu);
  selector.gpu.set(options.defaults.gpu);
  $("ram").value = String(options.defaults.ram);
  $("directx").checked = options.defaults.modernDirectX;
  $("genre").value = "";
  $("budget").value = "any";
  titleQuery = "";
  viewBeforeTitle = null;
  syncTitleReturn();
  $("title-query").value = "";
  $("view").value = "actionable";
  $("field-error").hidden = true;
  active = { ...options.defaults };
  setRanking();
  activeFilters = readFilters();
  isSample = true;
  saveProfile(active, isSample);
  search();
}

function setRamValue(select, ram) {
  if (!select) return;
  if (![...select.options].some(({ value }) => value === String(ram))) {
    option(select, String(ram), `${ram} GiB`);
  }
  select.value = String(ram);
}

function readFormHardware() {
  const cpu = selector.cpu?.value() ?? $("cpu").value.trim();
  const gpu = selector.gpu?.value()
    ?? hostGraphics($("gpu").value, options?.cpus?.find(({ id }) => id === cpu))
    ?? $("gpu").value.trim();
  const ram = Number($("ram").value);
  if (!cpu || !gpu || !Number.isInteger(ram) || ram < 1 || ram > 1024) return null;
  return { cpu, gpu, ram, modernDirectX: $("directx").checked };
}

function applyQuickPreset(cpu, gpu, ram) {
  if (!options) return;
  const cpuMatch = findReportedModel(cpu, options.cpus);
  const gpuMatch = findReportedModel(gpu, options.gpus);
  if (!cpuMatch || !gpuMatch) return;
  $("hardware-report").hidden = true;
  $("detected-gpus").hidden = true;
  $("field-error").hidden = true;
  selector.cpu.set(cpuMatch.id);
  selector.gpu.set(gpuMatch.id);
  setRamValue($("ram"), ram);
  $("directx").checked = true;
  const wasConfigured = Boolean(active);
  active = { cpu: cpuMatch.id, gpu: gpuMatch.id, ram, modernDirectX: true };
  if (!$("ranking").hidden && !validateYears()) return;
  activeFilters = readFilters();
  isSample = false;
  saveProfile(active, isSample);
  if (titleQuery) $("view").value = "all";
  else if (!wasConfigured) $("view").value = "actionable";
  trackEvent("specs_submitted", {
    cpu: active.cpu,
    gpu: active.gpu,
    ram_gb: active.ram,
    input_method: "quick_preset",
  });
  search(1, true);
}

const presetsBar = $("hardware-presets");
if (presetsBar) {
  presetsBar.addEventListener("click", (event) => {
    const chip = event.target.closest(".preset-chip");
    if (!chip || !options) return;
    applyQuickPreset(chip.dataset.cpu, chip.dataset.gpu, Number(chip.dataset.ram));
  });
}

$("profile-form").addEventListener("submit", (event) => {
  event.preventDefault();
  if (!options) return;
    if (selector.gpu.needsVariant()) {
      $("field-error").textContent = "Choose your graphics card variant from the list.";
      $("field-error").hidden = false;
      $("gpu").focus();
      return;
    }
  const cpu = selector.cpu.value() ?? $("cpu").value.trim();
  const gpu = selector.gpu.value() ?? hostGraphics($("gpu").value, options.cpus.find(({ id }) => id === cpu))
    ?? $("gpu").value.trim();
  if (!cpu || !gpu) {
    $("field-error").textContent = "Enter a processor and graphics card.";
    $("field-error").hidden = false;
    $(cpu ? "gpu" : "cpu").focus();
    return;
  }
  $("field-error").hidden = true;
  const wasConfigured = Boolean(active);
  selector.cpu.set(cpu);
  selector.gpu.set(gpu);
  active = { cpu, gpu, ram: Number($("ram").value), modernDirectX: $("directx").checked };
  if (!$("ranking").hidden && !validateYears()) return;
  activeFilters = readFilters();
  isSample = false;
  saveProfile(active, isSample);
  if (titleQuery) $("view").value = "all";
  else if (!wasConfigured) $("view").value = "actionable";
  trackEvent("specs_submitted", {
    cpu: active?.cpu || "unknown",
    gpu: active?.gpu || "unknown",
    ram_gb: active?.ram || 0,
    input_method: "form",
  });
  search(1, true);
});
$("view").addEventListener("change", () => {
  viewBeforeTitle = null;
  syncTitleReturn();
  search();
});
for (const id of ["genre", "budget", "sort", "fromYear", "toYear", "interests"]) {
  $(id).addEventListener("change", () => {
    if (id === "interests") $("sort").value = "best";
    if (!$("ranking").hidden && !validateYears()) return;
    activeFilters = readFilters();
    if (options) search();
  });
}
for (const button of quickSortButtons) {
  button.addEventListener("click", () => {
    if (!$("ranking").hidden && !validateYears()) return;
    $("sort").value = button.dataset.sort;
    activeFilters = readFilters();
    if (options) search();
  });
}
$("recent-games").addEventListener("click", () => {
  $("fromYear").value = "2020";
  $("toYear").value = "";
  $("sort").value = "newest";
  $("ranking-error").hidden = true;
  activeFilters = readFilters();
  if (options) search();
});
$("reset-ranking").addEventListener("click", () => {
  setRanking();
  activeFilters = readFilters();
  search();
});
$("show-borderline").addEventListener("click", () => {
  $("view").value = "borderline";
  search();
});
$("show-all-evidence").addEventListener("click", () => {
  $("view").value = "all";
  search();
});
$("genre-filter").addEventListener("input", (event) => filterGenreList(event.currentTarget.value));
$("more-genres").addEventListener("toggle", () => {
  if (!$("more-genres").open) {
    $("genre-filter").value = "";
    filterGenreList("");
  }
});
$("more-genres").addEventListener("keydown", (event) => {
  if (event.key !== "Escape" || !$("more-genres").open) return;
  $("more-genres").open = false;
  $("more-genres").querySelector("summary").focus();
});

function openCollection({ genre = "", budget = "any", view = active ? "actionable" : "all" }, fromGenre = false) {
  $("genre").value = genre;
  $("budget").value = budget;
  activeFilters = readFilters();
  titleQuery = $("title-query").value = "";
  viewBeforeTitle = null;
  syncTitleReturn();
  $("view").value = view;
  $("filters").open = false;
  if (fromGenre) $("results-title").focus({ preventScroll: true });
  search(1, fromGenre);
}

for (const button of collectionButtons) {
  button.addEventListener("click", () => {
    const collection = button.dataset.collection;
    openCollection({
      genre: collection === "indie" ? "Indie" : "",
      budget: collection === "free" ? "free" : "any",
      view: collection === "borderline" || collection === "all" || collection === "actionable" || collection === "best" ? collection : undefined,
    });
  });
}
$("genre-collections").addEventListener("click", (event) => {
  const tile = event.target.closest("button[data-genre]");
  if (tile) {
    $("more-genres").open = false;
    const nextGenre = activeFilters.genre === tile.dataset.genre ? "" : tile.dataset.genre;
    openCollection({ genre: nextGenre, budget: $("budget").value, view: active ? $("view").value : "all" }, true);
  }
});
$("filters").addEventListener("keydown", (event) => {
  if (event.key !== "Escape" || !$("filters").open) return;
  $("filters").open = false;
  $("filters").querySelector("summary").focus();
});
const suggestList = $("title-suggestions");
let suggestTimer = null;
let suggestController = null;
let suggestItems = [];
let suggestIndex = -1;

function closeTitleSuggestions() {
  clearTimeout(suggestTimer);
  suggestController?.abort();
  suggestItems = [];
  suggestIndex = -1;
  if (suggestList) {
    suggestList.hidden = true;
    suggestList.replaceChildren();
  }
  $("title-query")?.setAttribute("aria-expanded", "false");
}

function renderTitleSuggestions(query, items) {
  if (!suggestList) return;
  suggestItems = items;
  suggestIndex = -1;
  suggestList.replaceChildren();
  if (!items.length) {
    suggestList.hidden = true;
    $("title-query")?.setAttribute("aria-expanded", "false");
    return;
  }
  const frag = document.createDocumentFragment();
  items.forEach((item, idx) => {
    const li = create("li", "", "");
    li.setAttribute("role", "option");
    li.setAttribute("aria-selected", "false");
    li.dataset.index = String(idx);
    li.dataset.appid = String(item.appid);
    li.append(
      create("span", item.name, "suggest-name"),
      create("span", "Check →", "suggest-cta"),
    );
    frag.append(li);
  });
  const allLi = create("li", `Search all results for “${query}”`, "suggest-all");
  allLi.setAttribute("role", "option");
  allLi.setAttribute("aria-selected", "false");
  allLi.dataset.index = String(items.length);
  allLi.dataset.searchAll = "1";
  frag.append(allLi);
  suggestList.append(frag);
  suggestList.hidden = false;
  $("title-query")?.setAttribute("aria-expanded", "true");
}

function highlightTitleSuggestion(nextIdx) {
  if (!suggestList || suggestList.hidden) return;
  const rows = [...suggestList.querySelectorAll("li")];
  if (!rows.length) return;
  suggestIndex = nextIdx < -1 ? rows.length - 1 : nextIdx >= rows.length ? -1 : nextIdx;
  rows.forEach((li, i) => li.setAttribute("aria-selected", String(i === suggestIndex)));
  if (suggestIndex >= 0) rows[suggestIndex].scrollIntoView({ block: "nearest" });
}

function pickTitleSuggestion(li) {
  if (!li) return;
  if (li.dataset.searchAll === "1") {
    closeTitleSuggestions();
    applyTitleSearch($("title-query").value.trim());
    return;
  }
  const appid = li.dataset.appid;
  closeTitleSuggestions();
  if (appid) {
    if (active) saveProfile(active, isSample);
    window.location.href = `/game/${appid}`;
  }
}

function applyTitleSearch(nextQuery) {
  closeTitleSuggestions();
  const wasEmpty = !titleQuery;
  titleQuery = nextQuery;
  if (titleQuery) {
    if (wasEmpty && active) viewBeforeTitle = $("view").value;
    $("genre").value = "";
    $("budget").value = "any";
    $("fromYear").value = "";
    $("toYear").value = "";
    $("ranking-error").hidden = true;
    activeFilters = readFilters();
    $("view").value = "all";
  } else if (viewBeforeTitle && active) {
    $("view").value = viewBeforeTitle;
    viewBeforeTitle = null;
  } else {
    $("view").value = active ? "actionable" : "all";
  }
  syncTitleReturn();
  search();
}
$("title-search").addEventListener("submit", (event) => {
  event.preventDefault();
  applyTitleSearch($("title-query").value.trim());
});
$("title-query").addEventListener("search", () => {
  if (!$("title-query").value.trim() && titleQuery) applyTitleSearch("");
});
$("title-query").addEventListener("input", () => {
  const q = $("title-query").value.trim();
  clearTimeout(suggestTimer);
  suggestController?.abort();
  if (!options?.completeCatalogue || q.length < 2) {
    closeTitleSuggestions();
    return;
  }
  suggestTimer = setTimeout(async () => {
    const controller = new AbortController();
    suggestController = controller;
    try {
      const res = await fetch(`/api/games?suggest=1&title=${encodeURIComponent(q)}`, { signal: controller.signal });
      if (!res.ok || controller.signal.aborted) return;
      const data = await res.json();
      if (controller.signal.aborted || $("title-query").value.trim() !== q) return;
      renderTitleSuggestions(q, Array.isArray(data.items) ? data.items : []);
    } catch {
      // Ignore aborted or transient autocomplete fetches.
    }
  }, 140);
});
$("title-query").addEventListener("keydown", (event) => {
  if (!suggestList || suggestList.hidden) return;
  if (event.key === "ArrowDown") {
    event.preventDefault();
    highlightTitleSuggestion(suggestIndex + 1);
  } else if (event.key === "ArrowUp") {
    event.preventDefault();
    highlightTitleSuggestion(suggestIndex - 1);
  } else if (event.key === "Escape") {
    event.preventDefault();
    closeTitleSuggestions();
  } else if (event.key === "Enter" && suggestIndex >= 0) {
    event.preventDefault();
    pickTitleSuggestion(suggestList.querySelectorAll("li")[suggestIndex]);
  }
});
suggestList?.addEventListener("mousedown", (event) => {
  const li = event.target.closest("li");
  if (!li) return;
  event.preventDefault();
  pickTitleSuggestion(li);
});
document.addEventListener("click", (event) => {
  if (!event.target.closest("#title-search")) closeTitleSuggestions();
});
$("sample").addEventListener("click", useSample);
$("previous").addEventListener("click", () => search(result.page - 1, true));
$("next").addEventListener("click", () => search(result.page + 1, true));
$("page-jump").addEventListener("submit", (event) => {
  event.preventDefault();
  search($("page-number").valueAsNumber, true);
});
$("clear").addEventListener("click", () => {
  $("genre").value = "";
  $("budget").value = "any";
  titleQuery = "";
  $("title-query").value = "";
  if (viewBeforeTitle && active) {
    $("view").value = viewBeforeTitle;
    viewBeforeTitle = null;
  }
  syncTitleReturn();
  setRanking();
  activeFilters = readFilters();
  search();
});
$("empty-sample").addEventListener("click", useSample);
$("retry").addEventListener("click", () => { if (options) search(); else initialize(); });
$("open-method").addEventListener("click", () => $("method").showModal());
$("close-method").addEventListener("click", () => $("method").close());
$("open-helper").addEventListener("click", () => {
  $("dxdiag-error").hidden = true;
  $("helper").showModal();
});
$("close-helper").addEventListener("click", () => $("helper").close());
$("dxdiag-file").addEventListener("change", async (event) => {
  const input = event.currentTarget;
  const file = input.files[0];
  if (!file) return;
  input.value = "";
  const error = $("dxdiag-error");
  error.hidden = true;
  try {
    if (file.size > 5 * 1024 * 1024) throw new Error("Choose a DxDiag text report under 5 MB.");
    const report = parseDxDiag(await file.arrayBuffer());
    if (!report) throw new Error("LowSpec couldn’t read specs from this file. Try an English DxDiag text report or fill in your specs manually.");
    $("helper").close();
    applyHardwareReport(report);
  } catch (failure) {
    error.textContent = failure.message || "The report could not be read.";
    error.hidden = false;
  }
});
$("detect-hardware").addEventListener("click", (event) => {
  const link = event.currentTarget;
  const target = new URL(link.href);
  target.search = "";
  try {
    const request = crypto.randomUUID().replaceAll("-", "");
    localStorage.setItem(hardwareRequestKey, `${request}:${Date.now() + 120_000}`);
    target.searchParams.set("request", request);
  } catch {
    // The helper can still prefill the form without browser storage.
  }
  link.href = target.href;
});
$("open-privacy").addEventListener("click", () => $("privacy").showModal());
$("close-privacy").addEventListener("click", () => $("privacy").close());
try {
  $("opt-out").checked = localStorage.getItem("lowspec-analytics-opt-out") === "1";
} catch {
  $("opt-out").checked = true;
}
$("opt-out").addEventListener("change", () => {
  try { localStorage.setItem("lowspec-analytics-opt-out", $("opt-out").checked ? "1" : "0"); }
  catch { $("opt-out").checked = true; }
});

function applySavedProfile(saved) {
  const profile = saved.hardware;
  selector.cpu.set(profile.cpu);
  selector.gpu.set(profile.gpu);
  if (![...$("ram").options].some(({ value }) => value === String(profile.ram))) {
    option($("ram"), String(profile.ram), `${profile.ram} GiB`);
  }
  $("ram").value = String(profile.ram);
  $("directx").checked = profile.modernDirectX;
  active = profile;
  isSample = saved.isSample === true;
}

window.addEventListener("storage", (event) => {
  if (event.key !== "lowspec-selected-profile" || !options) return;
  const saved = readProfile();
  if (!saved) return;
  applySavedProfile(saved);
  search();
});
window.addEventListener("pageshow", (event) => {
  if (!event.persisted || !options) return;
  const saved = readProfile();
  if (JSON.stringify(saved?.hardware ?? null) === JSON.stringify(active)) return;
  if (saved) applySavedProfile(saved);
  search(result?.page ?? 1);
});

async function initialize() {
  try {
    options = await readJson("/api/options");
    wireHardwareExports(document, options);
    $("title-search").hidden = !options.completeCatalogue;
    if (!options.completeCatalogue) $("collections").querySelector('[data-collection="all"]').textContent = "All shortlist games";
    populateGenreTiles(options.demo ? [] : options.genreCollections ?? []);
    if (options.completeCatalogue && location.hash !== "#hardware") {
      $("hardware-options").open = false;
    }
    selector.cpu = makeCombobox($("cpu"), $("cpu-list"), options.cpus);
    selector.gpu = makeCombobox($("gpu"), $("gpu-list"), options.gpus);
    option($("ram"), "", "Choose RAM");
    for (const ram of options.ram) option($("ram"), String(ram), `${ram} GiB`);
    for (const genre of options.genres) option($("genre"), genre, genre);
    $("ranking").hidden = !options.preferences?.length;
    $("quick-sort").hidden = $("ranking").hidden;
    for (const name of options.preferences ?? []) {
      const label = create("label");
      const box = document.createElement("input");
      box.type = "checkbox";
      box.value = name;
      label.append(box, name);
      $("interests").append(label);
    }
    setRanking();
    showCollection("all");
    for (const id of ["cpu", "gpu", "ram", "find", "sample", "open-helper"]) $(id).disabled = false;
    if (presetsBar) presetsBar.hidden = !options.completeCatalogue;
    document.querySelector(".results").setAttribute("aria-busy", "false");
    $("empty").hidden = true;
    $("result-caption").textContent = options.completeCatalogue ? "Opening the catalogue…" : "Choose your hardware or try an example.";
    $("catalogue-status").hidden = options.gameMetadata;
    $("catalogue-status").textContent = options.demo
      ? "Demo catalogue with fictional games and example requirements. No real benchmarks are included."
      : "This catalogue doesn’t include Steam artwork or review details.";
    $("open-privacy").hidden = false;
    loadCommunityTests();
    const local = ["http://127.0.0.1:3000", "http://localhost:3000"].includes(location.origin);
    const windows = /^Win/.test(navigator.userAgentData?.platform || navigator.platform);
    if (windows && (local || ["https://lowspecgames.com", "https://lowspec-azure.vercel.app"].includes(location.origin))) {
      const destination = local ? (location.hostname === "localhost" ? "localhost" : "local") : "detect";
      $("detect-hardware").href = `lowspec-hardware://${destination}`;
      $("native-helper").hidden = false;
    }
    const urlParams = new URLSearchParams(location.search);
    const presetCpu = urlParams.get("cpu");
    const presetGpu = urlParams.get("gpu");
    const presetRam = Number(urlParams.get("ram"));
    const presetFrom = urlParams.get("from") || "url";
    const hasUrlPreset = Boolean(presetCpu && presetGpu && Number.isInteger(presetRam) && presetRam >= 1 && presetRam <= 1024);
    if (hardwareReport) {
      applyHardwareReport(hardwareReport);
      hardwareReport = null;
      if (!active && options.completeCatalogue) search();
    } else if (hasUrlPreset) {
      const cpuMatch = findReportedModel(presetCpu, options.cpus);
      const gpuMatch = findReportedModel(presetGpu, options.gpus);
      if (cpuMatch) selector.cpu.set(cpuMatch.id);
      else selector.cpu.prefill(presetCpu);
      if (gpuMatch) selector.gpu.set(gpuMatch.id);
      else selector.gpu.prefill(presetGpu);
      setRamValue($("ram"), presetRam);
      $("directx").checked = true;
      active = readFormHardware();
      if (active) {
        isSample = false;
        saveProfile(active, isSample);
        setRanking();
        activeFilters = readFilters();
        $("view").value = "actionable";
        history.replaceState(null, "", location.pathname);
        trackEvent("specs_submitted", { cpu: active.cpu, gpu: active.gpu, ram_gb: active.ram, input_method: presetFrom });
        search(1, false);
      } else if (options.completeCatalogue) {
        search(1, false);
      }
    } else {
      const saved = readProfile();
      const profile = saved?.hardware;
      if (profile && profile.ram >= 1 && profile.ram <= 1024) {
        applySavedProfile(saved);
        $("view").value = "actionable";
        const returning = restoreBrowse();
        search(returning?.page ?? 1, false, returning);
      } else if (options.completeCatalogue) {
        const returning = restoreBrowse();
        search(returning?.page ?? 1, false, returning);
      }
    }
    initAnalytics();
    if (!options.readOnly && !$("opt-out").checked && navigator.globalPrivacyControl !== true && navigator.doNotTrack !== "1") {
      post("/api/analytics", { event: "page_view" }).catch(() => {});
    }
  } catch (error) {
    document.querySelector(".results").setAttribute("aria-busy", "false");
    $("result-caption").textContent = "Game search is temporarily unavailable.";
    $("catalogue-status").textContent = "Game search is temporarily unavailable. You can retry below.";
    $("catalogue-status").hidden = false;
    empty("Game search unavailable", error.message, true);
  }
}
initialize();
