// Fill only unrelated components with known matches so an erased requirement
// cannot hide behind an unrelated unknown. Keep the shipping assessor intact.
import { readFileSync } from "node:fs";
import { scoreTier } from "../../runtime/compatibility.mjs";

const results = JSON.parse(readFileSync(0, "utf8")).map(({ input, probe, field }) => {
  const profile = {
    cpuDetails: { model: "intel core i5-6500", cores: probe === "cores" ? 2 : 4,
      instruction_sets: probe === "cores" ? ["avx2","sse2"] : ["sse2"],
      known_absent_instruction_sets: probe === "cores" ? [] : ["avx2"] },
    gpuAdapters: [{ model: "nvidia gtx 660", vram_mib: probe === "capacity" ? 2048 : 4096, apis: [] }],
    ramMiB: probe === "ram" ? 4096 : 8192,
  };
  const requirements = { ...input };
  if (field !== "cpu") requirements.cpu = [profile.cpuDetails.model];
  if (field !== "gpu") requirements.gpu = [profile.gpuAdapters[0].model];
  if (field !== "ram") requirements.ram_mib = 2048;
  const { status, evidence } = scoreTier(requirements, profile);
  return { status, evidence };
});
console.log(JSON.stringify(results));
