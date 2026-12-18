# G5A · READY_FOR_INDEPENDENT_REVIEW

2026-12-18 · Frozen integrated candidate `3ebba238be4b362716336fc23b872fdb42c789ba` on review branch `reliability/g5a-verification` (built directly on verified G4 audit corrections `6905a50` / `ef93f89`) · [Quality gate JSON](quality-gate.json) · [G4 workflow evidence](../g4/workflow.json) · [Protocol F](../../RECOMMENDATION_EVALUATION.md)

**Decision requested** — Review the integrated G5A candidate, machine-readable quality gate (`npm run quality:gate`), release-preparation integration, matched-protocol latency comparison, and **open release blockers** before any G5B promotion decision. Implementer results only. **No production merge, deployment, spending or G5B authorised.**

## Frozen artefacts and hashes

- **G5A candidate SHA:** `3ebba238be4b362716336fc23b872fdb42c789ba`
- **Verified G4 correction SHA:** `6905a5003be08b808cb006bc0a3829be5446467e` (governance record `ef93f89`)
- **Production G3 base SHA:** `27a1bc647709952e89c306c7c95d3a7e1e5e5689` (`reliability/g3-discovery`)
- **Approved snapshot:** `921589ebd591759d3b42c295` (154,152 titles)
- **Bundle SHA-256:** `eeeb7a5144e99a2ad43e6c6f1086605fcc70a0df09cae99436d02ea033264166` (unchanged from G3)
- **Frontend digest:** `179ecb0ae56bf6c60406d6442ba686cb393facaca1e7e28db207c4d445f4ef44`
- **Quality gate report ([quality-gate.json](quality-gate.json), LF) SHA-256:** `103420f2cbe9000c45abdafe58100945a0db75e14a696050a7871a2f8d759585`
- **G4 workflow report ([workflow.json](../g4/workflow.json), LF) SHA-256:** `67ee738bb6d6caa637bd48acf8ba09cf724aad5c85eb14bc23a6783a49222988`
- **Vercel branch guards:** `"reliability/g4-workflow": false`, `"reliability/g5a-integration": false`, and `"reliability/g5a-verification": false` in [vercel.json](../../../vercel.json).
- **G3 ranking & G2b prediction preservation:** Zero diff from `27a1bc6` across `prototype/performance`, `runtime`, `steam_pipeline`, `web/full-discovery.mjs`, `web/catalogue.mjs`, `web/genre_index.py`, and `web/preferences.json`.

## Integrated G5A quality gate (`npm run quality:gate`)

[quality-gate.mjs](../../../scripts/reliability/quality-gate.mjs) runs standalone (`npm run quality:gate` / `--write`) and inside [prepare-release.mjs](../../../scripts/prepare-release.mjs) (`--quick`) with zero private-prose export and zero network access:

| Gate dimension | Result | Key evidence ([quality-gate.json](quality-gate.json)) |
|---|---:|---|
| Bundle, approvals & options | PASS | 154,152 titles, `readOnly: true`, 2,625 CPUs, 1,365 GPUs, 15 preferences |
| Hardware integrity & H4 bounds | PASS | 62,732 like-arch/like-mobile CPU pairs checked, **0 invalid bounds**; N100/Iris Xe host links & RTX 4060 variant guard intact |
| Mandatory constraints | PASS | **0 violations** across RAM, dedicated VRAM on iGPU, CPU cores, unsupported AVX2, and catalogue AppID `4000` (`Known incompatibility`, excluded from `best`, detail agrees) |
| G3 discovery, ranking & pagination | PASS | 6/6 frozen G3 checks exact SHA-256 & first-5 match (`xe16:Sandbox` 310/13p, `xe16:Crafting` 149/7p, `C002` 18,638 / 11,721) |
| G4 workflow, exports & privacy | PASS | `noSilentFallback: true` (0/1,764), 88-row/4-page paginated API == CSV == JSON == detail == Discord copy, formula-safe CSV, **0 privacy leaks**, read-only writes `404` |
| Matched-protocol latency (n = 5 cold, 5 repeat, 40 warm) | PASS | `errors: 0`; see latency table below |

## Matched-protocol latency comparison (G0 vs G5A)

Matched to G0's exact in-process Worker + SQLite protocol (`xe16`, `modernDirectX=1`, `view=best`, `fallback=0`, JSON decoding included, network/browser excluded, fresh DB handle per cold sample):

| Metric (ms) | G0 baseline (`f30bf5a`) | G5A (`3ebba23`) median | G5A p95 | G5A min–max (outliers preserved) |
|---|---:|---:|---:|---:|
| Cold first unfiltered (`n = 5`) | 1,683 – 1,798 (busy outlier 72,705) | 2,364.81 | 2,775.69 | 2,327.95 – 2,775.69 |
| Warm repeat unfiltered (`n = 5`) | 411 – 464 (busy outlier 1,388) | 1,032.98 | 1,044.74 | 991.51 – 1,044.74 |
| Warm filtered queries (`n = 40`, 8 queries × 5) | 100 – 277 (single run) | 211.74 | 592.77 | 60.14 – 735.87 |

**Latency analysis for review:** Warm filtered queries remain comparable to G0 (`212 ms` median vs G0's `100–277 ms`). Unfiltered `Best Match` cold and warm repeat times increased by ~600 ms over G0 (`1,745 → 2,365 ms` cold; `408–464 → 1,033 ms` warm repeat). This delta comes directly from the approved G3 ranking SQL (`LEFT JOIN discovery_genre_members` + `log10(1 + volume)` across all 154,152 titles on unfiltered `Best Match`), which was held fixed per instruction. G4 and G5A added zero latency to `/api/games` queries. Review whether this unfiltered latency profile is acceptable before G5B or warrants an authorised post-G5A indexing optimisation.

## Full release preparation & test record

- **`npm run prepare:release`** (Windows, Node 24.24.0, Python 3.13.1):
  - **64 / 64 Python** unit tests passed
  - **88 / 88 Node** tests passed (including `tests/g4-workflow.test.mjs` and `tests/g5a-quality-gate.test.mjs`)
  - **Integrated `scripts/reliability/quality-gate.mjs --quick`** passed (`passed: true`)
  - **30 / 30 Playwright E2E** tests passed (desktop + mobile, including G4 heading regression)
  - **7 / 8 Playwright public/private parity** tests passed (`1 skipped`: intentional viewport-independent mobile API duplicate in [release.spec.mjs](../../../prototype/parity/release.spec.mjs#L24); includes desktop + mobile non-recommended heading and `viewBeforeTitle` navigation/reload regressions)
- **G4 multi-viewport harness (`scripts/reliability/g4.mjs --write`):** 27/27 checks passed across Desktop `1440×900`, Laptop `1366×768`, and Mobile Pixel 7 `390×844`.
- **Obsolete order-specific expectations (E2):** Confirmed the historical Puzzle order assertion in [release.spec.mjs](../../../prototype/parity/release.spec.mjs#L76-L83) was already replaced in G3 with monotonic smoothed-rating verification; the two obsolete silent-fallback E2E assertions in [discovery.spec.mjs](../../../prototype/e2e/discovery.spec.mjs) were explicitly revised in G4.

## Open release blockers (explicitly preserved — G5B blocked pending resolution/authorisation)

1. **Historical rebuild discrepancy (`open_release_blocker`):** As recorded in [g2a/history.json](../g2a/history.json), rebuilding from the pinned raw snapshot with the tracked G0 parser differs on 1,484 titles from the legacy approved compatibility digest `71acf370a1c9281ce9b9ceaf5671566d8e68384d8dc16938be2712222609589e`. The approved public bundle (`eeeb7a51...`) was reused without alteration. Resolving this requires either recovering the historical transformation or explicit owner clearance for a refreshed compatibility approval.
2. **G0-A01 independent evidence gap (`open_evidence_gap`):** 0/200 fresh independent gameplay observations (G2b) and 0 independent human workflow comprehension observations (G4). Automated gates and scripted assertions cannot substitute for independent empirical validation.
3. **E3 read-only production feedback boundary:** Read-only Vercel production remains without a feedback writer; anonymous owner-relayed intake continues at zero infrastructure cost.

## Reproduction

```sh
git rev-parse HEAD
git diff --exit-code 27a1bc647709952e89c306c7c95d3a7e1e5e5689 3ebba238be4b362716336fc23b872fdb42c789ba -- prototype/performance runtime steam_pipeline web/full-discovery.mjs web/catalogue.mjs web/genre_index.py web/preferences.json
npm run quality:gate
npm run prepare:release
node --experimental-sqlite scripts/reliability/g4.mjs --check
```
