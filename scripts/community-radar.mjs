/**
 * Multi-source LowSpec Community Outreach Radar (Reddit RSS, Steam Discussions, Hacker News, YouTube RSS).
 *
 * Usage:
 *   node scripts/community-radar.mjs [--dry-run] [--state .radar-state.json]
 *
 * Env:
 *   RADAR_DISCORD_WEBHOOK - Discord channel webhook URL (stored in GitHub Actions Secrets).
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CONFIG_PATH = path.join(ROOT, "scripts", "radar-config.json");

const HARDWARE_RULES = [
  { pattern: /\buhd\s*(graphics\s*)?620\b/i, label: "Intel UHD 620", preset: "uhd620" },
  { pattern: /\biris\s*xe\b/i, label: "Intel Iris Xe", preset: "irisxe" },
  { pattern: /\bhd\s*(graphics\s*)?4000\b/i, label: "Intel HD 4000", preset: "hd4000" },
  { pattern: /\bhd\s*(graphics\s*)?(520|620)\b/i, label: "Intel HD 520/620", preset: "hd620" },
  { pattern: /\bvega\s*(8|7|3)\b|\bryzen\s*[35]\s*(3200u|3500u|4500u|5500u)\b/i, label: "AMD Radeon Vega", preset: "vega8" },
  { pattern: /\bintel\s*(u?hd|hd)\s*graphics\b|\bceleron\b|\bintel\s*n100\b/i, label: "Intel Integrated Graphics", preset: "hd620" },
  { pattern: /\b4\s*gb\s*(of\s*)?ram\b/i, label: "4GB RAM", preset: "4gb" },
  { pattern: /\b8\s*gb\s*(of\s*)?ram\b/i, label: "8GB RAM", preset: "8gb" },
  { pattern: /\bintegrated\s*gpu\b|\bintegrated\s*graphics\b|\bno\s*(dedicated\s*)?graphics\s*card\b|\bigpu\b/i, label: "Integrated GPU", preset: "uhd620" },
  { pattern: /\bgt\s*(710|730|1030)\b|\bgtx\s*750\b|\bpotato\s*pc\b|\blow[\s-]*(end|spec)\b/i, label: "Low-End PC", preset: "" },
];

const SOURCE_COLORS = {
  reddit: 0xff4500,
  steam: 0x1b2838,
  hn: 0xff6600,
  youtube: 0xff0000,
};

function decodeHtmlEntities(str) {
  return String(str || "")
    .replaceAll("&amp;", "&")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&#39;", "'")
    .replaceAll("&apos;", "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function detectHardware(text) {
  for (const rule of HARDWARE_RULES) {
    if (rule.pattern.test(text)) {
      return { label: rule.label, preset: rule.preset };
    }
  }
  return null;
}

export function evaluateMatch(item, config) {
  const fullText = `${item.title || ""} ${item.snippet || ""}`;
  const lower = fullText.toLowerCase();

  for (const bad of config.exclude_keywords || []) {
    if (lower.includes(bad.toLowerCase())) return null;
  }

  const hw = detectHardware(fullText);
  const matchedIntents = (config.intent_keywords || []).filter((kw) =>
    lower.includes(kw.toLowerCase())
  );

  // For r/lowendgaming, any game recommendation or "can I run" question is high intent.
  const isLowEndSub = item.source === "reddit" && /^lowendgaming$/i.test(item.sub || "");
  const isSteamSearch = item.source === "steam" && item.fromSearch === true;
  const hasStrongCanRun =
    /\b(can\s+i\s+run\b|can\s+(this|it)\s+(play|run)\b|can (my |this |an? )?(laptop|pc|computer|intel|ryzen|vega|iris|uhd|hd|4gb|8gb)[^.?!]{0,40}\b(run|play)\b|what\s+(?:\w+\s+){0,2}games\s+can\b|will\s+(?:my|this|it)[^.?!]{0,30}\b(run|play)\b|can'?t\s+run|can you run it|on\s+(a\s+)?low[\s-]*(end|spec)\s+pc|games\s+(?:that\s+)?(?:can\s+)?run\s+on\b|games\s+for\s+(?:4gb|8gb|low|intel|vega|iris|potato|integrated|bad\s+laptop))/i.test(
      fullText
    );
  const hasGameWord = /\b(game|games|gaming|steam|fps|play|playable|run|laptop|pc)\b/i.test(fullText);

  if (hasStrongCanRun) {
    return {
      score: hw ? 3 : 2,
      hardware: hw || { label: "Low-Spec PC", preset: "" },
      reasons: matchedIntents.length ? matchedIntents.slice(0, 3) : ["can_it_run"],
    };
  }
  if (hw && matchedIntents.length >= 1 && hasGameWord) {
    return {
      score: 2,
      hardware: hw,
      reasons: matchedIntents.slice(0, 3),
    };
  }
  if (isSteamSearch && (hw || matchedIntents.length >= 1)) {
    return {
      score: 2,
      hardware: hw || { label: "Steam Low-Spec Query", preset: "" },
      reasons: matchedIntents.length ? matchedIntents.slice(0, 3) : ["steam_search"],
    };
  }
  if (isLowEndSub && matchedIntents.length >= 1 && hasGameWord) {
    return {
      score: 1,
      hardware: hw || { label: "Low-End PC", preset: "" },
      reasons: matchedIntents.slice(0, 3),
    };
  }
  if (item.source === "youtube") {
    return {
      score: 2,
      hardware: hw || { label: "YouTube Upload", preset: "" },
      reasons: ["creator_upload"],
    };
  }
  return null;
}

export function parseAtomFeed(xml, { source, sub = "" }) {
  const entries = [];
  const blocks = xml.match(/<entry[\s\S]*?<\/entry>/gi) || [];
  for (const block of blocks) {
    const id = (block.match(/<id>([\s\S]*?)<\/id>/i)?.[1] || "").trim();
    const title = decodeHtmlEntities(block.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || "");
    const link =
      block.match(/<link[^>]+href="([^"]+)"/i)?.[1] ||
      block.match(/<link[^>]+href='([^']+)'/i)?.[1] ||
      "";
    const updated = (
      block.match(/<updated>([\s\S]*?)<\/updated>/i)?.[1] ||
      block.match(/<published>([\s\S]*?)<\/published>/i)?.[1] ||
      ""
    ).trim();
    const rawContent =
      block.match(/<content[^>]*>([\s\S]*?)<\/content>/i)?.[1] ||
      block.match(/<media:description[^>]*>([\s\S]*?)<\/media:description>/i)?.[1] ||
      "";
    const snippet = decodeHtmlEntities(rawContent).slice(0, 320);
    if (!title || !link) continue;
    entries.push({
      id: id || link,
      source,
      sub,
      title,
      url: link,
      snippet,
      timestamp: updated ? Date.parse(updated) : Date.now(),
    });
  }
  return entries;
}

export function parseSteamForumHtml(html, forumName, { fromSearch = false } = {}) {
  const entries = [];
  const seen = new Set();
  const topicRegex =
    /<a[^>]+class="forum_topic_overlay"[^>]+href="([^"]+)"[^>]*>[\s\S]*?<div[^>]+class="forum_topic_name[^"]*"[^>]*>([\s\S]*?)<\/div>/gi;
  let match;
  while ((match = topicRegex.exec(html)) !== null) {
    const url = decodeHtmlEntities(match[1]);
    const title = decodeHtmlEntities(match[2]);
    if (!title || !url || seen.has(url)) continue;
    // Skip game announcement event comments; keep real user discussion threads
    if (/\/eventcomments\//i.test(url)) continue;
    seen.add(url);
    const idMatch = url.match(/\/(\d+)\/?$/);
    const appMatch = url.match(/\/app\/(\d+)\/discussions/i);
    entries.push({
      id: `steam:${idMatch ? idMatch[1] : url}`,
      source: "steam",
      sub: forumName,
      fromSearch,
      appid: appMatch ? appMatch[1] : null,
      title,
      url,
      snippet: "",
      timestamp: Date.now(),
    });
  }
  return entries;
}

async function fetchWithTimeout(url, headers = {}, timeoutMs = 12000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { headers, signal: controller.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.text();
  } finally {
    clearTimeout(timer);
  }
}

async function collectAll(config) {
  const items = [];
  const errors = [];

  const ua = "LowSpecRadar/1.0 (+https://lowspecgames.com)";

  // 1. Reddit via Arctic Shift public API (avoids Reddit HTTP 429 on GitHub Actions IPs)
  for (const sub of config.reddit_subreddits || []) {
    try {
      const raw = await fetchWithTimeout(
        `https://arctic-shift.photon-reddit.com/api/posts/search?subreddit=${encodeURIComponent(
          sub
        )}&limit=25&sort=desc`,
        { "User-Agent": ua }
      );
      const parsed = JSON.parse(raw);
      const rows = Array.isArray(parsed?.data) ? parsed.data : [];
      for (const post of rows) {
        const title = decodeHtmlEntities(post.title || "");
        if (!title || /^\[?\s*(removed|deleted)/i.test(title)) continue;
        const body = decodeHtmlEntities(post.selftext || "");
        if (/^\[?(removed|deleted)\]?$/i.test(body)) continue;
        const permalink = post.permalink
          ? `https://www.reddit.com${post.permalink}`
          : post.url || "";
        if (!permalink) continue;
        items.push({
          id: `reddit:${post.id || permalink}`,
          source: "reddit",
          sub: post.subreddit || sub,
          title,
          url: permalink,
          snippet: body.slice(0, 320),
          timestamp: (post.created_utc || 0) * 1000 || Date.now(),
        });
      }
    } catch (err) {
      errors.push(`reddit:r/${sub} -> ${err.message}`);
    }
  }

  // 2a. Steam Discussions global real-time search across all Steam games
  for (const query of config.steam_search_queries || []) {
    try {
      const searchUrl = `https://steamcommunity.com/discussions/forum/search/?q=${encodeURIComponent(
        query
      )}&sort=time`;
      const html = await fetchWithTimeout(searchUrl, {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/125.0",
      });
      items.push(...parseSteamForumHtml(html, `Steam Search (${query.replaceAll('"', "")})`, { fromSearch: true }));
    } catch (err) {
      errors.push(`steam_search:${query} -> ${err.message}`);
    }
  }

  // 2b. Steam Community Discussions forums
  for (const forum of config.steam_forums || []) {
    try {
      const html = await fetchWithTimeout(forum.url, {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/125.0",
      });
      items.push(...parseSteamForumHtml(html, forum.name));
    } catch (err) {
      errors.push(`steam:${forum.name} -> ${err.message}`);
    }
  }

  // 3. Hacker News (Algolia free public API — last 24h)
  const cutoffSec = Math.floor((Date.now() - (config.max_age_hours || 24) * 3600 * 1000) / 1000);
  for (const q of config.hacker_news_queries || []) {
    try {
      const raw = await fetchWithTimeout(
        `https://hn.algolia.com/api/v1/search_by_date?query=${encodeURIComponent(
          q
        )}&tags=(story,ask_hn)&numericFilters=created_at_i>${cutoffSec}&hitsPerPage=10`,
        { "User-Agent": ua }
      );
      const data = JSON.parse(raw);
      for (const hit of data.hits || []) {
        items.push({
          id: `hn:${hit.objectID}`,
          source: "hn",
          sub: "Hacker News",
          title: hit.title || "",
          url: `https://news.ycombinator.com/item?id=${hit.objectID}`,
          snippet: decodeHtmlEntities(hit.story_text || "").slice(0, 280),
          timestamp: (hit.created_at_i || 0) * 1000,
        });
      }
    } catch (err) {
      errors.push(`hn:${q} -> ${err.message}`);
    }
  }

  // 4. Optional YouTube creator upload RSS feeds
  for (const ch of config.youtube_channels || []) {
    try {
      const xml = await fetchWithTimeout(
        `https://www.youtube.com/feeds/videos.xml?channel_id=${encodeURIComponent(ch.channel_id)}`,
        { "User-Agent": ua }
      );
      items.push(...parseAtomFeed(xml, { source: "youtube", sub: ch.name || ch.channel_id }));
    } catch (err) {
      errors.push(`youtube:${ch.name || ch.channel_id} -> ${err.message}`);
    }
  }

  return { items, errors };
}

export function buildLowSpecReplyUrl(item, hardware) {
  if (item.appid) {
    return `https://lowspecgames.com/game/${item.appid}`;
  }
  const shortId = String(item.id)
    .replace(/[^a-zA-Z0-9]/g, "")
    .slice(-16)
    .toLowerCase();
  const base = `https://lowspecgames.com/r/radar/${item.source}_${shortId || "post"}`;
  return hardware?.preset ? `${base}?p=${hardware.preset}` : base;
}

async function sendDiscordAlerts(webhookUrl, hits) {
  if (!hits.length) return;
  const embeds = hits.map(({ item, match }) => {
    const replyUrl = buildLowSpecReplyUrl(item, match.hardware);
    const where = item.source === "reddit" ? `r/${item.sub}` : item.sub;
    return {
      title: `[${item.source.toUpperCase()} · ${where}] ${item.title}`.slice(0, 250),
      url: item.url,
      color: SOURCE_COLORS[item.source] ?? 0xff8f70,
      description: item.snippet ? item.snippet.slice(0, 220) : "New matching community thread.",
      fields: [
        { name: "Detected Hardware", value: match.hardware.label, inline: true },
        { name: "Match Signal", value: (match.reasons.join(", ") || "low-spec").slice(0, 100), inline: true },
        { name: "Tracked LowSpec Link (copy into reply)", value: replyUrl, inline: false },
      ],
      timestamp: new Date(item.timestamp || Date.now()).toISOString(),
    };
  });

  // Discord allows up to 10 embeds per webhook message
  for (let i = 0; i < embeds.length; i += 10) {
    const res = await fetch(webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        username: "LowSpec Radar",
        content: `Found **${hits.length}** fresh low-spec gaming ${hits.length === 1 ? "post" : "posts"}:`,
        embeds: embeds.slice(i, i + 10),
      }),
    });
    if (!res.ok) {
      throw new Error(`Discord webhook HTTP ${res.status}: ${await res.text()}`);
    }
  }
}

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes("--dry-run");
  const stateIdx = args.indexOf("--state");
  const statePath =
    stateIdx >= 0 && args[stateIdx + 1]
      ? path.resolve(args[stateIdx + 1])
      : path.join(ROOT, ".radar-state.json");

  const config = JSON.parse(fs.readFileSync(CONFIG_PATH, "utf8"));
  const state = fs.existsSync(statePath)
    ? JSON.parse(fs.readFileSync(statePath, "utf8"))
    : { seen: {} };

  const now = Date.now();
  const maxAgeMs = (config.max_age_hours || 24) * 3600 * 1000;

  // Prune seen IDs older than 14 days to keep state tiny
  const pruneCutoff = now - 14 * 24 * 3600 * 1000;
  for (const [k, ts] of Object.entries(state.seen)) {
    if (ts < pruneCutoff) delete state.seen[k];
  }

  const { items, errors } = await collectAll(config);
  const unique = new Map();
  for (const item of items) {
    if (!unique.has(item.id)) unique.set(item.id, item);
  }

  const hits = [];
  for (const item of unique.values()) {
    if (state.seen[item.id]) continue;
    if (item.timestamp && now - item.timestamp > maxAgeMs) continue;
    const match = evaluateMatch(item, config);
    if (match) {
      hits.push({ item, match });
    }
  }

  hits.sort((a, b) => b.match.score - a.match.score || (b.item.timestamp || 0) - (a.item.timestamp || 0));
  const selected = hits.slice(0, config.max_alerts_per_run || 8);

  console.log(
    JSON.stringify(
      {
        scanned: unique.size,
        matched: hits.length,
        sending: selected.length,
        errors,
        dryRun,
      },
      null,
      2
    )
  );

  for (const { item, match } of selected) {
    console.log(
      `  -> [${item.source}:${item.sub}] (${match.hardware.label}) ${item.title} | ${item.url} | reply=${buildLowSpecReplyUrl(item, match.hardware)}`
    );
  }

  if (!dryRun) {
    const webhook = process.env.RADAR_DISCORD_WEBHOOK;
    if (!webhook) {
      console.log(
        "RADAR_DISCORD_WEBHOOK secret not set yet — skipping Discord post. Add it in GitHub Repo Settings -> Secrets -> Actions."
      );
      return;
    }
    if (selected.length > 0) {
      await sendDiscordAlerts(webhook, selected);
      for (const { item } of selected) {
        state.seen[item.id] = now;
      }
      fs.writeFileSync(statePath, JSON.stringify(state, null, 2));
      console.log(`Sent ${selected.length} Discord alert(s) and updated ${statePath}.`);
    }
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
