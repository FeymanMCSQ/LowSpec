import { makeProfile } from "../runtime/compatibility.mjs";
import { gpuCapabilities, HARDWARE_REFERENCE } from "./performance/model.mjs";
import { HARDWARE_IDENTITIES, normalizeModel } from "../runtime/hardware.mjs";
import { hostGraphics } from "./public/host-graphics.mjs";
import additionalSpecs from "./performance/specifications.json" with { type: "json" };

const intel = (sku) => `https://www.intel.com/content/www/us/en/products/sku/${sku}/specifications.html`;

function cpu(label, sku, group, cores, threads, baseMHz, maxMHz, cacheMiB, upperBaseMHz = baseMHz) {
  return { label, source: intel(sku), group, cores, threads, baseMHz, maxMHz, cacheMiB, upperBaseMHz };
}

function intelMobile(model, sku, cores, threads, maxMHz, integratedGpu) {
  // These hybrid processors use different base clocks for their two core types.
  // Only use the documented core counts and turbo ceiling for threshold checks.
  return {
    label: `Intel Core ${model}`, source: intel(sku), architecture: "alder-lake",
    cores, threads, maxMHz, integratedGpu: `intel iris xe ${integratedGpu} eu`,
  };
}

// Individual first-party specifications. Only explicit like-for-like groups
// below can produce a performance estimate.
export const CPU_SPECS = new Map([
  ["intel core i5-3317u", cpu("Intel Core i5-3317U", 65707, null, 2, 4, 1700, 2600, 3)],
  ["intel core i7-3632qm", cpu("Intel Core i7-3632QM", 71458, null, 4, 8, 2200, 3200, 6)],
  ["intel core i5-8250u", cpu("Intel Core i5-8250U", 124967, "Kaby Lake R · 15 W", 4, 8, 1600, 3400, 6)],
  ["intel core i5-8350u", cpu("Intel Core i5-8350U", 124969, "Kaby Lake R · 15 W", 4, 8, 1700, 3600, 6)],
  ["intel core i5-8265u", cpu("Intel Core i5-8265U", 149088, null, 4, 8, 1600, 3900, 6)],
  ["intel core i7-8550u", cpu("Intel Core i7-8550U", 122589, null, 4, 8, 1800, 4000, 8)],
  ["intel core i5-1135g7", {
    ...cpu("Intel Core i5-1135G7", 208658, "Tiger Lake · 12–28 W", 4, 8, 900, 4200, 8, 2400),
    integratedGpu: "intel iris xe 80 eu",
  }],
  ["intel core i7-1165g7", {
    ...cpu("Intel Core i7-1165G7", 208921, "Tiger Lake · 12–28 W", 4, 8, 1200, 4700, 12, 2800),
    integratedGpu: "intel iris xe 96 eu",
  }],
  ["intel core i5-1235u", intelMobile("i5-1235U", 226261, 10, 12, 4400, 80)],
  ["intel core i5-1240p", intelMobile("i5-1240P", 132221, 12, 16, 4400, 80)],
  ["intel core i5-1250p", intelMobile("i5-1250P", 226256, 12, 16, 4400, 80)],
  ["intel core i7-1255u", intelMobile("i7-1255U", 226259, 10, 12, 4700, 96)],
  ["intel core i7-1260p", intelMobile("i7-1260P", 226254, 12, 16, 4700, 96)],
  ["intel core i7-1270p", intelMobile("i7-1270P", 226255, 12, 16, 4800, 96)],
  ["intel core i7-1280p", intelMobile("i7-1280P", 226253, 14, 20, 4800, 96)],
  ["intel core i3-8100", cpu("Intel Core i3-8100", 126688, null, 4, 4, 3600, 3600, 6)],
  ["intel core i5-6400", cpu("Intel Core i5-6400", 88185, "Skylake · 65 W", 4, 4, 2700, 3300, 6)],
  ["intel core i5-6500", cpu("Intel Core i5-6500", 88184, "Skylake · 65 W", 4, 4, 3200, 3600, 6)],
  ["amd ryzen 7 5800h", {
    label: "AMD Ryzen 7 5800H", cores: 8, threads: 16, baseMHz: 3200, maxMHz: 4400,
    source: "https://www.amd.com/en/support/downloads/drivers.html/processors/ryzen/ryzen-5000-series/amd-ryzen-7-5800h.html",
  }],
]);

export const GPU_SPECS = new Map([
  ["intel hd graphics 4000", { label: "Intel HD Graphics 4000" }],
  ["intel uhd graphics 620", { label: "Intel UHD Graphics 620" }],
  ["intel iris xe 96 eu", { label: "Intel Iris Xe · 96 EU" }],
  ["intel iris xe 80 eu", { label: "Intel Iris Xe · 80 EU" }],
  ["amd radeon vega 8", { label: "AMD Radeon Vega 8" }],
  ["nvidia gt 1030 gddr5", {
    label: "GeForce GT 1030 · GDDR5", vramMiB: 2048,
    source: "https://www.msi.com/Graphics-Card/GeForce-GT-1030-2G-LP-OC/Specification",
  }],
  ["nvidia gt 1030 ddr4", { label: "GeForce GT 1030 · DDR4" }],
  ["nvidia gtx 1050", {
    label: "GeForce GTX 1050 · 2 GB desktop", vramMiB: 2048,
    source: "https://www.msi.com/Graphics-Card/GeForce-GTX-1050-2G-OC/Specification",
  }],
  ["nvidia gtx 1050 laptop gpu", { label: "GeForce GTX 1050 · laptop" }],
]);

export const LOW_END_CONFIGS = [
  { cpu: "intel core i5-3317u", gpu: "intel hd graphics 4000", ram: 4 },
  { cpu: "intel core i5-8250u", gpu: "intel uhd graphics 620", ram: 8 },
  { cpu: "intel core i7-1165g7", gpu: "intel iris xe 96 eu", ram: 8 },
  { cpu: "amd ryzen 7 5800h", gpu: "amd radeon vega 8", ram: 8 },
  { cpu: "intel core i3-8100", gpu: "nvidia gt 1030 gddr5", ram: 8 },
  { cpu: "intel core i5-6500", gpu: "nvidia gtx 1050", ram: 8 },
];

// These associations identify a GPU only on the exact host. Clocks, bandwidth,
// VRAM and any host-specific comparison still require their own evidence.
const hostLinks = new Map();
for (const [id, variants] of Object.entries(additionalSpecs.gpu)) {
  for (const { hostCpu, memory } of variants) {
    if (!hostCpu || memory !== "shared") continue;
    const prior = hostLinks.get(hostCpu);
    hostLinks.set(hostCpu, prior === undefined || prior === id ? id : null);
  }
}

export function linkedGraphics(cpu) {
  const listed = CPU_SPECS.get(cpu)?.integratedGpu ?? HARDWARE_IDENTITIES.cpu[cpu]?.integratedGpu;
  if (!hostLinks.has(cpu)) return listed;
  const scoped = hostLinks.get(cpu);
  return scoped && (!listed || listed === scoped) ? scoped : undefined;
}

// Stable selector IDs denote the chosen board. A display name without a
// platform cannot distinguish it from a separate laptop GPU of the same name.
export const desktopBoards = new Set(Object.keys(HARDWARE_REFERENCE.gpu)
  .filter(id => HARDWARE_IDENTITIES.gpu[id + " laptop gpu"]));
const explicitBoards = new Map([...GPU_SPECS.keys(), ...desktopBoards]
  .map(id => [hardwareLabel(id, "gpu").toLowerCase(), id]));

export function resolveGraphics(name, cpu) {
  const explicit = explicitBoards.get(name?.toLowerCase());
  if (explicit) return explicit;
  const id = hostGraphics(name, { integratedGpu: linkedGraphics(cpu) }) ?? normalizeModel(name, "gpu") ?? name;
  if (desktopBoards.has(id) && name !== id) return "unlisted:" + name;
  return id;
}

export function compareSpecifications(kind, actual, required) {
  if (kind !== "cpu") return null;
  const part = CPU_SPECS.get(actual);
  const minimum = CPU_SPECS.get(required);
  if (!part?.group || part.group !== minimum?.group) return null;
  const fields = ["cores", "threads", "baseMHz", "upperBaseMHz", "maxMHz", "cacheMiB"];
  if (fields.some((field) => part[field] < minimum[field]) ||
      fields.every((field) => part[field] === minimum[field])) return null;
  return {
    actual: part.label, required: minimum.label, group: part.group,
    sources: [part.source, minimum.source],
  };
}

function instructionSets(id, part) {
  if (!part || part.sourceAdmission) return {};
  const sets = ["sse2", "sse3"];
  const absent = [];
  if (["core2", "nehalem", "k10"].includes(part.architecture)) {
    absent.push("avx", "avx2");
  } else if (/^intel (?:pentium|celeron) /.test(id)) {
    // The listed Pentium/Celeron SKUs lack AVX even on AVX-capable silicon.
    absent.push("avx", "avx2");
  } else {
    sets.push("avx");
    if (["sandy", "ivy", "bulldozer", "piledriver", "steamroller"].includes(part.architecture)) absent.push("avx2");
    else sets.push("avx2");
  }
  return { instructionSets: sets, knownAbsentInstructionSets: absent };
}

export function discoveryProfile({ cpu, gpu, ram, modernDirectX, memoryChannels }, { legacy = false, extended = false } = {}) {
  cpu = normalizeModel(cpu, "cpu") ?? cpu;
  gpu = resolveGraphics(gpu, cpu);
  const specs = CPU_SPECS.get(cpu);
  const reference = HARDWARE_REFERENCE.cpu[cpu];
  const part = legacy || (!extended && reference?.architecture === "golden-cove") ? null : reference;
  const video = GPU_SPECS.get(gpu);
  const capabilities = legacy ? {} : gpuCapabilities(gpu, { cpu, memoryChannels });
  return makeProfile({
    cpu: { ...(extended ? additionalSpecs.cpu[cpu] : null), ...part, ...specs,
      ...instructionSets(cpu, legacy ? null : (part ?? specs)), model: cpu },
    gpu: { ...capabilities, ...video, model: gpu },
    ramMiB: ram * 1024,
    memoryChannels,
    // Win10/11 ship the core Direct3D runtimes, including D3D9 and D3D10.
    // Do not infer optional versions or the legacy D3DX redistributables.
    directxVersions: modernDirectX ? (legacy ? ["11", "12"] : ["9", "10", "10.1", "11", "11.1", "12"]) : [],
  });
}

export function hardwareLabel(model, kind) {
  if (model.startsWith("unlisted:")) return model.slice("unlisted:".length);
  const known = (kind === "cpu" ? CPU_SPECS : GPU_SPECS).get(model);
  if (known) return known.label;
  if (kind === "gpu" && desktopBoards.has(model)) return HARDWARE_IDENTITIES.gpu[model].label + " · desktop";
  if (HARDWARE_IDENTITIES[kind][model]) return HARDWARE_IDENTITIES[kind][model].label;
  return model.split(" ").map((word) => {
    if (/^(?:amd|nvidia|rtx|gtx|gts|gt|mx|rx|hd|uhd|gpu|fx|ti|xt|xtx|gre|eu|gb|\d+gb)$/.test(word)) {
      return word[0] === "n" ? "NVIDIA" : word.toUpperCase().replace("TI", "Ti");
    }
    if (/^i[3579]-/.test(word)) return word.replace(/[a-z]+\d*$/, (suffix) => suffix.toUpperCase());
    return word[0].toUpperCase() + word.slice(1);
  }).join(" ");
}
