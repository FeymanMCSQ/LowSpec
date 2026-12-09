import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { openDiscovery } from "./discovery.mjs";

const app = openDiscovery();
const host = process.env.LOWSPEC_HOST || "127.0.0.1";
const port = Number(process.env.LOWSPEC_PORT || 3000);
const publicFiles = new Map([
  ["/", ["index.html", "text/html; charset=utf-8"]],
  ["/styles.css", ["styles.css", "text/css; charset=utf-8"]],
  ["/app.mjs", ["app.mjs", "text/javascript; charset=utf-8"]],
  ["/assets/desk.webp", ["assets/desk.webp", "image/webp"]],
  ["/assets/space-grotesk.ttf", ["assets/space-grotesk.ttf", "font/ttf"]],
  ["/assets/OFL-space-grotesk.txt", ["assets/OFL-space-grotesk.txt", "text/plain; charset=utf-8"]],
]);
const COMMON_HEADERS = {
  "Cache-Control": "private, no-store",
  "Content-Security-Policy": "default-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
  "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer",
  "X-Robots-Tag": "noindex, nofollow",
};

const server = createServer((request, response) => {
  function send(code, type, payload) {
    response.writeHead(code, { ...COMMON_HEADERS, "Content-Type": type });
    response.end(request.method === "HEAD" ? undefined : payload);
  }
  const json = (code, value) => send(code, "application/json; charset=utf-8", JSON.stringify(value));
  if (request.method !== "GET" && request.method !== "HEAD") {
    response.setHeader("Allow", "GET, HEAD");
    return json(405, { error: "Method not allowed." });
  }
  try {
    const url = new URL(request.url, "http://localhost");
    if (url.pathname === "/api/options") return json(200, app.options);
    if (url.pathname === "/api/games") return json(200, app.search(Object.fromEntries(url.searchParams)));
    const entry = publicFiles.get(url.pathname);
    if (!entry) return json(404, { error: "Page not found." });
    const [name, type] = entry;
    return send(200, type, readFileSync(new URL(`./public/${name}`, import.meta.url)));
  } catch (error) {
    if (error instanceof RangeError) return json(400, { error: error.message });
    console.error(error);
    return json(500, { error: "The game catalogue is temporarily unavailable." });
  }
});

server.listen(port, host, () => console.log(`LowSpec ready on http://${host}:${port}`));
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => server.close(() => app.close()));
