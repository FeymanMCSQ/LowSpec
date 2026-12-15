// Auditor-operated, one replay after candidate freeze. No default input or tolerance.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";

const root = fileURLToPath(new URL("../../", import.meta.url));
const baseline = "82212ac35c043ae6c6197eba167a00bb3294a62f";
const model = "prototype/performance/model.mjs";
const manifest = "docs/reliability/g1b/comparisons-commitment.json";
const digest = bytes => createHash("sha256").update(bytes).digest("hex");
const requireThat = (condition, message) => { if (!condition) throw new Error(message); };

function frozen(directory, commit, name) {
  const expected = execFileSync("git", ["show", commit + ":" + name],
    { cwd: root, encoding: "utf8", maxBuffer: 32 << 20, stdio: ["ignore", "pipe", "ignore"] });
  const actual = readFileSync(resolve(directory, name), "utf8").replaceAll("\r\n", "\n");
  requireThat(actual === expected, "Changed scorer, commitment or model inputs");
  return actual;
}

export function checkInput(bytes, commitment) {
  requireThat(digest(bytes) === commitment.sha256, "Comparison digest mismatch");
  const { version, pairs } = JSON.parse(bytes);
  requireThat(version === commitment.version && pairs.length === commitment.counts.total &&
    new Set(pairs.map(p => p.id)).size === pairs.length &&
    pairs.filter(p => p.applicable).length === commitment.counts.primary, "Invalid committed cohort");
  return pairs;
}

const positive = x => Number.isFinite(x) && x > 0;
function evaluate(compare, pair, factor) {
  const { kind, left, right, higherIsBetter } = pair;
  const result = compare(kind, left.model, right.model,
    { cpu: left.hostCpu, memoryChannels: left.memoryChannels }, { extended: true });
  if (result == null) return null;
  const { central, lower, upper } = result.ratio;
  requireThat([central, lower, upper, left.value, right.value].every(positive), "Invalid ratio inputs");
  const measured = higherIsBetter ? left.value / right.value : right.value / left.value;
  const direction = x => x > factor ? 1 : x < 1 / factor ? -1 : 0;
  return {
    correct: direction(central) === direction(measured),
    error: Math.abs(Math.log(central / measured)),
    contained: lower <= measured && measured <= upper,
    invalid: !(lower <= central && central <= upper),
  };
}

function metrics(rows, key) {
  const results = rows.map(row => row[key]).filter(Boolean);
  const errors = results.map(x => x.error).sort((a, b) => a - b);
  const n = errors.length;
  return { supported: n, correctDirection: results.filter(x => x.correct).length,
    medianAbsoluteLogRatioError: n ? (errors[Math.floor((n - 1) / 2)] + errors[Math.floor(n / 2)]) / 2 : null,
    intervalContainsMeasurement: results.filter(x => x.contained).length,
    invalidRanges: results.filter(x => x.invalid).length };
}

export function score(pairs, prior, candidate, factor) {
  requireThat(positive(factor) && factor >= 1, "Invalid tie factor");
  const domains = Map.groupBy(pairs, p => p.kind + "/" + p.workloadType);
  return Object.fromEntries(Array.from(domains, ([domain, group]) => {
    const rows = group.filter(p => p.applicable).map(p => ({
      id: p.id, before: evaluate(prior, p, factor), after: evaluate(candidate, p, factor),
    }));
    const paired = rows.filter(r => r.before && r.after);
    const ids = predicate => rows.filter(predicate).map(r => r.id);
    const change = key => ({
      recovered: paired.filter(r => !r.before[key] && r.after[key]).map(r => r.id),
      regressed: paired.filter(r => r.before[key] && !r.after[key]).map(r => r.id),
    });
    return [domain, {
      applicable: rows.length, excluded: group.filter(p => !p.applicable).map(p => p.id),
      before: metrics(rows, "before"), after: metrics(rows, "after"),
      gained: ids(r => !r.before && r.after), lost: ids(r => r.before && !r.after),
      unsupportedBoth: ids(r => !r.before && !r.after),
      paired: { before: metrics(paired, "before"), after: metrics(paired, "after"),
        direction: change("correct"), containment: change("contained"),
        smallerError: paired.filter(r => r.after.error < r.before.error).length,
        largerError: paired.filter(r => r.after.error > r.before.error).length },
    }];
  }));
}

async function main() {
  const keys = ["input", "candidate", "baseline", "agreement", "tie-factor"];
  const { values: args } = parseArgs({ options: Object.fromEntries(keys.map(k => [k, { type: "string" }])) });
  const sha = args.candidate, factor = Number(args["tie-factor"]);
  requireThat(keys.every(key => args[key]?.trim()) && /^[a-f0-9]{40}$/.test(sha) &&
    sha !== baseline && positive(factor) && factor >= 1, "Missing or invalid explicit replay arguments");
  execFileSync("git", ["merge-base", "--is-ancestor", baseline, sha], { cwd: root, stdio: "ignore" });
  frozen(root, sha, "scripts/reliability/g1b-score-comparisons.mjs");
  const commitment = JSON.parse(frozen(root, sha, manifest));
  for (const [dir, commit] of [[args.baseline, baseline], [root, sha]]) {
    frozen(dir, commit, model);
    frozen(dir, commit, "prototype/performance/reference.v1.json");
  }
  const load = async dir => (await import(pathToFileURL(resolve(dir, model)).href)).compareHardware;
  const prior = await load(args.baseline), current = await load(root);
  const pairs = checkInput(readFileSync(args.input), commitment);
  const domains = score(pairs, prior, current, factor);
  console.log(JSON.stringify({ baseline, candidate: sha, inputSha256: commitment.sha256,
    agreementSha256: digest(args.agreement), tieFactor: factor, mode: "production extended",
    direction: "Three outcomes with inclusive reciprocal tie band. Errors use natural logs.", domains }, null, 2));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(() => {
    // Never forward paths, source values, JSON parser excerpts or model exceptions from private input.
    console.error("No report. Verify --input, --candidate, --baseline, --agreement, --tie-factor, Git history and frozen files.");
    process.exitCode = 1;
  });
}
