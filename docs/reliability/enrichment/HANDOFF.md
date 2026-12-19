# LowSpec External Data Enrichment — Audit Handoff

**Date:** 2026-12-19  
**Branch (deployment-disabled in `vercel.json`):** `enrichment/external-data-p0-p1`  
**Base commits compared:**
- Approved production baseline: `3d3d21e` (`web/releases/catalogue.sqlite`; `origin/main` at `14a945c` untouched)
- Prior accepted Phase 1+2 candidate: `b5eac26`
- Prior external-enrichment audit revision: `0dfdac4`
**Approved production database (`web/releases/*`):** **UNTOUCHED** (`git diff --exit-code 3d3d21e -- web/releases` exited `0`)  
**Isolated candidate database (`.dist/enrichment-candidate/catalogue.sqlite`):** `154,152` titles preserved (`58,389` requirement groups, `40` genre cards, `154,152` genre members, `1,271` catalogue classifications, `19` external provenance records, **`19 / 19` external supplements applied**)
- Candidate `compatibility_sha256`: `05072233397d35d08fc5b09d3acaa9df4524279637599e9d72e86e656b506abc`
- Candidate `catalogue.sqlite` SHA-256: `8e128aeadcd519b77840e9751cf595bca023c38fa72c89fb03ce280bb28d02bb`
- Secondary-source reconciliation: `0` `ram_fill:*` splices, `1` clean full `superset`, `13,849` conflicts preserved, `16` `external_fill_missing`, `3` `external_official_refresh`
**Status:** **READY_FOR_INDEPENDENT_REVIEW** (no deployment, merge, or approved database replacement)

---

## 0. Bounded Re-Audit Corrections (`0dfdac4` → Current Candidate)

All four findings from the independent audit of `0dfdac4` are corrected and regression-tested:

1. **GPU pipe handling & branch-scoped VRAM regressions ([constraints.py](../../../steam_pipeline/constraints.py)):**
   - **Pipe handling:** Pure mandatory GPU API/shader/feature arms (`Vulkan`, `Vulkan 1.2`, `OpenGL 4.5`, `Shader Model`) conjoin onto every valid GPU model (`Intel HD 4000 | Vulkan required` → `below / unsupported_vulkan` on HD 4000), while unrepresentable mandatory wording (`Intel HD 4000 | dedicated GPU required`) abstains (`unknown`). True hardware alternative lists (including double-pipe `||` in `847370`) continue to parse. VRAM-only pipes (`6 GB VRAM | GTX 660`) remain unresolved per existing `tests/test_requirements.py`.
   - **Common tail & branch-scoped VRAM:** Global `common_tail` VRAM now requires an explicit comma (`, with ...`) so bare-space `with <VRAM>` stays scoped to its own GPU branch. Both orders of `Intel HD 4000 or GTX 660 with 2 GB dedicated VRAM` yield `borderline` on HD 4000; both orders of `GTX 460 with 1 GB VRAM or GTX 660 with 2 GB VRAM` preserve `1024` and `2048` MiB without overwriting; comma-separated global minima (`GTX 1060 (6GB VRAM) or RTX 3080, with a minimum of 4GB of VRAM`, both orders) remain effective. Trailing parenthesized mandatory API constraints (`(Vulkan support required)`) are extracted before slash-splitting, and `or equivalent ... with VRAM` / `AMD or NVIDIA Card` / `or better with` clauses no longer create spurious bypass branches or mid-phrase splits.
   - **Actual P0/P1 records changed vs `0dfdac4` (separate from synthetic tests; full per-AppID table in [external-vs-0dfdac4.json](external-vs-0dfdac4.json)):** `34` P0/P1 records changed parsed GPU fields (`4` P0, `30` P1), of which `18` changed at least one profile verdict:
     - **Dedicated-memory enforcement (`4` P1 + `1` P0):** `108600` (*Project Zomboid*, P0), `4920` (*Natural Selection 2*), `707030` (*POSTAL 4*), `1147550` (*Not For Broadcast*) now enforce `below / requires_dedicated_video_memory` on shared-only `xe16`/`uhd8`/`n100`/`vega8` (`872670` *SCP: 5K* also preserves `dedicated_memory: true`).
     - **Vulkan enforcement:** `489630` (*Warhammer 40K: Gladius*) now enforces `below / unsupported_vulkan` on `hd4` (`estimated→below`); `392160` (*X4: Foundations*) conjoins `vulkan: true` onto `nvidia gtx 780` (`hd4`: `estimated→unknown` due to unparsed AMD alternative).
     - **Branch-scoped VRAM / `gpu_vram_condition` / `or equivalent` corrections:** `1222140` (*Detroit: Become Human*, `gt8`: `below→estimated`), `1262580` (*NFS Payback*, `uhd8`/`n100`: `unknown→estimated`, `vega8`: `estimated→borderline`), `1262540` (*NFS*), `268050`, `285190`, `1672970` (`uhd8`/`n100`: `unknown→estimated`), `24010` (*Train Simulator Classic*, `xe16`/`uhd8`/`hd4`/`n100`/`vega8`: `unknown→estimated`), `201790` (*Orcs Must Die! 2*, `unknown→borderline` on 5 profiles), `307690` (`n100`: `estimated→borderline`), `489520` (`gt8`: `borderline→recommended`), `445220` (`vega8`/`gt8`: `borderline→unknown`), `253430` (*CastleMiner Z*, `xe16`/`uhd8`/`vega8`: `recommended→borderline`, `n100`: `estimated→unknown`).
     - **No verdict change (`16` AppIDs):** `552990` (*World of Warships*, audio DX11 removed), `813780`, `383870`, `209000`, `1703340`, `413410`, `368500`, `736220`, `33930`, `826630`, `320300`, `462780`, `847370`, `362490`, `362960`, `872670`.
2. **External evidence & builder CLI inputs ([web/external-requirements-supplement.json](../../../web/external-requirements-supplement.json), [build-external-supplement.py](../../../scripts/reliability/build-external-supplement.py), [build-catalogue-classifications.py](../../../scripts/reliability/build-catalogue-classifications.py)):**
   - **Project Zomboid (`108600`):** Preserves `vram_mib: 4096`, `dedicated_memory: true`, `opengl: "2.1"`, and `unparsed: true` (retaining GLSL 1.2). On shared-only `i5-1240P + Iris Xe 80 EU + 16 GiB`, produces `below / requires_dedicated_video_memory`.
   - **World of Warships (`552990`):** Removed unsupported `"runtime_api": "11"` (listed only in Wargaming's audio-card row); retained verified CPU, GPU, 2 GiB VRAM, and 6 GiB RAM.
   - **All 19 supplement rows audited & rebuilt** from local snapshots; `366440` (*Savage Resurrection*) also re-parsed conservatively with `gpu_vram_condition: true`. Hardcoded local scratch paths in both builders replaced with required CLI arguments (`--live-top50`/`--live-p2` and `--p01-audit`/`--p2-audit`) and documented in [EXTERNAL_SOURCES.md](EXTERNAL_SOURCES.md). All source IDs, URLs, and retrieval dates preserved.
3. **Non-game exclusions enforced during title & numeric AppID searches ([web/full-discovery.mjs](../../../web/full-discovery.mjs)):**
   - Removed `&& !hasTitle` so `catalogue_classifications` exclusions apply to recommendation views (`best`, `actionable`, `tested`, `minimum`, `likely`, `borderline`), their counts, and CSV/JSON exports even during title and numeric AppID searches, while keeping `All games` (`view: "all"`) and the `154,152`-title catalogue intact. Verified on both *Wallpaper Engine* (`431960`) and fixture DLC (`488821`) by title and numeric AppID across `best`, `borderline`, `all`, and `worker.fetch` CSV/JSON exports.
4. **Honest attribution & three-baseline evidence ([enrichment-metrics.mjs](../../../scripts/reliability/enrichment-metrics.mjs)):**
   - Renamed source breakdown to `ruleBasedSourceAttribution` with explicit methodology text noting it is rule-based attribution (not an ablation study).
   - Verified `19 / 19` external supplements actually applied in both `titles.source_id` and `external_provenance` ([candidate-hashes.json](candidate-hashes.json)).
   - Added `external-vs-0dfdac4.json` alongside `external-vs-production.json` and `external-vs-b5eac26.json`, explicitly distinguishing `unknownToPositive`, `unknownToNegative`, and `lostPositives`.

---

## 1. Catalogue Integrity & Confirmed Non-Game / DLC Exclusions

Evidence: [web/catalogue-classifications.json](../../../web/catalogue-classifications.json) · [build-catalogue-classifications.py](../../../scripts/reliability/build-catalogue-classifications.py)

All `154,152` records remain searchable under `All games` (`view: "all"`), while `1,271` confirmed non-games, DLCs, redirects, advertising companions, and desktop utilities in `catalogue_classifications` are excluded from standalone recommendation views, recommendation counts, and recommendation exports (including during title and numeric AppID searches):

- **P0 (`7` exclusions; `232` standalone games):** `6` `dlc_or_redirect_alias` (`488821–488824` → `359550`, `659` → `620`, `50100` → `8930`) + `1` `software` (`431960` *Wallpaper Engine*).
- **P1 (`51` exclusions; `1,406` standalone games):** `43` `dlc_or_redirect_alias` (incl. `849163`, `849165`, `849168`, `849176`, `10190`) + `1` `advertising_or_companion` (`476620`) + `7` `software`.
- **P2 (`43` exclusions; `5,449` standalone games):** `19` `dlc_or_redirect_alias` + `24` `software`.
- **Long Tail (`1,170` exclusions):** `1,170` pure-software/video genre apps.

---

## 2. Three-Baseline Validation Across All Six Profiles (Standalone Games)

Reproducible command: `node --experimental-sqlite scripts/reliability/enrichment-metrics.mjs`  
Full balanced matrices (standalone games AND full-catalogue denominators, all 108 matrices verified balanced): [external-vs-production.json](external-vs-production.json) · [external-vs-b5eac26.json](external-vs-b5eac26.json) · [external-vs-0dfdac4.json](external-vs-0dfdac4.json).

### A. Corrected Candidate vs Approved Production Baseline (`3d3d21e` + `web/releases/catalogue.sqlite`)

| Cohort (Standalone / Excl) | Profile | Unk Before → After | U→Pos (`Rec` + `Worth`) | U→Neg (`Est` + `Below`) | Lost Pos |
|---|---|---:|---:|---:|---:|
| **P0 (232 / 7 excl)** | `xe16` | 102 → **50** | **28** (0 + 28) | 26 (24 + 2) | 1 |
| | `uhd8` | 93 → **48** | **13** (0 + 13) | 33 (32 + 1) | 1 |
| | `hd4` | 56 → **36** | **7** (0 + 7) | 16 (14 + 2) | 2 |
| | `n100` | 103 → **62** | **5** (0 + 5) | 37 (36 + 1) | 2 |
| | `vega8` | 93 → **51** | **24** (0 + 24) | 20 (19 + 1) | 1 |
| | `gt8` | 97 → **54** | **28** (6 + 22) | 17 (14 + 3) | 1 |
| **P1 (1,406 / 51 excl)** | `xe16` | 698 → **545** | **95** (4 + 91) | 80 (77 + 3) | 12 |
| | `uhd8` | 650 → **480** | **68** (2 + 66) | 124 (123 + 1) | 14 |
| | `hd4` | 458 → **375** | **44** (0 + 44) | 57 (53 + 4) | 16 |
| | `n100` | 767 → **611** | **35** (0 + 35) | 141 (140 + 1) | 11 |
| | `vega8` | 675 → **508** | **128** (3 + 125) | 60 (59 + 1) | 13 |
| | `gt8` | 667 → **507** | **132** (12 + 120) | 54 (49 + 5) | 14 |
| **P2 (5,449 / 43 excl)** | `xe16` | 3,031 → **2,662** | **254** (22 + 232) | 178 (172 + 6) | 58 |
| | `uhd8` | 2,888 → **2,402** | **255** (16 + 239) | 279 (273 + 6) | 48 |
| | `hd4` | 2,335 → **2,024** | **192** (5 + 187) | 173 (150 + 23) | 47 |
| | `n100` | 3,337 → **2,949** | **130** (1 + 129) | 313 (308 + 5) | 35 |
| | `vega8` | 2,967 → **2,462** | **398** (20 + 378) | 159 (153 + 6) | 47 |
| | `gt8` | 2,884 → **2,402** | **399** (51 + 348) | 133 (111 + 22) | 39 |

### B. Corrected Candidate vs `b5eac26` (Standalone Games)

| Cohort (Standalone) | Profile | Unk `b5eac26` → Now | U→Pos | U→Neg | Lost Pos |
|---|---|---:|---:|---:|---:|
| **P0 (232)** | `xe16` | 72 → **50** | **11** | 11 | 0 |
| | `uhd8` | 64 → **48** | **4** | 12 | 0 |
| | `hd4` | 42 → **36** | **0** | 6 | 0 |
| | `n100` | 77 → **62** | **1** | 14 | 0 |
| | `vega8` | 65 → **51** | **7** | 7 | 0 |
| | `gt8` | 72 → **54** | **10** | 8 | 0 |
| **P1 (1,406)** | `xe16` | 603 → **545** | **26** | 35 | 3 |
| | `uhd8` | 538 → **480** | **9** | 52 | 3 |
| | `hd4` | 388 → **375** | **3** | 15 | 3 |
| | `n100` | 668 → **611** | **5** | 55 | 3 |
| | `vega8` | 560 → **508** | **27** | 29 | 4 |
| | `gt8` | 551 → **507** | **27** | 22 | 5 |
| **P2 (5,449)** | `xe16` | 2,849 → **2,662** | **113** | 86 | 13 |
| | `uhd8` | 2,573 → **2,402** | **35** | 147 | 11 |
| | `hd4` | 2,112 → **2,024** | **12** | 89 | 14 |
| | `n100` | 3,109 → **2,949** | **15** | 157 | 7 |
| | `vega8` | 2,637 → **2,462** | **104** | 81 | 13 |
| | `gt8` | 2,559 → **2,402** | **113** | 56 | 12 |

### C. Corrected Candidate vs `0dfdac4` Delta (Standalone Games)

| Cohort (Standalone) | Profile | Unk `0dfdac4` → Now | U→Pos | U→Neg | Lost Pos |
|---|---|---:|---:|---:|---:|
| **P0 (232)** | `xe16` | 51 → **50** | 0 | 1 | 0 |
| | `uhd8` / `hd4` / `n100` / `vega8` / `gt8` | unchanged | 0 | 0 | 0 |
| **P1 (1,406)** | `xe16` | 550 → **545** | 1 | 4 | 0 |
| | `uhd8` | 488 → **480** | 1 | 7 | 0 |
| | `hd4` | 376 → **375** | 1 | 1 | 0 |
| | `n100` | 617 → **611** | 0 | 7 | 0 |
| | `vega8` | 510 → **508** | 1 | 2 | 1 |
| | `gt8` | 507 → **507** | 1 | 0 | 1 |
| **P2 (5,449)** | `xe16` | 2,667 → **2,662** | 3 | 7 | 7 |
| | `uhd8` | 2,398 → **2,402** | 3 | 3 | 6 |
| | `hd4` | 2,028 → **2,024** | 2 | 5 | 4 |
| | `n100` | 2,944 → **2,949** | 1 | 4 | 2 |
| | `vega8` | 2,459 → **2,462** | 3 | 2 | 8 |
| | `gt8` | 2,400 → **2,402** | 4 | 2 | 4 |

- **Rule-based source attribution vs `b5eac26` on `xe16` (NOT an ablation study; changed external `source_id` takes precedence over simultaneous parser/hardware changes):**
  - P0 (`22` total resolutions): `parser_and_scoped_rules`: `19`, `official-steam-appdetails-2026-12`: `2` (*Oxygen Not Included* + *Project Zomboid*), `official-publisher-support-2026-12`: `1` (*World of Warships*).
  - P1 (`61` total resolutions): `parser_and_scoped_rules`: `54`, `hardware_reference_and_capabilities`: `6`, `official-steam-appdetails-2026-12`: `1` (*Car For Sale Simulator 2023*).
  - P2 (`199` total resolutions): `parser_and_scoped_rules`: `183`, `hardware_reference_and_capabilities`: `8`, `official-steam-appdetails-2026-12`: `8`.
- **Zero `hd4` P1 `below→borderline` transitions** against both `3d3d21e` and `b5eac26`.

---

## 3. Updated 100-AppID Sample Replay (`i5-1240P, Iris Xe 80 EU, 16 GiB`)

Evidence: [sample100-replay.json](sample100-replay.json) (same 100 AppIDs; zero restricted publisher text)

- **`100 / 100` evaluated**, **`0` missing** (`missingAppIds: []`).
- **Catalogue exclusions separated via `catalogue_classifications`:** **`1`** (`10190`, `dlc_or_redirect_alias` → `10180`).
- **Standalone evaluated (`99`, all `unknown` in approved baseline):**
  - `unknown → recommended`: **`0`**
  - `unknown → borderline` (Worth Trying): **`5`** (`570` *Dota 2*, `271590` *GTA V Legacy*, `945360` *Among Us*, `1113000` *Persona 4 Golden*, `630` *Alien Swarm*)
  - `unknown → estimated` (Estimated Below): **`13`** (`252490`, `1086940`, `1938090`, `252950`, `1966720`, `815370`, `1888160`, `485510`, `2679460`, `1940340`, `738520`, `1233570`, `2163330`)
  - `unknown → below` (Hard Below): **`1`** (`108600` *Project Zomboid*, `requires_dedicated_video_memory`)
  - `unknown → unknown`: **`80`** (`19` total standalone resolutions)

---

## 4. Verification & Integrity Summary (Candidate vs Approved-Release Checks Separated)

### Candidate Checks (All PASS)
- `python prototype/performance/build.py --check`: **PASS (exit 0)**
- `python scripts/reliability/verify-frozen-comparator.py`: **PASS** (`5/5` controls + `1,608/1,608` P0+P1 texts, `0` mismatches vs pinned `3d3d21e`)
- `python -m unittest discover -s tests`: **77 / 77 passed**
- `node --experimental-sqlite --test tests/enrichment-phase1.test.mjs`: **6 / 6 passed** (incl. HD 4000 pipe & branch-VRAM probes, Project Zomboid `108600` on shared-only Iris Xe 80 EU, World of Warships `552990`, and `Wallpaper Engine` / `488821` title + AppID search & CSV/JSON export exclusions)
- Candidate integrity & provenance check ([candidate-hashes.json](candidate-hashes.json)): **PASS (`passed: true`)**, confirming `154,152` titles, `0` FK errors, `1,271` classifications, all 8 audit DLC examples preserved & excluded, **`19 / 19` external supplements applied** (`allExternalSupplementsApplied: true`), and `0` `ram_fill:*` splices.

### Approved-Release Safeguards (Untouched, Reported Separately)
- `git diff --exit-code 3d3d21e -- web/releases`: **PASS (exit 0)** — approved production bundle is completely untouched.
- Full Node suite (`node --experimental-sqlite --test tests/*.test.mjs`): **93 / 95 passed**; the only **2** failures are the intentional approved-release `verifyBundle()` staleness guards (`tests/g1a-cases.test.mjs:47` and `tests/g5a-quality-gate.test.mjs:5`), confirming modified `steam_pipeline/` inputs have NOT been promoted onto frozen `web/releases/`.
