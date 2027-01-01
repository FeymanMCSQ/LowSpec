import { checkHardware, decodeTier, withMeasurements } from "../../runtime/compatibility.mjs";
import { discoveryProfile } from "../hardware.mjs";
import { genreTierFromMask, predictMlFromContext, prepareMlContext } from "./ml-engine.mjs";
import { compareHardware, gpuCapabilities, HARDWARE_REFERENCE, hasGpuEstimate, modelComparator } from "./model.mjs";

export const ASSESSMENT_VERSION = 5;
export const ASSESSED_TYPES = ["tested", "minimum", "likely", "borderline", "unknown", "estimated", "below"];
const CLASSIFICATION = {
  minimum: "documented_minimum", likely: "strong_estimated", borderline: "worth_trying",
  unknown: "uncertain", estimated: "below_estimated", below: "hard_failure",
};
const MS_FEATURE_LEVELS = "https://learn.microsoft.com/en-us/windows/win32/direct3d11/overviews-direct3d-11-devices-downlevel-intro";
const MS_SHARED_MEMORY = "https://learn.microsoft.com/en-us/windows-hardware/drivers/display/calculating-graphics-memory";
const INTEL_API_SUPPORT = "https://www.intel.com/content/www/us/en/support/articles/000005524/graphics.html";
const AMD_API_SUPPORT = "https://www.amd.com/en/products/specifications/graphics.html";
const NVIDIA_OPENGL_SUPPORT = "https://developer.nvidia.com/opengl-driver";
const NVIDIA_VULKAN_SUPPORT = "https://developer.nvidia.com/vulkan-driver";
const GPU_MANUFACTURER = {
  "intel iris xe 80 eu": "https://www.intel.com/content/www/us/en/products/sku/132221/intel-core-i51240p-processor-12m-cache-up-to-4-40-ghz/specifications.html",
  "intel iris xe 96 eu": "https://www.intel.com/content/www/us/en/products/sku/208921/intel-core-i71165g7-processor-12m-cache-up-to-4-70-ghz/specifications.html",
  "intel uhd graphics 620": "https://www.intel.com/content/www/us/en/products/sku/124967/specifications.html",
  "intel hd graphics 4000": "https://www.intel.com/content/www/us/en/products/sku/65707/specifications.html",
};
const GPU_ARCHITECTURE_APIS = {
  gen6: { opengl: 3.1, vulkan: null, openglSource: INTEL_API_SUPPORT, vulkanSource: INTEL_API_SUPPORT },
  gen7: { opengl: 4.0, vulkan: null, openglSource: INTEL_API_SUPPORT, vulkanSource: INTEL_API_SUPPORT },
  gen75: { opengl: 4.3, vulkan: null, openglSource: INTEL_API_SUPPORT, vulkanSource: INTEL_API_SUPPORT },
  gen8: { opengl: 4.4, vulkan: null, openglSource: INTEL_API_SUPPORT, vulkanSource: INTEL_API_SUPPORT },
  gen9: { opengl: 4.6, vulkan: 1.3, openglSource: INTEL_API_SUPPORT, vulkanSource: INTEL_API_SUPPORT },
  gen95: { opengl: 4.6, vulkan: 1.3, openglSource: INTEL_API_SUPPORT, vulkanSource: INTEL_API_SUPPORT },
  "xe-lp": { opengl: 4.6, vulkan: 1.3, openglSource: INTEL_API_SUPPORT, vulkanSource: INTEL_API_SUPPORT },
  "xe-hpg": { opengl: 4.6, vulkan: 1.3, openglSource: INTEL_API_SUPPORT, vulkanSource: INTEL_API_SUPPORT },
  terascale1: { opengl: 3.3, vulkan: null, openglSource: AMD_API_SUPPORT, vulkanSource: AMD_API_SUPPORT },
  terascale2: { opengl: 4.4, vulkan: null, openglSource: AMD_API_SUPPORT, vulkanSource: AMD_API_SUPPORT },
  terascale3: { opengl: 4.4, vulkan: null, openglSource: AMD_API_SUPPORT, vulkanSource: AMD_API_SUPPORT },
  gcn1: { opengl: 4.6, vulkan: 1.2, openglSource: AMD_API_SUPPORT, vulkanSource: AMD_API_SUPPORT },
  gcn2: { opengl: 4.6, vulkan: 1.2, openglSource: AMD_API_SUPPORT, vulkanSource: AMD_API_SUPPORT },
  gcn3: { opengl: 4.6, vulkan: 1.2, openglSource: AMD_API_SUPPORT, vulkanSource: AMD_API_SUPPORT },
  polaris: { opengl: 4.6, vulkan: 1.3, openglSource: AMD_API_SUPPORT, vulkanSource: AMD_API_SUPPORT },
  vega: { opengl: 4.6, vulkan: 1.3, openglSource: AMD_API_SUPPORT, vulkanSource: AMD_API_SUPPORT },
  rdna1: { opengl: 4.6, vulkan: 1.3, openglSource: AMD_API_SUPPORT, vulkanSource: AMD_API_SUPPORT },
  rdna2: { opengl: 4.6, vulkan: 1.3, openglSource: AMD_API_SUPPORT, vulkanSource: AMD_API_SUPPORT },
  rdna3: { opengl: 4.6, vulkan: 1.3, openglSource: AMD_API_SUPPORT, vulkanSource: AMD_API_SUPPORT },
  rdna35: { opengl: 4.6, vulkan: 1.3, openglSource: AMD_API_SUPPORT, vulkanSource: AMD_API_SUPPORT },
  tesla: { opengl: 3.3, vulkan: null, openglSource: NVIDIA_OPENGL_SUPPORT, vulkanSource: NVIDIA_VULKAN_SUPPORT },
  fermi: { opengl: 4.6, vulkan: null, openglSource: NVIDIA_OPENGL_SUPPORT, vulkanSource: NVIDIA_VULKAN_SUPPORT },
  kepler: { opengl: 4.6, vulkan: 1.2, openglSource: NVIDIA_OPENGL_SUPPORT, vulkanSource: NVIDIA_VULKAN_SUPPORT },
  maxwell1: { opengl: 4.6, vulkan: 1.3, openglSource: NVIDIA_OPENGL_SUPPORT, vulkanSource: NVIDIA_VULKAN_SUPPORT },
  maxwell2: { opengl: 4.6, vulkan: 1.3, openglSource: NVIDIA_OPENGL_SUPPORT, vulkanSource: NVIDIA_VULKAN_SUPPORT },
  pascal: { opengl: 4.6, vulkan: 1.3, openglSource: NVIDIA_OPENGL_SUPPORT, vulkanSource: NVIDIA_VULKAN_SUPPORT },
  turing: { opengl: 4.6, vulkan: 1.3, openglSource: NVIDIA_OPENGL_SUPPORT, vulkanSource: NVIDIA_VULKAN_SUPPORT },
  ampere: { opengl: 4.6, vulkan: 1.3, openglSource: NVIDIA_OPENGL_SUPPORT, vulkanSource: NVIDIA_VULKAN_SUPPORT },
  ada: { opengl: 4.6, vulkan: 1.3, openglSource: NVIDIA_OPENGL_SUPPORT, vulkanSource: NVIDIA_VULKAN_SUPPORT },
};
const INTEL_E5200 = "https://cdrdv2-public.intel.com/840305/320469.pdf#page=16";
const NO_RENDERING_BENCHMARKS = new Map();

const meets = (evidence, details = {}) => ({ state: "meets", evidence, ratio: 1, ...details });
const unknown = (evidence) => ({ state: "unknown", evidence });
const incompleteCheck = (check) => check.state === "unknown" || check.incomplete || check.checks?.some(incompleteCheck);

function estimated(evidence, lower, central, upper, details) {
  return {
    state: upper < 1 ? "estimated_below" : lower >= 1 ? "meets" : "borderline", evidence,
    comparison: { ratio: { lower, central, upper }, ...details },
  };
}

function estimateClock(required, cpu, era) {
  const part = HARDWARE_REFERENCE.cpu[cpu.model];
  // For an older title, interpret a generic clock as a proxy for CPU throughput.
  // The two documented reference CPUs bracket legacy desktop architectures.
  const anchors = era === 1 ? ["intel core 2 duo e4500", "intel core i3-2100"]
    : era === 2 ? ["intel core 2 duo e8400", "intel core i3-2100"] : [];
  const estimates = anchors.map((anchor) => {
    const reference = HARDWARE_REFERENCE.cpu[anchor];
    const comparison = compareHardware("cpu", cpu.model, anchor, null, { cpuModel: "single", extended: true });
    const scale = reference.baseMHz / required;
    return comparison ? { ratio: comparison.ratio, scale, sources: comparison.sources } : null;
  }).filter(Boolean);
  if (!part || !estimates.length) return null;
  const lower = Math.min(...estimates.map(({ ratio, scale }) => ratio.lower * scale));
  const upper = Math.max(...estimates.map(({ ratio, scale }) => ratio.upper * scale));
  const central = Math.sqrt(estimates.reduce((product, { ratio, scale }) => product * ratio.central * scale, 1));
  return estimated("legacy_cpu_clock_estimate", lower, central, upper, {
    method: "historical single-thread throughput proxy", requiredMHz: required, anchorModels: anchors,
    documentedBaseMHz: part.baseMHz, maxTurboMHz: part.maxMHz, sources: [...new Set(estimates.flatMap((item) => item.sources))],
  });
}

function estimateFamily(requirement, cpu, compare) {
  const family = requirement.family.replace(/^(?:intel|amd) /, "").replace(/^(?=i[3579]$)/, "core ");
  const generation = requirement.generation;
  if (!generation) {
    const legacy = { "core2duo": "intel core 2 duo e4500", "core 2 duo": "intel core 2 duo e4500" }[family];
    const result = legacy ? compare("cpu", cpu.model, legacy) : null;
    if (result) return { ...estimated("cpu_family_estimate", result.ratio.lower, result.ratio.central, result.ratio.upper,
      { ...result, method: "older CPU family reference model" }), incomplete: true };
    // A family name without a generation spans parts with very different speeds.
    return cpu.model?.includes(`${family} `) || cpu.model?.includes(`${family}-`)
      ? { ...meets("listed_cpu_family"), incomplete: true, capabilityOnly: true } : null;
  }
  if (!/^core i[3579]$/.test(family)) return null;
  const prefix = `intel ${family}-`;
  const partGeneration = (id) => {
    const sku = /^(\d{4,5})([a-z]+\d?)?$/.exec(id.slice(prefix.length));
    if (!sku) return null;
    const modernMobile = /^(?:g\d|p|u)$/.test(sku[2] ?? "") && /^1[0-4]/.test(sku[1]);
    return Number(sku[1].slice(0, sku[1].length === 5 || modernMobile ? 2 : 1));
  };
  const anchors = Object.keys(HARDWARE_REFERENCE.cpu).filter((id) => id.startsWith(prefix) && partGeneration(id) === generation);
  const comparisons = anchors.map((anchor) => compare("cpu", cpu.model, anchor)).filter(Boolean);
  if (!comparisons.length) return null;
  return estimated("cpu_family_estimate", Math.min(...comparisons.map(({ ratio }) => ratio.lower)),
    Math.min(...comparisons.map(({ ratio }) => ratio.central)), Math.max(...comparisons.map(({ ratio }) => ratio.upper)), {
      method: "comparison with indexed models from the listed CPU generation", anchorModels: anchors,
      sources: [...new Set(comparisons.flatMap(({ sources }) => sources))],
    });
}

function familyFeature(adapter) {
  return Number(adapter.feature_level?.replace("_", ".") ?? 0);
}

function gpuApi(required, adapter) {
  if (adapter.apis.includes(required)) return meets("listed_gpu_directx_api", { required });
  const version = Number.parseFloat(required);
  const level = familyFeature(adapter);
  // A feature-level floor is enough for the D3D10/11 hardware feature set.
  // D3D12 runtime availability and the installed driver are separate checks.
  const floor = version === 9 ? 10 : version;
  if (version >= 9 && version <= 12.1 && level >= floor) {
    return meets("inferred_gpu_api", { required, sources: [MS_FEATURE_LEVELS], capabilityOnly: true });
  }
  if (version >= 8 && version < 9 && level >= 10) {
    return { ...meets("legacy_graphics_capability", { required, sources: [MS_FEATURE_LEVELS], capabilityOnly: true }), incomplete: true };
  }
  return unknown("unassessed_gpu_directx_api");
}

function graphicsChecks(requirement, adapter, profile) {
  const checks = [];
  if (requirement.integrated_allowed && hasGpuEstimate(adapter.model, profile)) {
    checks.push(meets("integrated_graphics_listed", { capabilityOnly: true }));
  }
  const level = familyFeature(adapter);
  if (requirement.shader_model) {
    const required = Number(requirement.shader_model);
    const documented = level >= 12 ? 5.1 : level >= 11 ? 5 : level >= 10 ? 4 : 0;
    const evidence = { required, actual: documented, sources: [MS_FEATURE_LEVELS], capabilityOnly: true };
    if (documented >= required) checks.push(meets("inferred_shader_model", evidence));
    else if (!adapter.feature_level_is_floor && level >= 10 && level < 11 && required >= 5) checks.push({
      ...evidence, state: "below", evidence: "insufficient_shader_model",
    });
    else checks.push(unknown("unassessed_shader_model"));
  }
  const caps = gpuCapabilities(adapter.model, profile);
  const apiSupport = caps.architecture ? GPU_ARCHITECTURE_APIS[caps.architecture] : null;
  if (requirement.opengl) {
    const required = Number(requirement.opengl);
    const source = GPU_MANUFACTURER[adapter.model] || apiSupport?.openglSource;
    const maxOpenGL = apiSupport?.opengl ?? (GPU_MANUFACTURER[adapter.model] ? 4.6 : null);
    if (maxOpenGL != null && source && Number.isFinite(required)) {
      if (required <= maxOpenGL) {
        checks.push(meets("listed_opengl_support", { required: requirement.opengl, actual: maxOpenGL, sources: [source], capabilityOnly: true }));
      } else {
        checks.push({
          state: "below", evidence: "insufficient_opengl", required: requirement.opengl, actual: maxOpenGL,
          sources: [source], capabilityOnly: true,
        });
      }
    } else {
      checks.push(unknown("unassessed_opengl"));
    }
  }
  if (requirement.vulkan) {
    const required = typeof requirement.vulkan === "boolean" ? 1.0 : Number(requirement.vulkan);
    if (apiSupport && Number.isFinite(required)) {
      if (apiSupport.vulkan != null && required <= apiSupport.vulkan) {
        checks.push(meets("listed_vulkan_support", {
          required: requirement.vulkan, actual: apiSupport.vulkan, sources: [apiSupport.vulkanSource], capabilityOnly: true,
        }));
      } else if (apiSupport.vulkan === null || required > apiSupport.vulkan) {
        checks.push({
          state: "below", evidence: "unsupported_vulkan", required: requirement.vulkan, actual: apiSupport.vulkan,
          sources: [apiSupport.vulkanSource], capabilityOnly: true,
        });
      } else {
        checks.push(unknown("unassessed_vulkan"));
      }
    } else {
      checks.push(unknown("unassessed_vulkan"));
    }
  }
  return checks;
}

function graphicsMemory(requirement, adapter, capacity, profile, ramRequired) {
  const gpu = HARDWARE_REFERENCE.gpu[adapter.model];
  const integrated = gpu?.hostOnly ? hasGpuEstimate(adapter.model, profile)
    : gpu?.variants?.every((part) => part.memory === "shared");
  if (!integrated) return null;
  if (requirement.dedicated_memory) return {
    state: "below", evidence: "requires_dedicated_video_memory", required: requirement.vram_mib,
    sources: [MS_SHARED_MEMORY],
  };
  if (capacity == null && !profile.ramMiB) return null;
  if (capacity != null && capacity >= requirement.vram_mib) return null;
  const available = Math.max(0, profile.ramMiB - Math.max(2048, ramRequired ?? 2048));
  const upper = Math.min(profile.ramMiB / 2, available);
  const lower = upper / 4;
  const requested = requirement.vram_mib;
  return estimated("shared_graphics_memory_estimate", lower / requested, upper / 2 / requested, upper / requested, {
    method: "shared-memory scenario with system and game memory reserved",
    requiredMiB: requested, sources: [MS_SHARED_MEMORY],
  });
}

function gradeAssessment(type, tier) {
  return {
    type,
    classification: CLASSIFICATION[type],
    actionable: type === "minimum" || type === "likely",
    tier,
  };
}

function parseCached(raw, cache) {
  if (raw == null || raw === "") return null;
  if (typeof raw !== "string") return raw;
  if (cache.has(raw)) return cache.get(raw);
  const parsed = JSON.parse(raw);
  cache.set(raw, parsed);
  return parsed;
}

function decodeTierCached(row, memo) {
  if (row.source_id == null) return null;
  if (row.cpu == null && row.gpu == null && row.ram_mib == null
    && !row.gpu_vram_condition && !row.extra_hardware_conditions) return null;
  return {
    cpu: parseCached(row.cpu, memo.parsedCpu),
    gpu: parseCached(row.gpu, memo.parsedGpu),
    ram_mib: row.ram_mib ?? null,
    gpu_vram_condition: Boolean(row.gpu_vram_condition),
    extra_hardware_conditions: Boolean(row.extra_hardware_conditions),
  };
}

function evaluateBase(row, profile, compare, memo, needMlEstimate = true) {
  const requirements = decodeTierCached(row, memo);
  if (!requirements) return {
    early: gradeAssessment("unknown", {
      status: "unknown", score: null, evidence: "no_requirements", components: null,
      suitability: null, confidence: { level: "unassessed", assessedComponents: 0, incompleteComponents: 3 },
    }),
  };
  const gpuKey = typeof row.gpu === "string" && row.gpu.includes("vram_mib")
    ? `${row.gpu}|${row.ram_mib ?? ""}|${row.gpu_vram_condition ?? ""}`
    : `${row.gpu ?? ""}|${row.gpu_vram_condition ?? ""}`;
  const components = checkHardware(requirements, profile, NO_RENDERING_BENCHMARKS, compare, {
    cpuCache: memo.cpu, cpuKey: `${row.cpu ?? ""}|${row.era ?? ""}`,
    gpuCache: memo.gpu, gpuKey,
    clock: (speed, cpu) => estimateClock(speed, cpu, row.era),
    family: (requirement, cpu) => estimateFamily(requirement, cpu, compare),
    memory: (requirement, adapter, capacity) => graphicsMemory(requirement, adapter, capacity, profile, requirements.ram_mib),
    api: gpuApi, graphics: (requirement, adapter) => graphicsChecks(requirement, adapter, profile),
    runtime: (required) => profile.runtimeApis.includes(required)
      ? meets("listed_directx_runtime", { required, capabilityOnly: true })
      : /^(?:8(?:\.[01])?|9\.0[abc]?)$/.test(required) && profile.runtimeApis.includes("9")
        ? { ...meets("inferred_legacy_directx_runtime", { required, capabilityOnly: true }), incomplete: true }
        : unknown("unassessed_directx_runtime"),
  });
  const { cpu, gpu, ram } = components;
  const checks = Object.values(components);
  const incomplete = checks.filter(incompleteCheck).length
    + Number(Boolean(requirements.extra_hardware_conditions));
  const unresolved = checks.some((check) => check.state === "unknown" || check.incomplete)
    || Boolean(requirements.extra_hardware_conditions);
  const useful = checks.filter((check) => check.state !== "unknown");
  const bands = useful.map((check) => check.comparison?.ratio).filter(Boolean);
  const effectiveLowers = useful.map((check) => {
    const ratio = check.comparison?.ratio;
    if (!ratio) return null;
    const axes = check.comparison?.axes;
    // Hybrid/extrapolated CPUs can produce an overly wide multi-thread lower bound
    // (base MHz vs opponent boost MHz) even when both single- and multi-thread
    // central estimates clear the requirement by a wide margin.
    if (axes?.singleThread && axes?.multiThread
      && ratio.central >= 2.0
      && axes.singleThread.point >= 1.5
      && axes.singleThread.low >= 0.75
      && axes.multiThread.point >= 2.0) {
      return Math.min(ratio.central, axes.singleThread.low);
    }
    return ratio.lower;
  }).filter((value) => value != null);
  const effectiveLower = effectiveLowers.length ? Math.min(...effectiveLowers) : null;
  const hardFailure = ram.state === "below" ? ram : !requirements.extra_hardware_conditions
    ? checks.find((check) => check.state === "below") : undefined;
  const suitability = useful.length ? {
    central: bands.length ? Math.min(...bands.map(({ central }) => central)) : null,
    lower: bands.length ? Math.min(...bands.map(({ lower }) => lower)) : null,
    upper: bands.length ? Math.min(...bands.map(({ upper }) => upper)) : null,
    assessment: hardFailure ? "documented_shortfall" : "partial_or_estimated",
  } : null;
  const hasEstimate = bands.length > 0;
  const performance = (check) => check.state !== "unknown" && !check.capabilityOnly;
  const gpuChecks = gpu.checks ?? [gpu];
  const capacity = gpuChecks.find((item) => item.evidence === "shared_graphics_memory_estimate");
  const namedGraphics = gpuChecks.some((item) => item.model || item.evidence === "hardware_estimate");
  const lowVideoMemory = capacity?.comparison.requiredMiB <= 512 && capacity.state === "meets";
  const oldGraphicsApi = gpuChecks.some((item) => ["listed_opengl_support", "legacy_graphics_capability"].includes(item.evidence)
    && item.state === "meets" && Number(item.required) < 9);
  const legacyDirectX = gpuChecks.some((item) => item.evidence === "inferred_gpu_api" &&
    item.state === "meets" && Number.parseFloat(item.required) <= 10);
  const lowDedicatedMemory = gpuChecks.some((item) => item.evidence === "listed_video_memory" &&
    item.state === "meets" && item.required <= 1024);
  const strongDedicatedMemory = gpuChecks.some((item) => item.evidence === "listed_video_memory" &&
    item.state === "meets" && item.required <= 1024 && item.actual >= item.required * 4);
  const integratedListed = gpuChecks.some((item) => item.evidence === "integrated_graphics_listed");
  const lowRequirements = lowVideoMemory || oldGraphicsApi || integratedListed || legacyDirectX || lowDedicatedMemory;
  const twoParts = performance(cpu) && (namedGraphics || lowVideoMemory || strongDedicatedMemory);
  const partialLightweight = ram.state === "meets" && ram.required_mib <= 4096 && lowRequirements
    && (performance(cpu) || !requirements.cpu) && gpu.state !== "unknown";
  const partialNamedGraphics = namedGraphics && gpu.state !== "unknown" && ram.state === "meets" && ram.required_mib <= 4096
    && (cpu.evidence === "listed_cpu_family" || !requirements.cpu);
  // Shared bandwidth can pull the resource estimate below a named board
  // even when compute is comparable. Reuse the existing scenario floor
  // only for a qualified result, never to infer FPS or a channel layout.
  const graphics = gpu.comparison;
  const sharedTradeoff = !unresolved && ram.state === "meets" && performance(cpu)
    && (cpu.comparison?.ratio.central ?? cpu.ratio) >= 1
    && gpu.state === "borderline" && graphics?.sharedMemoryAssumption
    && graphics.ratio.central >= 0.65 && graphics.ratio.central < 0.85
    && graphics.axes.every(axis => axis.compute.point >= 1)
    && gpuChecks.every(check => check === gpu || check.comparison === graphics || check.state === "meets");
  const hardUnresolved = Boolean(requirements.extra_hardware_conditions)
    || checks.some((check) => check.state === "unknown");
  const clearHeadroomOverMinorClause = !hardUnresolved && twoParts && ram.state === "meets"
    && hasEstimate && !graphics?.sharedMemoryAssumption
    && suitability.central >= 2.5 && effectiveLower >= 0.75
    && (!graphics || (graphics.ratio.central >= 3.0 && graphics.ratio.lower >= 1.5));
  const ruleStatus = hardFailure ? "below"
    : sharedTradeoff ? "borderline"
    : checks.some((check) => check.state === "estimated_below") || (twoParts && hasEstimate && suitability.central < 0.75) ? "estimated"
    : !hasEstimate && !incomplete && twoParts ? "minimum"
    : twoParts && (!unresolved || clearHeadroomOverMinorClause) && (!hasEstimate || (suitability.central >= 1.2 && effectiveLower >= 0.65)) ? "likely"
    : (twoParts || partialLightweight || partialNamedGraphics) &&
      (!hasEstimate || suitability.central >= 0.85) ? "borderline" : "unknown";

  const confidence = {
    level: !useful.length ? "unassessed" : incomplete ? "limited" : hasEstimate ? "estimated" : "documented",
    assessedComponents: useful.length, incompleteComponents: Math.min(3, incomplete),
  };
  const ramCouldQualify = ram.state === "meets"
    || (ram.state === "unknown" && requirements.ram_mib == null && profile.ramMiB >= 16384);
  const statusAlreadyFinal = Boolean(hardFailure) || sharedTradeoff
    || Boolean(requirements.extra_hardware_conditions)
    || ruleStatus === "minimum" || ruleStatus === "likely"
    || !ramCouldQualify || gpu.state === "unknown";
  const mlCtx = (!hardFailure && (needMlEstimate || !statusAlreadyFinal))
    ? prepareMlContext(requirements, profile, row.era, components, typeof row.gpu === "string" ? row.gpu : null, typeof row.cpu === "string" ? row.cpu : null)
    : null;
  const legacyDxBase = gpuChecks.some((c) => c.evidence === "inferred_legacy_directx_runtime")
    && !lowDedicatedMemory && !lowVideoMemory
    && gpuChecks.every((c) => c.capabilityOnly)
    && row.era >= 2;
  const exactMinimumBorderlineCpu = gpu.evidence === "listed_model" && cpu.state === "borderline"
    && (mlCtx?.cpuHeadroom ?? 0) < 0.25;
  const tierInvariant = !mlCtx || statusAlreadyFinal || exactMinimumBorderlineCpu;

  return {
    requirements, components, cpu, gpu, ram, graphics, gpuChecks,
    namedGraphics, lowVideoMemory, strongDedicatedMemory,
    hardFailure, suitability, sharedTradeoff, ruleStatus, confidence,
    mlCtx, legacyDxBase, tierInvariant,
  };
}

function finalizeWithTier(base, profile, genreTier) {
  if (base.early) return base.early;
  const {
    requirements, components, cpu, gpu, ram, graphics,
    namedGraphics, lowVideoMemory, strongDedicatedMemory,
    hardFailure, suitability, sharedTradeoff, ruleStatus, confidence,
    mlCtx, legacyDxBase,
  } = base;

  const ml = mlCtx ? predictMlFromContext(mlCtx, genreTier) : null;
  const lightweightUnparsedCpu = cpu.state === "unknown"
    && ram.state === "meets" && ram.required_mib <= 4096
    && gpu.state === "meets" && !namedGraphics && (lowVideoMemory || strongDedicatedMemory)
    && ml && ml.gpuRatio >= 1.5;
  const pure2dUnparsedCpu = genreTier === 0
    && ram.state === "meets"
    && cpu.state === "unknown"
    && gpu.state !== "below" && gpu.state !== "estimated_below"
    && ml && ml.probability >= 0.72;
  const missingRamHighHeadroom = ram.state === "unknown"
    && requirements.ram_mib == null
    && profile.ramMiB >= 16384
    && cpu.state !== "unknown" && gpu.state !== "unknown"
    && ml && ml.gpuRatio >= 2.0 && ml.probability >= 0.85;
  const mlEligible = Boolean(
    ml && !hardFailure && !sharedTradeoff
    && !requirements.extra_hardware_conditions
    && (ram.state === "meets" || missingRamHighHeadroom)
    && (cpu.state !== "unknown" || lightweightUnparsedCpu || pure2dUnparsedCpu)
    && gpu.state !== "unknown"
  );
  const legacyDxOnlyLimited = !ml?.hasParsedGpu && genreTier > 0 && legacyDxBase;
  const exactMinimumBorderlineCpu = gpu.evidence === "listed_model" && cpu.state === "borderline"
    && (ml?.cpuHeadroom ?? 0) < 0.25;
  let status = ruleStatus;
  let mlUsed = false;
  if (mlEligible && ruleStatus !== "minimum" && !legacyDxOnlyLimited && !exactMinimumBorderlineCpu) {
    if (ml.hasParsedGpu) {
      const minBorderlineRatio = graphics?.sharedMemoryAssumption ? 0.42 : 0.30;
      if (ruleStatus !== "likely" && ml.probability >= 0.72 && ml.gpuRatio >= 0.50) {
        status = "likely";
        mlUsed = true;
      } else if (ruleStatus !== "likely" && ruleStatus !== "borderline" && ml.probability >= 0.48 && ml.gpuRatio >= minBorderlineRatio) {
        status = "borderline";
        mlUsed = true;
      } else if (ruleStatus === "borderline" && ml.probability < 0.45 && ml.gpuRatio < minBorderlineRatio) {
        // Demote over-optimistic legacy borderlines (e.g. Black Ops III / Rise of the Tomb Raider on HD 4000)
        status = "estimated";
        mlUsed = true;
      }
    } else if (ml.hasDxOrVram || genreTier <= 1) {
      if (ruleStatus !== "likely" && ml.probability >= 0.72) {
        status = "likely";
        mlUsed = true;
      } else if (ruleStatus === "unknown" && ml.probability >= 0.45) {
        status = "borderline";
        mlUsed = true;
      } else if (ruleStatus === "unknown") {
        status = "estimated";
        mlUsed = true;
      }
    }
  }
  const mlEstimate = ml ? { ...ml, applied: mlUsed } : undefined;
  return gradeAssessment(status, {
    status, score: null, evidence: hardFailure?.evidence ?? CLASSIFICATION[status], components, suitability,
    ...(sharedTradeoff ? { sharedGraphicsRisk: true } : {}),
    ...(mlEstimate ? { mlEstimate } : {}),
    confidence,
  });
}

function assess(row, profile, compare, memo) {
  const base = evaluateBase(row, profile, compare, memo);
  if (base.early) return base.early;
  const genreTier = row.genreTier ?? genreTierFromMask(row.genre_mask ?? row.mask, row.card_tags ?? row.tags);
  return finalizeWithTier(base, profile, genreTier);
}

function createAssessmentContext(config) {
  const profile = discoveryProfile(config, { extended: true });
  const memo = { cpu: new Map(), gpu: new Map(), parsedCpu: new Map(), parsedGpu: new Map() };
  const compareKnown = modelComparator(profile, { extended: true });
  const compare = (kind, actual, required) => {
    if (kind === "cpu" && required === "intel core 2 duo e5200") {
      const result = compareKnown(kind, actual, "intel pentium e5200");
      return result && { ...result, required, resolvedModel: "intel pentium e5200", sources: [...result.sources, INTEL_E5200] };
    }
    return compareKnown(kind, actual, required);
  };
  return { profile, memo, compare };
}

export function assessmentFor(config) {
  const { profile, memo, compare } = createAssessmentContext(config);
  return (row) => {
    const assessment = assess(row, profile, compare, memo);
    if (!row.observation) return assessment;
    return withMeasurements(assessment, JSON.parse(row.observation));
  };
}

export function assessmentTiersFor(config) {
  const { profile, memo, compare } = createAssessmentContext(config);
  return (row) => {
    const base = evaluateBase(row, profile, compare, memo, false);
    if (base.early) return [base.early, base.early, base.early, base.early];
    const ruleOnly = () => gradeAssessment(base.ruleStatus, {
      status: base.ruleStatus, score: null,
      evidence: base.hardFailure?.evidence ?? CLASSIFICATION[base.ruleStatus],
      components: base.components, suitability: base.suitability,
      ...(base.sharedTradeoff ? { sharedGraphicsRisk: true } : {}),
      confidence: base.confidence,
    });
    if (base.tierInvariant) {
      const single = ruleOnly();
      return [single, single, single, single];
    }
    // When CPU is unknown and lightweightUnparsedCpu cannot hold, only tier 0 (pure2dUnparsedCpu) can ever use ML
    const lightweightPossible = base.ram.state === "meets" && base.ram.required_mib <= 4096
      && base.gpu.state === "meets" && !base.namedGraphics && (base.lowVideoMemory || base.strongDedicatedMemory);
    if (base.cpu.state === "unknown" && !lightweightPossible) {
      const rest = ruleOnly();
      const canPure2d = base.ram.state === "meets" && base.gpu.state !== "below" && base.gpu.state !== "estimated_below";
      const a0 = canPure2d ? finalizeWithTier(base, profile, 0) : rest;
      return [a0, rest, rest, rest];
    }
    // When GPU model is parsed, playability is monotonic across tiers (0 >= 1 >= 2 >= 3):
    // if tier 0 and tier 3 yield the same verdict type, tiers 1 and 2 are guaranteed identical.
    if (base.mlCtx.hasParsedGpu) {
      const a0 = finalizeWithTier(base, profile, 0);
      const a3 = finalizeWithTier(base, profile, 3);
      if (a0.type === a3.type) return [a0, a0, a0, a0];
      return [a0, finalizeWithTier(base, profile, 1), finalizeWithTier(base, profile, 2), a3];
    }
    return [
      finalizeWithTier(base, profile, 0),
      finalizeWithTier(base, profile, 1),
      finalizeWithTier(base, profile, 2),
      finalizeWithTier(base, profile, 3),
    ];
  };
}
