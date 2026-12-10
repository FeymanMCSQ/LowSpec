# LowSpec

LowSpec helps you discover Steam games your Windows PC is reasonably likely to
run. Browse the catalogue or enter your CPU, GPU and RAM to see the matches
and their evidence. [Product specification](docs/PRODUCT_SPEC.md)

## Open the site

With Node.js 24 LTS, run `npm run dev` and open http://127.0.0.1:3000/.
This opens the bundled, approved Steam release in read-only mode. Select
**Try an example** to search with sample hardware. The bundled release
requires no npm install or Python. Run `npm run dev -- --demo` for the fictional
test fixture.

Run `npm run dev:private` for the same site with the private evaluation
catalogue at http://127.0.0.1:3030/. Prepare the private data and validate the
public release with `npm run prepare:release`. After an authorised
deployment, run `npm run prepare:release -- --live` to check the live site.
[Local build and deployment steps](docs/deployment.md)

- [Hardware assessment implementation](docs/hardware-performance.md)
- [Coverage, validation and archived baselines](docs/coverage.md)
- [Data sources and release permissions](docs/data-sources.md)
- [Instruction and test audit for the next implementation](docs/repository-reset-audit.md)

## Steam data pipeline

Use Python 3.12 or newer for ingestion. `python -m steam_pipeline update`
downloads and verifies the pinned inputs and builds an AppID-keyed SQLite
snapshot and D1 export. Use `fetch` to acquire inputs separately or `build` to
rebuild offline. Commands accept `--lock`, `--raw` and `--output` overrides.

The builder checks byte counts, SHA-256 hashes, integrity and foreign keys.
It records the input revisions, checksums and coverage alongside
`steam.sqlite` and `d1.sql`. It updates `dist/current.json` after a complete
build passes verification. Keep prior snapshots usable for rollback and
compare coverage and validation across revisions. Publication follows the
clearance for each release.

## Check or rank games locally

The offline CLI also provides a **legacy baseline** for evaluation. It uses
the explicit requirements scorer and produces its own compatibility statuses
and ranking. The website's full-catalogue path uses the approximate scorer.

```sh
snapshot_id=$(python -c 'import json; print(json.load(open("dist/current.json"))["snapshot_id"])')
database="dist/$snapshot_id/steam.sqlite"
node runtime/recommend.mjs check "$database" \
  '{"cpu":"Intel Core i5-8250U","gpu":"Intel UHD 620","ramMiB":8192}' 1137450
node runtime/recommend.mjs recommend "$database" \
  '{"cpu":"Intel Core i5-8250U","gpu":"Intel UHD 620","ramMiB":8192,"preferences":["Adventure","Point & Click"]}' 10
```

The CLI accepts installed RAM in MiB, a single `gpu` or multiple `gpus`, and
separate Windows, macOS and Linux publisher requirements. Windows is the default.
[Hardware evidence and legacy scoring details](docs/hardware-performance.md)

## Run tests

```sh
python -m unittest discover -s tests -v
npm test
npm ci
npx playwright install chromium
npm run test:e2e
```

The Node and Python suites cover ingestion, provenance, compatibility and serving.
Browser tests exercise the demo and an empty-catalogue server. The
[test audit](docs/repository-reset-audit.md#tests-and-evaluation) identifies
which older assertions belong to baseline and release tests.
