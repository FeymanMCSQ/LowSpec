// Isolate the listed shortfall while matching the unrelated components.
import { readFileSync } from "node:fs";
import { scoreTier } from "../../runtime/compatibility.mjs";

const results = JSON.parse(readFileSync(0, "utf8")).map(({ input, field, probe }) => {
  const cpu = {
    model: "intel core i5-6500",
    cores: probe === "cores" ? 2 : 4,
    threads: probe === "threads" ? 4 : 8,
    base_mhz: 2500, max_mhz: 2500,
    instruction_sets: probe === "isa" ? ["sse2"] : ["sse2", "avx2"],
    known_absent_instruction_sets: probe === "isa" ? ["avx2"] : [],
  };
  const gpu = {
    model: "nvidia gtx 660", vram_mib: probe === "memory" ? 2048 : 4096,
    apis: probe === "api" ? [] : ["11"], feature_level: probe === "level" ? "10_0" : "11_0",
  };
  const requirements = { ...input, ram_mib: 2048 };
  if (field === "cpu") requirements.gpu = [gpu.model];
  else requirements.cpu = [cpu.model];
  const result = scoreTier(requirements, { cpuDetails: cpu, gpuAdapters: [gpu], ramMiB: 8192 });
  return result.status;
});
console.log(JSON.stringify(results));
