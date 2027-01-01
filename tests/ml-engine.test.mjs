import assert from "node:assert/strict";
import test from "node:test";
import { assessmentFor } from "../prototype/performance/assessment.mjs";
import { cpuLogPower, genreTierFromMask, gpuLogPower, ML_MODEL_VERSION, predictMlPlayability } from "../prototype/performance/ml-engine.mjs";
import { gpuMatches } from "../prototype/public/community-tests.mjs";
import { compatibilityReason, verdictLabel } from "../prototype/public/verdict.mjs";

const json = JSON.stringify;

test("ML hardware scorer ranks GPUs and CPUs monotonically from low-spec iGPU to RTX 5090", () => {
  assert.equal(ML_MODEL_VERSION, "lowspec-ml-3.0.0");
  const gpuOrder = [
    ["intel hd graphics 4000", "intel core i5-3320m"],
    ["intel uhd graphics 620", "intel core i5-8265u"],
    ["nvidia gt 1030 gddr5", null],
    ["intel iris xe 80 eu", "intel core i5-1240p"],
    ["nvidia gtx 1060 6gb", null],
    ["nvidia geforce rtx 3060 12gb", null],
    ["nvidia rtx 5090", null],
  ].map(([gpu, cpu]) => gpuLogPower(gpu, cpu));
  for (let i = 1; i < gpuOrder.length; i++) {
    assert.ok(gpuOrder[i] > gpuOrder[i - 1], `Expected monotonic GPU power at index ${i}`);
  }
  assert.ok(cpuLogPower("intel core i9-14900") > cpuLogPower("intel core i5-8265u"));
  assert.equal(gpuLogPower("unlisted:Fake GPU 9999"), null);
});

test("Hybrid ML engine rescues missing-GPU-model Steam games and surfaces transparent ML copy", () => {
  const tf2 = {
    source_id: "steam-full-market",
    cpu: json({ options: [{ clock_mhz: 1700 }] }),
    gpu: json({ options: [], runtime_api: "8.1" }),
    ram_mib: 512, gpu_vram_condition: 0, extra_hardware_conditions: 0, era: 1,
  };
  const rtx5090 = assessmentFor({ cpu: "intel core i9-14900", gpu: "nvidia rtx 5090", ram: 128, modernDirectX: true });
  const res = rtx5090(tf2);
  assert.equal(res.type, "likely");
  assert.equal(res.tier.mlEstimate.applied, true);
  assert.equal(res.tier.mlEstimate.demandSource, "gbdt_fallback");
  assert.ok(res.tier.mlEstimate.probability >= 0.9);
  assert.match(compatibilityReason(res), /ML playability estimate: \d+% match/);
});

test("Hybrid ML engine never overrides hard RAM/VRAM/unlisted-hardware safety gates", () => {
  const highEnd = { cpu: "intel core i9-14900", gpu: "nvidia rtx 5090", ram: 4, modernDirectX: true };
  const heavyRam = {
    source_id: "steam-full-market",
    cpu: json(["amd ryzen 3 3300x"]),
    gpu: json(["nvidia gtx 1060"]),
    ram_mib: 12288, gpu_vram_condition: 0, extra_hardware_conditions: 0, era: 3,
  };
  assert.equal(assessmentFor(highEnd)(heavyRam).type, "below");

  const unlisted = assessmentFor({ cpu: "intel core i5-1240p", gpu: "unlisted:Unknown Card", ram: 16, modernDirectX: true });
  assert.equal(unlisted(heavyRam).type, "unknown");
  assert.equal(predictMlPlayability({ gpu: ["nvidia gtx 1060"], ram_mib: 8192 }, { cpu: "intel core i5-1240p", gpus: ["unlisted:Unknown Card"], ramMiB: 16384 }, 3), null);
});

test("Pass-2 fixes: single-channel N100 scaling, display-label GPU matching, and high-RAM missing-RAM headroom", () => {
  // Single-channel 6W N100 UHD 24EU stays between HD 4000 and dual-channel UHD 620
  const pHd4000 = gpuLogPower("intel hd graphics 4000", "intel core i5-3320m");
  const pN100 = gpuLogPower("intel uhd graphics 24eu", "intel n100");
  const pUhd620 = gpuLogPower("intel uhd graphics 620", "intel core i5-8265u");
  assert.ok(pN100 > pHd4000 && pN100 < pUhd620, `Expected HD4000 (${pHd4000}) < N100 (${pN100}) < UHD620 (${pUhd620})`);

  // Formatted detail-page GPU labels match raw community-tests.json GPU IDs
  assert.equal(gpuMatches("Intel Iris Xe · 80 EU", "intel iris xe 80 eu"), true);
  assert.equal(gpuMatches("NVIDIA GeForce GTX 750 Ti · desktop", "nvidia gtx 750 ti"), true);
  assert.equal(gpuMatches("GeForce GTX 1050 · 2 GB desktop", "nvidia gtx 1050 2gb"), true);
  assert.equal(gpuMatches("GeForce GT 1030 · GDDR5", "nvidia gt 1030 gddr5"), true);
  assert.equal(gpuMatches("Intel UHD Graphics 24 EU", "intel uhd graphics 24eu"), true);
  assert.equal(gpuMatches("AMD Radeon RX Vega 8", "amd radeon vega 8"), true);
  assert.equal(gpuMatches("Intel HD Graphics 4000", "intel iris xe 80 eu"), false);

  // Missing Steam RAM line with >=16 GiB host RAM and huge GPU headroom clears cleanly
  const missingRamRow = {
    source_id: "steam-full-market",
    cpu: json(["intel core i5-7400"]),
    gpu: json(["nvidia gtx 1050"]),
    ram_mib: null, gpu_vram_condition: 0, extra_hardware_conditions: 0, era: 3,
  };
  const rig16 = assessmentFor({ cpu: "intel core i9-14900", gpu: "nvidia rtx 5090", ram: 16, modernDirectX: true });
  assert.equal(rig16(missingRamRow).type, "likely");
});

test("ML v3 tag-aware visual tier rescues pure 2D indie games and uses honest borderline copy", () => {
  // Steam tags classify 2D/Visual Novel/Point & Click as tier 0 even when genre mask is generic Indie/Casual/Adventure (1552)
  assert.equal(genreTierFromMask(1552, '["Indie","Casual","Adventure","Visual Novel","2D","Point & Click"]'), 0);
  // 2D open-world sandboxes (Terraria/Stardew/RimWorld) stay tier 0, while 3D games and first-person walking sims are blocked from tier 0
  assert.equal(genreTierFromMask(1074529299, '["2D","Pixel Graphics","Open World","Sandbox"]'), 0);
  assert.equal(genreTierFromMask(4195476, '["Card Game","Deckbuilding","3D","First-Person","2D"]'), 3);
  assert.equal(genreTierFromMask(1040, '["Walking Simulator","First-Person","Visual Novel","Indie"]'), 3);

  // Florence-like 2D interactive fiction with unparsed GPU string clears to likely on UHD 620
  const florenceLike = {
    source_id: "steam-full-market",
    cpu: json({ options: [{ family: "intel core i5" }] }),
    gpu: json({ options: [], runtime_api: "11" }),
    ram_mib: 4096, gpu_vram_condition: 0, extra_hardware_conditions: 0, era: 3,
    genre_mask: 1552,
    card_tags: '["Indie","Casual","Adventure","Visual Novel","Point & Click","2D"]',
  };
  const uhd620 = assessmentFor({ cpu: "intel core i5-8250u", gpu: "intel uhd graphics 620", ram: 8, modernDirectX: true });
  const florenceRes = uhd620(florenceLike);
  assert.equal(florenceRes.type, "likely");
  assert.equal(florenceRes.tier.mlEstimate.genreTier, 0);
  assert.ok(florenceRes.tier.mlEstimate.probability >= 0.9);

  // Pure 2D game with unparsed CPU string + DX-only GPU promotes cleanly when RAM meets and ML >= 72%
  const omoriLike = {
    source_id: "steam-full-market",
    cpu: json({ options: [] }),
    gpu: json({ options: [], runtime_api: "9.0c" }),
    ram_mib: 4096, gpu_vram_condition: 0, extra_hardware_conditions: 0, era: 3,
    genre_mask: 1170,
    card_tags: '["RPG","Pixel Graphics","RPGMaker","Hand-drawn","2D"]',
  };
  assert.equal(uhd620(omoriLike).type, "likely");

  // Borderline badge uses "Playable with tweaks" and GBDT fallback borderline copy does not falsely cite Steam's 1080p minimum
  const fakeBorderlineFallback = {
    type: "borderline",
    tier: {
      confidence: { level: "estimated", assessedComponents: 3, incompleteComponents: 1 },
      components: { cpu: { state: "meets" }, gpu: { state: "meets", capabilityOnly: true }, ram: { state: "meets" } },
      mlEstimate: { applied: true, probability: 0.62, demandSource: "gbdt_fallback" },
    },
  };
  assert.equal(verdictLabel(fakeBorderlineFallback), "Playable with tweaks");
  assert.match(compatibilityReason(fakeBorderlineFallback), /publisher GPU spec incomplete/i);
  assert.doesNotMatch(compatibilityReason(fakeBorderlineFallback), /1080p minimum/i);
});
