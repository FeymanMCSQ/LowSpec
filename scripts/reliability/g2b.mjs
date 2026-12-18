// Offline Protocol D development comparisons. No holdout input path.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { pathToFileURL } from "node:url";
import { compareSpecifications, discoveryProfile } from "../../prototype/hardware.mjs";
import { compareHardware } from "../../prototype/performance/model.mjs";
import { decodeTier, scoreTier } from "../../runtime/compatibility.mjs";
import { verifyBundle } from "../release-bundle.mjs";
import { playable, summarize, inputAmbiguity } from "./gameplay.mjs";

const read = path => JSON.parse(readFileSync(path));
const overlay = read(0);
const fixed = Object.keys(overlay).length > 0;
const bundle = await verifyBundle();
const db = new DatabaseSync("web/releases/catalogue.sqlite", { readOnly: true });
const find = db.prepare("SELECT r.* FROM requirement_groups r JOIN discovery_titles USING(group_id) WHERE appid=?");
const measured = db.prepare("SELECT count(*) n FROM measurements WHERE cpu=? AND gpu=? AND ram_mib=?");
const policies = {};
for (const name of ["g0", "prior", "candidate"]) {
  const load = file => import(pathToFileURL(resolve(name === "candidate" ? "." : resolve(process.argv[2], name), file)));
  const { assessmentFor } = await load("prototype/performance/assessment.mjs");
  const { searchParams } = await load("web/catalogue.mjs");
  policies[name] = hardware => {
    const config = searchParams(new URLSearchParams({ ...hardware, view: "all", modernDirectX: "1" }), {});
    assert.equal(measured.get(config.cpu, config.gpu, config.ram * 1024).n, 0, "Review benchmark overlap");
    return { config, assess: assessmentFor(config) };
  };
}
const versions = hardware => Object.values(policies).map(init => init(hardware));
const rowFor = id => {
  if (fixed) assert.ok(overlay[id]);
  return { ...find.get(id), ...overlay[id] };
};
const evaluate = (id, hardware) => {
  const models = versions(hardware);
  const row = rowFor(id);
  const [g0, prior, candidate] = models.map(m => m.assess(row).type);
  return { row, config: models[2].config, g0, prior, candidate };
};
const strict = type => ["likely", "minimum"].includes(type);
const inclusive = type => strict(type) || type === "borderline";
const decide = (type, positive) => positive(type) ? "try" : ["estimated", "below"].includes(type) ? "below" : "abstain";

function controls(row, config) {
  const profile = discoveryProfile(config, { extended: true });
  const tier = decodeTier(row);
  const score = compare => {
    const { status } = scoreTier(tier, profile, new Map(), compare);
    return status === "compatible" ? "try" : ["incompatible", "estimated_below"].includes(status) ? "below" : "abstain";
  };
  const point = score((kind, actual, required) => {
    const estimate = compareHardware(kind, actual, required, profile,
      { cpuModel: "multi", gpuModel: "compute-bandwidth", extended: true });
    return estimate && { status: estimate.ratio.central >= 1 ? "strong" : "below" };
  });
  return { point, exact: score(compareSpecifications), benchmark: "abstain",
    ram: tier?.ram_mib == null ? "abstain" : profile.ramMiB >= tier.ram_mib ? "try" : "below" };
}

const fixture = read("validation/low-end.json");
const rows = fixture.measurements.map(run => {
  const h = fixture.profiles[run.profile].hardware;
  const { row, config, ...types } = evaluate(run.appid, { cpu: h.cpu, gpu: h.gpu.model ?? h.gpu, ram: h.ramMiB / 1024 });
  const decisions = controls(row, config);
  for (const [model, type] of Object.entries(types)) {
    decisions[model] = decide(type, strict);
    decisions[model + "Inclusive"] = decide(type, inclusive);
  }
  return { id: "GP-" + createHash("sha256").update("lowspec-gameplay-v1/" + run.id).digest("hex").slice(0, 16),
    input: JSON.stringify([run.appid, config.cpu, config.gpu, config.ram]), positive: playable(run, 30),
    category: ["hd4000", "uhd620", "irisxe", "vega8"].includes(run.family) ? "integrated" : "discrete",
    game: run.appid, machine: run.profile, types, ...decisions };
});
assert.equal(rows.length, 13);
const metrics = (sample, key) => {
  const { tp, fp, tn, fn, abstainPositive, abstainNegative, precision, recall, decisionCoverage } = summarize(sample, key);
  return [tp, fp, tn, fn, abstainPositive, abstainNegative, precision.value, recall.value, decisionCoverage.value];
};
const scores = sample => Object.fromEntries(["g0", "prior", "candidate", "g0Inclusive", "priorInclusive",
  "candidateInclusive", "ram", "exact", "point", "benchmark"].map(k => [k, metrics(sample, k)]));

// Resample whole clusters in pairs, retaining undefined denominators as missing.
function sensitivity(cluster) {
  const groups = Object.values(Object.groupBy(rows, row => row[cluster]));
  const deltas = {};
  let seed = 20261218;
  const draw = () => groups[Math.floor(((seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 2 ** 32) * groups.length)];
  for (let i = 0; i < 2000; i++) {
    const sample = groups.flatMap(draw);
    for (const suffix of ["", "Inclusive"]) {
      const current = metrics(sample, "candidate" + suffix);
      for (const key of ["prior", "g0"]) {
        const before = metrics(sample, key + suffix);
        for (const [metric, index] of Object.entries({ precision: 6, recall: 7, coverage: 8 })) {
          const values = deltas[key + suffix + "." + metric] ??= [];
          if (current[index] != null && before[index] != null) values.push(current[index] - before[index]);
        }
      }
    }
  }
  for (const [name, values] of Object.entries(deltas)) {
    values.sort((a, b) => a - b);
    const q = p => values.length ? +values[Math.floor(p * values.length)].toFixed(5) : null;
    deltas[name] = [values.length, q(0.025), q(0.975)];
  }
  return { clusters: groups.length, deltas };
}

const customers = {};
for (const id of ["C001", "C002"]) {
  const caseFile = read("docs/reliability/g1b/" + id + ".json");
  customers[id] = (caseFile.games ?? caseFile.candidates).map(({ appid }) => {
    const { g0, prior, candidate } = evaluate(appid, caseFile.input);
    return { appid, g0, prior, candidate };
  });
}

function panel() {
  const groups = db.prepare("SELECT r.*, count(*) n FROM requirement_groups r JOIN discovery_titles USING(group_id) GROUP BY group_id").all();
  return read("scripts/reliability/cases.json").profiles.map(({ id, ...hardware }) => {
    const models = versions(hardware);
    const counts = [0, 0, 0, 0, 0, 0];
    const changes = {};
    for (const row of groups) {
      const types = models.map(m => m.assess(row).type);
      types.forEach((type, i) => {
        if (strict(type)) counts[2*i] += row.n;
        if (inclusive(type)) counts[2*i+1] += row.n;
      });
      if (types[1] !== types[2]) {
        const pair = types[1] + ">" + types[2];
        changes[pair] = (changes[pair] ?? 0) + row.n;
      }
    }
    return { id, counts, changes };
  });
}

console.log(JSON.stringify({ bundle, ambiguity: inputAmbiguity(rows),
  columns: ["TP", "FP", "TN", "FN", "A+", "A-", "precision", "recall", "coverage"],
  all: scores(rows), integrated: scores(rows.filter(r => r.category === "integrated")),
  discrete: scores(rows.filter(r => r.category === "discrete")),
  paired: { seed: 20261218, draws: 2000, game: sensitivity("game"), machine: sensitivity("machine") },
  cases: rows.map(({ id, category, positive, types, point, exact, ram }) => ({ id, category, positive, ...types, point, exact, ram })),
  customers, panel: fixed ? undefined : panel() }));
