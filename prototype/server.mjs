import { createServer } from "node:http";
import { Readable } from "node:stream";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { LOCAL_CATALOGUE } from "../web/catalogue.mjs";
import { sqliteBinding } from "../web/sqlite-binding.mjs";
import { openReleaseDatabase } from "../web/release-database.mjs";
import worker from "../web/worker.mjs";

const root = new URL("../", import.meta.url);
const files = new Map([
  ["/", ["index.html", "text/html; charset=utf-8"]],
  ["/styles.css", ["styles.css", "text/css; charset=utf-8"]],
  ["/app.mjs", ["app.mjs", "text/javascript; charset=utf-8"]],
  ["/game.html", ["game.html", "text/html; charset=utf-8"]],
  ["/game.mjs", ["game.mjs", "text/javascript; charset=utf-8"]],
  ["/game-ui.mjs", ["game-ui.mjs", "text/javascript; charset=utf-8"]],
  ["/evidence.mjs", ["evidence.mjs", "text/javascript; charset=utf-8"]],
  ["/dxdiag.mjs", ["dxdiag.mjs", "text/javascript; charset=utf-8"]],
  ["/assets/desk.webp", ["assets/desk.webp", "image/webp"]],
  ["/assets/icon.png", ["assets/icon.png", "image/png"]],
  ["/assets/space-grotesk.ttf", ["assets/space-grotesk.ttf", "font/ttf"]],
  ["/assets/OFL-space-grotesk.txt", ["assets/OFL-space-grotesk.txt", "text/plain; charset=utf-8"]],
  ["/downloads/LowSpecHardware.exe", ["downloads/LowSpecHardware.exe", "application/octet-stream"]],
]);
const headers = {
  "Content-Security-Policy": "default-src 'self'; img-src 'self' https://*.steamstatic.com; object-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "X-Robots-Tag": "noindex, nofollow",
};
const privatePreview = process.argv.includes("--private-preview");
const host = privatePreview ? "127.0.0.1" : process.env.LOWSPEC_HOST || "127.0.0.1";
const port = Number(process.env.LOWSPEC_PORT || (privatePreview ? 3030 : 3000));
const repairedCatalogue = new URL(".dist/private-recommendations.sqlite", root);
const originalPreview = new URL(".dist/private-visual-catalogue.sqlite", root);
const path = privatePreview
  ? fileURLToPath(existsSync(repairedCatalogue) ? repairedCatalogue : originalPreview)
  : process.env.LOWSPEC_DB;
const releaseFile = new URL("web/releases/catalogue.sqlite", root);
const useRelease = !path && process.env.LOWSPEC_EMPTY !== "1" &&
  !process.argv.includes("--demo") && existsSync(releaseFile);
if (privatePreview && !existsSync(path)) {
  console.error("Private catalogue missing. Build .dist/private-visual-catalogue.sqlite using docs/deployment.md.");
  process.exit(1);
}
async function openDatabase() {
  if (useRelease) return openReleaseDatabase(true);
  const { DatabaseSync } = await import("node:sqlite");
  const db = new DatabaseSync(path || ":memory:");
  try {
    db.exec(await readFile(new URL("web/schema.sql", root), "utf8"));
    if (!path && process.env.LOWSPEC_EMPTY !== "1") {
      db.exec(await readFile(new URL("web/demo.sql", root), "utf8"));
    }
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}

const env = {
  [LOCAL_CATALOGUE]: ["127.0.0.1", "localhost", "::1"].includes(host),
  READ_ONLY: useRelease,
  ANALYTICS_SAMPLE_RATE: process.env.ANALYTICS_SAMPLE_RATE,
  DB: sqliteBinding(openDatabase),
  ASSETS: {
    async fetch(request) {
      if (!["GET", "HEAD"].includes(request.method)) return new Response(null, { status: 405 });
      const file = files.get(new URL(request.url).pathname);
      if (!file) return new Response("Page not found.", { status: 404, headers });
      const [name, type] = file;
      return new Response(request.method === "HEAD" ? null : await readFile(new URL(`prototype/public/${name}`, root)), {
        headers: { ...headers, "Content-Type": type },
      });
    },
  },
};

createServer(async (incoming, outgoing) => {
  try {
    const url = new URL(incoming.url, `http://${incoming.headers.host || `${host}:${port}`}`);
    const init = { method: incoming.method, headers: incoming.headers };
    if (!["GET", "HEAD"].includes(init.method)) {
      init.body = Readable.toWeb(incoming);
      init.duplex = "half";
    }
    const response = await worker.fetch(new Request(url, init), env, { waitUntil() {} });
    outgoing.writeHead(response.status, Object.fromEntries(response.headers));
    if (response.body) Readable.fromWeb(response.body).pipe(outgoing);
    else outgoing.end();
  } catch (error) {
    console.error("LowSpec request failed", error.name);
    outgoing.writeHead(500, headers).end("The request could not be completed.");
  }
}).listen(port, host, () => console.log(`LowSpec ready on http://${host}:${port}`));
