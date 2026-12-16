# G1b · Frozen paired replay · 2026-12-16

**All five zero-regression checks met. Awaiting the auditor’s final verdict.** The implementer ran each frozen scorer once under the clearance relayed by Safi after [157bb9d](https://github.com/FeymanMCSQ/LowSpec/commit/157bb9d9fc698aa118fb2e6782efded0fae571de). Both exited 0. No tuning or repeat scoring. [Aggregate results, transitions and hashes](paired-replay.json) · [approved cohort](eligibility.json) · [source packet at clearance](https://github.com/FeymanMCSQ/LowSpec/blob/157bb9d9fc698aa118fb2e6782efded0fae571de/docs/reliability/g1b/ELIGIBILITY.md).

[G1a 82212ac](https://github.com/FeymanMCSQ/LowSpec/commit/82212ac35c043ae6c6197eba167a00bb3294a62f) → [G1b eaec767](https://github.com/FeymanMCSQ/LowSpec/commit/eaec767d860eca5286ffd2441f5da0c8fe3b9010). Both clean checkouts and both private dataset commitments verified. The 33 eligible cases comprise 12 identification cases and 21 performance comparisons. The three exclusions stayed outside scoring. All analysis below uses the two saved reports.

## Identification

| Path | Exact matches out of 10 resolvable | Appropriate handling of ambiguity | Inapplicable | New wrong substitutions | Previously correct actions lost |
|---|---:|---|---|---:|---:|
| Manual lookup | 4 → 4 | Safe deferral 1 → 1 | Multiple adapters | 0 | 0 |
| API | 5 → 5 | Explicit clarification 0 → 1 | Missing host | 0 | 0 |

Both paths retained every exact match. Six manual cases remained unresolved. Four API cases remained unresolved and one remained rejected. The API changed from silently choosing one adapter to asking the user to choose. Neither candidate path made a wrong substitution. Each path had 11 applicable cases. The two paths reuse the same cases and cannot be pooled as independent observations.

The 8 GiB placeholder served only API name validation. The source RAM fields remain null. Manual lookup covers the combobox value and host lookup before submission. No RAM identification, user interactions, unknown-device rejection, DxDiag imports or game assessments were scored.

## Performance

Each arrow compares G1a with G1b. The last three columns use exactly the pairs supported by both versions. Direction accuracy and median absolute natural-log ratio error were unchanged in each workload. A larger support set cannot offset a common-pair regression.

| Workload | Supported / eligible | Common direction correct | Common median error | Common intervals containing measurement |
|---|---:|---:|---:|---:|
| CPU transcoding | 7/8 → 8/8 | 6/7 → 6/7 | 0.108347 → 0.108347 | 6/7 → 6/7 |
| CPU rendering | 2/3 → 3/3 | 1/2 → 1/2 | 0.234975 → 0.234975 | 2/2 → 2/2 |
| Discrete GPU gaming | 8/10 → 8/10 | 5/8 → 5/8 | 0.238526 → 0.238526 | 8/8 → 8/8 |

- **Coverage rose from 17/21 to 19/21 with zero losses.** Both additional CPU pairs had correct direction and contained the measurement. Over all supported candidate pairs the direction counts were 7/8, 2/3 and 5/8 respectively. The corresponding median errors were 0.079243, 0.191635 and 0.238526. The apparent CPU error reductions reflect the changed denominator.
- **Five direction errors remained** across the common pairs, one in each CPU workload and three in gaming. One transcoding interval missed the measurement. No invalid ranges, newly incorrect directions or containment regressions occurred. Direction and interval failures may overlap. The frozen outputs do not identify individual unchanged misses.
- Gaming ordinals 14 and 17 in series D lacked support in both versions. They count against coverage. The aggregate scorer gives no cause. Excluded ordinals 12 (low-power CPU) and 23–24 (integrated graphics) remain confounded. These are one-based positions in the comparison register.
- The inclusive reciprocal tie band [1/1.03, 1.03] applied only to predicted and measured direction. The scorer inverted elapsed-time ratios. The five CPU pairs with different power settings (1, 2, 5, 9, 11) measure configured performance only. They cannot establish equal-power behaviour.

## Evidentiary limits

The data came from separately collected public reports and measurements in a shared workspace. External custody and private source transcription have not been independently verified. All 21 eligible performance comparisons come from one outlet across 13 chart clusters with recurring hardware and test environments. Sample sizes are small, especially the two common rendering pairs. One GPU model overlaps development charts. There is **no eligible independent iGPU performance evidence**. These results cannot establish population accuracy, gameplay thresholds or FPS.

The private files, raw outputs, labels and predictions stay outside Git. The JSON records the clearance reference, exact input and output SHA-256 digests, frozen scorer digests, full-precision metrics and changes. Audit the saved aggregates without rerunning the scorers. Stop here for the final G1b verdict.
