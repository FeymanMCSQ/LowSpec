import assert from "node:assert/strict";
import test from "node:test";
import { compareHardware, gpuCapabilities, HARDWARE_REFERENCE as ref } from "../prototype/performance/model.mjs";
import { discoveryProfile } from "../prototype/hardware.mjs";

const gpu = (id, cpu, memoryChannels) =>
  compareHardware("gpu", id, "nvidia gtx 970", { cpu, memoryChannels }, { extended: true });
const bounded = ({ lower, central, upper }) => lower > 0 && lower <= central && central <= upper && Number.isFinite(upper);

test("host-only GPU references require their exact CPU, including on the requirement side", () => {
  for (const [id, host, wrong] of [
    ["intel uhd graphics 24eu", "intel n100", "intel n200"],
    ["amd radeon graphics 128sp", "amd ryzen 5 9600x", "amd ryzen 7 9700x"],
  ]) {
    assert.ok(bounded(gpu(id, host).ratio));
    assert.equal(gpu(id, wrong), null);
    assert.equal(gpu(id), null);
    assert.deepEqual(gpuCapabilities(id, { cpu: wrong }), {});
    assert.equal(compareHardware("gpu", "nvidia gtx 970", id, { cpu: host }), null);
    const value = ref.gpu[id].hosts[host];
    assert.equal(value.clockMHz[0], null);
    assert.equal(value.vramMiB, undefined);
    assert.equal(value.memory, "shared");
  }
});

test("N100 E cores are usable and single-channel bandwidth cannot double", () => {
  const cpu = ref.cpu["intel n100"];
  assert.equal(cpu.performanceCores, 0);
  assert.equal(cpu.efficiencyCores, 4);
  assert.ok(cpu.derived.multiThread.range[0] > 0);
  const id = "intel uhd graphics 24eu";
  assert.deepEqual(gpu(id, "intel n100").ratio, gpu(id, "intel n100", 1).ratio);
  assert.equal(gpu(id, "intel n100", 2), null);
  assert.deepEqual(ref.gpu[id].hosts["intel n100"].derived.bandwidth, [12.8,38.4]);
  assert.equal(ref.gpu[id].hosts["intel n100"].lanes, 192);
});

test("a UHD 620 host override does not leak into a family or a different notebook", () => {
  const id = "intel uhd graphics 620";
  assert.deepEqual(ref.gpu[id].hosts["intel core i5-8265u"].memoryMTps, [2133,2400]);
  assert.deepEqual(ref.gpu[id].hosts["intel core i5-8250u"].memoryMTps, [1866,2400]);
  assert.deepEqual(gpu(id, "intel core i5-7200u").ratio, gpu(id).ratio);
  assert.notDeepEqual(gpu(id, "intel core i5-8265u").ratio, gpu(id).ratio);
  const profile = discoveryProfile({ cpu: "intel core i5-8265u", gpu: id, ram: 16 }, { extended: true });
  assert.equal(profile.memoryChannels, null);
  assert.equal(profile.gpuAdapters[0].vram_mib, null);
});

test("new admissions keep absent instructions, notebook power and board capacity unresolved", () => {
  const profile = discoveryProfile({ cpu: "amd ryzen 5 9600x", gpu: "amd radeon rx 6600m", ram: 16 }, { extended: true });
  assert.deepEqual(profile.cpuDetails.instruction_sets, []);
  assert.equal(profile.gpuAdapters[0].vram_mib, null);
  assert.match(gpu(profile.gpus[0], profile.cpu).laptopPowerAssumption, /unknown/);
  assert.equal(ref.gpu["intel arc a770"], undefined);
  assert.equal(ref.cpu["amd ryzen 5 8500g"], undefined);
  assert.equal(ref.cpu["intel core i3-6100t"], undefined);
});

test("reciprocal rates remain finite on different hybrid, efficiency and uniform CPUs", () => {
  const sample = ["intel core i7-1255u","intel core i5-12450h","intel core i5-13420h","intel n100",
    "amd ryzen 5 9600x","intel core i3-8100h","amd a10-5800k","intel core i5-540um","intel core i7-620um"];
  for (const a of sample) for (const b of sample) for (const cpuModel of ["combined", "single", "multi"]) {
    const compare = (x,y) => compareHardware("cpu",x,y,null,{extended:true,cpuModel}).ratio;
    const f = compare(a,b), r = compare(b,a);
    assert.ok(bounded(f) && bounded(r), a + " vs " + b);
    for (const [left, right] of [[f.central,r.central], [f.lower,r.upper], [f.upper,r.lower]]) {
      assert.ok(Math.abs(left * right - 1) <= 0.000006 * (left + right));
    }
  }
});

test("a single-point GPU roofline ratio survives final rounding", () => {
  const result = compareHardware("gpu","nvidia geforce 8300 gs","nvidia geforce 8800 ultra",null,{gpuModel:"roofline"});
  assert.ok(bounded(result.ratio));
  assert.equal(result.ratio.lower, result.ratio.upper);
});
