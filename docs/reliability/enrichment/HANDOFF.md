# LowSpec External Data Enrichment — Audit Handoff

**Date:** 2026-12-19  
**Branch (deployment-disabled in `vercel.json`):** `enrichment/external-data-p0-p1`  
**Base commit:** `b5eac26` (conditionally accepted Phase 1+2 enrichment; approved production baseline `3d3d21e` / `origin/main` `14a945c` untouched)  
**Approved production database (`web/releases/*`):** **UNTOUCHED** (`git diff --exit-code 3d3d21e -- web/releases` exited `0`)  
**Isolated candidate database (`.dist/enrichment-candidate/catalogue.sqlite`):** `154,152` titles preserved (`58,294` requirement groups, `40` genre cards, `154,152` genre members, `1,271` catalogue classifications, `19` external provenance records)  
- Candidate `compatibility_sha256`: `59c52cc2057cae0964f416dc8d8dfc3cb515c21343e24ef21d545c97a951e609`  
- Candidate `catalogue.sqlite` SHA-256: `a93178bcad862c073227e8ae28ab88e98aa4d4e1df3bf78f633b04909dfbe4b3`  
- Secondary-source reconciliation: `0` `ram_fill:*` splices, `1` clean full `superset`, `13,839` conflicts preserved, `16` `external_fill_missing`, `3` `external_official_refresh`  
**Status:** **READY_FOR_INDEPENDENT_AUDIT** (no deployment, merge, or approved database replacement)

---

## 1. Catalogue Integrity & Confirmed Non-Game / DLC Exclusions

Evidence: [web/catalogue-classifications.json](../../../web/catalogue-classifications.json) · [build-catalogue-classifications.py](../../../scripts/reliability/build-catalogue-classifications.py)

All `154,152` records remain 100% searchable by title and AppID, while confirmed non-games, DLCs, redirects, advertising companions, and desktop utilities are stored in `catalogue_classifications` and excluded from standalone recommendation views (`best`, `actionable`, `tested`, `minimum`, `likely`, `borderline`) in [web/full-discovery.mjs](../../../web/full-discovery.mjs) when no title search is active (preserving approved `web/releases/` untouched when the table is absent).

- **Verified via official Steam `appdetails` API (`109` suspect P0+P1 AppIDs + `38` P2 no-requirements AppIDs) + deterministic pure non-game genre rules:** **`1,271` total classified exclusions** (`68` `dlc_or_redirect_alias`, `1` `advertising_or_companion`, `1,202` `software`):
  - **P0 (`7` exclusions; `232` standalone games):** `6` `dlc_or_redirect_alias` (`488821–488824` → `359550` *Rainbow Six Siege*, `659` → `620` *Portal 2*, `50100` → `8930` *Civ V*) + `1` `software` (`431960` *Wallpaper Engine*).
  - **P1 (`51` exclusions; `1,406` standalone games):** `43` `dlc_or_redirect_alias` (including `849163`, `849165`, `849168`, `849176` and 15 other *Shadow of the Tomb Raider* DLCs → `750920`; 4 *Train Simulator Classic* DLCs → `24010`; `10190` → `10180`; `202990`, `209170`, `209660`, `42710`, `388520`, `366842`, `2933620`, `2519060`, `201270`, `115300`, `35010`, etc.) + `1` `advertising_or_companion` (`476620`, `type: "advertising"`, `fullgame: 476600`) + `7` `software` (`629520` *Soundpad*, `365670` *Blender*, `1840` *Source Filmmaker*, `1366800` *Crosshair X*, `993090` *Lossless Scaling*, `431730` *Aseprite*, `384300` *CPUCores*).
  - **P2 (`43` exclusions; `5,449` standalone games):** `19` `dlc_or_redirect_alias` + `24` `software`.
  - **Long Tail (`1,170` exclusions):** `1,170` pure-software/video genre apps.
- **Hardcoded DLC assertion replaced:** [enrichment-metrics.mjs](../../../scripts/reliability/enrichment-metrics.mjs) validates `catalogue_classifications` directly against SQLite, confirms all 8 audit DLC examples (`488821–488824`, `849163`, `849165`, `849168`, `849176`) remain in `titles` and are excluded from recommendations, and separates sample exclusions dynamically (`10190` in `sample100-replay.json`).

---

## 2. External Data Acquisition, Scoped CPU Clock Fix & Reusable Patterns

Evidence: [EXTERNAL_SOURCES.md](EXTERNAL_SOURCES.md) · [web/external-requirements-supplement.json](../../../web/external-requirements-supplement.json) · [build-external-supplement.py](../../../scripts/reliability/build-external-supplement.py)

- **External sources evaluated & integrated (zero-cost, full field/record provenance, zero raw publisher prose in git):**
  - **Official Steam Store `appdetails` (`official-steam-appdetails-2026-12`):** `16` standalone games missing from Dec 2026 CSV (`2248760` *Car For Sale Simulator 2023* in P1 + `15` standalone P2 games) + `2` verified publisher requirement updates (`457140` *Oxygen Not Included* updated to 8 GB RAM; `108600` *Project Zomboid* updated to 4 GB VRAM).
  - **Official Publisher Support Pages (`official-publisher-support-2026-12`):** Wargaming Official Support (`eu.wargaming.net/support/en/products/wows/article/10288/`) for *World of Warships* (`552990`). Official pages/GOG/Epic for *Warframe*, *Fall Guys*, *Rocket League*, *War Thunder*, *The Sims 4*, *DOOM Eternal*, *Divinity: OS2*, *Skyrim*, and *Fallout: NV* were verified to publish the same generic specs — no requirements manufactured.
  - **Official Intel/AMD/NVIDIA Specifications (`prototype/performance/cpu.tsv`, `gpu.tsv`, `reference.v1.json`):** Added `8` verified CPUs (`a4-7300`, `celeron g1820`, `athlon ii x4 840`, `phenom ii x6 1055t`, `core 2 quad q9505`, `core 2 duo e8300`, `core 2 duo p8700`, `celeron 1037u`) and `1` unified-shader GPU (`radeon hd 3650`). Zero H4 errors, zero alias collisions.
  - **Non-integrated sources documented in [EXTERNAL_SOURCES.md](EXTERNAL_SOURCES.md):** Open GPU Benchmarks (`1.20.0.0`, no newer release), Hugging Face `pcgamebenchmarks` (duplicate Dec 1, 2026 snapshot), Notebookcheck (copyright/ToS), PCGamingWiki (CC BY-NC-SA non-commercial), Kaggle duplicates.
- **Scoped CPU clock distinction ([constraints.py](../../../steam_pipeline/constraints.py)):** Uses documented manufacturer `baseMHz` from `reference.v1.json`/`specifications.json` to separate descriptive SKU clocks (trailing `@ X.XX GHz` within `baseMHz + 100`, e.g. `Intel Core i5-7400 CPU @ 3.00GHz`) from mandatory clock thresholds (`Intel Core i5-750 @ 4.0 GHz or faster` → `{"model": "intel core i5-750", "clock_mhz": 4000}` → `below / insufficient_clock_mhz` on `i5-8250U`; leading clocks remain strictly preserved). Frozen `parse_primary` matches pinned `3d3d21e` with `0` mismatches.
- **Reusable P0/P1 GPU & CPU parser upgrades ([constraints.py](../../../steam_pipeline/constraints.py), [normalize.py](../../../steam_pipeline/normalize.py)):** EA vendor-labelled GPU fields (`Graphics card (AMD): ... Graphics card (NVIDIA): ...`), trailing mandatory API/Shader parentheses (`(Support of Vulkan 1.1 required)`, `(2GB VRAM with Shader Model 5.0)`), leading VRAM (`256 MB ATI HD2600 XT`), comma-VRAM (`GTX 650 Ti, 2 GB`), `VRAM X GB`, `(2 GB Memory Minimum)`, exact-SKU `series` (never matching `*00` wildcards like `GTX 700 series`), CJK delimiters (`、` / `或`), two-vendor splits, dxdiag CPU infix + `(N * MHz)`, leading resolution stripping (`1920×1080;`), and piped slash-lists.

---

## 3. Dual-Baseline Validation Across All Six Profiles (Standalone Games)

Reproducible command: `node --experimental-sqlite scripts/reliability/enrichment-metrics.mjs`  
Full matrices (both standalone games AND original full-catalogue denominators, all 36+ matrices balanced): [external-vs-production.json](external-vs-production.json) · [external-vs-b5eac26.json](external-vs-b5eac26.json).

### A. Candidate vs Approved Production Baseline (`3d3d21e` + `web/releases/catalogue.sqlite`)

| Cohort (Standalone / Excl) | Profile | Unk Before → After | U→Rec | U→Worth | U→EstBelow | U→HardBelow | Existing changed |
|---|---|---:|---:|---:|---:|---:|---|
| **P0 (232 / 7 excl)** | `xe16` | 102 → **51** (−50.0%) | +0 | **+28** | +24 | +1 | 6 (`est→b`: 3, `b→rec`: 1, `b→unk`: 1, `est→unk`: 1) |
| | `uhd8` | 93 → **48** (−48.4%) | +0 | **+13** | +32 | +1 | 4 (`below→est`: 2, `b→unk`: 1, `est→below`: 1) |
| | `hd4` | 56 → **36** (−35.7%) | +0 | **+7** | +14 | +2 | 7 (`below→est`: 3, `est→unk`: 2, `b→unk`: 1, `b→below`: 1) |
| | `n100` | 103 → **62** (−39.8%) | +0 | **+5** | +36 | +1 | 5 (`below→est`: 2, `b→unk`: 1, `b→est`: 1, `est→below`: 1) |
| | `vega8` | 93 → **51** (−45.2%) | +0 | **+24** | +19 | +1 | 5 (`est→b`: 2, `b→rec`: 1, `b→unk`: 1, `est→unk`: 1) |
| | `gt8` | 97 → **54** (−44.3%) | **+6** | **+22** | +14 | +3 | 12 (`est→below`: 4, `est→b`: 3, `b→rec`: 2, `b→unk`: 1, `est→unk`: 1, `below→est`: 1) |
| **P1 (1,406 / 51 excl)** | `xe16` | 698 → **550** (−21.2%) | **+4** | **+91** | +77 | +0 | 32 (`b→unk`: 13, `est→unk`: 11, `est→b`: 4, `b→rec`: 4) |
| | `uhd8` | 650 → **488** (−24.9%) | +2 | **+66** | +117 | +0 | 41 (`est→unk`: 13, `b→unk`: 10, `b→rec`: 6, `b→est`: 5, `est→below`: 4, `below→est`: 3) |
| | `hd4` | 458 → **376** (−17.9%) | +0 | **+44** | +53 | +4 | 42 (`below→est`: 12, `b→unk`: 11, `est→unk`: 7, `b→est`: 6, `est→below`: 4, `rec→b`: 1, `below→unk`: 1; **`below→b`: 0**) |
| | `n100` | 767 → **617** (−19.6%) | +0 | **+35** | +135 | +0 | 31 (`est→unk`: 13, `b→unk`: 7, `b→est`: 4, `est→below`: 4, `below→est`: 3) |
| | `vega8` | 675 → **510** (−24.4%) | +3 | **+125** | +60 | +0 | 29 (`b→unk`: 13, `est→unk`: 10, `b→rec`: 4, `b→est`: 1, `rec→b`: 1) |
| | `gt8` | 667 → **507** (−24.0%) | **+12** | **+121** | +49 | +5 | 49 (`b→unk`: 13, `b→rec`: 10, `est→unk`: 10, `est→b`: 4, `rec→b`: 4, `rec→unk`: 2, `est→below`: 2, `below→est`: 2, `below→unk`: 2) |
| **P2 (5,449 / 43 excl)** | `xe16` | 3,031 → **2,667** | +22 | **+233** | +171 | +1 | 87 |
| | `uhd8` | 2,888 → **2,398** | +16 | **+240** | +280 | +3 | 82 |
| | `hd4` | 2,335 → **2,028** | +5 | **+188** | +149 | +20 | 118 |
| | `n100` | 3,337 → **2,944** | +1 | **+129** | +314 | +3 | 76 |
| | `vega8` | 2,967 → **2,459** | +20 | **+380** | +160 | +1 | 84 |
| | `gt8` | 2,884 → **2,400** | **+49** | **+353** | +113 | +23 | 113 |

### B. Incremental Gains vs `b5eac26` (Standalone Games)

| Cohort | Profile | Unk `b5eac26` → Now | U→Rec | U→Worth | U→EstBelow | U→HardBelow | Existing changed |
|---|---|---:|---:|---:|---:|---:|---|
| **P0 (232)** | `xe16` | 72 → **51** | +0 | **+11** | +10 | +0 | **0** |
| | `uhd8` | 64 → **48** | +0 | **+4** | +12 | +0 | 1 (`below→est`: 1) |
| | `hd4` | 42 → **36** | +0 | +0 | +4 | +2 | 3 (`below→est`: 2, `est→below`: 1) |
| | `n100` | 77 → **62** | +0 | +1 | +14 | +0 | 1 (`below→est`: 1) |
| | `vega8` | 65 → **51** | +0 | **+7** | +7 | +0 | **0** |
| | `gt8` | 72 → **54** | +3 | **+7** | +7 | +1 | 2 (`b→rec`: 1, `est→below`: 1) |
| **P1 (1,406)** | `xe16` | 603 → **550** | +2 | **+24** | +32 | +0 | 7 (`b→unk`: 4, `b→rec`: 2, `est→unk`: 1) |
| | `uhd8` | 538 → **488** | +1 | **+8** | +45 | +0 | 8 (`b→unk`: 4, `b→rec`: 3, `below→est`: 1) |
| | `hd4` | 388 → **376** | +0 | **+3** | +14 | +1 | 17 (`below→est`: 9, `b→unk`: 3, `est→unk`: 2, `b→est`: 1, `est→below`: 1, `below→unk`: 1; `below→b`: 0) |
| | `n100` | 668 → **617** | +0 | **+5** | +49 | +0 | 4 (`b→unk`: 3, `below→est`: 1) |
| | `vega8` | 560 → **510** | +2 | **+25** | +28 | +0 | 8 (`b→unk`: 4, `b→rec`: 2, `est→unk`: 1, `b→est`: 1) |
| | `gt8` | 551 → **507** | +4 | **+23** | +22 | +0 | 7 (`b→unk`: 5, `b→rec`: 1, `below→est`: 1) |
| **P2 (5,449)** | `xe16` | 2,849 → **2,667** | +7 | **+105** | +80 | +0 | 11 (`b→unk`: 8, `est→unk`: 2, `est→b`: 1) |
| | `uhd8` | 2,573 → **2,398** | +6 | **+28** | +149 | +0 | 11 |
| | `hd4` | 2,112 → **2,028** | +0 | **+12** | +74 | +11 | 42 |
| | `n100` | 3,109 → **2,944** | +0 | **+14** | +158 | +0 | 9 |
| | `vega8` | 2,637 → **2,459** | +6 | **+97** | +83 | +0 | 12 |
| | `gt8` | 2,559 → **2,400** | +27 | **+85** | +48 | +11 | 22 |

- **Incremental recoveries vs `b5eac26` by source (`xe16` / `uhd8` / `hd4` / `n100` / `vega8` / `gt8`):**
  - `parser_and_scoped_rules`: P0 `19/13/5/13/11/15`, P1 `52/50/14/50/49/43`, P2 `176/165/83/157/169/154`.
  - `hardware_reference_and_capabilities` (`+8` CPUs, `+1` GPU): P1 `5/3/3/3/5/5`, P2 `8/8/4/6/8/8`.
  - `official-steam-appdetails-2026-12`: P0 `1/2/1/1/2/2` (*Oxygen Not Included* updated to 8 GB RAM + *Project Zomboid* updated to 4 GB VRAM), P1 `1/1/1/1/1/1` (*Car For Sale Simulator 2023*), P2 `8/10/10/9/9/9`.
  - `official-publisher-support-2026-12`: P0 `1/1/0/1/1/1` (*World of Warships*).
- **Lost recommendations vs `b5eac26`:** **`0`** lost `recommended` titles across ALL 6 profiles in P0, P1, and P2! In P0: **`0`** `borderline->unknown` on `xe16`/`uhd8`/`vega8`/`gt8`/`n100`/`hd4`. In P1: only `4` `borderline->unknown` on `xe16`/`uhd8` (`201790` *Orcs Must Die! 2*, `270150` *RUNNING WITH RIFLES*, `362680` *Fran Bow*, `527230` *For The King* — conservative tightening on unparsed clauses).
- **Most popular newly actionable standalone titles vs `b5eac26`:** **P0 (`+11`, `34` total vs prod):** *Grand Theft Auto V Legacy* (1,990,556), *Sid Meier's Civilization VI* (278,374), *Human Fall Flat* (213,640), *Sid Meier's Civilization V* (204,265), *Z1 Battle Royale* (204,013), *World of Warships* (162,567 — Wargaming Support), *DARK SOULS: REMASTERED* (129,299), *Oxygen Not Included* (128,390 — live Steam), *Outlast* (125,678), *MiSide* (111,087). **P1 (`+31`, `154` total vs prod):** *Battlefield 4*, *Gang Beasts*, *BioShock Remastered*, *CoD: MW2 (2009)*, *Saints Row IV*, *Dirty Bomb*, *Shadow Tactics*, *Pathfinder: Kingmaker*, *Creativerse*, *GWENT*, *Car For Sale Simulator 2023*. **P2 (`+125`, `449` total vs prod).**

---

## 4. Updated 100-AppID Sample Replay (`i5-1240P, Iris Xe 80 EU, 16 GiB`)

Evidence: [sample100-replay.json](sample100-replay.json) (zero restricted publisher text)

- **`100 / 100` evaluated**, **`0` missing** (`missingAppIds: []`).
- **Catalogue exclusions separated via `catalogue_classifications`:** **`1`** (`10190`, `dlc_or_redirect_alias` → `10180`).
- **Standalone evaluated (`99`, all `unknown` in approved baseline):**
  - `unknown → recommended`: **`0`**
  - `unknown → borderline` (Worth Trying): **`5`** (`570` *Dota 2*, `271590` *GTA V Legacy*, `945360` *Among Us*, `1113000` *Persona 4 Golden*, `630` *Alien Swarm*)
  - `unknown → estimated` (Estimated Below): **`13`** (`252490`, `1086940`, `1938090`, `252950`, `1966720`, `815370`, `1888160`, `485510`, `2679460`, `1940340`, `738520`, `1233570`, `2163330`)
  - `unknown → below`: **`0`**
  - `unknown → unknown`: **`81`** (up from `13` recoveries in `b5eac26` to **`18`** standalone recoveries!)

---

## 5. Remaining Unresolved Root Causes (`xe16` Standalone)

- **P0 (`51` remaining):** `incomplete:uncertain` (`18`, partial-evidence / generic-spec games like *CS2*, *L4D2*, *War Thunder*, *Warframe*, *Unturned*, *Fall Guys*, *Project Zomboid*, *Vampire Survivors*, *The Sims 4*), `gpu:unresolved_alternative` (`17`, vague/generation-only GPU specs like *Raft* `GTX 700 series`, *Fallout: NV* `GeForce 6 series`, *Skyrim* `DX 9.0c 512MB`, *Binding of Isaac* `Discreet video card`), `cpu:unbounded_cpu_family` (`4`, *No Man's Sky* `Core i3`, *Balatro* `Core i3`, *Crab Game* `Core i3 2.00 GHz`), `cpu:unassessed_clock_threshold` (`3`, *DOOM Eternal*, *Content Warning*, *Tale of Immortal*).
- **P1 (`550` remaining):** `gpu:unresolved_alternative` (`191`), `incomplete:uncertain` (`136`), `cpu:unbounded_cpu_family` (`38`), `cpu:unresolved_alternative` (`36`), `cpu+gpu unresolved` (`32`), `cpu:unassessed_clock_threshold` (`29`).

---

## 6. Verification & Integrity Summary

- `python prototype/performance/build.py --check`: **PASS (exit 0)**
- `python scripts/reliability/verify-frozen-comparator.py`: **PASS** (`5/5` controls + `1,608/1,608` P0+P1 texts, `0` mismatches vs pinned `3d3d21e`)
- `python -m unittest discover -s tests`: **76 / 76 passed**
- `node --experimental-sqlite --test tests/*.test.mjs`: **91 / 93 passed** (including all synthetic controls, trailing-clock control `"Intel Core i5-750 @ 4.0 GHz or faster"`, and `catalogue_classifications` standalone-recommendation exclusion + title-search preservation)
  - **Two expected release-guard failures (reported separately, NOT bypassed):** `tests/g1a-cases.test.mjs:47` and `tests/g5a-quality-gate.test.mjs:5` (`verifyBundle()` confirms modified `steam_pipeline/` inputs have not been promoted onto frozen `web/releases/`).
- **Candidate integrity & provenance check ([candidate-hashes.json](candidate-hashes.json)):** **PASS (`passed: true`)**.
