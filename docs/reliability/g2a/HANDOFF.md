# G2a · READY_FOR_INDEPENDENT_REVIEW

2026-12-17 · [Frozen candidate 2d7f119459adf24fcd5847ca61bcec83452d84be](https://github.com/FeymanMCSQ/LowSpec/commit/2d7f119459adf24fcd5847ca61bcec83452d84be) · [Review branch](https://github.com/FeymanMCSQ/LowSpec/tree/reliability/g2a-requirements) · [Implementation diff](https://github.com/FeymanMCSQ/LowSpec/compare/475a3ce44fad51fb29fe94ac8782c5478e5520bc...2d7f119459adf24fcd5847ca61bcec83452d84be) · [Reproduction](REPRODUCE.md) · [Run record](runs.json)

**Independent acceptance remains open.** All G2a results are implementer measurements. No independently adjudicated parser set was supplied. The [G1b verdict](../AUDIT_LOG.md) is closed on `eaec767d860eca5286ffd2441f5da0c8fe3b9010` against `475a3ce44fad51fb29fe94ac8782c5478e5520bc`. G0 is `f30bf5a287d317ce7847d9bc51caa00fd84cf63d`. All comparisons use snapshot `921589ebd591759d3b42c295`. Production baseline `13984c39a024fa756dcd559a1f8a3b920aa7ba94`.

## Scope and implementation

Safi authorised requirements extraction, parsing, source reconciliation, conflict handling and GitHub review. The assessor, hardware model, ranking, frontend, thresholds, approved compatibility data and G1b holdout are unchanged. No G2b implementation, production merge, deployment or spending.

- **R2** · [Scoped extraction](../../../steam_pipeline/scoped.py), [typed alternatives](../../../steam_pipeline/constraints.py) and [normalization](../../../steam_pipeline/normalize.py) separate optional and conditional clauses, distinguish repeated headings from explicit OR and attach common or branch-specific constraints. Preserve original wording and display-text offsets privately. Common memory and instructions apply to copies of cached options.
- **R1** · [Ingestion](../../../steam_pipeline/ingest.py), [private evidence](../../../steam_pipeline/requirement-text.sql) and [selection](../../../steam_pipeline/reconcile.py) compare records within AppID, platform and tier. Retain the primary on disagreement. A replacement must reproduce all existing values, match an exact model list and supply the additional fields as one complete unambiguous record. See [decisions](../DECISIONS.md) for source priority and limitations.
- [Release preparation](../../../scripts/prepare-release.mjs) selects the original primary parser for the existing approval digest. New private builds use the shared G2a path. [The manifest](../../../web/releases/bundle.json) changes only the preparation fingerprint. Branch deployment is disabled in [Vercel configuration](../../../vercel.json).

## Extraction and mandatory scope

[Control results and individual decisions](controls.json) · [Authored fixtures](../../../scripts/reliability/g2a-controls.json) · [Scope and reconciliation regressions](../../../tests/test_requirements.py)

| Method | Correct / expected tuples | Correct / extracted | Exact populated cases | All exact | False hard failures | Missed mandatory failures |
|---|---:|---:|---:|---:|---:|---:|
| Labelled RAM rule | 4/51 | 4/11 | 4/24 | 10/36 | 6/18 | 2/6 |
| G0 and G1b primary | 26/51 | 26/36 | 7/24 | 13/36 | 6/18 | 5/6 |
| G2a | 51/51 | 51/51 | 24/24 | 36/36 | 0/18 | 0/6 |

These are exposed development controls. They exercise missing labels, families, clocks, instructions, alternative adapters, shared and dedicated memory, version conditions, runtime, graphics API and feature levels. Independent field precision, recall, clause agreement and error rates remain **unmeasured**.

## Catalogue and paired outcomes

Across 154,152 named Windows titles, the approved catalogue has 80,512 records with CPU, GPU and RAM present. A fresh G0 parse has 80,859. G2a has **82,582**. The net change attributable to G2a over fresh G0 is **+1,723**. These counts measure field presence. They cannot establish accuracy. The 27,580 titles without a minimum remain available.

| Field | Approved | G2a | Gained | Lost | Revised while present |
|---|---:|---:|---:|---:|---:|
| CPU | 102,753 | 104,359 | 1,802 | 196 | 608 |
| GPU | 96,358 | 96,906 | 698 | 150 | 1,784 |
| RAM | 116,536 | 116,988 | 461 | 9 | 0 |
| All three | 80,512 | 82,582 | 2,326 | 256 | — |

The [catalogue audit](catalogue.json) covers 295,412 source rows across Windows, macOS and Linux, minimum and recommended tiers. It separates source pairs, release eras and single versus multiple branches. Of 30,275 multi-source Windows minima in the served population, 8,845 had normalized disagreements, 277 had primary scope issues, 83 lacked a named anchor, and 21,069 retained the primary without a new field. One PC Game Benchmarks record matched both CPU alternatives and RAM and supplied a GPU list missing in the market record. Build equivalence remains unconfirmed. Of the original 391 extra-label cases, 199 had disagreements, 91 primary scope issues, 82 lacked an anchor, 18 added no usable field and one changed source. Among 16,233 multi-source Windows recommendations, 4,269 had disagreements and none changed source.

The structured RAM column transferred exactly in 14,164/14,172 in-range minima and 7,162/7,168 recommendations. Fourteen were missing. No transferred amount differed. These are source-fidelity checks. The free-text losses include nine unlabelled RAM values and 138 CPU and 59 GPU values from spans tagged required. The parser may discard useful evidence alongside ambiguous or optional prose. There are 321 explicit unresolved CPU markers. Memory scope flags rose from 1,297 to 2,147. Extra-condition flags fell from 2,718 to 2,489.

### Paired changes

Each row counts title-profile pairs over the same 154,152 titles. The fixed panel has 3,083,040 pairs and the sampled panel has 2,466,432. Recovered means an unknown became assessed. Lost means the reverse. Positive includes borderline. The two kinds of movement overlap. These repeated development observations carry no gameplay labels.

| Assessor | Inputs compared with G2a | Profiles | Verdict changes | Recovered | Lost | Positive gains | Positive losses |
|---|---|---|---:|---:|---:|---:|---:|
| G1b | Fresh G0 | 20 fixed | 22,699 | 13,487 | 5,415 | 8,626 | 4,003 |
| G1b | Fresh G0 | 16 sampled | 15,688 | 9,543 | 3,858 | 5,117 | 2,558 |
| G1b | Approved | 20 fixed | 38,099 | 28,211 | 5,708 | 21,776 | 4,127 |
| G1b | Approved | 16 sampled | 26,678 | 19,990 | 4,174 | 14,842 | 2,587 |
| G0 | Fresh G0 | 20 fixed | 20,687 | 12,263 | 4,864 | 8,256 | 3,650 |
| G0 | Fresh G0 | 16 sampled | 13,840 | 7,012 | 5,302 | 3,156 | 4,002 |

See [all per-profile verdict counts and transition digests](panel.json). The 6,014 changed approved inputs include prior drift. Compared with fresh G0, 4,574 title inputs changed. With G1b held fixed, reconciliation alone recovered 19 fixed and nine sampled assessments. Fifteen and six respectively became positive. The remaining changes came from parsing. The G0 assessor shows a net loss of 846 sampled positives versus fresh G0, illustrating why the assessor matters. Against the approved G1b profile results, the largest positive losses were xe8 (410), xe16 (324), N100 (305) and sampled L1 (329). Audit the losses separately from newly recovered positives.

## Review of failures

The first development candidate c153db5 turned a video-memory shortfall into a minimum match. It read a capacity and GPU separated by a pipe as two independent alternatives. ee19099 restricted pipe lists to recognised named alternatives. It removed that substitution, but dropping an ambiguous CPU field let the assessor treat it as absent. Sixteen former hard failures became borderline across both profile sets, including two instruction failures. The frozen candidate preserves an explicit unresolved CPU list. The [coverage calculation](../../../scripts/reliability/g2a_private.py) excludes these empty lists from recovered values. These diagnostics informed development and cannot serve as sealed challenges.

## Regression, rights and release boundary

The final G1b comparison against approved inputs has two remaining hard-to-positive changes. Both became borderline. On gtx8 and polaris, the old parser attached a single frequency to the whole minimum. G2a interprets two named processor alternatives with their listed speeds as model references. Review whether those frequencies are descriptive or independently mandatory. No former core-count, instruction or memory shortfall became positive. Another 58 hard shortfalls became estimated shortfalls and 456 became unknown across both panels. Neither group establishes a correction without a source judgement.

The corrected candidate passed 52 Python, 79 Node, 26 browser and five parity tests against the approved cache. One mobile duplicate of the viewport-independent API comparison was skipped. A desktop CSV timeout on an earlier run passed unchanged on both subsequent full runs. [Run history and limits](runs.json).

**Fresh historical rebuild remains blocked.** The archived G0 parser reproduced all 126,586 freshly parsed Windows minima. Those inputs differ from the earlier approved release on 1,484 named titles, including 1,468 GPU fields and 26 memory flags with overlap. CPU, RAM, source, extra-condition flags and era were unchanged. The fresh digest was `a757bd38fdaeeb91eea3db4b1b43da335811d7c2ef62ae0fc0028849af21ee80`. Export correctly rejected it against `71acf370a1c9281ce9b9ceaf5671566d8e68384d8dc16938be2712222609589e`. The exact origin of the historical GPU transformation remains unverified. Preserve the approved cache. Reconstruct or explicitly supersede that approval before release. Parity applies only to the cleared data. The G2a input digest is unapproved.

The [source ledger](catalogue.json) pins Steam Full Market v1, PC Game Benchmarks and Nik Davis v3. Their dataset listings state MIT, CC BY 4.0 and CC BY 4.0 respectively. Upstream redistribution rights remain unverified. Release years come from pinned private metadata. Sources can share publisher material. Only aggregate counts, hashes, code and original synthetic cases are included. No new game-level inputs, publisher wording or reviewer answers were published.

## Acceptance and requested audit

| Criterion | Evidence and outstanding question |
|---|---|
| Preserve wording, provenance, tiers and alternatives | [Private schema](../../../steam_pipeline/requirement-text.sql), [regressions](../../../tests/test_requirements.py) and [source counts](catalogue.json). Review permitted originals under independent custody. |
| Handle conflicts without manufacturing requirements | [Source decisions](catalogue.json) and [selection code](../../../steam_pipeline/reconcile.py). Inspect the one replacement, historical disagreements and cases lacking an exact anchor. |
| Improve accuracy and mandatory scope over G0 | [Development controls](controls.json) improved. Independent acceptance is pending two reviewers and adjudication under [protocol C](../../RECOMMENDATION_EVALUATION.md#c--requirements). G0-A01 remains open. |
| Isolate changes under fixed assessors and retain regressions | [Historical check](history.json), [paired movements](panel.json) and [test record](runs.json). Challenge lost assessments, newly positive former failures and mixed prose. |
| Protect release data | Approval files and public database hashes unchanged. No claim of fresh historical reproducibility or production parity on changed data. |

**Next action** · Audit the frozen candidate using the [existing protocol](REPRODUCE.md#independent-review). Include common and branch-specific instructions, a memory amount piped to a named card, historical recommendations, conflicting primary and supplemental records, and optional clauses beside unrelated mandatory constraints. Record the independent verdict separately. G2b, production merge, deployment, new release data and spending require separate authorisation.
