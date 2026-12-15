import assert from "node:assert/strict";
import test from "node:test";

import { classify } from "../prototype/discovery.mjs";
import { discoveryProfile, LOW_END_CONFIGS } from "../prototype/hardware.mjs";
import { compareHardware, HARDWARE_REFERENCE, modelComparator } from "../prototype/performance/model.mjs";
import { makeProfile, scoreTier } from "../runtime/compatibility.mjs";

const reference = HARDWARE_REFERENCE;
const parts = LOW_END_CONFIGS.map((config) => discoveryProfile({ ...config, modernDirectX: true }));
const noBenchmarks = new Map();
const classifyTier = (requirements, profile = parts[5]) => classify({ requirements }, profile, noBenchmarks);

test("tracked device IDs round-trip through profile normalization and all six have numerical resources", () => {
  for (const config of LOW_END_CONFIGS) {
    const normalized = discoveryProfile(config);
    assert.equal(normalized.cpu, config.cpu);
    assert.deepEqual(normalized.gpus, [config.gpu]);
  }
  for (const id of Object.keys(reference.cpu)) {
    assert.equal(makeProfile({ cpu: id }).cpu, id);
    assert.ok(reference.cpu[id].derived.multiThread.point > 0);
  }
  for (const id of Object.keys(reference.gpu)) {
    assert.deepEqual(makeProfile({ gpu: id }).gpus, [id]);
    const record = reference.gpu[id];
    const host = record.hostOnly ? { cpu: Object.keys(record.hosts)[0] } : null;
    if (host) assert.equal(compareHardware("gpu", id, "nvidia gtx 970"), null);
    assert.equal(typeof compareHardware("gpu", id, "nvidia gtx 970", host).ratio.central, "number");
  }
});

test("held-out SPEC records are never CPU calibration inputs", () => {
  const parts = Object.values(reference.cpu);
  const fitted = new Set(parts.flatMap(({ derived }) => derived.architectureAnchors));
  for (const [id, spec] of Object.entries(reference.cpu)) {
    if (spec.measured.integerThroughput?.split === "heldout") assert.equal(fitted.has(id), false);
  }
  assert.equal(fitted.size, 31);
});

test("cross-architecture CPU estimates separate single-thread and multithread and can abstain", () => {
  const result = compareHardware("cpu", "intel core i5-6500", "intel core 2 duo e4500");
  assert.equal(result.status, "strong");
  assert.ok(result.axes.multiThread.point > result.axes.singleThread.point);
  assert.equal(compareHardware("cpu", "amd ryzen 7 5800h", "intel core i5-4590").status, "borderline");
  assert.equal(compareHardware("cpu", "intel core i5-6500", "intel core i9-14900ks"), null);
});

test("modern desktop resources retain hybrid cores, video memory and capability floors", () => {
  const profile = discoveryProfile({ cpu: "intel core i7-13700k", gpu: "nvidia rtx 4060", ram: 32 }, { extended: true });
  assert.equal(reference.cpu[profile.cpu].performanceCores, 8);
  assert.equal(profile.gpuAdapters[0].vram_mib, 8192);
  assert.equal(profile.gpuAdapters[0].feature_level, "12_0");
  assert.equal(profile.gpuAdapters[0].feature_level_is_floor, true);
  assert.ok(compareHardware("cpu", profile.cpu, "intel core i5-6500", profile, { extended: true }).ratio.central > 1);
  assert.ok(compareHardware("gpu", profile.gpus[0], "nvidia gtx 970", profile, { extended: true }).ratio.central > 1);
  const laptop = discoveryProfile({ cpu: "amd ryzen 7 5800h", gpu: "nvidia rtx 3060 laptop gpu", ram: 16 }, { extended: true });
  assert.equal(laptop.gpuAdapters[0].vram_mib, 6144);
  assert.match(compareHardware("gpu", laptop.gpus[0], "nvidia gtx 970", laptop, { extended: true }).laptopPowerAssumption, /power limit/);
});

test("a known capability floor never becomes a claimed mandatory shortfall", () => {
  const hardware = { cpu: "intel core i5-8250u", ramMiB: 16384,
    gpu: { model: "nvidia rtx 4060", featureLevel: "12_0", featureLevelIsFloor: true,
      vramMiB: 8192, vramMiBIsFloor: true } };
  const profile = makeProfile(hardware);
  const required = { cpu: [profile.cpu], ram_mib: 2048,
    gpu: { options: [{ model: profile.gpus[0], feature_level: "12_1", vram_mib: 10240 }] } };
  assert.equal(scoreTier(required, profile).status, "unknown");
  const exact = makeProfile({ ...hardware, gpu: { ...hardware.gpu, featureLevelIsFloor: false, vramMiBIsFloor: false } });
  assert.equal(scoreTier(required, exact).status, "incompatible");
});

test("GT 1030 memory SKUs are separate and ambiguous bare names retain both", () => {
  const gddr5 = "nvidia gt 1030 gddr5";
  const ddr4 = "nvidia gt 1030 ddr4";
  const fast = compareHardware("gpu", gddr5, ddr4, parts[4], { gpuModel: "roofline" });
  assert.ok(fast.ratio.central > 1.2);
  assert.ok(fast.axes[0].bandwidth.point > fast.axes[0].compute.point);
  const bare = compareHardware("gpu", gddr5, "nvidia gt 1030", parts[4]);
  assert.equal(bare.axes.length, 2);
  assert.equal(bare.status, "borderline");
});

test("known memory channels change host-specific shared bandwidth without inventing dedicated memory", () => {
  const one = { ...parts[2], memoryChannels: 1 };
  const two = { ...parts[2], memoryChannels: 2 };
  const required = "intel hd graphics 4000";
  const compare = (part) => compareHardware("gpu", part.gpus[0], required, part);
  assert.equal(compare(parts[2]).axes[0].bandwidth.low, compare(one).axes[0].bandwidth.low);
  assert.equal(compare(two).axes[0].bandwidth.low, 2 * compare(one).axes[0].bandwidth.low);
  assert.equal(one.gpuAdapters[0].vram_mib, null);
  assert.equal(reference.gpu[one.gpus[0]].hosts[one.cpu].clockMHz[1], 1300);
});

test("shared GPU memory can satisfy explicitly shared thresholds when the profile supplies the capacity", () => {
  const base = { cpu: "i5-3317u", ramMiB: 4096,
    gpu: { model: "HD 4000", sharedVideoMemoryMiB: 1024 } };
  const profile = makeProfile(base);
  const option = { model: profile.gpus[0], vram_mib: 1024 };
  const req = { cpu: [profile.cpu], gpu: { options: [option] }, ram_mib: 2048 };
  assert.equal(classifyTier(req, profile).classification, "unknown");
  assert.equal(classifyTier({ ...req, gpu: { options: [{ ...option, shared_memory_allowed: true }] } }, profile).classification,
    "documented_minimum");
});

test("exact alternatives dominate estimates and a separately unresolved OR blocks an estimated failure", () => {
  const profile = parts[0];
  const req = { cpu: [profile.cpu], ram_mib: 2048 };
  const mixed = { options: [{ model: "nvidia gtx 970" }, { model: profile.gpus[0] }] };
  assert.equal(classifyTier({ ...req, gpu: mixed }, profile).classification, "documented_minimum");
  mixed.options.pop();
  assert.equal(classifyTier({ ...req, gpu: mixed }, profile).classification, "below_estimated");
  assert.equal(classifyTier({ ...req, gpu: { ...mixed, unparsed_alternative: true } }, profile).classification, "unknown");
});

test("mandatory constraints override estimates and unverified conditions suppress positive and borderline results", () => {
  const profile = parts[0];
  const exactCpu = { model: profile.cpu };
  const cpu = { options: [{ ...exactCpu, instruction_sets: ["avx2"] }] };
  const gpu = { options: [{ model: profile.gpus[0] }] };
  const requirements = { cpu, gpu, ram_mib: 4096 };
  assert.equal(classifyTier(requirements, profile).tier.evidence, "unsupported_instruction_set");
  const feature = { ...requirements, cpu: { options: [exactCpu] }, gpu: { ...gpu, feature_level: "12_0" } };
  assert.equal(classifyTier(feature, profile).tier.evidence, "insufficient_directx_feature_level");
  const borderline = { ...requirements, cpu: { options: [exactCpu] }, gpu: ["intel hd graphics 3000"] };
  assert.equal(classifyTier(borderline, profile).classification, "borderline");
  assert.equal(classifyTier({ ...borderline, extra_hardware_conditions: true }, profile).classification, "unknown");
  const score = scoreTier({ ...borderline, gpu: { options: [{ model: "intel hd graphics 3000" }], runtime_api: "9.0c" } },
    profile, noBenchmarks, modelComparator(profile));
  assert.equal(score.status, "unknown");
  assert.equal(score.components.gpu.evidence, "unassessed_directx_runtime");
});
