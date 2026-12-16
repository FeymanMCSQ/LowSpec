# G1b · Auditor clearance requested

**Implementation CONDITIONAL PASS. Empirical acceptance pending.** Safi relayed the inspection verdict for [eaec767](https://github.com/FeymanMCSQ/LowSpec/commit/eaec767d860eca5286ffd2441f5da0c8fe3b9010). The baseline is [82212ac](https://github.com/FeymanMCSQ/LowSpec/commit/82212ac35c043ae6c6197eba167a00bb3294a62f). No paired replay has run. Please confirm or challenge the provenance, exclusions and provisional terms below before scoring.

## Frozen sources and eligibility

The [sanitised register](eligibility.json) keys rows by one-based position within each private file. It gives publisher domains, dates or years, corroboration domains, evidence digests, series membership and flags for different power settings. [Identification](identification-commitment.json) and [comparison](comparisons-commitment.json) commitments pin the exact private bytes collected on 2026-12-15. Separate assistants collected publicly accessible facts in a shared workspace. Independent custody has not been established. Sampling was purposive. Keep original reports, URLs, device labels, measurements and case predictions private. The commitments grant no redistribution rights.

| Source and unit | Proposed | Excluded | Eligibility basis and caveats |
|---|---:|---:|---|
| Geekbench Browser Windows reports | 8 | 0 | Display fields and device identifiers. One deliberately withheld host tests ambiguity. |
| Ubuntu certifications | 3 | 0 | System and PCI evidence. One multi-adapter case requires a choice. |
| Lenovo PSREF option | 1 | 0 | OEM option with same-publisher corroboration. No proof of an installed customer system. |
| ComputerBase A and B · CPU transcoding | 8 | 0 | Two charts. Matched stated memory. Elapsed seconds, lower is better. |
| ComputerBase B · CPU rendering | 3 | 0 | One chart. Matched stated memory. Points, higher is better. |
| ComputerBase D and E · discrete GPU gaming | 10 | 0 | Ten within-chart comparisons using the same recorded host per pair and shared settings. Higher frame rate is better. |
| Notebookcheck C · low-power CPU rendering | 0 | 1 | Different system, memory and limit configurations. |
| ComputerBase F · integrated graphics | 0 | 2 | Variant and memory-channel ambiguity in one pair, differing host platforms in the other. |
| Total | **33** | **3** | 12 identification cases and 21 comparisons. No expansion. |

**Auditor attention.** A and B include five pairs whose documented CPU power settings differ (comparison ordinals 1, 2, 5, 9, 11). The proposed estimand is relative performance as configured in the chart. Equal-power performance is unverified. Confirm this scope explicitly. All 21 eligible performance pairs come from one outlet and 13 chart clusters. They share hardware and test environments. No eligible iGPU comparison, recorded channel counts, complete game build controls or run variance. Do not infer population accuracy, FPS or iGPU calibration.

Identification has ten resolution and two clarification cases. All 12 have corroboration records, with 15 distinct supporting links. Four primary dates are unknown. There are 11 applicable manual lookups and 11 applicable API lookups. The manual path cannot represent multiple adapters and the API requires a CPU. Each case counts once in the 33. RAM recognition, unknown-device rejection, real DxDiag imports and human interactions lack validation here.

## Integrity and overlap

The [custodian check](../../../scripts/reliability/g1b_provenance.py) reproduced both private hashes, all 12 selection and 12 corroboration digests, six series digests and conversions of 22 CPU display cells. It found 12 distinct primary reports and 21 distinct eligible unordered device pairs. Matching digests establish consistency with the recorded extractions. They cannot confirm source accuracy. The auditor or authorised custodian still needs to inspect the private originals, platform and variant matching, chart interpretation, exclusions and possible mirrors.

Of 39 distinct URLs checked literally against 11 frozen input files, the only match was an AMD host-verification reference in excluded series F. No primary URL matched. Of 17 distinct eligible CPU endpoints, none matched training anchor names after removing the vendor prefix. One of 12 eligible GPU endpoints also occurs in the development charts. Hardware reuse alone does not demonstrate measurement reuse. The scan cannot rule out alternate URLs, name aliases or private archive overlap.

From the review branch, run `python -m scripts.reliability.g1b_provenance` with the two authorised local files under `.dist/g1b-holdout/` and the candidate in Git history. It verifies the packet without invoking either scorer. Evidence and series SHA-256 values use compact, sorted-key UTF-8 JSON without ASCII escaping or trailing newline. The identification digest covers the evidence object. The series digest covers that source's pairs in file order with the ID field omitted. Normalised digests cover selected fields only.

## Provisional decision rules

- Use 8 GiB exclusively to satisfy API name validation. Preserve null RAM in every case. Report manual and API transitions separately. Require zero new wrong substitutions, including silent adapter selection, and zero losses of correct resolutions or correct clarification. Count deferrals separately. Flag any ambiguous transitions for review.
- Require zero lost supported pairs. For each of CPU transcoding, CPU rendering and discrete GPU gaming, compare only the identical eligible pairs supported by both versions. Direction accuracy must not fall and median absolute natural-log ratio error must not increase. Apply the inclusive reciprocal tie band [1/1.03, 1.03] to both ratios for direction only. Invert elapsed-time ratios. Report coverage, interval containment, losses and material failures separately. Empty common cohorts provide insufficient evidence.
- Wait for explicit auditor clearance. Then use the [frozen commands](HANDOFF.md#reproduce-and-review) once with the clearance reference and agreed factor. Report permitted aggregates. No tuning, replacement cases or rescoring.
