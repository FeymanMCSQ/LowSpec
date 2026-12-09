import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

import { BENCHMARKS, GAME_TIERS } from "../runtime/catalogue.mjs";
import { decodeTier, indexBenchmarks, makeProfile, scoreTier } from "../runtime/compatibility.mjs";

const fixture = JSON.parse(readFileSync(new URL("./low-end.json", import.meta.url), "utf8"));
const [beforeFile, afterFile] = process.argv.slice(2);
if (!beforeFile || !afterFile) throw new Error("Usage: node validation/evaluate.mjs <baseline.sqlite> <current.sqlite>");

function requirementsFor(db, appid) {
  return decodeTier(db.prepare(GAME_TIERS).all(appid, "windows").find((row) => row.tier === "minimum"));
}

// The previous snapshot used exact matches or the best-sampled shared Blender
// cohort to pass CPU/GPU checks. The fixture uses equivalent canonical model
// identities when its model existed in the previous scorer.
function priorPart(kind, actual, targets, index) {
  if (!targets?.length) return false;
  return actual.some((model) => targets.some((target) => {
    if (model === target) return true;
    const cohorts = index.get(`${kind}:${model}`);
    const baseline = index.get(`${kind}:${target}`);
    if (!cohorts || !baseline) return false;
    const shared = [...cohorts].filter(([key]) => baseline.has(key))
      .map(([key, value]) => ({ key, ratio: value.score / baseline.get(key).score,
        samples: Math.min(value.samples, baseline.get(key).samples) }));
    shared.sort((a, b) => b.samples - a.samples || b.key.localeCompare(a.key));
    return (shared[0]?.ratio ?? 0) >= 1;
  }));
}

function priorVerdict(tier, profile, index) {
  if (!tier) return "unknown";
  if (tier.ram_mib != null && profile.ramMiB != null && profile.ramMiB < tier.ram_mib) return "incompatible";
  if (tier.ram_mib == null || profile.ramMiB == null || tier.extra_hardware_conditions || tier.gpu_vram_condition) {
    return "unknown";
  }
  return priorPart("cpu", profile.cpu ? [profile.cpu] : [], tier.cpu, index)
    && priorPart("gpu", profile.gpus, tier.gpu, index)
    ? "compatible" : "unknown";
}

function measuredVerdict(run) {
  const threshold = fixture.average_fps_threshold;
  if (run.average_fps != null) return run.average_fps >= threshold ? "compatible" : "incompatible";
  if (run.average_fps_gt >= threshold) return "compatible";
  if (run.average_fps_lt <= threshold) return "incompatible";
  throw new Error(`Measurement cannot be classified: ${run.id}`);
}

function outcomes(cases, key) {
  const counts = {
    true_positives: 0, true_negatives: 0, false_positives: 0, false_negatives: 0,
    unknown_on_positive: 0, unknown_on_negative: 0,
  };
  for (const row of cases) {
    const expected = row.expected === "compatible";
    const result = row[key];
    if (result === "unknown") counts[expected ? "unknown_on_positive" : "unknown_on_negative"]++;
    else if (result === "compatible") counts[expected ? "true_positives" : "false_positives"]++;
    else counts[expected ? "false_negatives" : "true_negatives"]++;
  }
  const unknown = counts.unknown_on_positive + counts.unknown_on_negative;
  const classified = cases.length - unknown;
  return { ...counts, unknown, total: cases.length, classified,
    accuracy_on_classified: classified ? (counts.true_positives + counts.true_negatives) / classified : null };
}

const before = new DatabaseSync(beforeFile, { readOnly: true });
const after = new DatabaseSync(afterFile, { readOnly: true });
try {
  const baselineIndex = indexBenchmarks(before.prepare(BENCHMARKS).all());
  const currentIndex = indexBenchmarks(after.prepare(BENCHMARKS).all());
  function assess(appid, input) {
    const profile = makeProfile(input);
    const priorTier = requirementsFor(before, appid);
    const currentTier = requirementsFor(after, appid);
    const result = scoreTier(currentTier, profile, currentIndex);
    const publisher = fixture.publishers[appid];
    return {
      prior: priorVerdict(priorTier, profile, baselineIndex),
      current: result.status,
      current_evidence: result.evidence,
      current_components: Object.fromEntries(
        Object.entries(result.components ?? {}).map(([key, component]) => [key, component.evidence]),
      ),
      publisher_ram_mib: publisher.minimum_ram_mib,
      prior_ram_mib: priorTier?.ram_mib ?? null,
      current_ram_mib: currentTier?.ram_mib ?? null,
    };
  }
  const measured = fixture.measurements.map((run) => ({
    ...run, expected: measuredVerdict(run), ...assess(run.appid, fixture.profiles[run.profile].hardware),
  }));
  const controls = fixture.documented_controls.map((item) => ({ ...item, ...assess(item.appid, item.profile) }));
  console.log(JSON.stringify({
    gaming: { baseline: outcomes(measured, "prior"), current: outcomes(measured, "current"), cases: measured },
    documented: { baseline: outcomes(controls, "prior"), current: outcomes(controls, "current"), cases: controls },
  }, null, 2));
} finally {
  before.close();
  after.close();
}
