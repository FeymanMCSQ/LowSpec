// Public development replay. Keep changed verdicts distinct from measured errors.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { verifyBundle } from "../release-bundle.mjs";
import { openReleaseDatabase } from "../../web/release-database.mjs";
import frozen from "../../docs/reliability/evidence/matrix.json" with { type: "json" };
import cases from "./cases.json" with { type: "json" };
import { ASSESSED_TYPES, assessmentFor } from "../../prototype/performance/assessment.mjs";
import { presentProfile, searchParams } from "../../web/catalogue.mjs";

const hash = text => createHash("sha256").update(text).digest("hex");
const load = (stage, path) => import(pathToFileURL(resolve(process.argv[2], stage, path)));
const stages = [];
for (const name of ["g0", "g1a", "bounds"]) {
  const api = await load(name, "web/catalogue.mjs");
  const { assessmentFor } = await load(name, "prototype/performance/assessment.mjs");
  stages.push({ name, assessmentFor, ...api });
}
stages.push({ name: "g1b", assessmentFor, presentProfile, searchParams });
const readData = async (stage, path) => (await import(pathToFileURL(resolve(process.argv[2], stage, path)),
  { with: { type: "json" } })).default;
const spec = "prototype/performance/specifications.json";
const current = await readData("g1a", spec);
const old = await readData("g0", spec);
const prior = await readData("g1a", "prototype/performance/reference.v1.json");
const ids = await readData("g1a", "runtime/device-identities.json");
const original = new Set(cases.profiles.map(p => p.cpu));
const challenges = [];
const add = (stratum, cpu, gpu, ram = 8) => {
  assert.ok(!original.has(cpu));
  challenges.push({ stratum, cpu, gpu, ram, id: "L" + (challenges.length + 1) });
};
// Before examining outcomes, sample by hash within G1a strata. Hold the
// discrete GPU and RAM fixed to expose the effects of missing CPU fields.
const seed = "lowspec-g1b-1/";
function sample(stratum, eligible, size, gpu = () => "nvidia gt 1030 gddr5") {
  const names = Object.keys(current.cpu).filter(k => !original.has(k) && eligible(k, current.cpu[k]));
  names.sort((a, b) => hash(seed + a).localeCompare(hash(seed + b)));
  assert.ok(names.length >= size);
  for (const key of names.slice(0, size)) add(stratum, key, gpu(key));
}
sample("partial", (key, p) => !old.cpu[key] && !p.threads && p.baseMHz &&
  /^(amd (athlon|phenom)|intel (celeron|pentium|core 2)) /.test(key), 5);
sample("documented-no-turbo", (key, p) => p.boostStatus === "inapplicable", 2);
sample("AMD-APU", (key, p) => !prior.cpu[key] && p.threads && p.maxMHz &&
  ["piledriver", "steamroller"].includes(p.architecture) && key.startsWith("amd a"), 2);
sample("linked-Vega", (key, p) => p.cores <= 6 && /amd radeon vega [5678]$/.test(ids.cpu[key].integratedGpu),
  3, key => ids.cpu[key].integratedGpu);
sample("linked-Iris", (key, p) => p.mobile && p.cores <= 8 && /intel iris xe (80|96) eu$/.test(ids.cpu[key].integratedGpu),
  2, key => ids.cpu[key].integratedGpu);
add("customer", "intel core i5-8265u", "intel uhd graphics 620", 16);
add("unsupported-host", "intel n200", "intel uhd graphics 24eu");
assert.equal(new Set(challenges.map(c => c.cpu)).size, challenges.length);
const bundle = await verifyBundle();
assert.equal(bundle.snapshot, frozen.snapshot);
const db = await openReleaseDatabase(true);
const groups = db.prepare("SELECT * FROM requirement_groups ORDER BY group_id").all();
const count = db.prepare("SELECT COUNT(*) n FROM measurements WHERE cpu=? AND gpu=? AND ram_mib=?");
const byGroup = new Map(groups.map(g => [g.group_id, []]));
for (const row of db.prepare("SELECT appid,group_id FROM discovery_titles ORDER BY appid").iterate()) {
  byGroup.get(row.group_id).push(row.appid);
}
const yes = type => ["minimum","likely","borderline","tested"].includes(type);

function replay(row, samples) {
  const { id, cpu, gpu, ram } = row;
  assert.equal(count.get(cpu, gpu, ram * 1024).n, 0, "Observation overrides require per-title evaluation");
  const summaries = {}, transitions = {};
  let previous = null;
  for (const stage of stages) {
    const config = stage.searchParams(new URLSearchParams({ cpu, gpu, ram, modernDirectX: 1 }), {});
    assert.deepEqual([config.cpu, config.gpu, config.ram], [cpu, gpu, ram], id);
    const assess = stage.assessmentFor(config);
    const counts = Object.fromEntries(ASSESSED_TYPES.map(type => [type, 0]));
    const types = [];
    const changes = {};
    const movement = { recoveredAssessment: 0, lostAssessment: 0, gainedPositive: 0, lostPositive: 0,
      changed: 0, transitions: {} };
    for (let i = 0; i < groups.length; i++) {
      const group = groups[i], ids = byGroup.get(group.group_id);
      const { type } = assess(group);
      types.push(type);
      counts[type] += ids.length;
      const prev = previous?.[i];
      if (!prev || type === prev || !ids.length) continue;
      movement.changed += ids.length;
      if (prev === "unknown") movement.recoveredAssessment += ids.length;
      if (type === "unknown") movement.lostAssessment += ids.length;
      if (yes(type) !== yes(prev)) movement[yes(type) ? "gainedPositive" : "lostPositive"] += ids.length;
      const list = changes[prev + "->" + type] ??= [];
      for (const appid of ids) list.push(appid);
    }
    for (const [transition, appids] of Object.entries(changes)) {
      appids.sort((a,b) => a-b);
      movement.transitions[transition] = { count: appids.length, firstAppIds: appids.length <= 20 ? appids : appids.slice(0, 3),
        sha256SortedIds: hash(JSON.stringify(appids)) };
    }
    if (previous) transitions[stage.name] = movement;
    previous = types;
    assert.equal(Object.values(counts).reduce((a,b) => a+b), bundle.games);
    if (!samples && stage.name === "g0") assert.deepEqual(counts, frozen.profiles.find(p => p.id === id).counts);
    const coverage = stage.presentProfile(config).hardwareCoverage;
    summaries[stage.name] = { counts, paired: coverage.cpu === "estimated" && coverage.gpu === "estimated" };
  }
  return { ...row, summaries, transitions };
}

try {
  const fixed = cases.profiles.map(p => replay(p, false));
  const sampled = challenges.map(p => replay(p, true));
  console.log(JSON.stringify({ bundle, seed, stageOrder: stages.map(s => s.name), fixed, sampled }));
} finally { db.close(); }
