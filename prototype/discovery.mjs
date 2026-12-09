import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { DatabaseSync } from "node:sqlite";

import { BENCHMARKS } from "../runtime/catalogue.mjs";
import { decodeTier, indexBenchmarks, scoreTier } from "../runtime/compatibility.mjs";
import { CPU_SPECS, GPU_SPECS, LOW_END_CONFIGS, discoveryProfile, hardwareLabel } from "./hardware.mjs";
import { HARDWARE_REFERENCE, MODEL_VERSION, modelComparator } from "./performance/model.mjs";

export const ROOT = fileURLToPath(new URL("..", import.meta.url));
export const PAGE_SIZE = 8;
export const EVIDENCE = ["tested", "minimum", "likely", "below", "unknown"];
export const DEFAULT_PROFILE = { ...LOW_END_CONFIGS[1], modernDirectX: true };
const ORDER = { tested: 0, minimum: 1, likely: 2, unknown: 3, below: 4 };
const ALLOWED_BUDGETS = new Set(["any", "free", "5", "10", "20", "unknown"]);
const RAM_OPTIONS = [2, 3, 4, 6, 8, 12, 16, 24, 32, 48, 64, 96, 128];

const RECORDS = `
  SELECT g.appid, g.name, d.price_cents, d.genres, d.review_count, d.review_rank,
         r.source_id, r.cpu, r.gpu, r.ram_mib, r.gpu_vram_condition, r.extra_hardware_conditions
  FROM games g
  JOIN discovery.discovery_details d ON d.appid = g.appid
  LEFT JOIN requirements r ON r.appid = g.appid AND r.platform = 'windows' AND r.tier = 'minimum'
  WHERE COALESCE(g.windows, 1) = 1 AND NULLIF(g.name, '') IS NOT NULL
  ORDER BY g.appid
`;

function hardwareModels(tier, kind) {
  const values = tier?.[kind];
  if (!values) return [];
  return Array.isArray(values) ? values : values.options.map((option) => option.model).filter(Boolean);
}

function fitsBudget(price, budget) {
  if (budget === "any") return true;
  if (budget === "unknown") return price == null;
  if (price == null) return false;
  return budget === "free" ? price === 0 : price <= Number(budget) * 100;
}

function summarize(results, total) {
  const counts = Object.fromEntries(EVIDENCE.map((type) => [type, 0]));
  const classificationCounts = {};
  let actionable = 0;
  for (const result of results) {
    counts[result.type]++;
    classificationCounts[result.classification] = (classificationCounts[result.classification] ?? 0) + 1;
    if (result.actionable) actionable++;
  }
  return { counts, classificationCounts, actionable, total };
}

export function classify(game, profile, renderingIndex, measured = [], comparator = modelComparator(profile)) {
  const tier = scoreTier(game.requirements, profile, renderingIndex, comparator);
  if (measured.length) {
    const observation = measured[0];
    return { type: "tested", classification: "tested", actionable: observation.average_fps >= 30, observation, tier };
  }
  const type = tier.status === "compatible"
    ? (tier.evidence === "hardware_estimate" ? "likely" : "minimum")
    : (tier.status === "incompatible" ? "below" : "unknown");
  const classifications = { likely: "strong_estimated", minimum: "documented_minimum", below: "hard_failure" };
  return {
    type, classification: classifications[type] ?? (tier.status === "estimated_below" ? "below_estimated" : tier.status),
    actionable: type === "minimum" || type === "likely", tier,
  };
}

function optionList(ids, kind) {
  return [...ids].map((id) => ({ id, label: hardwareLabel(id, kind) }))
    .sort((a, b) => a.label.localeCompare(b.label, "en", { numeric: true }));
}

export function openDiscovery({ snapshotDirectory, metadataFile } = {}) {
  const snapshot = snapshotDirectory ?? path.join(ROOT, "dist",
    JSON.parse(readFileSync(path.join(ROOT, "dist/current.json"), "utf8")).snapshot_id);
  const db = new DatabaseSync(path.join(snapshot, "steam.sqlite"), { readOnly: true });
  try {
    const info = db.prepare("SELECT * FROM snapshot").get();
    const discoveryFile = metadataFile ?? path.join(ROOT, "data/discovery", `${info.id}.sqlite`);
    db.prepare("ATTACH DATABASE ? AS discovery").run(pathToFileURL(discoveryFile).href + "?mode=ro");
    if (db.prepare("SELECT snapshot_id FROM discovery.discovery_snapshot").get()?.snapshot_id !== info.id) {
      throw new Error("Discovery metadata belongs to a different snapshot. Run npm run prepare:data.");
    }
    const knownCPUs = new Set([...CPU_SPECS.keys(), ...Object.keys(HARDWARE_REFERENCE.cpu)]);
    const knownGPUs = new Set([...GPU_SPECS.keys(), ...Object.keys(HARDWARE_REFERENCE.gpu)]);
    const renderingIndex = indexBenchmarks(db.prepare(BENCHMARKS).all());
    const games = db.prepare(RECORDS).all().map((row) => {
      const requirements = decodeTier(row);
      for (const model of hardwareModels(requirements, "cpu")) knownCPUs.add(model);
      for (const model of hardwareModels(requirements, "gpu")) knownGPUs.add(model);
      return { appid: row.appid, name: row.name, genres: JSON.parse(row.genres),
        priceCents: row.price_cents, reviewCount: row.review_count, reviewRank: row.review_rank, requirements };
    });
    const genres = db.prepare("SELECT DISTINCT genre FROM discovery.discovery_genres ORDER BY genre COLLATE NOCASE")
      .all().map(({ genre }) => genre);
    const observations = db.prepare(`
      SELECT appid, cpu_model, gpu_model, ram_mib, scenario, average_fps, settings, proof_url, source_id
      FROM gaming_observations
      WHERE platform = 'windows' AND cpu_model IS NOT NULL AND gpu_model IS NOT NULL
        AND json_extract(settings, '$.frame_generation') = 0 AND json_extract(settings, '$.overclocked') = 0
      ORDER BY average_fps DESC, observation_id
    `).all();
    for (const observation of observations) {
      knownCPUs.add(observation.cpu_model);
      knownGPUs.add(observation.gpu_model);
    }
    const options = {
      cpus: optionList(knownCPUs, "cpu"), gpus: optionList(knownGPUs, "gpu"),
      ram: RAM_OPTIONS, defaults: DEFAULT_PROFILE, genres, snapshot: info.id,
      eligibleGames: games.length, privateEvaluation: !info.steam_redistribution_verified,
      performanceModel: MODEL_VERSION,
    };
    const saved = new Map();
    function validateConfig(input) {
      const config = {
        cpu: input.cpu, gpu: input.gpu, ram: Number(input.ram),
        modernDirectX: input.modernDirectX === true || input.modernDirectX === "1",
      };
      if (input.memoryChannels != null) {
        config.memoryChannels = Number(input.memoryChannels);
        if (![1, 2].includes(config.memoryChannels)) throw new RangeError("Memory channels must be one or two.");
      }
      if (!knownCPUs.has(config.cpu) || !knownGPUs.has(config.gpu) || !RAM_OPTIONS.includes(config.ram)) {
        throw new RangeError("Select a processor, graphics card, and memory amount from the lists.");
      }
      return config;
    }

    function matchingMeasurements(profile) {
      const measurements = new Map();
      for (const row of observations) {
        if (row.cpu_model !== profile.cpu || !profile.gpus.includes(row.gpu_model) || row.ram_mib !== profile.ramMiB) continue;
        if (!measurements.has(row.appid)) measurements.set(row.appid, []);
        measurements.get(row.appid).push({
          average_fps: row.average_fps, scenario: row.scenario, ...JSON.parse(row.settings),
          proof_url: row.proof_url,
        });
      }
      return measurements;
    }

    function ranked(config) {
      const key = JSON.stringify(config);
      if (saved.has(key)) {
        const hit = saved.get(key);
        saved.delete(key);
        saved.set(key, hit);
        return hit;
      }
      const profile = discoveryProfile(config);
      const comparator = modelComparator(profile);
      const measurements = matchingMeasurements(profile);
      const results = games.map((game) => {
        const evidence = classify(game, profile, renderingIndex, measurements.get(game.appid), comparator);
        return { game, type: evidence.type, classification: evidence.classification, actionable: evidence.actionable };
      });
      results.sort((a, b) => ORDER[a.type] - ORDER[b.type] || Number(b.actionable) - Number(a.actionable)
        || b.game.reviewRank - a.game.reviewRank || b.game.reviewCount - a.game.reviewCount || a.game.appid - b.game.appid);
      const value = { profile, comparator, results, measurements };
      saved.set(key, value);
      if (saved.size > 8) saved.delete(saved.keys().next().value);
      return value;
    }

    function search(input) {
      const config = validateConfig(input);
      const genre = input.genre || "";
      const budget = input.budget || "any";
      const view = input.view || "actionable";
      const page = Number(input.page || 1);
      if ((genre && !genres.includes(genre)) || !ALLOWED_BUDGETS.has(budget) ||
          !["actionable", "all", ...EVIDENCE].includes(view) || !Number.isSafeInteger(page) || page < 1) {
        throw new RangeError("Check the genre, budget, evidence, or page selection.");
      }
      const { profile, comparator, results, measurements } = ranked(config);
      const filtered = results.filter(({ game }) =>
        (!genre || game.genres.includes(genre)) && fitsBudget(game.priceCents, budget));
      const summary = summarize(filtered, filtered.length);
      const shown = filtered.filter((result) => view === "all" ||
        (view === "actionable" ? result.actionable : result.type === view));
      const pages = Math.ceil(shown.length / PAGE_SIZE);
      const current = Math.min(page, pages || 1);
      return {
        ...summary, shown: shown.length, page: current, pages, pageSize: PAGE_SIZE,
        profile: { cpu: hardwareLabel(config.cpu, "cpu"), gpu: hardwareLabel(config.gpu, "gpu"), ram: config.ram },
        items: shown.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE).map(({ game }) => {
          const { requirements, reviewRank, ...fields } = game;
          const evidence = classify(game, profile, renderingIndex, measurements.get(game.appid), comparator);
          return { ...fields, ...evidence, requirementsSource: requirements?.source_id || null,
            storeUrl: `https://store.steampowered.com/app/${game.appid}/` };
        }),
      };
    }

    function evaluate(config, { legacy = false, model, visit } = {}) {
      const profile = discoveryProfile(config, { legacy });
      const comparator = typeof model === "function" ? model : modelComparator(profile, model);
      const measurements = matchingMeasurements(profile);
      for (const game of games) {
        visit(game, classify(game, profile, renderingIndex, measurements.get(game.appid), comparator), comparator);
      }
    }

    return { options, search, evaluate, close: () => db.close() };
  } catch (error) {
    db.close();
    throw error;
  }
}
