import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { assessmentFor } from "../prototype/performance/assessment.mjs";
import { classify } from "../prototype/discovery.mjs";
import { discoveryProfile } from "../prototype/hardware.mjs";
import { searchParams } from "../web/catalogue.mjs";
import { searchCatalogue } from "../web/full-discovery.mjs";
import { searchIndexed } from "../web/indexed-search.mjs";
import { sqliteBinding } from "../web/sqlite-binding.mjs";

const info = { revision: "measured-test" };
const config = searchParams(new URLSearchParams({
  cpu: "i7-1165G7", gpu: "Intel Iris Xe 96 EU", ram: "16", view: "all", modernDirectX: "1",
}), info);
const assess = assessmentFor(config);
const json = JSON.stringify;
const base = { source_id: "fixture", cpu: json(["intel core i3-3220"]),
  gpu: json(["amd radeon hd 7770"]), ram_mib: 8192, era: 2 };
const fast = { average_fps: 60, scenario: "low" };
const slow = { average_fps: 24, scenario: "high" };
const clear = json({ runs: [fast, { average_fps: 30 }] });

test("shared graphics compute parity can support a cautious try only with the remaining checks", () => {
  const result = assess(base);
  assert.equal(result.type, "borderline");
  assert.equal(result.tier.sharedGraphicsRisk, true);
  assert.equal(result.actionable, false);
  for (const change of [{ cpu: null }, { ram_mib: null }, { extra_hardware_conditions: 1 },
    { gpu: json(["nvidia gtx 1060 6gb"]) }]) {
    assert.ok(["unknown", "estimated"].includes(assess({ ...base, ...change }).type));
  }
  const gpu = json({ options: [{ model: "amd radeon hd 4870" }, { model: "amd radeon hd 7770" }], runtime_api: "10" });
  assert.equal(assess({ ...base, gpu }).tier.components.gpu.comparison.required, "amd radeon hd 7770");
});

test("mandatory failures take precedence over measured positives", () => {
  for (const change of [{ ram_mib: 32768 }, { cpu: json({ options: [{ cores: 128 }] }) },
    { gpu: json({ options: [{ dedicated_memory: true, vram_mib: 2048 }] }) }]) {
    const result = assess({ ...base, ...change, observation: clear });
    assert.equal(result.type, "below");
    assert.equal(result.actionable, false);
    assert.equal(result.observation.runs.length, 2);
  }
  const profile = discoveryProfile(config);
  assert.equal(classify({ requirements: { ram_mib: 32768 } }, profile, new Map(), [fast]).type, "below");
  for (const runs of [[fast, slow], [slow, fast]]) {
    assert.equal(classify({ requirements: null }, profile, new Map(), runs).actionable, false);
  }
});

for (const search of [searchCatalogue, searchIndexed]) {
  test(search.name + " preserves mixed runs, legacy evidence and hard failures before pagination", async t => {
    const db = new DatabaseSync(":memory:");
    t.after(() => db.close());
    for (const file of ["schema.sql", "full-discovery.sql"]) db.exec(readFileSync(new URL("../web/" + file, import.meta.url), "utf8"));
    const observations = [clear, json({ runs: [fast, slow] }), json({ runs: [slow, fast] }), json(fast),
      json({ runs: [] }), json({ runs: [{ average_fps: "40" }] }), clear];
    observations.forEach((value, i) => {
      const id = i + 1;
      const fields = ["fixture", base.cpu, base.gpu, id === observations.length ? 32768 : 8192, 0, 0];
      db.prepare("INSERT INTO titles VALUES (?, ?, NULL, '[]', ?, ?, ?, ?, ?, ?)").run(id, "Game " + id, ...fields);
      db.prepare("INSERT INTO requirement_groups VALUES (?, ?, ?, ?, ?, ?, ?, 2)").run(id, ...fields);
      db.prepare("INSERT INTO discovery_titles VALUES (?, ?, ?, ?, NULL, '[]')").run(id, id, id, "game " + id);
      db.prepare("INSERT INTO measurements VALUES (?, ?, ?, ?, ?)").run(id, config.cpu, config.gpu, 16384, value);
    });
    db.prepare("INSERT INTO profile_matches VALUES (?, ?, 1, 1, 1)").run(config.cpu, config.gpu);
    const binding = sqliteBinding(() => db);
    const query = view => search(binding, info, { ...config, view });
    const all = await query("all");
    assert.equal(all.actionable, 1);
    assert.equal(all.counts.tested, 6);
    assert.equal(all.counts.below, 1);
    assert.equal(all.items.filter(game => game.actionable).length, 1);
    assert.deepEqual(all.items.find(game => game.appid === 2).observation.runs, [fast, slow]);
    assert.deepEqual((await query("best")).items.map(game => game.appid), [1]);
    assert.deepEqual((await query("below")).items.map(game => game.type), ["below"]);
  });
}
