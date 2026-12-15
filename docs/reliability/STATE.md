# G1a — IN_PROGRESS

2026-12-14 · Safi authorised G1a only, including the small G0 corrections and a GitHub push of sanitised review artifacts on `reliability/g1a-hardware` with any automatic preview. No G1b, merge, production release or purchase.

- Frozen baseline and observed production SHA `13984c39a024fa756dcd559a1f8a3b920aa7ba94`. Snapshot `921589ebd591759d3b42c295`.
- G0 CONDITIONAL PASS at `f30bf5a287d317ce7847d9bc51caa00fd84cf63d`. This is the parent for G1a comparisons. Preserve [G0 evidence](evidence/baseline.json), including historical gameplay and all 56 invalid CPU comparisons. G1 and G2 splits approved.
- [G0 handoff](HANDOFF.md) · [Protocol](../RECOMMENDATION_EVALUATION.md) · [Decisions](DECISIONS.md) · [Open issues](ISSUES.md). G0-A01 remains open for independent evidence. Address A02–A04 in the G1a branch.
- 2026-12-15 checkpoint. A02–A04 changes and the A01 auditor packet are in the working tree. The shared importer recovered 202 CPU and 285 GPU supplements including host variants. All G0 model rows and the entire fixed matrix, gameplay, C001 and C002 replay matched. The Intel chart and host evidence checks use private inputs in .dist/g1a-source.
- [Reproduction](g1a/README.md), all 2,161 exclusion rows and [test results](g1a/runs.json) prepared. Archive regeneration, host and Intel checks, private legacy aggregates and release preparation passed. Next freeze this candidate, check the public replay in isolation, record its SHA in the review handoff, push only the authorised review branch, verify remote SHAs and stop. Leave comparative calibration and H4 repair for G1b.

At session start and after compaction read [AGENTS](../../AGENTS.md), the [product specification](../PRODUCT_SPEC.md), [roadmap](ROADMAP.md), this file and open [audit findings](AUDIT_LOG.md). Check authorisation before resuming.
