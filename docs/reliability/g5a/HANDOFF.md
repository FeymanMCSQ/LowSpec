# G5A · READY_FOR_INDEPENDENT_REVIEW (follow-up)

2026-12-18 · Frozen integrated candidate `3fc99da59da3b2412dcf669afb346d7c85092967` on deployment-disabled review branch `reliability/g5a-verification` (follow-up to conditional engineering pass `3ebba23` / `5293746`, built on independently verified G4 corrections `6905a50` / `ef93f89`) · [Quality gate JSON](quality-gate.json) · [G4 workflow evidence](../g4/workflow.json) · [Protocol F](../../RECOMMENDATION_EVALUATION.md)

**Decision requested** — Review the bounded G5A follow-up: bit-identical unfiltered SQL latency recovery, separated quality-report governance structure (`engineeringChecks` / `evidenceGaps` / dynamically evaluated `releaseAuthorisation`), corrected ranking comparison scope wording, and preserved MVP beta limitations. **No production merge, deployment, spending or G5B authorised.**

## Frozen artefacts and hashes

- **G5A follow-up candidate SHA:** `3fc99da59da3b2412dcf669afb346d7c85092967`
- **Prior G5A conditional-pass SHA:** `3ebba238be4b362716336fc23b872fdb42c789ba` (handoff `5293746`)
- **Verified G4 correction SHA:** `6905a5003be08b808cb006bc0a3829be5446467e` (governance record `ef93f89`)
- **Production G3 base SHA:** `27a1bc647709952e89c306c7c95d3a7e1e5e5689` (`reliability/g3-discovery`)
- **Approved snapshot & bundle:** `921589ebd591759d3b42c295` (154,152 titles), bundle SHA-256 `eeeb7a5144e99a2ad43e6c6f1086605fcc70a0df09cae99436d02ea033264166` (**unchanged**; no data refresh or approval modification)
- **Frontend digest:** `179ecb0ae56bf6c60406d6442ba686cb393facaca1e7e28db207c4d445f4ef44` (unchanged from `6905a50`)
- **Quality gate report ([quality-gate.json](quality-gate.json), LF) SHA-256:** `091ccf58db41447d3a8b838537a2a443e586b7791a3336cb3892c7330ba28813`
- **G4 workflow report ([workflow.json](../g4/workflow.json), LF) SHA-256:** `67ee738bb6d6caa637bd48acf8ba09cf724aad5c85eb14bc23a6783a49222988`
- **Vercel branch guards:** `"reliability/g4-workflow": false`, `"reliability/g5a-integration": false`, and `"reliability/g5a-verification": false` in [vercel.json](../../../vercel.json).
- **Prediction, ranking & release-database preservation:** Zero diff from `27a1bc6` across `prototype/performance`, `runtime`, `steam_pipeline`, `web/catalogue.mjs`, `web/genre_index.py`, `web/preferences.json`, and `web/releases/*`. `scripts/reliability/g3_coverage.mjs` confirmed **all 154,152 titles** produce bit-for-bit identical results and SHA-256 hashes against frozen [g3/coverage.json](../g3/coverage.json).

## 1. Unfiltered search latency investigation & bit-identical optimisation

- **Root cause:** Matched comparison of G3 (`27a1bc6`) and prior G5A (`3ebba23`) confirmed zero diff on serving/ranking SQL; the ~600 ms unfiltered regression over G0 came from `selectPage` in [full-discovery.mjs](../../../web/full-discovery.mjs) materialising all 154,152 rows twice (`candidates` then `filtered`), probing `measurements` per row, and joining `discovery_genre_members` + computing `log10(1 + volume)` across all 154,152 rows even though `totals` does not depend on `discovery_genre_members` when no release-year filter is set.
- **Bounded optimisation ([full-discovery.mjs](../../../web/full-discovery.mjs)):** Merged `candidates` + `filtered` into one `MATERIALIZED` CTE, pre-filtered `measurements` into a small `measured` CTE via the existing `measurements_by_profile` index, deferred `LEFT JOIN discovery_genre_members` and `priority` calculation into `visible` when no year filter is active (scoring ~25k matching `best` rows instead of 154k), and omitted dead `json_each(d.genres)` / `instr(d.search_name, ...)` predicates when genre or title filters are empty. Zero schema, index, ranking, or eligibility changes.
- **Identity verification:** Bit-for-bit identical across all 50 queries in the interleaved A/B benchmark AND all 154,152 titles in `scripts/reliability/g3_coverage.mjs` against frozen [g3/coverage.json](../g3/coverage.json).

| Metric (`xe16`, in-process Worker + SQLite + JSON decode) | G0 baseline (`f30bf5a`) | G3 (`27a1bc6`, interleaved `n=5`) | G5A follow-up (`3fc99da`, interleaved `n=5`) | G5A quality gate (`3fc99da`, `n=5`) |
|---|---:|---:|---:|---:|
| Cold first unfiltered median / p95 (ms) | 1,683 – 1,798 | 2,385.71 / 2,532.38 | **1,833.74** / 1,956.34 (−23.1%) | **1,877.15** / 2,008.05 |
| Warm repeat unfiltered median / p95 (ms) | 411 – 464 | 1,080.75 / 1,146.21 | **462.96** / 511.62 (−57.2%, 2.33×) | **462.09** / 504.17 |
| Warm filtered (`n=40`) median / p95 / max (ms) | 100 – 277 | 179.30 / 590.26 / 605.36 | **167.08** / 328.72 / 364.51 | **175.00** / 335.59 / 392.85 |

## 2. Quality gate report structure & corrected ranking scope ([quality-gate.json](quality-gate.json))

[quality-gate.mjs](../../../scripts/reliability/quality-gate.mjs) (`v2`, `npm run quality:gate`) now separates three distinct layers and computes release authorisation dynamically via exported `evaluateReleaseAuthorisation()` (never bypassing mandatory checks, unwaived technical blockers, independent audit, or owner G5B approval):

- **`engineeringChecks` (`status: "passed"`, `passed: true`):**
  - `bundleIntegrity`: 154,152 titles, `readOnly: true`, 2,625 CPUs, 1,365 GPUs, 15 preferences.
  - `hardwareIntegrity`: 62,732 like-arch/like-mobile CPU pairs checked, **0 invalid H4 bounds**; N100/Iris Xe host links and bare RTX 4060 variant guard verified.
  - `mandatoryConstraints`: **0 violations** across RAM, dedicated VRAM on iGPU, CPU cores, unsupported AVX2, and catalogue AppID `4000` (`Known incompatibility`, excluded from `best`, detail agrees).
  - `discoveryAndRanking` *(scope corrected accurately)*: **2/2 exhaustive full-list SHA-256 + unique-count + first-5 comparisons** (`xe16:Sandbox` 310 titles / 13 pages; `xe16:Crafting` 149 titles / 7 pages) and **4/4 total + first-5 ID comparisons** (`C002:popular` 18,638; `C002:rated` 18,638; `C002:gems` 18,638; `C002:newest` 2020+ 11,721).
  - `workflowExportsPrivacy`: `noSilentFallback: true` (0/1,764), 88-row/4-page paginated API == CSV == JSON == detail == Discord copy, formula-safe CSV, **0 privacy leaks**, read-only writes return `404`.
  - `latency`: `errors: 0`, passes tightened budgets (`3,500 / 900 / 500 ms` cold / repeat / warm filtered medians).
- **`evidenceGaps`:**
  - `g0_a01_independent_gameplay`: `unresolved` (`0/200` fresh independent observations; preserved as a beta empirical limitation — no unsupported accuracy claims).
  - `g0_a01_independent_human_workflow`: `unresolved` (`0` independent human workflow observations; preserved as a beta empirical limitation).
  - `historical_rebuild_mismatch`: `deferred_for_mvp_beta` (1,484 titles in [g2a/history.json](../g2a/history.json); accepted by owner as deferred technical debt for this MVP beta release only; approved release database preserved unchanged).
- **`releaseAuthorisation` (evaluated dynamically, not hardcoded):**
  - `status: "awaiting_independent_g5a_audit"`, `authorisedForG5b: false`, `engineeringPassed: true`, `mandatoryClear: true`, `unwaivedTechnicalBlockers: []`, `independentG5aAudit: "pending"`, `ownerG5bAuthorisation: "pending"`.

## 3. Full release preparation & test record

- **`npm run prepare:release`** (Windows, Node 24.24.0, Python 3.13.1, total duration `2m55s`, down from `3m45s`):
  - **64 / 64 Python** unit tests passed
  - **89 / 89 Node** tests passed (including `tests/g5a-quality-gate.test.mjs` testing `evaluateReleaseAuthorisation` across all fail-closed and approval states)
  - **Integrated `scripts/reliability/quality-gate.mjs --quick`** passed (`engineering=passed`, `release=awaiting_independent_g5a_audit`)
  - **30 / 30 Playwright E2E** tests passed (desktop + mobile)
  - **7 / 8 Playwright public/private parity** tests passed (`1 skipped`: intentional viewport-independent mobile API duplicate in [release.spec.mjs](../../../prototype/parity/release.spec.mjs#L24))
- **Exhaustive 154,152-title retrieval check (`scripts/reliability/g3_coverage.mjs`):** Exact deep-equal match to frozen [g3/coverage.json](../g3/coverage.json) (`1m39s`).

## Reproduction

```sh
git rev-parse HEAD
git diff --exit-code 27a1bc647709952e89c306c7c95d3a7e1e5e5689 3fc99da59da3b2412dcf669afb346d7c85092967 -- prototype/performance runtime steam_pipeline web/catalogue.mjs web/genre_index.py web/preferences.json web/releases
npm run quality:gate
npm run prepare:release
node --experimental-sqlite scripts/reliability/g3_coverage.mjs
```
