import { DatabaseSync } from "node:sqlite";
import { assessmentFor } from "../prototype/performance/assessment.mjs";
import { normalizeModel } from "../runtime/hardware.mjs";
import suite from "./low-end.json" with { type: "json" };

function summarize(cases, verdict) {
  const metrics = { tp: 0, tn: 0, fp: 0, fn: 0, abstainPositive: 0, abstainNegative: 0 };
  for (const row of cases) {
    const prediction = verdict(row);
    if (prediction === "abstain") metrics[row.playable ? "abstainPositive" : "abstainNegative"]++;
    else if (prediction === "try") metrics[row.playable ? "tp" : "fp"]++;
    else metrics[row.playable ? "fn" : "tn"]++;
  }
  const { tp, tn, fp, fn, abstainPositive, abstainNegative } = metrics;
  return {
    ...metrics,
    recall: tp / (tp + fn + abstainPositive),
    coverage: (tp + tn + fp + fn) / (tp + tn + fp + fn + abstainPositive + abstainNegative),
  };
}

function verify(path) {
  const db = new DatabaseSync(path, { readOnly: true });
  try {
    const lookup = db.prepare(`
      SELECT t.*, g.era FROM titles t
      JOIN discovery_titles d USING (appid) JOIN requirement_groups g USING (group_id)
      WHERE appid = ?
    `);
    const cases = suite.measurements.map((run) => {
      const hardware = suite.profiles[run.profile].hardware;
      const config = {
        cpu: normalizeModel(hardware.cpu, "cpu"),
        gpu: normalizeModel(hardware.gpu.model ?? hardware.gpu, "gpu"),
        ram: hardware.ramMiB / 1024, modernDirectX: true,
      };
      const row = lookup.get(run.appid);
      const assessment = row ? assessmentFor(config)(row) : { type: "unknown", actionable: false };
      const positiveFps = run.average_fps ?? run.average_fps_gt ?? run.average_fps_lt;
      const playable = run.average_fps_lt == null && positiveFps >= suite.average_fps_threshold;
      const estimate = ["below", "estimated"].includes(assessment.type) ? "below" : "abstain";
      return {
        id: run.id, settings: run.settings, playable, type: assessment.type,
        recommended: assessment.actionable ? "try" : estimate,
        includesWorthTrying: assessment.type === "borderline" || assessment.actionable ? "try" : estimate,
        ramOnly: row?.ram_mib == null ? "abstain" : hardware.ramMiB >= row.ram_mib ? "try" : "below",
      };
    });
    return {
      path, thresholdFps: suite.average_fps_threshold, cases,
      recommended: summarize(cases, ({ recommended }) => recommended),
      includesWorthTrying: summarize(cases, ({ includesWorthTrying }) => includesWorthTrying),
      ramOnly: summarize(cases, ({ ramOnly }) => ramOnly),
    };
  } finally {
    db.close();
  }
}

const paths = process.argv.slice(2);
if (!paths.length) throw new Error("Pass one or more full-catalogue serving databases.");
console.log(JSON.stringify(paths.map(verify), null, 2));
