# Open LowSpec on your laptop

1. Extract the ZIP.
2. Install Node.js 24 LTS from https://nodejs.org/ if Node is missing.
3. In VS Code, select File → Open Folder and choose the extracted LowSpec folder.
4. Open Terminal → New Terminal. Run `npm run dev`.
5. Visit http://127.0.0.1:3000/ in your browser. Press Ctrl+C in the terminal to stop it.

Select **Try an example** for a quick tour with fictional games. The demo needs
no npm dependencies or Python. See [deployment.md](docs/deployment.md) for
local Steam catalogue browsing and Cloudflare staging.

Use `npm test` for the Node tests. For browser tests, run `npm ci`,
`npx playwright install chromium`, and `npm run test:e2e`.

Use the bundled catalogue and validation data for private local evaluation.
The source and licence details are in docs/data-sources.md and
docs/hardware-performance.md. The ZIP contains the current built snapshot.
