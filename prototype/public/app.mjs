import { makeCombobox, modelKey, findReportedModel, hostGraphics, reportedAdapters } from "./hardware-ui.mjs";
import { parseDxDiag } from "./dxdiag.mjs";
import { collectGameCsv, saveCsv, wireHardwareExports } from "./exports.mjs";
import {
  artwork, create, hardwareCoverageNote, number, option, post, priceText, readProfile, reviewLine, saveProfile, tagList, verdictLabel,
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
const spotlightKey = "lowspec-spotlight";
let spotlightGames = [];
let featuredGame;
const collectionButtons = [...$("collections").querySelectorAll("button")];
let options;
let active = null;
let activeFilters = { genre: "", budget: "any" };
let titleQuery = "";
const sortNotes = {
  best: "Matches your interests first, with reviews and hardware fit as supporting signals.",
  popular: "Most Steam reviews first.",
  rated: "Positive reviews adjusted for the number of ratings.",
  newest: "Latest release dates first.",
  gems: "Well-rated games with fewer reviews.",
};
function readFilters() {
  const base = { genre: $("genre").value, budget: $("budget").value };
  if ($("ranking").hidden) return base;
  const sort = $("sort").value;
  $("sort-note").textContent = sortNotes[sort];
  const prefer = [...$("interests").querySelectorAll("input:checked")].map(el => el.value).join(",");
  return { ...base, sort, prefer, fromYear: $("fromYear").value, toYear: $("toYear").value };
}
function setRanking(saved = {}) {
  $("sort").value = Object.hasOwn(sortNotes, saved.sort) ? saved.sort : "best";
  $("fromYear").value = saved.fromYear ?? "";
  $("toYear").value = saved.toYear ?? "";
  for (const box of $("interests").querySelectorAll("input")) box.checked = (saved.prefer || "").split(",").includes(box.value);
  $("sort-note").textContent = sortNotes[$("sort").value];
}
let isSample = false;
let result;
let pending;
let resultQuery;
let exportRequest;

$("cancel-export").addEventListener("click", () => exportRequest?.abort());
$("export-games").addEventListener("click", async () => {
  if (!resultQuery || !result?.shown || exportRequest) return;
  const request = new AbortController();
  exportRequest = request;
  $("export-games").disabled = true;
  $("cancel-export").hidden = false;
  const status = $("export-status");
  status.hidden = false;
  status.textContent = "Preparing CSV…";
  try {
    const output = await collectGameCsv(resultQuery, {
      signal: request.signal, expectedRows: result.shown,
      onProgress: (done, total) => { status.textContent = `Exporting ${number.format(done)} of ${number.format(total)} ${total === 1 ? "game" : "games"}…`; },
    });
    request.signal.throwIfAborted();
    saveCsv(output.parts, "lowspec-games.csv");
    status.textContent = `Exported ${number.format(output.rows)} ${output.rows === 1 ? "game" : "games"} as CSV.`;
  } catch (error) {
    status.textContent = request.signal.aborted ? "Export cancelled." : error.message;
  } finally {
    exportRequest = null;
    $("cancel-export").hidden = true;
    $("export-games").disabled = !resultQuery || !result?.shown || document.querySelector(".results").getAttribute("aria-busy") === "true";
  }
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
        $("gpu").focus();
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
  if (game.type) body.append(create("span", verdictLabel(game), `evidence-badge ${game.type}`));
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
  if (budget === "free" && !genre && view === (active ? "best" : "all")) return "free";
  if (genre === "Indie" && budget === "any" && view === (active ? "best" : "all")) return "indie";
  return !genre && budget === "any" ? view : null;
}

function showCollection(view) {
  const collection = selectedCollection(view);
  const headings = { best: "Best for your PC", free: "Free to play", indie: "Indie games", borderline: "Worth trying" };
  const { genre } = activeFilters;
  $("results-title").textContent = titleQuery ? "Search results"
    : genre ? `${genre} games` : headings[collection] ?? (active && view !== "all" ? "Game recommendations" : "Browse games");
  const canBrowse = options.completeCatalogue || Boolean(active);
  $("collections").hidden = !canBrowse;
  $("genre-collections").hidden = !canBrowse || !options.genreCollections?.length;
  for (const button of collectionButtons) {
    const name = button.dataset.collection;
    button.hidden = (name === "indie" && !options.genres.includes("Indie")) ||
      (!active && (name === "best" || name === "borderline"));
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
  $("more-genres").hidden = !groups.size;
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
  $("retry").hidden = !error;
  $("clear").hidden = error || (!titleQuery && !activeFilters.genre && !activeFilters.fromYear && !activeFilters.toYear && activeFilters.budget === "any");
  $("clear").textContent = titleQuery ? "Clear search and filters"
    : activeFilters.fromYear || activeFilters.toYear ? "Clear filters" : "Clear genre and budget";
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
      borderline: "Worth trying", minimum: "Strong match", likely: "Likely playable",
      below: "Known incompatibility", unknown: "Uncertain or unassessed", all: "All games",
    }[item.value] ?? viewLabels.get(item.value)) : viewLabels.get(item.value);
    item.hidden = item.value === "estimated" && !complete;
    item.textContent = `${label} (${number.format(count)})`;
    item.disabled = data.total > 0 && count === 0;
  }
  view.value = data.view;
  showCollection(data.view);
  const switched = data.view !== data.requestedView;
  const notice = $("evidence-notice");
  notice.hidden = !switched;
  notice.textContent = switched ? `${noEvidence[data.requestedView]} Showing all evidence for these games instead.` : "";
  $("result-caption").textContent = !data.profile ? `${number.format(data.total)} ${data.total === 1 ? "game" : "games"}`
    : data.view === "best"
    ? `${number.format(data.actionable)} recommended, ${number.format(data.counts.borderline)} ${complete ? "worth trying" : "near minimum"}`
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
    else if (filtered && !data.total) empty("No games match these filters", "Try another genre or broaden your budget.");
    else if (complete) empty("No games in this view", "Choose All games to browse the full catalogue.");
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
  $("export-games").disabled = true;
  pending?.abort();
  const request = new AbortController();
  pending = request;
  document.querySelector(".results").setAttribute("aria-busy", "true");
  $("result-caption").textContent = "Finding games…";
  $("pagination").hidden = true;
  $("empty").hidden = true;
  $("game-list").replaceChildren();
  $("borderline-note").hidden = true;
  $("evidence-notice").hidden = true;
  $("hardware-coverage").hidden = true;
  const query = new URLSearchParams({
    ...(active ? { ...active, modernDirectX: active.modernDirectX ? "1" : "0", view: $("view").value, fallback: "1" }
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
    $("result-caption").textContent = "Unable to load recommendations.";
    empty("Game search unavailable", error.message, true);
  } finally {
    if (pending === request) {
      document.querySelector(".results").setAttribute("aria-busy", "false");
      $("export-games").disabled = !resultQuery || !result?.shown || Boolean(exportRequest);
    }
  }
}

function restoreBrowse() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(browseReturnKey));
    sessionStorage.removeItem(browseReturnKey);
    if (saved?.snapshot !== options.snapshot) return null;
    if (saved.genre && options.genres.includes(saved.genre)) $("genre").value = saved.genre;
    if ([...$("budget").options].some(({ value }) => value === saved.budget)) $("budget").value = saved.budget;
    setRanking(saved);
    activeFilters = readFilters();
    if (options.completeCatalogue && typeof saved.title === "string") {
      titleQuery = saved.title.slice(0, 100);
      $("title-query").value = titleQuery;
    }
    if (viewLabels.has(saved.view) && (saved.view !== "estimated" || options.completeCatalogue)) $("view").value = saved.view;
    if (Number.isSafeInteger(saved.page) && saved.page >= 1) return saved;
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
      view: result.view, page: result.page, scrollY: window.scrollY,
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
  $("title-query").value = "";
  $("view").value = options.demo ? "actionable" : "best";
  $("field-error").hidden = true;
  active = { ...options.defaults };
  setRanking();
  activeFilters = readFilters();
  isSample = true;
  saveProfile(active, isSample);
  search();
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
  selector.cpu.set(cpu);
  selector.gpu.set(gpu);
  active = { cpu, gpu, ram: Number($("ram").value), modernDirectX: $("directx").checked };
  activeFilters = readFilters();
  isSample = false;
  saveProfile(active, isSample);
  $("view").value = titleQuery ? "all" : options.demo ? "actionable" : "best";
  search(1, true);
});
$("view").addEventListener("change", () => search());
for (const id of ["genre", "budget", "sort", "fromYear", "toYear", "interests"]) {
  $(id).addEventListener("change", () => {
    if (id === "interests") $("sort").value = "best";
    activeFilters = readFilters();
    if (options) search();
  });
}
$("reset-ranking").addEventListener("click", () => {
  setRanking();
  activeFilters = readFilters();
  search();
});

function openCollection({ genre = "", budget = "any", view = active ? "best" : "all" }, fromGenre = false) {
  $("genre").value = genre;
  $("budget").value = budget;
  activeFilters = readFilters();
  titleQuery = $("title-query").value = "";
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
      view: collection === "borderline" || collection === "all" ? collection : undefined,
    });
  });
}
$("genre-collections").addEventListener("click", (event) => {
  const tile = event.target.closest("button[data-genre]");
  if (tile) {
    $("more-genres").open = false;
    openCollection({ genre: tile.dataset.genre, budget: $("budget").value }, true);
  }
});
$("filters").addEventListener("keydown", (event) => {
  if (event.key !== "Escape" || !$("filters").open) return;
  $("filters").open = false;
  $("filters").querySelector("summary").focus();
});
$("title-search").addEventListener("submit", (event) => {
  event.preventDefault();
  titleQuery = $("title-query").value.trim();
  $("view").value = titleQuery || !active ? "all" : "best";
  search();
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
    document.querySelector(".results").setAttribute("aria-busy", "false");
    $("empty").hidden = true;
    $("result-caption").textContent = options.completeCatalogue ? "Opening the catalogue…" : "Choose your hardware or try an example.";
    $("catalogue-status").hidden = options.gameMetadata;
    $("catalogue-status").textContent = options.demo
      ? "Demo catalogue with fictional games and example requirements. No real benchmarks are included."
      : "This catalogue doesn’t include Steam artwork or review details.";
    $("open-privacy").hidden = options.readOnly;
    const local = ["http://127.0.0.1:3000", "http://localhost:3000"].includes(location.origin);
    const windows = /^Win/.test(navigator.userAgentData?.platform || navigator.platform);
    if (windows && (local || location.origin === "https://lowspec-azure.vercel.app")) {
      const destination = local ? (location.hostname === "localhost" ? "localhost" : "local") : "detect";
      $("detect-hardware").href = `lowspec-hardware://${destination}`;
      $("native-helper").hidden = false;
    }
    if (hardwareReport) {
      applyHardwareReport(hardwareReport);
      hardwareReport = null;
      if (!active && options.completeCatalogue) search();
    } else {
      const saved = readProfile();
      const profile = saved?.hardware;
      if (profile && profile.ram >= 1 && profile.ram <= 1024) {
        applySavedProfile(saved);
        $("view").value = options.demo ? "actionable" : "best";
        const returning = restoreBrowse();
        search(returning?.page ?? 1, false, returning);
      } else if (options.completeCatalogue) {
        const returning = restoreBrowse();
        search(returning?.page ?? 1, false, returning);
      }
    }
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
