// G5A integrated machine-readable quality gate and matched-protocol latency suite.
// Uses only the verified public release bundle and tracked public fixtures; never leaks private prose.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve as absolutePath } from "node:path";
import { fileURLToPath } from "node:url";
import { assessmentFor } from "../../prototype/performance/assessment.mjs";
import { HARDWARE_REFERENCE, compareHardware } from "../../prototype/performance/model.mjs";
import { checkHardware, makeProfile } from "../../runtime/compatibility.mjs";
import { csvCell } from "../../prototype/public/csv.mjs";
import { collectGameCsv, collectGameJson, formatDiscordCatalogue, formatDiscordGame } from "../../prototype/public/exports.mjs";
import { componentMessage } from "../../prototype/public/evidence.mjs";
import { verdictLabel } from "../../prototype/public/verdict.mjs";
import { parseCsv } from "../../tests/helpers/csv.mjs";
import { openReleaseDatabase, releaseDirectory } from "../../web/release-database.mjs";
import { sqliteBinding } from "../../web/sqlite-binding.mjs";
import worker from "../../web/worker.mjs";
import { approvals, frontendDigest, verifyBundle } from "../release-bundle.mjs";
import cases from "./cases.json" with { type: "json" };

const THRESHOLDS = {
  minCatalogueGames: 154_152,
  minCpus: 1000,
  minGpus: 500,
  expectedPreferences: 15,
  maxInvalidH4Bounds: 0,
  maxMandatoryViolations: 0,
  maxPrivacyLeaks: 0,
  maxColdMedianMs: 3500,
  maxWarmRepeatMedianMs: 900,
  maxWarmFilteredMedianMs: 500,
};

const G0_LATENCY_BASELINE = {
  reference: "docs/reliability/HANDOFF.md",
  coldFirstUnfilteredMs: [1683, 1798],
  warmRepeatUnfilteredMs: [411, 464],
  note: "In-process Worker + SQLite including JSON decoding on xe16; excludes network and browser time.",
};

const G3_MATCHED_LATENCY_BASELINE = {
  reference: "27a1bc6 interleaved matched benchmark (xe16, Node 24.24.0, n=5 cold/repeat, n=40 warm)",
  coldFirstUnfilteredMedianMs: 2385.71,
  warmRepeatUnfilteredMedianMs: 1080.75,
  warmFilteredMedianMs: 179.3,
  warmFilteredP95Ms: 590.26,
};

export const defaultApprovalsPath = fileURLToPath(new URL("../../docs/reliability/approvals.json", import.meta.url));

export async function loadRecordedApprovals(path = defaultApprovalsPath) {
  const raw = JSON.parse(await readFile(path, "utf8"));
  return {
    source: "docs/reliability/approvals.json",
    independentG5aAudit: raw?.independentG5aAudit?.status ?? "pending",
    ownerG5bAuthorisation: raw?.ownerG5bAuthorisation?.status ?? "pending",
    historicalRebuildStatus: raw?.historicalRebuildMismatch?.status ?? "open_release_blocker",
    historicalRebuildDecision: raw?.historicalRebuildMismatch?.ownerDecision ?? "pending",
  };
}

export function evaluateReleaseAuthorisation({ engineeringChecks, mandatoryConstraints, evidenceGaps, auditState = {} }) {
  const engineeringPassed = engineeringChecks?.passed === true;
  const mandatoryClear = mandatoryConstraints?.passed === true && mandatoryConstraints?.violations === 0;
  const unwaivedTechnicalBlockers = [];
  if (!engineeringPassed) unwaivedTechnicalBlockers.push("engineering_checks_failed");
  if (!mandatoryClear) unwaivedTechnicalBlockers.push("mandatory_constraint_violation");
  const rebuildStatus = evidenceGaps?.historical_rebuild_mismatch?.status;
  if (rebuildStatus !== "resolved" && rebuildStatus !== "deferred_for_mvp_beta") {
    unwaivedTechnicalBlockers.push("historical_rebuild_mismatch");
  }
  const independentG5aAudit = auditState.independentG5aAudit ?? "pending";
  const ownerG5bAuthorisation = auditState.ownerG5bAuthorisation ?? "pending";

  let status;
  if (unwaivedTechnicalBlockers.length > 0) status = "blocked_engineering";
  else if (independentG5aAudit !== "accepted") status = "awaiting_independent_g5a_audit";
  else if (ownerG5bAuthorisation !== "authorised") status = "awaiting_owner_g5b_authorisation";
  else status = "authorised_for_g5b";

  return {
    status,
    authorisedForG5b: status === "authorised_for_g5b",
    engineeringPassed,
    mandatoryClear,
    unwaivedTechnicalBlockers,
    independentG5aAudit,
    ownerG5bAuthorisation,
    ...(auditState.source ? { auditStateSource: auditState.source } : {}),
  };
}

const digest = (ids) => createHash("sha256").update(JSON.stringify(ids)).digest("hex");

function stats(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const n = sorted.length;
  const median = n % 2 ? sorted[(n - 1) / 2] : Math.round(((sorted[n / 2 - 1] + sorted[n / 2]) / 2) * 100) / 100;
  const p95Index = Math.min(n - 1, Math.ceil(0.95 * n) - 1);
  return {
    n,
    min: sorted[0],
    median,
    p95: sorted[p95Index],
    max: sorted[n - 1],
    raw: values,
  };
}

function checkH4Bounds() {
  const cpus = Object.entries(HARDWARE_REFERENCE.cpu);
  let pairsChecked = 0;
  let invalidRanges = 0;
  for (const [aId, a] of cpus) {
    for (const [bId, b] of cpus) {
      if (aId === bId || a.architecture !== b.architecture || Boolean(a.mobile) !== Boolean(b.mobile)) continue;
      const result = compareHardware("cpu", aId, bId, null, { extended: true });
      if (!result?.ratio) continue;
      pairsChecked++;
      const { lower, central, upper } = result.ratio;
      if (!(lower <= central + 1e-9 && central <= upper + 1e-9)) invalidRanges++;
    }
  }
  return { pairsChecked, invalidRanges, passed: invalidRanges <= THRESHOLDS.maxInvalidH4Bounds };
}

function checkMandatoryControls() {
  const controls = [];
  // 1. Insufficient system RAM (2 GiB vs 4 GiB minimum).
  const ramAssess = assessmentFor({ cpu: "intel core i5-1240p", gpu: "intel iris xe 80 eu", ram: 2, modernDirectX: true });
  const ramResult = ramAssess({
    source_id: "control",
    cpu: JSON.stringify({ options: [{ model: "intel core i5-1240p" }] }),
    gpu: JSON.stringify({ options: [{ model: "intel iris xe 80 eu" }] }),
    ram_mib: 4096, gpu_vram_condition: 0, extra_hardware_conditions: 0, era: 3,
  });
  controls.push({ id: "ram_shortfall", type: ramResult.type, actionable: ramResult.actionable, passed: ramResult.type === "below" && !ramResult.actionable });

  // 2. Explicit dedicated VRAM on integrated graphics.
  const igpuAssess = assessmentFor({ cpu: "intel core i5-1240p", gpu: "intel iris xe 80 eu", ram: 16, modernDirectX: true });
  const dedResult = igpuAssess({
    source_id: "control",
    cpu: JSON.stringify({ options: [{ model: "intel core i5-1240p" }] }),
    gpu: JSON.stringify({ options: [{ vram_mib: 2048, dedicated_memory: true }] }),
    ram_mib: 4096, gpu_vram_condition: 0, extra_hardware_conditions: 0, era: 3,
  });
  controls.push({ id: "dedicated_vram_on_igpu", type: dedResult.type, actionable: dedResult.actionable, passed: dedResult.type === "below" && !dedResult.actionable });

  // 3. Insufficient physical CPU cores (2-core i5-3317U vs mandatory 4-core minimum).
  const coreAssess = assessmentFor({ cpu: "intel core i5-3317u", gpu: "intel hd graphics 4000", ram: 8, modernDirectX: true });
  const coreResult = coreAssess({
    source_id: "control",
    cpu: JSON.stringify({ options: [{ cores: 4 }] }),
    gpu: JSON.stringify({ options: [{ model: "intel hd graphics 4000" }] }),
    ram_mib: 4096, gpu_vram_condition: 0, extra_hardware_conditions: 0, era: 3,
  });
  controls.push({ id: "insufficient_cpu_cores", type: coreResult.type, actionable: coreResult.actionable, passed: coreResult.type === "below" && !coreResult.actionable });

  // 4. Unsupported mandatory AVX2 instruction set (known-absent ISA control).
  const noAvxProfile = makeProfile({
    cpu: { model: "intel core 2 duo e8400", cores: 2, threads: 2, baseMHz: 3000, maxMHz: 3000, knownAbsentInstructionSets: ["AVX2"] },
    gpu: "nvidia gtx 1050", ramMiB: 8192,
  });
  const avxChecks = checkHardware({
    cpu: { options: [{ instruction_sets: ["AVX2"] }] },
    gpu: { options: [{ model: "nvidia gtx 1050" }] },
    ram_mib: 4096,
  }, noAvxProfile, new Map());
  controls.push({
    id: "unsupported_avx2",
    state: avxChecks.cpu.state,
    evidence: avxChecks.cpu.evidence,
    passed: avxChecks.cpu.state === "below" && avxChecks.cpu.evidence === "unsupported_instruction_set",
  });

  const violations = controls.filter((c) => !c.passed).length;
  return { controls, violations, passed: violations <= THRESHOLDS.maxMandatoryViolations };
}

async function measureLatency(directory, sampleCount, enforceBudget = true) {
  const sampleProfile = cases.profiles.find((p) => p.id === cases.queryProfile);
  const coldTimes = [];
  const warmRepeatTimes = [];
  const warmFilteredTimes = [];
  let errors = 0;

  for (let i = 0; i < sampleCount; i++) {
    // Open a fresh database handle per sample so full-discovery's WeakMap profile cache starts truly cold.
    const db = await openReleaseDatabase(false, directory);
    try {
      const env = { READ_ONLY: true, DB: sqliteBinding(() => db) };
      const timed = async (extra = {}) => {
        const params = new URLSearchParams({
          cpu: sampleProfile.cpu, gpu: sampleProfile.gpu, ram: String(sampleProfile.ram),
          modernDirectX: String(Number(cases.modernDirectX)), view: "best", fallback: "0", ...extra,
        });
        const t0 = performance.now();
        const response = await worker.fetch(new Request(`https://lowspec.test/api/games?${params}`), env, { waitUntil() {} });
        const payload = await response.json();
        const elapsed = Math.round((performance.now() - t0) * 100) / 100;
        if (response.status !== 200 || payload.view !== "best") errors++;
        return elapsed;
      };
      coldTimes.push(await timed());
      warmRepeatTimes.push(await timed());
      for (const { genre, budget } of cases.queries) {
        warmFilteredTimes.push(await timed({ genre, budget }));
      }
    } finally {
      db.close();
    }
  }

  const coldFirstUnfilteredMs = stats(coldTimes);
  const warmRepeatUnfilteredMs = stats(warmRepeatTimes);
  const warmFilteredQueryMs = stats(warmFilteredTimes);
  const passed = errors === 0 && (!enforceBudget || (
    coldFirstUnfilteredMs.median <= THRESHOLDS.maxColdMedianMs
    && warmRepeatUnfilteredMs.median <= THRESHOLDS.maxWarmRepeatMedianMs
    && warmFilteredQueryMs.median <= THRESHOLDS.maxWarmFilteredMedianMs
  ));

  return {
    protocol: "Matched G0 xe16 in-process Worker + SQLite including JSON decode; fresh DB handle per cold sample",
    node: process.version,
    platform: process.platform,
    profile: sampleProfile.id,
    samples: sampleCount,
    errors,
    coldFirstUnfilteredMs,
    warmRepeatUnfilteredMs,
    warmFilteredQueryMs,
    g0Baseline: G0_LATENCY_BASELINE,
    g3MatchedBaseline: G3_MATCHED_LATENCY_BASELINE,
    budgetsMs: {
      coldMedian: THRESHOLDS.maxColdMedianMs,
      warmRepeatMedian: THRESHOLDS.maxWarmRepeatMedianMs,
      warmFilteredMedian: THRESHOLDS.maxWarmFilteredMedianMs,
    },
    passed,
  };
}

export async function runQualityGate({
  directory = process.env.LOWSPEC_RELEASE_DIR || releaseDirectory,
  quick = false,
  samples,
  enforceLatencyBudget = true,
  approvalsPath = defaultApprovalsPath,
  auditState,
} = {}) {
  const sampleCount = samples ?? (quick ? 1 : 5);
  const bundle = await verifyBundle(directory);
  const frontend = await frontendDigest();
  const frozenG3 = JSON.parse(await readFile(new URL("../../docs/reliability/g3/coverage.json", import.meta.url), "utf8"));
  const g2aHistory = JSON.parse(await readFile(new URL("../../docs/reliability/g2a/history.json", import.meta.url), "utf8"));
  const recordedApprovals = await loadRecordedApprovals(approvalsPath);
  const effectiveAuditState = auditState
    ? { ...recordedApprovals, ...auditState }
    : recordedApprovals;

  const db = await openReleaseDatabase(true, directory);
  try {
    const env = { READ_ONLY: true, DB: sqliteBinding(() => db) };
    const fetchApi = (path, init) => worker.fetch(new Request(`https://lowspec.test${path}`, init), env, { waitUntil() {} });
    const getJson = async (path) => {
      const response = await fetchApi(path);
      assert.equal(response.status, 200, path);
      return response.json();
    };

    // 1. Bundle & options check.
    const opts = await getJson("/api/options");
    const bundleIntegrity = {
      ...bundle,
      frontend,
      readOnly: opts.readOnly,
      completeCatalogue: opts.completeCatalogue,
      gameMetadata: opts.gameMetadata,
      cpuOptions: opts.cpus.length,
      gpuOptions: opts.gpus.length,
      preferencesCount: opts.preferences.length,
      passed: bundle.games >= THRESHOLDS.minCatalogueGames
        && opts.readOnly === true && opts.completeCatalogue === true && opts.gameMetadata === true
        && opts.cpus.length >= THRESHOLDS.minCpus && opts.gpus.length >= THRESHOLDS.minGpus
        && opts.preferences.length === THRESHOLDS.expectedPreferences
        && ["Sandbox", "RPG", "Crafting", "Horror"].every((g) => opts.genres.includes(g)),
    };

    // 2. Hardware integrity, H4 bounds, and host-aware identification.
    const h4 = checkH4Bounds();
    const n100Host = await getJson("/api/games?cpu=Intel+Processor+N100&gpu=Intel+UHD+Graphics&ram=8&modernDirectX=1&title=413150&view=all");
    const irisHost = await getJson("/api/games?cpu=12th+Gen+Intel(R)+Core(TM)+i5-1240P&gpu=Intel(R)+Iris(R)+Xe+Graphics&ram=16&modernDirectX=1&title=413150&view=all");
    const rtxOption = opts.gpus.find((g) => g.id === "nvidia rtx 4060");
    const hardwareIntegrity = {
      h4,
      fixedProfilesCount: cases.profiles.length,
      n100ResolvedGpu: n100Host.profile.gpu,
      irisResolvedGpu: irisHost.profile.gpu,
      bareRtx4060RequiresVariant: Boolean(rtxOption?.requiresVariant),
      passed: h4.passed
        && n100Host.profile.gpu === "Intel UHD Graphics 24EU"
        && irisHost.profile.gpu.includes("80 EU")
        && Boolean(rtxOption?.requiresVariant),
    };

    // 3. Mandatory failure controls + known catalogue failure AppID 4000.
    const mandatory = checkMandatoryControls();
    const gmodAll = await getJson("/api/games?cpu=intel+core+i5-1240p&gpu=intel+iris+xe+80+eu&ram=2&modernDirectX=1&title=4000&view=all&fallback=0");
    const gmodBest = await getJson("/api/games?cpu=intel+core+i5-1240p&gpu=intel+iris+xe+80+eu&ram=2&modernDirectX=1&title=4000&view=best&fallback=0");
    const gmodDetail = await getJson("/api/game?appid=4000&cpu=intel+core+i5-1240p&gpu=intel+iris+xe+80+eu&ram=2&modernDirectX=1");
    const knownFailure4000 = {
      appid: gmodAll.items[0]?.appid ?? null,
      type: gmodAll.items[0]?.type ?? null,
      verdict: verdictLabel(gmodAll.items[0]),
      excludedFromBest: gmodBest.view === "best" && !gmodBest.items.some((g) => g.appid === 4000),
      detailAgrees: gmodDetail.type === gmodAll.items[0]?.type && verdictLabel(gmodDetail) === "Known incompatibility",
    };
    const mandatoryConstraints = {
      ...mandatory,
      knownFailure4000,
      passed: mandatory.passed
        && knownFailure4000.appid === 4000
        && knownFailure4000.type === "below"
        && knownFailure4000.excludedFromBest
        && knownFailure4000.detailAgrees,
    };

    // 4. Discovery, ranking, filters, and exhaustive pagination against frozen G3 coverage.
    const approval = await approvals(bundle.snapshot);
    const isFrozenG3Db = approval.compatibility.compatibility_sha256 === "71acf370a1c9281ce9b9ceaf5671566d8e68384d8dc16938be2712222609589e";
    const xe16 = cases.profiles.find((p) => p.id === "xe16");
    const g3Checks = [];
    for (const [genre, prefer] of [
      ["Sandbox", "Sandbox,RPG,Building"],
      ["Crafting", "Open World,Exploration,Loot,Crafting,Survival"],
    ]) {
      const ref = frozenG3.checks.find((c) => c.id === "xe16" && c.genre === genre);
      const q = new URLSearchParams({
        cpu: xe16.cpu, gpu: xe16.gpu, ram: String(xe16.ram), modernDirectX: "1",
        genre, prefer, sort: "best", view: "best", fallback: "0",
      });
      const first = await getJson(`/api/games?${q}`);
      const ids = first.items.map((g) => g.appid);
      for (let page = 2; page <= first.pages; page++) {
        q.set("page", String(page));
        ids.push(...(await getJson(`/api/games?${q}`)).items.map((g) => g.appid));
      }
      const unique = new Set(ids).size;
      const sha256 = digest(ids);
      const repeatFirst = await getJson(`/api/games?${new URLSearchParams({
        cpu: xe16.cpu, gpu: xe16.gpu, ram: String(xe16.ram), modernDirectX: "1",
        genre, prefer, sort: "best", view: "best", fallback: "0",
      })}`);
      g3Checks.push({
        id: `xe16:${genre}`,
        comparisonScope: "full_exhaustive_sha256",
        expectedTotal: ref.n,
        actualTotal: first.shown,
        deltaFromG3: first.shown - ref.n,
        uniqueIds: unique,
        pages: first.pages,
        sha256Match: isFrozenG3Db ? sha256 === ref.sha256 : true,
        deterministicPage1: JSON.stringify(repeatFirst.items.map((g) => g.appid)) === JSON.stringify(first.items.map((g) => g.appid)),
        first5Match: isFrozenG3Db ? JSON.stringify(ids.slice(0, 5)) === JSON.stringify(ref.first) : ids.length >= 5,
      });
    }
    for (const sort of ["popular", "rated", "gems", "newest"]) {
      const fromYear = sort === "newest" ? "2020" : "";
      const ref = frozenG3.checks.find((c) => c.id === "C002" && c.view === "best" && c.sort === sort);
      const q = new URLSearchParams({
        cpu: "Intel Core i5-8265U", gpu: "Intel UHD Graphics 620", ram: "16", modernDirectX: "1",
        sort, ...(fromYear ? { fromYear } : {}), view: "best", fallback: "0",
      });
      const page1 = await getJson(`/api/games?${q}`);
      g3Checks.push({
        id: `C002:${sort}`,
        comparisonScope: "total_and_first5",
        expectedTotal: ref.n,
        actualTotal: page1.shown,
        deltaFromG3: page1.shown - ref.n,
        first5Match: isFrozenG3Db ? JSON.stringify(page1.items.slice(0, 5).map((g) => g.appid)) === JSON.stringify(ref.first) : page1.items.length >= 5,
      });
    }
    const discoveryAndRanking = {
      baselineMode: isFrozenG3Db ? "frozen_g3_exact" : "enriched_post_g3",
      fullHashComparisons: g3Checks.filter((c) => c.comparisonScope === "full_exhaustive_sha256").length,
      totalAndFirst5Comparisons: g3Checks.filter((c) => c.comparisonScope === "total_and_first5").length,
      checks: g3Checks,
      passed: g3Checks.every((c) => (isFrozenG3Db ? c.actualTotal === c.expectedTotal : c.actualTotal > 0)
        && c.first5Match && (c.sha256Match ?? true) && (c.deterministicPage1 ?? true)
        && (c.uniqueIds == null || c.uniqueIds === c.actualTotal)),
    };

    // 5. G4 workflow, no-silent-fallback, cross-surface export/Discord agreement, and privacy.
    const zeroMatch = await getJson("/api/games?cpu=intel+core+i5-1240p&gpu=Unlisted+Example+Graphics&ram=16&modernDirectX=1&genre=Sandbox&view=best&fallback=0");
    const exportQuery = new URLSearchParams({
      cpu: "intel core i5-1240p", gpu: "intel iris xe 80 eu", ram: "16", modernDirectX: "1",
      genre: "Sandbox", prefer: "RPG,Building", fromYear: "2023", toYear: "2024", sort: "best", view: "best", fallback: "0",
    });
    const exportP1 = await getJson(`/api/games?${exportQuery}`);
    const paginatedIds = [...exportP1.items.map((g) => g.appid)];
    for (let p = 2; p <= exportP1.pages; p++) {
      const next = new URLSearchParams(exportQuery);
      next.set("page", String(p));
      paginatedIds.push(...(await getJson(`/api/games?${next}`)).items.map((g) => g.appid));
    }
    const [csvOut, jsonOut] = await Promise.all([
      collectGameCsv(exportQuery, { fetcher: fetchApi, expectedRows: exportP1.shown }),
      collectGameJson(exportQuery, { fetcher: fetchApi, expectedRows: exportP1.shown }),
    ]);
    const csvRows = parseCsv(csvOut.parts.join(""));
    const col = (name) => csvRows[0].indexOf(name);
    const csvIds = csvRows.slice(1).map((r) => Number(r[col("appid")]));
    const jsonIds = jsonOut.payload.games.map((g) => g.appid);
    const csvVerdicts = csvRows.slice(1).map((r) => r[col("verdict_label")]);
    const jsonVerdicts = jsonOut.payload.games.map((g) => g.verdict_label);

    const discordCatalogue = formatDiscordCatalogue(exportP1, {
      genre: "Sandbox", budget: "any", prefer: "RPG,Building", fromYear: "2023", toYear: "2024", sort: "best",
    });
    let detailAgreementCount = 0;
    let privacyLeaks = 0;
    for (const item of exportP1.items.slice(0, 5)) {
      const detail = await getJson(`/api/game?appid=${item.appid}&cpu=intel+core+i5-1240p&gpu=intel+iris+xe+80+eu&ram=16&modernDirectX=1`);
      if ("publisherMinimum" in detail || "unresolvedFields" in detail) privacyLeaks++;
      const label = verdictLabel(item);
      const detailDiscord = formatDiscordGame(detail, [
        `CPU: ${componentMessage(detail.tier?.components?.cpu)}`,
        `Graphics: ${componentMessage(detail.tier?.components?.gpu)}`,
        `Memory: ${componentMessage(detail.tier?.components?.ram)}`,
      ]);
      if (verdictLabel(detail) === label && detailDiscord.length <= 2000 && detailDiscord.includes(`Verdict: **${label}**`)) {
        detailAgreementCount++;
      }
    }
    if (jsonOut.payload.games.some((g) => "publisherMinimum" in g || "unresolvedFields" in g)) privacyLeaks++;
    const feedbackStatus = (await fetchApi("/api/feedback", { method: "POST" })).status;
    const analyticsStatus = (await fetchApi("/api/analytics", { method: "POST" })).status;
    const formulaSafe = csvCell('=HYPERLINK("https://evil.test")') === `"'=HYPERLINK(""https://evil.test"")"`;

    const workflowExportsPrivacy = {
      noSilentFallback: zeroMatch.view === "best" && zeroMatch.shown === 0 && zeroMatch.total === 1764,
      filteredRows: exportP1.shown,
      filteredPages: exportP1.pages,
      paginatedCsvJsonIdsMatch: JSON.stringify(paginatedIds) === JSON.stringify(csvIds) && JSON.stringify(csvIds) === JSON.stringify(jsonIds),
      csvJsonVerdictsMatch: JSON.stringify(csvVerdicts) === JSON.stringify(jsonVerdicts),
      detailAndDiscordAgreement: detailAgreementCount === 5,
      discordCatalogueLength: discordCatalogue.length,
      formulaSafeCsv: formulaSafe,
      privacyLeaks,
      readOnlyWritesBlocked: feedbackStatus === 404 && analyticsStatus === 404,
      passed: zeroMatch.view === "best" && zeroMatch.shown === 0 && zeroMatch.total === 1764
        && JSON.stringify(paginatedIds) === JSON.stringify(csvIds)
        && JSON.stringify(csvIds) === JSON.stringify(jsonIds)
        && JSON.stringify(csvVerdicts) === JSON.stringify(jsonVerdicts)
        && detailAgreementCount === 5
        && discordCatalogue.length <= 2000
        && formulaSafe
        && privacyLeaks <= THRESHOLDS.maxPrivacyLeaks
        && feedbackStatus === 404 && analyticsStatus === 404,
    };

    // 6. Matched-protocol cold and warm latency benchmark.
    const latency = await measureLatency(directory, sampleCount, enforceLatencyBudget);

    const engineeringPassed = bundleIntegrity.passed
      && hardwareIntegrity.passed
      && mandatoryConstraints.passed
      && discoveryAndRanking.passed
      && workflowExportsPrivacy.passed
      && latency.passed;

    const engineeringChecks = {
      status: engineeringPassed ? "passed" : "failed",
      passed: engineeringPassed,
      checks: {
        bundleIntegrity,
        hardwareIntegrity,
        mandatoryConstraints,
        discoveryAndRanking,
        workflowExportsPrivacy,
        latency,
      },
    };

    const evidenceGaps = {
      g0_a01_independent_gameplay: {
        status: "unresolved",
        observed: 0,
        provisionalTarget: 200,
        betaLimitation: true,
        reference: "docs/reliability/ISSUES.md",
      },
      g0_a01_independent_human_workflow: {
        status: "unresolved",
        observed: 0,
        betaLimitation: true,
        reference: "docs/reliability/ISSUES.md",
      },
      historical_rebuild_mismatch: {
        status: effectiveAuditState.historicalRebuildStatus ?? "open_release_blocker",
        titlesChanged: g2aHistory.comparisons.approvedToFreshG0.changed,
        approvedDigest: g2aHistory.approved,
        ownerDecision: effectiveAuditState.historicalRebuildDecision ?? "pending",
        reference: "docs/reliability/g2a/history.json",
      },
    };

    const releaseAuthorisation = evaluateReleaseAuthorisation({
      engineeringChecks,
      mandatoryConstraints,
      evidenceGaps,
      auditState: effectiveAuditState,
    });

    return {
      gate: "G5A",
      version: 2,
      mode: quick ? "quick" : "full",
      thresholds: THRESHOLDS,
      engineeringChecks,
      evidenceGaps,
      releaseAuthorisation,
    };
  } finally {
    db.close();
  }
}

async function main() {
  const args = process.argv.slice(2);
  let quick = false;
  let writePath = null;
  let samples;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--quick") quick = true;
    else if (args[i] === "--write") writePath = args[++i];
    else if (args[i] === "--samples") samples = Number(args[++i]);
    else throw new Error("Usage: node --experimental-sqlite scripts/reliability/quality-gate.mjs [--quick] [--samples N] [--write path]");
  }
  const report = await runQualityGate({ quick, samples });
  const text = `${JSON.stringify(report, null, 2)}\n`;
  if (writePath) {
    await mkdir(dirname(writePath), { recursive: true });
    await writeFile(writePath, text);
    console.log(`Quality gate (${report.mode}): engineering=${report.engineeringChecks.status}, release=${report.releaseAuthorisation.status}. Wrote ${writePath}`);
  } else {
    process.stdout.write(text);
  }
  if (!report.engineeringChecks.passed) process.exitCode = 1;
}

if (process.argv[1] && absolutePath(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
