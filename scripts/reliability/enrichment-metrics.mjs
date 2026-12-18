#!/usr/bin/env node
/**
 * Reproducible evaluation, 100-AppID replay, and candidate integrity check
 * for post-MVP popular-game enrichment (Phase 1 & Phase 2).
 *
 * Uses git-archived pre-enrichment code at BASE_COMMIT (3d3d21e) against
 * web/releases/catalogue.sqlite as the frozen baseline comparator, never
 * relying on the modified candidate parser's legacy flag.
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
const PROD_DB = path.join(ROOT, "web/releases/catalogue.sqlite");
const CAND_DB = path.join(ROOT, ".dist/enrichment-candidate/catalogue.sqlite");
const CAND_REQ_DB = path.join(ROOT, ".dist/enrichment-candidate/requirements.sqlite");
const DISC_DB = path.join(ROOT, "data/discovery/921589ebd591759d3b42c295.sqlite");
const OUT_DIR = path.join(ROOT, "docs/reliability/enrichment");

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
    const arr = [
      r.appid, r.source_id, r.cpu, r.gpu, r.ram_mib,
      r.gpu_vram_condition, r.extra_hardware_conditions, r.era,
    ];
    hash.update(JSON.stringify(arr) + "\n", "utf8");
  }
  return hash.digest("hex");
}

function extractFrozenAssessor() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "lowspec-frozen-3d3d21e-"));
  const tarBuf = execFileSync("git", ["archive", "--format=tar", BASE_COMMIT, ...FROZEN_MODULES], {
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
  // Verify exact transition flow for every bucket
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
  const bComps = beforeEval.tier.components;
  const aComps = afterEval.tier.components;
  const detail = [];
  if (!bComps) {
    detail.push("no_requirements");
  } else if (beforeEval.type === afterEval.type) {
    for (const k of ["cpu", "gpu", "ram"]) {
      if (aComps?.[k]?.state === "unknown") detail.push(`${k}:${aComps[k].evidence}`);
    }
    if (afterRow.extra_hardware_conditions) detail.push("extra_hardware_conditions");
    if (!detail.length) detail.push(`${aEv}`);
  } else {
    for (const k of ["cpu", "gpu", "ram"]) {
      if (bComps?.[k]?.state !== aComps?.[k]?.state || bComps?.[k]?.evidence !== aComps?.[k]?.evidence) {
        detail.push(`${k}:${bComps?.[k]?.state ?? "none"}(${bComps?.[k]?.evidence ?? "none"})->${aComps?.[k]?.state ?? "none"}(${aComps?.[k]?.evidence ?? "none"})`);
      }
    }
    if (beforeRow.extra_hardware_conditions !== afterRow.extra_hardware_conditions) {
      detail.push(`extra:${beforeRow.extra_hardware_conditions}->${afterRow.extra_hardware_conditions}`);
    }
    if (!detail.length) detail.push(`${bEv}->${aEv}`);
  }
  return { changedComponent: compStr, reason: detail.join("; ") };
}

function evaluatePhase({ phaseName, baseAssessmentFor, candAssessmentFor, prodRows, afterRows, popMap }) {
  const metrics = {};
  const newlyActionableSets = { P0: new Map(), P1: new Map(), P2: new Map() };
  const sampleExistingChanges = {};
  const hd4P1BelowToBorderline = [];
  const hd4ControlIds = [221680, 233270];
  const hd4ControlDetails = {};

  for (const profile of PROFILES) {
    const evalBefore = baseAssessmentFor(profile);
    const evalAfter = candAssessmentFor(profile);
    metrics[profile.id] = {};
    sampleExistingChanges[profile.id] = { P0: [], P1: [], P2: [] };
    for (const c of COHORTS) {
      metrics[profile.id][c.id] = {
        total: 0,
        before: emptyCounts(),
        after: emptyCounts(),
        unknownTo: emptyCounts(),
        existingChanges: {},
        existingChangedTotal: 0,
      };
    }

    for (const [appid, pRow] of prodRows) {
      const reviews = popMap.get(appid) ?? 0;
      const cohort = cohortFor(reviews);
      if (!cohort) continue;
      const aRow = afterRows.get(appid);
      if (!aRow) throw new Error(`Candidate DB missing AppID ${appid}`);

      const resBefore = evalBefore(pRow);
      const resAfter = evalAfter(aRow);
      const b = bucketOf(resBefore.type);
      const a = bucketOf(resAfter.type);

      const m = metrics[profile.id][cohort];
      m.total += 1;
      m.before[b] += 1;
      m.after[a] += 1;
      if (b === "unknown") {
        m.unknownTo[a] += 1;
        if (a === "recommended" || a === "borderline") {
          const prev = newlyActionableSets[cohort].get(appid) ?? { appid, name: pRow.name, reviews, profiles: {} };
          prev.profiles[profile.id] = a;
          newlyActionableSets[cohort].set(appid, prev);
        }
      } else if (b !== a) {
        const edge = `${b}->${a}`;
        m.existingChanges[edge] = (m.existingChanges[edge] ?? 0) + 1;
        m.existingChangedTotal += 1;
        if (sampleExistingChanges[profile.id][cohort].length < 25) {
          sampleExistingChanges[profile.id][cohort].push({ appid, name: pRow.name, reviews, before: b, after: a });
        }
        if (profile.id === "hd4" && cohort === "P1" && b === "below" && a === "borderline") {
          const diff = summarizeComponentDiff(pRow, aRow, resBefore, resAfter);
          hd4P1BelowToBorderline.push({ appid, name: pRow.name, reviews, before: b, after: a, ...diff });
        }
      }

      if (profile.id === "hd4" && hd4ControlIds.includes(appid)) {
        const diff = summarizeComponentDiff(pRow, aRow, resBefore, resAfter);
        hd4ControlDetails[appid] = {
          appid,
          name: pRow.name,
          reviews,
          before: b,
          beforeEvidence: resBefore.tier.evidence,
          beforeCpu: pRow.cpu,
          after: a,
          afterEvidence: resAfter.tier.evidence,
          afterCpu: aRow.cpu,
          ...diff,
        };
      }
    }

    for (const c of COHORTS) {
      verifyMatrixBalance(`${phaseName}/${profile.id}/${c.id}`, metrics[profile.id][c.id]);
    }
  }

  const newlyActionableCounts = {};
  const topNewlyActionable = {};
  for (const c of COHORTS) {
    const items = [...newlyActionableSets[c.id].values()].sort((x, y) => y.reviews - x.reviews || x.appid - y.appid);
    newlyActionableCounts[c.id] = items.length;
    topNewlyActionable[c.id] = items.slice(0, 20);
  }

  return {
    phase: phaseName,
    baseCommit: BASE_COMMIT,
    candidateDb: phaseName === "Phase 1" ? "web/releases/catalogue.sqlite" : ".dist/enrichment-candidate/catalogue.sqlite",
    catalogueTitles: prodRows.size,
    candidateTitles: afterRows.size,
    profiles: PROFILES,
    metrics,
    newlyActionableCounts,
    topNewlyActionable,
    sampleExistingChanges,
    hd4P1BelowToBorderline,
    hd4ClockControlAudit: hd4ControlDetails,
  };
}

function replaySample100({ baseAssessmentFor, candAssessmentFor, prodRows, candRows, popMap }) {
  const xe16 = PROFILES[0];
  const evalBefore = baseAssessmentFor(xe16);
  const evalAfter = candAssessmentFor(xe16);

  const missingAppIds = [];
  const noRequirementsAppIds = [];
  const entries = [];
  const transitionCounts = {};
  const afterVerdictCounts = emptyCounts();
  const beforeVerdictCounts = emptyCounts();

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
    beforeVerdictCounts[b] += 1;
    afterVerdictCounts[a] += 1;
    const edge = `${b}->${a}`;
    transitionCounts[edge] = (transitionCounts[edge] ?? 0) + 1;

    if (!pRow.source_id && !cRow.source_id) {
      noRequirementsAppIds.push(appid);
    }

    const { changedComponent, reason } = summarizeComponentDiff(pRow, cRow, resBefore, resAfter);
    entries.push({
      appid,
      reviews: popMap.get(appid) ?? 0,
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
    noRequirementsAppIds,
    dlcExclusionsNote: "Zero sample AppIDs are tagged DLC in catalogue preferences; no-requirements entries are listed separately in noRequirementsAppIds and excluded from compatibility recoveries.",
    beforeVerdictCounts,
    afterVerdictCounts,
    transitionCounts,
    entries,
  };
}

function candidateIntegrityCheck(candDb) {
  const quickCheck = candDb.prepare("PRAGMA quick_check").get().quick_check;
  const fkErrors = candDb.prepare("PRAGMA foreign_key_check").all();
  const titleCount = candDb.prepare("SELECT count(*) AS n FROM titles").get().n;
  const discoveryCount = candDb.prepare("SELECT count(*) AS n FROM discovery_titles").get().n;
  const groupCount = candDb.prepare("SELECT count(*) AS n FROM requirement_groups").get().n;
  const genreCardsExist = Boolean(
    candDb.prepare("SELECT 1 FROM sqlite_schema WHERE name='discovery_genre_cards'").get()
  );
  const genreMembersExist = Boolean(
    candDb.prepare("SELECT 1 FROM sqlite_schema WHERE name='discovery_genre_members'").get()
  );
  const genreCardRows = genreCardsExist
    ? candDb.prepare("SELECT count(*) AS n FROM discovery_genre_cards").get().n
    : 0;
  const genreMemberRows = genreMembersExist
    ? candDb.prepare("SELECT count(*) AS n FROM discovery_genre_members").get().n
    : 0;
  const catalogueMeta = candDb.prepare("SELECT revision, mode FROM catalogue WHERE id = 1").get();

  let ramFillCount = null;
  let supersetCount = null;
  let conflictCount = null;
  if (fs.existsSync(CAND_REQ_DB)) {
    const reqDb = new DatabaseSync(CAND_REQ_DB, { readOnly: true });
    try {
      ramFillCount = reqDb.prepare("SELECT count(*) AS n FROM requirement_resolution WHERE reason LIKE 'ram_fill:%'").get().n;
      supersetCount = reqDb.prepare("SELECT count(*) AS n FROM requirement_resolution WHERE reason = 'superset'").get().n;
      conflictCount = reqDb.prepare("SELECT count(*) AS n FROM requirement_resolution WHERE reason = 'conflict'").get().n;
    } finally {
      reqDb.close();
    }
  }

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
    genreCardsExist,
    genreMembersExist,
    genreCardRows,
    genreMemberRows,
    catalogueSha256: sha256File(CAND_DB),
    compatibilitySha256: compatibilitySha256(candDb),
    reconciliation: {
      ramFillCount,
      supersetCount,
      conflictCount,
    },
    approvedReleasesUntouched: approvedReleasesClean,
    passed: (
      quickCheck === "ok"
      && fkErrors.length === 0
      && titleCount === 154152
      && discoveryCount === 154152
      && genreCardsExist
      && genreMembersExist
      && genreCardRows > 0
      && genreMemberRows > 0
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
  const tmpFrozen = extractFrozenAssessor();
  try {
    const { assessmentFor: baseAssessmentFor } = await import(
      pathToFileURL(path.join(tmpFrozen, "prototype/performance/assessment.mjs")).href
    );
    const { assessmentFor: candAssessmentFor } = await import(
      pathToFileURL(path.join(ROOT, "prototype/performance/assessment.mjs")).href
    );

    const prodDb = new DatabaseSync(PROD_DB, { readOnly: true });
    const candDb = new DatabaseSync(CAND_DB, { readOnly: true });
    const discDb = new DatabaseSync(DISC_DB, { readOnly: true });
    try {
      const prodRows = loadRows(prodDb);
      const candRows = loadRows(candDb);
      const popMap = new Map(
        discDb.prepare("SELECT appid, review_count FROM discovery_details").all().map((r) => [r.appid, r.review_count])
      );

      const phase1 = evaluatePhase({
        phaseName: "Phase 1",
        baseAssessmentFor,
        candAssessmentFor,
        prodRows,
        afterRows: prodRows,
        popMap,
      });
      const phase2 = evaluatePhase({
        phaseName: "Phase 1+2",
        baseAssessmentFor,
        candAssessmentFor,
        prodRows,
        afterRows: candRows,
        popMap,
      });
      const sample100 = replaySample100({
        baseAssessmentFor,
        candAssessmentFor,
        prodRows,
        candRows,
        popMap,
      });
      const integrity = candidateIntegrityCheck(candDb);

      fs.mkdirSync(OUT_DIR, { recursive: true });
      fs.writeFileSync(path.join(OUT_DIR, "phase1-metrics.json"), JSON.stringify(phase1, null, 2) + "\n");
      fs.writeFileSync(path.join(OUT_DIR, "phase2-metrics.json"), JSON.stringify(phase2, null, 2) + "\n");
      fs.writeFileSync(path.join(OUT_DIR, "sample100-replay.json"), JSON.stringify(sample100, null, 2) + "\n");
      fs.writeFileSync(path.join(OUT_DIR, "candidate-hashes.json"), JSON.stringify(integrity, null, 2) + "\n");

      console.log(JSON.stringify({
        integrity,
        phase2Xe16P0P1: {
          beforeRec: phase2.metrics.xe16.P0.before.recommended + phase2.metrics.xe16.P1.before.recommended,
          afterRec: phase2.metrics.xe16.P0.after.recommended + phase2.metrics.xe16.P1.after.recommended,
          beforeWorth: phase2.metrics.xe16.P0.before.borderline + phase2.metrics.xe16.P1.before.borderline,
          afterWorth: phase2.metrics.xe16.P0.after.borderline + phase2.metrics.xe16.P1.after.borderline,
          beforeUnk: phase2.metrics.xe16.P0.before.unknown + phase2.metrics.xe16.P1.before.unknown,
          afterUnk: phase2.metrics.xe16.P0.after.unknown + phase2.metrics.xe16.P1.after.unknown,
        },
        hd4P1BelowToBorderline: phase2.hd4P1BelowToBorderline,
        hd4ClockControlAudit: phase2.hd4ClockControlAudit,
        sample100Summary: {
          evaluatedCount: sample100.evaluatedCount,
          missingAppIds: sample100.missingAppIds,
          noRequirementsCount: sample100.noRequirementsAppIds.length,
          beforeVerdictCounts: sample100.beforeVerdictCounts,
          afterVerdictCounts: sample100.afterVerdictCounts,
          transitionCounts: sample100.transitionCounts,
        },
      }, null, 2));
    } finally {
      prodDb.close();
      candDb.close();
      discDb.close();
    }
  } finally {
    fs.rmSync(tmpFrozen, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
