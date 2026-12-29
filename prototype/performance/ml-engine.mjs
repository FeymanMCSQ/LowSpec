import model from "./ml-model.v2.json" with { type: "json" };
import { HARDWARE_REFERENCE } from "./model.mjs";

export const ML_MODEL_VERSION = model.version;

// Pre-indexed discovery_genre_members.mask bit constants (exact match with discovery_genre_cards)
const ULTRA_LIGHT_MASK = 16384n | 32768n | 16777216n | 33554432n | 4194304n | 67108864n;
const LIGHT_2D_MASK = 32n | 2048n | 4096n | 8192n | 65536n | 131072n | 2097152n | 8388608n
  | 134217728n | 17179869184n | 68719476736n | 137438953472n | 549755813888n;
const HEAVY_3D_MASK = 1048576n | 8589934592n | 64n;

// Equivalent SQLite 64-bit integer expression for zero-overhead genre-tier unpacking
export const GENRE_TIER_SQL = `(CASE
  WHEN (coalesce(gt_m.mask, 0) & ${HEAVY_3D_MASK.toString()}) <> 0 THEN 3
  WHEN (coalesce(gt_m.mask, 0) & ${ULTRA_LIGHT_MASK.toString()}) <> 0 THEN 0
  WHEN (coalesce(gt_m.mask, 0) & ${LIGHT_2D_MASK.toString()}) <> 0 THEN 1
  ELSE 2
END)`;

export function genreTierFromMask(mask) {
  if (mask == null) return 2;
  const m = BigInt(mask);
  if ((m & HEAVY_3D_MASK) !== 0n) return 3;
  if ((m & ULTRA_LIGHT_MASK) !== 0n) return 0;
  if ((m & LIGHT_2D_MASK) !== 0n) return 1;
  return 2;
}

const gpuPowerCache = new Map();
const cpuPowerCache = new Map();

function linearPredict(values, { w, mu, sd }) {
  let sum = w[0];
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    if (v != null && Number.isFinite(v)) {
      sum += w[i + 1] * ((v - mu[i]) / sd[i]);
    }
  }
  return sum;
}

function evalGbdtRegressor(values, gbdt) {
  const sentinel = gbdt.missingSentinel ?? -999;
  const clean = new Array(values.length);
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    clean[i] = (v != null && Number.isFinite(v)) ? v : sentinel;
  }
  let sum = gbdt.base;
  const lr = gbdt.lr;
  const trees = gbdt.trees;
  for (let i = 0; i < trees.length; i++) {
    let node = trees[i];
    while (node.v === undefined) {
      node = clean[node.f] <= node.t ? node.l : node.r;
    }
    sum += lr * node.v;
  }
  return sum;
}

function sigmoid(z) {
  const clamped = Math.max(-30, Math.min(30, z));
  return 1 / (1 + Math.exp(-clamped));
}

function extractGpuSpecVector(variant) {
  const d = variant?.derived;
  if (!d?.compute || !d?.bandwidth) return null;
  const fp32 = Math.sqrt(d.compute[0] * d.compute[1]);
  const bw = Math.sqrt(d.bandwidth[0] * d.bandwidth[1]);
  const vram = Number(variant.vramMiB ?? (variant.memory === "shared" ? 2048 : 4096));
  const shared = variant.memory === "shared" ? 1 : 0;
  const mobile = variant.mobile ? 1 : 0;
  const archYear = Number(model.gpuArchYear[variant.architecture] ?? 2016);
  const oldIgpu = (shared === 1 && archYear <= 2015) ? 1 : 0;
  return [Math.log1p(fp32), Math.log1p(bw), Math.log2(Math.max(256, vram)), shared, mobile, archYear - 2016, oldIgpu];
}

export function gpuLogPower(gpuId, cpuId = null) {
  if (!gpuId) return null;
  const key = `${gpuId}|${cpuId || ""}`;
  if (gpuPowerCache.has(key)) return gpuPowerCache.get(key);
  const entry = HARDWARE_REFERENCE.gpu[gpuId];
  if (!entry) {
    gpuPowerCache.set(key, null);
    return null;
  }
  let variant = cpuId && entry.hosts ? entry.hosts[cpuId] : null;
  if (!variant) variant = entry.variants?.[0] ?? null;
  if (!variant && entry.variantsOf?.length) {
    variant = HARDWARE_REFERENCE.gpu[entry.variantsOf[0]]?.variants?.[0] ?? null;
  }
  const vec = extractGpuSpecVector(variant);
  let val = vec ? linearPredict(vec, model.gpuPowerModel) : null;
  // Single-channel integrated GPUs (such as 6W Intel N100 UHD 24EU) are memory-bandwidth
  // constrained relative to dual-channel desktop/mobile GPUs of the same architecture.
  if (val != null && variant?.memory === "shared" && variant?.maxChannels === 1) {
    val -= 0.42;
  }
  gpuPowerCache.set(key, val);
  return val;
}

export function cpuLogPower(cpuId) {
  if (!cpuId) return null;
  if (cpuPowerCache.has(cpuId)) return cpuPowerCache.get(cpuId);
  const entry = HARDWARE_REFERENCE.cpu[cpuId];
  if (!entry) {
    cpuPowerCache.set(cpuId, null);
    return null;
  }
  const archYear = Number(model.cpuArchYear[entry.architecture] ?? 2016);
  const archAdj = 0.03 * (archYear - 2016);
  const st = entry.derived?.singleThread?.point;
  const mt = entry.derived?.multiThread?.point;
  let val;
  if (st > 0 && mt > 0) {
    val = 0.55 * Math.log(st) + 0.45 * Math.log(mt) + archAdj;
  } else {
    const cores = Number(entry.cores || 2);
    const mhz = Number(entry.maxMHz || entry.baseMHz || 2400);
    val = Math.log(Math.max(1, (mhz / 1000) * (cores ** 0.45))) + archAdj;
  }
  cpuPowerCache.set(cpuId, val);
  return val;
}

function parseDxNumber(raw) {
  if (raw == null) return null;
  const cleaned = String(raw).replace(/[^0-9.]/g, "");
  const num = Number.parseFloat(cleaned);
  return Number.isFinite(num) && num > 0 ? Math.min(12, Math.max(7, num)) : null;
}

function extractRequirementSummary(requirements, era) {
  let parsedGpuDemand = null;
  let reqVram = null;
  let reqDx = null;
  let reqShader = null;
  let hasGpuClause = false;
  let hasDxOrVram = false;

  const gpuReq = requirements.gpu;
  if (gpuReq) {
    hasGpuClause = true;
    const opts = Array.isArray(gpuReq)
      ? gpuReq.map((m) => (typeof m === "string" ? { model: m } : m))
      : (gpuReq.options ?? []);
    if (!Array.isArray(gpuReq) && gpuReq.runtime_api) {
      reqDx = parseDxNumber(gpuReq.runtime_api);
      if (reqDx != null) hasDxOrVram = true;
    }
    for (const o of opts) {
      if (!o || typeof o !== "object") continue;
      if (o.vram_mib > 0) {
        reqVram = reqVram == null ? o.vram_mib : Math.min(reqVram, o.vram_mib);
        hasDxOrVram = true;
      }
      if (o.gpu_api && reqDx == null) {
        reqDx = parseDxNumber(o.gpu_api);
        if (reqDx != null) hasDxOrVram = true;
      }
      if (o.shader_model != null) {
        const sm = Number.parseFloat(o.shader_model);
        if (Number.isFinite(sm) && sm > 0) {
          reqShader = reqShader == null ? sm : Math.min(reqShader, sm);
          hasDxOrVram = true;
        }
      }
      if (o.model) {
        const lp = gpuLogPower(o.model, null);
        if (lp != null) {
          parsedGpuDemand = parsedGpuDemand == null ? lp : Math.min(parsedGpuDemand, lp);
        }
      }
    }
  }

  let parsedCpuDemand = null;
  let reqCores = null;
  let reqClock = null;
  const cpuReq = requirements.cpu;
  if (cpuReq) {
    const opts = Array.isArray(cpuReq)
      ? cpuReq.map((m) => (typeof m === "string" ? { model: m } : m))
      : (cpuReq.options ?? []);
    for (const o of opts) {
      if (!o || typeof o !== "object") continue;
      if (o.cores > 0) reqCores = reqCores == null ? o.cores : Math.min(reqCores, o.cores);
      if (o.clock_mhz > 0) reqClock = reqClock == null ? o.clock_mhz : Math.min(reqClock, o.clock_mhz);
      if (o.model) {
        const lp = cpuLogPower(o.model);
        if (lp != null) {
          parsedCpuDemand = parsedCpuDemand == null ? lp : Math.min(parsedCpuDemand, lp);
        }
      }
    }
  }

  const ramGb = requirements.ram_mib > 0 ? requirements.ram_mib / 1024 : null;
  const eraNum = Number(era || 0);
  const year = eraNum === 1 ? 2010 : eraNum === 2 ? 2016 : eraNum === 3 ? 2022 : 2018;
  return {
    parsedGpuDemand,
    parsedCpuDemand,
    hasParsedGpu: parsedGpuDemand != null,
    hasParsedCpu: parsedCpuDemand != null,
    hasGpuClause,
    hasDxOrVram,
    ramGb,
    logRam: ramGb != null ? Math.log2(Math.max(0.5, ramGb)) : null,
    logVram: reqVram != null ? Math.log2(Math.max(64, reqVram)) : null,
    dx: reqDx,
    shader: reqShader != null ? Math.min(6, Math.max(1, reqShader)) : null,
    era: eraNum,
    year,
    logCores: reqCores != null ? Math.log2(Math.max(1, reqCores)) : null,
    logClock: reqClock != null ? Math.log(Math.max(500, reqClock)) : null,
    vramCond: requirements.gpu_vram_condition ? 1 : 0,
    extraCond: requirements.extra_hardware_conditions ? 1 : 0,
  };
}

export function predictMlPlayability(requirements, profile, era = 0, components = null, genreTier = 2) {
  if (!requirements || !profile?.cpu || !profile?.gpus?.length) return null;
  const userGpuId = profile.gpus[0];
  const userCpuId = profile.cpu;
  const userGpu = gpuLogPower(userGpuId, userCpuId);
  const userCpu = cpuLogPower(userCpuId);
  if (userGpu == null || userCpu == null) return null;

  const summary = extractRequirementSummary(requirements, era);
  if (!summary.hasGpuClause) return null;

  // Prefer the exact non-failing branch selected by checkHardware() so a branch
  // disqualified by VRAM or graphics API limits never leaks into the ML estimate.
  const evaluatedGpuModel = components?.gpu?.comparison?.required
    ?? (components?.gpu?.evidence === "listed_model" ? components.gpu.model : null);
  const evaluatedGpuDemand = evaluatedGpuModel ? gpuLogPower(evaluatedGpuModel, null) : null;
  const evaluatedCpuModel = components?.cpu?.comparison?.required
    ?? (components?.cpu?.evidence === "listed_model" ? components.cpu.model : null);
  const evaluatedCpuDemand = evaluatedCpuModel ? cpuLogPower(evaluatedCpuModel) : null;

  const parsedGpuDemand = evaluatedGpuDemand ?? summary.parsedGpuDemand;
  const hasParsedGpu = parsedGpuDemand != null;
  const parsedCpuDemand = evaluatedCpuDemand ?? summary.parsedCpuDemand;
  const hasParsedCpu = parsedCpuDemand != null;

  const gtier = Number.isFinite(genreTier) ? genreTier : 2;
  const isUltraLight = gtier === 0 ? 1 : 0;
  const isLight = gtier <= 1 ? 1 : 0;
  const isHeavy = gtier >= 3 ? 1 : 0;

  const fallbackDemand = hasParsedGpu ? null : evalGbdtRegressor([
    summary.year,
    summary.logRam,
    summary.logVram,
    summary.dx,
    summary.shader,
    parsedCpuDemand,
    summary.logCores,
    summary.logClock,
    gtier,
    isUltraLight,
    isLight,
    isHeavy,
    summary.vramCond,
    summary.extraCond,
  ], model.demandGbdt);

  const gameGpuDemand = hasParsedGpu ? parsedGpuDemand : fallbackDemand;
  const gpuHeadroomRaw = userGpu - gameGpuDemand;
  const gpuHeadroom = Math.max(-3.5, Math.min(4.5, gpuHeadroomRaw));
  const gpuRatio = Math.exp(gpuHeadroomRaw);

  const eraCpuBase = summary.year <= 2012 ? 1.7 : summary.year <= 2018 ? 2.3 : 3.0;
  const gameCpuDemand = hasParsedCpu ? parsedCpuDemand : eraCpuBase;
  const cpuHeadroom = Math.max(-3, Math.min(3, userCpu - gameCpuDemand));

  const userRamGb = profile.ramMiB > 0 ? profile.ramMiB / 1024 : 8;
  const userRamLog = Math.log2(Math.max(2, Math.min(256, userRamGb)));
  const reqRamLog = summary.logRam ?? 2;
  const ramHeadroom = Math.max(-3, Math.min(3, userRamLog - reqRamLog));

  const gpuEntry = HARDWARE_REFERENCE.gpu[userGpuId];
  const isShared = (gpuEntry?.hostOnly || gpuEntry?.variants?.[0]?.memory === "shared") ? 1 : 0;
  const year3d = (summary.year - 2010) * (1 - 0.75 * isLight);

  const logit = linearPredict([
    gpuHeadroom,
    cpuHeadroom,
    ramHeadroom,
    isUltraLight,
    isLight,
    year3d,
    isHeavy,
    isShared,
  ], model.playabilityModel);
  const probability = sigmoid(logit);
  const thresholds = model.playabilityModel.thresholds;
  const band = probability >= thresholds.likely ? "likely"
    : probability >= thresholds.borderline ? "borderline" : "estimated";

  return {
    version: model.version,
    probability: Math.round(probability * 1000) / 1000,
    band,
    gpuRatio: Math.round(gpuRatio * 1000) / 1000,
    gpuHeadroom: Math.round(gpuHeadroom * 1000) / 1000,
    cpuHeadroom: Math.round(cpuHeadroom * 1000) / 1000,
    genreTier: gtier,
    hasParsedGpu,
    hasDxOrVram: summary.hasDxOrVram,
    demandSource: hasParsedGpu ? "parsed_specs" : "gbdt_fallback",
  };
}
