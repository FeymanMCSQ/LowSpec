import assert from "node:assert/strict";
import test from "node:test";
import { assessmentFor } from "../prototype/performance/assessment.mjs";
import { cpuLogPower, gpuLogPower, ML_MODEL_VERSION, predictMlPlayability } from "../prototype/performance/ml-engine.mjs";
import { gpuMatches } from "../prototype/public/community-tests.mjs";
import { compatibilityReason } from "../prototype/public/verdict.mjs";

const json = JSON.stringify;

test("ML hardware scorer ranks GPUs and CPUs monotonically from low-spec iGPU to RTX 5090", () => {
  assert.equal(ML_MODEL_VERSION, "lowspec-ml-2.0.0");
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
