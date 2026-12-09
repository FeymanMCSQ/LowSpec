import { createServer } from "node:http";
import { Readable } from "node:stream";
import { readFile } from "node:fs/promises";
import { LOCAL_CATALOGUE } from "../web/catalogue.mjs";
import worker from "../web/worker.mjs";

const root = new URL("../", import.meta.url);
const files = new Map([
  ["/", ["index.html", "text/html; charset=utf-8"]],
  ["/styles.css", ["styles.css", "text/css; charset=utf-8"]],
  ["/app.mjs", ["app.mjs", "text/javascript; charset=utf-8"]],
  ["/assets/desk.webp", ["assets/desk.webp", "image/webp"]],
  ["/assets/icon.png", ["assets/icon.png", "image/png"]],
  ["/assets/space-grotesk.ttf", ["assets/space-grotesk.ttf", "font/ttf"]],
  ["/assets/OFL-space-grotesk.txt", ["assets/OFL-space-grotesk.txt", "text/plain; charset=utf-8"]],
]);
const headers = {
  "Content-Security-Policy": "default-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "X-Robots-Tag": "noindex, nofollow",
};
const host = process.env.LOWSPEC_HOST || "127.0.0.1";
const port = Number(process.env.LOWSPEC_PORT || 3000);
let database;

async function openDatabase() {
  const { DatabaseSync } = await import("node:sqlite");
  const path = process.env.LOWSPEC_DB;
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
  ANALYTICS_SAMPLE_RATE: process.env.ANALYTICS_SAMPLE_RATE,
  DB: {
    prepare(sql) {
      let args = [];
      async function statement() {
        database ??= openDatabase().catch((error) => {
          database = undefined;
          throw error;
        });
        return (await database).prepare(sql);
      }
      return {
        bind(...values) { args = values; return this; },
        async first() { return (await statement()).get(...args) ?? null; },
        async all() { return { results: (await statement()).all(...args) }; },
        async run() { return { meta: (await statement()).run(...args) }; },
      };
    },
  },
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
