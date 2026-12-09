# LowSpec private MVP

> Historical record. This page preserves the implementation, benchmarks and
> results from the period it describes. See the [product specification](../PRODUCT_SPEC.md)
> for current requirements and the [deployment guide](../deployment.md) for current commands.

The current website and Cloudflare Worker instructions are in the
[deployment guide](../deployment.md). This page records the original prototype.

LowSpec serves a Windows-focused recommendation interface from the existing SQLite snapshot. It uses a small read-only discovery index for genre, price and ordering. It runs on Node and a local database with zero additional infrastructure cost. [Desktop screenshot](../../artifacts/lowspec-desktop.png) · [Mobile screenshot](../../artifacts/lowspec-mobile.png)

## Run and verify

Use Python 3.12 or later and Node.js 22.13 or later. From this workspace:

```sh
npm ci
npm run prepare:data
npm start
```

`prepare:data` verifies the current snapshot, derives the discovery index from the already pinned files, and writes it under `data/discovery`. It leaves the original catalogue database intact. If the snapshot or inputs are absent, run `python -m steam_pipeline update` first. Repeat `npm run prepare:data` whenever the snapshot changes, then restart the service.

The default listener is `127.0.0.1:3000`. Open that address from the machine running it, or use an authenticated SSH tunnel for private remote access. In Codex Cloud the environment owner's authenticated HTTP preview can reach the service when started with `LOWSPEC_HOST=0.0.0.0 npm start` on the configured preview port. Keep the raw downloads, index and SQLite files inside the private workspace. The server returns selected application responses and does not serve database or raw files.

```sh
python -m unittest discover -s tests
npm test
npx playwright install chromium
npm run test:e2e
node prototype/coverage.mjs
```

Set `PLAYWRIGHT_CHROMIUM_EXECUTABLE` to use an installed Chromium. The Playwright suite includes all six low-end configurations, real matching measurement evidence, input search, genre and budget filters, pagination, a fallback for unknown results, and desktop and mobile screenshots. It saves screenshots under `artifacts`.

Verification passed on December 8, 2026 with 18 Python tests, 19 Node tests, and 10 Playwright tests. The six low-end classifications were repeated against the same snapshot and produced identical counts. The existing local D1 emulator imported all 1,057 statements from the refreshed base export and reproduced the row counts of all seven tables.

## Original MVP baseline

The following measurements describe the original prototype. The current model and six-profile results are documented in the [hardware performance report](hardware-performance.md).

### Compatibility decisions

| Evidence class | How the prototype uses it |
| --- | --- |
| Tested on matching hardware | A measured Open GPU Benchmarks observation matches the AppID, reported CPU, GPU, RAM size, and Windows platform. The response includes its resolution, preset, game build, upscaling when recorded, and original source. A matching run is actionable when the highest eligible recorded average is at least 30 FPS at its reported settings. Frame-generated and overclocked runs are excluded from this match. |
| Meets publisher minimum requirements | Each assessed component satisfies an explicitly listed model or checkable threshold. Generic core, clock, RAM, and VRAM requirements use documented device facts when available. A CPU family label alone cannot establish equivalence. |
| Likely compatible based on defensible hardware comparisons | Every component passes, with one CPU naming substitution based on published specs. The comparison requires the same CPU generation group and power class. Cores, threads, documented base clock at the applicable power points, maximum turbo, and cache each have to meet or exceed the listed CPU. This is a spec-based estimate. |
| Below stated minimum requirements | A documented unconditional threshold falls short, such as insufficient system RAM or video memory. |
| Unknown | A field, capability, or meaningful cross-model comparison is missing. The interface gives access to these titles without counting them as recommendations. |

Measured results apply to their reported scenario and drivers. Clock rates, graphics capabilities, and available video memory can vary by device configuration. The prototype uses individually transcribed manufacturer specification facts for a small number of models. It uses no benchmark site index to infer rates across architectures, no GPU performance substitution, and no Blender rendering result to pass a gaming requirement. The checked Windows runtime option supplies the declared DirectX 11/12 runtime. It cannot establish a GPU feature level or the presence of legacy libraries. [Intel specification example](https://www.intel.com/content/www/us/en/products/sku/88184/specifications.html) · [AMD specification example](https://www.amd.com/en/support/downloads/drivers.html/processors/ryzen/ryzen-5000-series/amd-ryzen-7-5800h.html) · [GeForce board specification example](https://www.msi.com/Graphics-Card/GeForce-GTX-1050-2G-OC/Specification) · [Direct3D feature levels](https://learn.microsoft.com/en-us/windows/win32/direct3d12/hardware-feature-levels)

The results rank matching measurements, publisher minimum matches, and estimates in that order. Within an evidence class, the snapshot's review ratio is smoothed toward a neutral prior for titles with few reviews. Prices use the published collector's default U.S. region and prefer its initial price field. They are snapshot estimates of list prices. A zero in the collector alone is ambiguous. Free matches require a free-to-play genre or an explicit free flag in the second pinned snapshot. [Collector source](https://github.com/FronkonGames/Steam-Games-Scraper) · [Source provenance](../data-sources.md)

### Measured recommendation coverage

Snapshot `921589ebd591759d3b42c295`. Counts cover **154,152** titled Windows candidates with all genres and budgets included and the Windows 10/11 DirectX runtime selected. Actionable means a qualifying tested observation, a publisher minimum match, or a supported estimate. This describes the evidence available in the snapshot, not settings or playability on a particular machine.

| CPU and GPU | RAM | Tested | Meets minimum | Likely | Below minimum | Unknown | Actionable |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Core i5-3317U · HD 4000 | 4 GiB | 0 | 48 | 0 | 29,081 | 125,023 | **48** |
| Core i5-8250U · UHD 620 | 8 GiB | 0 | 36 | 0 | 3,784 | 150,332 | **36** |
| Core i7-1165G7 · Iris Xe 96 EU | 8 GiB | 0 | 0 | 0 | 3,567 | 150,585 | **0** |
| Ryzen 7 5800H · Radeon Vega 8 | 8 GiB | 0 | 4 | 0 | 3,544 | 150,604 | **4** |
| Core i3-8100 · GT 1030 GDDR5 | 8 GiB | 0 | 2,308 | 0 | 5,051 | 146,793 | **2,308** |
| Core i5-6500 · GTX 1050 desktop 2 GB | 8 GiB | 0 | 2,368 | 7 | 5,051 | 146,726 | **2,375** |

A regression check found that slash-separated VRAM and DirectX constraints could pass on the memory threshold alone. The parser now treats the supported compound form as a conjunction. The data snapshot was refreshed through the existing pipeline. [Machine-readable results](../../artifacts/lowspec-coverage.json)

## Steam data rights and deployment

**Documented catalogue API.** Valve's Steam Web API terms cover access and end-user personal use of Steam Data through an application owned by the licensee and declared when the API key is registered. The key is confidential, the rate limit is 100,000 calls per day, and data is provided on as-is terms. The terms also address presentation, affiliation, Valve links, privacy for nonpublic user data, and termination. A live integration must apply the grant and terms to this specific deployment. This prototype uses no Steam API key and retrieves no Steam user data. [Valve Steam Web API terms](https://steamcommunity.com/dev/apiterms) · [Steamworks API overview](https://partner.steamgames.com/doc/webapi_overview)

Valve documents `IStoreService/GetAppList/v1` for keyed enumeration of Steam store apps. It has continuation by `last_appid`, game-type filters and incremental retrieval by `if_modified_since`. The documentation describes AppIDs and change metadata, including `last_modified` and `price_change_number`. The change number signals a possible price change. It does not provide a purchase-ready price, and the method does not supply system requirements. Any production importer should confirm the exact permitted response and application scope using its legitimately registered server-side key. [IStoreService reference](https://partner.steamgames.com/doc/webapi/IStoreService)

**Official widgets.** Steamworks documents a Valve-hosted embed for a title with a visible purchase option. Depending on release state it can show current price or discount, a purchase or wishlist button, and store information. A publisher can obtain the embed code from the app's public store page. The widget can serve as a live purchase display where appropriate. Its permissions do not extend to extracting catalogue, price or requirements data from the iframe for redistribution. The MVP uses ordinary outbound Steam links. [Steamworks Store Widget](https://partner.steamgames.com/doc/marketing/widget)

**Unofficial sources.** The storefront's `/api/appdetails` route and Steam Spy are distinct from the documented Steamworks enumeration method. Third-party snapshots may combine those sources with publisher material. Their dataset licenses do not resolve Valve's or publishers' underlying rights. The current snapshot remains tagged for private evaluation. A commercially viable data route is licensed catalogue identifiers through Valve plus directly submitted, commercially cleared requirements and genres from participating publishers. Retain the grant and provenance for each field. [Steam source and rights audit](../benchmark-and-steam-rights.md)

**Cloudflare path after clearance.** The existing pipeline emits a D1-compatible `d1.sql` for an authorized snapshot. Use a private staging D1 binding, import the cleared SQL and verify the snapshot ID and table counts before switching a serving binding. `prototype/discovery-schema.sql` defines the additive discovery tables without changing the base schema. A hosted Worker would need a D1 adapter and bounded indexed queries. The private Node process intentionally scans its in-memory snapshot for complete classification counts. At approximately 154,000 candidates per distinct profile, repeating a catalogue-wide scan in D1 would consume the Free plan's daily read budget quickly. The current private Node deployment is ready to use without that hosted migration. [D1 import documentation](https://developers.cloudflare.com/d1/best-practices/import-export-data/) · [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/)

## Deployment blockers

- Upstream Steam redistribution rights and production API authorization remain unresolved. Public catalogue publication requires cleared inputs.
- Low-end gaming validation and integrated graphics coverage remain limited. See the [hardware performance report](hardware-performance.md).
- A public D1 delivery path would need a serving adapter and query-budget validation with rights-cleared data. The current deployment and browser tests exercise the private SQLite-backed prototype.
