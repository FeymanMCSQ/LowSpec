# G1b — READY_FOR_INDEPENDENT_REVIEW

2026-12-16 · Implementer results. Independent verdict pending. Only comparative hardware integrity, evidence admission, identification and host-aware resolution were authorised. No G2, production merge, deployment or additional spend.

**Frozen candidate** [`eaec767d860eca5286ffd2441f5da0c8fe3b9010`](https://github.com/FeymanMCSQ/LowSpec/commit/eaec767d860eca5286ffd2441f5da0c8fe3b9010) on [`reliability/g1b-hardware`](https://github.com/FeymanMCSQ/LowSpec/tree/reliability/g1b-hardware). [Compare with G1a](https://github.com/FeymanMCSQ/LowSpec/compare/82212ac35c043ae6c6197eba167a00bb3294a62f...eaec767d860eca5286ffd2441f5da0c8fe3b9010) and [G0](https://github.com/FeymanMCSQ/LowSpec/compare/f30bf5a287d317ce7847d9bc51caa00fd84cf63d...eaec767d860eca5286ffd2441f5da0c8fe3b9010). Production baseline `13984c39a024fa756dcd559a1f8a3b920aa7ba94`, snapshot `921589ebd591759d3b42c295`.

The [original handoff](https://github.com/FeymanMCSQ/LowSpec/commit/16e3f2d6214dff67759e4481710024f6a1465562) adds documentation and test results. The GitHub publication commit updates review links and disables automatic Vercel deployments for this branch only. Use the frozen candidate for replay and scoring.

## What changed and what to verify

| Criterion | Implementer evidence and limits |
|---|---|
| Valid ranges | [Model](../../../prototype/performance/model.mjs) and [before/after](benchmarks.json) reproduce all 56 failures in 57,174 original directed CPU comparisons and repair all 56. The i5-12450H vs i7-1255U centre stays 1.40177. The upper bound rises from 1.17647 to 4.70588. [Sweep](ranges.json) reports zero invalid ratios or axes across 1,320,201 ordered CPU pairs per mode (3 modes) and 717,882 GPU comparisons per method (4 methods). Includes self comparisons, 62,732 like-platform distinct CPUs, applicable host, channel and board scenarios. Host-only GPU estimates cannot supply unscoped requirements. |
| Coverage and admission | [Ledger and input hashes](hardware.json), [rules](../../../prototype/performance/admission.py) and [builder](../../../prototype/performance/build.py). Of 2,618 CPU and 1,353 GPU identities, supplements remain 2,577 and 1,083. Numerical intersections rise from 1,065 to 1,142 and 745 to 793. Seven CPU and twelve GPU references are outside those denominators. Of the G1a `comparisonNotValidated` group 169 CPUs and 34 GPUs remain excluded. The full unsupported counts are 1,476 and 560. Subtract added IDs by kind from the [prior exclusions](../g1a/exclusions.jsonl) for individual reasons. |
| Evidence for new methods | 24 established-family CPUs, 21 documented non-turbo CPUs, 15 verified hybrid splits and 17 homogeneous desktop Zen 5 or efficiency-only N-series extrapolations. 46 single-record dedicated GPUs plus two host-only estimates. G1a's evidence-only flags remain on the original supplements. [Decisions](../DECISIONS.md) compare simpler alternatives. These admissions are provisional. Most additions have no applicable independent performance measurement. |
| Identification and uncertainty | [Shared profile](../../../prototype/hardware.mjs), [host lookup](../../../prototype/public/host-graphics.mjs), [form](../../../prototype/public/hardware-ui.mjs), [API](../../../web/catalogue.mjs), [assessment](../../../prototype/performance/assessment.mjs) and [tests](../../../tests/g1b-identification.test.mjs). No new normalisation collisions or missing IDs detected. Six ambiguous GPU alias rows remain. 679 selector links, nine host-specific overrides. Preserve explicit variants, defer multiple adapters and avoid choosing an unhighlighted suggestion. A bare RTX 3050 now defers in the development control. Exact API selector IDs retain their original meaning. The UI distinguishes the desktop and laptop choices. The tests cannot establish a population substitution rate. |
| Low-end support | [Panel](panel.json) covers all 154,152 titles per configuration. Both estimates available on 18 → 20 of 20 fixed and 5 → 9 of 16 challenges, no lost pairs. [C001](C001.json) now has 15,331 positives including borderline (3,399 actionable), 199 in Sandbox and 2,623 in RPG. N100 has 7,191 including 511 actionable. Both had zero. [C002](C002.json) still has three uncertain Outlast verdicts. Its qualitative follow-up is in [issues](../ISSUES.md) for G2b. |
| Benchmark regression | [Public studies](benchmarks.json) and [private-input aggregate](rendering.json) below. Zero lost comparisons or direction regressions on common development pairs. Independent no-regression and identification criteria remain unverified. |

## Changes to compatibility

The [replay](../../../scripts/reliability/g1b-panel.mjs) uses G0, G1a, new model logic on G1a reference data (`bounds`), then the candidate. Counts below are title–profile pairs. Positive includes borderline. Unknown is unassessed. The 14 hash-sampled challenges use G1a strata and seed `lowspec-g1b-1/`. Two deliberate additions cover the C002 host and N200 with an inapplicable 24 EU estimate. There are no matching measurement overrides. The panel shows changes in assessment, without gameplay labels.

| Step | Changed | Recovered assessments | Lost assessments | Gained positives | Lost positives |
|---|---:|---:|---:|---:|---:|
| Fixed G0 → G1a | 0 | 0 | 0 | 0 | 0 |
| Fixed G1a → bounds | 6 | 0 | 6 | 0 | 0 |
| Fixed bounds → G1b | 89,681 | 89,643 | 0 | 24,810 | 0 |
| Challenges G0 → G1a | 73,294 | 73,221 | 0 | 70,016 | 0 |
| Challenges G1a → bounds | 0 | 0 | 0 | 0 | 0 |
| Challenges bounds → G1b | 38,210 | 38,115 | 14 | 17,614 | 14 |

- The G0 → G1a challenge changes come from the five partial CPU profiles L1–L5. Those CPUs still lack numerical comparisons. New physical facts alone can affect outcomes.
- On xe16 (i5-1240P), six estimated shortfalls became unknown. For AppID 3093960 the upper CPU scenario rose from 0.88 to 1.76 while the centre stayed 0.67366. Incomplete graphics evidence prevents a positive verdict.
- All 14 lost positives were borderline on L7 (i3-6006U with GT 1030 GDDR5). Its newly available legacy CPU clock estimate falls below the existing 0.85 cutoff for 3.5 GHz (24010 and 263040) and 3.4 GHz (12 others). They became unknown. The panel lists all affected AppIDs for these losses and sorted-ID digests for large changes. Review whether these deferrals are appropriate.
- [Exposed gameplay](gameplay.json) and [case transitions](gameplay-transitions.json) preserve all 65 decisions across 13 cases and five policies. Inclusive recall remains 3/7 and precision 3/5. Two mandatory RAM shortfalls still fail. No FPS model or gameplay calibration changed.

## Comparative evidence and provenance

Each chart yields correlated pairs. Direction is strict, errors are median absolute natural-log ratio errors. G0 and G1a coincide. The common integer-rate cohort stays at 42/45 correct, error 0.152518, containment 45/45. The common GPU gaming cohort stays at 247/292, error 0.172815, containment 266/292. Pure roofline gets 250 directions but error 0.222291. Neither cohort measures newly supported IDs.

The matched Blender 4.5 CPU study covers 300 → 378 of 528 pairs. Common direction stays 180/300, error 0.421376, containment 278 → 280. On the 78 additions the candidate gets 74 directions, error 0.420421 and contains 78. Wide bounds aid containment. Clock times threads gets 323/378 overall and 0.138825 error versus 254/378 and 0.421284 for the candidate. Rendering is a development comparison, with no direct inference to gaming, N100 or iGPU accuracy.

Retain [G1a source terms](../g1a/README.md), [host attribution](../../../prototype/performance/host-evidence.json) and the [data register](../../data-sources.md). Keep CC BY-SA adaptations and CC BY attribution with their source records. The N100 conversion uses [Intel's Xe-LP FP32 table](https://www.intel.com/content/www/us/en/docs/oneapi/optimization-guide-gpu/2023-0/intel-iris-xe-gpu-architecture.html) for eight lanes per EU. The 9600X's 128 lanes are inferred. The 2,200 MHz endpoint applies only to the 9600X. The 750 MHz maximum applies only to the N100. The shared low-clock scenario uses the existing 55% rule, subject to a known base. Controller maxima and unknown channels describe scenarios. Keep dedicated allocation, installed speeds, power limits and absent instructions unresolved. The 8265U override is separate from the 8250U. No raw archives, private readings, customer correspondence or original articles are included.

## Reproduce and review

Use a full clone containing the G0 and G1a commits, Node 24 and Python 3.12+. If receiving the local bundle, place it in the clone root and run the first command. Run from the root.

```sh
git fetch ./LowSpec-G1b-review.bundle refs/heads/reliability/g1b-hardware:refs/remotes/review/g1b-hardware
git switch --detach eaec767d860eca5286ffd2441f5da0c8fe3b9010
git diff --check 82212ac35c043ae6c6197eba167a00bb3294a62f HEAD
python -m prototype.performance.build --check
node --experimental-sqlite --test tests/g*.test.mjs
python -m scripts.reliability.g1b --check
```

The public check rebuilds the comparisons from the original Git modules and the approved bundle, then checks the committed JSON. Use `--only panel` or `--only ranges` to isolate long sections. The release suite requires the [local private catalogue and test environment](../../deployment.md). Only an authorised custodian with the matching input digest can repeat the private rendering calculation.

```sh
python -m scripts.reliability.g1b --check --only benchmarks --rendering dist/921589ebd591759d3b42c295/steam.sqlite
npm run prepare:release
```

[Run record and digests](runs.json) · Local release preparation passed for 154,152 games with 41 Python, 79 Node, 26 browser and five parity tests. The mobile duplicate of viewport-independent API parity was skipped. The desktop API check passed. An earlier run exposed changed G0 Best membership, so [nomination checks](../../../scripts/reliability/relevance.py) now replay the original modules and retain the original pool digest. The [parity test](../../../prototype/parity/release.spec.mjs) verifies the new variant prompt and explicit desktop choice. Fresh local clone at the candidate passed generation, 33 reliability tests and the full public replay. No live checks.

**Independent action required.** Check the [12 identification cases](identification-commitment.json) and [24 performance pairs](comparisons-commitment.json) with the custodian. The local private files under `.dist/g1b-holdout` are outside the Git bundle. Separately collected real public reports and lab measurements share a workspace with development. External custody, upstream overlap and source transcription need auditor verification. Eleven CPU and ten discrete GPU pairs are proposed for scoring. One CPU and two iGPU comparisons are excluded as confounded. The sample cannot validate isolated integrated graphics performance, RAM recognition, unknown-device accuracy or real DxDiag workflows.

Before any scoring agree eligibility, thresholds, the proposed reciprocal 1.03 tie band and an 8 GiB API placeholder solely for name validation. Identify the agreement in the environment and supply the agreed factor. The following commands are reserved for the authorised auditor after agreement, once only. Supply private inputs separately and keep outputs private pending clearance.

```powershell
git worktree add --detach .dist/g1a-audit 82212ac35c043ae6c6197eba167a00bb3294a62f
$candidate = 'eaec767d860eca5286ffd2441f5da0c8fe3b9010'
node scripts/reliability/g1b-score-identification.mjs --input .dist/g1b-holdout/identification.json --candidate $candidate --baseline .dist/g1a-audit --agreement "$env:AUDITOR_AGREEMENT"
node scripts/reliability/g1b-score-comparisons.mjs --input .dist/g1b-holdout/comparisons.json --candidate $candidate --baseline .dist/g1a-audit --agreement "$env:AUDITOR_AGREEMENT" --tie-factor "$env:TIE_FACTOR"
```

Challenge reversed hybrid pairs, N100 versus N200, generic Radeon with and without a 9600X, dual adapters with one unknown, Iris Xe 80 vs 96 EU and bare versus laptop boards. Return the independent verdict and any material regressions to Safi. G0-A01 remains open. Stop at G1b pending separate owner authorisation.
