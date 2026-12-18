import assert from "node:assert/strict";
import test from "node:test";
import { assessmentFor } from "../prototype/performance/assessment.mjs";
import { HARDWARE_REFERENCE } from "../prototype/performance/model.mjs";

test("Phase 1 per-model GPU capabilities enforce documented OpenGL and Vulkan ceilings strictly", () => {
  const uhd620 = assessmentFor({ cpu: "intel core i5-8250u", gpu: "intel uhd graphics 620", ram: 8, modernDirectX: true });
  const hd4000 = assessmentFor({ cpu: "intel core i5-3317u", gpu: "intel hd graphics 4000", ram: 4, modernDirectX: true });

  const ogl45Game = {
    source_id: "steam-full-market",
    cpu: JSON.stringify(["intel core 2 duo e8400"]),
    gpu: JSON.stringify({ options: [{ opengl: "4.5" }], unparsed_alternative: false }),
    ram_mib: 2048,
    gpu_vram_condition: 0,
    extra_hardware_conditions: 0,
    era: 2,
  };
  const uhdOgl = uhd620(ogl45Game);
  const hd4Ogl = hd4000(ogl45Game);
  assert.equal(uhdOgl.tier.components.gpu.state, "meets");
  assert.equal(uhdOgl.tier.components.gpu.evidence, "listed_opengl_support");
  // HD 4000 max Windows OpenGL is 4.0 -> OpenGL 4.5 MUST fail hard as below!
  assert.equal(hd4Ogl.type, "below");
  assert.equal(hd4Ogl.tier.components.gpu.evidence, "insufficient_opengl");

  const vulkanGame = {
    source_id: "steam-full-market",
    cpu: JSON.stringify(["intel core 2 duo e8400"]),
    gpu: JSON.stringify({ options: [{ vulkan: "1.2" }], unparsed_alternative: false }),
    ram_mib: 2048,
    gpu_vram_condition: 0,
    extra_hardware_conditions: 0,
    era: 2,
  };
  assert.equal(uhd620(vulkanGame).tier.components.gpu.evidence, "listed_vulkan_support");
  // HD 4000 has no Windows Vulkan support -> MUST fail hard as below!
  assert.equal(hd4000(vulkanGame).type, "below");
  assert.equal(hd4000(vulkanGame).tier.components.gpu.evidence, "unsupported_vulkan");
});

test("Phase 1 required-model hardware references include top P0/P1 missing GPUs and CPUs", () => {
  for (const gpu of ["intel arc a580", "amd radeon hd 3850", "amd radeon hd 4870", "amd radeon hd 2600", "nvidia geforce 8800 gts", "intel uhd graphics 730"]) {
    assert.ok(HARDWARE_REFERENCE.gpu[gpu], `Missing GPU reference: ${gpu}`);
  }
  for (const cpu of ["amd phenom x3 8750", "intel core i3-2100t", "intel core 2 duo e8200", "intel core i3-6300", "intel core i3-4150"]) {
    assert.ok(HARDWARE_REFERENCE.cpu[cpu], `Missing CPU reference: ${cpu}`);
  }
});
