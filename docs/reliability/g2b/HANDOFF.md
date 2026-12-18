# G2b · READY_FOR_INDEPENDENT_REVIEW

2026-12-18 · [Frozen candidate 76e21478228b46f8b7cd016588899ba4bdf94c64](https://github.com/FeymanMCSQ/LowSpec/commit/76e21478228b46f8b7cd016588899ba4bdf94c64) · [Diff from G2a handoff](https://github.com/FeymanMCSQ/LowSpec/compare/25a9504...76e2147) · [Protocol D](../../RECOMMENDATION_EVALUATION.md)

**Decision requested** — Review the added false positive and coverage losses before accepting the qualified rule. Strict recommendations missed all seven playable readings. Independent performance acceptance remains open. No release or progression.

## Development results

Each row uses the same 13 exposed readings at their **recorded** settings, seven playable at ≥30 FPS. [Fixed](fixed.json) holds the accepted G2a parse constant across models on 14 titles, including nine customer probes. [Approved](approved.json) instead holds the unchanged release cache constant. G0 and the previous assessor agree on both gameplay cohorts. These are two replays of the same evidence.

| Inputs and policy | TP | FP | TN | FN | A+ | A− | Recall | Precision | Decision coverage |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Either · previous strict | 0 | 0 | 3 | 2 | 5 | 3 | 0% | undefined | 38% |
| Either · candidate strict | 0 | 0 | 2 | 1 | 6 | 4 | 0% | undefined | 23% |
| Fixed · previous inclusive | 1 | 0 | 3 | 2 | 4 | 3 | 14% | 100% | 46% |
| Fixed · candidate inclusive | 3 | 1 | 2 | 1 | 3 | 3 | 43% | 75% | 54% |
| Approved · previous inclusive | 3 | 2 | 3 | 2 | 2 | 1 | 43% | 60% | 77% |
| Approved · candidate inclusive | 5 | 3 | 2 | 1 | 1 | 1 | 71% | 63% | 85% |

- All changes are in Shadow of the Tomb Raider at 720p Lowest. The qualified rule recovers one Iris Xe and one Vega 8 success and recommends one failing Iris Xe. Fixed inclusive iGPU precision is 2/3 and recall 2/5. Discrete remains 1/1 and 1/2. GT 1030 DDR4 misses a playable lower setting. Fixed abstains on four BioShock Infinite and two Tomb Raider runs, including three successes. The approved parse recommends all four BioShock cases, including two failures.
- Two of 11 selectable inputs have conflicting outcomes. Even a perfect lookup avoiding false positives could recover only 5/7. Paired 95% percentile ranges for the inclusive recall gain span 0 to 60 percentage points by game and 0 to 75 by machine. JSON reports candidate minus baseline with usable draws, lower and upper endpoints, 2,000 draws per grouping. Five games and ten machines cannot establish transfer.
- On both inputs, RAM alone finds 6/7 with five false positives. Exact or same-group and matched measurements each abstain on all 13. The two-axis point control gets 1/7 with no false positives. No observation overlaps, so the hybrid equals the specification rule here. The [exposed Blender comparison](../g1b/rendering.json) favours clock × threads on direction (323/378). Rendering cannot label game performance.

## Product impact

- [Assessment](../../../prototype/performance/assessment.mjs) prefers a complete uncertain comparison over an incomplete alternative passing only a partial check. Worth trying allows shared graphics with central ratio 0.65 to below 0.85, a range crossing parity, compute parity across variants, sufficient CPU and RAM and resolved remaining checks. It assumes no particular channel count. Strict thresholds stay fixed.
- On 20 profiles × 154,152 approved titles, actionable pairs rise from 80,641 to 81,590. Inclusive rises from 590,350 to 610,036, with 20,123 additions and 437 losses (332 estimated shortfalls and 105 uncertain). No known failures became positive. Panel counts alternate strict and inclusive for G0, G2a and G2b. These are coverage changes only.
- C001 gains 386 inclusive to 15,717 and 28 actionable to 3,427. Terraria, Stardew Valley and Necesse remain qualified, Moonring and Caves of Qud uncertain, Core Keeper below estimate. C002's Outlast 2 now compares UHD 620 with GTX 260 instead of relying on an incomplete DirectX pass. It estimates below minimum despite the smooth-play report. Outlast and Trials stay uncertain. Keep this unresolved. The later franchise reports lack exact settings, editions and per-title outcomes. No defensible 720p FPS range follows.
- [Export](../../../web/export_catalogue.py) keeps all 135 eligible observations, including settings, builds and proofs. The three groups have 46/56, 34/34 and 34/45 runs at ≥30. Only the second clears the group rule. Legacy fastest-only rows remain visible without actionable status. Mandatory failures take priority. No new data shipped. The three explicit full-assessor mandatory controls had zero positive violations. These are engineering tests.

## Independent evidence gap

Safi agreed exact native 1280×720 Low, no scaling or frame generation, average ≥30 FPS, provisional 80% recall and 90% precision. **0/200 eligible fresh observations secured.** No sealed scoring. All 224 previously imported runs are 1080p or higher. Public metadata screening excluded [Outlast](https://www.youtube.com/watch?v=xdrP7UTBZAU) for resolution and preset, [Outlast 2](https://www.youtube.com/watch?v=7rXIebiwVzk&t=855s) for missing controlled average and settings, [Trials](https://www.youtube.com/watch?v=zayDUVxmhMg) for a different host, and [9600X](https://www.youtube.com/watch?v=F6M7cOqhf7g) for resolution. [Iris Xe 720p Low](https://www.jagatreview.com/2020/11/uji-10-game-di-igp-intel-iris-xe-graphics/2/) gives scene ranges without the required controlled average. No verified matched host, memory and power series for independent iGPU calibration. No source material ingested. Keep new cases under independent custody.

## Reproduction

Use the handoff checkout including both baseline commits, Windows, Node 24.24.0 and Python 3.13.1. Run `python -m scripts.reliability.g2b` to verify approved.json. The restricted check adds `--requirements .dist/g2a-reviewed.sqlite` using the pinned G2a source text. Only the 14 development titles are reparsed. Both reports record hashes and opaque case IDs. The approved Worker replay via `node --experimental-sqlite scripts/reliability/gameplay.mjs --cases` agrees on 13/13 verdicts and diagnostic controls.

`npm run prepare:release` passed on the approved cache with 63 Python, 83 Node, 26 browser and 5 parity passes. One duplicate mobile API comparison skipped by design. Only the preparation digest changed in the manifest. The [1,484-title historical rebuild discrepancy](../g2a/history.json) still blocks release. Preserve G0-A01, the [G1b limitations](../g1b/REPLAY.md) and earlier parser findings. Both previous holdouts remain closed.
