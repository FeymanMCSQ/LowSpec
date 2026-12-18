import assert from "node:assert/strict";
import test from "node:test";
import { runQualityGate } from "../scripts/reliability/quality-gate.mjs";

test("G5A integrated quality gate enforces integrity, mandatory failures, ranking, exports, privacy and latency", async () => {
  const report = await runQualityGate({ quick: true });
  assert.equal(report.gate, "G5A");
  assert.equal(report.passed, true);
  assert.equal(report.checks.bundleIntegrity.passed, true);
  assert.equal(report.checks.hardwareIntegrity.h4.invalidRanges, 0);
  assert.equal(report.checks.mandatoryConstraints.violations, 0);
  assert.equal(report.checks.discoveryAndRanking.passed, true);
  assert.equal(report.checks.workflowExportsPrivacy.passed, true);
  assert.equal(report.checks.workflowExportsPrivacy.privacyLeaks, 0);
  assert.equal(report.checks.latency.errors, 0);
  assert.equal(report.checks.latency.passed, true);
  assert.equal(report.releaseBlockers.historical_rebuild_mismatch.status, "open_release_blocker");
  assert.equal(report.releaseBlockers.g5b_release_ready, false);
});
