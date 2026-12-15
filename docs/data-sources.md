# Data sources and rights

The project owner confirmed permission for public use of snapshot
`921589ebd591759d3b42c295` on December 9, 2026. The
[release record](../web/releases/921589ebd591759d3b42c295.json) pins the inputs
used for that release. The notes below retain the ingestion-time records.
Later release records cover the normalized compatibility inputs and the
FronkonGames fields displayed on public cards and game pages. Original
publisher requirements text remains in the separate private evaluation.
[Media release record](../web/releases/921589ebd591759d3b42c295-media.json)

Missing descriptions can use the official Steam Store's English
`appdetails` response. Some store About sections contain only media, so the
fallback checks readable short, About and detailed description fields.
The checked-in supplement records each AppID's source URL and retrieval
time. It currently covers 86 gaps among the first 100 requested entries.
Other missing descriptions use a cached lookup with a three-second timeout
and a per-process concurrency cap. An unavailable Store response leaves
the game page and Steam link usable. [Description supplement](../web/game-description-supplements.json)

Review date is December 8, 2026. `sources.lock.json` records the acquired files, revisions, byte counts, hashes, and upstream rights status. Snapshot data is kept in the workspace. The source licenses and the upstream permissions each apply to their own material.

The follow-up audit covers FPSHQ, Calculate Bottleneck, Open GPU Benchmarks, and a direct publisher route for commercial display. [Benchmark and Steam rights](benchmark-and-steam-rights.md)

## Acquired Steam inputs

| Source | Material used | Declared license and upstream evidence |
| --- | --- | --- |
| Fronkon Games, Steam Games Dataset | December 6, 2026 `games.csv`, 526,170,188 bytes. AppID, title, native platforms, genres, categories and tags. The CSV lacks system requirements. | The data card declares MIT and names Valve and Steam Spy as inputs. The collector's MIT notice covers its code. A license grant from Valve or Steam Spy authorizing redistribution through this project was unavailable. [Dataset card](https://huggingface.co/datasets/FronkonGames/steam-games-dataset) · [Collector and MIT notice](https://github.com/FronkonGames/Steam-Games-Scraper/blob/main/LICENSE.md) |
| Evyatar Ben Segal, Steam Full Market Dataset | Kaggle v1 `game_analytics.csv`. Windows minimum and recommended text keyed by AppID. Primary requirements source with 220,702 rows. | Kaggle declares MIT. The author documents Steam Web API, Steam Store API and Steam Spy provenance. The listing provides no upstream permission for this site's redistribution. [Dataset card](https://www.kaggle.com/datasets/evyatarbensegal/steam-full-market-dataset) |
| PCGameBenchmarks | December 1, 2026 requirements supplement. Only AppID and the fields the source identifies as published Steam minimum and recommended CPU, GPU and RAM are used. | The repository declares CC BY 4.0 and asks for credit to PCGameBenchmarks. Credit the source, link the license, and indicate normalization when sharing permitted material. Publisher requirement text has separate upstream provenance. [Dataset and license](https://github.com/emilioagustin83/pc-game-fps-dataset/tree/16db2cddc7adc17585d9af579040f608e47c21ac) · [PCGameBenchmarks](https://pcgamebenchmarks.com/) |
| Nik Davis, Steam Store Games | Kaggle v3 `steam_requirements_data.csv`, 27,319 rows from 2019. Windows fallback and the current source for native macOS and Linux minimum and recommended text. | Kaggle declares CC BY 4.0. Credit Nik Davis, link the license, and indicate normalization when sharing permitted material. Davis describes his collection from Valve's Store endpoint and Steam Spy. [Dataset card](https://www.kaggle.com/datasets/nikdavis/steam-store-games) · [Collection notes](https://nik-davis.github.io/posts/2019/steam-data-collection/) |

The importer selects a primary row per AppID, platform and tier, in order
from Steam Full Market Dataset to PCGameBenchmarks to Nik Davis. The rebuilt
private snapshot also retains source text and unresolved fields. Any future
evidence reconciliation follows the [product specification](PRODUCT_SPEC.md#compatibility)
and retains provenance and applicability. Requirements-only AppIDs are counted
in the coverage report. Catalogue membership comes from Fronkon Games.

Valve's Steam Web API terms grant rights subject to the terms for an application identified by the licensee. They reserve other rights and link to the Steam Subscriber Agreement, which includes automation restrictions. Steam Spy publishes endpoint and rate-limit documentation. That documentation provides no explicit data reuse license. The dataset uploader's license cannot establish publisher or platform permissions. All four Steam inputs are marked `unverified` for upstream redistribution in the source lock. No bulk Steam or SteamDB collection was performed. [Valve Web API Terms](https://steamcommunity.com/dev/apiterms) · [Steam Subscriber Agreement](https://store.steampowered.com/subscriber_agreement/#4) · [Steam Spy API documentation](https://steamspy.com/api.php)

## Acquired CPU and GPU performance

Both extracts retain measured submissions from the **November 30, 2026 Blender Open Data** snapshot, including its upstream CC0 1.0 Universal notice and legal text. The main extract and the older budget-hardware extract are pinned to the same mirror commit. Their provenance manifests identify the original archive and its digest. The direct Blender snapshot endpoint returned HTTP 403 in this environment, so provenance verification used the archived upstream notice and the pinned extract manifests. CC0 permits commercial use and imposes no attribution requirement. This project credits Blender Open Data and the extract publisher. [Blender Open Data](https://opendata.blender.org/) · [Pinned extracts, manifests and notices](https://github.com/BMuffin-B/Hardware-Benchmark-Project/tree/6274b57e8361f61c2cbb3ac41d0259a3153342b6/data/sources/blender-opendata/opendata-2026-11-30-000000%2B0000) · [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)

The importer uses individual submissions and computes its own medians by exact device, Blender version and backend. `RX 9060 XT` runs in the main extract refer to its 16 GB variant, whereas the submitted model string is shared by multiple variants. Those runs were excluded from comparisons. The extracts offer sparse coverage for older hardware, laptop CPUs and integrated GPUs. Named parts such as Intel UHD 620 and Radeon 780M can still match a listed minimum by identity. The PassMark-derived G3D fields and the estimated FPS columns in the PCGameBenchmarks archive were excluded. [PCGameBenchmarks field definitions](https://github.com/emilioagustin83/pc-game-fps-dataset/tree/16db2cddc7adc17585d9af579040f608e47c21ac#files)

## Hardware identification and specification expansion

| Source | Fields used and conditions |
| --- | --- |
| Data from TechAPI | Verified consumer Intel and AMD names, aliases, release years and selected specifications with manufacturer or Wikipedia references. Benchmark columns are excluded. The pinned dataset is CC BY-SA 4.0. The repository code license is MIT. [Pinned data license and source](https://github.com/GetTechAPI/TechAPI/blob/cbaa97f431417e44a9146547d8689aad1ab52455/data/LICENSE.md) |
| CalculateBottleneck.com Hardware Reference Dataset v2.4 | Consumer model names, vendor, and release year only. Neither synthetic performance indices nor individual specification figures from this export are used. [Dataset and CC BY 4.0 terms](https://calculatebottleneck.com/dataset) |
| Video Card Review | Consumer names, release year, architecture, shading units, advertised clock ranges and memory bandwidth for suitable dedicated desktop GPU estimates. Reported benchmarks, theoretical FP32 results, and unverified laptop sustained clocks are excluded. [Dataset and CC BY-SA 4.0 terms](https://videocard.review/data) |
| Intel, AMD, NVIDIA and Valve | First-party sources for manual checks and specific parts. Intel ARK offers product sheets and comparison exports. AMD offers machine-readable specification tables and handheld specifications. NVIDIA's driver archive identifies cards and PCI IDs. Valve supplies Steam Deck specs and Windows driver references. [Intel ARK](https://www.intel.com/content/www/us/en/ark.html), [AMD specifications](https://www.amd.com/en/products/specifications.html), [NVIDIA device list](https://download.nvidia.com/XFree86/Linux-x86_64/343.22/README/supportedchips.html), [Valve Steam Deck specs](https://www.steamdeck.com/en/tech) |

The normalized identity and specification adaptations retain the applicable
[CC BY-SA 4.0 license](https://creativecommons.org/licenses/by-sa/4.0/).
The generated files record source URLs and the SHA-256 of each downloaded
input. Hardware names and specifications remain distinct from derived
performance ranges and measured gameplay. [Identity data](../runtime/device-identities.json),
[specification data](../prototype/performance/specifications.json)

The customer reliability update retains video-memory capacities from the
existing Video Card Review input and expands CPU architecture mapping and
verified graphics specifications from the existing TechAPI input.
Intel Core generation proxies are marked in the specification records.
Hybrid CPU estimates retain performance-core counts. GPU feature-level
floors reuse the sourced architecture tables. Notebook graphics estimates
retain advertised clocks and expose a wider lower-power clock scenario.

### G1a hardware evidence

The [source ledger](reliability/g1a/README.md) covers the pinned extracts, source hashes, verification steps and limits. TechAPI supplies individual CPU fields, reported graphics and memory support. Video Card Review and TechAPI supply separate GPU variants including partial advertised specifications. Their adaptations retain CC BY-SA 4.0 attribution. CalculateBottleneck remains identity-only. Exclude imported benchmark values, private downloads and third-party page or chart content.

The [host manifest](../prototype/performance/host-evidence.json) records the individual AMD, Intel and revision-specific sources, applicable terms and digest scopes. The same Intel comparison chart supplies the [specific processor corrections and turbo applicability checks](../prototype/performance/recovery.py). G1a preserves the existing comparative reference population and calibration.

## Other sources evaluated

| Candidate | Finding |
| --- | --- |
| Steam Dataset 2025 Multi-Modal Gaming Analytics | The CC BY 4.0 listing advertises hardware requirements among 239,664 applications and reports a 56% API success rate. Its listed primary data is a large database export. It has the same upstream Steam rights question and an older catalogue date. [Dataset card](https://www.kaggle.com/datasets/crainbramp/steam-dataset-2025-multi-modal-gaming-analytics) |
| Steam Game MetaData | The raw v7 CSV contained 29,931 rows and CPU, memory and OS columns. It lacked a GPU field and tier provenance in those columns. The processed version documents filling missing fields and estimating CPU tiers. [Dataset card](https://www.kaggle.com/datasets/newnguyn/steam-game-clean) |
| Steam Games Dataset (2026) from Suman Gouda | The listing advertises Windows and Linux requirements scraped from SteamDB. SteamDB states that it disallows scraping and offers no general bulk dump. Its limited academic exception excludes commercial use. [Dataset card](https://www.kaggle.com/datasets/sumangoudakaggle/steam-games-comprehensive-dataset-2026) · [SteamDB scraping policy](https://steamdb.info/faq/#can-i-use-auto-refreshing-plugins-or-automatically-scrape-crawl-steamdb) |
| Steam System Requirements Dataset from Hatoon Aloqaily | A top-seller scrape with much narrower catalogue scope and no independent upstream permission on the listing. [Dataset card](https://www.kaggle.com/datasets/hatoonaloqaily/steam-system-requirements-dataset) |
| SteamGames (71k games) from mexwell | A 2023 Fronkon collector derivative. The file list is a single game metadata CSV, without a separately documented requirements file. [Dataset card](https://www.kaggle.com/datasets/mexwell/steamgames) |
| Valve `IStoreService/GetAppList` | Useful for identifying apps and incremental catalogue changes under Valve's terms. It requires a Web API key and provides app metadata, without system requirements. No independent live Steam catalogue count was acquired. [Steamworks API reference](https://partner.steamgames.com/doc/webapi/IStoreService) |
