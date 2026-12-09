# Open LowSpec on your laptop

1. Extract the ZIP.
2. Install Node.js 24 LTS from https://nodejs.org/ if Node is missing.
3. In VS Code, select File → Open Folder and choose the extracted LowSpec folder.
4. Open Terminal → New Terminal. Run `npm start` (or `node prototype/server.mjs`).
5. Visit http://127.0.0.1:3000/ in your browser. Press Ctrl+C in the terminal to stop it.

The bundled SQLite catalogue and discovery index let the app run locally without
installing npm dependencies or rebuilding the database. Python 3.12+ is used if
you want to rebuild data or run the Python tests. With Python installed, run
`python -m steam_pipeline update` to obtain the pinned raw inputs, then run
`npm run prepare:data` to refresh the discovery index. The initial rebuild
downloads about 724 MB. See README.md for details.

Use `npm test` for the Node tests. For browser tests, run `npm ci`,
`npx playwright install chromium`, and `npm run test:e2e`.

Use the bundled catalogue and validation data for private local evaluation.
The source and licence details are in docs/data-sources.md and
docs/hardware-performance.md. The ZIP contains the current built snapshot.
