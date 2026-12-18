# Reliability audit log

## Open · independent findings supplied by Safi at G0 intake

The owner relayed an independent review of `13984c39a024fa756dcd559a1f8a3b920aa7ba94`. It identified identity/reference gaps, discarded specifications and missing integrated graphics links, primary-only requirements, weak historical gameplay recall, sentiment-led ordering, single preferences, ambiguous fallback and missing quality gates. See [issues](ISSUES.md) for the reproductions, uncertainties and proposed correction gates. These remain open for product work. The observed absence of Sandbox needs a separate check from its classifier membership.

## G0 · CONDITIONAL PASS · 2026-12-14

Safi relayed the independent auditor's verdict on [f30bf5a](https://github.com/FeymanMCSQ/LowSpec/commit/f30bf5a287d317ce7847d9bc51caa00fd84cf63d). The auditor accepted the baseline, scope, hardware investigation, architecture review, failure reconstruction and governance. Independently checked the two-commit diff with no serving/data changes, CPU and GPU counts, 391 query-AppID pairs, three policies' review medians and low-volume counts, and 56/57,174 invalid CPU bounds including i5-12450H vs i7-1255U (1.402 above 1.176). The auditor inspected code and evidence but did **not** execute the full Node/SQLite replay or access restricted archives.

G0-A01 stays open until independent evidence supports later quality claims. G0-A02 requires checking additional judgements against eligibility, G0-A03 requires sanitised case-level decisions, and G0-A04 requires C002. See [issues](ISSUES.md). Safi approved the G1a/G1b and G2a/G2b splits and authorised G1a only, including those framework corrections. H4 correction remains assigned to G1b.

## G1a · READY_FOR_INDEPENDENT_REVIEW · 2026-12-15

[Candidate cd009a1e6aa8f5fc298fb067d974faf5c7ed0c1b](https://github.com/FeymanMCSQ/LowSpec/commit/cd009a1e6aa8f5fc298fb067d974faf5c7ed0c1b) · [handoff](g1a/HANDOFF.md). Implementer results only. G0-A02 now rejects unchecked additions before scoring. G0-A03 supplies stable case decisions and paired transitions. G0-A04 records C002 and all three reproduced uncertainties. G0-A01 remains open for independently collected evidence. A blank [custody and evaluation packet](g1a/independent-evaluation.md) is available for later acceptance.

All G0 exclusions accounted for. The [comparison](g1a/hardware-summary.json) shows no model expansion and the identical H4 defect set. [Local tests](g1a/runs.json) and the clean candidate replay passed with the one documented mobile duplicate skipped in release preparation. No independent G1a execution or verdict has been reported. Await Safi's decision after review.

## G1a · CONDITIONAL PASS · 2026-12-15

Safi relayed the auditor's verdict on [82212ac](https://github.com/FeymanMCSQ/LowSpec/commit/82212ac35c043ae6c6197eba167a00bb3294a62f). The auditor independently verified CPU supplements 2,375 → 2,577 and GPU supplements 798 → 1,083, preservation of identities and prior supplements, unchanged numerical records, all 2,161 unique exclusions, 63 additional valid graphics links without replacements, and 225 CPU and 80 GPU rows awaiting comparison validation. G0-A02, A03 and A04 were satisfactory on inspection. A01 remains open.

The auditor inspected the implementation and evidence. They did not execute the complete runtime replay or reproduce the restricted archives. Safi authorised G1b only. No G2, production merge, deployment or expenditure.

## G1b · READY_FOR_INDEPENDENT_REVIEW · 2026-12-16

Candidate `eaec767d860eca5286ffd2441f5da0c8fe3b9010` · [handoff](g1b/HANDOFF.md) · [verification](g1b/runs.json). Implementer results only. The pinned H4 failures reproduce at G0 and G1a and are absent at G1b. Zero invalid ranges in the evaluated domains. Review the new admissions and uncertainty, especially six fixed-panel shortfalls and 14 challenge positives that became unknown. The simple clock-times-threads baseline outperformed the candidate overall in the exposed rendering study.

G0-A01 remains open. Separate public-source inputs have digest commitments for identification and performance. No auditor agreement, final scoring, external custody verification or independent G1b verdict yet. No isolated iGPU performance claim. No production change or subsequent gate authorised.

## G1b · CONDITIONAL PASS on implementation · 2026-12-16

Safi relayed the independent implementation review of [eaec767](https://github.com/FeymanMCSQ/LowSpec/commit/eaec767d860eca5286ffd2441f5da0c8fe3b9010). H4, hardware admission expansion and host-aware identification were satisfactory on inspection. **Empirical acceptance remains pending.** G0-A01 is open.

The auditor provisionally accepted 33 eligible cases, a reciprocal 1.03 tie factor and 8 GiB solely for API name validation, subject to provenance and eligibility review. The [packet](g1b/ELIGIBILITY.md) records the unchanged cohort, limitations and zero-regression requirements. The implementer verified commitments without scoring. Await explicit clearance before the single paired replay. No G2 work, spending, deployment or production merge authorised.

## G1b · Cleared replay completed · AWAITING_FINAL_VERDICT · 2026-12-16

Safi relayed explicit auditor clearance after [157bb9d](https://github.com/FeymanMCSQ/LowSpec/commit/157bb9d9fc698aa118fb2e6782efded0fae571de). The auditor accepted the provenance packet for this bounded replay, all 33 eligible cases, three exclusions, the five differing-power CPU pairs as configured only, the reciprocal 1.03 tie band and the API-only 8 GiB placeholder. Private source transcription was not independently verified.

The implementer executed the frozen identification and comparison scorers once each against 82212ac and eaec767. [Saved aggregate results](g1b/paired-replay.json) meet the agreed criteria separately for both paths and all three workloads. [Review the remaining failures and limits](g1b/REPLAY.md). No independent iGPU measurement, externally verified custody or population claim. No expansion, tuning or rescoring. The auditor’s final verdict and Safi’s separate progression decision are outstanding.

## G1b · CONDITIONAL PASS — CLOSED · 2026-12-16

Safi relayed the final independent verdict accepting [eaec767d860eca5286ffd2441f5da0c8fe3b9010](https://github.com/FeymanMCSQ/LowSpec/commit/eaec767d860eca5286ffd2441f5da0c8fe3b9010) against the [475a3ce replay evidence](https://github.com/FeymanMCSQ/LowSpec/blob/475a3ce44fad51fb29fe94ac8782c5478e5520bc/docs/reliability/g1b/REPLAY.md). The bounded result retains the documented identification and comparison failures, correlated observations, private transcription and custody limitations. Keep the holdout closed. Independent iGPU calibration, the simple CPU rendering baseline and C002 playability questions remain with G2b. Address the remaining Atom, Celeron, Pentium and Athlon gaps according to demand. G0-A01 still applies to subsequent quality claims.

Safi separately authorised G2a extraction, parsing, source reconciliation, conflict handling and a GitHub review branch. No G2b, merge to production, deployment or spend.

## G2a · READY_FOR_INDEPENDENT_REVIEW · 2026-12-17

[Candidate 2d7f119459adf24fcd5847ca61bcec83452d84be](https://github.com/FeymanMCSQ/LowSpec/commit/2d7f119459adf24fcd5847ca61bcec83452d84be) · [handoff](g2a/HANDOFF.md) · [reproduction](g2a/REPRODUCE.md). Implementer results only. The corrected candidate matched 51/51 authored tuples, preserved the catalogue and increased three-field coverage by 1,723 titles over fresh G0. Review the strict source replacement, losses, ambiguous pipes and two former clock shortfalls now rated borderline. The approved-cache suite passed. The separate attempt to reconstruct the historical data failed its compatibility digest. Keep the approval guard intact.

The [historical comparison](g2a/history.json) separates pre-existing drift from G2a. [G0-A01](ISSUES.md) remains open. No two-reviewer adjudicated parser set was available. No independent score or verdict is claimed. Await independent review and separate owner authorisation.

## G2a · CHANGES REQUIRED · 2026-12-17

Safi relayed the auditor’s rejection of the first handoff for 2d7f119. A later recommendation consumed a mandatory AVX2 conjunct and a 4 GiB dedicated VRAM conjunct in separate controls. Both shortcomings were reproducible. Correct the splitter, exercise mixed clauses, investigate both clock transitions and run a bounded Protocol C evaluation. Safi authorised two isolated AI reviewers. Keep the historical approval guard and reconstruction blocker. G1b stays closed. No G2b or deployment.

## G2a · correction submitted for re-audit · 2026-12-17

[Candidate 684c51a](https://github.com/FeymanMCSQ/LowSpec/commit/684c51a8a6f7e9700467a0a049e4e5650adcd27c) · [Handoff](g2a/review/HANDOFF.md) · [Paired results](g2a/review/protocol.json) · [Separate edition challenge](g2a/review/edition-result.json)

Implementer report pending independent verdict. The two reported failures are corrected and 13/13 mixed probes passed. Both clock transitions remain borderline after order checks. Two isolated AI reviewers supplied independent labels. The implementer adjudicated before scoring. Exact fields improved from 6 to 7 of 18 against G0. Mandatory clause agreement stayed at 9/27. One confirmed instruction failure was missed and one graphics constraint was lost against G0. Keep R2 open. The historical approval mismatch remains a release blocker. No production action or progression.

## G2a · re-audit CHANGES REQUIRED · 2026-12-17

Safi relayed the independent verdict on [684c51a](g2a/review/HANDOFF.md). The original controls passed, but a full stop before a recommendation still erased mandatory CPU instruction and GPU memory constraints. The auditor also requested correction of the architecture slash and shared-memory OpenGL findings. Preserve all prior scores. Compare the corrected parser on fresh public regressions against G0. No new sealed scoring, G2b, release or deployment.

## G2a · clause correction submitted for re-audit · 2026-12-17

[84c0fe6 handoff](g2a/clauses/HANDOFF.md) · [Paired development results](g2a/clauses/results.json). The implementer reproduced both sentence failures and corrected their scope. The fresh suite matched 63/63 exact cases against 18/63 at G0 and 24/63 at 684c51a. Earlier independent scores stand unchanged for their original candidate. No independent decision on 84c0fe6 yet. R2 and the release blocker remain open.

## G2a · slash handling CHANGES REQUIRED · 2026-12-17

Safi relayed the re-audit of [84c0fe6](g2a/clauses/HANDOFF.md). The auditor independently reproduced all 63 regressions and found the sentence boundary, architecture and OpenGL work satisfactory. Three further cases allowed a satisfied attribute to bypass a mandatory constraint. These involved an optional recommendation following a count and ISA, a thread and ISA combination with a core minimum, and dedicated VRAM beside DirectX. Correct slash grouping, preserve genuine alternatives and compare optional variants. Keep prior evidence and the approval guard intact. G2a only.

## G2a · slash correction submitted for re-audit · 2026-12-17

[Candidate 0a56a96](g2a/slashes/HANDOFF.md) · [Public comparison](g2a/slashes/results.json). The implementer reproduced the three false compatibilities at 84c0fe6. All three now fail on the deficient hardware. All 128 public probe decisions matched expectations and all 30 optional extensions preserved their base parses. These results do not alter the sealed scores. R2 is pending independent review. The historical rebuild still blocks release.

## G2a · CONDITIONAL PASS · CLOSED · 2026-12-17

Safi relayed the final independent verdict on [0a56a96](g2a/slashes/HANDOFF.md) with evidence at [25a9504](https://github.com/FeymanMCSQ/LowSpec/commit/25a9504c1b4d836f76415cf3a78366579f8dd3d1). Preserve earlier empirical limitations, closed holdouts and the historical reconstruction blocker. Safi authorised G2b only. No production deployment, merge or spending.

## G2b · READY_FOR_INDEPENDENT_REVIEW · 2026-12-18

[Implementer handoff for 76e2147](g2b/HANDOFF.md). Safi approved the exact native 720p Low target, ≥30 FPS average with no scaling or frame generation, provisional recall 80% and precision 90%, and a review push with deployment disabled. Strict recall stayed zero on exposed cases. With G2a held fixed, inclusive improved recall and lost precision. Independent gameplay evidence and a verdict remain outstanding. No permission to advance.

## G2b · CONDITIONAL PASS on implementation · 2026-12-18

Safi relayed acceptance of the [76e2147 implementation and Worth trying trade-off](g2b/HANDOFF.md). Gameplay calibration, C002, G0-A01 and the historical release blocker remain outstanding. Safi separately authorised G3 only, with fixed predictions, two isolated blind AI reviewers and a review branch with deployment disabled.

## G3 · READY_FOR_INDEPENDENT_REVIEW · 2026-12-18

[Implementer evidence for 3fcf091](g3/HANDOFF.md). Two isolated AI judges agreed on 108 of 115 grades. Precision and NDCG improved at 10 and 20 on both exposed prompts. Lower actionable share and diversity at 20 require review. No independent verdict yet.

## Owner-directed production release · 2026-12-18

Safi instructed a push and deployment through G3. Main advanced from `13984c39a024fa756dcd559a1f8a3b920aa7ba94` to [e361bc3](https://github.com/FeymanMCSQ/LowSpec/commit/e361bc3f11cc9b39fd26f3b27c6a205812a50a7c). [Production](https://lowspec-azure.vercel.app/release.json) matched the commit, approved snapshot `921589ebd591759d3b42c295` (154,152 titles), bundle `eeeb7a5144e99a2ad43e6c6f1086605fcc70a0df09cae99436d02ea033264166` and frontend `edbf121b80abac8d6bccd2e70cb9af1d1e1f6ea35370899ef706b2acf0ffb0e0`.

`npm run prepare:release` passed 64 Python, 84 Node, 26 browser and five parity tests. `npm run prepare:release -- --live` passed five parity tests including desktop and mobile. Both skipped the duplicate mobile API run. [C001 Best Match and four C002 sorts](g3/coverage.json) matched live totals, first five IDs and page eligibility. No rollback indicated. The approved catalogue was reused. Preserve the historical rebuild discrepancy and all outstanding empirical and independent review requirements.

## G3 · CONDITIONAL PASS · CLOSED · 2026-12-18

Safi relayed the independent technical auditor's conditional pass for G3 (`3fcf091` / `e361bc3`, with owner-directed production release recorded at `27a1bc6`). Keep G3 ranking and G2b prediction logic fixed. Preserve all earlier empirical limitations, closed holdouts, G0-A01, C002 gameplay calibration and the historical rebuild discrepancy.

## Owner authorisation · G4 · 2026-12-18

Safi separately authorised G4 — Customer Workflow on a new local development branch starting from `reliability/g3-discovery` at `27a1bc6`, with automatic deployment disabled, preserving G3 ranking and G2b prediction logic. No deployment, push, expenditure or G5 progression authorised.

## G4 · READY_FOR_INDEPENDENT_REVIEW · 2026-12-18

[Implementer handoff for 5c55de8](g4/HANDOFF.md) on local branch `reliability/g4-workflow` (`vercel.json` deployment disabled). Preserved G3 ranking and G2b prediction logic with zero diff and exact 154,152-title `g3_coverage.mjs` agreement. Eliminated silent fallback (U1) in favour of mode preservation and explicit broadening, added quick-sort, active filter chips, year validation, recent-releases shortcut and genre filter (U2/C002), implemented paginated JSON export and Discord-friendly copy agreeing across cards, detail, CSV and JSON (U3), aligned verdict explanations and fixed mobile dual-GPU selection focus overlap. `npm run prepare:release` passed 64 Python, 87 Node, 28 E2E and 5/6 parity tests (1 intentional skip); [workflow harness](g4/workflow.json) passed 27/27 desktop, laptop and mobile checks. Independent human usability and comprehension remain open under G0-A01. No push, deploy, spend or G5 progression.

## G4 · Independent audit findings & bounded corrections · 2026-12-18

Safi relayed the independent technical audit of `5c55de8` / `ee9c4e1`, requiring two bounded corrections before G5A:
1. `showCollection()` in [app.mjs](../../prototype/public/app.mjs) could assign the heading `"Game recommendations"` to `unknown`, `below`, and `estimated` views.
2. `viewBeforeTitle` was not persisted through `browse-return` session storage and `restoreBrowse()`, so `Recommended` → title search → game detail → `Browse games` → clear title lost `Recommended`.

**Correction (`6905a5003be08b808cb006bc0a3829be5446467e`):**
- Added explicit mode-specific headings in `showCollection()` so `unknown`, `below`, and `estimated` never display `"Game recommendations"` (`Uncertain or unassessed` / `Compatibility unknown`, `Known incompatibilities` / `Below stated minimum`, `Below estimated requirements`).
- Persisted `viewBeforeTitle` in `browse-return` session storage (`lowspec-browse-return`), added reload-safe `lowspec-title-return` session persistence while a title search is active, and restored `viewBeforeTitle` in `restoreBrowse()` across navigation and full page reloads.
- Verified desktop and mobile regression tests in `discovery.spec.mjs`, `release.spec.mjs` (full catalogue + reload), and refreshed [workflow.json](g4/workflow.json) across 1440×900, 1366×768, and 390×844 (frontend digest `179ecb0ae56bf6c60406d6442ba686cb393facaca1e7e28db207c4d445f4ef44`, workflow SHA-256 `67ee738bb6d6caa637bd48acf8ba09cf724aad5c85eb14bc23a6783a49222988`). Preserved G3 ranking and G2b predictions with zero diff.

## Owner authorisation · G5A · 2026-12-18

Safi separately authorised progression to G5A — Integration and Verification upon completion and verification of the two bounded G4 corrections, with a push to a deployment-disabled review branch for independent audit. No production merge, deployment, spending or G5B authorised.

## G5A · READY_FOR_INDEPENDENT_REVIEW · 2026-12-18

[Implementer handoff for 3ebba23](g5a/HANDOFF.md) on deployment-disabled review branch `reliability/g5a-verification` (with G4 audit corrections verified at `6905a50`). Added machine-readable quality gate (`npm run quality:gate`, [quality-gate.mjs](../../scripts/reliability/quality-gate.mjs)), integrated `--quick` enforcement into [prepare-release.mjs](../../scripts/prepare-release.mjs), and ran full 5-sample matched-protocol latency verification ([quality-gate.json](g5a/quality-gate.json)). `npm run prepare:release` passed 64 Python, 88 Node, quality-gate quick, 30 E2E and 7/8 parity tests (1 intentional skip); G3 ranking and G2b predictions remain untouched. Warm filtered latency median is 212 ms; unfiltered cold/warm medians (2,365 / 1,033 ms vs G0 1,683–1,798 / 411–464 ms) reflect G3's unfiltered ranking join and are flagged for review. Open blockers (`historical_rebuild_mismatch` and `G0-A01`) remain explicitly recorded and unresolved. No production merge, deployment, spend or G5B.

## G5A · Independent conditional engineering pass & bounded follow-up authorisation · 2026-12-18

Safi relayed the independent G5A audit verdict on `3ebba23` / `5293746`: **conditional engineering pass**, with both G4 corrections independently verified. Safi separately authorised one bounded G5A follow-up:
1. Investigate the unfiltered search latency regression with matched G3/G5A measurements and optimise only where ranking, eligibility and results remain identical.
2. Preserve the existing approved release database unchanged; Safi explicitly accepted the 1,484-title historical rebuild discrepancy ([g2a/history.json](g2a/history.json)) as **deferred technical debt for this MVP beta release only**.
3. Preserve G0-A01 as an unresolved empirical limitation for beta validation with no unsupported accuracy claims.
4. Separate engineering test success, unresolved evidence gaps and dynamically evaluated release authorisation in `quality-gate.mjs` (replacing hardcoded readiness without bypassing mandatory checks or owner approval), and correct the handoff claim that all six ranking comparisons used full hashes (two are full exhaustive hashes; four are totals and first-five IDs).

No production merge, deployment, spending or G5B authorised.

## G5A · Follow-up submitted · READY_FOR_INDEPENDENT_REVIEW · 2026-12-18

[Updated G5A handoff for 3fc99da](g5a/HANDOFF.md) on deployment-disabled review branch `reliability/g5a-verification`. Optimised `selectPage` in [full-discovery.mjs](../../web/full-discovery.mjs) without changing schema, indexes, ranking or eligibility: matched interleaved benchmark confirmed bit-identical results across all 50 queries while cutting warm repeat unfiltered median from `1,080.8 ms` to `463.0 ms` (−57.2%, back to G0's `411–464 ms`), cold unfiltered median from `2,385.7 ms` to `1,833.7 ms` (−23.1%), and warm filtered p95 from `590.3 ms` to `328.7 ms`. Exhaustive 154,152-title `g3_coverage.mjs` matched frozen [g3/coverage.json](g3/coverage.json) bit-for-bit. [quality-gate.json](g5a/quality-gate.json) (`v2`) separates `engineeringChecks` (`passed`), `evidenceGaps` (`g0_a01_*` unresolved; `historical_rebuild_mismatch` deferred for MVP beta), and dynamically evaluated `releaseAuthorisation` (`awaiting_independent_g5a_audit`), and distinguishes 2 full-hash vs 4 total/first-5 ranking checks. `npm run prepare:release` passed 64 Python, 89 Node, quality-gate quick, 30 E2E and 7/8 parity tests (1 intentional skip). Approved release bundle untouched. No production merge, deployment, spend or G5B.

## Owner-directed production release & provisional CSS design · 2026-12-18

Safi directed production deployment through G4 + G5A follow-up along with a provisional, easily revertible visual-only playful CSS update.

- **Commits promoted to `origin/main`:** `e361bc3f11cc9b39fd26f3b27c6a205812a50a7c` → [8d2f583](https://github.com/FeymanMCSQ/LowSpec/commit/8d2f583b240290fca3dac7e7e91f00867413cd12) (including `3c3ce6b` avoiding parallel `node --test` CPU contention in `tests/g5a-quality-gate.test.mjs` while keeping isolated latency budgets strictly enforced in `npm run quality:gate` and `prepare-release.mjs`, and isolated provisional CSS commit `8d2f583b240290fca3dac7e7e91f00867413cd12` modifying [styles.css](../../prototype/public/styles.css) only).
- **Provisional design revert path:** `git revert 8d2f583b240290fca3dac7e7e91f00867413cd12` cleanly reverts the playful visual styling alone without touching any logic, tests, API, or data.
- **Pre-promotion & live verification:** Zero diff from `27a1bc6` on `prototype/performance`, `runtime`, `steam_pipeline`, `web/catalogue.mjs`, `web/genre_index.py`, `web/preferences.json`, and `web/releases`. `npm run prepare:release` passed 64 Python, 89 Node, isolated `quality-gate.mjs --quick`, 30 E2E, and 7/8 parity tests (1 intentional skip). [Production `/release.json`](https://lowspec-azure.vercel.app/release.json) matched exact revision `8d2f583b240290fca3dac7e7e91f00867413cd12`, approved snapshot `921589ebd591759d3b42c295` (154,152 games), bundle `eeeb7a5144e99a2ad43e6c6f1086605fcc70a0df09cae99436d02ea033264166`, and frontend digest `5e3f373bddc3a38301e79dba0d407e6b6a18236ec412881fd4418eae6ea113e4`. `npm run prepare:release -- --live` passed 7/8 live desktop and mobile parity tests (1 intentional skip).
- **Preserved governance & open limitations:** Approved release bundle reused unchanged; zero additional infrastructure spend; historical rebuild discrepancy (`1,484` titles) remains owner-accepted deferred technical debt for this MVP beta only; G0-A01 remains an unresolved empirical beta limitation; independent G5A follow-up audit and G5B decision remain outstanding.

## Owner-directed UX follow-up & live deployment (`d1b0dfa`) · 2026-12-18

Safi authorised and requested UX clarification for uncertain/unassessed titles so users immediately see whether Steam omitted/obscured specs vs. LowSpec lacked hardware comparison data, and which parts (CPU/GPU/RAM) already passed.

- **Commit promoted to `origin/main`:** `8d2f583` → [d1b0dfa](https://github.com/FeymanMCSQ/LowSpec/commit/d1b0dfa56e60bcb4839c4e6ea018ea2c74b6c98a) (presentation-only changes in `verdict.mjs`, `game-ui.mjs`, `app.mjs`, `game.mjs`, `styles.css` + unit/E2E coverage; zero changes to ranking, prediction logic, SQL, or approved release bundle; provisional CSS commit `8d2f583` remains independently revertible).
- **Verification:** `npm run prepare:release` passed 64 Python, 89 Node, isolated `quality-gate.mjs --quick`, 30 E2E, and 7/8 parity tests (1 skip). [Production `/release.json`](https://lowspec-azure.vercel.app/release.json) matched `d1b0dfa56e60bcb4839c4e6ea018ea2c74b6c98a`, snapshot `921589ebd591759d3b42c295` (154,152 games), bundle `eeeb7a5144e99a2ad43e6c6f1086605fcc70a0df09cae99436d02ea033264166`, and frontend digest `a7d85be916071897c0b6567f3ba73fbef108b91e42e85f1f3641638477eeb802`; `npm run prepare:release -- --live` passed 7/8 live desktop and mobile parity tests (1 skip).
- **Wording follow-up (`14a945c`):** Separated genuinely missing Steam fields (`Not listed on Steam`) from unparsed/non-standard wording (`Spec not recognised` / `LowSpec couldn't automatically read...`, e.g. *Lethal Company*'s `GForce` typo and `; Shader Model 5` CPU line). Promoted `14a945c453c44f97172ae1713efa826310dc3c12` to `origin/main` (frontend `56cabef1c6492814576a61534030ebc7270557e35eddf0fd68124f7b8b431f68`, bundle unchanged); `npm run prepare:release` and `npm run prepare:release -- --live` passed cleanly (7/8 live parity, 1 skip).

## G5A · PASSED for MVP beta · CLOSED · 2026-12-18

Safi relayed the independent technical auditor's verdict: **G5A PASSED for MVP beta**. Preserve the approved release database (`eeeb7a51...`), previous closed holdouts, the owner-accepted deferred 1,484-title historical rebuild discrepancy for this MVP beta only, and G0-A01 empirical limitations. Recorded in [approvals.json](approvals.json).

## Owner authorisation · G5B · 2026-12-18

Safi separately and explicitly authorised **G5B — Final production verification**, instructing not to redeploy unchanged code, to wire actual recorded approval states into the quality report instead of permanently supplying `"pending"`, to verify exact production revision, bundle, frontend, customer workflows, ranking, compatibility explanations, exports and desktop/mobile parity, to record ambiguous Steam requirement attribution as a follow-up issue, and to stop after G5B with final verdict, defect summary, and rollback recommendation. Recorded in [approvals.json](approvals.json).

## G5B · Final production verification · READY_FOR_INDEPENDENT_REVIEW · 2026-12-18

[G5B production verification handoff](g5b/HANDOFF.md) · [live verification evidence](g5b/production-verification.json) · [quality gate report with recorded approvals](g5b/quality-gate.json). No code was redeployed (`origin/main` untouched). Production at https://lowspec-azure.vercel.app is verified live at `14a945c453c44f97172ae1713efa826310dc3c12` (the single owner-authorised UI wording follow-up commit immediately atop `d1b0dfa`, preserving identical approved snapshot `921589ebd591759d3b42c295` / 154,152 titles and bundle `eeeb7a5144e99a2ad43e6c6f1086605fcc70a0df09cae99436d02ea033264166`, frontend `56cabef1c6492814576a61534030ebc7270557e35eddf0fd68124f7b8b431f68`). Live `npm run prepare:release -- --live` passed 7/8 desktop and mobile parity checks (1 intentional skip); live API and Playwright verification passed across `1440×900`, `1366×768`, and `390×844` with zero console errors, zero failed requests, zero privacy leaks, exact G3 ranking parity (2 exhaustive SHA-256 + 4 C002 total/first-5 + C001 142 Sandbox 2020+ & 6/6 probes), exact paginated CSV/JSON/Discord/detail agreement, and verified `quality-gate.mjs` consumption of [approvals.json](approvals.json) (`releaseAuthorisation.status = "authorised_for_g5b"`). Ambiguous Steam requirement attribution recorded as a post-MVP beta P1 issue in [ISSUES.md](ISSUES.md). Zero material production defects observed; **no rollback indicated**. Stopped after G5B pending independent G5B review.
