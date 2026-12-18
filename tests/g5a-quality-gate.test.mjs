import assert from "node:assert/strict";
import test from "node:test";
import { evaluateReleaseAuthorisation, loadRecordedApprovals, runQualityGate } from "../scripts/reliability/quality-gate.mjs";

test("G5A quality gate separates engineering checks, evidence gaps and consumes recorded approval states", async () => {
  // Parallel node --test workers share CPU; isolated latency budgets are enforced by standalone quality:gate and prepare:release.
  const recorded = await loadRecordedApprovals();
  const report = await runQualityGate({ quick: true, enforceLatencyBudget: false });
  assert.equal(report.gate, "G5A");
  assert.equal(report.engineeringChecks.status, "passed");
  assert.equal(report.engineeringChecks.passed, true);
  const { checks } = report.engineeringChecks;
  assert.equal(checks.bundleIntegrity.passed, true);
  assert.equal(checks.hardwareIntegrity.h4.invalidRanges, 0);
  assert.equal(checks.mandatoryConstraints.violations, 0);
  assert.equal(checks.discoveryAndRanking.passed, true);
  assert.equal(checks.discoveryAndRanking.fullHashComparisons, 2);
  assert.equal(checks.discoveryAndRanking.totalAndFirst5Comparisons, 4);
  assert.equal(checks.workflowExportsPrivacy.passed, true);
  assert.equal(checks.workflowExportsPrivacy.privacyLeaks, 0);
  assert.equal(checks.latency.errors, 0);
  assert.equal(checks.latency.passed, true);
  assert.equal(report.evidenceGaps.g0_a01_independent_gameplay.status, "unresolved");
  assert.equal(report.evidenceGaps.g0_a01_independent_human_workflow.status, "unresolved");
  assert.equal(report.evidenceGaps.historical_rebuild_mismatch.status, recorded.historicalRebuildStatus);
  assert.equal(report.releaseAuthorisation.independentG5aAudit, recorded.independentG5aAudit);
  assert.equal(report.releaseAuthorisation.ownerG5bAuthorisation, recorded.ownerG5bAuthorisation);
  assert.equal(report.releaseAuthorisation.auditStateSource, "docs/reliability/approvals.json");
  assert.equal(report.releaseAuthorisation.status, "authorised_for_g5b");
  assert.equal(report.releaseAuthorisation.authorisedForG5b, true);
});

test("release authorisation evaluation never bypasses mandatory checks, unwaived blockers or owner approval", () => {
  const passEng = { passed: true };
  const passMandatory = { passed: true, violations: 0 };
  const deferredGaps = { historical_rebuild_mismatch: { status: "deferred_for_mvp_beta" } };
  const unwaivedGaps = { historical_rebuild_mismatch: { status: "open_release_blocker" } };

  // Fails closed on mandatory violation even if audit & owner approved.
  assert.equal(evaluateReleaseAuthorisation({
    engineeringChecks: passEng,
    mandatoryConstraints: { passed: false, violations: 1 },
    evidenceGaps: deferredGaps,
    auditState: { independentG5aAudit: "accepted", ownerG5bAuthorisation: "authorised" },
  }).status, "blocked_engineering");

  // Fails closed on unwaived rebuild discrepancy.
  assert.equal(evaluateReleaseAuthorisation({
    engineeringChecks: passEng,
    mandatoryConstraints: passMandatory,
    evidenceGaps: unwaivedGaps,
    auditState: { independentG5aAudit: "accepted", ownerG5bAuthorisation: "authorised" },
  }).status, "blocked_engineering");

  // Requires independent G5A audit before owner G5B authorisation.
  assert.equal(evaluateReleaseAuthorisation({
    engineeringChecks: passEng,
    mandatoryConstraints: passMandatory,
    evidenceGaps: deferredGaps,
    auditState: { independentG5aAudit: "pending", ownerG5bAuthorisation: "authorised" },
  }).status, "awaiting_independent_g5a_audit");

  // Requires explicit owner G5B authorisation even after accepted audit.
  assert.equal(evaluateReleaseAuthorisation({
    engineeringChecks: passEng,
    mandatoryConstraints: passMandatory,
    evidenceGaps: deferredGaps,
    auditState: { independentG5aAudit: "accepted", ownerG5bAuthorisation: "pending" },
  }).status, "awaiting_owner_g5b_authorisation");

  // Reaches authorised_for_g5b only when every automated check, audit, and owner gate passes.
  const ready = evaluateReleaseAuthorisation({
    engineeringChecks: passEng,
    mandatoryConstraints: passMandatory,
    evidenceGaps: deferredGaps,
    auditState: { independentG5aAudit: "accepted", ownerG5bAuthorisation: "authorised" },
  });
  assert.equal(ready.status, "authorised_for_g5b");
  assert.equal(ready.authorisedForG5b, true);
});
