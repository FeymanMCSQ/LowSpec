// Offline G0 replay. The source transcriptions stay in the original validation
// fixtures. Emit aggregates only, without review text, FPS values or run IDs.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { compareSpecifications, discoveryProfile } from "../../prototype/hardware.mjs";
import { compareHardware } from "../../prototype/performance/model.mjs";
import { decodeTier, scoreTier } from "../../runtime/compatibility.mjs";
import { searchParams } from "../../web/catalogue.mjs";
import { openReleaseDatabase } from "../../web/release-database.mjs";
import { sqliteBinding } from "../../web/sqlite-binding.mjs";
import worker from "../../web/worker.mjs";
import { fileSha, root } from "../release-bundle.mjs";

export function playable(run, threshold) {
  const fields = ["average_fps", "average_fps_gt", "average_fps_lt"].filter(k => run[k] != null);
  assert.equal(fields.length, 1, "Expected exactly one measurement or bound");
  const value = run[fields[0]];
  assert.ok(Number.isFinite(value) && value >= 0);
  if (fields[0] === "average_fps") return value >= threshold;
  if (fields[0] === "average_fps_gt" && value >= threshold) return true;
  if (fields[0] === "average_fps_lt" && value <= threshold) return false;
  throw new Error("Bound does not resolve the threshold");
}

const round = n => Math.round(n * 1e5) / 1e5;
function rate(n, d, intervals) {
  const result = { numerator: n, denominator: d, value: d ? round(n / d) : null };
  if (intervals && d) {
    const z = 1.96;
    const center = n + z * z / 2;
    const width = z * Math.sqrt(n * (1 - n / d) + z * z / 4);
    result.wilson95 = [center - width, center + width].map(x => round(x / (d + z * z)));
  }
  return result;
}

export function summarize(rows, policy, intervals = false) {
  const counts = { tp: 0, tn: 0, fp: 0, fn: 0, abstainPositive: 0, abstainNegative: 0 };
  for (const row of rows) {
    const decision = row[policy];
    assert.ok(["try", "below", "abstain"].includes(decision));
    assert.equal(typeof row.positive, "boolean");
    if (decision === "abstain") counts[row.positive ? "abstainPositive" : "abstainNegative"]++;
    else if (decision === "try") counts[row.positive ? "tp" : "fp"]++;
    else counts[row.positive ? "fn" : "tn"]++;
  }
  const { tp, tn, fp, fn, abstainPositive } = counts;
  return {
    n: rows.length, ...counts,
    precision: rate(tp, tp + fp, intervals),
    recall: rate(tp, tp + fn + abstainPositive, intervals),
    decisionCoverage: rate(tp + fp + fn + tn, rows.length, intervals),
  };
}

export function inputAmbiguity(rows) {
  // Different systems or settings may collapse to a single user-visible input.
  const groups = Object.values(Object.groupBy(rows, row => row.input));
  const mixed = groups.filter(group => group.some(r => r.positive) && group.some(r => !r.positive));
  const positives = rows.filter(r => r.positive).length;
  const ambiguous = mixed.flat().filter(r => r.positive).length;
  return {
    distinctInputs: groups.length, contradictoryInputs: mixed.length,
    observationsInContradictoryInputs: mixed.flat().length,
    maxRecallAtZeroFalsePositives: rate(positives - ambiguous, positives),
  };
}

function baselines(config, row) {
  const profile = discoveryProfile(config, { extended: true });
  const tier = decodeTier(row);
  // Same historical exact-clause scorer and inputs, two different substitutions.
  // The second uses only point comparison with the publisher's named alternative.
  const parity = (kind, actual, target) => {
    const estimate = compareHardware(kind, actual, target, profile,
      { cpuModel: "multi", gpuModel: "compute-bandwidth", extended: true });
    return estimate && { status: estimate.ratio.central >= 1 ? "strong" : "below" };
  };
  const score = compare => {
    const { status } = scoreTier(tier, profile, new Map(), compare);
    if (status === "compatible") return "try";
    return ["incompatible", "estimated_below"].includes(status) ? "below" : "abstain";
  };
  return {
    ramOnly: tier?.ram_mib == null ? "abstain" : profile.ramMiB >= tier.ram_mib ? "try" : "below",
    exactAndSameGroup: score(compareSpecifications),
    twoAxisParity: score(parity),
  };
}

function evaluateWith(db) {
  const env = { DB: sqliteBinding(() => db), READ_ONLY: true };
  const lookup = db.prepare("SELECT * FROM titles WHERE appid = ?");
  return async (appid, { cpu, gpu, ramMiB }, positive) => {
    const query = new URLSearchParams({
      title: appid, cpu, gpu: gpu.model ?? gpu, ram: ramMiB / 1024, modernDirectX: "1", view: "all",
    });
    const config = searchParams(query, {});
    const response = await worker.fetch(new Request(`https://lowspec.test/api/games?${query}`), env);
    assert.equal(response.status, 200);
    const data = await response.json();
    assert.equal(data.scope, "catalogue");
    const result = data.items.find(item => item.appid === appid);
    assert.ok(result, "Fixture AppID was not retrieved");
    assert.notEqual(result.type, "tested", "Review possible leakage from served measurements");
    const negative = ["below", "estimated"].includes(result.type) ? "below" : "abstain";
    return {
      input: JSON.stringify([appid, config.cpu, config.gpu, config.ram, config.modernDirectX]),
      positive, type: result.type, ramState: result.tier.components?.ram.state,
      strict: result.actionable ? "try" : negative,
      inclusive: result.actionable || result.type === "borderline" ? "try" : negative,
      ...baselines(config, lookup.get(appid)),
    };
  };
}

const policies = ["strict", "inclusive", "ramOnly", "exactAndSameGroup", "twoAxisParity"];
const summary = (rows, intervals = false) =>
  Object.fromEntries(policies.map(key => [key, summarize(rows, key, intervals)]));

async function evaluate() {
  const hashes = {};
  async function fixture(path) {
    const text = (await readFile(join(root, path), "utf8")).replaceAll("\r\n", "\n");
    hashes[path] = createHash("sha256").update(text).digest("hex");
    return JSON.parse(text);
  }
  const suite = await fixture("validation/low-end.json");
  const cases = await fixture("validation/recommendation-cases.json");
  const catalogue = "web/releases/catalogue.sqlite";
  hashes[catalogue] = await fileSha(join(root, catalogue));
  const db = await openReleaseDatabase();
  try {
    const { revision, mode } = db.prepare("SELECT revision, mode FROM catalogue").get();
    assert.equal(mode, "cleared");
    const assess = evaluateWith(db);
    const rows = [];
    const seen = new Set();
    const ids = new Set();
    for (const run of suite.measurements) {
      const source = suite.measurement_sources[run.family];
      const key = JSON.stringify([source, run.locator]);
      assert.ok(source && run.locator && run.settings && run.id && suite.profiles[run.profile].configuration_url);
      assert.ok(!seen.has(key) && !ids.has(run.id), "Duplicate measurement");
      seen.add(key);
      ids.add(run.id);
      const row = await assess(run.appid, suite.profiles[run.profile].hardware, playable(run, suite.average_fps_threshold));
      // Fixed fixture strata. Do not let future model coverage redefine the groups.
      const integrated = ["hd4000", "uhd620", "irisxe", "vega8"].includes(run.family);
      assert.ok(integrated || ["gt1030", "gtx1050"].includes(run.family));
      rows.push({ ...row, integrated });
    }
    const direct = [];
    for (const run of suite.documented_controls) {
      assert.ok(["compatible", "incompatible"].includes(run.expected));
      direct.push(await assess(run.appid, run.profile, run.expected === "compatible"));
    }
    const expectations = [];
    for (const run of cases.cases) {
      assert.ok(["try", "below"].includes(run.publisherExpected));
      expectations.push(await assess(run.appid, { ...cases.profile, ramMiB: cases.profile.ram * 1024 },
        run.publisherExpected === "try"));
    }
    const shortfalls = direct.filter((row, index) => {
      const run = suite.documented_controls[index];
      const minimum = suite.publishers[run.appid].minimum_ram_mib;
      return minimum != null && run.profile.ramMiB < minimum;
    });
    return {
      version: "g0-gameplay-v1", snapshot: revision, sha256TextLFOrBinary: hashes,
      scope: "Development replay. Local public Worker, Windows, modernDirectX=1, AppID lookup in All evidence.",
      uncertainty: "Illustrative Wilson intervals assume independent rows. Repeated games and systems violate that assumption.",
      gameplay: {
        thresholdAverageFps: suite.average_fps_threshold,
        distinctGames: new Set(suite.measurements.map(run => run.appid)).size,
        distinctSystems: new Set(suite.measurements.map(run => run.profile)).size,
        servedMeasurementMatches: rows.filter(row => row.type === "tested").length,
        ...inputAmbiguity(rows), all: summary(rows, true),
        integrated: summary(rows.filter(row => row.integrated)),
        discrete: summary(rows.filter(row => !row.integrated)),
      },
      publisherControls: {
        direct: summary(direct),
        mandatoryRamShortfalls: {
          evaluated: shortfalls.length,
          classifiedHardFailure: shortfalls.filter(row => row.type === "below" && row.ramState === "below").length,
          positiveViolations: shortfalls.filter(row => row.inclusive === "try").length,
        },
        recommendationCases: { strict: summarize(expectations, "strict"), inclusive: summarize(expectations, "inclusive") },
      },
    };
  } finally {
    db.close();
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const flag = process.argv[2];
  assert.ok([undefined, "--write", "--check"].includes(flag) && process.argv.length <= 3);
  const path = join(root, "docs/reliability/evidence/gameplay.json");
  const report = await evaluate();
  const json = JSON.stringify(report, null, 2) + "\n";
  if (flag === "--check") {
    assert.deepEqual(report, JSON.parse(await readFile(path, "utf8")));
    console.log("Gameplay replay matches frozen evidence.");
  } else if (flag === "--write") {
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, json);
  } else process.stdout.write(json);
}
