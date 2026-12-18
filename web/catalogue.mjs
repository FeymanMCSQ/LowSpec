import { decodeTier, scoreTier, withMeasurements } from "../runtime/compatibility.mjs";
import preferences from "./preferences.json" with { type: "json" };
import { CPU_SPECS, GPU_SPECS, LOW_END_CONFIGS, desktopBoards, discoveryProfile, hardwareLabel, linkedGraphics, resolveGraphics } from "../prototype/hardware.mjs";
import { HARDWARE_REFERENCE, MODEL_VERSION, hasGpuEstimate, modelComparator } from "../prototype/performance/model.mjs";
import { HARDWARE_IDENTITIES, normalizeModel, readHardwareName } from "../runtime/hardware.mjs";

export const LOCAL_CATALOGUE = Symbol("local-only catalogue access");

export const PAGE_SIZE = 8;
export function pageSize(info) {
  return info.mode === "private" ? 24 : PAGE_SIZE;
}
const RAM = [2, 3, 4, 6, 8, 12, 16, 24, 32, 48, 64, 96, 128];
export const BUDGET = new Map([["any", null], ["free", 0], ["5", 500], ["10", 1000], ["20", 2000], ["unknown", null]]);
const EVIDENCE = ["tested", "minimum", "likely", "borderline", "below", "unknown"];
const ORDER = ["tested", "minimum", "likely", "borderline", "unknown", "below"];
const IRIS_XE_BROWSE_MODELS = ["intel hd graphics 4000", "amd radeon hd 4650"];
const modelOrder = new Intl.Collator("en", { numeric: true });
const hardware = {};
for (const [kind, specs] of [["cpu", CPU_SPECS], ["gpu", GPU_SPECS]]) {
  hardware[kind] = new Set([...specs.keys(), ...Object.keys(HARDWARE_REFERENCE[kind]), ...Object.keys(HARDWARE_IDENTITIES[kind])]);
}
const optionList = (kind, extra = []) => [...new Set([...hardware[kind], ...extra])].map((id) => {
  const part = HARDWARE_REFERENCE[kind][id];
  const requiresVariant = kind === "gpu" && (desktopBoards.has(id) || part?.variantsOf?.length > 0 || part?.variants?.length > 1);
  const integratedGpu = kind === "cpu" ? linkedGraphics(id) : undefined;
  const aliases = HARDWARE_IDENTITIES[kind][id]?.aliases;
  return {
    id, label: hardwareLabel(id, kind),
    ...(requiresVariant ? { requiresVariant: true } : {}),
    ...(integratedGpu ? { integratedGpu } : {}),
    ...(aliases?.length ? { aliases } : {}),
  };
})
  .sort((a, b) => modelOrder.compare(a.label, b.label));
const OPTIONS = {
  ram: RAM,
  defaults: { ...LOW_END_CONFIGS[1], modernDirectX: true }, performanceModel: MODEL_VERSION,
};

const CANDIDATES = `
WITH measured AS (
  SELECT appid FROM measurements WHERE cpu = ? AND gpu = ? AND ram_mib = ?
  ORDER BY appid LIMIT 24
), candidates AS (
  SELECT appid, min(position) AS position FROM (
    SELECT appid, position FROM pools WHERE scope IN (?, ?, ?)
    UNION ALL
    SELECT appid, position + 24 FROM pools
    WHERE scope IN (?, ?) AND position <= 12
    UNION ALL
    SELECT appid, 0 AS position FROM measured
  )
  GROUP BY appid
)
SELECT t.*, c.position, m.observation
FROM candidates c
CROSS JOIN titles t ON t.appid = c.appid
LEFT JOIN measurements m ON m.appid = c.appid AND m.cpu = ? AND m.gpu = ? AND m.ram_mib = ?
`;

export async function catalogueInfo(db, allowPrivate = false) {
  const row = await db.prepare("SELECT revision, mode, genres FROM catalogue WHERE id = 1").first();
  if (!row || (!["demo", "cleared"].includes(row.mode) && !(allowPrivate && row.mode === "private"))) return null;
  return { ...row, genres: JSON.parse(row.genres) };
}

const BASE_MODELS = { cpu: optionList("cpu"), gpu: optionList("gpu") };
const measuredOptions = new WeakMap();

export async function measuredHardware(db, revision) {
  const cached = measuredOptions.get(db);
  if (cached?.revision === revision) return cached.value;
  const value = db.prepare(`
    SELECT DISTINCT cpu, gpu FROM measurements ORDER BY cpu, gpu LIMIT 256
  `).all().then(({ results }) => ({
    cpu: new Set(results.map((row) => row.cpu)),
    gpu: new Set(results.map((row) => row.gpu)),
  }));
  measuredOptions.set(db, { revision, value });
  try {
    return await value;
  } catch (error) {
    if (measuredOptions.get(db)?.value === value) measuredOptions.delete(db);
    throw error;
  }
}

export function options(info, measured) {
  return {
    ...OPTIONS, demo: info.mode === "demo", privatePreview: info.mode === "private",
    genres: info.genres, snapshot: info.revision,
    cpus: measured?.cpu.size ? optionList("cpu", measured.cpu) : BASE_MODELS.cpu,
    gpus: measured?.gpu.size ? optionList("gpu", measured.gpu) : BASE_MODELS.gpu,
  };
}

export function needsMeasuredHardware(query) {
  const { cpu, gpu } = resolveHardware(query);
  return !hardware.cpu.has(cpu) || !hardware.gpu.has(gpu);
}

function resolveHardware(query) {
  if (new Set(query.getAll("cpu")).size > 1 || new Set(query.getAll("gpu")).size > 1) {
    throw new RangeError("Choose one processor and the graphics card used for games.");
  }
  const reportedCpu = query.get("cpu");
  const reportedGpu = query.get("gpu");
  const cpu = hardware.cpu.has(reportedCpu) ? reportedCpu : normalizeModel(reportedCpu, "cpu") ?? reportedCpu;
  const gpu = hardware.gpu.has(reportedGpu) ? reportedGpu : resolveGraphics(reportedGpu, cpu);
  return { cpu, gpu };
}

export function catalogueFilters(query, info) {
  const genres = [...new Set(query.getAll("genre").filter(Boolean))];
  const genre = genres[0] ?? "";
  const prefer = [...new Set(query.getAll("prefer").flatMap(s => s.split(",")).filter(Boolean))].sort();
  const sort = query.get("sort") || "best";
  const fromYear = query.get("fromYear") || "";
  const toYear = query.get("toYear") || "";
  if (![fromYear, toYear].every(year => !year || /^\d{4}$/.test(year) && Number(year) >= 1900) ||
      (toYear && fromYear > toYear) || prefer.some(name => !preferences.includes(name)) ||
      !["best", "popular", "rated", "newest", "gems"].includes(sort)) {
    throw new RangeError("Check your preferences, sort order and release years.");
  }
  const budget = query.get("budget") || "any";
  const title = (query.get("title") || "").trim().normalize("NFKC");
  const page = Number(query.get("page") || 1);
  if (genres.some(name => !info.genres.includes(name)) || !BUDGET.has(budget) ||
      title.length > 100 || !Number.isSafeInteger(page) || page < 1) {
    throw new RangeError("Check the genre, budget, title, or page selection.");
  }
  return { genre, genres, prefer, sort, fromYear, toYear, budget, title, page };
}

export function searchParams(query, info, measured) {
  // The pinned inventory includes two CPUs with bracketed source identifiers.
  // Only exact selector IDs bypass the free-text character restriction.
  const name = (kind) => {
    const value = query.get(kind);
    return hardware[kind].has(value) ? value : readHardwareName(value);
  };
  const reported = { cpu: name("cpu"), gpu: name("gpu") };
  const ram = Number(query.get("ram"));
  const view = query.get("view") || "actionable";
  const dx = query.get("modernDirectX") ?? "0";
  if (!reported.cpu || !reported.gpu || !Number.isInteger(ram) || ram < 1 || ram > 1024) {
    throw new RangeError("Enter a processor and graphics card name, and choose a memory amount.");
  }
  if (!["0", "1"].includes(dx) || !["best", "actionable", "all", "estimated", ...EVIDENCE].includes(view)) {
    throw new RangeError("Check the compatibility filter or DirectX setting.");
  }
  const resolved = resolveHardware(query);
  const identify = (kind) => hardware[kind].has(resolved[kind]) || measured?.[kind].has(resolved[kind])
    ? resolved[kind] : `unlisted:${reported[kind]}`;
  return { cpu: identify("cpu"), gpu: identify("gpu"), ram, ...catalogueFilters(query, info),
    view, modernDirectX: dx === "1", browseFallback: query.get("fallback") === "1" };
}

export function evidenceFor(row, profile, compareModels) {
  const tier = scoreTier(decodeTier(row), profile, undefined, compareModels);
  const observation = row.observation ? JSON.parse(row.observation) : null;
  const [type, classification] = {
    compatible: tier.evidence === "hardware_estimate" ? ["likely", "strong_estimated"] : ["minimum", "documented_minimum"],
    borderline: ["borderline", "borderline"],
    incompatible: ["below", "hard_failure"],
    estimated_below: ["unknown", "below_estimated"],
  }[tier.status] ?? ["unknown", "unknown"];
  return withMeasurements({ type, classification, actionable: type === "minimum" || type === "likely", tier }, observation);
}

export function presentProfile({ cpu, gpu, ram, memoryChannels }) {
  const coverage = (id, kind) => {
    if (id.startsWith("unlisted:")) return "unrecognised";
    const supported = kind === "gpu" ? hasGpuEstimate(id, { cpu, memoryChannels }) : Object.hasOwn(HARDWARE_REFERENCE.cpu, id);
    return supported ? "estimated" : "incomplete";
  };
  return {
    cpu: hardwareLabel(cpu, "cpu"), gpu: hardwareLabel(gpu, "gpu"), ram,
    hardwareCoverage: { cpu: coverage(cpu, "cpu"), gpu: coverage(gpu, "gpu") },
  };
}

export function gamePresenter(info, config) {
  const profile = discoveryProfile(config);
  const compareModels = modelComparator(profile);
  return (row) => ({
    appid: row.appid, name: row.name, genres: JSON.parse(row.genres), priceCents: row.price_cents,
    ...evidenceFor(row, profile, compareModels), requirementsSource: row.source_id,
    storeUrl: info.mode === "demo" ? null : `https://store.steampowered.com/app/${row.appid}/`,
  });
}

export async function rankGames(db, info, config) {
  const { cpu, gpu, ram, genre, budget } = config;
  // Broaden candidate discovery for these iGPUs. The scorer still evaluates
  // each title against the selected hardware and its published requirements.
  const irisBrowse = /^intel iris xe (?:80|96) eu$/.test(gpu)
    ? IRIS_XE_BROWSE_MODELS.map((model) => JSON.stringify(["gpu", model])) : [null, null];
  const { results } = await db.prepare(CANDIDATES).bind(
    cpu, gpu, ram * 1024,
    JSON.stringify(["browse", genre, budget]), JSON.stringify(["cpu", cpu]), JSON.stringify(["gpu", gpu]),
    ...irisBrowse,
    cpu, gpu, ram * 1024,
  ).all();
  const present = gamePresenter(info, config);
  const items = [];
  for (const row of results) {
    const price = row.price_cents;
    if (budget === "unknown" ? price != null : budget !== "any" && (price == null || price > BUDGET.get(budget))) continue;
    const game = present(row);
    if (genre && !game.genres.includes(genre)) continue;
    items.push({ ...game, position: row.position });
  }
  items.sort((a, b) => ORDER.indexOf(a.type) - ORDER.indexOf(b.type) ||
    Number(b.actionable) - Number(a.actionable) || a.position - b.position || a.appid - b.appid);
  return items;
}

export function pageOf(items, config, size = PAGE_SIZE) {
  const counts = Object.fromEntries(EVIDENCE.map((type) => [type, 0]));
  let actionable = 0;
  for (const item of items) {
    counts[item.type]++;
    if (item.actionable) actionable++;
  }
  const matches = items.filter((item) => config.view === "all" ||
    (config.view === "best" && (item.actionable || item.type === "borderline")) ||
    (config.view === "actionable" ? item.actionable : item.type === config.view));
  const useFallback = config.browseFallback && matches.length === 0 && items.length > 0;
  const shown = useFallback ? items : matches;
  const pages = Math.ceil(shown.length / size);
  const page = Math.min(config.page, pages || 1);
  return {
    counts, actionable, total: items.length, shown: shown.length, page, pages, pageSize: size,
    view: useFallback ? "all" : config.view, requestedView: config.view,
    scope: "shortlist",
    profile: presentProfile(config),
    items: shown.slice((page - 1) * size, page * size).map(({ position, ...item }) => item),
  };
}
