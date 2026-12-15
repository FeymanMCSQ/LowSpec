// Development controls only. They exercise the same model IDs as the selector.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { MODEL_VERSION } from "../prototype/performance/model.mjs";
import { readHardwareName } from "../runtime/hardware.mjs";
import { sqliteBinding } from "../web/sqlite-binding.mjs";
import worker from "../web/worker.mjs";
import { discoveryProfile, linkedGraphics } from "../prototype/hardware.mjs";
import { parseDxDiag } from "../prototype/public/dxdiag.mjs";
import { findReportedModel, hostGraphics, reportedAdapters } from "../prototype/public/hardware-ui.mjs";
import { needsMeasuredHardware, options, presentProfile, searchParams } from "../web/catalogue.mjs";

const info = { mode: "cleared", genres: [] };
const { cpus, gpus } = options(info);
const params = (cpu, gpu) => new URLSearchParams({ cpu, gpu, ram: 16 });
const api = (cpu, gpu) => searchParams(params(cpu, gpu), info);
const direct = (cpu, gpu, memoryChannels) =>
  discoveryProfile({ cpu, gpu, ram: 16, memoryChannels }, { extended: true });

function readReport(cpu, ...names) {
  const lines = ["Processor: " + cpu, "Memory: 16384MB RAM", ...names.map(name => "Card name: " + name)];
  const report = parseDxDiag(new TextEncoder().encode(lines.join("\r\n")));
  const processor = findReportedModel(report.cpu, cpus);
  assert.equal(report.ram, 16);
  return { processor, adapters: reportedAdapters(report.gpus, processor, gpus) };
}

test("host links resolve the same generic report in API, direct and DxDiag paths", () => {
  for (const [cpu, gpu, processorId, adapterId] of [
    ["AMD Ryzen 5 9600X 6-Core Processor", "AMD Radeon(TM) Graphics", "amd ryzen 5 9600x", "amd radeon graphics 128sp"],
    ["Intel(R) Core(TM) i5-8265U CPU @ 1.60GHz", "Intel(R) UHD Graphics", "intel core i5-8265u", "intel uhd graphics 620"],
    ["Intel Processor N100", "Intel® UHD Graphics", "intel n100", "intel uhd graphics 24eu"],
    ["12th Gen Intel(R) Core(TM) i5-1240P", "Intel(R) Iris(R) Xe Graphics", "intel core i5-1240p", "intel iris xe 80 eu"],
    ["Intel Core i7-1165G7", "Intel Iris Xe Graphics", "intel core i7-1165g7", "intel iris xe 96 eu"],
    ["AMD Ryzen 7 5700U with Radeon Graphics", "AMD Radeon Graphics", "amd ryzen 7 5700u", "amd radeon vega 8"],
    ["AMD Ryzen 5 5500U with Radeon Graphics", "AMD Radeon Vega Graphics", "amd ryzen 5 5500u", "amd radeon vega 7"],
    ["AMD Ryzen 7 7840HS w/ Radeon 780M Graphics", "AMD Radeon Graphics", "amd ryzen 7 7840hs", "amd radeon 780m"],
  ]) {
    const { processor, adapters } = readReport(cpu, gpu);
    assert.equal(processor?.id, processorId, cpu);
    assert.equal(linkedGraphics(processorId), adapterId, cpu);
    assert.equal(adapters[0].model?.id, adapterId, gpu);
    assert.equal(needsMeasuredHardware(params(cpu, gpu)), false);
    const actual = api(cpu, gpu);
    assert.deepEqual([actual.cpu, actual.gpu], [processorId, adapterId]);
    const profile = direct(cpu, gpu);
    assert.deepEqual([profile.cpu, ...profile.gpus], [processorId, adapterId]);
    assert.equal(profile.memoryChannels, null);
    assert.equal(profile.gpuAdapters[0].vram_mib, null);
    assert.equal(profile.gpuAdapters[0].shared_memory_mib, null);
  }
});

test("unsupported hosts and incompatible family labels cannot supply an iGPU", () => {
  for (const [cpu, gpu] of [
    ["Unknown Processor", "AMD Radeon Graphics"], ["AMD Ryzen 5 5600X", "AMD Radeon Graphics"],
    ["AMD Ryzen 5 9600X", "AMD Radeon RX Graphics"], ["AMD Ryzen 5 9600X", "AMD Radeon Vega Graphics"],
    ["Intel Core i5", "Intel Iris Xe Graphics"], ["Intel N100", "Intel Iris Xe Graphics"],
    ["Intel Core i7-1165G7", "Intel UHD Graphics"], ["AMD Ryzen 7 5700U", "Intel UHD Graphics"],
    ["AMD Ryzen 5 9600X", "AMD Radeon Graphics / NVIDIA"],
  ]) {
    assert.ok(api(cpu, gpu).gpu.startsWith("unlisted:"), gpu);
    assert.deepEqual(direct(cpu, gpu).gpus, []);
    assert.equal(readReport(cpu, gpu).adapters[0].model, null);
  }
});

test("explicit variants win and unrelated CPUs never borrow host-only graphics coverage", () => {
  for (const [cpu, gpu, expected] of [
    ["Intel Core i5-8265U", "Intel UHD Graphics 24EU", "intel uhd graphics 24eu"],
    ["Intel N100", "AMD Radeon Graphics 128SP", "amd radeon graphics 128sp"],
  ]) {
    const { processor, adapters } = readReport(cpu, gpu);
    assert.equal(hostGraphics(gpu, processor), null);
    assert.equal(adapters[0].model?.id, expected);
    const config = api(cpu, gpu);
    assert.equal(config.gpu, expected);
    assert.equal(presentProfile(config).hardwareCoverage.gpu, "incomplete");
    assert.equal(direct(cpu, gpu).gpuAdapters[0].feature_level, null);
  }
  assert.equal(api("Intel N100", "Intel UHD Graphics 620").gpu, "intel uhd graphics 620");
  assert.equal(api("Intel Core i5-1240P", "Intel Iris Xe MAX Graphics").gpu, "intel iris xe max graphics");
  assert.equal(api("AMD Ryzen 5 9600X", "NVIDIA GeForce RTX 3050 Laptop GPU").gpu, "nvidia rtx 3050 laptop gpu");
});

test("one recognised adapter does not hide a second unknown adapter or pick the first API value", () => {
  const cpu = "AMD Ryzen 5 9600X";
  const gpu = "AMD Radeon Graphics";
  const unknown = "Unlisted Dedicated Graphics";
  for (const names of [[gpu, unknown], [unknown, gpu]]) {
    const { adapters } = readReport(cpu, ...names);
    assert.deepEqual(adapters.map(x => x.name), names);
    assert.equal(adapters.find(x => x.name === unknown).model, null);
    assert.equal(adapters.find(x => x.name === gpu).model.id, "amd radeon graphics 128sp");
    const query = params(cpu, names[0]);
    query.append("gpu", names[1]);
    assert.throws(() => searchParams(query, info), /Choose one processor/);
  }
  const conflicting = params(cpu, gpu);
  conflicting.append("cpu", "Intel N100");
  assert.throws(() => searchParams(conflicting, info), /Choose one processor/);
});

test("unqualified GTX 1050 reports cannot activate the selector's desktop 2 GB default", () => {
  const cpu = "Intel Core i5-6500";
  const name = "NVIDIA GeForce GTX 1050";
  assert.equal(readReport(cpu, name).adapters[0].model, null);
  assert.ok(api(cpu, name).gpu.startsWith("unlisted:"));
  assert.equal(direct(cpu, name).gpuAdapters[0].vram_mib, null);
  assert.equal(api(cpu, name + " 3GB").gpu, "nvidia gtx 1050 3gb");
  assert.equal(api(cpu, name + " Laptop GPU").gpu, "nvidia gtx 1050 laptop gpu");
  const id = "nvidia gtx 1050";
  assert.equal(api(cpu, gpus.find(x => x.id === id).label).gpu, id);
  assert.equal(direct(cpu, id).gpuAdapters[0].vram_mib, 2048);
});

test("a desktop reference cannot be inferred from an unqualified display name shared with a laptop", () => {
  const cpu = "Intel Core i5-8265U";
  for (const name of ["AMD Radeon RX 540", "AMD Radeon RX Vega 56", "NVIDIA GeForce RTX 3050"]) {
    const board = gpus.find(item => item.label === name + " · desktop");
    assert.ok(board?.requiresVariant, name);
    assert.equal(readReport(cpu, name).adapters[0].model, null);
    assert.ok(api(cpu, name).gpu.startsWith("unlisted:"));
    assert.equal(direct(cpu, name).gpuAdapters[0].vram_mib, null);
    assert.equal(api(cpu, board.label).gpu, board.id);
    assert.equal(api(cpu, name + " Laptop GPU").gpu, board.id + " laptop gpu");
  }
});

test("every selector ID round-trips while unlisted free text remains restricted", () => {
  const ids = new Set(gpus.map(({ id }) => id));
  for (const { id, integratedGpu } of cpus) {
    assert.equal(api(id, "intel uhd graphics 620").cpu, id);
    if (integratedGpu) assert.ok(ids.has(integratedGpu), id);
  }
  for (const gpu of ids) assert.equal(api("intel n100", gpu).gpu, gpu);
  assert.equal(readHardwareName("intel core 2 duo e8290 [ 14 ]"), null);
  assert.ok(api("Intel Core 2 Duo E8290", "Intel UHD Graphics").cpu.startsWith("unlisted:"));
  for (const text of ["intel core 2 duo e8290 [ 99 ]", "Unlisted [14]", "<script>", "x".repeat(101)]) {
    assert.throws(() => api(text, "Intel UHD Graphics"), RangeError);
    assert.throws(() => api("Intel N100", text), RangeError);
  }
});

test("host-specific estimates keep controller limits, capabilities and instructions separate", () => {
  const n100 = api("Intel N100", "Intel UHD Graphics");
  assert.equal(presentProfile(n100).hardwareCoverage.gpu, "estimated");
  assert.equal(presentProfile({ ...n100, memoryChannels: 2 }).hardwareCoverage.gpu, "incomplete");
  assert.equal(direct(n100.cpu, n100.gpu, 2).gpuAdapters[0].feature_level, null);
  for (const cpu of [n100.cpu, "amd ryzen 5 9600x"]) {
    const profile = direct(cpu, linkedGraphics(cpu));
    assert.deepEqual(profile.cpuDetails.instruction_sets, []);
    assert.deepEqual(profile.cpuDetails.known_absent_instruction_sets, []);
  }
});

test("edge results are keyed by the resolved host, GPU and hardware model", async (t) => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  for (const file of ["schema.sql", "demo.sql"]) db.exec(readFileSync(new URL("../web/" + file, import.meta.url), "utf8"));
  const previous = globalThis.caches;
  t.after(() => { if (previous === undefined) delete globalThis.caches; else globalThis.caches = previous; });
  const keys = [];
  globalThis.caches = { default: {
    async match(request) { keys.push(new URL(request.url).searchParams); },
    async put() {},
  } };
  const env = { DB: sqliteBinding(() => db) };
  const query = params("Intel N100", "Intel UHD Graphics");
  const fetch = () => worker.fetch(new Request("https://lowspec.test/api/games?" + query), env, { waitUntil() {} });
  assert.equal((await fetch()).status, 200);
  assert.equal(keys[0].get("hardwareModel"), MODEL_VERSION);
  assert.equal(keys[0].get("cpu"), "intel n100");
  assert.equal(keys[0].get("gpu"), "intel uhd graphics 24eu");
  query.append("gpu", "GeForce GTX 1050");
  assert.equal((await fetch()).status, 400);
  assert.equal(keys.length, 1);
});
