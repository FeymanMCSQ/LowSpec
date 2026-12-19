# External Data Sources Evaluation & Provenance Ledger

**Date:** 2026-12-19  
**Branch:** `enrichment/external-data-p0-p1` (based on `b5eac26`, deployment disabled in `vercel.json`)  
**Prior source investigations reviewed (not duplicated):** [docs/data-sources.md](../../data-sources.md), [docs/benchmark-and-steam-rights.md](../../benchmark-and-steam-rights.md), [docs/reliability/g1a/README.md](../g1a/README.md), [docs/reliability/g2a/HANDOFF.md](../g2a/HANDOFF.md).

---

## Source Evaluation Matrix

| Source / Category | Evidence Category | License & Commercial Reuse Rights | Incremental Coverage & Reliability | Disposition |
|---|---|---|---|---|
| **Official Steam Store `appdetails` API** (`store.steampowered.com/api/appdetails`) | Official requirements & official AppID type/redirect metadata | First-party Valve Store metadata; subject to Valve Web API Terms & SSA (no bulk scraping; redistribution of raw prose `unverified`). Normalized structured fields & AppID redirect classifications only; zero raw publisher prose stored in git. | **High value:** (1) Officially verifies `49` P0/P1 + `19` P2 DLC/redirect aliases (`steam_appid != appid`, incl. `488821–488824`, `849163/849165/849168/849176`, `10190`), `1` `advertising` companion (`476620`), and software apps; (2) recovers `1` standalone P1 game (`2248760`) and `15` standalone P2 games absent from Dec 2026 CSV; (3) refreshes verified official publisher updates (`457140` 8 GB RAM; `108600` *Project Zomboid* dedicated GPU with 4 GB VRAM minimum, OpenGL 2.1, and `unparsed: true` retaining GLSL 1.2). | **INTEGRATED** (`web/catalogue-classifications.json`, `web/external-requirements-supplement.json`, `source_id: official-steam-appdetails-2026-12`, private candidate only). |
| **Official Publisher & Developer Support Pages** (Wargaming Support, EA Help, Digital Extremes/Warframe, Gaijin/War Thunder, Epic/Psyonix/Mediatonic, Ubisoft, Bethesda) | Official requirements | First-party publisher documentation; normalized factual hardware thresholds only (no prose copied). Upstream commercial redistribution remains `unverified` pending publisher opt-in. | **Targeted value:** Wargaming Official Support (`eu.wargaming.net/support/en/products/wows/article/10288/`) supplies structured Windows minimum CPU/GPU/VRAM/RAM (`i3-3210` / `Athlon X4 970`, `GT 640 / R7 240 / UHD 630`, `2 GB VRAM`, `6 GB RAM`) for *World of Warships* (`552990`, 162k reviews). DirectX 11 appears only in Wargaming's audio-card row and is explicitly omitted from graphics (`runtime_api` not set). Checked official pages for *Warframe*, *Fall Guys*, *Rocket League*, *War Thunder*, *The Sims 4*, *DOOM Eternal*: confirmed they publish the same vague/generic wording as Steam — no specs manufactured. | **INTEGRATED (targeted)** (`web/external-requirements-supplement.json`, `source_id: official-publisher-support-2026-12`, private candidate only). |
| **Alternative Official Storefronts (GOG.com, Epic Games Store)** | Official requirements | No public open-licensed storefront catalog API; storefront prose is publisher copyright. Inspected official GOG/Epic pages for top unresolved P0 standalone games (*Divinity: Original Sin 2*, *Skyrim*, *Fallout: New Vegas*, *BioShock Infinite*, *Rocket League*, *Fall Guys*). | **Zero incremental named-hardware recovery** beyond Steam + Step 3 deterministic parser: GOG/Epic publish identical vague CPU/GPU requirements for these titles (*Divinity: OS2* `Core i5`, *Skyrim* `Dual Core 2.0 GHz`, *Fallout: NV* `GeForce 6 series`, *Fall Guys* `Core i5`). | **EVALUATED / NO MANUFACTURED OVERRIDE** (confirmed publisher ambiguity is genuine across storefronts). |
| **Intel ARK, AMD Specifications, NVIDIA Specifications** | Hardware specifications (hardware-derived estimates) | First-party factual hardware specifications (cores, threads, base/boost clocks, shading units, TMUs/ROPs, memory bandwidth, D3D feature level, official Windows OpenGL/Vulkan driver ceilings). | **High reusable value:** Added `8` manufacturer-verified required CPUs (`a4-7300`, `celeron g1820`, `athlon ii x4 840`, `phenom ii x6 1055t`, `core 2 quad q9505`, `core 2 duo e8300`, `core 2 duo p8700`, `celeron 1037u`) and `1` unified-shader GPU (`radeon hd 3650`). Excluded unverified typo SKU `i3-5050u` and pre-unified Curie GPUs (`7900 gs`, `7800 gtx`). Also used official `baseMHz` tables in `constraints.py` to distinguish descriptive SKU clocks from mandatory clock thresholds. | **INTEGRATED** (`prototype/performance/cpu.tsv`, `gpu.tsv`, `reference.v1.json`). |
| **Open GPU Benchmarks** (`opengpubenchmarks.com/api/v1/official.json`) | Measured gameplay performance | **CC BY 4.0** (commercial reuse permitted with attribution). | Checked live endpoint on 2026-12-19: still pinned at release **`1.20.0.0`** (`e054676c28ab`, Nov 22, 2026) already integrated in `sources.lock.json` (`224` runs; zero low-end iGPU/budget GPU observations). | **ALREADY INTEGRATED (no newer release)**. |
| **Hugging Face — `pcgamebenchmarks/pc-game-system-requirements-fps`** | Historical / third-party requirements + estimated FPS | **CC BY 4.0** (dataset card; upstream publisher text separate; estimated FPS excluded by product spec). | Checked live Hugging Face API on 2026-12-19: `lastModified: 2026-12-01T01:20:12Z` — identical to the Dec 1, 2026 PCGameBenchmarks snapshot already in `sources.lock.json`. | **DUPLICATE / ALREADY INTEGRATED** (estimated FPS remains excluded). |
| **GitHub — `GetTechAPI/TechAPI`** | Hardware identification & specifications | **CC BY-SA 4.0** (data) / MIT (code). | Live commit `6f817af6a6` (Dec 16, 2026) updates standards citations; already integrated under G1a. Targeted missing required models covered directly from official Intel/AMD/NVIDIA specs without altering G1a calibration. | **ALREADY INTEGRATED / MONITORED**. |
| **Kaggle — `Top 400+ PC Games Hardware Requirements and Specs` & prior Kaggle Steam datasets** | Third-party aggregated requirements | CC BY-SA 4.0 / MIT on Kaggle, but unverified upstream publisher rights; small subset (`~400` games) already covered by Steam Full Market (220k rows). | Low incremental value and duplicate upstream Steam provenance (consistent with prior G2a audit in `docs/data-sources.md`). | **REJECTED (duplicate / unverified upstream)**. |
| **Notebookcheck** | Third-party gameplay benchmarks & hardware tables | Proprietary copyright; Terms of Use disallow automated scraping and republication of benchmark tables; no public open API; mixed laptop test benches/power limits. | Cannot be legally ingested or redistributed at zero cost without a direct commercial license agreement. | **REJECTED (copyright & ToS)**. |
| **PCGamingWiki** | Community-edited requirements & technical notes | **CC BY-NC-SA 3.0** (NonCommercial clause prohibits commercial reuse). | Incompatible with LowSpec's commercial reuse requirement. | **REJECTED (NonCommercial license)**. |
| **Public gameplay benchmark creators (YouTube / third-party charts)** | Measured gameplay performance | Copyrighted videos/charts; non-standardized capture methodology, driver/upscaling/frame-gen settings, and no machine-readable open-licensed feed with verifiable run metadata. | Fails product specification provenance & anti-fabrication rules without an open-licensed verifiable dataset (only CC BY 4.0 Open GPU Benchmarks currently meets this bar). | **REJECTED (no open-licensed verifiable feed)**. |

---

## Provenance, Separation Guarantees & Rebuilding from Local Private Evidence

- Every external requirement record in [web/external-requirements-supplement.json](../../../web/external-requirements-supplement.json) carries: `appid`, `platform`, `tier`, `edition`, `evidence_category`, `source_id`, `source_name`, `source_url`, `retrieved_at`, `confidence`, `license_and_rights`, `apply_mode`, and normalized `parsed` fields — **zero raw publisher prose** is stored in git.
- `steam_pipeline/reparse_requirements.py --external-supplement` writes a dedicated `external_provenance` table (exported into candidate `catalogue.sqlite` by `web/export_catalogue.py`), records explicit `requirement_resolution` entries (`external_fill_missing` / `external_official_refresh`), and updates `requirements.source_id` so record-level provenance is never hidden.
- Confirmed non-games/DLCs/redirects/software are stored separately in [web/catalogue-classifications.json](../../../web/catalogue-classifications.json) with official `source_url` and `retrieved_at`, excluded from standalone recommendation views and counts in `web/full-discovery.mjs` (including during title and numeric AppID searches) while keeping all `154,152` records searchable under `All games`.

### Supplying Local Evidence Inputs Without Committing Restricted Text

Both builder scripts accept explicit CLI paths to local evidence JSON snapshots kept outside the repository (e.g. under a private scratch directory or gitignored `.dist/` path) so no machine-specific paths are hardcoded and no raw storefront prose is ever committed to git:

1. **Rebuild normalized external requirements supplement** ([build-external-supplement.py](../../../scripts/reliability/build-external-supplement.py)):
   ```bash
   python scripts/reliability/build-external-supplement.py \
     --live-top50 /path/to/local/live_steam_top50.json \
     --live-p2 /path/to/local/live_steam_p2_noreq.json \
     --output web/external-requirements-supplement.json
   ```
   Each JSON maps string AppIDs to `{ "source_url": str, "retrieved_at": ISO-8601, "min_text_private": str }`. The builder parses `min_text_private` locally through `steam_pipeline.normalize.parse_requirements` and writes only normalized structured fields + provenance metadata.

2. **Rebuild catalogue classifications** ([build-catalogue-classifications.py](../../../scripts/reliability/build-catalogue-classifications.py)):
   ```bash
   python scripts/reliability/build-catalogue-classifications.py \
     --p01-audit /path/to/local/steam_type_audit_p01.json \
     --p2-audit /path/to/local/steam_type_audit_p2_noreq.json \
     --catalogue-db web/releases/catalogue.sqlite \
     --discovery-db data/discovery/921589ebd591759d3b42c295.sqlite \
     --output web/catalogue-classifications.json
   ```
   Each audit JSON maps string AppIDs to `{ "success": bool, "steam_appid": int, "steam_type": str, "fullgame_appid": int|null, "source_url": str, "retrieved_at": ISO-8601 }`.
