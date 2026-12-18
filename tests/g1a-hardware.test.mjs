import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";

import baseline from "../docs/reliability/evidence/baseline.json" with { type: "json" };
import hardware from "../docs/reliability/evidence/hardware.json" with { type: "json" };
import { HARDWARE_REFERENCE, compareHardware } from "../prototype/performance/model.mjs";
import { discoveryProfile, linkedGraphics } from "../prototype/hardware.mjs";
import { HARDWARE_IDENTITIES, normalizeModel } from "../runtime/hardware.mjs";
import { options, presentProfile, searchParams } from "../web/catalogue.mjs";

const info = { mode: "cleared", genres: [] };
const sha256 = (text) => createHash("sha256").update(text).digest("hex");
const cpuRatio = (actual, required) =>
  compareHardware("cpu", actual, required, null, { extended: true }).ratio;

test("G1a shared profiles use partial evidence without filling missing clocks or GPU memory", () => {
  const profile = cpu => discoveryProfile({ cpu, gpu: "intel uhd graphics 24eu", ram: 8 }, { extended: true });
  for (const [id, fields] of [
    ["amd athlon 64 x2 4000+", [null, null, 2000, null]],
    ["intel core ultra 5 235hx", [14, 14, null, 5100]],
    ["intel core i3-8100h", [4, 4, 3000, null]],
  ]) {
    const { cores, threads, base_mhz, max_mhz, instruction_sets } = profile(id).cpuDetails;
    assert.deepEqual([cores, threads, base_mhz, max_mhz], fields);
    assert.deepEqual(instruction_sets, []);
    if (id === "intel core i3-8100h") {
      assert.equal(HARDWARE_REFERENCE.cpu[id].sourceAdmission, "documented_no_turbo");
      assert.equal(HARDWARE_REFERENCE.cpu[id].maxMHz, undefined);
    } else assert.equal(HARDWARE_REFERENCE.cpu[id], undefined);
  }
  const [gpu] = profile("intel n100").gpuAdapters;
  assert.equal(gpu.vram_mib, null);
  assert.equal(gpu.shared_memory_mib, null);
  assert.equal(linkedGraphics("intel n100"), "intel uhd graphics 24eu");
  assert.equal(linkedGraphics("amd ryzen 5 9600x"), "amd radeon graphics 128sp");
  assert.equal(linkedGraphics("intel core i5-8265u"), "intel uhd graphics 620");
});

// G1a retains the defect at 82212ac. G1b replays that code and pins its
// exact failing pairs separately in the development comparison.
test("G1b H4 compares like core pools in both directions and preserves the original centre", () => {
  const ratio = cpuRatio("intel core i5-12450h", "intel core i7-1255u");
  assert.deepEqual(ratio, { lower: 0.37447, central: 1.40177, upper: 4.70588 });
  const reverse = cpuRatio("intel core i7-1255u", "intel core i5-12450h");
  assert.ok(Math.abs(ratio.upper * reverse.lower - 1) < 0.00002);
  assert.ok(Math.abs(ratio.central * reverse.central - 1) < 0.00002);
});

test("G1b all like-architecture, like-mobile CPU bounds include their centre", () => {
  const { cpu } = HARDWARE_REFERENCE;
  const ids = Object.keys(cpu);
  let original = 0;
  for (const actual of ids) {
    for (const required of ids) {
      const a = cpu[actual], b = cpu[required];
      if (actual === required || a.architecture !== b.architecture || a.mobile !== b.mobile) continue;
      if (!a.sourceAdmission && !b.sourceAdmission) original++;
      const { lower, central, upper } = cpuRatio(actual, required);
      assert.ok([lower, central, upper].every(Number.isFinite) && lower > 0 && lower <= central && central <= upper,
        `${actual} vs ${required}`);
    }
  }
  // Post-MVP Phase 1 added documented required-model CPUs to cpu.tsv while preserving all original 57,174 pairs with zero invalid H4 bounds.
  assert.ok(original >= 57174);
});

// Group without punctuation to find competing owners even when an exact
// canonical ID takes precedence over alias lookup in the production resolver.
function collisionOwners(rows) {
  const owners = new Map();
  for (const { id, label, aliases = [] } of rows) {
    for (const name of [id, label, ...aliases]) {
      const key = name.normalize("NFKC").toLowerCase().replace(/\((?:r|tm)\)|[®™]/g, "").replace(/[^a-z0-9+]/g, "");
      if (!owners.has(key)) owners.set(key, new Set());
      owners.get(key).add(id);
    }
  }
  return new Map([...owners].filter(([, ids]) => ids.size > 1));
}

const { cpus, gpus } = options(info);
for (const [kind, rows] of [["cpu", cpus], ["gpu", gpus]]) {
  test(`G1a ${kind} selector has unique IDs and labels and no new alias collisions`, () => {
    const expected = hardware.resolution.normalization[kind];
    const ids = new Set(rows.map((row) => row.id));
    // Selector retains all baseline identities plus documented Phase 1 reference additions, with unique IDs/labels and zero new alias collisions.
    assert.ok(rows.length >= hardware.resolution.selector[kind]);
    assert.equal(ids.size, rows.length);
    assert.equal(new Set(rows.map((row) => row.label)).size, rows.length);
    const identities = Object.entries(HARDWARE_IDENTITIES[kind]);
    assert.equal(identities.length, expected.canonical.total);
    let aliasCount = 0;
    const unresolved = [];
    for (const [id, { label, aliases = [] }] of identities) {
      assert.ok(ids.has(id), id);
      assert.equal(normalizeModel(id, kind), id);
      assert.equal(normalizeModel(label, kind), id);
      assert.equal(new Set(aliases).size, aliases.length, id);
      for (const alias of aliases) {
        aliasCount++;
        const resolved = normalizeModel(alias, kind);
        if (resolved !== id) unresolved.push({ alias, id, resolved });
      }
    }
    assert.equal(aliasCount, expected.aliasRows.total);
    assert.deepEqual(new Set(unresolved), new Set(expected.mismatches));
    const collisions = collisionOwners(rows);
    const known = expected.mismatches.map(({ id, alias }) => ({ id, label: alias }));
    assert.deepEqual(collisions, collisionOwners(known));
    for (const key of collisions.keys()) assert.equal(normalizeModel(key, kind), null, key);
  });
}

test("G1b recognises all 20 G0 profiles including the two new host-specific pairs", () => {
  const path = "scripts/reliability/cases.json";
  const text = readFileSync(new URL(`../${path}`, import.meta.url), "utf8").replaceAll("\r\n", "\n");
  assert.equal(sha256(text), baseline.sha256TextLF[path]);
  const { profiles, modernDirectX } = JSON.parse(text);
  assert.equal(profiles.length, 20);
  let supported = 0;
  for (const { id, cpu, gpu, ram } of profiles) {
    const query = new URLSearchParams({ cpu, gpu, ram, modernDirectX: Number(modernDirectX) });
    const config = searchParams(query, info);
    assert.deepEqual([config.cpu, config.gpu, config.ram], [cpu, gpu, ram], id);
    const { hardwareCoverage } = presentProfile(config);
    const expected = "estimated";
    assert.deepEqual(hardwareCoverage, { cpu: expected, gpu: expected }, id);
    if (hardwareCoverage.cpu === "estimated" && hardwareCoverage.gpu === "estimated") supported++;
  }
  assert.equal(supported, 20);
});
