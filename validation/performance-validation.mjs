import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

import { classify } from "../prototype/discovery.mjs";
import { compareSpecifications, discoveryProfile } from "../prototype/hardware.mjs";
import { compareHardware, HARDWARE_REFERENCE, MODEL_VERSION, modelComparator } from "../prototype/performance/model.mjs";
import { BENCHMARKS, GAME_TIERS } from "../runtime/catalogue.mjs";
import { decodeTier, indexBenchmarks, makeProfile } from "../runtime/compatibility.mjs";

const read = (name) => JSON.parse(readFileSync(new URL(name, import.meta.url), "utf8"));
const fixture = read("./low-end.json");
const gpuHoldout = read("./gpu-performance-holdout.json");
const [snapshot] = process.argv.slice(2);
if (!snapshot) throw new Error("Provide a local catalogue SQLite path");
const db = new DatabaseSync(snapshot, { readOnly: true });
const rawBenchmarks = db.prepare(BENCHMARKS).all();
const rendering = indexBenchmarks(rawBenchmarks);
const safe = (x, y) => y ? x / y : null;
const mean = (values) => safe(values.reduce((a, v) => a + v, 0), values.length);

function rank(values) {
  const ordered = [...values].sort((a, b) => a - b);
  return values.map((value) => (ordered.indexOf(value) + ordered.lastIndexOf(value)) / 2);
}
function spearman(x, y) {
  const a = rank(x);
  const b = rank(y);
  const ax = mean(a);
  const bx = mean(b);
  const denom = Math.hypot(...a.map((value) => value - ax)) * Math.hypot(...b.map((value) => value - bx));
  return safe(a.reduce((total, value, idx) => total + (value - ax) * (b[idx] - bx), 0), denom);
}
function pairStats(records) {
  const present = records.filter((row) => row.prediction);
  const correct = (row) => Math.sign(Math.log(row.prediction.ratio.central)) === Math.sign(Math.log(row.measured));
  const decisive = present.filter((row) => row.prediction.status !== "borderline");
  return {
    pairs: records.length, numericCoverage: safe(present.length, records.length),
    intervalDecisionCoverage: safe(decisive.length, records.length),
    pairwiseRankingAccuracy: mean(present.map((row) => Number(correct(row)))),
    decisiveRankingAccuracy: mean(decisive.map((row) => Number((row.prediction.status === "strong") === (row.measured >= 1)))),
    meanAbsoluteRelativeError: mean(present.map((row) => Math.abs(row.prediction.ratio.central / row.measured - 1))),
    medianAbsoluteLogError: median(present.map((row) => Math.abs(Math.log(row.prediction.ratio.central / row.measured)))),
    intervalContainment: mean(present.map((row) =>
      Number(row.measured >= row.prediction.ratio.lower && row.measured <= row.prediction.ratio.upper))),
  };
}
function median(values) {
  if (!values.length) return null;
  values.sort((a, b) => a - b);
  return (values[Math.floor(values.length / 2)] + values[Math.floor((values.length - 1) / 2)]) / 2;
}

function rankAndCompare(values, predict) {
  const entries = Object.entries(values);
  const records = entries.flatMap(([a, fa], idx) => entries.slice(idx + 1).map(([b, fb]) => ({
    a, b, measured: fa / fb, prediction: predict(a, b),
  })));
  const index = Object.fromEntries(entries.map(([model], idx) => [model,
    entries.map(([other], j) => (idx === j ? 1 : predict(model, other)?.ratio.central ?? 0))]));
  const points = entries
    .filter(([model]) => index[model].every((value) => value > 0))
    .map(([model, fps]) => [Math.exp(mean(index[model].map(Math.log))), fps]);
  return { records, spearman: points.length >= 3 ? spearman(points.map(([score]) => score), points.map(([, fps]) => fps)) : null };
}

function gpuEvaluation(options) {
  const cases = gpuHoldout.cohorts.map((cohort) => {
    const prediction = (a, b) => options ? compareHardware("gpu", a, b, null, options) : null;
    const { records, spearman } = rankAndCompare(cohort.fps, prediction);
    return { title: cohort.title, source: cohort.source, chart: cohort.chart,
      ...pairStats(records), spearman, records };
  });
  return { ...pairStats(cases.flatMap((cohort) => cohort.records)),
    macroSpearman: mean(cases.map((cohort) => cohort.spearman).filter((value) => value != null)),
    cohorts: cases.map(({ records, ...row }) => row) };
}

function cpuEvaluation(options) {
  const cpu = HARDWARE_REFERENCE.cpu;
  const observations = Object.fromEntries(Object.entries(cpu).filter(([, part]) =>
    part.measured.integerThroughput?.split === "heldout").map(([model, part]) =>
    [model, part.measured.integerThroughput.value]));
  if (!options) {
    const baseline = rankAndCompare(observations, () => null);
    const decisions = baseline.records.filter(({ a, b }) =>
      compareSpecifications("cpu", a, b) || compareSpecifications("cpu", b, a));
    return { ...pairStats(baseline.records), categoricalDecisionCoverage: safe(decisions.length, baseline.records.length) };
  }
  const result = rankAndCompare(observations, (a, b) => compareHardware("cpu", a, b, null, options));
  return { ...pairStats(result.records), spearman: result.spearman, models: Object.keys(observations) };
}

function userProfile(input, baseline) {
  const plain = makeProfile(input);
  if (baseline) return plain;
  const enriched = discoveryProfile({ cpu: plain.cpu, gpu: plain.gpus[0], ram: plain.ramMiB / 1024 });
  return { ...enriched, runtimeApis: plain.runtimeApis, memoryChannels: plain.memoryChannels,
    gpuAdapters: plain.gpuAdapters.map((adapter) => ({ ...enriched.gpuAdapters[0], ...adapter,
      vram_mib: adapter.vram_mib ?? enriched.gpuAdapters[0].vram_mib,
      feature_level: adapter.feature_level ?? enriched.gpuAdapters[0].feature_level })) };
}

function prediction(game, input, options) {
  const profile = userProfile(input, !options);
  const requirements = decodeTier(db.prepare(GAME_TIERS).all(game, "windows").find(({ tier }) => tier === "minimum"));
  const result = classify({ requirements }, profile, rendering, [],
    options ? modelComparator(profile, options) : compareSpecifications);
  const verdict = result.actionable ? "compatible"
    : ["hard_failure", "below_estimated"].includes(result.classification) ? "incompatible" : "unknown";
  return { verdict, classification: result.classification,
    components: Object.fromEntries(Object.entries(result.tier.components ?? {}).map(([key, value]) => [key, value.evidence])) };
}

function outcomes(cases, mode) {
  const counts = { tp: 0, tn: 0, fp: 0, fn: 0, abstain_positive: 0, abstain_negative: 0 };
  for (const test of cases) {
    const positive = test.expected === "compatible";
    const verdict = test[mode].verdict;
    if (verdict === "unknown") counts[positive ? "abstain_positive" : "abstain_negative"]++;
    else if (verdict === "compatible") counts[positive ? "tp" : "fp"]++;
    else counts[positive ? "fn" : "tn"]++;
  }
  const { tp, tn, fp, fn, abstain_positive, abstain_negative } = counts;
  return { ...counts, n: cases.length, coverage: safe(tp + tn + fp + fn, cases.length),
    abstention: safe(abstain_positive + abstain_negative, cases.length),
    precision: safe(tp, tp + fp), recallOnDecisions: safe(tp, tp + fn), recallIncludingAbstentions: safe(tp, tp + fn + abstain_positive),
    fprOnDecisions: safe(fp, fp + tn), fnrOnDecisions: safe(fn, fn + tp),
    fprAllNegatives: safe(fp, fp + tn + abstain_negative), fnrAllPositives: safe(fn, fn + tp + abstain_positive),
  };
}

const modes = {
  prior: null, selected: {}, envelope: { gpuModel: "envelope" }, computeBandwidth: { gpuModel: "compute-bandwidth" },
  roofline: { gpuModel: "roofline" }, rooflineStress1_5: { gpuModel: "roofline", gpuStress: 1.5 },
};
function classifyCases(items) {
  return {
    metrics: Object.fromEntries(Object.keys(modes).map((mode) => [mode, outcomes(items, mode)])),
    cases: items,
  };
}
function runPredictions(appid, profile) {
  return Object.fromEntries(Object.entries(modes).map(([mode, options]) => [mode, prediction(appid, profile, options)]));
}

try {
  const gameplay = fixture.measurements.map((run) => {
    const threshold = fixture.average_fps_threshold;
    const positive = run.average_fps != null ? run.average_fps >= threshold : run.average_fps_gt >= threshold;
    return { ...run, expected: positive ? "compatible" : "incompatible",
      ...runPredictions(run.appid, fixture.profiles[run.profile].hardware) };
  });
  const publisher = fixture.documented_controls.map((control) => ({
    ...control, ...runPredictions(control.appid, control.profile),
  }));
  const knownCpu = HARDWARE_REFERENCE.cpu;
  const rateModels = Object.values(knownCpu).filter((part) => part.measured.integerThroughput).length;
  const blenderCpuModels = new Set(rawBenchmarks.filter(({ kind }) => kind === "cpu").map(({ model }) => model));
  console.log(JSON.stringify({ model: MODEL_VERSION, raw_suites: {
    rateModels, blenderCpuModels: blenderCpuModels.size,
    overlap: [...blenderCpuModels].filter((id) => knownCpu[id]?.measured.integerThroughput),
  },
  cpuIntegerThroughput: {
    old: cpuEvaluation(), structuralCrossAxis: cpuEvaluation({}), multithread: cpuEvaluation({ cpuModel: "multi" }),
  },
  gpuGamingRanking: Object.fromEntries(Object.entries(modes).map(([mode, options]) => [mode, gpuEvaluation(options)])),
  independentlyMeasuredGameplay: classifyCases(gameplay), documentedMinimumChecks: classifyCases(publisher),
  }, null, 2));
} finally {
  db.close();
}
