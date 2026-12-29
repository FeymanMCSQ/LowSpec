import model from "./ml-model.v1.json" with { type: "json" };
import { HARDWARE_REFERENCE } from "./model.mjs";

export const ML_MODEL_VERSION = model.version;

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
  return [Math.log1p(fp32), Math.log1p(bw), Math.log2(Math.max(256, vram)), shared, mobile];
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
  const val = vec ? linearPredict(vec, model.gpuPowerModel) : null;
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
  const st = entry.derived?.singleThread?.point;
  const mt = entry.derived?.multiThread?.point;
  let val;
  if (st > 0 && mt > 0) {
    val = 0.55 * Math.log(st) + 0.45 * Math.log(mt);
  } else {
    const cores = Number(entry.cores || 2);
    const mhz = Number(entry.maxMHz || entry.baseMHz || 2400);
    val = Math.log(Math.max(1, (mhz / 1000) * (cores ** 0.45)));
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
    era: Number(era || 0),
    logCores: reqCores != null ? Math.log2(Math.max(1, reqCores)) : null,
    logClock: reqClock != null ? Math.log(Math.max(500, reqClock)) : null,
    vramCond: requirements.gpu_vram_condition ? 1 : 0,
    extraCond: requirements.extra_hardware_conditions ? 1 : 0,
  };
}

export function predictMlPlayability(requirements, profile, era = 0, components = null) {
  if (!requirements || !profile?.cpu || !profile?.gpus?.length) return null;
  const userGpuId = profile.gpus[0];
  const userCpuId = profile.cpu;
  const userGpu = gpuLogPower(userGpuId, userCpuId);
  const userCpu = cpuLogPower(userCpuId);
  if (userGpu == null || userCpu == null) return null;

  const summary = extractRequirementSummary(requirements, era);
  if (!summary.hasGpuClause) return null;

  // Prefer the exact winning non-failing branch selected by checkHardware() so a
  // branch disqualified by VRAM/API constraints can never leak into the ML score.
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

  const fallbackDemand = linearPredict([
    summary.era,
    summary.logRam,
    summary.logVram,
    summary.dx,
    summary.shader,
    parsedCpuDemand,
    summary.logCores,
    summary.logClock,
    summary.vramCond,
    summary.extraCond,
  ], model.demandFallbackModel);

  const gameGpuDemand = hasParsedGpu ? parsedGpuDemand : fallbackDemand;
  const gpuHeadroom = userGpu - gameGpuDemand;
  const gpuRatio = Math.exp(gpuHeadroom);

  const eraCpuBase = summary.era <= 1 ? 1.7 : summary.era === 2 ? 2.3 : 3.0;
  const gameCpuDemand = hasParsedCpu ? parsedCpuDemand : eraCpuBase;
  const cpuHeadroom = Math.max(-3, Math.min(4, userCpu - gameCpuDemand));

  const userRamGb = profile.ramMiB > 0 ? profile.ramMiB / 1024 : 8;
  const userRamLog = Math.log2(Math.max(2, Math.min(256, userRamGb)));
  const reqRamLog = summary.logRam ?? 2;
  const ramHeadroom = Math.max(-3, Math.min(4, userRamLog - reqRamLog));

  const gpuEntry = HARDWARE_REFERENCE.gpu[userGpuId];
  const isShared = (gpuEntry?.hostOnly || gpuEntry?.variants?.[0]?.memory === "shared") ? 1 : 0;
  const eraNorm = summary.era > 0 ? summary.era : 2;

  const logit = linearPredict([
    gpuHeadroom,
    cpuHeadroom,
    ramHeadroom,
    eraNorm,
    isShared,
    hasParsedGpu ? 1 : 0,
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
    hasParsedGpu,
    hasDxOrVram: summary.hasDxOrVram,
    demandSource: hasParsedGpu ? "parsed_specs" : "metadata_fallback",
  };
}
