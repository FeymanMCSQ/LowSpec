import { normalizeModel } from "./hardware.mjs";

function optionalInteger(value, label) {
  if (value == null) return null;
  if (!Number.isSafeInteger(value) || value <= 0) throw new RangeError(`${label} must be a positive integer`);
  return value;
}

function directxVersions(values, label) {
  if (values == null) return [];
  if (!Array.isArray(values) || values.some((value) => !/^(?:[5-9]|1[012])(?:\.\d)?[abc]?$/i.test(String(value)))) {
    throw new TypeError(`${label} must be an array of explicit DirectX versions`);
  }
  return values.map((value) => String(value).toLowerCase().replace(/\.0$/, ""));
}

function featureLevel(value) {
  if (value == null) return null;
  if (typeof value !== "string" || !/^(?:9[_.][123]|10[_.][01]|11[_.][01]|12[_.][012])$/.test(value)) {
    throw new RangeError("featureLevel must be an explicit Direct3D feature level such as 11_0");
  }
  return value.replace(".", "_");
}

export function makeProfile(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new TypeError("Expected a PC profile object");
  }
  const platform = input.platform ?? "windows";
  if (!["windows", "mac", "linux"].includes(platform)) {
    throw new RangeError("Platform must be windows, mac, or linux");
  }
  const ramMiB = optionalInteger(input.ramMiB, "ramMiB");
  const memoryChannels = input.memoryChannels ?? null;
  if (memoryChannels != null && ![1, 2].includes(memoryChannels)) {
    throw new RangeError("memoryChannels must be 1 or 2");
  }
  const cpu = typeof input.cpu === "string" ? { model: input.cpu } : (input.cpu ?? {});
  const cpuDetails = {
    model: normalizeModel(cpu.model, "cpu"),
    cores: optionalInteger(cpu.cores, "CPU cores"),
    threads: optionalInteger(cpu.threads, "CPU threads"),
    base_mhz: optionalInteger(cpu.baseMHz, "baseMHz"),
    max_mhz: optionalInteger(cpu.maxMHz, "maxMHz"),
    instruction_sets: cpu.instructionSets ?? [],
    known_absent_instruction_sets: cpu.knownAbsentInstructionSets ?? [],
  };
  if (cpuDetails.base_mhz && cpuDetails.max_mhz && cpuDetails.base_mhz > cpuDetails.max_mhz) {
    throw new RangeError("maxMHz must be at least baseMHz");
  }
  const gpus = input.gpus ?? (input.gpu == null ? [] : [input.gpu]);
  if (!Array.isArray(gpus) || gpus.some((item) =>
    typeof item !== "string" && !(item && typeof item === "object" && !Array.isArray(item)))) {
    throw new TypeError("gpus must contain model names or adapter objects");
  }
  const gpuAdapters = gpus.map((value) => {
    const gpu = typeof value === "string" ? { model: value } : value;
    return {
      model: normalizeModel(gpu.model, "gpu"),
      vram_mib: optionalInteger(gpu.vramMiB, "vramMiB"),
      vram_is_floor: gpu.vramMiBIsFloor === true,
      shared_memory_mib: optionalInteger(gpu.sharedVideoMemoryMiB, "sharedVideoMemoryMiB"),
      feature_level: featureLevel(gpu.featureLevel),
      feature_level_is_floor: gpu.featureLevelIsFloor === true,
      apis: directxVersions(gpu.directxVersions, "GPU directxVersions"),
    };
  });
  const preferences = input.preferences ?? [];
  if (!Array.isArray(preferences) || preferences.length > 20 || preferences.some((label) => typeof label !== "string")) {
    throw new TypeError("preferences must contain up to 20 labels");
  }
  return {
    platform, ramMiB, memoryChannels, cpu: cpuDetails.model, cpuDetails, gpuAdapters,
    gpus: [...new Set(gpuAdapters.map((adapter) => adapter.model).filter(Boolean))],
    runtimeApis: directxVersions(input.directxVersions, "System directxVersions"),
    preferences: [...new Set(preferences.map((label) => label.normalize("NFKC").trim().toLowerCase()).filter(Boolean))],
  };
}

// The existing benchmarks table holds Blender rendering cohorts. They are
// exposed as context only and never satisfy a game's performance requirements.
export function indexBenchmarks(rows) {
  const index = new Map();
  for (const { kind, model, version, backend, score, sample_count: samples } of rows) {
    const device = `${kind}:${model}`;
    if (!index.has(device)) index.set(device, new Map());
    index.get(device).set(`${version}/${backend}`, { score, samples });
  }
  return index;
}

function sharedRenderingBenchmark(kind, actual, required, benchmarks) {
  const userCohorts = benchmarks.get(`${kind}:${actual}`);
  const requirementCohorts = benchmarks.get(`${kind}:${required}`);
  if (!userCohorts || !requirementCohorts) return null;
  let best = null;
  for (const [cohort, user] of userCohorts) {
    const target = requirementCohorts.get(cohort);
    if (!target) continue;
    const samples = Math.min(user.samples, target.samples);
    if (!best || samples > best.samples || (samples === best.samples && cohort > best.cohort)) {
      best = { cohort, samples, rendering_ratio: user.score / target.score, actual, required };
    }
  }
  return best;
}

function unknown(evidence) {
  return { state: "unknown", evidence };
}

function meets(evidence, details = {}) {
  return { state: "meets", evidence, ratio: 1, ...details };
}

function threshold(actual, required, label) {
  if (actual == null) return unknown(`unassessed_${label}`);
  return actual >= required ? meets(`listed_${label}`, { actual, required }) : {
    state: "below", evidence: `insufficient_${label}`, actual, required, ratio: actual / required,
  };
}

function supportsVersion(versions, required) {
  return versions.includes(required.replace(/\.0$/, ""));
}

function levelNumber(level) {
  return level == null ? null : Number(level.replace("_", ""));
}

function modelEvidence(kind, actual, required, benchmarks, compareModels) {
  if (!required) return null;
  if (!actual) return unknown("missing_or_unrecognized_hardware");
  if (actual === required) return meets("listed_model", { model: actual });
  const comparison = compareModels?.(kind, actual, required);
  if (comparison?.status === "borderline" || comparison?.status === "below") {
    return { state: comparison.status === "below" ? "estimated_below" : "borderline",
      evidence: "hardware_estimate", model: actual, comparison };
  }
  if (comparison) return meets("hardware_estimate", { model: actual, comparison });
  const render = sharedRenderingBenchmark(kind, actual, required, benchmarks);
  return render ? { ...unknown("rendering_benchmark_only"), ...render } : unknown("no_shared_gaming_benchmark");
}

function cpuChecks(requirement, cpu, benchmarks, compareModels, estimates) {
  const checks = [];
  if (requirement.family) checks.push(estimates?.family(requirement, cpu) ?? unknown("unbounded_cpu_family"));
  if (requirement.model) checks.push(modelEvidence("cpu", cpu.model, requirement.model, benchmarks, compareModels));
  for (const instruction of requirement.instruction_sets ?? []) {
    if (cpu.instruction_sets?.includes(instruction)) checks.push(meets("listed_instruction_set", { required: instruction }));
    else if (cpu.known_absent_instruction_sets?.includes(instruction)) {
      checks.push({ state: "below", evidence: "unsupported_instruction_set", required: instruction });
    } else checks.push(unknown("unassessed_instruction_set"));
  }
  for (const field of ["cores", "threads", "base_mhz"]) {
    if (requirement[field] != null) checks.push(threshold(cpu[field], requirement[field], field));
  }
  if (requirement.clock_mhz != null) {
    const speed = requirement.clock_mhz;
    if (cpu.base_mhz != null && cpu.base_mhz >= speed) {
      checks.push(meets("listed_clock_threshold", { actual: cpu.base_mhz, required: speed }));
    }
    else if (cpu.max_mhz != null && cpu.max_mhz < speed) checks.push(threshold(cpu.max_mhz, speed, "clock_mhz"));
    else checks.push(estimates?.clock(speed, cpu) ?? unknown("unassessed_clock_threshold"));
  }
  return checks;
}

function gpuChecks(requirement, adapter, benchmarks, compareModels, estimates, platform) {
  const checks = [];
  if (requirement.model) checks.push(modelEvidence("gpu", adapter.model, requirement.model, benchmarks, compareModels));
  if (requirement.vram_mib != null) {
    const memory = requirement.shared_memory_allowed && adapter.shared_memory_mib != null
      ? Math.max(adapter.vram_mib ?? 0, adapter.shared_memory_mib) : adapter.vram_mib;
    checks.push(estimates?.memory(requirement, adapter, memory) ?? (
      adapter.vram_is_floor && memory < requirement.vram_mib ? unknown("unassessed_video_memory")
        : threshold(memory, requirement.vram_mib, "video_memory")));
  }
  if (requirement.feature_level) {
    const actual = levelNumber(adapter.feature_level);
    const required = levelNumber(requirement.feature_level);
    checks.push(adapter.feature_level_is_floor && actual < required ? unknown("unassessed_directx_feature_level")
      : threshold(actual, required, "directx_feature_level"));
  }
  if (requirement.gpu_api) {
    checks.push(estimates?.api(requirement.gpu_api, adapter) ?? (supportsVersion(adapter.apis, requirement.gpu_api)
      ? meets("listed_gpu_directx_api", { required: requirement.gpu_api }) : unknown("unassessed_gpu_directx_api")));
  }
  if (estimates) checks.push(...estimates.graphics(requirement, adapter, platform));
  return checks;
}

function options(value) {
  if (!value) return { options: [] };
  return Array.isArray(value) ? {
    options: value.map((model) => (typeof model === "string" ? { model } : model)),
  } : value;
}

function conjunction(checks, partial = false) {
  if (!checks.length) return unknown("missing_or_unsupported_requirement");
  const incomplete = checks.find((check) => check.state === "unknown");
  const below = checks.find((check) => check.state === "below");
  if (below) return below;
  if (incomplete) {
    if (!partial) return incomplete;
    const useful = checks.filter((check) => check.state !== "unknown");
    if (!useful.length) return incomplete;
    return { ...conjunction(useful), incomplete: true, checks };
  }
  const estimated = checks.find((check) => check.state === "estimated_below")
    ?? checks.find((check) => check.state === "borderline");
  if (estimated) return { ...estimated, ...(checks.length > 1 ? { checks } : {}) };
  if (checks.length === 1) return checks[0];
  const estimate = checks.filter((check) => check.comparison?.ratio)
    .sort((a, b) => a.comparison.ratio.central - b.comparison.ratio.central)[0];
  if (estimate) return { ...estimate, checks };
  const model = checks.find((check) => check.evidence === "listed_model");
  return meets("listed_hardware_thresholds", { checks, ...(model ? { model: model.model } : {}) });
}

function disjunction(results, hasUnparsedAlternative, partial = false) {
  if (partial) {
    // Alternative published configurations are separate paths to satisfying a
    // requirement. Prefer the best evidenced alternative within a verdict.
    results = [...results].sort((a, b) => Number(Boolean(a.incomplete)) - Number(Boolean(b.incomplete)) ||
      (b.comparison?.ratio?.central ?? b.ratio ?? 0) - (a.comparison?.ratio?.central ?? a.ratio ?? 0));
  }
  // A runtime or memory check on an unresolved alternative cannot displace
  // a complete, though uncertain, comparison against another listed model.
  const pass = results.find((result) => result.state === "meets" && !result.comparison && !result.incomplete)
    ?? results.find((result) => result.state === "meets" && !result.incomplete)
    ?? (partial && results.find((result) => result.state === "borderline" && !result.incomplete))
    ?? results.find((result) => result.state === "meets");
  if (pass) return pass;
  if (results.length && !hasUnparsedAlternative && results.every((result) => result.state === "below")) {
    return results[0];
  }
  if (!hasUnparsedAlternative || partial) {
    const borderline = results.find((result) => result.state === "borderline");
    if (borderline) return borderline;
    const estimated = results.find((result) => result.state === "estimated_below");
    if (estimated && results.every((result) => ["below", "estimated_below"].includes(result.state))) return estimated;
  }
  return results.find((result) => result.state === "unknown") ?? unknown("unresolved_alternative");
}

function cachedCheck(cache, key, evaluate) {
  if (!cache) return evaluate();
  if (!cache.has(key)) cache.set(key, evaluate());
  return cache.get(key);
}

export function checkHardware(requirements, profile, benchmarks, compareModels, estimates) {
  const cpuRequirement = options(requirements.cpu);
  const cpuDetails = profile.cpuDetails ?? { model: profile.cpu };
  const cpu = cachedCheck(estimates?.cpuCache, estimates?.cpuKey, () => disjunction(
    cpuRequirement.options.map((option) => {
      const checks = cpuChecks(option, cpuDetails, benchmarks, compareModels, estimates);
      if (estimates && option.unparsed) checks.push(unknown("unparsed_cpu_clause"));
      return conjunction(checks, !!estimates);
    }),
    cpuRequirement.unparsed_alternative, !!estimates,
  ));
  const gpu = cachedCheck(estimates?.gpuCache, estimates?.gpuKey,
    () => checkGraphics(requirements, profile, benchmarks, compareModels, estimates));
  let ram = unknown("missing_or_conditional_ram_requirement");
  if (requirements.ram_mib != null) {
    ram = profile.ramMiB == null ? unknown("missing_profile_ram") : {
      state: profile.ramMiB < requirements.ram_mib ? "below" : "meets",
      evidence: "listed_ram",
      required_mib: requirements.ram_mib,
      ratio: profile.ramMiB / requirements.ram_mib,
    };
  }
  return { cpu, gpu, ram };
}

function checkGraphics(requirements, profile, benchmarks, compareModels, estimates) {
  const graphics = options(requirements.gpu);
  const adapters = profile.gpuAdapters ?? profile.gpus.map((model) => ({ model, apis: [] }));
  const gpuBranches = [];
  const gpuOptions = graphics.options.length ? graphics.options
    : (!graphics.unparsed_alternative && (graphics.vram_mib || graphics.feature_level || (estimates && graphics.runtime_api)) ? [{}] : []);
  for (const adapter of adapters) {
    for (const option of gpuOptions) {
      const common = {
        ...option,
        vram_mib: Math.max(option.vram_mib ?? 0, graphics.vram_mib ?? 0) || undefined,
        feature_level: levelNumber(graphics.feature_level) >= levelNumber(option.feature_level)
          ? graphics.feature_level : option.feature_level,
      };
      const checks = gpuChecks(common, adapter, benchmarks, compareModels, estimates, profile.platform);
      if (estimates && common.unparsed) checks.push(unknown("unparsed_graphics_clause"));
      if (estimates && graphics.runtime_api) checks.push(estimates.runtime(graphics.runtime_api, adapter));
      gpuBranches.push(conjunction(checks, !!estimates));
    }
  }
  let gpu = disjunction(gpuBranches, graphics.unparsed_alternative, !!estimates);
  if (requirements.gpu_vram_condition) {
    if (!estimates || ["requires_dedicated_video_memory", "insufficient_video_memory"].includes(gpu.evidence)) {
      gpu = unknown("unassessed_video_memory");
    } else {
      gpu = { ...gpu, incomplete: true };
    }
  }
  const viable = gpu.state === "meets" || gpu.state === "borderline";
  if (graphics.unparsed_feature_level && viable) gpu = unknown("unassessed_directx_feature_level");
  if (!estimates && graphics.runtime_api && viable && !supportsVersion(profile.runtimeApis ?? [], graphics.runtime_api)) {
    gpu = unknown("unassessed_directx_runtime");
  }

  return gpu;
}

export function scoreTier(requirements, profile, benchmarks = new Map(), compareModels) {
  if (!requirements) {
    return { status: "unknown", score: null, evidence: "no_requirements", components: null };
  }
  const components = checkHardware(requirements, profile, benchmarks, compareModels);
  const { ram } = components;
  const checks = Object.values(components);
  const score = requirements.extra_hardware_conditions || checks.some((check) => check.ratio == null)
    ? null
    : Math.min(100, Math.floor(100 * Math.min(...checks.map((check) => check.ratio))));
  const hardFailure = ram.state === "below" ? ram
    : (!requirements.extra_hardware_conditions ? checks.find((check) => check.state === "below") : null);
  if (hardFailure) {
    return { status: "incompatible", score, evidence: hardFailure === ram ? "insufficient_ram" : hardFailure.evidence, components };
  }
  if (!requirements.extra_hardware_conditions && checks.some((check) => check.state === "estimated_below")) {
    return { status: "estimated_below", score: null, evidence: "estimated_below", components };
  }
  if (!requirements.extra_hardware_conditions && checks.some((check) => check.state === "borderline") &&
      checks.every((check) => check.state === "meets" || check.state === "borderline")) {
    return { status: "borderline", score: null, evidence: "hardware_estimate", components };
  }
  if (requirements.extra_hardware_conditions || checks.some((check) => check.state !== "meets")) {
    return {
      status: "unknown", score,
      evidence: requirements.extra_hardware_conditions ? "additional_hardware_conditions" : "incomplete_evidence",
      components,
    };
  }
  const evidence = checks.some((check) => check.evidence === "hardware_estimate")
    ? "hardware_estimate" : "listed_requirements";
  return { status: "compatible", score, components, evidence };
}

// Old bundles retained only the fastest observation. Keep that evidence
// visible, but require a complete group for a settings-independent positive.
export function withMeasurements(result, observation) {
  if (!observation) return result;
  if (result.type === "below") return { ...result, observation };
  const runs = observation.runs;
  const actionable = Array.isArray(runs) && runs.length > 0 &&
    runs.every(run => Number.isFinite(run.average_fps) && run.average_fps >= 30);
  return { ...result, type: "tested", classification: "tested", actionable, observation };
}

export function decodeTier(row) {
  if (!row?.source_id) return null;
  return {
    source_id: row.source_id,
    cpu: JSON.parse(row.cpu),
    gpu: JSON.parse(row.gpu),
    ram_mib: row.ram_mib,
    gpu_vram_condition: Boolean(row.gpu_vram_condition),
    extra_hardware_conditions: Boolean(row.extra_hardware_conditions),
  };
}
