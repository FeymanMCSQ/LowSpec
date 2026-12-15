// Development controls already exposed at G0. Never access the independent files.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import * as current from "../../prototype/performance/model.mjs";
import charts from "../../validation/gpu-performance-holdout.json" with { type: "json" };

const sha = data => createHash("sha256").update(JSON.stringify(data)).digest("hex");
const load = name => import(pathToFileURL(resolve(process.argv[2], name, "prototype/performance/model.mjs")));
const stages = { g0: await load("g0"), g1a: await load("g1a"), bounds: await load("bounds"), g1b: current };
const old = stages.g1a.HARDWARE_REFERENCE;
const ref = current.HARDWARE_REFERENCE;
const names = ["g0", "g1a", "bounds", "g1b"];

function failures(stage) {
  const { cpu } = stage.HARDWARE_REFERENCE;
  const ids = Object.keys(old.cpu).sort();
  const invalid = [];
  let pairs = 0;
  for (const a of ids) for (const b of ids) {
    if (a === b || cpu[a].architecture !== cpu[b].architecture || cpu[a].mobile !== cpu[b].mobile) continue;
    pairs++;
    const { lower, central, upper } = stage.compareHardware("cpu", a, b, null, { extended: true }).ratio;
    if (!(lower <= central && central <= upper)) invalid.push([a, b]);
  }
  return { pairs, invalid: invalid.length, sha256InvalidIds: sha(invalid),
    example: stage.compareHardware("cpu","intel core i5-12450h","intel core i7-1255u",null,{extended:true}).ratio };
}

function predict(kind, a, b, method) {
  if (names.includes(method)) return stages[method].compareHardware(kind, a, b, null, { extended: true })?.ratio;
  if (kind === "gpu") return current.compareHardware(kind, a, b, null, { gpuModel: method })?.ratio;
  if (method === "multi") return current.compareHardware(kind, a, b, null, { extended: true, cpuModel: "multi" })?.ratio;
  if (!ref.cpu[a] || !ref.cpu[b]) return null;
  if (method === "pooled") {
    // Rejected transfer experiment. Only change the point when the two
    // families differ and one side has no family-specific calibration.
    const x = ref.cpu[a], y = ref.cpu[b];
    const matched = x.architecture === y.architecture && x.mobile === y.mobile;
    if (matched || !(x.derived.pooledPerCoreRate || y.derived.pooledPerCoreRate)) {
      return { central: predict(kind, a, b, "g1b").central };
    }
    const rate = p => Math.sqrt(p.derived.singleThread.point * p.derived.multiThread.point);
    return { central: Math.round(rate(x) / rate(y) * 1e5) / 1e5 };
  }
  const rate = p => Math.sqrt(p.baseMHz * (p.maxMHz ?? p.baseMHz)) *
    (method === "clock" ? 1 : method === "clockThreads" ? p.threads : (p.performanceCores || p.cores));
  return { central: rate(ref.cpu[a]) / rate(ref.cpu[b]) };
}

function summary(rows) {
  const errors = rows.map(row => row.error).sort((a,b) => a-b);
  const n = errors.length;
  return { covered: n, correctDirection: rows.filter(row => row.correct).length,
    medianAbsoluteLogRatioError: n ? +((errors[(n-1)>>1] + errors[n>>1])/2).toFixed(6) : null,
    containment: rows.every(row => row.contains != null) && n ? rows.filter(row => row.contains).length : null };
}

function study(kind, cohorts) {
  const methods = names.concat(kind === "cpu" ? ["clock","clockCores","clockThreads","multi","pooled"]
    : ["compute-bandwidth","roofline","envelope"]);
  const pairs = [];
  for (const observations of cohorts) {
    const entries = Object.entries(observations);
    for (const [i, [a,x]] of entries.entries()) for (const [b,y] of entries.slice(i+1)) {
      const record = {};
      for (const method of methods) {
        const prediction = predict(kind, a, b, method);
        if (!prediction) continue;
        const { lower, central, upper } = prediction;
        record[method] = { correct: Math.sign(Math.log(central)) === Math.sign(Math.log(x/y)),
          error: Math.abs(Math.log(central/(x/y))), contains: lower == null ? null : lower <= x/y && upper >= x/y };
      }
      pairs.push(record);
    }
  }
  const take = rows => Object.fromEntries(methods.map(m => [m,summary(rows.map(r => r[m]).filter(Boolean))]));
  const common = pairs.filter(r => r.g1a && r.g1b);
  return { cohorts: cohorts.length, pairs: pairs.length, all: take(pairs), common: take(common),
    newSupport: take(pairs.filter(r => !r.g1a && r.g1b)), lost: pairs.filter(r => r.g1a && !r.g1b).length,
    recoveredDirection: common.filter(r => !r.g1a.correct && r.g1b.correct).length,
    regressedDirection: common.filter(r => r.g1a.correct && !r.g1b.correct).length };
}

let result;
if (process.argv[3]) {
  const db = new DatabaseSync(process.argv[3], { readOnly: true });
  const measures = db.prepare("SELECT model,score FROM benchmarks WHERE kind='cpu' AND version='4.5.0' AND backend='CPU' ORDER BY model").all();
  db.close();
  result = { split: "development", workload: "Blender 4.5.0 CPU, exact snapshot IDs, pooled submissions",
    hardware: measures.length, ...study("cpu", [Object.fromEntries(measures.map(r => [r.model,r.score]))]) };
} else {
  const h4 = Object.fromEntries(names.map(k => [k, failures(stages[k])]));
  assert.equal(h4.g1a.pairs,57174);
  assert.equal(h4.g1a.invalid,56);
  assert.equal(h4.g1a.sha256InvalidIds,"3b31f97b82fb5dc069ec55170b6ed84fe41383d5c433a2b4d59c651af565ab6b");
  assert.deepEqual(h4.g0,h4.g1a);
  assert.equal(h4.bounds.invalid + h4.g1b.invalid,0);
  const measured = Object.entries(old.cpu).filter(([,p]) => p.measured.integerThroughput?.split === "heldout");
  const training = new Set(Object.values(ref.cpu).flatMap(p => p.derived.architectureAnchors));
  assert.ok(measured.every(([id]) => !training.has(id)));
  result = { split: "development", h4, integerRate: study("cpu", [
    Object.fromEntries(measured.map(([id,p]) => [id,p.measured.integerThroughput.value]))]),
    gaming: study("gpu",charts.cohorts.map(c => c.fps)) };
}
console.log(JSON.stringify(result));
