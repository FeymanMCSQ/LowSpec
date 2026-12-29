import { createServer } from "node:http";
import { Readable } from "node:stream";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { extname, resolve } from "node:path";
import { LOCAL_CATALOGUE } from "../web/catalogue.mjs";
import { sqliteBinding } from "../web/sqlite-binding.mjs";
import { openReleaseDatabase, releaseDirectory } from "../web/release-database.mjs";
import worker from "../web/worker.mjs";

const root = new URL("../", import.meta.url);
const staticFiles = new URL("prototype/public/", root);
const types = new Map([
  [".html", "text/html; charset=utf-8"], [".css", "text/css; charset=utf-8"],
  [".js", "text/javascript; charset=utf-8"], [".mjs", "text/javascript; charset=utf-8"],
  [".json", "application/json; charset=utf-8"], [".txt", "text/plain; charset=utf-8"],
  [".svg", "image/svg+xml"], [".png", "image/png"], [".webp", "image/webp"], [".jpg", "image/jpeg"],
  [".woff2", "font/woff2"], [".exe", "application/octet-stream"],
]);
const publicPath = /^\/(?:(?:assets|downloads|data)\/)?[A-Za-z0-9_][A-Za-z0-9_.-]*$/;
const headers = {
  "Content-Security-Policy": "default-src 'self'; img-src 'self' https://*.steamstatic.com; object-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "X-Robots-Tag": "noindex, nofollow",
};
const privatePreview = process.argv.includes("--private-preview");
const demo = process.argv.includes("--demo");
const empty = process.env.LOWSPEC_EMPTY === "1";
const host = privatePreview ? "127.0.0.1" : process.env.LOWSPEC_HOST || "127.0.0.1";
const port = Number(process.env.LOWSPEC_PORT || (privatePreview ? 3030 : 3000));
const path = privatePreview
  ? process.env.LOWSPEC_PRIVATE_DB || fileURLToPath(new URL(".dist/private-recommendations.sqlite", root))
  : process.env.LOWSPEC_DB;
const bundleDirectory = process.env.LOWSPEC_RELEASE_DIR || releaseDirectory;
const releaseFile = resolve(bundleDirectory, "catalogue.sqlite");
const useRelease = !path && !empty && !demo && existsSync(releaseFile);
async function openDatabase() {
  if (useRelease) return openReleaseDatabase(true, bundleDirectory);
  const { DatabaseSync } = await import("node:sqlite");
  const missingPrivate = privatePreview && !existsSync(path);
  if (missingPrivate) {
    console.error("Private catalogue missing. Run npm run prepare:release with the pinned source files available.");
  }
  const db = new DatabaseSync(missingPrivate ? ":memory:" : path || ":memory:");
  try {
    db.exec(await readFile(new URL("web/schema.sql", root), "utf8"));
    if (!path && !empty && demo) {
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
      const pathname = new URL(request.url).pathname;
      const name = pathname === "/" ? "/index.html" : pathname;
      const type = types.get(extname(name));
      if (!type || !publicPath.test(name)) return new Response("Page not found.", { status: 404, headers });
      try {
        const body = await readFile(new URL(name.slice(1), staticFiles));
        return new Response(request.method === "HEAD" ? null : body, { headers: { ...headers, "Content-Type": type } });
      } catch (error) {
        if (error.code === "ENOENT") return new Response("Page not found.", { status: 404, headers });
        throw error;
      }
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
