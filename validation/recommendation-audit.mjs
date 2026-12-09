// Compare exhaustive scoring stages against the frozen prior serving file.
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { performance } from "node:perf_hooks";
import { assessmentFor } from "../prototype/performance/assessment.mjs";
import { modelComparator } from "../prototype/performance/model.mjs";
import { discoveryProfile } from "../prototype/hardware.mjs";
import { evidenceFor } from "../web/catalogue.mjs";
import suite from "./recommendation-cases.json" with { type: "json" };

const [first, second, ...rest] = process.argv.slice(2);
const append = first === "--append";
const oldPath = append ? second : first;
const newPaths = append ? rest : [second, ...rest].filter(Boolean);
if (!oldPath || !newPaths.length) throw new Error("Pass the old serving SQLite or --append REPORT, followed by a repaired SQLite.");
const config = suite.profile;
const oldProfile = discoveryProfile(config);
const oldCompare = modelComparator(oldProfile);
const modern = assessmentFor(config);
const legacy = (row) => evidenceFor(row, oldProfile, oldCompare);
const recommended = new Set(["minimum", "likely"]);
const discoveries = new Set([...recommended, "borderline"]);

function observe(map, key) {
  map.set(key, (map.get(key) ?? 0) + 1);
}

function tally(db, score, rebuilt = false) {
  const start = performance.now();
  const counts = new Map();
  const exclusionReasons = new Map();
  const primaryReasons = new Map();
  const byCase = new Map();
  const cache = new Map();
  const wanted = new Set(suite.cases.map(({ appid }) => appid));
  const rows = db.prepare(rebuilt ? `
    SELECT t.*, d.group_id, g.era FROM titles t
    JOIN discovery_titles d USING (appid) JOIN requirement_groups g USING (group_id)
  ` : "SELECT t.*, m.release_date FROM titles t LEFT JOIN game_metadata m USING (appid)");
  for (const row of rows.all()) {
    if (!rebuilt) {
      const year = Number(row.release_date?.match(/\b(19\d{2}|20\d{2})\b/)?.[0] ?? Infinity);
      row.era = row.cpu?.includes("clock_mhz") ? (year <= 2011 ? 1 : year <= 2019 ? 2 : 0) : 0;
    }
    const identity = row.group_id ?? JSON.stringify([row.source_id, row.cpu, row.gpu, row.ram_mib,
      row.gpu_vram_condition, row.extra_hardware_conditions, row.era]);
    let result = cache.get(identity);
    if (!result) {
      result = score(row);
      cache.set(identity, result);
    }
    observe(counts, result.type);
    if (!discoveries.has(result.type)) {
      if (!result.tier.components) {
        observe(primaryReasons, "no_publisher_requirements");
        observe(exclusionReasons, "no_publisher_requirements");
      } else {
        const components = Object.entries(result.tier.components);
        const blockers = components.filter(([, part]) => part.state !== "meets" || part.incomplete);
        const primary = result.type === "below" || result.type === "estimated" ? result.classification
          : blockers.length ? blockers.map(([name]) => name).sort().join("+") : result.classification;
        observe(primaryReasons, primary);
        for (const [part, check] of blockers) observe(exclusionReasons, `${part}: ${check.evidence}`);
        if (row.extra_hardware_conditions) observe(exclusionReasons, "additional_hardware_conditions");
        if (row.gpu_vram_condition) observe(exclusionReasons, "video_memory_scope_unresolved");
      }
    }
    if (wanted.has(row.appid)) byCase.set(row.appid, {
      result: result.type, confidence: result.tier.confidence?.level,
      reasons: Object.fromEntries(Object.entries(result.tier.components ?? {}).map(([part, check]) => [
        part, { state: check.state, evidence: check.evidence, ...(check.incomplete ? { incomplete: true } : {}) },
      ])),
    });
  }
  const sorted = (map) => Object.fromEntries([...map].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])));
  const validation = suite.cases.map(({ appid, name, publisherExpected, observation, proof }) => ({
    appid, name, publisher: `https://store.steampowered.com/app/${appid}/`, publisherExpected, observation, proof, ...byCase.get(appid),
  }));
  const uncertain = (item) => !item.result || item.result === "unknown";
  return {
    total: [...counts.values()].reduce((sum, value) => sum + value, 0), groups: cache.size, elapsedMs: Math.round(performance.now() - start),
    counts: sorted(counts), recommended: [...recommended].reduce((sum, key) => sum + (counts.get(key) ?? 0), 0),
    primaryExclusions: sorted(primaryReasons), overlappingExclusions: sorted(exclusionReasons), validation,
    validationSummary: {
      coverage: validation.filter((item) => !uncertain(item)).length,
      abstentions: validation.filter(uncertain).length,
      positiveMismatches: validation.filter((item) => item.publisherExpected === "below" && discoveries.has(item.result)).length,
      negativeMismatches: validation.filter((item) => item.publisherExpected === "try" && ["below", "estimated"].includes(item.result)).length,
    },
  };
}

function initialReport(path) {
  const baseline = new DatabaseSync(path, { readOnly: true });
  try {
    const indexed = baseline.prepare("SELECT grade, count(*) AS games FROM profile_matches WHERE cpu=? AND gpu=? GROUP BY grade")
      .all(config.cpu, config.gpu);
    return {
      profile: config,
      priorVisibleIndex: Object.fromEntries(indexed.map(({ grade, games }) => [["minimum", "likely", "borderline"][grade], games])),
      priorScorerFullCatalogue: tally(baseline, legacy),
      repairedScorerOldIngestion: tally(baseline, modern),
      repairedIngestion: [],
    };
  } finally {
    baseline.close();
  }
}

const report = append ? JSON.parse(readFileSync(oldPath, "utf8").replace(/^\uFEFF/, "")) : initialReport(oldPath);
for (const path of newPaths) {
  const db = new DatabaseSync(path, { readOnly: true });
  try {
    report.repairedIngestion.push({ path, ...tally(db, modern, true) });
  } finally {
    db.close();
  }
}
console.log(JSON.stringify(report, null, 2));
