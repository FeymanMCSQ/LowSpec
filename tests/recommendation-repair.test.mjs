import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { assessmentFor } from "../prototype/performance/assessment.mjs";
import { sqliteBinding } from "../web/sqlite-binding.mjs";
import worker from "../web/worker.mjs";

const profile = { cpu: "intel core i5-1240p", gpu: "intel iris xe 80 eu", ram: 16, modernDirectX: true };
const json = JSON.stringify;
const stardew = {
  source_id: "steam-full-market", cpu: json({ options: [{ clock_mhz: 2000 }] }),
  gpu: json({ options: [{ vram_mib: 256, shader_model: "3.0" }], runtime_api: "10" }),
  era: 2, ram_mib: 2048, gpu_vram_condition: 0, extra_hardware_conditions: 0,
};

test("Stardew Valley uses historical CPU throughput and shared graphics memory evidence", () => {
  const result = assessmentFor(profile)(stardew);
  assert.ok(["likely", "borderline"].includes(result.type));
  assert.equal(result.tier.components.cpu.evidence, "legacy_cpu_clock_estimate");
  const gpuChecks = result.tier.components.gpu.checks ?? [result.tier.components.gpu];
  assert.ok(gpuChecks.some((check) => check.evidence === "shared_graphics_memory_estimate"));
  assert.ok(gpuChecks.some((check) => check.evidence === "inferred_shader_model"));
  assert.notEqual(result.tier.suitability, null);
  assert.ok(result.tier.confidence.assessedComponents >= 2);
  assert.equal(result.tier.score, null);
});

test("preserves mandatory shortfalls and keeps different graphics alternatives independent", () => {
  const assess = assessmentFor(profile);
  assert.equal(assess({ ...stardew, ram_mib: 32768 }).type, "below");
  assert.equal(assess({ ...stardew, gpu: json({ options: [{ dedicated_memory: true, vram_mib: 1024 }] }) }).type, "below");
  assert.equal(assess({ ...stardew, gpu: json({ options: [{ dedicated_memory: true, vram_mib: 1024 }],
    unparsed_alternative: true }) }).type, "unknown");
  assert.equal(assess({ ...stardew, source_id: null }).tier.confidence.level, "unassessed");
});

test("a lightweight resource-only requirement can support a qualified recommendation", () => {
  const config = { cpu: "intel core i7-13700k", gpu: "nvidia rtx 4060", ram: 32, modernDirectX: true };
  const game = { ...stardew, cpu: json({ options: [{ clock_mhz: 2000, cores: 2 }] }),
    gpu: json({ options: [{ gpu_api: "9.0c" }], runtime_api: "9.0c" }) };
  const result = assessmentFor(config)(game);
  assert.equal(result.type, "borderline");
  assert.equal(result.tier.confidence.level, "limited");
  assert.equal(assessmentFor({ ...config, ram: 1 })(game).type, "below");
  assert.equal(assessmentFor(config)({ ...game, gpu: null }).type, "unknown");
});

test("high-headroom discrete hardware clears low-VRAM thresholds, hybrid CPU bands, and minor unparsed clauses", () => {
  const highEnd = { cpu: "intel core i9-14900", gpu: "nvidia rtx 5090", ram: 128, modernDirectX: true };
  const assessHigh = assessmentFor(highEnd);

  // 1. Stardew-style low VRAM + shader/DX requirement on a 32 GB discrete GPU
  assert.equal(assessHigh(stardew).type, "minimum");

  // 2. Modern AAA with Ryzen 3 3300X + GTX 1060 on hybrid desktop i9-14900 + RTX 5090
  const eldenLike = {
    source_id: "steam-full-market",
    cpu: json(["amd ryzen 3 3300x"]),
    gpu: json(["nvidia gtx 1060"]),
    era: 3, ram_mib: 12288, gpu_vram_condition: 0, extra_hardware_conditions: 0,
  };
  assert.equal(assessHigh(eldenLike).type, "likely");

  // 3. Large GPU/CPU headroom over a minor unparsed graphics footnote still yields likely,
  //    but extra_hardware_conditions or RAM shortfall still block likely.
  const gtaLike = {
    source_id: "steam-full-market",
    cpu: json({ options: [{ model: "intel core 2 quad q6600", cores: 4 }] }),
    gpu: json({ options: [{ model: "nvidia geforce 9800 gt", vram_mib: 1024, gpu_api: "10", unparsed: true }] }),
    era: 2, ram_mib: 4096, gpu_vram_condition: 0, extra_hardware_conditions: 0,
  };
  assert.equal(assessHigh(gtaLike).type, "likely");
  assert.equal(assessHigh({ ...gtaLike, extra_hardware_conditions: 1 }).type, "borderline");
  assert.equal(assessmentFor({ ...highEnd, ram: 2 })(gtaLike).type, "below");
});

test("full catalogue pages include unassessed games and title search returns an exact title", async (t) => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  for (const file of ["schema.sql", "full-discovery.sql"]) {
    db.exec(readFileSync(new URL(`../web/${file}`, import.meta.url), "utf8"));
  }
  db.exec("INSERT INTO catalogue VALUES (1, 'full-fixture', 'cleared', '[\"Indie\"]')");
  const fields = [stardew.source_id, stardew.cpu, stardew.gpu, stardew.ram_mib, 0, 0];
  db.prepare("INSERT INTO requirement_groups VALUES (1, ?, ?, ?, ?, ?, ?, 2)").run(...fields);
  db.exec("INSERT INTO requirement_groups VALUES (2, NULL, NULL, NULL, NULL, NULL, NULL, 0)");
  db.prepare("INSERT INTO titles VALUES (413150, 'Stardew Valley', 1499, '[\"Indie\"]', ?, ?, ?, ?, ?, ?)")
    .run(...fields);
  db.exec("INSERT INTO discovery_titles VALUES (413150, 1, 1, 'stardew valley', 1499, '[\"Indie\"]')");
  for (let n = 1; n <= 37; n++) {
    db.prepare("INSERT INTO titles VALUES (?, ?, NULL, '[]', NULL, NULL, NULL, NULL, NULL, NULL)").run(n, `Unknown game ${n}`);
    db.prepare("INSERT INTO discovery_titles VALUES (?, 2, ?, ?, NULL, '[]')").run(n, n + 1, `unknown game ${n}`);
  }
  const env = { DB: sqliteBinding(() => db) };
  const run = async (params) => {
    const query = new URLSearchParams({ ...profile, cpu: "12th Gen Intel(R) Core(TM) i5-1240P",
      gpu: "Intel(R) Iris(R) Xe Graphics", modernDirectX: "1", ...params });
    const response = await worker.fetch(new Request(`https://lowspec.test/api/games?${query}`), env, { waitUntil() {} });
    assert.equal(response.status, 200);
    return response.json();
  };
  const all = await run({ view: "all", page: "5" });
  assert.equal(all.scope, "catalogue");
  assert.equal(all.total, 38);
  assert.equal(all.counts.unknown, 37);
  assert.equal(all.page, 2);
  assert.equal(all.items.length, 14);
  assert.ok(all.items.every((game) => game.type === "unknown"));
  const exact = await run({ view: "all", title: "stardew valley" });
  assert.equal(exact.total, 1);
  assert.equal(exact.items[0].appid, 413150);

  const browse = async (query) => {
    const response = await worker.fetch(
      new Request(`https://lowspec.test/api/games?browse=1&${new URLSearchParams(query)}`), env, { waitUntil() {} },
    );
    assert.equal(response.status, 200);
    return response.json();
  };
  const shelf = await browse({ genre: "Indie", title: "Stardew" });
  assert.equal(shelf.profile, null);
  assert.equal(shelf.total, 1);
  assert.equal(shelf.items[0].appid, 413150);
  assert.equal(Object.hasOwn(shelf.items[0], "type"), false);
  const emptyShelf = await browse({ budget: "free" });
  assert.equal(emptyShelf.total, 0);
  assert.equal(emptyShelf.pages, 0);
  assert.deepEqual(emptyShelf.items, []);
});
