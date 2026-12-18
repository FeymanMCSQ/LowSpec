# Post-MVP Popular-Game Enrichment — Phase 1 & Phase 2 Handoff

**Date:** 2026-12-18  
**Branch (deployment-disabled in `vercel.json`):** `enrichment/popular-games-p0-p1`  
**Base commit:** `3d3d21e4f436795796eb9e4536eb5196911fde42` (G5B verified)  
**Approved production database (`web/releases/*`):** **UNTOUCHED** (`921589ebd591759d3b42c295`, bundle `eeeb7a5144e99a2ad43e6c6f1086605fcc70a0df09cae99436d02ea033264166`)  
**Isolated candidate database (`.dist/enrichment-candidate/catalogue.sqlite`):** `154,152` titles preserved (`57,891` requirement groups)  
- Candidate `compatibility_sha256`: `f129c283f322b34bf8132ec1acbeb6966eece08d5c4486a6c4340fd5ddf6ad5a`  
- Candidate `catalogue.sqlite` SHA-256: `67e6d1677e326fc5cd403e9a996cec3f33ad83cdcf05ddc59d71be51edef47a4`  
- Secondary-source reconciliation: `166` clean missing-RAM fills (`ram_fill:*`), `2` full supersets  
**Status:** **READY_FOR_INDEPENDENT_AUDIT** (no production deployment or approved DB replacement)

---

## 1. Audit reconciliation & production G2a parser status

Evidence: [reconciliation.json](reconciliation.json)

### Production database G2a parser status
Comparing `web/releases/catalogue.sqlite` (`154,152` titles: `126,572` with requirements + `27,580` with no requirements row) against fresh runs of `steam_pipeline.reparse_requirements`:
- **vs `--legacy-primary`:** `125,088` identical, `1,484` differing on requirements (the documented G2a historical rebuild discrepancy); within `P0 + P1` (`1,650` with requirements), `1,596` identical and `54` differing.
- **vs full G2a (`scoped=True` + `reconcile.py`):** `117,131` identical, **`9,441` differing** across all `126,572` titles with requirements; within `P0 + P1`, `1,313` identical and **`337` differing**.
- **Conclusion:** Production `web/releases/catalogue.sqlite` was built with the pre-G2a `--legacy-primary` path, not full G2a.

### Mathematically reconciled sole-blocker vs multi-blocker counts (`P0 + P1 = 1,696`)
Every table sums exactly (`sole + multi = total_unknown`):
- **Iris Xe 80 EU (`xe16`):** `856 = 396 sole + 460 multi` (`parser_gpu: 107`, `ambiguous_cpu: 89`, `missing_row: 46`, `ambiguous_gpu: 37`, `missing_gpu: 31`, `missing_hw_ref_gpu: 22`, `missing_hw_ref_cpu: 22`, `parser_cpu: 18`, `conservative_threshold_or_extra: 15`, `missing_cpu: 5`, `missing_capability: 4`).
- **UHD 620 (`uhd8`):** `799 = 340 sole + 459 multi` (`parser_gpu: 98`, `missing_row: 46`, `ambiguous_cpu: 46`, `ambiguous_gpu: 37`, `missing_gpu: 31`, `missing_hw_ref_gpu: 25`, `missing_capability: 24`, `conservative_threshold_or_extra: 14`, `missing_hw_ref_cpu: 13`, `parser_cpu: 5`, `missing_cpu: 1`).
- **HD 4000 (`hd4`):** `568 = 228 sole + 340 multi` (`parser_gpu: 47`, `missing_row: 46`, `ambiguous_cpu: 27`, `missing_gpu: 26`, `ambiguous_gpu: 26`, `missing_capability: 18`, `missing_hw_ref_gpu: 17`, `missing_hw_ref_cpu: 10`, `conservative_threshold_or_extra: 8`, `parser_ram: 1`, `missing_cpu: 1`, `parser_cpu: 1`).
- **Exact union `[xe16, uhd8, hd4]`:** `932 = 431 sole + 501 multi` (`parser_gpu: 110`, `ambiguous_cpu: 96`, `missing_row: 46`, `ambiguous_gpu: 34`, `missing_gpu: 31`, `missing_hw_ref_gpu: 28`, `missing_capability: 24`, `missing_hw_ref_cpu: 20`, `parser_cpu: 19`, `conservative_threshold_or_extra: 18`, `missing_cpu: 5`). *(Prior `405` figure had evaluated `xe16`-first with top-22 truncation; `431` is the exact full union.)*

---

## 2. Deterministic improvements implemented

### Phase 1 — Per-model GPU API capabilities & required-model hardware references
- **Per-model documented OpenGL & Vulkan ceilings** ([model.mjs](../../../prototype/performance/model.mjs), [assessment.mjs](../../../prototype/performance/assessment.mjs), [evidence.mjs](../../../prototype/public/evidence.mjs)): Backed by official Intel, AMD, and NVIDIA Windows API-support documentation (`HD 4000 / Gen7 = OpenGL 4.0, no Vulkan`; `UHD 620 / Gen9.5 = OpenGL 4.6, Vulkan 1.3`; `Iris Xe / Xe-LP = OpenGL 4.6, Vulkan 1.3`, etc.). Strictly enforces **mandatory incompatibility** (`insufficient_opengl` / `unsupported_vulkan` → `below`) whenever a game requires a version above the GPU's documented Windows ceiling (e.g. OpenGL 4.5 or Vulkan on HD 4000).
- **Targeted required-model hardware reference expansion** ([gpu.tsv](../../../prototype/performance/gpu.tsv), [cpu.tsv](../../../prototype/performance/cpu.tsv), [build.py](../../../prototype/performance/build.py), [reference.v1.json](../../../prototype/performance/reference.v1.json)): Added **12 truly new GPUs** (`arc a580`, `arc a310`, `uhd graphics 730`, `gt 420`, `geforce 8800 gts` G80/G92, `radeon hd 3850`, `hd 2600 pro`, `hd 2900 xt`, `hd 4870`, `hd 4830`, `hd 6950`, `hd 6970`), `radeon hd 2600` retail family (`pro` + `xt`), 5 legacy requirement-side aliases in `model.mjs` (`nvidia gt 8800/9600/9800/8600` and `gts 8800` → canonical `geforce ... gt/gts` without polluting the user GPU selector), and **34 truly new CPUs** (`phenom x3 8750`, `i3-2100t`, `core 2 duo e8200`, `i3-6300`, `fx-8370`, `i7-6800k`, `phenom ii x6 1100t`, `i3-2105`, `athlon x4 880k`, `i3-2130`, `i3-3250`, `i3-4150`, `phenom x4 9850`, `phenom ii x4 960t`, etc.). Zero existing `reference.v1.json` models overwritten; `0` H4 invalid bounds across all `59,432` like-architecture/like-mobile CPU pairs; `0` new alias collisions.

### Phase 2 — Deterministic parser upgrades & source-backed RAM recovery
- **Deterministic normalization & clause parsing** ([normalize.py](../../../steam_pipeline/normalize.py), [constraints.py](../../../steam_pipeline/constraints.py)):
  - Unambiguous brand/spacing normalization (`GForce` → `GeForce`, `Nividia` → `NVIDIA`, `Radoen` → `Radeon`, `AMD/ATI HD xxxx` → `AMD Radeon HD xxxx`, `GTX 1050Ti` → `GTX 1050 Ti`, `Ryzen3` → `Ryzen 3`, `i3 – 10100` → `i3-10100`, `NVIDIA GeForce 760` → `GTX 760`, `8800/9600/9800 GT` → `GeForce ... GT`).
  - Inline VRAM wrappers (`(4GB VRAM)`, `(VRAM 6GB)`, `@ 1GB`, trailing `, with a minimum of 4GB of VRAM`) and `DX11 Compatible GeForce GTX 460 1GB` VRAM preservation.
  - Inline CPU wrappers (`4 hardware CPU threads - Intel Core i5 750`, `(4 CPUs)`, `(2 cores, 4 threads)`, `Processor (AMD): ... Processor (Intel): ...`) while preserving explicit core/thread minimums.
  - Pipe `|` and semicolon `;` alternative handling + cross-field transfer of `; Shader Model N` from CPU to GPU (preserving the mandatory Shader Model check) + inline `Video:` splitting when GPU field is absent + mixed comma+`or` model lists.
  - Conservative modern-Windows RAM wrappers (`(64-bit)`, `(X GB recommended)`, `2 GB GB RAM`, XP-vs-Vista/Win7 pairs strictly taking the higher Vista/Win7+ minimum; conditional integrated-GPU RAM stays `None`).
- **Source-backed missing-RAM fill** ([reconcile.py](../../../steam_pipeline/reconcile.py)): `missing_ram_fill()` adopts an unambiguous secondary `ram_mib` ONLY when primary genuinely omitted RAM (not conditional, not unparsed, zero secondary conflict), logging `ram_fill:<source>` provenance in `requirement_resolution` (`166` clean fills across the 154,152-title candidate).

---

## 3. Before & after transition matrices across all 6 profiles

Evidence: [phase1-metrics.json](phase1-metrics.json) · [phase2-metrics.json](phase2-metrics.json)

### Phase 1 alone (Hardware capabilities + required-model refs on approved DB)

| Cohort | Profile | Unk Before → After | U→Rec | U→Worth | U→EstBelow | U→HardBelow | Existing changed |
|---|---|---:|---:|---:|---:|---:|---:|
| **P0 (239)** | `xe16` (Iris Xe 80 EU) | 108 → **97** | +0 | +8 | +3 | +0 | **0** |
| | `uhd8` (UHD 620) | 99 → **87** | +0 | +5 | +7 | +0 | 1 (`borderline→est`: 1) |
| | `hd4` (HD 4000) | 62 → **53** | +0 | +5 | +4 | +0 | 1 (`borderline→est`: 1) |
| | `n100` (UHD 24EU) | 109 → **98** | +0 | +3 | +8 | +0 | 1 (`borderline→est`: 1) |
| | `vega8` (Radeon Vega 8) | 99 → **88** | +0 | +10 | +1 | +0 | **0** |
| | `gt8` (GT 1030 GDDR5) | 103 → **92** | +2 | +7 | +2 | +0 | **0** |
| **P1 (1,457)** | `xe16` | 748 → **707** | +2 | +27 | +12 | +0 | **0** |
| | `uhd8` | 700 → **641** | +1 | +34 | +24 | +0 | 8 (`b→rec`: 2, `b→est`: 6) |
| | `hd4` | 506 → **456** | +0 | +31 | +18 | +1 | 7 (`b→est`: 6, `est→below`: 1) |
| | `n100` | 817 → **761** | +0 | +28 | +28 | +0 | 4 (`b→est`: 4) |
| | `vega8` | 725 → **662** | +1 | +56 | +6 | +0 | **0** |
| | `gt8` | 717 → **656** | +8 | +46 | +7 | +0 | 6 (`b→rec`: 6) |
| **P2 (5,492)** | `xe16` | 3,070 → **3,017** | +7 | +38 | +8 | +0 | 1 (`b→rec`: 1) |
| | `uhd8` | 2,928 → **2,742** | +4 | +148 | +34 | +0 | 13 (`b→est`: 11, `b→rec`: 2) |
| | `hd4` | 2,374 → **2,201** | +0 | +138 | +34 | +1 | 10 (`b→est`: 9, `b→rec`: 1) |
| | `n100` | 3,378 → **3,249** | +0 | +102 | +34 | +0 | 19 (`b→est`: 10, `est→unk`: 7, `b→rec`: 1, `est→b`: 1) |
| | `vega8` | 3,006 → **2,810** | +7 | +186 | +4 | +0 | 4 (`b→rec`: 3, `est→unk`: 1) |
| | `gt8` | 2,924 → **2,734** | +16 | +171 | +3 | +0 | 12 (`b→rec`: 11, `est→b`: 1) |

### Phase 1 + Phase 2 combined (Hardware capabilities + refs + Phase 2 parser & candidate DB)

| Cohort | Profile | Unk Before → After | U→Rec | U→Worth | U→EstBelow | U→HardBelow | Existing changed |
|---|---|---:|---:|---:|---:|---:|---|
| **P0 (239)** | `xe16` (Iris Xe 80 EU) | 108 → **78** (−27.8%) | +0 | **+17** | **+14** | +1 | 6 (`est→b`: 3, `b→rec`: 1, `est→unk`: 1, `b→unk`: 1) |
| | `uhd8` (UHD 620) | 99 → **70** (−29.3%) | +0 | **+9** | **+21** | +1 | 5 (`est→below`: 1, `est→unk`: 1, `below→est`: 2, `b→unk`: 1) |
| | `hd4` (HD 4000) | 62 → **48** (−22.6%) | +0 | **+7** | **+10** | +0 | 6 (`b→est`: 1, `below→est`: 2, `est→unk`: 2, `b→unk`: 1) |
| | `n100` (UHD 24EU) | 109 → **83** (−23.9%) | +0 | **+4** | **+22** | +1 | 5 (`est→below`: 1, `b→est`: 1, `below→est`: 2, `b→unk`: 1) |
| | `vega8` (Radeon Vega 8) | 99 → **71** (−28.3%) | +0 | **+17** | **+12** | +1 | 5 (`b→rec`: 1, `est→b`: 2, `est→unk`: 1, `b→unk`: 1) |
| | `gt8` (GT 1030 GDDR5) | 103 → **78** (−24.3%) | **+3** | **+17** | **+8** | +2 | 12 (`est→below`: 3, `est→b`: 3, `b→rec`: 1, `b→unk`: 3, `est→unk`: 1, `below→unk`: 1) |
| **P1 (1,457)** | `xe16` | 748 → **655** (−12.4%) | +2 | **+69** | **+46** | +0 | 30 (`b→unk`: 10, `est→unk`: 14, `est→b`: 4, `b→rec`: 2) |
| | `uhd8` | 700 → **591** (−15.6%) | +1 | **+59** | **+74** | +0 | 39 (`b→unk`: 7, `est→unk`: 17, `b→est`: 5, `est→below`: 4, `b→rec`: 3, `below→est`: 2, `below→unk`: 1) |
| | `hd4` | 506 → **442** (−12.6%) | +0 | **+42** | **+41** | +3 | 41 (`b→unk`: 9, `est→unk`: 7, `below→est`: 7, `below→unk`: 6, `b→est`: 5, `est→below`: 4, `below→b`: 2, `rec→b`: 1) |
| | `n100` | 817 → **721** (−11.8%) | +0 | **+30** | **+88** | +0 | 32 (`est→unk`: 17, `b→unk`: 4, `b→est`: 4, `est→below`: 4, `below→est`: 2, `below→unk`: 1) |
| | `vega8` | 725 → **611** (−15.7%) | +1 | **+103** | **+32** | +0 | 26 (`est→unk`: 12, `b→unk`: 10, `b→rec`: 2, `rec→b`: 1, `b→est`: 1) |
| | `gt8` | 717 → **602** (−16.0%) | **+8** | **+100** | **+28** | +5 | 47 (`b→unk`: 12, `est→unk`: 11, `b→rec`: 9, `rec→b`: 5, `est→b`: 4, `below→unk`: 2, `est→below`: 2, `rec→unk`: 1, `below→est`: 1) |
| **P2 (5,492)** | `xe16` | 3,070 → **2,915** | +15 | **+130** | **+92** | +1 | 106 (`b→unk`: 48, `est→unk`: 35, `b→rec`: 7, `est→b`: 6, `rec→b`: 6, `b→est`: 4) |
| | `uhd8` | 2,928 → **2,639** | +10 | **+214** | **+133** | +3 | 105 (`est→unk`: 46, `b→unk`: 25, `b→est`: 14, `b→rec`: 6, `est→below`: 6, `rec→b`: 4, `below→est`: 2, `est→b`: 1, `rec→est`: 1) |
| | `hd4` | 2,374 → **2,171** | +5 | **+180** | **+81** | +9 | 119 (`est→unk`: 34, `b→unk`: 20, `below→unk`: 17, `b→est`: 13, `est→below`: 13, `below→est`: 12, `rec→b`: 5, `b→rec`: 3, `rec→est`: 1, `rec→unk`: 1) |
| | `n100` | 3,378 → **3,180** | +1 | **+114** | **+155** | +3 | 99 (`est→unk`: 60, `b→unk`: 15, `b→est`: 14, `est→below`: 6, `below→est`: 2, `b→rec`: 1, `est→b`: 1) |
| | `vega8` | 3,006 → **2,709** | +14 | **+285** | **+76** | +1 | 109 (`b→unk`: 40, `est→unk`: 39, `b→rec`: 12, `est→b`: 6, `b→est`: 6, `rec→b`: 5, `est→below`: 1) |
| | `gt8` | 2,924 → **2,606** | **+23** | **+274** | **+64** | +12 | 103 (`b→unk`: 35, `b→rec`: 27, `est→unk`: 15, `rec→b`: 9, `est→b`: 6, `est→below`: 5, `below→unk`: 3, `rec→unk`: 2, `b→est`: 1) |

### Audit of existing verdict changes (P0 transparency)
- **Stricter mandatory enforcement (`estimated → below`):** *The Witcher 3* (`292030`), *Baldur's Gate 3* (`1086940`), and *Hunt: Showdown 1896* (`594650`) on `gt8` (2 GB VRAM) now catch their parsed `4 GB VRAM` minimum; *NEEDY STREAMER OVERLOAD* (`1451940`, P1) on `hd4` catches `OpenGL 4.5 > 4.0`.
- **Stricter G2a clause scoping (`borderline/estimated → unknown`):** *SCP: Secret Laboratory* (`700330`), *BioShock Infinite* (`8870`), *Human Fall Flat* (`477160`), and *Age of Empires IV* (`1466860`, mandatory `AVX` on pipe) move to `unknown` because full G2a (`scoped=True`) preserves mandatory/conditional clauses that `--legacy-primary` had silently discarded.
- **Cleaner multi-branch parsing (`estimated → borderline` / `borderline → recommended`):** *Dead by Daylight* (`381210`) now parses both `GTX 460 1GB` and `AMD HD 6850 1GB`; *Don't Starve Together* (`322330`), *Arma 3* (`107410`), and *Elite Dangerous* (`359320`) resolve cleaner alternatives.

---

## 4. Most popular newly actionable games (any of the 6 profiles)

- **P0 (`23` unique newly actionable games):**
  - **Dota 2** (`570`, 2,844,911 reviews) — `borderline` on all 6 profiles
  - **Among Us** (`945360`, 700,785) — `recommended` on `gt8`, `borderline` on `xe16`/`uhd8`/`vega8`
  - **Geometry Dash** (`322170`, 429,921) — `borderline` on `uhd8`/`hd4`/`vega8`/`gt8`
  - **Bloons TD 6** (`960090`, 353,960) — `borderline` on `uhd8`/`hd4`/`n100`/`vega8`/`gt8`
  - **Paladins** (`444090`, 346,404) — `borderline` on `xe16`/`vega8`/`gt8`
  - **Hearts of Iron IV** (`394360`, 342,150) — `borderline` on `xe16`/`vega8`/`gt8`
  - **Borderlands 2** (`49520`, 295,218) — `recommended` on `gt8`
  - **Cities: Skylines** (`255710`, 275,770) — `borderline` on `xe16`/`gt8`
  - **Factorio** (`427520`, 215,209) — `recommended` on `gt8`, `borderline` on `xe16`/`vega8`
- **P1 (`126` unique newly actionable games):** *Brotato* (97,801), *Dota Underlords* (90,894), *Middle-earth: Shadow of Mordor* (90,715), *Firewatch* (90,438), *OMORI* (80,237), *Persona 4 Golden* (78,346), *FTL: Faster Than Light* (75,052), *Papers, Please* (74,187), *Katana ZERO* (71,069), *Broforce* (58,880), *Mafia II Classic* (54,997), *Resident Evil 6* (54,720).
- **P2 (`329` unique newly actionable games):** *Injustice: Gods Among Us* (9,917), *Kingdom Rush Vengeance* (9,793), *LEGO City Undercover* (9,672), *Elsword* (9,573), *Walking Simulator* (9,394), *Stronghold Kingdoms* (9,341), *Heroes of Hammerwatch* (9,184), *SAS: Zombie Assault 4* (9,112).

---

## 5. Verification, test status & candidate reproduction

- **Approved database untouched:** `git diff --exit-code 3d3d21e -- web/releases` exited `0`.
- **Python tests (`python -m unittest discover -s tests`):** **68 / 68 passed** (including new [test_enrichment_parser.py](../../../tests/test_enrichment_parser.py)).
- **Node tests (`node --experimental-sqlite --test tests/*.test.mjs`):** **89 / 91 passed** (including new [enrichment-phase1.test.mjs](../../../tests/enrichment-phase1.test.mjs), `g1a-hardware`, `g1b-model`, `g2b-prediction`, `g3-discovery`, `g4-workflow`). The **only 2 failures** (`g1a-cases.test.mjs:47` and `g5a-quality-gate.test.mjs:5`) are intentional `verifyBundle()` preparation-digest guard failures confirming that modified `steam_pipeline/` inputs have NOT been promoted onto the frozen approved `web/releases/` manifest prior to audit approval.
- **Playwright E2E (`npx playwright test`):** **30 / 30 passed** (desktop + mobile).
- **Candidate DB reproduction:**
  ```powershell
  python -m steam_pipeline.reparse_requirements dist\921589ebd591759d3b42c295 .dist\enrichment-candidate\requirements.sqlite
  python -m prototype.prepare_metadata --snapshot dist\921589ebd591759d3b42c295 --enrich data\discovery\921589ebd591759d3b42c295.sqlite --output .dist\enrichment-candidate\metadata.sqlite
  python -m web.export_catalogue .dist\enrichment-candidate\catalogue.sqlite --snapshot dist\921589ebd591759d3b42c295 --requirements-db .dist\enrichment-candidate\requirements.sqlite --metadata .dist\enrichment-candidate\metadata.sqlite
  python -m web.genre_index .dist\enrichment-candidate\catalogue.sqlite --metadata .dist\enrichment-candidate\metadata.sqlite
  ```
