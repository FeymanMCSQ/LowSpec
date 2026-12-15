// Auditor-operated replay after candidate freeze. Output contains aggregate transitions only.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";

const root = fileURLToPath(new URL("../../", import.meta.url));
const baseline = "82212ac35c043ae6c6197eba167a00bb3294a62f";
const digest = bytes => createHash("sha256").update(bytes).digest("hex");
const check = ok => { if (!ok) throw new Error("Invalid frozen replay"); };
const git = (...args) => execFileSync("git", args, {
  cwd: root, encoding: "utf8", maxBuffer: 32 << 20, stdio: ["ignore", "pipe", "ignore"],
});

function frozen(dir, commit, file) {
  const actual = readFileSync(resolve(dir, file), "utf8").replaceAll("\r\n", "\n");
  check(actual === git("show", commit + ":" + file));
  return actual;
}

export function checkInput(bytes, commitment) {
  check(digest(bytes) === commitment.sha256);
  const { version, cases } = JSON.parse(bytes);
  check(version === commitment.version && cases.length === commitment.caseCount &&
    new Set(cases.map(c => c.id)).size === cases.length &&
    new Set(cases.map(c => c.cluster)).size === commitment.clusters);
  return cases;
}

async function load(dir, commit) {
  const catalogue = "web/catalogue.mjs", ui = "prototype/public/hardware-ui.mjs";
  const files = [catalogue, ui, "prototype/public/game-ui.mjs", "prototype/public/app.mjs",
    "prototype/hardware.mjs", "prototype/performance/model.mjs", "prototype/performance/reference.v1.json",
    "prototype/performance/specifications.json", "runtime/compatibility.mjs", "runtime/hardware.mjs",
    "runtime/device-identities.json", "runtime/hardware-rules.json"];
  if (commit !== baseline) files.push("prototype/public/host-graphics.mjs");
  for (const file of files) frozen(dir, commit, file);
  const module = file => import(pathToFileURL(resolve(dir, file)).href);
  return resolvers(await module(catalogue), await module(ui));
}

export function resolvers({ options, searchParams }, { makeCombobox, hostGraphics }) {
  const info = { mode: "cleared", genres: [] };
  const { cpus, gpus } = options(info);
  // Exercise the actual manual value lookup, without simulating a suggestion click.
  const typed = (value, models) => makeCombobox({ value, addEventListener() {} }, {}, models).value();
  const listed = id => id.startsWith("unlisted:") ? null : id;
  return {
    manual({ cpu, adapters }) {
      if (adapters.length !== 1) return "unsupportedMultiple";
      const host = cpu && typed(cpu, cpus);
      const gpu = typed(adapters[0], gpus) ?? hostGraphics(adapters[0], cpus.find(p => p.id === host));
      return { cpu: host, gpu };
    },
    api({ cpu, adapters }) {
      if (!cpu) return "unsupportedMissingHost";
      // searchParams requires RAM even for name lookup. Never modify the case or assess a game.
      const query = new URLSearchParams({ cpu, ram: "8" });
      for (const name of adapters) query.append("gpu", name);
      try {
        const config = searchParams(query, info);
        if (adapters.length > 1) return "silentlySelectedOne";
        return { cpu: listed(config.cpu), gpu: listed(config.gpu) };
      } catch (error) {
        if (!(error instanceof RangeError)) throw error;
        return adapters.length > 1 && /choose one processor/i.test(error.message) ? "clarified" : "rejected";
      }
    },
  };
}

function outcome(actual, expected) {
  if (typeof actual === "string") return actual;
  if ((actual.cpu && actual.cpu !== expected.cpu) ||
      (actual.gpu && !expected.adapters.includes(actual.gpu))) return "wrongSubstitution";
  if (expected.action === "clarify") return "safeDeferral";
  return actual.cpu === expected.cpu && actual.gpu === expected.adapters[0] ? "exact" : "unresolved";
}

export function score(cases, prior, current) {
  const result = {};
  const count = (object, key) => { object[key] = (object[key] ?? 0) + 1; };
  for (const { input, expected, paths } of cases) {
    check(["resolve", "clarify"].includes(expected.action) && input.ramGiB === null &&
      input.adapters.length > 0 && expected.adapters.length === Number(expected.action === "resolve"));
    for (const path of paths) {
      check(path === "manual" || path === "api");
      const group = result[path + "/" + expected.action] ??= { total: 0, before: {}, after: {}, transitions: {} };
      const before = outcome(prior[path](input), expected), after = outcome(current[path](input), expected);
      group.total++;
      count(group.before, before);
      count(group.after, after);
      count(group.transitions, before + " -> " + after);
    }
  }
  return result;
}

async function main() {
  const keys = ["input", "candidate", "baseline", "agreement"];
  const { values: args } = parseArgs({ options: Object.fromEntries(keys.map(k => [k, { type: "string" }])) });
  const sha = args.candidate;
  check(keys.every(k => args[k]?.trim()) && /^[a-f0-9]{40}$/.test(sha) && sha !== baseline);
  git("merge-base", "--is-ancestor", baseline, sha);
  frozen(root, sha, "scripts/reliability/g1b-score-identification.mjs");
  const commitment = JSON.parse(frozen(root, sha, "docs/reliability/g1b/identification-commitment.json"));
  const prior = await load(args.baseline, baseline), current = await load(root, sha);
  const cases = checkInput(readFileSync(args.input), commitment);
  console.log(JSON.stringify({ baseline, candidate: sha, inputSha256: commitment.sha256,
    agreementSha256: digest(args.agreement), groups: score(cases, prior, current),
    scope: "Manual combobox and host lookup before submission. API searchParams uses a synthetic 8 GiB validation field only. No RAM, DxDiag, gameplay or user interaction score. Unsupported paths are inapplicable.",
  }, null, 2));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(() => {
    console.error("No report. Verify --input, --candidate, --baseline, --agreement, Git history and frozen files.");
    process.exitCode = 1;
  });
}
