# G2a correction · ready for re-audit

2026-12-17 · [Candidate 684c51a8a6f7e9700467a0a049e4e5650adcd27c](https://github.com/FeymanMCSQ/LowSpec/commit/684c51a8a6f7e9700467a0a049e4e5650adcd27c) · [Review branch](https://github.com/FeymanMCSQ/LowSpec/tree/reliability/g2a-requirements) · [Correction diff](https://github.com/FeymanMCSQ/LowSpec/compare/4461bccc9cb5ee647aa72d3ba990c41cf52cd131...684c51a8a6f7e9700467a0a049e4e5650adcd27c) · [Audit log](../../AUDIT_LOG.md)

**Both reported false compatibilities are fixed. Broader mandatory-scope improvement over G0 remains unproven.** The frozen evaluation missed a real mandatory instruction failure. Treat this as an open R2 finding. The auditor's CHANGES REQUIRED verdict stands pending review. Historical rebuild reproducibility still blocks release.

## Correction and clocks

The previous [splitter](https://github.com/FeymanMCSQ/LowSpec/blob/2d7f119459adf24fcd5847ca61bcec83452d84be/steam_pipeline/scoped.py) could look past a comma to a recommendation and consume a preceding mandatory conjunct. The [correction](../../../../steam_pipeline/scoped.py) isolates optional clauses at local boundaries, preserves decimal commas and records the remaining spans in source order. Ambiguous qualifiers and alternatives still need scrutiny.

[Regression tests](../../../../tests/test_requirements.py) · [Mixed inputs](../../../../scripts/reliability/g2a-mixed.json) · [Control replay](controls.json)

| Mixed probes | Exact tuples per probe | Correct statuses | False compatible |
|---|---:|---:|---:|
| G0 and G1b | 3/13 | 6/13 | 0/7 |
| Rejected 2d7f119 | 2/13 | 5/13 | 4/7 |
| Corrected 684c51a | 13/13 | 13/13 | 0/7 |

Twelve distinct strings, seven required failures and six passing probes. The GPU example runs at two memory capacities. With unrelated components matched, a four-core CPU lacking AVX2 fails the auditor's CPU example. A matching GTX 660 with 2 GiB fails the 4 GiB dedicated requirement and a 4 GiB adapter passes. The original 36 development controls still match 51/51 tuples with 0/18 false failures and 0/6 misses. These exposed probes measure regressions separately from Protocol C.

[Both clock transitions](clocks.json) concern Windows minima from a single source each. On gtx8 and polaris each named processor had its own descriptive clock, parenthesised or attached with an at sign. Neither row stated a global frequency floor. G0 extracted the first speed as a common threshold with unresolved text. Swapping the branches changed that speed in both cases. G2a resolves two named alternatives in either order. Standalone clock floors remain mandatory. Both full parsed inputs match 2d7f119 and the earlier private serving fields. The fixed assessor moves both approved rows from below (insufficient clock) to borderline (hardware estimate). GPU parsing also changed from the approved rows. These are full-row transitions, with no inference about gameplay or equal performance.

## Bounded Protocol C results

[Strata and packet hash](sample.json) · [Pre-score commitments at 9e5ecfa](https://github.com/FeymanMCSQ/LowSpec/commit/9e5ecfac9e208a3a59733acf31d6053744a3a53f) · [Rubric and adjudication](seal.json) · [Paired results by component](protocol.json)

| Method | Exact fields | Correct / labelled | Correct / extracted | Missing / spurious counts | Mandatory clauses |
|---|---:|---:|---:|---:|---:|
| Simple labelled RAM | 5/18 | 4/37 | 4/4 | 33 / 0 | 4/27 |
| G0 and G1b primary | 6/18 | 20/37 | 20/26 | 17 / 6 | 9/27 |
| Rejected G2a | 6/18 | 19/37 | 19/25 | 18 / 6 | 8/27 |
| Corrected primary only | 7/18 | 20/37 | 20/26 | 17 / 6 | 9/27 |
| Corrected with reconciliation | 7/18 | 20/37 | 20/26 | 17 / 6 | 9/27 |

- All five methods missed **1/2 confirmed failures**. The CPU instruction was extracted but a slash in the architecture description allowed an unresolved alternative. The [assessor](../../../../runtime/compatibility.mjs) requires every viable branch to fail. This produced no hard failure despite the known absent extension. The RAM failure was detected. No positive game verdict follows from these isolated probes.
- Each method had **0/3 false hard failures** on safe targets containing optional or unresolved clauses, 0/6 on fully met targets and no hard call on seven indeterminate probes. Exclude those seven from error rates. The safe probes have very limited power to detect excessive thresholds.
- Corrected versus G0 and versus 2d7f119 gained one exact RAM field with zero exact-field losses. Versus G0 the RAM gain was offset by one lost OpenGL constraint beside shared memory. Mandatory clause matches moved from 3 to 4 for RAM and 3 to 2 for GPU, with CPU unchanged at 3. Reconciliation gained and lost zero exact fields against corrected primary. Two multi-source units cannot establish R1 quality.
- Strict errors include equivalent runtime number formats, CPU family spelling and the order of otherwise equivalent GPU alternatives alongside a runtime. Other gaps include architecture and exclusion scope, shared memory, conjunctive adapters, a family, a second API alternative and localised RAM. No post-score relabelling, discounting, rescoring or tuning.
- The version keyword selected an API version. To cover an actual edition condition, the implementer selected one distinct Windows minimum by source inspection after the main score. The same isolated reviewers separately agreed on mandatory tuples and conditional scope. Individual alternative spans were chosen before scoring. [Separate commitment](edition-seal.json) at [91a5bfa](https://github.com/FeymanMCSQ/LowSpec/commit/91a5bfa1dab257b09693fd241e1f30f673a85046) and [one challenge result](edition-result.json). G0, prior and corrected each matched 2/4 tuples, 0/4 strict clauses and no exact field. The probe was indeterminate. Keep this challenge outside the 18-field comparison. Correct handling across editions remains unverified.

## Custody and interpretation

The [source-only draw](../../../../scripts/reliability/g2a_sample.py) took one hash-ranked distinct game per stratum after excluding both clock investigations. Fifteen minima and three recommended rows cover Windows, Mac and Linux across three eras. One target field per game, two with supplemental records. Use the primary unless build equivalence and a safe supplement are supported. Do not merge conflicting constraints. The recommended tier sets its own target. A tuple includes branch, attribute and value. A mandatory clause needs every labelled tuple with the right branch and no spurious mandatory constraint on the field. An empty required set can match an abstention.

Safi authorised two isolated AI reviewers. Both received only the private source packet and the same rubric. Each marked source offsets, normalised values, alternatives, scope, force and a probe decision. They agreed on 17/18 primary mandatory tuple sets and 18/18 probe decisions. I adjudicated before seeing predictions, choosing one processor family subject to a separate width requirement, distinct OR spans and narrower value spans. The resulting labels follow reviewer B. The [scorer](../../../../scripts/reliability/g2a_review.py) used the [same probe](../../../../scripts/reliability/g2a-review.mjs) for all methods. It checks only the target field with 4 GiB RAM, two cores, four threads, 2 GHz, SSE2 present, AVX and AVX2 absent, 1 GiB dedicated graphics, unknown shared memory, feature level 11_0 and DirectX 11. No model equivalence assumed.

This is independently annotated evidence with implementer custody, adjudication and scoring. The reviewers may share model biases. No external human validation or independent custody. Earlier aggregate catalogue work touched these sources. Distinct game IDs do not ensure distinct series or independent publisher text. Small purposive strata do not estimate catalogue-wide performance. G0-A01 stays open. The [source ledger](../catalogue.json) covers Steam Full Market v1, PC Game Benchmarks and Nik Davis v3. Upstream redistribution rights remain unverified. Original wording, identifiers, display text, version provenance, annotations and case errors remain private.

## Reproduction and release boundary

Windows, Node 24.24.0, Python 3.13.1, snapshot `921589ebd591759d3b42c295`. Use a full clone of the handoff. [Seal](seal.json) pins G0, the closed G1b assessor, rejected parser and corrected candidate. Production baseline `13984c39a024fa756dcd559a1f8a3b920aa7ba94`. Later commits contain only review evidence and tools.

```sh
python -X utf8 -m unittest discover -s tests -p test_requirements.py
python -X utf8 -m scripts.reliability.g2a_review controls
npm run prepare:release
```

Targeted tests passed 13/13. Local approved-cache preparation exited 0 for 154,152 games. Python passed 54, Node 79, discovery 26 and parity 5. One mobile duplicate of the viewport-independent API comparison [skipped by design](../../../../prototype/parity/release.spec.mjs#L25). Browser checks and temporary Git archive extraction needed local process and directory permissions. Verified bundle `fe3b2e7730b31f414c2864721860e4b2253543ab66723907e5ecd59ef0e509ab`. Only the preparation fingerprint changed in the manifest.

Private verification requires the [pinned archives and databases](../REPRODUCE.md) from the earlier candidate, with the private parser and serving outputs at `.dist/g2a-reviewed.sqlite` and `.dist/g2a-reviewed-serving.sqlite`. Run `python -X utf8 -m scripts.reliability.g2a_review clocks` with those inputs. The main run used `scripts.reliability.g2a_sample` then `scripts.reliability.g2a_review seal` and `protocol` as Python modules with the private reviewer packet. The separate run used `scripts.reliability.g2a_edition`. Verify private hashes under authorised custody. The score commands refuse overwrite. Do not rerun the holdout or overwrite earlier reports. The [previous catalogue and panel](../HANDOFF.md) describe 2d7f119. This bounded correction did not refresh those population counts.

**Release blocker** · [Historical comparison](../history.json) and [failed rebuild](../runs.json). Fresh G0 differs from approved data on 1,484 titles. Export rejected the digest as intended. Recover the historical transformation or obtain explicit approval for replacement inputs before release. The approval guard and SQLite files are unchanged. Cached parity cannot establish rebuild reproducibility.

**Requested review** · Challenge the mixed-clause fix, architecture alternative, shared-memory loss, edition result and interpretation of the two clock transitions. Decide R2 separately from the historical blocker. No G2b, G1b reopening, production merge, deployment, new release data or expenditure.
