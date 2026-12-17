// Only the target field can trigger a hard failure on the Protocol C probe.
import { readFileSync } from "node:fs";
import { scoreTier } from "../../runtime/compatibility.mjs";
import { assessmentFor } from "../../prototype/performance/assessment.mjs";
import { searchParams } from "../../web/catalogue.mjs";
import profiles from "../../docs/reliability/g1b/panel.json" with { type: "json" };

const probe = {
  cpuDetails: { cores: 2, threads: 4, base_mhz: 2000, max_mhz: 2000,
    instruction_sets: ["sse2"], known_absent_instruction_sets: ["avx", "avx2"] },
  gpuAdapters: [{ vram_mib: 1024, feature_level: "11_0", apis: ["11"] }],
  ramMiB: 4096, runtimeApis: ["11"],
};

const results = JSON.parse(readFileSync(0, "utf8")).map(({ input, field, profile }) => {
  if (profile) {
    const { cpu, gpu, ram } = [...profiles.fixed, ...profiles.sampled].find(p => p.id === profile);
    const params = searchParams(new URLSearchParams({ cpu, gpu, ram, modernDirectX: 1 }), {});
    const { type, tier } = assessmentFor(params)(input);
    return { type, cpuEvidence: tier.components.cpu.evidence };
  }
  const key = field === "ram" ? "ram_mib" : field;
  return scoreTier({ [key]: input[key] }, probe).status === "incompatible";
});
console.log(JSON.stringify(results));
