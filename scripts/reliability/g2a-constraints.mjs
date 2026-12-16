// Exposed scope controls. Exercise the unchanged assessment path and the
// explicit known-absent ISA path separately. Nothing here measures gameplay.
import { readFileSync } from "node:fs";
import { scoreTier } from "../../runtime/compatibility.mjs";
import { assessmentFor } from "../../prototype/performance/assessment.mjs";
import { searchParams } from "../../web/catalogue.mjs";

const config = searchParams(new URLSearchParams({
  cpu: "intel core i5-8265u", gpu: "intel uhd graphics 620", ram: "4", modernDirectX: "1",
}), {});
const assess = assessmentFor(config);
const isa = { cpuDetails: { known_absent_instruction_sets: ["avx2"], instruction_sets: ["sse2"] }, gpus: [] };
const controls = JSON.parse(readFileSync(0, "utf8"));
const outcomes = controls.map(({ input, path }) => {
  if (!path) return null;
  if (path.startsWith("isa-")) return scoreTier(input, isa).status === "incompatible";
  const row = { ...input, source_id: "control", era: 0,
    cpu: input.cpu && JSON.stringify(input.cpu), gpu: input.gpu && JSON.stringify(input.gpu) };
  return assess(row).type === "below";
});
console.log(JSON.stringify(outcomes));
