#!/usr/bin/env node
/**
 * Reproducible evaluation, dual-baseline comparison (vs approved production
 * 3d3d21e AND vs b5eac26), 100-AppID replay, per-source attribution,
 * catalogue-classification validation, and candidate integrity check.
 *
 * Uses git-archived runtime modules at BASE_COMMIT (3d3d21e) and PREV_COMMIT
 * (b5eac26) so baseline comparators remain strictly frozen.
 *
 * Emits no restricted publisher text.
 */

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const BASE_COMMIT = "3d3d21e4f436795796eb9e4536eb5196911fde42";
const PREV_COMMIT = "b5eac26";
const PREV_EXT_COMMIT = "0dfdac4";
const PROD_DB = path.join(ROOT, "web/releases/catalogue.sqlite");
const PREV_DB = path.join(ROOT, ".dist/enrichment-b5eac26/catalogue.sqlite");
const PREV_EXT_DB = path.join(ROOT, ".dist/enrichment-0dfdac4/catalogue.sqlite");
const CAND_DB = path.join(ROOT, ".dist/enrichment-candidate/catalogue.sqlite");
const CAND_REQ_DB = path.join(ROOT, ".dist/enrichment-candidate/requirements.sqlite");
const DISC_DB = path.join(ROOT, "data/discovery/921589ebd591759d3b42c295.sqlite");
const CLASSIFICATIONS_PATH = path.join(ROOT, "web/catalogue-classifications.json");
const EXTERNAL_SUPP_PATH = path.join(ROOT, "web/external-requirements-supplement.json");
const OUT_DIR = path.join(ROOT, "docs/reliability/enrichment");

const CONFIRMED_AUDIT_DLC_EXAMPLES = [488821, 488822, 488823, 488824, 849163, 849165, 849168, 849176];

const PROFILES = [
  { id: "xe16", label: "Iris Xe 80 EU (i5-1240P, 16 GB)", cpu: "intel core i5-1240p", gpu: "intel iris xe 80 eu", ram: 16, modernDirectX: true },
  { id: "uhd8", label: "UHD 620 (i5-8250U, 8 GB)", cpu: "intel core i5-8250u", gpu: "intel uhd graphics 620", ram: 8, modernDirectX: true },
  { id: "hd4", label: "HD 4000 (i5-3317U, 4 GB)", cpu: "intel core i5-3317u", gpu: "intel hd graphics 4000", ram: 4, modernDirectX: true },
  { id: "n100", label: "UHD 24EU (Intel N100, 8 GB)", cpu: "intel n100", gpu: "intel uhd graphics 24eu", ram: 8, modernDirectX: true },
  { id: "vega8", label: "Radeon Vega 8 (R7 5800H, 8 GB)", cpu: "amd ryzen 7 5800h", gpu: "amd radeon vega 8", ram: 8, modernDirectX: true },
  { id: "gt8", label: "GT 1030 GDDR5 (i3-8100, 8 GB)", cpu: "intel core i3-8100", gpu: "nvidia gt 1030 gddr5", ram: 8, modernDirectX: true },
];

const SAMPLE_100 = [
  730, 570, 271590, 252490, 440, 550, 1086940, 236390, 1938090, 945360,
  230410, 252950, 304930, 1966720, 1097150, 291550, 108600, 20920, 1366540, 714010,
  20900, 815370, 206440, 2001120, 1454400, 1113000, 1888160, 397900, 602960, 787860,
  620980, 588430, 223710, 224260, 657200, 334230, 8500, 265630, 704850, 239820,
  250320, 475150, 40800, 1296830, 1135690, 992300, 1241100, 485510, 10190, 2679460,
  1703340, 1102190, 1022450, 2066020, 1227890, 1158160, 1476970, 374040, 35720, 1284210,
  1940340, 1569040, 630, 774181, 412830, 1291340, 24200, 212500, 39510, 38410,
  428690, 282440, 1238820, 35700, 738520, 332310, 1233570, 1239690, 812810, 1275670,
  1850740, 872410, 451340, 356670, 792300, 239200, 398710, 286940, 2291760, 792220,
  732430, 914800, 39120, 2163330, 4570, 427100, 232770, 396750, 469820, 2064650,
];

const BUCKETS = ["recommended", "borderline", "unknown", "estimated", "below"];
const COHORTS = [
  { id: "P0", lo: 100000, hi: Infinity },
  { id: "P1", lo: 10000, hi: 99999 },
  { id: "P2", lo: 1000, hi: 9999 },
];

const FROZEN_MODULES = [
  "package.json",
  "prototype/hardware.mjs",
  "prototype/public/host-graphics.mjs",
  "prototype/performance/assessment.mjs",
  "prototype/performance/model.mjs",
  "prototype/performance/reference.v1.json",
  "prototype/performance/specifications.json",
  "runtime/compatibility.mjs",
  "runtime/device-identities.json",
  "runtime/hardware.mjs",
  "runtime/hardware-rules.json",
];

function bucketOf(type) {
  if (type === "tested" || type === "minimum" || type === "likely") return "recommended";
  return type;
}

function sha256File(filePath) {
  const hash = createHash("sha256");
  const fd = fs.openSync(filePath, "r");
  const buf = Buffer.allocUnsafe(1024 * 1024);
  try {
    let bytes = 0;
    while ((bytes = fs.readSync(fd, buf, 0, buf.length, null)) > 0) {
      hash.update(buf.subarray(0, bytes));
    }
  } finally {
    fs.closeSync(fd);
  }
  return hash.digest("hex");
}

function compatibilitySha256(db) {
  const hash = createHash("sha256");
  const stmt = db.prepare(`
    SELECT d.appid, g.source_id, g.cpu, g.gpu, g.ram_mib,
           g.gpu_vram_condition, g.extra_hardware_conditions, g.era
    FROM discovery_titles d
    JOIN requirement_groups g USING (group_id)
    ORDER BY d.appid
  `);
  for (const r of stmt.iterate()) {
    hash.update(JSON.stringify([
      r.appid, r.source_id, r.cpu, r.gpu, r.ram_mib,
      r.gpu_vram_condition, r.extra_hardware_conditions, r.era,
    ]) + "\n", "utf8");
  }
  return hash.digest("hex");
}

function extractArchivedAssessor(commit) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), `lowspec-frozen-${commit.slice(0, 7)}-`));
  const tarBuf = execFileSync("git", ["archive", "--format=tar", commit, ...FROZEN_MODULES], {
    cwd: ROOT,
    maxBuffer: 32 * 1024 * 1024,
  });
  const tarPath = path.join(tmpDir, "frozen.tar");
  fs.writeFileSync(tarPath, tarBuf);
  execFileSync("tar", ["-xf", tarPath, "-C", tmpDir]);
  fs.unlinkSync(tarPath);
  return tmpDir;
}

function loadRows(db) {
  const rows = new Map();
  const stmt = db.prepare(`
    SELECT d.appid, t.name, g.source_id, g.cpu, g.gpu, g.ram_mib,
           g.gpu_vram_condition, g.extra_hardware_conditions, g.era
    FROM discovery_titles d
    JOIN requirement_groups g USING (group_id)
    JOIN titles t USING (appid)
  `);
  for (const row of stmt.iterate()) {
    rows.set(row.appid, row);
  }
  return rows;
}

function loadClassifications(candDb) {
  const fileData = JSON.parse(fs.readFileSync(CLASSIFICATIONS_PATH, "utf8"));
  const fileMap = new Map(fileData.entries.map((e) => [e.appid, e]));
  const dbRows = candDb.prepare("SELECT * FROM catalogue_classifications").all();
  const dbMap = new Map(dbRows.map((r) => [r.appid, r]));
  if (dbMap.size !== fileMap.size) {
    throw new Error(`catalogue_classifications DB count (${dbMap.size}) != JSON count (${fileMap.size})`);
  }
  for (const ex of CONFIRMED_AUDIT_DLC_EXAMPLES) {
    const rec = dbMap.get(ex);
    if (!rec || rec.exclude_from_recommendations !== 1) {
      throw new Error(`Confirmed DLC example ${ex} missing or not excluded in catalogue_classifications`);
    }
  }
  return { fileData, dbMap };
}

function cohortFor(reviews) {
  for (const c of COHORTS) {
    if (reviews >= c.lo && reviews <= c.hi) return c.id;
  }
  return null;
}

function emptyCounts() {
  return Object.fromEntries(BUCKETS.map((b) => [b, 0]));
}

function verifyMatrixBalance(label, matrix) {
  const sumBefore = BUCKETS.reduce((s, b) => s + matrix.before[b], 0);
  const sumAfter = BUCKETS.reduce((s, b) => s + matrix.after[b], 0);
  if (sumBefore !== matrix.total || sumAfter !== matrix.total) {
    throw new Error(`Matrix ${label} unbalanced totals: total=${matrix.total}, before=${sumBefore}, after=${sumAfter}`);
  }
  const sumUnkTo = BUCKETS.reduce((s, b) => s + matrix.unknownTo[b], 0);
  if (sumUnkTo !== matrix.before.unknown) {
    throw new Error(`Matrix ${label} unknownTo sum ${sumUnkTo} != before.unknown ${matrix.before.unknown}`);
  }
  const outFlow = emptyCounts();
  const inFlow = emptyCounts();
  for (const b of BUCKETS) {
    if (b !== "unknown") {
      outFlow.unknown += matrix.unknownTo[b];
      inFlow[b] += matrix.unknownTo[b];
    }
  }
  for (const [edge, count] of Object.entries(matrix.existingChanges)) {
    const [from, to] = edge.split("->");
    outFlow[from] += count;
    inFlow[to] += count;
  }
  for (const b of BUCKETS) {
    const expectedAfter = matrix.before[b] - outFlow[b] + inFlow[b];
    if (expectedAfter !== matrix.after[b]) {
      throw new Error(`Matrix ${label} bucket ${b} flow mismatch: expected ${expectedAfter}, got ${matrix.after[b]}`);
    }
  }
}

function summarizeComponentDiff(beforeRow, afterRow, beforeEval, afterEval) {
  const changed = [];
  if (beforeRow.cpu !== afterRow.cpu || beforeRow.era !== afterRow.era) changed.push("cpu");
  if (beforeRow.gpu !== afterRow.gpu || beforeRow.gpu_vram_condition !== afterRow.gpu_vram_condition) changed.push("gpu");
  if (beforeRow.ram_mib !== afterRow.ram_mib) changed.push("ram");
  if (beforeRow.extra_hardware_conditions !== afterRow.extra_hardware_conditions) changed.push("extra_conditions");
  if (beforeRow.source_id !== afterRow.source_id) changed.push("source");
  const bc = beforeEval.tier.components;
  const ac = afterEval.tier.components;
  if (bc && ac) {
    if (!changed.includes("cpu") && (bc.cpu?.state !== ac.cpu?.state || bc.cpu?.evidence !== ac.cpu?.evidence)) {
      changed.push("cpu_model_eval");
    }
    if (!changed.includes("gpu") && (bc.gpu?.state !== ac.gpu?.state || bc.gpu?.evidence !== ac.gpu?.evidence)) {
      changed.push("gpu_model_eval");
    }
    if (!changed.includes("ram") && (bc.ram?.state !== ac.ram?.state || bc.ram?.evidence !== ac.ram?.evidence)) {
      changed.push("ram_eval");
    }
  }
  const compStr = changed.length ? changed.join("+") : "none";
  const bEv = beforeEval.tier.evidence;
  const aEv = afterEval.tier.evidence;
  const detail = [];
  if (!bc && !ac) {
    detail.push("no_requirements");
  } else if (!bc && ac) {
    detail.push(`no_requirements->${aEv}(${afterRow.source_id})`);
  } else if (beforeEval.type === afterEval.type) {
    for (const k of ["cpu", "gpu", "ram"]) {
      if (ac?.[k]?.state === "unknown") detail.push(`${k}:${ac[k].evidence}`);
    }
    if (afterRow.extra_hardware_conditions) detail.push("extra_hardware_conditions");
    if (!detail.length) detail.push(`${aEv}`);
  } else {
    for (const k of ["cpu", "gpu", "ram"]) {
      if (bc?.[k]?.state !== ac?.[k]?.state || bc?.[k]?.evidence !== ac?.[k]?.evidence) {
        detail.push(`${k}:${bc?.[k]?.state ?? "none"}(${bc?.[k]?.evidence ?? "none"})->${ac?.[k]?.state ?? "none"}(${ac?.[k]?.evidence ?? "none"})`);
      }
    }
    if (beforeRow.extra_hardware_conditions !== afterRow.extra_hardware_conditions) {
      detail.push(`extra:${beforeRow.extra_hardware_conditions}->${afterRow.extra_hardware_conditions}`);
    }
    if (!detail.length) detail.push(`${bEv}->${aEv}`);
  }
  return { changedComponent: compStr, reason: detail.join("; ") };
}

function sourceAttribution(beforeRow, afterRow, externalIds) {
  if (externalIds.has(afterRow.appid) && afterRow.source_id !== beforeRow.source_id) {
    return afterRow.source_id;
  }
  if (beforeRow.cpu !== afterRow.cpu || beforeRow.gpu !== afterRow.gpu || beforeRow.ram_mib !== afterRow.ram_mib
      || beforeRow.gpu_vram_condition !== afterRow.gpu_vram_condition
      || beforeRow.extra_hardware_conditions !== afterRow.extra_hardware_conditions) {
    return "parser_and_scoped_rules";
  }
  return "hardware_reference_and_capabilities";
}

function summarizePolarity(matrix) {
  const lostEdges = [
    "recommended->unknown", "recommended->estimated", "recommended->below",
    "borderline->unknown", "borderline->estimated", "borderline->below",
  ];
  return {
    unknownToPositive: matrix.unknownTo.recommended + matrix.unknownTo.borderline,
    unknownToNegative: matrix.unknownTo.estimated + matrix.unknownTo.below,
    lostPositives: lostEdges.reduce((sum, edge) => sum + (matrix.existingChanges[edge] ?? 0), 0),
  };
}

function evaluateComparison({
  label, baselineCommit, beforeAssessmentFor, afterAssessmentFor,
  beforeRows, afterRows, popMap, classificationsMap, externalIds,
  recordAllP01Changes = false,
}) {
  const metrics = {};
  const standaloneMetrics = {};
  const newlyActionableSets = { P0: new Map(), P1: new Map(), P2: new Map() };
  const bySource = { P0: {}, P1: {}, P2: {} };
  const lostRecommendations = {};
  const hd4P1BelowToBorderline = [];
  const remainingUnresolvedCausesXe = { P0: {}, P1: {}, P2: {} };
  const changedP01Map = new Map();

  for (const profile of PROFILES) {
    const evalBefore = beforeAssessmentFor(profile);
    const evalAfter = afterAssessmentFor(profile);
    metrics[profile.id] = {};
    standaloneMetrics[profile.id] = {};
    lostRecommendations[profile.id] = { P0: [], P1: [], P2: [] };
    for (const c of COHORTS) {
      metrics[profile.id][c.id] = {
        total: 0, before: emptyCounts(), after: emptyCounts(),
        unknownTo: emptyCounts(), existingChanges: {}, existingChangedTotal: 0,
      };
      standaloneMetrics[profile.id][c.id] = {
        total: 0, excludedNonGames: 0, before: emptyCounts(), after: emptyCounts(),
        unknownTo: emptyCounts(), existingChanges: {}, existingChangedTotal: 0,
      };
    }

    for (const [appid, bRow] of beforeRows) {
      const reviews = popMap.get(appid) ?? 0;
      const cohort = cohortFor(reviews);
      if (!cohort) continue;
      const aRow = afterRows.get(appid);
      if (!aRow) throw new Error(`Candidate DB missing AppID ${appid}`);

      const resBefore = evalBefore(bRow);
      const resAfter = evalAfter(aRow);
      const b = bucketOf(resBefore.type);
      const a = bucketOf(resAfter.type);
      const isExcluded = classificationsMap.get(appid)?.exclude_from_recommendations === 1;

      if (recordAllP01Changes && (cohort === "P0" || cohort === "P1")) {
        const rowChanged = (
          bRow.source_id !== aRow.source_id || bRow.cpu !== aRow.cpu || bRow.gpu !== aRow.gpu
          || bRow.ram_mib !== aRow.ram_mib || bRow.gpu_vram_condition !== aRow.gpu_vram_condition
          || bRow.extra_hardware_conditions !== aRow.extra_hardware_conditions
        );
        if (rowChanged || b !== a) {
          let entry = changedP01Map.get(appid);
          if (!entry) {
            const changedFields = [];
            if (bRow.source_id !== aRow.source_id) changedFields.push("source_id");
            if (bRow.cpu !== aRow.cpu) changedFields.push("cpu");
            if (bRow.gpu !== aRow.gpu) changedFields.push("gpu");
            if (bRow.ram_mib !== aRow.ram_mib) changedFields.push("ram_mib");
            if (bRow.gpu_vram_condition !== aRow.gpu_vram_condition) changedFields.push("gpu_vram_condition");
            if (bRow.extra_hardware_conditions !== aRow.extra_hardware_conditions) changedFields.push("extra_hardware_conditions");
            entry = {
              appid,
              cohort,
              reviews,
              excludedFromRecommendations: Boolean(isExcluded),
              changedFields,
              verdictChanges: {},
              allProfileVerdicts: {},
            };
            changedP01Map.set(appid, entry);
          }
          entry.allProfileVerdicts[profile.id] = { before: b, after: a };
          if (b !== a) {
            const diff = summarizeComponentDiff(bRow, aRow, resBefore, resAfter);
            entry.verdictChanges[profile.id] = { before: b, after: a, reason: diff.reason };
          }
        }
      }

      const m = metrics[profile.id][cohort];
      m.total += 1;
      m.before[b] += 1;
      m.after[a] += 1;
      if (b === "unknown") m.unknownTo[a] += 1;
      else if (b !== a) {
        const edge = `${b}->${a}`;
        m.existingChanges[edge] = (m.existingChanges[edge] ?? 0) + 1;
        m.existingChangedTotal += 1;
      }

      const sm = standaloneMetrics[profile.id][cohort];
      if (isExcluded) {
        sm.excludedNonGames += 1;
      } else {
        sm.total += 1;
        sm.before[b] += 1;
        sm.after[a] += 1;
        if (b === "unknown") {
          sm.unknownTo[a] += 1;
          if (a !== "unknown") {
            const srcBucket = sourceAttribution(bRow, aRow, externalIds);
            bySource[cohort][srcBucket] = bySource[cohort][srcBucket] ?? {};
            bySource[cohort][srcBucket][profile.id] = (bySource[cohort][srcBucket][profile.id] ?? 0) + 1;
          }
          if (a === "recommended" || a === "borderline") {
            const prev = newlyActionableSets[cohort].get(appid) ?? {
              appid, name: bRow.name, reviews, source: sourceAttribution(bRow, aRow, externalIds), profiles: {},
            };
            prev.profiles[profile.id] = a;
            newlyActionableSets[cohort].set(appid, prev);
          }
        } else if (b !== a) {
          const edge = `${b}->${a}`;
          sm.existingChanges[edge] = (sm.existingChanges[edge] ?? 0) + 1;
          sm.existingChangedTotal += 1;
          if ((b === "recommended" || b === "borderline") && (a === "unknown" || a === "estimated" || a === "below")) {
            if (lostRecommendations[profile.id][cohort].length < 25) {
              const diff = summarizeComponentDiff(bRow, aRow, resBefore, resAfter);
              lostRecommendations[profile.id][cohort].push({ appid, name: bRow.name, reviews, before: b, after: a, ...diff });
            }
          }
          if (profile.id === "hd4" && cohort === "P1" && b === "below" && a === "borderline") {
            const diff = summarizeComponentDiff(bRow, aRow, resBefore, resAfter);
            hd4P1BelowToBorderline.push({ appid, name: bRow.name, reviews, before: b, after: a, ...diff });
          }
        }

        if (profile.id === "xe16" && a === "unknown") {
          const comps = resAfter.tier.components;
          const cause = !comps
            ? "no_requirements"
            : [
                comps.cpu.state === "unknown" ? `cpu:${comps.cpu.evidence}` : null,
                comps.gpu.state === "unknown" ? `gpu:${comps.gpu.evidence}` : null,
                comps.ram.state === "unknown" ? `ram:${comps.ram.evidence}` : null,
                aRow.extra_hardware_conditions ? "extra_hardware_conditions" : null,
              ].filter(Boolean).join("+") || `incomplete:${resAfter.tier.evidence}`;
          remainingUnresolvedCausesXe[cohort][cause] = (remainingUnresolvedCausesXe[cohort][cause] ?? 0) + 1;
        }
      }
    }

    for (const c of COHORTS) {
      verifyMatrixBalance(`${label}/full/${profile.id}/${c.id}`, metrics[profile.id][c.id]);
      verifyMatrixBalance(`${label}/standalone/${profile.id}/${c.id}`, standaloneMetrics[profile.id][c.id]);
      Object.assign(metrics[profile.id][c.id], summarizePolarity(metrics[profile.id][c.id]));
      Object.assign(standaloneMetrics[profile.id][c.id], summarizePolarity(standaloneMetrics[profile.id][c.id]));
    }
  }

  const newlyActionableCounts = {};
  const topNewlyActionable = {};
  for (const c of COHORTS) {
    const items = [...newlyActionableSets[c.id].values()].sort((x, y) => y.reviews - x.reviews || x.appid - y.appid);
    newlyActionableCounts[c.id] = items.length;
    topNewlyActionable[c.id] = items.slice(0, 25);
  }

  // Sort top remaining unresolved root causes for xe16
  const topUnresolvedCausesXe = {};
  for (const c of COHORTS) {
    topUnresolvedCausesXe[c.id] = Object.entries(remainingUnresolvedCausesXe[c.id])
      .sort((x, y) => y[1] - x[1])
      .slice(0, 15);
  }

  const result = {
    comparison: label,
    baselineCommit,
    catalogueTitles: beforeRows.size,
    candidateTitles: afterRows.size,
    profiles: PROFILES,
    fullCatalogueMetrics: metrics,
    standaloneGameMetrics: standaloneMetrics,
    sourceAttributionMethodology: "Rule-based attribution (not an ablation study): when a record resolves from unknown, a changed external supplement source_id takes precedence over simultaneous parser or hardware-reference changes; otherwise any parsed requirement change is attributed to parser_and_scoped_rules and remaining changes to hardware_reference_and_capabilities.",
    ruleBasedSourceAttribution: bySource,
    newlyActionableStandaloneCounts: newlyActionableCounts,
    topNewlyActionableStandalone: topNewlyActionable,
    lostStandaloneRecommendationsSample: lostRecommendations,
    hd4P1BelowToBorderline,
    remainingUnresolvedCausesXe: topUnresolvedCausesXe,
  };
  if (recordAllP01Changes) {
    result.changedP01Records = [...changedP01Map.values()].sort((x, y) => y.reviews - x.reviews || x.appid - y.appid);
  }
  return result;
}

function replaySample100({ baseAssessmentFor, candAssessmentFor, prodRows, candRows, popMap, classificationsMap }) {
  const xe16 = PROFILES[0];
  const evalBefore = baseAssessmentFor(xe16);
  const evalAfter = candAssessmentFor(xe16);

  const missingAppIds = [];
  const excludedNonGameEntries = [];
  const entries = [];
  const transitionCountsAll = {};
  const transitionCountsStandalone = {};
  const afterVerdictCountsAll = emptyCounts();
  const beforeVerdictCountsAll = emptyCounts();
  const afterVerdictCountsStandalone = emptyCounts();

  for (const appid of SAMPLE_100) {
    const pRow = prodRows.get(appid);
    const cRow = candRows.get(appid);
    if (!pRow || !cRow) {
      missingAppIds.push(appid);
      continue;
    }
    const resBefore = evalBefore(pRow);
    const resAfter = evalAfter(cRow);
    const b = bucketOf(resBefore.type);
    const a = bucketOf(resAfter.type);
    const cls = classificationsMap.get(appid);
    const isExcluded = cls?.exclude_from_recommendations === 1;

    beforeVerdictCountsAll[b] += 1;
    afterVerdictCountsAll[a] += 1;
    transitionCountsAll[`${b}->${a}`] = (transitionCountsAll[`${b}->${a}`] ?? 0) + 1;

    if (isExcluded) {
      excludedNonGameEntries.push({
        appid,
        classification: cls.classification,
        parent_appid: cls.parent_appid,
        source_url: cls.source_url,
        retrieved_at: cls.retrieved_at,
      });
    } else {
      afterVerdictCountsStandalone[a] += 1;
      transitionCountsStandalone[`${b}->${a}`] = (transitionCountsStandalone[`${b}->${a}`] ?? 0) + 1;
    }

    const { changedComponent, reason } = summarizeComponentDiff(pRow, cRow, resBefore, resAfter);
    entries.push({
      appid,
      reviews: popMap.get(appid) ?? 0,
      classification: cls ? cls.classification : "standalone_game",
      excludedFromRecommendations: Boolean(isExcluded),
      before: b,
      after: a,
      changedComponent,
      reason,
    });
  }

  return {
    profile: xe16,
    baseCommit: BASE_COMMIT,
    sampleSize: SAMPLE_100.length,
    evaluatedCount: entries.length,
    missingAppIds,
    excludedNonGameCount: excludedNonGameEntries.length,
    excludedNonGameEntries,
    standaloneEvaluatedCount: entries.length - excludedNonGameEntries.length,
    beforeVerdictCountsAll,
    afterVerdictCountsAll,
    afterVerdictCountsStandalone,
    transitionCountsAll,
    transitionCountsStandalone,
    entries,
  };
}

function candidateIntegrityCheck(candDb, classificationsMap) {
  const quickCheck = candDb.prepare("PRAGMA quick_check").get().quick_check;
  const fkErrors = candDb.prepare("PRAGMA foreign_key_check").all();
  const titleCount = candDb.prepare("SELECT count(*) AS n FROM titles").get().n;
  const discoveryCount = candDb.prepare("SELECT count(*) AS n FROM discovery_titles").get().n;
  const groupCount = candDb.prepare("SELECT count(*) AS n FROM requirement_groups").get().n;
  const genreCardRows = candDb.prepare("SELECT count(*) AS n FROM discovery_genre_cards").get().n;
  const genreMemberRows = candDb.prepare("SELECT count(*) AS n FROM discovery_genre_members").get().n;
  const catalogueMeta = candDb.prepare("SELECT revision, mode FROM catalogue WHERE id = 1").get();
  const provRows = candDb.prepare("SELECT * FROM external_provenance").all();

  const suppData = JSON.parse(fs.readFileSync(EXTERNAL_SUPP_PATH, "utf8"));
  const provByAppid = new Map(provRows.map((r) => [r.appid, r]));
  let provValid = provRows.length === suppData.entries.length;
  for (const r of provRows) {
    if (!r.source_url?.startsWith("https://") || !r.retrieved_at || !r.evidence_category || !r.confidence) {
      provValid = false;
    }
  }

  const confirmedDlcCheck = CONFIRMED_AUDIT_DLC_EXAMPLES.every((id) => {
    const inTitles = Boolean(candDb.prepare("SELECT 1 FROM titles WHERE appid = ?").get(id));
    const cls = classificationsMap.get(id);
    return inTitles && cls?.exclude_from_recommendations === 1;
  });

  let ramFillCount = null;
  let supersetCount = null;
  let conflictCount = null;
  let externalFillCount = null;
  let externalRefreshCount = null;
  const externalSupplementApplication = [];
  const resByAppid = new Map();
  if (fs.existsSync(CAND_REQ_DB)) {
    const reqDb = new DatabaseSync(CAND_REQ_DB, { readOnly: true });
    try {
      ramFillCount = reqDb.prepare("SELECT count(*) AS n FROM requirement_resolution WHERE reason LIKE 'ram_fill:%'").get().n;
      supersetCount = reqDb.prepare("SELECT count(*) AS n FROM requirement_resolution WHERE reason = 'superset'").get().n;
      conflictCount = reqDb.prepare("SELECT count(*) AS n FROM requirement_resolution WHERE reason = 'conflict'").get().n;
      externalFillCount = reqDb.prepare("SELECT count(*) AS n FROM requirement_resolution WHERE reason = 'external_fill_missing'").get().n;
      externalRefreshCount = reqDb.prepare("SELECT count(*) AS n FROM requirement_resolution WHERE reason = 'external_official_refresh'").get().n;
      for (const e of suppData.entries) {
        const resRow = reqDb.prepare(
          "SELECT selected_source, reason FROM requirement_resolution WHERE appid = ? AND platform = ? AND tier = ?"
        ).get(e.appid, e.platform, e.tier);
        resByAppid.set(e.appid, resRow ?? null);
      }
    } finally {
      reqDb.close();
    }
  }
  for (const e of suppData.entries) {
    const catRow = candDb.prepare("SELECT source_id FROM titles WHERE appid = ?").get(e.appid);
    const resRow = resByAppid.get(e.appid);
    const actualSource = catRow?.source_id ?? null;
    const applied = actualSource === e.source_id;
    externalSupplementApplication.push({
      appid: e.appid,
      apply_mode: e.apply_mode,
      expected_source_id: e.source_id,
      actual_source_id: actualSource,
      resolution_reason: resRow?.reason ?? null,
      in_external_provenance: provByAppid.has(e.appid),
      applied,
    });
  }
  const externalSupplementsAppliedCount = externalSupplementApplication.filter((x) => x.applied).length;
  const allExternalSupplementsApplied = externalSupplementsAppliedCount === suppData.entries.length;

  let approvedReleasesClean = false;
  try {
    execFileSync("git", ["diff", "--exit-code", BASE_COMMIT, "--", "web/releases"], { cwd: ROOT });
    approvedReleasesClean = true;
  } catch {
    approvedReleasesClean = false;
  }

  const check = {
    candidatePath: ".dist/enrichment-candidate/catalogue.sqlite",
    revision: catalogueMeta?.revision ?? null,
    mode: catalogueMeta?.mode ?? null,
    quickCheck,
    foreignKeyErrors: fkErrors.length,
    titleCount,
    discoveryCount,
    requirementGroups: groupCount,
    genreCardRows,
    genreMemberRows,
    classificationCount: classificationsMap.size,
    confirmedDlcExamplesPreservedAndExcluded: confirmedDlcCheck,
    externalProvenanceCount: provRows.length,
    externalProvenanceValid: provValid,
    externalSupplementsTotal: suppData.entries.length,
    externalSupplementsAppliedCount,
    allExternalSupplementsApplied,
    externalSupplementApplication,
    catalogueSha256: sha256File(CAND_DB),
    compatibilitySha256: compatibilitySha256(candDb),
    reconciliation: {
      ramFillCount,
      supersetCount,
      conflictCount,
      externalFillCount,
      externalRefreshCount,
    },
    approvedReleasesUntouched: approvedReleasesClean,
    passed: (
      quickCheck === "ok"
      && fkErrors.length === 0
      && titleCount === 154152
      && discoveryCount === 154152
      && genreCardRows > 0
      && genreMemberRows === 154152
      && confirmedDlcCheck
      && provValid
      && ramFillCount === 0
      && approvedReleasesClean
    ),
  };
  if (!check.passed) {
    throw new Error(`Candidate integrity check failed: ${JSON.stringify(check, null, 2)}`);
  }
  return check;
}

async function main() {
  const tmpBase = extractArchivedAssessor(BASE_COMMIT);
  const tmpPrev = extractArchivedAssessor(PREV_COMMIT);
  const hasPrevExt = fs.existsSync(PREV_EXT_DB);
  const tmpPrevExt = hasPrevExt ? extractArchivedAssessor(PREV_EXT_COMMIT) : null;
  try {
    const { assessmentFor: baseAssessmentFor } = await import(
      pathToFileURL(path.join(tmpBase, "prototype/performance/assessment.mjs")).href
    );
    const { assessmentFor: prevAssessmentFor } = await import(
      pathToFileURL(path.join(tmpPrev, "prototype/performance/assessment.mjs")).href
    );
    const prevExtAssessmentFor = tmpPrevExt
      ? (await import(pathToFileURL(path.join(tmpPrevExt, "prototype/performance/assessment.mjs")).href)).assessmentFor
      : null;
    const { assessmentFor: candAssessmentFor } = await import(
      pathToFileURL(path.join(ROOT, "prototype/performance/assessment.mjs")).href
    );

    const prodDb = new DatabaseSync(PROD_DB, { readOnly: true });
    const prevDb = new DatabaseSync(PREV_DB, { readOnly: true });
    const prevExtDb = hasPrevExt ? new DatabaseSync(PREV_EXT_DB, { readOnly: true }) : null;
    const candDb = new DatabaseSync(CAND_DB, { readOnly: true });
    const discDb = new DatabaseSync(DISC_DB, { readOnly: true });
    try {
      const prodRows = loadRows(prodDb);
      const prevRows = loadRows(prevDb);
      const prevExtRows = prevExtDb ? loadRows(prevExtDb) : null;
      const candRows = loadRows(candDb);
      const popMap = new Map(
        discDb.prepare("SELECT appid, review_count FROM discovery_details").all().map((r) => [r.appid, r.review_count])
      );
      const { dbMap: classificationsMap } = loadClassifications(candDb);
      const suppData = JSON.parse(fs.readFileSync(EXTERNAL_SUPP_PATH, "utf8"));
      const externalIds = new Set(suppData.entries.map((e) => e.appid));

      const vsProduction = evaluateComparison({
        label: "ExternalEnrichment_vs_Production_3d3d21e",
        baselineCommit: BASE_COMMIT,
        beforeAssessmentFor: baseAssessmentFor,
        afterAssessmentFor: candAssessmentFor,
        beforeRows: prodRows,
        afterRows: candRows,
        popMap,
        classificationsMap,
        externalIds,
      });

      const vsB5eac26 = evaluateComparison({
        label: "ExternalEnrichment_vs_b5eac26",
        baselineCommit: PREV_COMMIT,
        beforeAssessmentFor: prevAssessmentFor,
        afterAssessmentFor: candAssessmentFor,
        beforeRows: prevRows,
        afterRows: candRows,
        popMap,
        classificationsMap,
        externalIds,
      });

      const vs0dfdac4 = prevExtRows ? evaluateComparison({
        label: "ExternalEnrichment_vs_0dfdac4",
        baselineCommit: PREV_EXT_COMMIT,
        beforeAssessmentFor: prevExtAssessmentFor,
        afterAssessmentFor: candAssessmentFor,
        beforeRows: prevExtRows,
        afterRows: candRows,
        popMap,
        classificationsMap,
        externalIds,
        recordAllP01Changes: true,
      }) : null;

      const sample100 = replaySample100({
        baseAssessmentFor,
        candAssessmentFor,
        prodRows,
        candRows,
        popMap,
        classificationsMap,
      });

      const integrity = candidateIntegrityCheck(candDb, classificationsMap);

      fs.mkdirSync(OUT_DIR, { recursive: true });
      fs.writeFileSync(path.join(OUT_DIR, "external-vs-production.json"), JSON.stringify(vsProduction, null, 2) + "\n");
      fs.writeFileSync(path.join(OUT_DIR, "external-vs-b5eac26.json"), JSON.stringify(vsB5eac26, null, 2) + "\n");
      if (vs0dfdac4) {
        fs.writeFileSync(path.join(OUT_DIR, "external-vs-0dfdac4.json"), JSON.stringify(vs0dfdac4, null, 2) + "\n");
      }
      fs.writeFileSync(path.join(OUT_DIR, "sample100-replay.json"), JSON.stringify(sample100, null, 2) + "\n");
      fs.writeFileSync(path.join(OUT_DIR, "candidate-hashes.json"), JSON.stringify(integrity, null, 2) + "\n");

      console.log(JSON.stringify({
        integrity: {
          ...integrity,
          externalSupplementApplicationCount: integrity.externalSupplementApplication.length,
        },
        vsProductionXe16StandaloneP01: {
          beforeRec: vsProduction.standaloneGameMetrics.xe16.P0.before.recommended + vsProduction.standaloneGameMetrics.xe16.P1.before.recommended,
          afterRec: vsProduction.standaloneGameMetrics.xe16.P0.after.recommended + vsProduction.standaloneGameMetrics.xe16.P1.after.recommended,
          beforeWorth: vsProduction.standaloneGameMetrics.xe16.P0.before.borderline + vsProduction.standaloneGameMetrics.xe16.P1.before.borderline,
          afterWorth: vsProduction.standaloneGameMetrics.xe16.P0.after.borderline + vsProduction.standaloneGameMetrics.xe16.P1.after.borderline,
          beforeUnk: vsProduction.standaloneGameMetrics.xe16.P0.before.unknown + vsProduction.standaloneGameMetrics.xe16.P1.before.unknown,
          afterUnk: vsProduction.standaloneGameMetrics.xe16.P0.after.unknown + vsProduction.standaloneGameMetrics.xe16.P1.after.unknown,
          unknownToPositive: vsProduction.standaloneGameMetrics.xe16.P0.unknownToPositive + vsProduction.standaloneGameMetrics.xe16.P1.unknownToPositive,
          unknownToNegative: vsProduction.standaloneGameMetrics.xe16.P0.unknownToNegative + vsProduction.standaloneGameMetrics.xe16.P1.unknownToNegative,
          lostPositives: vsProduction.standaloneGameMetrics.xe16.P0.lostPositives + vsProduction.standaloneGameMetrics.xe16.P1.lostPositives,
        },
        vsB5eac26Xe16StandaloneP01: {
          beforeRec: vsB5eac26.standaloneGameMetrics.xe16.P0.before.recommended + vsB5eac26.standaloneGameMetrics.xe16.P1.before.recommended,
          afterRec: vsB5eac26.standaloneGameMetrics.xe16.P0.after.recommended + vsB5eac26.standaloneGameMetrics.xe16.P1.after.recommended,
          beforeWorth: vsB5eac26.standaloneGameMetrics.xe16.P0.before.borderline + vsB5eac26.standaloneGameMetrics.xe16.P1.before.borderline,
          afterWorth: vsB5eac26.standaloneGameMetrics.xe16.P0.after.borderline + vsB5eac26.standaloneGameMetrics.xe16.P1.after.borderline,
          beforeUnk: vsB5eac26.standaloneGameMetrics.xe16.P0.before.unknown + vsB5eac26.standaloneGameMetrics.xe16.P1.before.unknown,
          afterUnk: vsB5eac26.standaloneGameMetrics.xe16.P0.after.unknown + vsB5eac26.standaloneGameMetrics.xe16.P1.after.unknown,
          unknownToPositive: vsB5eac26.standaloneGameMetrics.xe16.P0.unknownToPositive + vsB5eac26.standaloneGameMetrics.xe16.P1.unknownToPositive,
          unknownToNegative: vsB5eac26.standaloneGameMetrics.xe16.P0.unknownToNegative + vsB5eac26.standaloneGameMetrics.xe16.P1.unknownToNegative,
          lostPositives: vsB5eac26.standaloneGameMetrics.xe16.P0.lostPositives + vsB5eac26.standaloneGameMetrics.xe16.P1.lostPositives,
        },
        vs0dfdac4ChangedP01Count: vs0dfdac4 ? vs0dfdac4.changedP01Records.length : null,
        vs0dfdac4ChangedP01Records: vs0dfdac4 ? vs0dfdac4.changedP01Records : null,
        hd4P1BelowToBorderlineVsProd: vsProduction.hd4P1BelowToBorderline,
        hd4P1BelowToBorderlineVsB5: vsB5eac26.hd4P1BelowToBorderline,
        sample100Summary: {
          evaluatedCount: sample100.evaluatedCount,
          missingAppIds: sample100.missingAppIds,
          excludedNonGameCount: sample100.excludedNonGameCount,
          excludedNonGameEntries: sample100.excludedNonGameEntries,
          standaloneEvaluatedCount: sample100.standaloneEvaluatedCount,
          afterVerdictCountsAll: sample100.afterVerdictCountsAll,
          afterVerdictCountsStandalone: sample100.afterVerdictCountsStandalone,
          transitionCountsStandalone: sample100.transitionCountsStandalone,
        },
      }, null, 2));
    } finally {
      prodDb.close();
      prevDb.close();
      if (prevExtDb) prevExtDb.close();
      candDb.close();
      discDb.close();
    }
  } finally {
    fs.rmSync(tmpBase, { recursive: true, force: true });
    fs.rmSync(tmpPrev, { recursive: true, force: true });
    if (tmpPrevExt) fs.rmSync(tmpPrevExt, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
