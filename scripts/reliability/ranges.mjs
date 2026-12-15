// Exhaustive public comparisons. No game labels or measurements.
import assert from "node:assert/strict";
import { HARDWARE_REFERENCE as ref, compareHardware } from "../../prototype/performance/model.mjs";

const result = {};
function inspect(name, comparison) {
  const row = result[name] ??= { comparisons: 0, invalid: 0, axes: 0, invalidAxes: 0 };
  const { lower, central, upper } = comparison.ratio;
  const valid = (a, b, c) => a > 0 && a <= b && b <= c && Number.isFinite(c);
  row.comparisons++;
  if (!valid(lower, central, upper)) {
    row.invalid++;
    row.firstInvalid ??= [comparison.actual, comparison.required, comparison.ratio];
  }
  for (const axes of [comparison.axes].flat()) {
    for (const { low, point, high } of Object.values(axes)) {
      row.axes++;
      if (!valid(low, point, high)) {
        row.invalidAxes++;
        row.firstInvalidAxis ??= [comparison.actual, comparison.required, low, point, high];
      }
    }
  }
}

const ids = Object.keys(ref.cpu);
for (const actual of ids) for (const required of ids) {
  const a = ref.cpu[actual], b = ref.cpu[required];
  const same = actual !== required && a.architecture === b.architecture && a.mobile === b.mobile;
  for (const cpuModel of ["combined", "single", "multi"]) {
    const part = compareHardware("cpu", actual, required, null, { extended: true, cpuModel });
    inspect("cpu-" + cpuModel, part);
    if (same && cpuModel === "combined") inspect("cpu-like-distinct", part);
  }
}

const general = Object.keys(ref.gpu).filter(id => !ref.gpu[id].hostOnly);
for (const [id, gpu] of Object.entries(ref.gpu)) {
  if (gpu.hostOnly) assert.equal(compareHardware("gpu", id, general[0], null, { extended: true }), null);
  const configurations = [];
  if (!gpu.hostOnly) {
    configurations.push(null);
    if (gpu.variants?.some(v => v.memory === "shared")) configurations.push({ memoryChannels: 1 }, { memoryChannels: 2 });
    if (id === "nvidia gtx 1050") configurations.push({ gpuAdapters: [{ model: id, vram_mib: 2048 }] });
  }
  for (const [cpu, part] of Object.entries(gpu.hosts ?? {})) {
    for (const memoryChannels of [null, 1, 2]) {
      if (memoryChannels > part.maxChannels) continue;
      configurations.push({ cpu, memoryChannels });
    }
  }
  for (const config of configurations) for (const required of general) {
    for (const gpuModel of ["roofline-plus-resource-check", "compute-bandwidth", "roofline", "envelope"]) {
      inspect("gpu-" + gpuModel, compareHardware("gpu", id, required, config, { extended: true, gpuModel }));
    }
  }
}
console.log(JSON.stringify(result, null, 2));
if (Object.values(result).some(r => r.invalid || r.invalidAxes)) process.exitCode = 1;
