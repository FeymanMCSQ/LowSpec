# LowSpec local development and Cloudflare staging

## Open the site locally

Use Node.js 24 LTS, then run `npm run dev` and open
http://127.0.0.1:3000/. The app includes 13 fictional games with example
requirements. Try the example hardware and switch from **Recommended** to
**Potentially playable** to see how borderline matches are presented.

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

## Windows hardware helper

Run `./windows/build.ps1` from PowerShell on Windows to compile the helper
with the system .NET Framework compiler. It uses WMI for CPU and graphics
names and the Windows physical-memory API for installed RAM. There are no
third-party dependencies. The resulting `LowSpecHardware.exe` is served from
`prototype/public/downloads/`.

The first run asks to install for the signed-in Windows account. It copies
the executable to `%LOCALAPPDATA%\LowSpec`, registers the
`lowspec-hardware:` protocol under that user's registry, and opens the demo
with the detected specs. Installation requires no administrator access or
background process. Use **Detect and find games** on subsequent visits.
The demo hostname and the two loopback development URLs on port 3000 are
explicitly allowed. To support a different hostname, update both the native
protocol mapping and the website link and rebuild the helper.

The helper returns the specs in a URL fragment, which the website clears
after reading. A single-use browser token enables automatic search only after
the visitor requests detection and LowSpec matches all three parts with one
graphics adapter. On hybrid systems or with unmatched hardware, the form
asks the visitor to review or complete the choices. Search sends selected
hardware to the game API through the ordinary search request.

The shipped preview executable is unsigned. For wider distribution, sign
the release binary. To remove the per-user protocol registration, run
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

### Vercel demo

`vercel.json` serves the homepage from `prototype/public`. The functions in
`api/` run the fictional catalogue in read-only, in-memory SQLite on Node.js
24. A Vercel project connected to this repository can use this demo without
Cloudflare credentials. Feedback and visit analytics are available in the
Cloudflare deployment with D1. Vercel builds only the fictional fixture into
the functions and does not need the bundled Steam files.

## Traffic and data handling

- Static assets are served directly. Only API requests run the Worker.
- Each search checks the catalogue marker with a primary-key lookup. A cold
  search reads three indexed lists of up to 24 titles each. The lists cover
  the selected genre and budget, exact CPU requirements, and exact GPU
  requirements. The export balances broadly popular and lightweight picks in
  the browse list. Titles and matching measurements use indexed lookups.
- Hardware choices come from the bundled hardware reference and explicit
  specification records. The site currently supports Windows discovery.
- Search scores at most 72 unique games, then paginates in groups of eight.
  The result count is scoped to the shortlist. Long-tail titles and qualifying
  titles beyond the shortlist may be absent. The application performs zero
  catalogue-wide counts or scans at request time.
- Warm isolates reuse rankings for two minutes. Cloudflare's edge cache
  stores equivalent successful pages for five minutes where Cache API
  caching is available. Cache keys contain the data revision and
  `CACHE_VERSION`. Increment that variable when changing search semantics or
  replacing data under the same revision. Browser and proxy responses use
  `private, no-store`.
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
real staging traffic before a release. The design bounds per-request work.
Free-tier capacity depends on request mix, edge cache hit rates, and traffic.
[D1 pricing and quotas](https://developers.cloudflare.com/d1/platform/pricing/)

## Data rights and promotion

**Import only the fictional fixture into staging with the current repository.**
The bundled Steam catalogue, derived requirements, prices, reviews, and related
snapshot material are for private local evaluation. Third-party dataset
licenses leave the underlying Valve and publisher distribution rights
unresolved. The exporter refuses to produce a D1 import from a snapshot
with unresolved redistribution clearance. The Cloudflare Worker also refuses
to serve catalogue rows marked private. The Node development server supports
private snapshots on loopback.

Once the relevant fields and benchmark evidence have documented distribution
rights, rebuild from those sources and verify the snapshot's clearance marker.
Use a fresh D1 database and import the reduced serving export, then check data
and change the binding. Keep the previous database for rollback.

```sh
python -m web.export_catalogue .dist/lowspec-cleared.sqlite --snapshot dist/VERIFIED_SNAPSHOT_ID --d1-sql .dist/lowspec-cleared.sql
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
