# G0 decisions and architectural investigation

2026-12-14 · Implementer assessment for review. No new serving policy, threshold or infrastructure. The [product specification](../PRODUCT_SPEC.md) governs the trade-offs.

## 1. Keep the shared serving path and isolate measurement

Freeze `13984c39a024fa756dcd559a1f8a3b920aa7ba94` and the [approved bundle](../../web/releases/bundle.json). The [release preparation script](../../scripts/prepare-release.mjs) verifies data, approvals, tests and parity. Its public build checks a bundle and writes the marker. Production functions open read-only SQLite and call the [Worker](../../web/worker.mjs). Local private evaluation has extra fields and writes. It shares the full discovery and game-page assessor. Older CLI, demo shortlist and archived private experiments have different semantics. Keep them as controls.

The full index compresses 154,152 named Windows titles into 56,406 distinct requirement/era groups. Caching by profile and joining back to all titles before paging is useful. Keep title lookup, alternative-specific constraints, explicit uncertainty, read-only data boundaries and the existing SQLite infrastructure. Isolate new traces under [scripts/reliability](../../scripts/reliability). No user data endpoint or new dependency is necessary.

## 2. Recover source evidence before widening the model

Of 1,553 CPU identities without references, 1,310 already have supplemental rows. Of 1,159 unclassified rows, only 566 have both clock fields. Across all 1,310, the raw joins also lack the missing maximum in 734/734 and base in 13/13. All 211 of the 243 absent supplements that join TechAPI lack threads. Investigate the 69 exact Zen 5 labels and identifiable low-end cohorts first. A broad label like Celeron cannot establish microarchitecture by itself.

The GPU problem differs. Of 522 unmodelled identities without supplements, 201 join TechAPI, 137 Video Card Review, 60 both and 244 neither. Capacity is missing or zero on 98/201 TechAPI joins. The [importer](../../prototype/performance/import_catalogue.py#L155) excludes shared memory in one path and requires dedicated-oriented fields in another. Generic graphics names and host-dependent memory require separate evidence. Keep verified names and usable fields even when a comparison is unsupported.

The [hardware audit](evidence/hardware.json) found source fields on all 1,842 model parts including host overrides and all 3,173 supplemental parts. It found valid stored clock and memory ranges but inconsistent comparison bounds in H4. Source field presence alone cannot verify truth. Repair model integrity before using increased coverage as a selection criterion.

## 3. Simpler comparisons deserve testing. None earns replacement on this evidence

The [model](../../prototype/performance/model.mjs) compares CPU single and multi-thread resources and GPU compute, bandwidth and additional axes across variants. The [assessor](../../prototype/performance/assessment.mjs#L157) adds branch, capability, shared-memory and legacy-clock checks, thresholds and partial exceptions. Complexity enters both the resource model and the decision policy. Changing both together obscures why outcomes change.

[Exposed gameplay replay](evidence/gameplay.json) · 13 observations across five games and ten machines · seven playable and six below threshold · same selectable inputs and approved minimums.

| Policy | TP | FP | TN | FN | A+ | A− | Precision | Recall | Decided |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Current actionable | 0 | 0 | 3 | 2 | 5 | 3 | undefined (0/0) | 0/7 | 5/13 |
| Current including Worth trying | 3 | 2 | 3 | 2 | 2 | 1 | 3/5 | 3/7 | 10/13 |
| RAM only | 6 | 5 | 0 | 0 | 1 | 1 | 6/11 | 6/7 | 11/13 |
| Exact plus narrow same-group substitutions | 0 | 0 | 0 | 0 | 7 | 6 | undefined (0/0) | 0/7 | 0/13 |
| Point comparison plus strict clauses | 1 | 0 | 2 | 3 | 3 | 4 | 1/1 | 1/7 | 6/13 |

The last two rows share the older clause policy. The point version uses existing multithread and compute/bandwidth central estimates at parity. It still depends on LowSpec inputs. One correct positive and no false positives give a very wide illustrative 95% interval of 0.21–1.00. It misses all five playable integrated observations. Inclusive serving recovers 2/5 in that subgroup with 2/4 precision. RAM-only cannot protect non-RAM constraints. The older public input comparison recovered 1/7 inclusive with 0/1 false positives among recommendations. Changing inputs mattered. No method demonstrates reliable generalisation.

Two of 11 distinct inputs have opposite outcomes, one across UHD 620 laptops and one across resolutions on the GT 1030. A deterministic function of those inputs can recover at most 5/7 at zero false positives. One false positive allows at best 7/8 precision. Thus 80% recall and 90% precision cannot both hold on this development fixture. Preserve the hard cases and targets. Collect scenario-specific independent data before fixing a release threshold.

[Historical comparator replay](evidence/sources.json) uses correlated pairwise checks. On 45 integer throughput pairs, multithread alone gets 44 directions correct vs 42 for the combined method, but contains 39 measured ratios vs 45. On 292 GPU game pairs, roofline gets 250 directions vs 247 for selected and 238 for compute/bandwidth. A wider envelope contains 280 ratios vs 266 for selected. The GPU charts informed previous selection. Integer throughput is workload-specific. Neither comparison settles gameplay utility.

A benchmark-only replacement lacks representative matched data. Zero of 13 observations and zero of 20 panel profiles match a served run. Of 224 imported gaming rows only 135 meet export conditions, yielding three distinct AppID/profile keys. [Existing provenance](../benchmark-and-steam-rights.md) documents the absent controlled cross-device comparison. Do not transfer Blender scores or adopt synthetic third-party scores. In G2 compare a simpler specification policy with the same mandatory constraints and uncertainty, then add only scenario-matched measurements and test the incremental gain. Defer model expansion until it beats the simpler alternative on new cases.

## 4. Separate evidence eligibility from preference ranking in experiments

The [metadata preparation](../../prototype/prepare_metadata.py#L163) computes (positive + 30)/(total + 50). [Export](../../web/export_catalogue.py#L93) orders by that value, review volume then AppID. Reconstruction matched 154,152/154,152 positions. With zero reviews the smoothed value is 0.6 on 70,951 titles. [Discovery](../../web/full-discovery.mjs#L78) puts exact match, grade, actionable flag and hardware rank before this position. The classifier's tag weights determine membership, with no graded preference score in the serving query.

[Eight prompts](../../scripts/reliability/cases.json) on i5-1240P, Iris Xe 80 EU, 16 GiB use the closest supported genre and budget. All three orders draw from each complete Best pool. Results count repeated games across queries as separate slots.

| Order | Top 10 median reviews · 80 slots | Top 20 median reviews · 160 slots | Median positive share among rated top 20 | Strict among top 20 | Overlap with current top 20 |
|---|---:|---:|---:|---:|---:|
| Current Worker | 583.5 | 295 | 88% across 156 | 143/160 | 160/160 |
| Catalogue sentiment order | 9,831 | 6,213 | 97% across 160 | 15/160 | 18/160 |
| Review volume then position | 128,246.5 | 61,700.5 | 92% across 160 | 13/160 | 14/160 |

Current order includes 56/160 slots with fewer than 100 reviews. Either shortcut drastically changes the strict vs Worth trying mix. No independent grades exist for the 391 pooled query-title pairs. Neither high volume nor strong verdicts prove relevance. Next compare within fixed tiers first, then test end-to-end trade-offs under the [protocol](../RECOMMENDATION_EVALUATION.md). There is no evidence here for adding an ML or hosted recommendation system.

## 5. Preserve governance and cost boundaries

G0 measures the existing release and records the missing signals. All product corrections await explicit approval. Prioritise host and component evidence, then extraction and prediction, then retrieval/ranking and workflow. Keep irreducible uncertainty visible. No new service, acquisition, deployment or spend. Proposed review splits and criteria are in the [roadmap](ROADMAP.md).

## 6. G1a · preserve partial facts and freeze comparison admission

Safi authorised the split into evidence recovery and a later comparative review. A single completeness rule discarded known clocks, cores and graphics attributes. The shared [importer](../../prototype/performance/import_catalogue.py) now checks each field, keeps source variants separate and flags ineligible records. A separate eligibility check preserves the old model boundary even when a newly normalised label would otherwise enter a calibrated family. An early rebuild also removed existing capacity information on five manually sourced cards. Separating the established board-capacity path from model admission restored exact equality on the entire CPU and GPU reference.

The controller limit of a host and an actual installed memory configuration describe different things. Preserve the [host evidence](../../prototype/performance/host-evidence.json) without defaulting a generic adapter, allocation or memory speed. A direct, specific source label may supply an identity link. An inferred host association remains available for review. This allows useful partial CPU fields to reach the shared profile and keeps the effect of any later comparison or selector changes measurable.

Prefer exact processor chart fields over conflicting third-party values only where the specific source column is usable. Keep superseded values for review. Do not equate a missing boost with the base or transfer a turbo absence to an entire product line. The [ledger](g1a/README.md) records remaining limits, including G0 assumptions left in existing comparisons.

## 7. G1b · compare consistent hardware scenarios

H4 compared the actual performance cores against all required cores, even though the central estimate compared performance cores on both sides. [The model](../../prototype/performance/model.mjs) now pairs base and peak clock scenarios, performance cores, physical cores and threads. Distinct hybrid processors can schedule onto different pools in either direction even with identical core counts. Including both directions restored containment on common rendering pairs from 273/300 in a matched-pools-only trial to 280/300 (G1a 278/300). Wider scenarios can remove a previous shortfall. The performance point is calculated from the working clocks before rounding. The GPU roofline sweep now includes its middle intensity and preserves exact single-point axes.

[Admission](../../prototype/performance/admission.py) reuses the existing families where the evidence permits. A documented absence of turbo permits a fixed base scenario while the maximum field stays absent. Without a family-specific calibration, compare homogeneous desktop Zen 5 and efficiency-only Alder Lake N using the same clock and physical-core proxy on both sides. Use training-family per-core variation for uncertainty. Do not assign an undocumented frontend width. Defer mixed designs, missing essential fields and uncertain board combinations.

[Exposed rendering comparisons](g1b/rendering.json) favoured this simple transfer over imposing a pooled central rate on the uncalibrated side (74 vs 33 correct directions on 78 new pairs). Clock times threads had lower median log error and 73 correct directions on those pairs. It also beat the model overall for rendering, but was weaker on [integer rate](g1b/benchmarks.json). Keep workloads separate. No evidence here justifies fitting a general gameplay curve or a new model per family.

G1b permits an inferred integrated identity only with the exact host and a matching reported family. A host's resource limits never establish installed speed, channel count, graphics allocation or a dedicated memory bank. Prompt for a board where a desktop estimate has a separate laptop identity. The API retains exact canonical IDs for saved selections. Keep the G0 relevance pool pinned to the original query modules and its full membership digest because different hardware estimates can change eligibility.

## G2a · 2026-12-16 · preserve clause scope and choose one source

Keep the comparison model fixed. Preserve the original and tier-specific text, spans, parser projection and reconciliation record privately. The portable projection only carries constraints the current assessor understands. Keep unresolved alternatives in the evidence. Separate DirectX runtime, GPU API and feature level. Apply common instructions and memory type to copies of the relevant branches so cached options cannot contaminate another title.

Retain the locked priority of March 2026 market, structured PC source, then June 2019 archive. The structured revision has no verified capture date. Compare whole CPU and GPU structures including branch qualifiers. On a difference keep the primary and record the fields. An additional value can change selection only through a complete, unambiguous record with a shared exact model list and all existing values unchanged. No field splicing or voting. Correlated copies and uncertain build dates preclude inferring truth by majority.

New private builds use this parser by default. The historical approval pins compatibility digest `71acf370a1c9281ce9b9ceaf5671566d8e68384d8dc16938be2712222609589e`. Reproducing that release selects the legacy primary parser. Continue verifying every approval, byte hash and parity check. New data requires separate review and clearance.
