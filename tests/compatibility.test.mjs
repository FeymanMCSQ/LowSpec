import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";

import { CATALOGUE_CANDIDATES, compareRecommendations } from "../runtime/catalogue.mjs";
import { decodeTier, indexBenchmarks, makeProfile, scoreTier } from "../runtime/compatibility.mjs";
import { normalizeModel } from "../runtime/hardware.mjs";

const cases = JSON.parse(readFileSync(new URL("./hardware-cases.json", import.meta.url)));
const requirements = {
  cpu: ["intel core i5-8250u"], gpu: ["intel uhd graphics 620"], ram_mib: 4096,
};
const laptop = makeProfile({ cpu: "Intel i5-8250U", gpu: "Intel UHD 620", ramMiB: 8192 });

test("normalizes hardware consistently with ingestion and preserves device identity", () => {
  for (const [kind, name, expected] of cases) {
    assert.equal(normalizeModel(name, kind), expected, name);
    if (expected) assert.equal(normalizeModel(expected, kind), expected);
  }
});

test("matches a laptop CPU and integrated GPU with sufficient RAM", () => {
  const result = scoreTier(requirements, laptop);
  assert.equal(result.status, "compatible");
  assert.equal(result.score, 100);
  assert.equal(result.evidence, "listed_requirements");
  assert.equal(result.components.gpu.evidence, "listed_model");
});

test("records minimum RAM failure even when hardware evidence is missing", () => {
  const result = scoreTier(requirements, makeProfile({ ramMiB: 4095 }));
  assert.equal(result.status, "incompatible");
  assert.equal(result.evidence, "insufficient_ram");
  assert.equal(result.score, null);
});

test("missing requirements or unrecognized hardware yield unknown", () => {
  assert.equal(scoreTier(null, laptop).status, "unknown");
  assert.equal(scoreTier(requirements, makeProfile({ ...laptop, cpu: "Intel Core i5" })).status, "unknown");
  assert.equal(scoreTier({ ...requirements, ram_mib: null }, laptop).score, null);
});

test("keeps an explicit video-memory or hardware condition unknown", () => {
  assert.equal(scoreTier({ ...requirements, gpu_vram_condition: true }, laptop).components.gpu.evidence,
    "unassessed_video_memory");
  assert.equal(scoreTier({ ...requirements, extra_hardware_conditions: true }, laptop).status, "unknown");
});

test("accepts an explicit alternative among multiple graphics adapters", () => {
  const profile = makeProfile({ cpu: "i5-8250U", gpus: ["RTX 3050 Laptop GPU", "Intel UHD Graphics 620"], ramMiB: 4096 });
  assert.equal(scoreTier(requirements, profile).components.gpu.model, "intel uhd graphics 620");
  assert.equal(scoreTier({ ...requirements, gpu: ["nvidia rtx 3050"] }, profile).status, "unknown");
});

const run = (model, score, version = "4.5.0", backend = "CPU", kind = "cpu", sample_count = 5) => ({
  kind, model, backend, version, score, sample_count,
});
const target = "intel core i5-8250u";
const replacement = "intel core i5-1135g7";
const otherProfile = makeProfile({ cpu: replacement, gpu: "UHD 620", ramMiB: 8192 });

test("only compares like Blender versions and backends", () => {
  const targetGpu = "nvidia gtx 1050";
  const replacementGpu = "amd radeon rx 6600";
  const evidence = indexBenchmarks([
    run(target, 100), run(replacement, 120, "4.5.1"),
    run(targetGpu, 100, "4.5.0", "OPTIX", "gpu"),
    run(replacementGpu, 120, "4.5.0", "HIP", "gpu"),
  ]);
  const checked = scoreTier({ ...requirements, gpu: [targetGpu] },
    makeProfile({ cpu: replacement, gpu: replacementGpu, ramMiB: 8192 }), evidence);
  assert.equal(checked.components.cpu.evidence, "no_shared_gaming_benchmark");
  assert.equal(checked.components.gpu.evidence, "no_shared_gaming_benchmark");
  assert.equal(checked.status, "unknown");
});

test("uses the best-sampled rendering cohort without promoting a gaming verdict", () => {
  const evidence = indexBenchmarks([
    run(target, 100, "4.5.0", "CPU", "cpu", 25),
    run(replacement, 120, "4.5.0", "CPU", "cpu", 30),
    run(target, 100, "4.5.1"), run(replacement, 50, "4.5.1"),
  ]);
  const result = scoreTier(requirements, otherProfile, evidence);
  assert.equal(result.status, "unknown");
  assert.equal(result.components.cpu.evidence, "rendering_benchmark_only");
  assert.equal(result.components.cpu.cohort, "4.5.0/CPU");
  assert.equal(result.components.cpu.rendering_ratio, 1.2);
  assert.equal(result.score, null);
});

test("a weaker rendering proxy also stays unknown and never becomes a gaming score", () => {
  const evidence = indexBenchmarks([run(target, 200), run(replacement, 100)]);
  const result = scoreTier(requirements, otherProfile, evidence);
  assert.equal(result.status, "unknown");
  assert.equal(result.components.cpu.evidence, "rendering_benchmark_only");
  assert.equal(result.score, null);
});

test("uses documented generic CPU thresholds and will not infer clocks or family performance", () => {
  const target = { ...requirements, cpu: { options: [{ cores: 2, clock_mhz: 2000 }] } };
  const profile = (cpu) => makeProfile({ cpu, gpu: "UHD 620", ramMiB: 8192 });
  assert.equal(scoreTier(target, profile({ model: "i5-8250u", cores: 4, baseMHz: 2000 })).status, "compatible");
  assert.equal(scoreTier(target, profile({ model: "i5-8250u", cores: 4, baseMHz: 1600, maxMHz: 3400 })).status,
    "unknown");
  assert.equal(scoreTier(target, profile({ model: "i5-8250u", cores: 1, baseMHz: 2400 })).evidence,
    "insufficient_cores");
  assert.equal(scoreTier({ ...target, cpu: { options: [{ family: "intel core i5" }] } }, laptop).status, "unknown");
});

test("checks VRAM and GPU identity on the same adapter", () => {
  const target = { ...requirements, gpu: { options: [
    { model: "nvidia gtx 1050", vram_mib: 2048 },
    { model: "amd radeon hd 7850", vram_mib: 1024 },
  ] } };
  const profile = (gpus) => makeProfile({ cpu: "i5-8250u", gpus, ramMiB: 8192 });
  assert.equal(scoreTier(target, profile([{ model: "GTX 1050", vramMiB: 1024 },
    { model: "RTX 3050", vramMiB: 4096 }])).status, "unknown");
  assert.equal(scoreTier(target, profile([{ model: "Radeon 7850", vramMiB: 1024 }])).status, "compatible");
  assert.equal(scoreTier({ ...target, gpu: { options: [{ vram_mib: 2048 }] } },
    profile([{ model: "GT 1030 DDR4", vramMiB: 1024 }])).evidence, "insufficient_video_memory");
});

test("a known VRAM threshold cannot replace an unparsed GPU requirement", () => {
  const target = { ...requirements, gpu: { options: [], vram_mib: 2048, unparsed_alternative: true } };
  const profile = makeProfile({ cpu: "i5-8250u", gpu: { model: "GTX 1050", vramMiB: 4096 }, ramMiB: 8192 });
  assert.equal(scoreTier(target, profile).status, "unknown");
});

test("DirectX runtime and GPU API do not establish a Direct3D feature level", () => {
  const target = { ...requirements, gpu: { options: [{ gpu_api: "11" }], runtime_api: "12", feature_level: "11_0" } };
  const profile = (gpuDetails, directxVersions = ["12"]) => makeProfile({
    cpu: "i5-8250u", gpu: { model: "UHD 620", ...gpuDetails }, ramMiB: 8192, directxVersions,
  });
  assert.equal(scoreTier(target, profile({ directxVersions: ["11", "12"] })).status, "unknown");
  assert.equal(scoreTier(target, profile({ directxVersions: ["11"], featureLevel: "10_1" })).evidence,
    "insufficient_directx_feature_level");
  assert.equal(scoreTier(target, profile({ directxVersions: ["11"], featureLevel: "11_0" }, ["11"])).status, "unknown");
  assert.equal(scoreTier(target, profile({ directxVersions: ["11"], featureLevel: "12_1" })).status, "compatible");
});

test("validates profile and decodes nullable database rows", () => {
  assert.throws(() => makeProfile({ ramMiB: -1 }), RangeError);
  assert.throws(() => makeProfile({ platform: "proton" }), RangeError);
  assert.equal(decodeTier({ source_id: null }), null);
  assert.equal(decodeTier({ source_id: "test", cpu: null, gpu: '["intel uhd graphics 620"]' }).cpu, null);
  assert.deepEqual(makeProfile({ preferences: ["Puzzle", " puzzle ", "RPG"] }).preferences, ["puzzle", "rpg"]);
});

test("ranks compatibility, preferences, evidence score, and AppID in that order", () => {
  const results = [
    { appid: 4, status: "unknown", score: null, preference_matches: 2 },
    { appid: 3, status: "compatible", score: 100, preference_matches: 1 },
    { appid: 2, status: "unknown", score: 40, preference_matches: 2 },
    { appid: 1, status: "unknown", score: 40, preference_matches: 2 },
  ];
  assert.deepEqual(results.sort(compareRecommendations).map((result) => result.appid), [3, 1, 2, 4]);
});

test("filters preferences and native platform and retains games with missing requirements", () => {
  const db = new DatabaseSync(":memory:");
  try {
    db.exec(readFileSync(new URL("../steam_pipeline/schema.sql", import.meta.url), "utf8"));
    db.exec(`
      INSERT INTO sources VALUES ('catalogue', 'test', 'test', 'test', 'test', 'unverified');
      INSERT INTO games VALUES (1,'Puzzle',1,0,0,'catalogue'), (2,'Adventure',1,0,1,'catalogue'),
                               (3,'Retro',1,0,1,'catalogue');
      INSERT INTO preferences VALUES (1,'puzzle'), (2,'puzzle'), (2,'adventure');
    `);
    const query = db.prepare(CATALOGUE_CANDIDATES);
    const selected = query.all('["puzzle","adventure"]', "linux", 0, "linux");
    assert.deepEqual(selected.map((row) => [row.appid, row.preference_matches]), [[2, 2]]);
    assert.equal(decodeTier(selected[0]), null);
    assert.deepEqual(query.all("[]", "windows", 1, "windows").map((row) => row.appid), [1, 2, 3]);
  } finally {
    db.close();
  }
});
