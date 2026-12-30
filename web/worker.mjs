import {
  LOCAL_CATALOGUE, catalogueFilters, catalogueInfo, measuredHardware, needsMeasuredHardware,
  options, pageOf, pageSize, rankGames, searchParams,
} from "./catalogue.mjs";
import { searchIndexed } from "./indexed-search.mjs";
import preferences from "./preferences.json" with { type: "json" };
import { browseCatalogue, discoveryFeatures, searchCatalogue, suggestTitles } from "./full-discovery.mjs";
import { ASSESSMENT_VERSION } from "../prototype/performance/assessment.mjs";
import { MODEL_VERSION } from "../prototype/performance/model.mjs";
import { enrichPage, gameDetails, genreCollections, hasGameMetadata } from "./game-metadata.mjs";
import { renderGamePageHtml } from "./game-seo.mjs";
import { EXPORT_PAGE_SIZE, gameCsv, gameJson } from "./game-export.mjs";
import { handleReportsRequest } from "./community-reports.mjs";

const UNAVAILABLE = "Game recommendations are temporarily unavailable. Please try again shortly.";
const OUTCOMES = new Set(["played", "performance_issues", "would_not_launch"]);
const SECURITY = {
  "Cache-Control": "private, no-store",
  "Content-Security-Policy": "default-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
  "X-Robots-Tag": "noindex, nofollow",
};
const STATS_CACHE_MS = 120_000;
const ranksByDatabase = new WeakMap();

function json(request, status, value, headers = {}) {
  return new Response(request.method === "HEAD" ? null : JSON.stringify(value), {
    status, headers: { ...SECURITY, "Content-Type": "application/json; charset=utf-8", ...headers },
  });
}

async function cachedRanks(db, info, config) {
  const { page, view, browseFallback, ...hardwareAndFilters } = config;
  const key = JSON.stringify([info.revision, info.mode, hardwareAndFilters]);
  let cache = ranksByDatabase.get(db);
  if (!cache) {
    cache = new Map();
    ranksByDatabase.set(db, cache);
  }
  const hit = cache.get(key);
  if (hit?.expiry > Date.now()) return hit.value;
  cache.delete(key);
  const value = rankGames(db, info, config);
  cache.set(key, { value, expiry: Date.now() + STATS_CACHE_MS });
  if (cache.size > 16) cache.delete(cache.keys().next().value);
  try {
    return await value;
  } catch (error) {
    if (cache.get(key)?.value === value) cache.delete(key);
    throw error;
  }
}

async function readSmallJson(request) {
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json" || !request.body) return null;
  const reader = request.body.getReader();
  const buffer = new Uint8Array(256);
  let size = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (size + value.length > buffer.length) {
        await reader.cancel();
        return null;
      }
      buffer.set(value, size);
      size += value.length;
    }
    return JSON.parse(new TextDecoder().decode(buffer.subarray(0, size)));
  } catch {
    return null;
  }
}

async function record(request, env, url) {
  const analytics = url.pathname === "/api/analytics";
  if (request.headers.get("Origin") !== url.origin) return json(request, 403, { error: "Same-origin requests only." });
  if (analytics && (request.headers.get("DNT") === "1" || request.headers.get("Sec-GPC") === "1")) {
    return new Response(null, { status: 204, headers: SECURITY });
  }
  const body = await readSmallJson(request);
  if (!body || (analytics ? body.event !== "page_view" :
    !Number.isSafeInteger(body.appid) || body.appid < 1 || !OUTCOMES.has(body.outcome))) {
    return json(request, 400, { error: "Invalid submission." });
  }
  if (analytics && Math.random() >= Number(env.ANALYTICS_SAMPLE_RATE ?? 0.05)) {
    return new Response(null, { status: 204, headers: SECURITY });
  }
  if (env.WRITE_LIMITER) {
    // Cloudflare uses this key for rate limiting. It is never written to D1.
    const key = request.headers.get("CF-Connecting-IP") || "unidentified";
    const { success } = await env.WRITE_LIMITER.limit({ key });
    if (!success) return json(request, 429, { error: "Please wait before submitting again." });
  }
  if (!await catalogueInfo(env.DB, env[LOCAL_CATALOGUE])) return json(request, 503, { error: UNAVAILABLE });
  if (analytics) {
    await env.DB.prepare(`
      INSERT INTO daily_events (day, event, count) VALUES (date('now'), 'page_view', 1)
      ON CONFLICT (day, event) DO UPDATE SET count = count + 1
    `).run();
    return new Response(null, { status: 204, headers: SECURITY });
  }
  const result = await env.DB.prepare(`
    INSERT INTO feedback (appid, outcome, count)
    SELECT appid, ?, 1 FROM titles WHERE appid = ?
    ON CONFLICT (appid, outcome) DO UPDATE SET count = count + 1
  `).bind(body.outcome, body.appid).run();
  return result.meta.changes ? json(request, 201, { saved: true }) : json(request, 404, { error: "Game not found." });
}

export default {
  async fetch(request, env, context) {
    const url = new URL(request.url);
    const { pathname } = url;
    const gamePageMatch = /^\/game\/([1-9]\d*)$/.exec(pathname);
    const isGameHtmlRoute = Boolean(gamePageMatch && typeof env.GAME_HTML === "string");
    if (gamePageMatch && !isGameHtmlRoute) {
      return env.ASSETS.fetch(new Request(new URL("/game.html", url), request));
    }
    if (!isGameHtmlRoute && !pathname.startsWith("/api/")) return env.ASSETS.fetch(request);
    if (pathname === "/api/reports") return handleReportsRequest(request, env);
    const isWrite = pathname === "/api/analytics" || pathname === "/api/feedback";
    const isRead = isGameHtmlRoute || ["/api/options", "/api/games", "/api/game"].includes(pathname);
    if (!isRead && (!isWrite || env.READ_ONLY)) return json(request, 404, { error: "Page not found." });
    const allowed = isWrite ? ["POST"] : ["GET", "HEAD"];
    if (!allowed.includes(request.method)) {
      return json(request, 405, { error: "Method not allowed." }, { Allow: allowed.join(", ") });
    }
    try {
      if (isWrite) return await record(request, env, url);
      const info = await catalogueInfo(env.DB, env[LOCAL_CATALOGUE]);
      if (!info) return json(request, 503, { error: UNAVAILABLE });
      if (pathname === "/api/options") {
        const { complete, indexedGenres } = await discoveryFeatures(env.DB);
        const [measured, gameMetadata, collections] = await Promise.all([
          measuredHardware(env.DB, info.revision), hasGameMetadata(env.DB, info), genreCollections(env.DB, info, indexedGenres),
        ]);
        return json(request, 200, {
          ...options(info, measured), gameMetadata, readOnly: env.READ_ONLY === true, completeCatalogue: complete,
          genres: [...new Set([...info.genres, ...collections.map(({ genre }) => genre)])].sort((a, b) => a.localeCompare(b, "en")),
          genreCollections: collections.map(({ bit, version, ...collection }) => collection),
          preferences: complete && indexedGenres ? preferences : [],
        });
      }
      const detail = isGameHtmlRoute || pathname === "/api/game";
      const format = url.searchParams.get("format");
      if (format && (pathname !== "/api/games" || !["csv", "json"].includes(format))) {
        return json(request, 400, { error: "Choose a supported export format." });
      }
      const exportFormat = format === "csv" || format === "json" ? format : null;
      const browse = !detail && url.searchParams.get("browse") === "1";
      const appid = Number(isGameHtmlRoute ? gamePageMatch[1] : url.searchParams.get("appid"));
      if (detail && (!Number.isSafeInteger(appid) || appid < 1)) {
        return json(request, 400, { error: "Choose a valid Steam AppID." });
      }
      const useHardware = !browse && !isGameHtmlRoute && (!detail || ["cpu", "gpu", "ram", "modernDirectX"].some((key) => url.searchParams.has(key)));
      const measured = useHardware && needsMeasuredHardware(url.searchParams)
        ? await measuredHardware(env.DB, info.revision) : undefined;
      if (detail) {
        const renderHtml = (isGameHtmlRoute || url.searchParams.get("render") === "html") && typeof env.GAME_HTML === "string";
        const config = !renderHtml && useHardware ? searchParams(url.searchParams, info, measured) : null;
        const game = await gameDetails(env.DB, info, appid, config, env.READ_ONLY === true);
        if (renderHtml) {
          const html = renderGamePageHtml(env.GAME_HTML, game, appid);
          return new Response(request.method === "HEAD" ? null : html, {
            status: game ? 200 : 404,
            headers: {
              "Content-Type": "text/html; charset=utf-8",
              "Content-Security-Policy": "default-src 'self'; script-src 'self' https://www.googletagmanager.com; connect-src 'self' https://www.google-analytics.com https://region1.google-analytics.com https://*.google-analytics.com; img-src 'self' https://*.steamstatic.com; object-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
              "Referrer-Policy": "no-referrer",
              "X-Content-Type-Options": "nosniff",
              ...(game
                ? { "Cache-Control": "public, s-maxage=86400, stale-while-revalidate=604800" }
                : { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex, nofollow" }),
            },
          });
        }
        return game ? json(request, 200, game) : json(request, 404, { error: "Game not found in this catalogue." });
      }
      const { complete, indexedGenres } = await discoveryFeatures(env.DB);
      if (url.searchParams.get("suggest") === "1") {
        const q = (url.searchParams.get("title") || "").trim();
        if (!complete || q.length < 2) return json(request, 200, { items: [] });
        const items = await suggestTitles(env.DB, q, 6);
        return json(request, 200, { items }, { "Cache-Control": "public, max-age=300" });
      }
      if (browse && !complete) return json(request, 400, { error: "This catalogue requires a hardware setup." });
      const collections = indexedGenres ? await genreCollections(env.DB, info, indexedGenres) : [];
      info.genres.push(...collections.map(c => c.genre));
      const config = browse ? { ...catalogueFilters(url.searchParams, info), browse }
        : searchParams(url.searchParams, info, measured);
      const selected = collections.filter(c => config.genres.includes(c.genre));
      if ((!indexedGenres && (config.sort !== "best" || config.fromYear || config.toYear || config.prefer.length)) ||
          (config.genres.length > 1 && selected.length !== config.genres.length)) {
        throw new RangeError("These filters need indexed catalogue entries.");
      }
      // Genre bits extend beyond JavaScript's 32-bit bitwise operations.
      const mask = selected.reduce((sum, c) => sum + c.bit, 0);
      config.ranked = complete && indexedGenres;
      const cacheURL = new URL("/api/games", url);
      cacheURL.search = new URLSearchParams({ revision: info.revision, mode: info.mode,
        version: env.CACHE_VERSION ?? "1", assessment: ASSESSMENT_VERSION, complete, hardwareModel: MODEL_VERSION,
        genreIndex: collections[0]?.version ?? "", ...config, genres: JSON.stringify(config.genres) });
      const edgeKey = new Request(cacheURL);
      const cache = info.mode === "private" || exportFormat ? undefined : globalThis.caches?.default;
      const hit = await cache?.match(edgeKey).catch(() => null);
      const data = hit ? await hit.json() : (
        browse ? await browseCatalogue(env.DB, config, mask, exportFormat ? EXPORT_PAGE_SIZE : undefined)
          : complete ? await searchCatalogue(env.DB, info, config, mask, exportFormat ? EXPORT_PAGE_SIZE : undefined)
          : await searchIndexed(env.DB, info, config, exportFormat ? EXPORT_PAGE_SIZE : undefined)
            ?? pageOf(await cachedRanks(env.DB, info, config), config, exportFormat ? EXPORT_PAGE_SIZE : pageSize(info))
      );
      if (cache && !hit) {
        context.waitUntil(cache.put(edgeKey, new Response(JSON.stringify(data), {
          headers: { "Cache-Control": "public, max-age=300" },
        })).catch(() => {}));
      }
      const enriched = await enrichPage(env.DB, info, data);
      if (exportFormat) {
        const isCsv = exportFormat === "csv";
        const body = request.method === "HEAD" ? null
          : isCsv ? gameCsv(enriched, info, config, ASSESSMENT_VERSION)
          : `${JSON.stringify(gameJson(enriched, info, config, ASSESSMENT_VERSION), null, 2)}\n`;
        return new Response(body, {
          headers: {
            ...SECURITY, "Content-Type": isCsv ? "text/csv; charset=utf-8" : "application/json; charset=utf-8",
            "Content-Disposition": `attachment; filename="lowspec-games-part-${data.page}.${exportFormat}"`,
            "X-Export-Page": String(data.page), "X-Export-Pages": String(data.pages), "X-Export-Rows": String(data.shown),
            "X-Export-Count": String(data.items.length),
            "X-Catalogue-Snapshot": info.revision,
          },
        });
      }
      return json(request, 200, enriched);
    } catch (error) {
      if (error instanceof RangeError) return json(request, 400, { error: error.message });
      console.error("LowSpec database operation failed", error.name);
      return json(request, 503, { error: UNAVAILABLE });
    }
  },
};
