import { parseDxDiag } from "./dxdiag.mjs";

const $ = (id) => document.getElementById(id);
const number = new Intl.NumberFormat("en-US");
const dollars = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const evidenceLabels = {
  tested: "Tested on matching hardware",
  minimum: "Meets publisher minimum",
  likely: "Likely compatible",
  borderline: "Potentially playable",
  below: "Below stated minimum",
  unknown: "Unknown",
};
const sourceLabels = {
  demo: "Example requirements",
  "steam-full-market": "Steam Full Market snapshot",
  "pc-game-benchmarks": "PCGameBenchmarks requirements snapshot",
  "nik-davis": "Nik Davis Steam requirements snapshot",
};
const viewLabels = new Map([...$("view").options].map(({ value, textContent }) => [value, textContent]));
const noEvidence = {
  best: "No strong or borderline matches for this setup and filters.",
  actionable: "No strong matches for this setup and filters.",
  tested: "No benchmark runs match this setup and filters.",
  minimum: "No games with fully confirmed minimum requirements fit this setup and filters.",
  likely: "No games have a strong hardware estimate for this setup and filters.",
  borderline: "No borderline matches for this setup and filters.",
  below: "No games have a documented shortfall for this setup and filters.",
  unknown: "No games have unknown evidence for this setup and filters.",
};
const selector = {};
const hardwareRequestKey = "lowspec-hardware-request";
let options;
let active;
let activeFilters = { genre: "", budget: "any" };
let isSample = true;
let result;
let pending;
const submittedFeedback = new Set();

function create(tag, value, className) {
  const node = document.createElement(tag);
  if (value != null) node.textContent = value;
  if (className) node.className = className;
  return node;
}

function option(select, value, label) {
  const node = create("option", label);
  node.value = value;
  select.append(node);
}

function makeCombobox(input, list, models) {
  const byId = new Map(models.map((model) => [model.id, model]));
  let candidates = [];
  let selected = null;
  let focused = -1;
  function close() {
    list.hidden = true;
    input.setAttribute("aria-expanded", "false");
    input.removeAttribute("aria-activedescendant");
  }
  function choose(model) {
    selected = model.id;
    input.value = model.label;
    close();
  }
  function show(query) {
    const tokens = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
    const compact = (text) => text.replace(/[^a-z0-9]/g, "");
    candidates = models.filter((model) => tokens.every((token) => {
      const haystack = `${model.label.toLowerCase()} ${model.id}`;
      return haystack.includes(token) || (compact(token).length >= 3 && compact(haystack).includes(compact(token)));
    })).slice(0, 45);
    focused = -1;
    list.replaceChildren();
    candidates.forEach((model, i) => {
      const item = create("li", model.label);
      item.id = `${input.id}-option-${i}`;
      item.setAttribute("role", "option");
      item.setAttribute("aria-selected", "false");
      item.addEventListener("pointerdown", (event) => {
        event.preventDefault();
        choose(model);
      });
      list.append(item);
    });
    if (!candidates.length) list.append(create("li", "No models match this search.", "no-option"));
    list.hidden = false;
    input.setAttribute("aria-expanded", "true");
    input.removeAttribute("aria-activedescendant");
  }
  function highlight(index) {
    if (!candidates.length) return;
    focused = Math.min(candidates.length - 1, Math.max(0, index));
    for (let i = 0; i < candidates.length; i++) {
      list.children[i].setAttribute("aria-selected", String(i === focused));
    }
    const item = list.children[focused];
    input.setAttribute("aria-activedescendant", item.id);
    item.scrollIntoView({ block: "nearest" });
  }
  input.addEventListener("focus", () => {
    show(selected ? "" : input.value);
    if (input.value) input.select();
  });
  input.addEventListener("click", () => { if (list.hidden) show(selected ? "" : input.value); });
  input.addEventListener("input", () => {
    selected = null;
    show(input.value);
  });
  input.addEventListener("blur", close);
  input.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      close();
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (list.hidden) show(selected ? "" : input.value);
      highlight(focused + (event.key === "ArrowDown" ? 1 : -1));
    } else if (event.key === "Enter" && !list.hidden && candidates.length) {
      event.preventDefault();
      choose(candidates[Math.max(0, focused)]);
    }
  });
  return {
    set(id) { if (byId.has(id)) choose(byId.get(id)); },
    prefill(value) {
      selected = null;
      input.value = value;
      close();
    },
    value() {
      if (selected) return selected;
      const query = input.value.trim().toLowerCase();
      return models.find((model) => model.id === query || model.label.toLowerCase() === query)?.id ?? null;
    },
  };
}

function modelKey(name) {
  return name.replace(/[®™]|\((?:r|tm)\)/gi, "").normalize("NFKC").toLowerCase()
    .replace(/^\d{1,2}(?:st|nd|rd|th) gen /, "")
    .replace(/ @ \d+(?:\.\d+)?\s*(?:ghz|mhz)$/, "")
    .replace(/ (?:(?:with|w\/) (?:amd )?radeon(?: [a-z0-9]+)? graphics|\d+-core processor|processor|cpu)$/, "")
    .replace(/\b(?:graphics|geforce)\b/g, "")
    .replace(/[^a-z0-9]/g, "");
}

function findReportedModel(name, models) {
  const key = modelKey(name);
  if (!key) return null;
  const matches = models.filter(({ id, label }) => [id, label].some((part) => modelKey(part) === key));
  return matches.length === 1 && !matches[0].requiresVariant ? matches[0] : null;
}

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
  const autoSearch = takeHardwareRequest(report.request);
  const cpu = findReportedModel(report.cpu, options.cpus);
  selector.cpu.prefill(cpu ? "" : report.cpu);
  if (cpu) selector.cpu.set(cpu.id);

  const gpus = new Map();
  const irisXeReported = report.gpus.some((name) => modelKey(name) === "intelirisxe");
  const pairedGraphics = irisXeReported && options.gpus.find((model) => model.id === cpu?.integratedGpu);
  for (const name of report.gpus) {
    const model = (modelKey(name) === "intelirisxe" && pairedGraphics) || findReportedModel(name, options.gpus);
    if (model) gpus.set(model.id, model);
  }
  const choices = $("detected-gpus");
  choices.replaceChildren();
  selector.gpu.prefill(gpus.size === 0 && report.gpus.length === 1 ? report.gpus[0] : "");
  if (gpus.size === 1) selector.gpu.set(gpus.keys().next().value);
  if (gpus.size > 1) {
    for (const gpu of gpus.values()) {
      const button = create("button", gpu.label, "secondary");
      button.type = "button";
      button.addEventListener("click", () => {
        selector.gpu.set(gpu.id);
        $("gpu").focus();
      });
      choices.append(button);
    }
  }
  choices.hidden = gpus.size < 2;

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
    gpus.size === 0 && "graphics card",
    !memoryKnown && "system memory",
  ].filter(Boolean);
  const message = $("hardware-report");
  const reportedGraphics = report.gpus.length > 1 ? ` Windows reported: ${report.gpus.join(", ")}.` : "";
  const variantHint = irisXeReported && !pairedGraphics
    ? " Windows reported Iris Xe without the variant. Search for Iris Xe to see the 80 EU and 96 EU choices."
    : "";
  message.textContent = missing.length
    ? `LowSpec couldn’t match the reported ${missing.join(", ")}. Check the fields before searching.${reportedGraphics}${variantHint}`
    : `Review your detected hardware${gpus.size > 1 ? " and choose a graphics card" : ""}, then select Find games.${reportedGraphics}`;
  message.hidden = false;
  $("field-error").hidden = true;
  $("hardware").scrollIntoView({ block: "start" });
  if (autoSearch && cpu && gpus.size === 1 && report.gpus.length === 1 && memoryKnown) {
    message.textContent = "Used your detected hardware. You can edit these specs at any time.";
    $("profile-form").requestSubmit();
  }
}

window.addEventListener("hashchange", () => {
  const report = readHardwareReport();
  if (!report) return;
  if (options) applyHardwareReport(report);
  else hardwareReport = report;
});

function componentMessage(check) {
  if (!check) return "No published value in this snapshot.";
  if (check.checks) return check.checks.map(componentMessage).join(" ");
  const comparisons = {
    cores: [check.required, "physical CPU cores"],
    threads: [check.required, "CPU threads"],
    base_mhz: [check.required, "MHz base clock"],
    clock_mhz: [check.required, "MHz clock"],
    clock_threshold: [check.required, "MHz clock"],
    video_memory: [number.format(check.required / 1024), "GiB video memory"],
    directx_feature_level: [
      check.required ? String(check.required).replace(/(\d)$/, "_$1") : "",
      "Direct3D feature level",
    ],
  };
  const threshold = comparisons[check.evidence.replace(/^(?:listed|insufficient)_/, "")];
  if (threshold && check.required != null) {
    const description = `${threshold[0]} ${threshold[1]}`;
    return check.state === "below" ? `Falls below the stated ${description} minimum.` : `Meets the stated ${description} minimum.`;
  }
  const descriptions = {
    listed_model: `Matches the listed ${check.model} model.`,
    listed_ram: `${number.format(check.required_mib / 1024)} GiB stated minimum${check.state === "below" ? " exceeds selected memory." : "."}`,
    listed_hardware_thresholds: "The stated hardware check is satisfied.",
    listed_gpu_directx_api: `Supports the listed DirectX ${check.required} graphics API.`,
    hardware_estimate: check.comparison
      ? (check.comparison.ratio
          ? `Estimated capability is ${number.format(check.comparison.ratio.lower)}–${number.format(check.comparison.ratio.upper)}× the listed part. ${check.comparison.sharedMemoryAssumption ? "Your memory configuration affects this range." : ""}`
          : `${check.comparison.actual} compares favorably with ${check.comparison.required} within ${check.comparison.group}.`)
      : "Supported by a conservative hardware estimate.",
    missing_or_unrecognized_hardware: "Hardware identity is unresolved.",
    missing_or_unsupported_requirement: "This requirement is missing or cannot be evaluated.",
    missing_or_conditional_ram_requirement: "No unconditional memory requirement is available.",
    unresolved_alternative: "No documented alternative can be confirmed.",
    unassessed_video_memory: "The video memory requirement needs more evidence.",
    unassessed_directx_runtime: "The required DirectX runtime is unverified for this setup.",
    unassessed_directx_feature_level: "The required Direct3D feature level could not be verified.",
    unassessed_gpu_directx_api: "Graphics API support could not be verified.",
    unassessed_clock_threshold: "The stated processor clock could not be verified.",
    unbounded_cpu_family: "The processor family spans models with different capabilities.",
    no_shared_gaming_benchmark: "This part differs from the listed model and lacks a comparable gaming result.",
    rendering_benchmark_only: "Only a comparable Blender rendering result is available.",
  };
  return descriptions[check.evidence] || (check.state === "below"
    ? "Falls below a stated hardware threshold."
    : check.state === "meets" ? "Meets the stated hardware threshold." : "The available evidence is incomplete.");
}

function details(game) {
  const panel = create("div", null, "card-evidence");
  panel.id = `details-${game.appid}`;
  panel.hidden = true;
  if (game.observation) {
    const point = game.observation;
    const description = [`${number.format(point.average_fps)} FPS average`, point.resolution,
      point.graphics_preset, point.upscaling, point.graphics_api, `build ${point.game_version}`].filter(Boolean);
    panel.append(create("p", description.join(" · "), "note"));
    const source = create("a", "Measured run →");
    source.href = point.proof_url;
    source.target = "_blank";
    source.rel = "noopener noreferrer";
    const credit = create("p", null, "note");
    const publisher = create("a", "Open GPU Benchmarks");
    publisher.href = "https://opengpubenchmarks.com/";
    const license = create("a", "CC BY 4.0");
    license.href = "https://creativecommons.org/licenses/by/4.0/";
    credit.append(publisher, " · ", license);
    panel.append(source, credit);
  }
  const estimateSummary = {
    strong_estimated: "Strong estimated hardware match.",
    borderline: "Borderline estimate. The estimated performance ranges overlap.",
    below_estimated: "Estimated performance falls below the listed hardware.",
  }[game.classification];
  if (estimateSummary) panel.append(create("p", estimateSummary, "note"));
  const components = create("dl");
  for (const [key, label] of [["cpu", "CPU"], ["gpu", "Graphics"], ["ram", "Memory"]]) {
    const check = game.tier.components?.[key];
    const row = create("div");
    const response = create("dd", componentMessage(check));
    if (check?.comparison) {
      (check.comparison.sources ?? []).forEach((url, index) => {
        const link = create("a", ` Specification source ${index + 1} →`);
        link.href = url;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        response.append(link);
      });
    }
    row.append(create("dt", label), response);
    components.append(row);
  }
  panel.append(components);
  if (game.requirementsSource) {
    panel.append(create("p", sourceLabels[game.requirementsSource] || "Publisher requirements snapshot"));
  }
  if (!options.readOnly) panel.append(feedbackForm(game));
  return panel;
}

function feedbackForm(game) {
  const form = create("form", null, "feedback");
  const label = create("label", "Tried this game?");
  const select = create("select");
  select.id = `feedback-${game.appid}`;
  label.htmlFor = select.id;
  option(select, "", "Choose an outcome");
  option(select, "played", "Played well");
  option(select, "performance_issues", "Played with performance issues");
  option(select, "would_not_launch", "Would not launch");
  select.required = true;
  const button = create("button", "Send feedback", "secondary");
  button.type = "submit";
  const status = create("p", submittedFeedback.has(game.appid) ? "Feedback sent. Thanks!" : "");
  status.setAttribute("role", "status");
  select.disabled = button.disabled = submittedFeedback.has(game.appid);
  form.append(label, select, button, status);
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    button.disabled = select.disabled = true;
    status.textContent = "Sending…";
    try {
      const response = await post("/api/feedback", { appid: game.appid, outcome: select.value });
      if (!response.ok) throw new Error((await response.json()).error);
      submittedFeedback.add(game.appid);
      status.textContent = "Feedback sent. Thanks!";
    } catch (error) {
      status.textContent = error.message || "Feedback could not be saved. Try again.";
      button.disabled = select.disabled = false;
    }
  });
  return form;
}

function post(url, data) {
  return fetch(url, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data), keepalive: true,
  });
}

function card(game) {
  const box = create("article", null, "game-card");
  const top = create("div", null, "card-top");
  top.append(create("span", evidenceLabels[game.type], `evidence-badge ${game.type}`));
  const price = game.priceCents == null ? "Price unavailable"
    : game.priceCents === 0 ? "Free to play" : dollars.format(game.priceCents / 100);
  top.append(create("span", price, game.priceCents == null ? "price missing" : "price"));
  const bottom = create("div", null, "card-bottom");
  const expanded = details(game);
  const explain = create("button", "View evidence");
  explain.type = "button";
  explain.setAttribute("aria-label", `View evidence for ${game.name}`);
  explain.setAttribute("aria-expanded", "false");
  explain.setAttribute("aria-controls", expanded.id);
  explain.addEventListener("click", () => {
    expanded.hidden = !expanded.hidden;
    explain.setAttribute("aria-expanded", String(!expanded.hidden));
    explain.textContent = expanded.hidden ? "View evidence" : "Hide evidence";
  });
  bottom.append(explain);
  if (game.storeUrl) {
    const store = create("a", "Steam store");
    store.href = game.storeUrl;
    store.target = "_blank";
    store.rel = "noopener noreferrer";
    store.setAttribute("aria-label", `${game.name} on Steam (opens in a new tab)`);
    bottom.append(store);
  }
  box.append(create("h3", game.name, "card-title"),
    create("p", game.genres.slice(0, 3).join(", "), "card-genres"), top, bottom, expanded);
  return box;
}

function empty(title, message, error = false) {
  $("empty").hidden = false;
  $("empty-title").textContent = title;
  $("empty-copy").textContent = message;
  $("retry").hidden = !error;
  $("clear").hidden = error || (!activeFilters.genre && activeFilters.budget === "any");
  $("empty-sample").hidden = error || isSample;
}

function render(data) {
  result = data;
  const filtered = Boolean(activeFilters.genre || activeFilters.budget !== "any");
  const view = $("view");
  view.disabled = false;
  for (const item of view.options) {
    const count = item.value === "all" ? data.total
      : item.value === "best" ? data.actionable + data.counts.borderline
      : item.value === "actionable" ? data.actionable : data.counts[item.value];
    item.textContent = `${viewLabels.get(item.value)} (${number.format(count)})`;
    item.disabled = data.total > 0 && count === 0;
  }
  view.value = data.view;
  const switched = data.view !== data.requestedView;
  const notice = $("evidence-notice");
  notice.hidden = !switched;
  notice.textContent = switched ? `${noEvidence[data.requestedView]} Showing all evidence for these games instead.` : "";
  $("result-caption").textContent = data.view === "best"
    ? `${number.format(data.actionable)} recommended · ${number.format(data.counts.borderline)} potentially playable`
    : data.view === "actionable"
      ? `${number.format(data.actionable)} recommended ${data.actionable === 1 ? "game" : "games"} in this shortlist.`
      : `${number.format(data.shown)} games in this view.`;
  const borderlineNote = $("borderline-note");
  borderlineNote.hidden = !["best", "borderline"].includes(data.view) || data.counts.borderline === 0;
  borderlineNote.textContent = data.view === "best"
    ? "Potentially playable games may need lower settings. Performance is uncertain."
    : "These borderline matches may need lower settings. Performance is uncertain.";
  const context = $("result-context");
  const editHardware = create("a", "Edit hardware", "edit-hardware");
  editHardware.href = "#hardware";
  context.replaceChildren(
    create("span", isSample ? "Sample setup" : "Selected setup", "context-label"),
    create("span", data.profile.cpu), create("span", data.profile.gpu), create("span", `${data.profile.ram} GiB RAM`),
    editHardware,
  );
  context.hidden = false;
  $("game-list").replaceChildren(...data.items.map(card));
  $("empty").hidden = true;
  if (!data.items.length) {
    if (filtered && !data.total) empty("No games match these filters", "Try another genre or broaden your budget.");
    else empty("No games in this shortlist", "Check your hardware or try the example setup.");
  }
  $("pagination").hidden = data.pages < 2;
  $("previous").disabled = data.page <= 1;
  $("next").disabled = data.page >= data.pages;
  $("page-status").textContent = `Page ${number.format(data.page)} of ${number.format(data.pages)}`;
}

async function readJson(url, signal) {
  const response = await fetch(url, { signal });
  const payload = await response.json().catch(() => {
    throw new Error("Game search is temporarily unavailable. Please try again.");
  });
  if (!response.ok) throw new Error(payload.error || "The catalogue could not be loaded.");
  return payload;
}

async function search(page = 1, scroll = false) {
  if (!active) return;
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
  const query = new URLSearchParams({
    ...active, modernDirectX: active.modernDirectX ? "1" : "0", ...activeFilters,
    view: $("view").value, page: String(page), fallback: "1",
  });
  try {
    const payload = await readJson(`/api/games?${query}`, request.signal);
    if (pending !== request) return;
    render(payload);
    if (scroll) $("results-title").scrollIntoView({ block: "start" });
  } catch (error) {
    if (request.signal.aborted) return;
    $("result-caption").textContent = "Unable to load recommendations.";
    empty("Game search unavailable", error.message, true);
  } finally {
    if (pending === request) document.querySelector(".results").setAttribute("aria-busy", "false");
  }
}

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
  $("view").value = options.demo ? "actionable" : "best";
  $("field-error").hidden = true;
  active = { ...options.defaults };
  activeFilters = { genre: "", budget: "any" };
  isSample = true;
  search();
}

$("profile-form").addEventListener("submit", (event) => {
  event.preventDefault();
  if (!options) return;
  const cpu = selector.cpu.value();
  const gpu = selector.gpu.value();
  if (!cpu || !gpu) {
    $("field-error").textContent = "Choose a processor and graphics card from the search results.";
    $("field-error").hidden = false;
    $(cpu ? "gpu" : "cpu").focus();
    return;
  }
  $("field-error").hidden = true;
  selector.cpu.set(cpu);
  selector.gpu.set(gpu);
  active = { cpu, gpu, ram: Number($("ram").value), modernDirectX: $("directx").checked };
  activeFilters = { genre: $("genre").value, budget: $("budget").value };
  isSample = false;
  $("view").value = options.demo ? "actionable" : "best";
  search(1, true);
});
$("view").addEventListener("change", () => search());
$("sample").addEventListener("click", useSample);
$("previous").addEventListener("click", () => search(result.page - 1, true));
$("next").addEventListener("click", () => search(result.page + 1, true));
$("clear").addEventListener("click", () => {
  $("genre").value = "";
  $("budget").value = "any";
  activeFilters = { genre: "", budget: "any" };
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

async function initialize() {
  try {
    options = await readJson("/api/options");
    selector.cpu = makeCombobox($("cpu"), $("cpu-list"), options.cpus);
    selector.gpu = makeCombobox($("gpu"), $("gpu-list"), options.gpus);
    option($("ram"), "", "Choose RAM");
    for (const ram of options.ram) option($("ram"), String(ram), `${ram} GiB`);
    for (const genre of options.genres) option($("genre"), genre, genre);
    for (const id of ["cpu", "gpu", "ram", "find", "sample", "open-helper"]) $(id).disabled = false;
    document.querySelector(".results").setAttribute("aria-busy", "false");
    $("empty").hidden = true;
    $("result-caption").textContent = "Choose your hardware above or try an example.";
    $("catalogue-status").hidden = !options.demo;
    $("catalogue-status").textContent = "Demo catalogue with fictional games and example requirements. No real benchmarks are included.";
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
