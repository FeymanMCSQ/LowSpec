// Paired development replay over every title, retaining only aggregate evidence.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import history from "../../docs/reliability/g1b/panel.json" with { type: "json" };
import { assessmentFor } from "../../prototype/performance/assessment.mjs";
import { searchParams } from "../../web/catalogue.mjs";

const [archive, serving, requirements] = process.argv.slice(2);
const frozen = async path => import(pathToFileURL(resolve(archive, path)));
const g0 = { ...await frozen("web/catalogue.mjs"), ...await frozen("prototype/performance/assessment.mjs") };
const db = new DatabaseSync("web/releases/catalogue.sqlite", { readOnly: true });
db.prepare("ATTACH ? AS candidate").run(serving);
db.prepare("ATTACH ? AS inputs").run(requirements);
assert.equal(db.prepare("SELECT mode FROM candidate.catalogue").get().mode, "private");
const old = new Map(db.prepare("SELECT * FROM main.requirement_groups").all().map(row => [row.group_id, row]));
const next = new Map(db.prepare("SELECT * FROM candidate.requirement_groups").all().map(row => [row.group_id, row]));
const key = ({ source_id, cpu, gpu, ram_mib, gpu_vram_condition, extra_hardware_conditions, era }) =>
  JSON.stringify([source_id, cpu, gpu, ram_mib, gpu_vram_condition, extra_hardware_conditions, era]);
const changes = new Map(), sizes = new Map();
const counts = db.prepare("SELECT count(*) n FROM candidate.discovery_titles").get();
assert.equal(counts.n, history.bundle.games);
assert.equal(db.prepare("SELECT count(*) n FROM main.discovery_titles").get().n, counts.n);
const measure = db.prepare("SELECT count(*) n FROM main.measurements WHERE cpu=? AND gpu=? AND ram_mib=?");
assert.equal(db.prepare(`SELECT count(*) n FROM (
  SELECT * FROM main.measurements EXCEPT SELECT * FROM candidate.measurements)`).get().n, 0);
assert.equal(db.prepare(`SELECT count(*) n FROM (
  SELECT * FROM candidate.measurements EXCEPT SELECT * FROM main.measurements)`).get().n, 0);
let matched = 0;
for (const row of db.prepare(`SELECT a.appid,a.group_id oldId,b.group_id newId,
  CASE WHEN r.reason='superset' THEN p.parsed END original
  FROM main.discovery_titles a JOIN candidate.discovery_titles b USING(appid)
  LEFT JOIN inputs.requirement_resolution r ON a.appid=r.appid AND r.platform='windows' AND r.tier='minimum'
  LEFT JOIN inputs.requirement_analysis p ON r.reason='superset' AND p.appid=a.appid AND p.source_id=r.primary_source
    AND p.platform='windows' AND p.tier='minimum' ORDER BY a.appid`).iterate()) {
  matched++;
  const { oldId, newId, appid } = row;
  sizes.set(oldId, (sizes.get(oldId) ?? 0) + 1);
  const before = old.get(oldId), after = next.get(newId);
  if (key(before) === key(after)) continue;
  let primary = after;
  if (row.original) {
    const p = JSON.parse(row.original);
    primary = { ...p, cpu: p.cpu && JSON.stringify(p.cpu), gpu: p.gpu && JSON.stringify(p.gpu),
      source_id: before.source_id, era: after.era };
  }
  const group = [oldId, newId, row.original].join("/");
  if (!changes.has(group)) changes.set(group, { oldId, primary, after, ids: [] });
  changes.get(group).ids.push(appid);
}
assert.equal(matched, counts.n);
const positive = t => ["tested", "minimum", "likely", "borderline"].includes(t);
function movement() {
  return { changed: 0, recovered: 0, lost: 0, gainedPositive: 0, lostPositive: 0, transitions: {} };
}
function delta(m, from, to, ids) {
  if (from === to) return;
  m.changed += ids.length;
  if (from === "unknown") m.recovered += ids.length;
  if (to === "unknown") m.lost += ids.length;
  if (positive(from) !== positive(to)) m[positive(to) ? "gainedPositive" : "lostPositive"] += ids.length;
  const bucket = m.transitions[from + "->" + to] ??= [];
  for (const id of ids) bucket.push(id);
}
function digest(m) {
  for (const [key, ids] of Object.entries(m.transitions)) {
    ids.sort((a,b) => a-b);
    m.transitions[key] = { count: ids.length, sha256SortedIds: createHash("sha256").update(JSON.stringify(ids)).digest("hex") };
  }
  return m;
}
function evaluate({ id, cpu, gpu, ram, summaries }, stage, api) {
  const profile = api.searchParams(new URLSearchParams({cpu, gpu, ram, modernDirectX: 1}), {});
  assert.deepEqual([profile.cpu, profile.gpu, profile.ram], [cpu, gpu, ram]);
  assert.equal(measure.get(cpu, gpu, ram * 1024).n, 0);
  const assess = api.assessmentFor(profile);
  const before = Object.fromEntries(Object.keys(summaries[stage].counts).map(k => [k, 0]));
  const types = new Map();
  for (const [group, n] of sizes) {
    const {type} = assess(old.get(group));
    before[type] += n;
    types.set(group, type);
  }
  assert.deepEqual(before, summaries[stage].counts, id + "/" + stage);
  const after = {...before}, parser = movement(), reconciliation = movement(), total = movement();
  for (const {oldId, primary, after: data, ids} of changes.values()) {
    const from = types.get(oldId), to = assess(data).type;
    const via = primary === data ? to : assess(primary).type;
    after[from] -= ids.length;
    after[to] += ids.length;
    delta(parser, from, via, ids);
    delta(reconciliation, via, to, ids);
    delta(total, from, to, ids);
  }
  assert.equal(Object.values(after).reduce((a,b) => a + b), matched);
  return { before, after, parser: digest(parser), reconciliation: digest(reconciliation), total: digest(total) };
}
const output = { matched, changedInputs: [...changes.values()].reduce((n,c) => n + c.ids.length, 0) };
for (const cohort of ["fixed", "sampled"]) {
  output[cohort] = history[cohort].map(row => ({
    id: row.id, g1b: evaluate(row, "g1b", {assessmentFor, searchParams}), g0: evaluate(row, "g0", g0),
  }));
}
db.close();
console.log(JSON.stringify(output));
