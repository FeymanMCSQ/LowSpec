import { decodeTier, scoreTier } from "../runtime/compatibility.mjs";
import { CPU_SPECS, GPU_SPECS, LOW_END_CONFIGS, discoveryProfile, hardwareLabel } from "../prototype/hardware.mjs";
import { HARDWARE_REFERENCE, MODEL_VERSION, modelComparator } from "../prototype/performance/model.mjs";

export const LOCAL_CATALOGUE = Symbol("local-only catalogue access");

const PAGE_SIZE = 8;
const MAX_PAGE = 15;
const RAM = [2, 3, 4, 6, 8, 12, 16, 24, 32, 48, 64, 96, 128];
const BUDGET = new Map([["any", null], ["free", 0], ["5", 500], ["10", 1000], ["20", 2000], ["unknown", null]]);
const EVIDENCE = ["tested", "minimum", "likely", "borderline", "below", "unknown"];
const ORDER = ["tested", "minimum", "likely", "borderline", "unknown", "below"];
const IRIS_XE_BROWSE_MODELS = ["intel hd graphics 4000", "amd radeon hd 4650"];
const hardware = {};
for (const [kind, specs] of [["cpu", CPU_SPECS], ["gpu", GPU_SPECS]]) {
  hardware[kind] = new Set([...specs.keys(), ...Object.keys(HARDWARE_REFERENCE[kind])]);
}
const optionList = (kind, extra = []) => [...new Set([...hardware[kind], ...extra])].map((id) => {
  const part = HARDWARE_REFERENCE[kind][id];
  const requiresVariant = kind === "gpu" && (part?.variantsOf?.length > 0 || part?.variants?.length > 1);
  const integratedGpu = kind === "cpu" ? CPU_SPECS.get(id)?.integratedGpu : undefined;
  return {
    id, label: hardwareLabel(id, kind),
    ...(requiresVariant ? { requiresVariant: true } : {}),
    ...(integratedGpu ? { integratedGpu } : {}),
  };
})
  .sort((a, b) => a.label.localeCompare(b.label, "en", { numeric: true }));
const OPTIONS = {
  ram: RAM,
  defaults: { ...LOW_END_CONFIGS[1], modernDirectX: true }, performanceModel: MODEL_VERSION,
};

const CANDIDATES = `
WITH expanded AS (
  SELECT p.appid, p.position
  FROM profile_matches p
  JOIN titles t ON t.appid = p.appid
  WHERE p.cpu = ? AND p.gpu = ? AND ? = 1 AND t.ram_mib <= ?
    AND (? = '' OR EXISTS (SELECT 1 FROM json_each(t.genres) WHERE value = ?))
    AND CASE ? WHEN 'any' THEN 1 WHEN 'unknown' THEN t.price_cents IS NULL ELSE t.price_cents <= ? END
  ORDER BY p.grade, p.position LIMIT 96
), measured AS (
  SELECT appid FROM measurements WHERE cpu = ? AND gpu = ? AND ram_mib = ?
  ORDER BY appid LIMIT 24
), candidates AS (
  SELECT appid, min(position) AS position FROM (
    SELECT appid, position FROM expanded
    UNION ALL
    SELECT appid, position FROM pools WHERE scope IN (?, ?, ?) AND NOT EXISTS (SELECT 1 FROM expanded)
    UNION ALL
    SELECT appid, position + 24 FROM pools
    WHERE scope IN (?, ?) AND position <= 12 AND NOT EXISTS (SELECT 1 FROM expanded)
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
    ...OPTIONS, demo: info.mode === "demo", genres: info.genres, snapshot: info.revision,
    cpus: measured?.cpu.size ? optionList("cpu", measured.cpu) : BASE_MODELS.cpu,
    gpus: measured?.gpu.size ? optionList("gpu", measured.gpu) : BASE_MODELS.gpu,
  };
}

export function needsMeasuredHardware(query) {
  return !hardware.cpu.has(query.get("cpu")) || !hardware.gpu.has(query.get("gpu"));
}

export function searchParams(query, info, measured) {
  const cpu = query.get("cpu");
  const gpu = query.get("gpu");
  const ram = Number(query.get("ram"));
  const genre = query.get("genre") || "";
  const budget = query.get("budget") || "any";
  const view = query.get("view") || "actionable";
  const page = Number(query.get("page") || 1);
  const dx = query.get("modernDirectX") ?? "0";
  if ((!hardware.cpu.has(cpu) && !measured?.cpu.has(cpu)) ||
      (!hardware.gpu.has(gpu) && !measured?.gpu.has(gpu)) || !Number.isInteger(ram) || ram < 1 || ram > 1024) {
    throw new RangeError("Choose a processor, graphics card, and memory amount from the lists.");
  }
  if ((genre && !info.genres.includes(genre)) || !BUDGET.has(budget) || !["0", "1"].includes(dx) ||
      !["best", "actionable", "all", ...EVIDENCE].includes(view) || !Number.isInteger(page) || page < 1 || page > MAX_PAGE) {
    throw new RangeError("Check the genre, budget, evidence, or page selection.");
  }
  return { cpu, gpu, ram, genre, budget, view, page, modernDirectX: dx === "1", browseFallback: query.get("fallback") === "1" };
}

export function evidenceFor(row, profile, compareModels) {
  const tier = scoreTier(decodeTier(row), profile, undefined, compareModels);
  const observation = row.observation ? JSON.parse(row.observation) : null;
  if (observation) return { type: "tested", classification: "tested", actionable: observation.average_fps >= 30,
    tier, observation };
  const [type, classification] = {
    compatible: tier.evidence === "hardware_estimate" ? ["likely", "strong_estimated"] : ["minimum", "documented_minimum"],
    borderline: ["borderline", "borderline"],
    incompatible: ["below", "hard_failure"],
    estimated_below: ["unknown", "below_estimated"],
  }[tier.status] ?? ["unknown", "unknown"];
  return { type, classification, actionable: type === "minimum" || type === "likely", tier };
}

export async function rankGames(db, info, config) {
  const { cpu, gpu, ram, genre, budget } = config;
  // Broaden candidate discovery for these iGPUs. The scorer still evaluates
  // each title against the selected hardware and its published requirements.
  const irisBrowse = /^intel iris xe (?:80|96) eu$/.test(gpu)
    ? IRIS_XE_BROWSE_MODELS.map((model) => JSON.stringify(["gpu", model])) : [null, null];
  const { results } = await db.prepare(CANDIDATES).bind(
    cpu, gpu, Number(config.modernDirectX), ram * 1024, genre, genre, budget, BUDGET.get(budget),
    cpu, gpu, ram * 1024,
    JSON.stringify(["browse", genre, budget]), JSON.stringify(["cpu", cpu]), JSON.stringify(["gpu", gpu]),
    ...irisBrowse,
    cpu, gpu, ram * 1024,
  ).all();
  const profile = discoveryProfile(config);
  const compareModels = modelComparator(profile);
  const items = [];
  for (const row of results) {
    const genres = JSON.parse(row.genres);
    const price = row.price_cents;
    if (genre && !genres.includes(genre)) continue;
    if (budget === "unknown" ? price != null : budget !== "any" && (price == null || price > BUDGET.get(budget))) continue;
    items.push({
      appid: row.appid, name: row.name, genres, priceCents: price, position: row.position,
      ...evidenceFor(row, profile, compareModels), requirementsSource: row.source_id,
      storeUrl: info.mode === "demo" ? null : `https://store.steampowered.com/app/${row.appid}/`,
    });
  }
  items.sort((a, b) => ORDER.indexOf(a.type) - ORDER.indexOf(b.type) ||
    Number(b.actionable) - Number(a.actionable) || a.position - b.position || a.appid - b.appid);
  return items;
}

export function pageOf(items, config) {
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
  const pages = Math.ceil(shown.length / PAGE_SIZE);
  const page = Math.min(config.page, pages || 1);
  return {
    counts, actionable, total: items.length, shown: shown.length, page, pages, pageSize: PAGE_SIZE,
    view: useFallback ? "all" : config.view, requestedView: config.view,
    scope: "shortlist",
    profile: { cpu: hardwareLabel(config.cpu, "cpu"), gpu: hardwareLabel(config.gpu, "gpu"), ram: config.ram },
    items: shown.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map(({ position, ...item }) => item),
  };
}
