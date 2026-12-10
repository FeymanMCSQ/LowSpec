# LowSpec development and deployment

This guide describes the available builds and release procedures. Intended
recommendation behaviour is defined in the [product specification](PRODUCT_SPEC.md).

## Open the site locally

Use Node.js 24 LTS, then run `npm run dev` and open
http://127.0.0.1:3000/. The app opens the approved Steam release in read-only
mode. Use `npm run dev -- --demo` to test with thirteen fictional games.

To test an empty catalogue in PowerShell, use a second terminal:

```powershell
$env:LOWSPEC_EMPTY = "1"
$env:LOWSPEC_PORT = "3001"
npm run dev
```

The homepage at http://127.0.0.1:3001/ still returns HTTP 200.
The catalogue APIs return HTTP 503 and the interface offers Retry.

To browse the bundled Steam snapshot locally in PowerShell, use Python 3.12+
and run:

```powershell
python -m web.export_catalogue .dist/lowspec-local.sqlite
$env:LOWSPEC_DB = ".dist/lowspec-local.sqlite"
npm run dev
```

The exporter checks that the snapshot and discovery index have the same
revision. Use a new output filename when rebuilding. The Node process binds
to loopback by default. Keep this local catalogue on loopback.

### Prepare the private artwork and review index

With the pinned FronkonGames CSV in `data/raw` or its checksum subdirectory,
copy the existing discovery index and build a separate SQLite catalogue.
Use the snapshot ID reported in `dist/current.json`.

```powershell
$snapshot = (Get-Content dist/current.json -Raw | ConvertFrom-Json).snapshot_id
python -m prototype.prepare_metadata --enrich "data/discovery/$snapshot.sqlite" --output .dist/private-game-metadata.sqlite
```

The enriched index is stored under the ignored `.dist` directory. It is
private evaluation data. Images load from Steam CDN URLs in the preview.
To recreate the earlier artwork preview for a comparison, export this
index to `.dist/private-visual-catalogue.sqlite` with `--expand-profiles`.

### Build the repaired recommendation catalogue

Use the pinned Windows requirements sources from the snapshot lock and the
private game metadata index from the preceding section.

```powershell
python -m steam_pipeline.reparse_requirements "dist/$snapshot" .dist/private-requirements.sqlite
python -m web.export_catalogue .dist/private-recommendations.sqlite --requirements-db .dist/private-requirements.sqlite --metadata .dist/private-game-metadata.sqlite
npm run dev:private
```

Open http://127.0.0.1:3030/. The private startup command binds to loopback
and prefers the repaired catalogue. When it is absent, startup uses the
older private artwork catalogue if that file is present.
The rebuilt requirements database preserves the original text and unresolved
fields by AppID, platform, requirement tier and source. The serving database
groups identical requirements and indexes the complete Windows title list.
It supports title lookup and full-catalogue **All evidence** pagination.

## Import Windows hardware

The **Import Windows specs** button accepts a text report from the Windows
DirectX Diagnostic Tool. Run `dxdiag`, select **Save All Information**, and
choose the file in LowSpec. The report stays in the browser. LowSpec reads
only the processor, graphics adapter names, and installed memory from the
English report. Search starts when the visitor confirms the populated
hardware. [Microsoft’s DxDiag guide](https://support.microsoft.com/en-gb/windows/hardware/display-graphics/which-version-of-directx-is-on-your-pc)

### Windows helper for preview testing

Run `./windows/build.ps1` from PowerShell on Windows to compile the helper
with the system .NET Framework compiler. It uses WMI for CPU and graphics
names and the Windows physical-memory API for installed RAM. There are no
third-party dependencies. The resulting `LowSpecHardware.exe` is served from
`prototype/public/downloads/`.

The first run asks to install for the signed-in Windows account. It copies
the executable to `%LOCALAPPDATA%\LowSpec`, registers the
`lowspec-hardware:` protocol under that user's registry, and opens LowSpec
with the detected specs. Installation requires no administrator access or
background process. Use **Detect and find games** on subsequent visits.
The public hostname and the two loopback development URLs on port 3000 are
explicitly allowed. To support a different hostname, update both the native
protocol mapping and the website link and rebuild the helper.

The helper returns the specs in a URL fragment, which the website clears
after reading. A single-use browser token enables automatic search only after
the visitor requests detection and LowSpec matches all three parts with one
graphics adapter. On hybrid systems or with unmatched hardware, the form
asks the visitor to review or complete the choices. Search sends selected
hardware to the game API through the ordinary search request.

The optional preview executable is unsigned. For wider distribution, package
it for the Microsoft Store or use a trusted code signing certificate. To
remove the per-user protocol registration, run
`& "$env:LOCALAPPDATA\LowSpec\LowSpecHardware.exe" --unregister`. Then delete
the helper executable from that directory. [Windows app signing and reputation](https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/smartscreen-reputation)

## Run the Cloudflare Worker locally

The same Worker handles API requests in the local Node server and on
Cloudflare. Wrangler runs Worker code with its D1 emulator. Use the all-zero
database ID in the tracked configuration for local emulation.

```sh
npm ci
npx wrangler d1 execute DB --local --file=web/schema.sql
npx wrangler d1 execute DB --local --file=web/demo.sql
npm run dev:worker
```

Open http://127.0.0.1:8787/. Local D1 state lives under `.wrangler/`.
To run the browser tests against Wrangler while exercising the empty-data
state on the separate local Node server, use PowerShell:

```powershell
$env:LOWSPEC_TEST_URL = "http://127.0.0.1:8787"
npm run test:e2e
```

## Deploy demo staging

The tracked configuration disables the `workers.dev` endpoint and version
preview URLs. It contains no route. Prepare a Cloudflare account with Workers
and D1 access, then provision a **fresh** staging database:

```sh
npm ci
npx wrangler login
npx wrangler d1 create lowspec-staging
```

Set `database_id` in `wrangler.toml` to the UUID printed by the command.
Import the serving schema and fictional fixture, then verify the metadata:

```sh
npx wrangler d1 execute DB --remote --file=web/schema.sql
npx wrangler d1 execute DB --remote --file=web/demo.sql
npx wrangler d1 execute DB --remote --command="SELECT revision, mode FROM catalogue WHERE id = 1"
npm run deploy:staging
```

The query should return `demo-v2` and `demo`. To give reviewers access, use
a hostname in your Cloudflare zone. First create a Cloudflare Access
self-hosted application for that hostname with an Allow policy for your
reviewers. Then add the following top-level line near `name` in
`wrangler.toml`, substituting the hostname you protected, and rerun
`npm run deploy:staging`.

```toml
routes = [{ pattern = "staging.example.com", custom_domain = true }]
```

In a signed-out browser, verify that both `/` and `/api/options` require
Access sign-in. After signing in, confirm that the demo notice appears,
search returns fictional titles, and feedback can be submitted. Leave
`workers_dev` and `preview_urls` disabled.

[Wrangler configuration](https://developers.cloudflare.com/workers/wrangler/configuration/) ·
[D1 CLI](https://developers.cloudflare.com/workers/wrangler/commands/d1/) ·
[Cloudflare Access setup](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/self-hosted-public-app/)

## Public Vercel site

`vercel.json` serves the homepage from `prototype/public`. The functions in
`api/` open the approved serving export `web/releases/catalogue.sqlite` as
read-only SQLite on Node.js 24. The catalogue contains game card metadata.
The game detail function also loads the two detail databases. Vercel bundles
them outside the static site directory. Images load from Steam's CDN.
Feedback and visit analytics require the writable Cloudflare D1 deployment.

To reproduce the bundled public export, build the repaired private catalogue
as described above, then run the public export with the original approved
snapshot and discovery index. The release record also pins the approved
normalized compatibility fields and CPU release-era buckets by AppID.

```powershell
$snapshot = '921589ebd591759d3b42c295'
python -m web.export_catalogue .dist/lowspec-release.sqlite --snapshot "dist/$snapshot" --metadata "data/discovery/$snapshot.sqlite" --approval "web/releases/$snapshot-compatibility.json" --compatibility-catalogue .dist/private-recommendations.sqlite
python -m web.export_game_media .dist/public-game-release --catalogue .dist/lowspec-release.sqlite --metadata .dist/private-recommendations.sqlite --approval "web/releases/$snapshot-media.json"
```

Verify cleared mode, catalogue size, and matching compatibility inputs, then
copy all three SQLite files from `.dist/public-game-release` to
`web/releases` together. Run the tests and push the release commit to the
GitHub branch connected to Vercel. Check `/api/options` for `gameMetadata:
true` and open a populated game page in a desktop and mobile browser.

## Traffic and data handling

- Static assets are served directly. Only API requests run the Worker.
- The approved complete export and rebuilt private catalogue share the
  approximate assessor, indexed requirement groups, profile evaluation
  caching and SQLite pagination. Both cover the complete applicable Windows
  catalogue for title search and **All evidence**. Older serving files and the
  demo use the legacy shortlist path.
- The public release and private evaluation share the game catalogue, artwork,
  reviews, and compatibility inputs. Game detail metadata is stored in
  compressed groups and retrieved by AppID.
- Cards show the verdict. Game details show underlying checks, available ranges
  and assumptions. Measured gameplay and modeled estimates are reported separately.
- Legacy ranking caches and eligible Cloudflare edge responses expire.
  Cache keys include the data revision and `CACHE_VERSION`. Increment that
  variable when changing search or replacing serving data under the same
  revision. Browser and proxy responses use `private, no-store`.
- Analytics sample page visits at 5% and store only a UTC date and count.
  The browser preference, Global Privacy Control, and Do Not Track skip visit
  analytics. Feedback increments a counter for a game and one of three
  outcomes. There are no accounts, analytics cookies, or stored request IPs
  or hardware profiles. The Cloudflare write limiter uses the connecting
  IP at the edge. Its per-location limit is an abuse control and does not
  represent a global write quota.

Sample counts and feedback are available to operators through D1:

```sh
npx wrangler d1 execute DB --remote --command="SELECT day, count FROM daily_events ORDER BY day DESC LIMIT 30"
npx wrangler d1 execute DB --remote --command="SELECT appid, outcome, count FROM feedback ORDER BY count DESC LIMIT 30"
```

Inspect D1 `rows_read`, Worker CPU time, cache hits, and write volume with
representative staging traffic before a release. Improve indexing, grouping,
precomputation and pagination where needed to meet the budget. Keep catalogue
scope explicit. Additional infrastructure expenditure requires authorisation.
[D1 pricing and quotas](https://developers.cloudflare.com/d1/platform/pricing/)

## Data rights and promotion

The project owner approved public use of snapshot
`921589ebd591759d3b42c295` and requested promotion of the normalized
compatibility and FronkonGames game display fields. The release records pin
the source data, per-AppID compatibility inputs and media fields. The
public export stores image URLs. Raw publisher requirements text and the
underlying private databases remain scoped to private evaluation.
Other snapshots retain their recorded clearance status.

To reproduce the complete serving format on Cloudflare with the approved data, use a fresh D1 database
and import the serving export, then check the data and switch the binding.
Keep the previous database for rollback.

```powershell
$snapshot = '921589ebd591759d3b42c295'
python -m web.export_catalogue .dist/lowspec-cleared.sqlite --snapshot "dist/$snapshot" --metadata "data/discovery/$snapshot.sqlite" --approval "web/releases/$snapshot-compatibility.json" --compatibility-catalogue .dist/private-recommendations.sqlite --d1-sql .dist/lowspec-cleared.sql
npx wrangler d1 execute DB --remote --file=web/schema.sql
npx wrangler d1 execute DB --remote --file=.dist/lowspec-cleared.sql
npx wrangler d1 execute DB --remote --command="SELECT revision, mode FROM catalogue WHERE id = 1"
npm run deploy:staging
```

Run this promotion sequence with the fresh database ID already in your local
configuration. Verify the `cleared` marker and sample recommendations behind
Access before considering public access. Review current import limits and
usage for the cleared export. [Rights and provenance](data-sources.md) ·
[Benchmark rights](benchmark-and-steam-rights.md) ·
[D1 import limits](https://developers.cloudflare.com/d1/platform/limits/)

## Test

```sh
npm ci
npx playwright install chromium
npm test
npm run test:e2e
```

Playwright runs desktop Chrome and Android phone emulation. It covers hardware
selection, genre and budget, pagination, evidence expansion, borderline
results, feedback, privacy preferences, and an actual empty-catalogue server.
Set `PLAYWRIGHT_CHROMIUM_EXECUTABLE` to use an installed Chromium browser.
