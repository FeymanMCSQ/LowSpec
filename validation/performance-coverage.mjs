import { readFileSync } from "node:fs";

import { openDiscovery } from "../prototype/discovery.mjs";
import { compareSpecifications, LOW_END_CONFIGS } from "../prototype/hardware.mjs";
import { HARDWARE_REFERENCE, MODEL_VERSION } from "../prototype/performance/model.mjs";

const input = process.argv[2];
if (!input) throw new Error("Pass the JSON output of validation.requirement_presence");
const presence = JSON.parse(readFileSync(input, "utf8"));
const db = openDiscovery();
const priority = ["ambiguous_mandatory_conditions", "missing_game_cpu", "missing_game_gpu",
  "unrecognised_hardware_model", "missing_user_hardware_specifications", "missing_required_hardware_specifications",
  "missing_cpu_performance_estimate", "missing_gpu_performance_estimate", "unsupported_cross_architecture",
  "other"];
const outcomes = ["tested", "documented_minimum", "strong_estimated", "borderline", "below_estimated", "hard_failure", "unknown"];
const count = (labels) => Object.fromEntries(labels.map((id) => [id, 0]));
const add = (obj, key) => { obj[key] = (obj[key] ?? 0) + 1; };
const models = (part) => Array.isArray(part) ? part
  : (part?.options ?? []).map((option) => option.model).filter(Boolean);
const pct = (value, total) => total ? Math.round(10000 * value / total) / 100 : null;
const rated = (counts, total) => Object.fromEntries(Object.entries(counts).map(([key, n]) => [key, { count: n, pct: pct(n, total) }]));

function architectures(kind, id) {
  const part = HARDWARE_REFERENCE[kind][id];
  if (kind === "cpu") return part ? [part.architecture] : [];
  if (!part || part.hostOnly) return [];
  return part.variants ? part.variants.map((variant) => variant.architecture)
    : part.variantsOf.flatMap((name) => architectures(kind, name));
}

function unknownCauses(game, evidence, config, comparator) {
  const tier = game.requirements;
  if (!tier) return ["missing_game_cpu", "missing_game_gpu"];
  const causes = new Set();
  if (tier.extra_hardware_conditions || tier.gpu_vram_condition) causes.add("ambiguous_mandatory_conditions");
  if (tier.ram_mib == null) causes.add("other");
  for (const kind of ["cpu", "gpu"]) {
    const component = evidence.tier.components[kind];
    if (component.state !== "unknown") continue;
    const spec = tier[kind];
    const label = presence[game.appid]?.[kind];
    const required = models(spec);
    const actual = config[kind];
    const userPart = HARDWARE_REFERENCE[kind][actual];
    const missingComparison = required.filter((target) => actual !== target && !comparator(kind, actual, target));
    if (spec?.unparsed_alternative || spec?.unparsed_feature_level || component.evidence === "unbounded_cpu_family"
        || component.evidence === "unassessed_directx_runtime" ||
        (kind === "cpu" && spec?.options?.some((option) => option.family))) {
      causes.add("ambiguous_mandatory_conditions");
    }
    if (/unassessed_(?:directx_feature_level|video_memory|gpu_directx_api|instruction_set|clock_threshold|cores|threads|base_mhz)/.test(component.evidence)) {
      causes.add("missing_user_hardware_specifications");
    }
    if (!label?.labelled && !required.length && !spec?.options?.length &&
        component.evidence === "unresolved_alternative" && !spec?.vram_mib && !spec?.feature_level) {
      causes.add(`missing_game_${kind}`);
    }
    if (label?.looks_named && (!required.length || spec?.unparsed_alternative)) causes.add("unrecognised_hardware_model");
    if (missingComparison.length) {
      if (!userPart) causes.add("missing_user_hardware_specifications");
      if (missingComparison.some((target) => !HARDWARE_REFERENCE[kind][target])) {
        causes.add("missing_required_hardware_specifications");
      }
      causes.add(`missing_${kind}_performance_estimate`);
      // A missing architecture is a specification gap. An unsupported link
      // has known architectures at both ends.
      const available = architectures(kind, actual);
      if (missingComparison.some((target) => architectures(kind, target)
        .some((arch) => available.length && !available.includes(arch)))) {
        causes.add("unsupported_cross_architecture");
      }
    }
  }
  return causes.size ? priority.filter((cause) => causes.has(cause)) : ["other"];
}

function run(config, mode, collect = false) {
  const counts = count(outcomes);
  const primary = count(priority);
  const secondary = count(priority);
  const allSecondary = count(priority);
  const actionableIds = new Set();
  const records = new Map();
  const selected = new Set([2849680, 233840, 200510, 734820, 519860, 227300, 772290, 1684410,
    1137450, 730, 220, 400, 620, 1281930, 413150, 105600, 268910, 391540, 632470, 205100, 212680,
    22320, 35700, 4000, 427520, 1222140, 346110, 1091500, 570, 8930, 302150, 203160,
    887450, 585410, 291550, 250900, 226860, 48700, 261570, 265930, 282070, 367520, 1817070]);
  const samples = [];
  const short = { legacy: compareSpecifications, current: {} };
  db.evaluate(config, { legacy: mode === "legacy", model: short[mode] ?? mode, visit(game, result, compare) {
    add(counts, result.classification);
    if (result.actionable) actionableIds.add(game.appid);
    if (collect) {
      if (result.classification === "unknown") {
        const causes = unknownCauses(game, result, config, compare);
        primary[causes[0]]++;
        if (causes[1]) secondary[causes[1]]++;
        for (const cause of causes.slice(1)) allSecondary[cause]++;
        records.set(game.appid, causes);
      }
      if (selected.has(game.appid) || (result.classification === "strong_estimated" && samples.length < 12)) {
        const check = (part) => ({ evidence: part.evidence, actual: part.model,
          required: part.comparison?.required ?? part.required, ratio: part.comparison?.ratio });
        samples.push({ appid: game.appid, name: game.name, reviews: game.reviewCount,
          category: result.classification,
          checks: result.tier.components && Object.fromEntries(Object.entries(result.tier.components)
            .map(([kind, value]) => [kind, check(value)])), requirements: game.requirements });
      }
    }
  } });
  const unknown = { primary: rated(primary, counts.unknown), secondary: rated(secondary, counts.unknown),
    allAdditional: rated(allSecondary, counts.unknown),
    unknown_count: counts.unknown, no_secondary_cause: counts.unknown - Object.values(secondary).reduce((a, b) => a + b, 0) };
  return { counts, actionable: actionableIds.size, actionableIds, unknown, records, samples };
}

try {
  const ranking = { cpu: {}, gpu: {} };
  const covered = { cpu: 0, gpu: 0, both: 0, resolvedBoth: 0, decoded: 0 };
  const first = { ...LOW_END_CONFIGS[0], modernDirectX: true };
  db.evaluate(first, { visit(game) {
    const { requirements: tier } = game;
    if (tier) covered.decoded++;
    const present = {};
    const names = {};
    for (const kind of ["cpu", "gpu"]) {
      names[kind] = new Set(models(tier?.[kind]));
      for (const key of names[kind]) add(ranking[kind], key);
      present[kind] = [...names[kind]].some((model) => Object.hasOwn(HARDWARE_REFERENCE[kind], model));
      if (present[kind]) covered[kind]++;
    }
    if (present.cpu && present.gpu) covered.both++;
    if (names.cpu.size && names.gpu.size) covered.resolvedBoth++;
  } });
  const profiles = LOW_END_CONFIGS.map((input) => {
    const config = { ...input, modernDirectX: true };
    const before = run(config, "legacy", true);
    const after = run(config, "current", true);
    const gains = count(priority);
    const loss = [...before.actionableIds].filter((id) => !after.actionableIds.has(id));
    const gained = [...after.actionableIds].filter((id) => !before.actionableIds.has(id));
    for (const id of gained) if (before.records.has(id)) gains[before.records.get(id)[0]]++;
    const summary = (result) => ({ classification: rated(result.counts, db.options.eligibleGames),
      actionable: result.actionable, unknown: result.unknown, samples: result.samples });
    const compact = (result) => ({ classification: result.counts, actionable: result.actionable });
    const competing = {
      resourceEnvelope: compact(run(config, { gpuModel: "envelope" })),
      computeBandwidth: compact(run(config, { gpuModel: "compute-bandwidth" })),
      roofline: compact(run(config, { gpuModel: "roofline" })),
      rooflineAlternateStress: compact(run(config, { gpuModel: "roofline", gpuStress: 1.5 })),
      lowerCrossArchitectureStress: compact(run(config, { gpuStress: 1.5 })),
      higherCrossArchitectureStress: compact(run(config, { gpuStress: 3 })),
    };
    if (!config.gpu.startsWith("nvidia")) {
      competing.knownDualChannel = compact(run({ ...config, memoryChannels: 2 }, "current"));
    }
    return { config, before: summary(before), after: summary(after), competing,
      actionable_gained: gained.length, actionable_lost: loss.length, prior_primary_causes_of_gains: gains };
  });
  const frequencies = Object.fromEntries(Object.entries(ranking).map(([kind, map]) => {
    const ordered = Object.entries(map).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    const table = ordered.map(([model, appearances]) => ({ model, appearances,
      hasEstimate: Object.hasOwn(HARDWARE_REFERENCE[kind], model) }));
    return [kind, { distinct: ordered.length, estimatedModels: table.filter((row) => row.hasEstimate).length, table }];
  }));
  console.log(JSON.stringify({
    snapshot: db.options.snapshot, model: MODEL_VERSION, catalogue: db.options.eligibleGames,
    matchedRequirementSourceRows: Object.keys(presence).length, hardwareCoverage: covered, frequencies, profiles,
  }, null, 2));
} finally {
  db.close();
}
