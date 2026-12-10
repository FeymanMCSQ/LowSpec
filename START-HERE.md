# Open LowSpec on your laptop

1. Extract the ZIP.
2. Install Node.js 24 LTS from https://nodejs.org/ if Node is missing.
3. In VS Code, select File → Open Folder and choose the extracted LowSpec folder.
4. Open Terminal → New Terminal. Run `npm run dev`.
5. Visit http://127.0.0.1:3000/ in your browser. Press Ctrl+C in the terminal to stop it.

Browse games immediately or select **Try an example** to see how matching works.
The included release needs no npm dependencies or Python. For private
evaluation, prepare the pinned catalogue with `npm run prepare:release`,
then use `npm run dev:private` and open http://127.0.0.1:3030/.
[Release and deployment guide](docs/deployment.md)

Use `npm test` for the Node tests. For browser tests, run `npm ci`,
`npx playwright install chromium`, and `npm run test:e2e`.

The tracked serving catalogue is the approved public release. Project data
provenance is in [data sources and rights](docs/data-sources.md). Product
decisions follow the [product specification](docs/PRODUCT_SPEC.md).
