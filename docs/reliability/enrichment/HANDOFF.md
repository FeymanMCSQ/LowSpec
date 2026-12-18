# Post-MVP Popular-Game Enrichment — Phase 1 & Phase 2 Handoff (Re-Audit)

**Date:** 2026-12-18  
**Branch (deployment-disabled in `vercel.json`):** `enrichment/popular-games-p0-p1`  
**Base commit:** `3d3d21e4f436795796eb9e4536eb5196911fde42` (G5B verified; `origin/main` untouched at `14a945c`)  
**Approved production database (`web/releases/*`):** **UNTOUCHED** (`git diff --exit-code 3d3d21e -- web/releases` exited `0`; bundle `eeeb7a5144e99a2ad43e6c6f1086605fcc70a0df09cae99436d02ea033264166`)  
**Isolated candidate database (`.dist/enrichment-candidate/catalogue.sqlite`):** `154,152` titles preserved (`58,037` requirement groups, `40` genre cards, `154,152` genre members)  
- Candidate `compatibility_sha256`: `582bcf776eef6860fee3ea1e880692e5abb29cb72700b0b7c17eea00c3d21856`  
- Candidate `catalogue.sqlite` SHA-256: `5ee9f9950eab032345796289a7ba8e43cfaaca46749c9837d391e1bd4196f0a8`  
- Secondary-source reconciliation: **`0`** `ram_fill:*` splices (deferred), `1` clean full `superset`, `13,456` conflicts preserved (`reason = "conflict"`)  
**Status:** **READY_FOR_RE_AUDIT** (no production deployment, merge, or approved DB replacement)

---

## 1. Corrections Applied from Independent Audit of `d666cb6`

All five audit findings were fixed, verified end-to-end against the real scoped parser, real SQLite database reconciliation, and `assessmentFor` (`i5-8250U, NVIDIA GTX 980, 8 GiB RAM, modernDirectX: true, era: 2`), and locked with regression tests in [test_enrichment_parser.py](../../../tests/test_enrichment_parser.py) and [enrichment-phase1.test.mjs](../../../tests/enrichment-phase1.test.mjs):

1. **Clock, core, and thread preservation (`steam_pipeline/constraints.py`):**
   - `scoped_cpu()` no longer strips leading clocks (`4.0 GHz Intel Core i5-750`), inline/trailing clocks in wrapped CPU strings (`Intel Core i5-750 (4 cores) @ 4.0 GHz`), parenthesized cores/threads, or `quad-core`/`dual-core`/`hexa-core`/`octa-core processor` descriptors without preserving them. Every extracted `clock_mhz`/`base_mhz`/`cores`/`threads` threshold is preserved via `max(...)` alongside the named model.
   - Synthetic control 1 (`CPU: 4.0 GHz Intel Core i5-750`, `Graphics: GTX 460`, `Memory: 4 GB RAM`) now parses `{"model": "intel core i5-750", "clock_mhz": 4000}` and evaluates to **`below / insufficient_clock_mhz`** on `i5-8250U` (`max_mhz = 3400`).
2. **Shared VRAM tail never weakens a branch (`steam_pipeline/constraints.py`):**
   - Added `merge_gpu_constraints()` combining simultaneous GPU minima using the stricter constraint (`max(vram_mib)`, logical OR on `dedicated_memory`, higher `Decimal(shader_model)`), and applied the same rule in `gpu_option()`.
   - Synthetic control 2 (`GTX 1060 (6GB VRAM) or RTX 3080, with a minimum of 4GB of VRAM`) and its reversed branch order (`RTX 3080 or GTX 1060 (6GB VRAM), with a minimum of 4GB of VRAM`) both preserve `6144 MiB` on GTX 1060 and `4096 MiB` on RTX 3080, preserve `dedicated_memory` in either branch or tail, and evaluate to **`estimated`** on `GTX 980 (4 GB VRAM)`.
3. **Cross-field Shader Model never weakened (`steam_pipeline/normalize.py`):**
   - Replaced `{**item, **transferred_gpu}` with `merge_gpu_constraints()` and kept the highest `Decimal` version when multiple Shader Model clauses appear.
   - Synthetic control 3 (`CPU: Intel Core i5-750; Shader Model 3` + `Graphics: GTX 460 Shader Model 5`) and the reversed order both retain **`shader_model: "5"`** and evaluate to **`borderline`**.
4. **Conflicting secondary RAM fill rejected and cross-source splicing deferred (`steam_pipeline/reconcile.py`):**
   - Audited all `166` prior `ram_fill:*` rows from `d666cb6`:
     - **`26` rejected** for explicit CPU/GPU field conflicts (`18` in Windows minimum, including both P1 rows).
     - **`139` rejected** for having zero compatible CPU/GPU anchor (`65` in Windows minimum, where primary had empty `cpu=None, gpu=None`).
     - **`1` remaining row** (`365620`, Windows *recommended* tier, non-named-anchor) — **`0`** valid anchored Windows minimum rows existed across all 154,152 titles (`0` P0, `0` P1, `0` P2, `0` Long Tail).
   - Removed unspliced `missing_ram_fill()` from `reconcile.py` so `reconcile()` strictly preserves single-source coherent records and provenance (`0` `ram_fill` rows).
   - Synthetic control 4 real SQLite `reconcile()` test confirms `reason = "conflict"`, `conflicts = ["cpu", "gpu"]`, `selected_source = primary`, `ram_mib = NULL`, and **`borderline`** (not false `below`) on 8 GiB RAM.
5. **Frozen baseline comparator (`steam_pipeline/normalize.py`, `steam_pipeline/constraints.py`, `scripts/reliability/verify-frozen-comparator.py`, `scripts/reliability/enrichment-metrics.mjs`):**
   - Restored `model(name, kind)`, `VRAM_LAST`, and `gpu_option(..., scoped=False)` to exact `3d3d21e` behavior and isolated scoped Phase 2 normalizations in `scoped_model()` / `VRAM_LAST_SCOPED`.
   - Verified with pinned `git archive 3d3d21e` code via [verify-frozen-comparator.py](../../../scripts/reliability/verify-frozen-comparator.py): **`0` mismatches** across all 5 synthetic controls (`GForce GTX 1050` and `Ryzen3 1200` remain unresolved in `parse_primary`) and all **`1,608` P0+P1 primary Steam texts**.
   - Reproducible metrics script [enrichment-metrics.mjs](../../../scripts/reliability/enrichment-metrics.mjs) extracts pinned `3d3d21e` runtime modules via `git archive` and evaluates `before` strictly on pinned `3d3d21e` + `web/releases/catalogue.sqlite`.
   - The historical `1,484`-row discrepancy (production `web/releases/catalogue.sqlite` vs pinned `3d3d21e --legacy-primary`: `125,088` identical, `1,484` differing across `126,572` titles with requirements; `54` differing in `P0 + P1`) is documented separately in [reconciliation.json](reconciliation.json) and excluded from end-user transitions, which always compare directly against the approved `web/releases/catalogue.sqlite`.

---

## 2. HD 4000 P1 `below -> borderline` Audit (Both Cases Resolved)

In `d666cb6`, HD 4000 (`i5-3317U`, `max_mhz = 2600`, `4 GB`) had **2** P1 transitions from hard `below` to `borderline` (only 1 had appeared in `sampleExistingChanges` because the per-cohort sample was capped at 12 entries):

1. **AppID `221680`** (*Rocksmith 2014 Edition REMASTERED LEARN & PLAY*, 23,850 reviews):
   - Approved baseline CPU had `clock_mhz: 2660` / `2800` → **`below / insufficient_clock_mhz`**.
   - `d666cb6` stripped the leading clocks via `constraints.py#L142`, flipping it to `borderline`.
   - **After fix:** Parses `[{"model": "intel core 2 duo e6750", "clock_mhz": 2660}, {"model": "amd athlon 64 x2 5600+", "clock_mhz": 2800}]` → stays **`below / insufficient_clock_mhz`**.
2. **AppID `233270`** (*Far Cry 3 - Blood Dragon*, 17,734 reviews — the previously truncated second case):
   - Approved baseline CPU had `clock_mhz: 2660` / `3000` → **`below / insufficient_clock_mhz`**.
   - `d666cb6` stripped the leading clocks via `constraints.py#L142`, flipping it to `borderline`.
   - **After fix:** Parses `[{"model": "intel core 2 duo e6700", "clock_mhz": 2660}, {"model": "amd athlon 64 x2 6000+", "clock_mhz": 3000}]` → stays **`below / insufficient_clock_mhz`**.

**Updated HD 4000 P1 `below -> borderline` count: `0`.**

---

## 3. Updated Before & After Matrices Across All Six Profiles (Pinned `3d3d21e` vs Candidate)

Reproducible command: `node --experimental-sqlite scripts/reliability/enrichment-metrics.mjs`  
Evidence: [phase1-metrics.json](phase1-metrics.json) · [phase2-metrics.json](phase2-metrics.json) (all 36 matrices — 18 Phase 1 + 18 Phase 1+2 — assert exact row/column flow balance).

### Phase 1 + Phase 2 combined (Pinned `3d3d21e` on approved DB → Candidate on `.dist/enrichment-candidate/catalogue.sqlite`)

| Cohort | Profile | Unk Before → After | U→Rec | U→Worth | U→EstBelow | U→HardBelow | Existing changed |
|---|---|---:|---:|---:|---:|---:|---|
| **P0 (239)** | `xe16` | 108 → **78** (−27.8%) | +0 | **+17** | **+14** | +1 | 6 (`est→b`: 3, `b→rec`: 1, `b→unk`: 1, `est→unk`: 1) |
| | `uhd8` | 99 → **70** (−29.3%) | +0 | **+9** | **+21** | +1 | 4 (`b→unk`: 1, `est→below`: 1, `est→unk`: 1, `below→est`: 1) |
| | `hd4` | 62 → **48** (−22.6%) | +0 | **+7** | **+10** | +0 | 5 (`est→unk`: 2, `b→unk`: 1, `b→est`: 1, `below→est`: 1) |
| | `n100` | 109 → **83** (−23.9%) | +0 | **+4** | **+22** | +1 | 4 (`b→unk`: 1, `b→est`: 1, `est→below`: 1, `below→est`: 1) |
| | `vega8` | 99 → **71** (−28.3%) | +0 | **+17** | **+12** | +1 | 5 (`est→b`: 2, `b→rec`: 1, `b→unk`: 1, `est→unk`: 1) |
| | `gt8` | 103 → **78** (−24.3%) | **+3** | **+17** | **+8** | +2 | 12 (`b→unk`: 3, `est→b`: 3, `est→below`: 3, `b→rec`: 1, `est→unk`: 1, `below→unk`: 1) |
| **P1 (1,457)** | `xe16` | 748 → **651** (−13.0%) | +2 | **+68** | **+46** | +0 | 25 (`est→unk`: 10, `b→unk`: 9, `est→b`: 4, `b→rec`: 2) |
| | `uhd8` | 700 → **586** (−16.3%) | +1 | **+59** | **+73** | +0 | 33 (`est→unk`: 13, `b→unk`: 6, `b→est`: 5, `est→below`: 4, `b→rec`: 3, `below→est`: 2) |
| | `hd4` | 506 → **435** (−14.0%) | +0 | **+42** | **+41** | +2 | 26 (`b→unk`: 8, `b→est`: 5, `est→unk`: 5, `est→below`: 4, `below→est`: 2, `rec→b`: 1, `below→unk`: 1; **`below→b`: 0**) |
| | `n100` | 817 → **717** (−12.2%) | +0 | **+30** | **+87** | +0 | 27 (`est→unk`: 13, `b→unk`: 4, `b→est`: 4, `est→below`: 4, `below→est`: 2) |
| | `vega8` | 725 → **608** (−16.1%) | +1 | **+102** | **+32** | +0 | 22 (`b→unk`: 9, `est→unk`: 9, `b→rec`: 2, `b→est`: 1, `rec→b`: 1) |
| | `gt8` | 717 → **599** (−16.5%) | **+8** | **+99** | **+28** | +5 | 43 (`est→unk`: 10, `b→unk`: 9, `b→rec`: 9, `rec→b`: 5, `est→b`: 4, `est→below`: 2, `below→unk`: 2, `below→est`: 1, `rec→unk`: 1) |
| **P2 (5,492)** | `xe16` | 3,070 → **2,888** | +15 | **+130** | **+93** | +1 | 80 (`b→unk`: 45, `est→unk`: 12, `b→rec`: 7, `rec→b`: 6, `est→b`: 6, `b→est`: 4) |
| | `uhd8` | 2,928 → **2,611** | +10 | **+214** | **+134** | +3 | 76 (`b→unk`: 24, `est→unk`: 20, `b→est`: 14, `b→rec`: 6, `est→below`: 6, `rec→b`: 4, `est→b`: 1, `rec→est`: 1) |
| | `hd4` | 2,374 → **2,149** | +5 | **+179** | **+81** | +7 | 84 (`b→unk`: 20, `est→unk`: 18, `b→est`: 13, `est→below`: 11, `below→unk`: 8, `rec→b`: 5, `below→est`: 4, `b→rec`: 3, `rec→unk`: 1, `rec→est`: 1) |
| | `n100` | 3,378 → **3,150** | +1 | **+115** | **+157** | +3 | 70 (`est→unk`: 33, `b→unk`: 15, `b→est`: 14, `est→below`: 6, `est→b`: 1, `b→rec`: 1) |
| | `vega8` | 3,006 → **2,675** | +14 | **+285** | **+78** | +1 | 77 (`b→unk`: 34, `est→unk`: 13, `b→rec`: 12, `est→b`: 6, `b→est`: 6, `rec→b`: 5, `est→below`: 1) |
| | `gt8` | 2,924 → **2,597** | **+23** | **+274** | **+65** | +12 | 95 (`b→unk`: 33, `b→rec`: 27, `est→unk`: 10, `rec→b`: 9, `est→b`: 6, `est→below`: 5, `rec→unk`: 2, `below→unk`: 2, `b→est`: 1) |

- **Iris Xe (`xe16`) P0 + P1 combined (`1,696` games):** Recommended `35 → 40`, Worth Trying `360 → 439`, Unknown `856 → 729` (down `127` net unknowns).
- **Unique newly actionable games (any of 6 profiles):** **P0: `23`**, **P1: `125`**, **P2: `329`**.

---

## 4. Fixed 100-AppID Sample Replay (`i5-1240P, Iris Xe 80 EU, 16 GiB`)

Evidence (compact JSON, zero restricted publisher text): [sample100-replay.json](sample100-replay.json)

- **Sample size:** `100` unique AppIDs; **`100` evaluated**, **`0` missing** (`missingAppIds: []`).
- **DLC / no-requirements separation:** `0` sample AppIDs are tagged DLC in catalogue preferences; **`1` AppID (`10190`)** has no requirements row in either approved or candidate catalogue and is reported separately (`noRequirementsAppIds: [10190]`, kept in `unknown`).
- **Before (pinned `3d3d21e` on approved DB):** `100` `unknown`.
- **After (candidate on `.dist/enrichment-candidate/catalogue.sqlite`):** **`4` Worth Trying (`borderline`)**, **`9` Estimated Below (`estimated`)**, **`0` Recommended**, **`0` Hard Below**, **`87` Unknown** (`13` compatibility recoveries out of `99` titles with requirements):
  - **Unknown → Worth Trying (`4`):** `570` (`gpu_model_eval`), `945360` (`cpu_model_eval`), `1113000` (`cpu+gpu`), `630` (`ram`).
  - **Unknown → Estimated Below (`9`):** `252490` (`gpu_model_eval`), `1086940` (`gpu`), `1938090` (`gpu_model_eval`), `252950` (`gpu`), `1966720` (`cpu+gpu`), `815370` (`gpu`), `738520` (`cpu`), `1233570` (`gpu+cpu_model_eval`), `2163330` (`gpu`).

---

## 5. Verification, Release Guards & Candidate Integrity Check

- **Hardware reference check (`python prototype/performance/build.py --check`):** **PASS (exit 0)**.
- **Frozen comparator check (`python scripts/reliability/verify-frozen-comparator.py`):** **PASS** (`5/5` synthetic controls + `1,608/1,608` P0+P1 primary texts match pinned `3d3d21e` with `0` mismatches).
- **Python unit suite (`python -m unittest discover -s tests`):** **73 / 73 passed** (including all 5 audit controls and real SQLite DB reconciliation test).
- **Node test suite (`node --experimental-sqlite --test tests/*.test.mjs`):** **90 / 92 passed** (including end-to-end synthetic controls in `tests/enrichment-phase1.test.mjs`).
  - **Two expected release-guard failures (reported separately, NOT bypassed):**
    1. `tests/g1a-cases.test.mjs:47` (`verifyBundle()`): `The bundle has stale preparation inputs, approvals, or database files.`
    2. `tests/g5a-quality-gate.test.mjs:5` (`verifyBundle()`): `The bundle has stale preparation inputs, approvals, or database files.`
    - Both fail intentionally because `steam_pipeline/` inputs changed on this isolated branch while approved `web/releases/*` remains frozen pending audit.
- **Candidate-specific integrity check ([candidate-hashes.json](candidate-hashes.json)):** **PASS (`passed: true`)** — `PRAGMA quick_check = ok`, `0` foreign-key errors, `154,152` titles, `154,152` discovery titles, `58,037` requirement groups, `40` genre cards, `154,152` genre members, `0` `ram_fill` rows, `approvedReleasesUntouched: true`.
- **Playwright E2E (`desktop` + `mobile`):** `30 / 30` passed at `d666cb6`; zero files changed under `prototype/`, `runtime/`, or `web/` in this follow-up commit (`git diff --stat d666cb6 -- prototype/ runtime/ web/` is empty).
