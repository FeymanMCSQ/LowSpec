import reference from "./reference.v1.json" with { type: "json" };

export const MODEL_VERSION = reference.version;
export const HARDWARE_REFERENCE = reference;

const GTX_1050 = "nvidia gtx 1050";
const LEGACY_GPU_ALIASES = {
  "nvidia gt 8800": "nvidia geforce 8800 gt",
  "nvidia gt 9600": "nvidia geforce 9600 gt",
  "nvidia gt 9800": "nvidia geforce 9800 gt",
  "nvidia gt 8600": "nvidia geforce 8600 gt",
  "nvidia gts 8800": "nvidia geforce 8800 gts",
};
const GPU_FACTORS = { sweep: 2, sameArchitecture: 1 };
const INTENSITY = [16, 64];
const DEFAULT_GPU_MODEL = "roofline-plus-resource-check";

function variants(id, profile) {
  const canonicalId = LEGACY_GPU_ALIASES[id] ?? id;
  const gpu = reference.gpu[canonicalId];
  if (!gpu) return [];
  // The discovery profile's existing GTX 1050 label explicitly selects the
  // desktop 2 GB SKU. A game's bare name leaves the retail variant open.
  if (canonicalId === GTX_1050 && profile?.gpuAdapters?.some((part) => part.model === canonicalId && part.vram_mib === 2048)) {
    return reference.gpu["nvidia gtx 1050 2gb"].variants;
  }
  if (profile?.cpu && gpu.hosts?.[profile.cpu]) {
    const host = gpu.hosts[profile.cpu];
    if (host.maxChannels && profile.memoryChannels > host.maxChannels) return [];
    return [host];
  }
  if (gpu.hostOnly) return [];
  return gpu.variants ?? gpu.variantsOf.flatMap((member) => reference.gpu[member].variants);
}

export function hasGpuEstimate(id, profile) {
  return variants(id, profile).length > 0;
}

export function gpuCapabilities(id, profile) {
  const parts = variants(id, profile);
  if (!parts.length) return {};
  const architectures = new Set(parts.map((part) => part.architecture).filter(Boolean));
  return {
    memory: parts[0].memory,
    ...(architectures.size === 1 ? { architecture: [...architectures][0] } : {}),
    featureLevel: parts.map((part) => part.featureLevel).sort()[0],
    featureLevelIsFloor: parts.some((part) => part.featureLevelIsFloor),
    ...(parts.every((part) => part.vramMiB) ? {
      vramMiB: Math.min(...parts.map((part) => part.vramMiB)),
      vramMiBIsFloor: parts.some((part) => part.vramMiBIsFloor) || new Set(parts.map((part) => part.vramMiB)).size > 1,
    } : {}),
  };
}

function geometric(values) {
  if (values.every(value => value === values[0])) return values[0];
  return Math.exp(values.reduce((total, value) => total + Math.log(value), 0) / values.length);
}

function compareAxes(actual, required, stencil) {
  const range = [actual.range[0] / required.range[1], actual.range[1] / required.range[0]];
  return { low: range[0] / stencil, high: range[1] * stencil, point: actual.point / required.point };
}

function mergeBands(values) {
  return {
    low: Math.min(...values.map((value) => value.low)),
    high: Math.max(...values.map((value) => value.high)),
    point: geometric(values.map((value) => value.point)),
  };
}

function finish(band, details) {
  const status = band.low >= 1 ? "strong" : band.high < 1 ? "below" : "borderline";
  const round = (value) => Math.round(value * 1e5) / 1e5;
  return { status, modelVersion: MODEL_VERSION, ...details,
    ratio: { lower: round(band.low), upper: round(band.high), central: round(band.point) },
  };
}

function cpuComparison(actual, required, mode) {
  const a = actual.derived;
  const r = required.derived;
  const single = compareAxes(a.singleThread, r.singleThread, actual.architecture === required.architecture ? 1 : 1.25);
  const multi = compareAxes(a.multiThread, r.multiThread, 1);
  const transfer = Boolean(a.pooledPerCoreRate || r.pooledPerCoreRate);
  const maxA = actual.maxMHz ?? actual.baseMHz;
  const maxR = required.maxMHz ?? required.baseMHz;
  const activeA = actual.performanceCores || actual.cores;
  const activeR = required.performanceCores || required.cores;
  if (actual.architecture === required.architecture && actual.mobile === required.mobile) {
    // Compare the same scheduler and clock scenarios in both directions.
    // An efficiency-only processor has one uniform pool of physical cores.
    const base = actual.baseMHz / required.baseMHz;
    const peak = maxA / maxR;
    // Per-cycle factors cancel here. Reconstruct the paired clock scenarios
    // before rounding instead of dividing two rounded precomputed points.
    const fraction = actual.mobile ? 0.65 : 0.85;
    const active = actual.baseMHz <= maxA * fraction && required.baseMHz <= maxR * fraction
      ? peak : Math.max(actual.baseMHz, maxA * fraction) / Math.max(required.baseMHz, maxR * fraction);
    single.point = base === peak || active === peak ? peak : Math.sqrt(active * peak);
    single.low = Math.min(base, peak);
    single.high = Math.max(base, peak);
    const mtRates = [activeA / activeR, actual.cores / required.cores, actual.threads / required.threads];
    // Different hybrid SKUs can schedule work on different pools even with
    // identical core counts. Include both mixed dispatch directions.
    if (actual !== required && (activeA < actual.cores || activeR < required.cores)) {
      mtRates.push(activeA / required.cores, actual.cores / activeR);
    }
    multi.low = single.low * Math.min(...mtRates);
    multi.high = single.high * Math.max(...mtRates);
    multi.point = (base === peak ? peak : Math.sqrt(base * peak)) * mtRates[0];
  } else if (transfer) {
    // A pooled rate on one side cannot identify its IPC relative to a
    // calibrated part. Use the same clock/core proxy for both points.
    // Preserve both empirical and uncalibrated scenarios in the envelope.
    const slow = actual.baseMHz / maxR, fast = maxA / required.baseMHz;
    single.point = slow === fast ? slow : Math.sqrt(slow * fast);
    multi.point = single.point * actual.cores / required.cores;
    single.low = Math.min(single.low, slow);
    single.high = Math.max(single.high, fast);
    multi.low = Math.min(multi.low, slow * activeA / required.threads);
    multi.high = Math.max(multi.high, fast * actual.threads / activeR);
  }
  const cpuBand = mode === "single" ? single : mode === "multi" ? multi : mergeBands([single, multi]);
  return finish(cpuBand, {
    group: "an experimental CPU specification estimate",
    method: transfer ? "paired-clock-and-core-scenarios" : "frontend-width-and-integer-rate",
    axes: { singleThread: single, multiThread: multi },
    sources: [...new Set([...actual.sources, ...required.sources])],
    anchorModels: [...new Set([...a.architectureAnchors, ...r.architectureAnchors])],
  });
}

function gpuPair(actual, required, options, profile) {
  const a = actual.derived;
  const r = required.derived;
  const names = Object.keys(a).filter((axis) => Object.hasOwn(r, axis) &&
    (options.gpuModel !== "compute-bandwidth" || axis === "compute" || axis === "bandwidth"));
  if (!names.includes("compute") || !names.includes("bandwidth")) return null;
  const configuredChannels = profile?.memoryChannels;
  const assumed = actual.memory === "shared";
  const resources = Object.fromEntries(names.map((axis) => {
    let [lower, upper] = a[axis];
    if (axis === "bandwidth" && assumed && configuredChannels && actual.maxChannels !== 1) {
      lower *= configuredChannels;
      upper /= 2 / configuredChannels;
    }
    return [axis, [lower, upper]];
  }));
  const axes = Object.fromEntries(names.map((axis) => {
    const [lower, upper] = resources[axis];
    const [targetLower, targetUpper] = r[axis];
    const low = lower / targetUpper, high = upper / targetLower;
    return [axis, { low, high, point: low === high ? low : Math.sqrt(low * high) }];
  }));
  const pairs = Object.values(axes);
  // Unknown workloads can load different bottlenecks. The strength decision
  // must withstand each included axis, plus a cross-architecture stress factor.
  const stress = actual.architecture === required.architecture
    ? GPU_FACTORS.sameArchitecture : options.gpuStress ?? GPU_FACTORS.sweep;
  if (options.gpuModel === "roofline" || options.gpuModel === DEFAULT_GPU_MODEL) {
    const capacity = (spec, i, intensity) => Math.min(spec.compute[i], spec.bandwidth[i] * intensity);
    const middle = Math.sqrt(INTENSITY[0] * INTENSITY[1]);
    const lower = i => capacity(resources, 0, i) / capacity(r, 1, i);
    const upper = i => capacity(resources, 1, i) / capacity(r, 0, i);
    const lowerMid = lower(middle), upperMid = upper(middle);
    let low = Math.min(lowerMid, ...INTENSITY.map(lower)) / stress;
    let high = Math.max(upperMid, ...INTENSITY.map(upper)) * stress;
    let point = lowerMid === upperMid ? lowerMid : Math.sqrt(lowerMid * upperMid);
    if (options.gpuModel === DEFAULT_GPU_MODEL) {
      // A disparity in fixed-function capacity that persists even in the
      // favorable scenario blocks a strong call. Conversely, a compute/
      // memory shortfall cannot decide workloads where the full set of
      // resources still admits a stronger scenario.
      for (const axis of [axes.texture, axes.pixel].filter(Boolean)) {
        low = Math.min(low, axis.high * stress);
        high = Math.max(high, axis.low / stress);
      }
      point = Math.min(high, Math.max(low, geometric(pairs.map((axis) => axis.point))));
    }
    return { low, high, point, axes, assumed, stress };
  }
  return { low: Math.min(...pairs.map((axis) => axis.low)) / stress,
    high: Math.max(...pairs.map((axis) => axis.high)) * stress,
    point: geometric(pairs.map((axis) => axis.point)), axes, assumed, stress };
}

export function compareHardware(kind, actualId, requiredId, profile, options = {}) {
  if (kind === "cpu") {
    const actual = reference.cpu[actualId];
    const required = reference.cpu[requiredId];
    if (!actual || !required) return null;
    if (!options.extended && [actual, required].some((part) => part.architecture === "golden-cove")) return null;
    return { actual: actualId, required: requiredId, ...cpuComparison(actual, required, options.cpuModel) };
  }

  const model = { gpuModel: DEFAULT_GPU_MODEL, ...options };
  const host = !options.extended && profile?.cpu === "intel core i5-1240p" ? { ...profile, cpu: null } : profile;
  const actual = variants(actualId, host);
  const required = variants(requiredId);
  if (!actual.length || !required.length) return null;
  const pairs = actual.flatMap((a) => required.map((r) => gpuPair(a, r, model, profile)));
  if (pairs.some((pair) => pair == null)) return null;
  return finish(mergeBands(pairs), { actual: actualId, required: requiredId,
    group: "an experimental graphics resource estimate",
    method: model.gpuModel,
    axes: pairs.map((pair) => pair.axes),
    architectureStress: Math.max(...pairs.map((pair) => pair.stress)),
    sharedMemoryAssumption: pairs.some((pair) => pair.assumed)
      ? (actual.every(part => part.maxChannels === 1) ? "single-channel controller"
        : profile?.memoryChannels ? `${profile.memoryChannels}-channel scenario` : "unknown channels, one-channel lower scenario")
      : null,
    laptopPowerAssumption: actual.some((part) => part.mobile)
      ? "Notebook power limit is unknown; the estimate spans a lower-power clock scenario." : null,
    sources: [...new Set([...actual, ...required].flatMap((part) => part.sources))],
  });
}

export function modelComparator(profile, options = {}) {
  const cache = new Map();
  return (kind, actual, required) => {
    const identity = `${kind}:${actual}:${required}`;
    if (!cache.has(identity)) cache.set(identity, compareHardware(kind, actual, required, profile, options));
    return cache.get(identity);
  };
}
