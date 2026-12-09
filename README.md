# LowSpec

LowSpec helps you discover Steam games for your Windows PC. Choose a CPU, GPU,
and RAM, then browse recommendations and the evidence behind them.

```sh
npm run dev
```

Open http://127.0.0.1:3000/. Use Node.js 24 LTS. The local app uses the
included Steam release and needs no npm dependencies, Python or extra data
download. Use **Try an example** to search for real games with sample hardware.
Use `npm run dev -- --demo` to launch the fictional test catalogue.

The public site is at https://lowspec-azure.vercel.app/.

- [Local and Cloudflare staging setup](docs/deployment.md)
- [Catalogue pipeline](#steam-data-pipeline)

## Steam data pipeline

The pipeline builds an AppID-keyed SQLite snapshot, a Cloudflare D1 SQL import, and a coverage report. The local CLI checks one game's requirements or ranks catalogue games by hardware evidence and gaming preferences. Public releases follow the approval recorded for each snapshot.

- [LowSpec MVP and private deployment](docs/mvp.md)
- [Hardware performance model, coverage and validation](docs/hardware-performance.md)
- [Current compatibility coverage and validation](docs/hardware-coverage.md)
- [Benchmark provenance and Steam publication rights](docs/benchmark-and-steam-rights.md)
- [Original snapshot coverage](docs/coverage.md)
- [Source selection, licenses, and upstream rights](docs/data-sources.md)

## Rebuild the database

Use Python 3.12 or later for ingestion and Node.js 22.13 or later for local scoring. The pipeline uses the Python and Node standard libraries. SQLite must support JSON functions.

```sh
python -m steam_pipeline update
```

`update` fetches inputs listed in `sources.lock.json` and builds the snapshot. Use `fetch` to download and verify the inputs on their own or `build` to rebuild offline. The pinned files total about 724 MB of downloads. The commands accept `--lock`, `--raw`, and `--output` overrides.

A build verifies every input's size and SHA-256, creates a fresh database, checks integrity and foreign keys, and writes `dist/<snapshot-id>/`. The snapshot ID includes the source lock and ingestion code. Only a complete, verified snapshot can update `dist/current.json`. Earlier snapshots remain usable for rollback. An independent build with the same inputs and toolchain should yield the same artifact hashes.

| Artifact | Contents |
| --- | --- |
| `steam.sqlite` | Catalogue, preferences, platform requirements, Blender rendering cohorts and individually sourced gaming observations |
| `d1.sql` | Schema, data and indexes in dependency order. Each statement is below 80 KB |
| `coverage.json` | Coverage by platform, tier, component, source and benchmark availability |
| `sources.lock.json` and `checksums.json` | Exact source revisions and SHA-256 hashes for snapshot artifacts |

For a new revision, update the lock entries with versioned URLs, exact byte counts, checksums and verified provenance. Preserve the order of the Steam requirements sources to control precedence. Compare the new coverage report to the previous snapshot after running the tests and build. No credentials or Steam collection jobs are needed to rebuild the pinned dataset.

## Check or rank games locally

```sh
snapshot_id=$(python -c 'import json; print(json.load(open("dist/current.json"))["snapshot_id"])')
database="dist/$snapshot_id/steam.sqlite"
node runtime/recommend.mjs check "$database" \
  '{"cpu":"Intel Core i5-8250U","gpu":"Intel UHD 620","ramMiB":8192}' 1137450
node runtime/recommend.mjs recommend "$database" \
  '{"cpu":"Intel Core i5-8250U","gpu":"Intel UHD 620","ramMiB":8192,"preferences":["Adventure","Point & Click"]}' 10
```

Windows is the default platform. Native Linux and macOS have independent requirements. Use `gpu` for one GPU or `gpus` for a system with multiple adapters. The parser preserves laptop suffixes and supports explicitly named integrated models. Generic family names such as “Radeon Graphics” produce unknown evidence. RAM is expressed in MiB. Publisher units written as GB or MB are interpreted as binary memory units.

For explicit thresholds, `cpu` can be an object with `model`, `cores`, `threads`, `baseMHz` and `maxMHz`. Each adapter can be an object with `model`, `vramMiB`, `featureLevel` and `directxVersions`. VRAM is the documented memory available to that adapter for the stated requirement. The scorer never borrows it from system RAM or another GPU. Supply the installed runtime versions separately in the top-level `directxVersions` array. A runtime version and a hardware feature level describe different capabilities. Omit any unverified details.

The ranker considers the pinned catalogue and accepts exact preference labels from genres, store categories and the first eight tags in source order. When preferences are supplied, a candidate needs at least one matching label. Results prioritize a compatible verdict, then the count of matched preferences, then the compatibility score. Ties resolve by AppID. The recommendation list excludes games with a documented hardware shortfall or whose catalogue entry lists no native support for the selected platform.

## Compatibility and accuracy

| Minimum verdict | Meaning |
| --- | --- |
| `compatible` | The profile satisfies the assessed requirements by listed model or an explicitly stated, checkable threshold. |
| `incompatible` | The profile falls below a documented minimum shared by the applicable alternatives, such as insufficient system RAM, VRAM, CPU cores, or Direct3D feature level. |
| `unknown` | A missing measurement, unspecified model, unresolved alternative, runtime, native platform listing or other hardware condition prevents a verdict. |

CPU thresholds compare physical cores and threads independently. An unspecified clock threshold can pass on a documented base clock and fails only if a documented maximum clock falls short. A generic family such as Core i5 carries too little information to rank generations. Alternatives are checked independently, with all constraints evaluated on the same adapter. The parser retains uncertainty when a qualifier could apply to multiple alternatives.

The 0–100 score is the lowest available component ratio, capped at 100, when all three component ratios can be computed. Exact model matches and thresholds met contribute a ratio of 1. Minimum and recommended tiers are evaluated independently. A documented shortfall against the recommended tier is reported as `below_recommended`.

Blender measures rendering throughput. A same-version and same-backend comparison may appear as `rendering_benchmark_only` with a rendering ratio. It contributes neither a game verdict nor a compatibility score. A `check` result can also include measured Open GPU Benchmarks runs for the same AppID, platform, named CPU and GPU, and RAM size. The run settings and evidence link accompany each observation. The pipeline makes no FPS predictions and does not transfer a measured frame rate to a different profile or game.

Hardware verdicts cover the listed fields and capabilities. Performance depends on drivers, instruction sets, VRAM, integrated GPU memory bandwidth, laptop power limits, game version, and settings. Storage, Steam client support and Proton compatibility remain outside the verdict.

## Cloudflare and operating cost

Local acquisition, build and scoring require no hosted services. The SQLite format maps to D1, and `runtime/compatibility.mjs` uses standard JavaScript APIs for future Worker integration. The current catalogue-wide ranker runs offline. A serving implementation can use indexed preference queries and bounded candidate pages to control D1 reads.

The current snapshot fits the D1 Free 500 MB per-database limit. The plan documents 5 million rows read and 100,000 rows written per day. The full snapshot exceeds the daily row-write allowance if inserted as ordinary writes. Hosted import accounting and latency have yet to be measured. [D1 limits](https://developers.cloudflare.com/d1/platform/limits/) · [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/)

For a cleared dataset, import the SQL into a fresh D1 database, verify the snapshot ID and row counts, then switch the serving binding. This keeps the previous database available on import failure or rollback. [Cloudflare D1 import and export](https://developers.cloudflare.com/d1/best-practices/import-export-data/)

## Run tests

```sh
python -m unittest discover -s tests -v
node --test --test-isolation=none tests/*.test.mjs
```

Tests cover source verification, AppID joins, source precedence, minimum and recommended tiers, hardware identity, RAM normalization, benchmark cohorts, compatibility verdicts, preferences, deterministic rebuilds, and SQL replay.

Run the catalogue audit and independent validation against the archived original snapshot and the current database.

```sh
baseline="dist/8faff19fcdb26308e678a02b/steam.sqlite"
python -m steam_pipeline.requirements_audit "$baseline" --after "$database"
node validation/evaluate.mjs "$baseline" "$database"
```
