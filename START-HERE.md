# Open LowSpec on your laptop

1. Extract the ZIP.
2. Install Node.js 24 LTS from https://nodejs.org/ if Node is missing.
3. In VS Code, select File → Open Folder and choose the extracted LowSpec folder.
4. Open Terminal → New Terminal. Run `npm run dev`.
5. Visit http://127.0.0.1:3000/ in your browser. Press Ctrl+C in the terminal to stop it.

Select **Try an example** to browse real Steam games using sample hardware.
The included release needs no npm dependencies or Python. For full-catalogue
search with the rebuilt private catalogue, use `npm run dev:private` and open
http://127.0.0.1:3030/. See the [deployment guide](docs/deployment.md) for the
private build commands.

Use `npm test` for the Node tests. For browser tests, run `npm ci`,
`npx playwright install chromium`, and `npm run test:e2e`.

The tracked serving catalogue is the approved public release. Project data
provenance is in [data sources and rights](docs/data-sources.md). Product
decisions follow the [product specification](docs/PRODUCT_SPEC.md).
