import assert from "node:assert/strict";
import test from "node:test";

import { classify } from "../prototype/discovery.mjs";
import { compareSpecifications, discoveryProfile } from "../prototype/hardware.mjs";

const profile = discoveryProfile({ cpu: "intel core i5-6500", gpu: "nvidia gtx 1050", ram: 8, modernDirectX: true });
const listed = { cpu: ["intel core i5-6500"], gpu: ["nvidia gtx 1050"], ram_mib: 4096 };
const withTier = (requirements, observed) => classify({ requirements }, profile, new Map(), observed);

test("measured evidence stays distinct from exact minimum and low FPS is not actionable", () => {
  assert.equal(withTier(listed, [{ average_fps: 42 }]).type, "tested");
  assert.equal(withTier(listed, [{ average_fps: 25 }]).actionable, false);
  assert.equal(withTier(listed).type, "minimum");
  assert.equal(withTier({ ...listed, ram_mib: 16384 }).type, "below");
  assert.equal(withTier(null).type, "unknown");
});

test("the estimate requires comparable published specs and never replaces independent checks", () => {
  assert.ok(compareSpecifications("cpu", "intel core i5-6500", "intel core i5-6400"));
  assert.equal(compareSpecifications("cpu", "intel core i5-6400", "intel core i5-6500"), null);
  assert.equal(compareSpecifications("cpu", "intel core i3-8100", "intel core i5-6400"), null);
  assert.equal(compareSpecifications("gpu", "nvidia gtx 1050", "nvidia gt 1030 gddr5"), null);
  assert.equal(withTier({ ...listed, cpu: ["intel core i5-6400"] }).type, "likely");
  assert.equal(withTier({ ...listed, cpu: ["intel core i5-6400"], ram_mib: 16384 }).type, "below");
  assert.equal(withTier({ ...listed, cpu: ["intel core i5-6400", "intel core i5-6500"] }).type, "minimum");
});

test("a compound VRAM and DirectX requirement needs evidence for both", () => {
  const game = { ...listed, gpu: { options: [{ vram_mib: 1024, gpu_api: "10" }] } };
  assert.equal(withTier(game).type, "unknown");
});
