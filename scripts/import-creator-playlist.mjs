/**
 * Import creator-verified real-world gameplay playlists from YouTube into
 * prototype/public/data/community-tests.json, matched strictly to standalone Steam AppIDs.
 *
 * Usage:
 *   node --experimental-sqlite scripts/import-creator-playlist.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DB_PATH = path.join(ROOT, "web", "releases", "catalogue.sqlite");
const OUT_PATH = path.join(ROOT, "prototype", "public", "data", "community-tests.json");

const CREATORS = [
  {
    id: "lowest-end-gaming",
    name: "Lowest-end gaming",
    channelUrl: "https://www.youtube.com/@Lowestendgaming",
    permission: "Written email permission granted 2026-12-19",
    rig: {
      cpu: "intel core i5-8265u",
      cpuLabel: "Intel Core i5-8265U",
      gpu: "intel uhd graphics 620",
      gpuLabel: "Intel UHD 620",
      ramGb: 16,
      ramNote: "16 GB dual-channel DDR4",
    },
    playlists: [
      { id: "PL7GXx7pWNPJdhcFuFrlRDEUligCmzQcvK", outcome: "playable" },
      { id: "PL7GXx7pWNPJeJPV8rt-q_InnXMpZ3Brvb", outcome: "failed" },
    ],
  },
  {
    id: "gpu-benchmark-library",
    name: "GPU Benchmark Library",
    channelUrl: "https://www.youtube.com/@gamingbenchmarks7309",
    permission: "Written email permission granted 2026-12-26",
    rig: {
      cpu: "intel core i7-3770",
      cpuLabel: "Intel Core i7-3770",
      gpu: "intel hd graphics 4000",
      gpuLabel: "Intel HD 4000",
      ramGb: 8,
      ramNote: "8 GB DDR3 1600 MHz (2x4 GB dual-channel)",
    },
    chapterVideos: [
      { videoId: "pEccZeKFKwg", outcome: "playable" },
    ],
  },
];

// Explicit safe aliases for common YouTube title shorthand -> exact Steam title
const TITLE_ALIASES = new Map([
  ["rdr1", "red dead redemption"],
  ["rdr 1", "red dead redemption"],
  ["rdr2", "red dead redemption 2"],
  ["rdr 2", "red dead redemption 2"],
  ["gta 5", "grand theft auto v legacy"],
  ["gta v", "grand theft auto v legacy"],
  ["gta 4", "grand theft auto iv the complete edition"],
  ["gta iv", "grand theft auto iv the complete edition"],
  ["nfs hot pursuit remastered", "need for speed hot pursuit remastered"],
  ["nfs rivals", "need for speed rivals"],
  ["nfs most wanted", "need for speed most wanted"],
  ["nfs payback", "need for speed payback"],
  ["nfs heat", "need for speed heat"],
  ["nfs unbound", "need for speed unbound"],
  ["mgsv", "metal gear solid v the phantom pain"],
  ["mgs v", "metal gear solid v the phantom pain"],
  ["ac black flag", "assassin s creed iv black flag"],
  ["ac unity", "assassin s creed unity"],
  ["ac syndicate", "assassin s creed syndicate"],
  ["ac origins", "assassin s creed origins"],
  ["ac odyssey", "assassin s creed odyssey"],
  ["ac valhalla", "assassin s creed valhalla"],
  ["ac mirage", "assassin s creed mirage"],
  ["cod mw3", "call of duty modern warfare 3 2011"],
  ["re2 remake", "resident evil 2"],
  ["re3 remake", "resident evil 3"],
  ["re4 remake", "resident evil 4"],
  ["resident evil 4 remake", "resident evil 4"],
  ["resident evil 2 remake", "resident evil 2"],
  ["resident evil 3 remake", "resident evil 3"],
  ["batman arkham asylum", "batman arkham asylum game of the year edition"],
  ["batman arkham city", "batman arkham city game of the year edition"],
  ["batman arkham origins", "batman arkham origins"],
  ["batman arkham knight", "batman arkham knight"],
  ["skyrim", "the elder scrolls v skyrim special edition"],
  ["witcher 3", "the witcher 3 wild hunt"],
  ["the witcher 3", "the witcher 3 wild hunt"],
  ["crysis 1", "crysis"],
  ["crysis 2", "crysis 2 maximum edition"],
  ["crysis 3", "crysis 3"],
  ["crysis warhead", "crysis warhead"],
  ["tomb raider 2013", "tomb raider game of the year"],
  ["dead space 2008", "dead space 2008"],
  ["sleeping dogs", "sleeping dogs definitive edition"],
  ["mafia 2", "mafia ii classic"],
  ["mafia ii", "mafia ii classic"],
  ["far cry 3", "far cry 3"],
  ["far cry 4", "far cry 4"],
  ["far cry 5", "far cry 5"],
  ["middle earth shadow of mordor", "middle earth shadow of mordor"],
  ["middle earth shadow of war", "middle earth shadow of war"],
  ["red faction guerrilla", "red faction guerrilla re mars tered"],
  ["enslaved odyssey to the west", "enslaved odyssey to the west premium edition"],
  ["medal of honor 2010", "medal of honor"],
  ["forza horizon 4", "forza horizon 4"],
  ["nier replicant", "nier replicant ver 1 22474487139"],
  ["star wars jedi fallen order", "star wars jedi fallen order"],
  ["assassin s creed 3", "assassin s creed iii"],
  ["call of duty modern warfare", "call of duty 4 modern warfare 2007"],
  ["call of duty modern warfare 2", "call of duty modern warfare 2 2009"],
  ["dead space", "dead space 2008"],
  ["deus ex human revolution", "deus ex human revolution director s cut"],
  ["fear", "f e a r"],
  ["fear 2", "f e a r 2 project origin"],
  ["fear 3", "f e a r 3"],
  ["kane lynch 2", "kane lynch 2 dog days"],
  ["kane lynch dead men", "kane lynch dead men"],
  ["mass effect", "mass effect 2007"],
  ["mass effect 2", "mass effect 2 2010 edition"],
  ["mass effect 3", "mass effect 3 n7 digital deluxe edition 2012"],
  ["need for speed most wanted 2012", "need for speed most wanted"],
  ["saints row iv", "saints row iv re elected"],
  ["serious sam 3", "serious sam 3 bfe"],
  ["splinter cell blacklist", "tom clancy s splinter cell blacklist"],
  ["splinter cell conviction", "tom clancy s splinter cell conviction"],
  ["the elder scrolls iv oblivion", "the elder scrolls iv oblivion game of the year edition 2009"],
  ["the elder scrolls v skyrim", "the elder scrolls v skyrim"],
  ["prince of persia 2008", "prince of persia"],
  ["s t a l k e r call of pripyat", "s t a l k e r call of pripyat"],
  ["s t a l k e r clear sky", "s t a l k e r clear sky"],
  ["s t a l k e r shadow of chernobyl", "s t a l k e r shadow of chernobyl"],
]);

// Classics whose original editions are delisted on Steam (avoid matching unrelated indie or heavier Remastered editions)
const CHAPTER_SKIP_TITLES = new Set(["area 51", "crysis", "burnout paradise"]);

const SKIP_VIDEO_PATTERN =
  /\b(pc\s*port|emulator|rpcs3|yuzu|ryujinx|cemu|xenia|shadps4|pcsx2|4\s+new\s+games|5\s+new\s+games|3\s+new\s+games|part\s*\d+|zelda|bloodborne|driveclub|killzone|infamous\s+second\s+son|shadow\s+of\s+the\s+colossus|the\s+order\s*1886|dante'?s\s+inferno|god\s+of\s+war\s+iii|uncharted.*nathan\s+drake|gears\s+of\s+war.*judgment|forza\s+horizon\s+2|driver.*san\s+francisco)\b/i;

function norm(str) {
  return String(str || "")
    .replace(/[™®©]/g, " ")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[:'’".,!?()[\]–—\-_/\\|+&]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function cleanVideoTitle(title) {
  let s = String(title || "")
    .replace(/^(playing|trying to play|testing|can intel uhd 620 run|benchmarking)\s+/i, "")
    .replace(/\s+(on|using|with)\s+(my\s+)?intel\s+uhd\s*(graphics\s*)?620.*$/i, "")
    .replace(/\s*\|.*$/i, "")
    .replace(/\s*-\s*intel\s+uhd.*$/i, "")
    .replace(/\s*\(intel\s+uhd.*?\)/i, "")
    .replace(/\s*#\w+/g, "")
    .trim();
  return s;
}

function extractVideosAndContinuation(rootObj) {
  const videos = [];
  let continuationToken = null;

  function walk(node) {
    if (!node || typeof node !== "object") return;
    if (node.lockupViewModel) {
      const l = node.lockupViewModel;
      const vid =
        l.contentId ||
        l.rendererContext?.commandContext?.onTap?.innertubeCommand?.watchEndpoint?.videoId;
      const title = l.metadata?.lockupMetadataViewModel?.title?.content || "";
      if (vid && title) {
        videos.push({ videoId: vid, title, url: `https://youtu.be/${vid}` });
      }
    }
    if (node.playlistVideoRenderer) {
      const r = node.playlistVideoRenderer;
      const title =
        r.title?.runs?.map((x) => x.text).join("") || r.title?.simpleText || "";
      if (r.videoId && title) {
        videos.push({ videoId: r.videoId, title, url: `https://youtu.be/${r.videoId}` });
      }
    }
    if (!continuationToken && node.continuationCommand?.token && /^4qmFsg/.test(node.continuationCommand.token)) {
      continuationToken = node.continuationCommand.token;
    }
    if (!continuationToken && node.continuationEndpoint?.continuationCommand?.token) {
      continuationToken = node.continuationEndpoint.continuationCommand.token;
    }
    for (const v of Object.values(node)) walk(v);
  }

  walk(rootObj);
  return { videos, continuationToken };
}

async function fetchFullPlaylist(playlistId) {
  const headers = {
    "User-Agent":
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36",
    "Accept-Language": "en-US,en;q=0.9",
    Cookie: "CONSENT=YES+cb.20230531-04-p0.en+FX+908; SOCS=CAI",
  };

  const pageRes = await fetch(`https://www.youtube.com/playlist?list=${playlistId}`, { headers });
  const html = await pageRes.text();
  const dataMatch = html.match(/var ytInitialData = (\{[\s\S]*?\});<\/script>/);
  const apiKeyMatch = html.match(/"INNERTUBE_API_KEY":"([^"]+)"/);
  const clientVerMatch = html.match(/"INNERTUBE_CLIENT_VERSION":"([^"]+)"/);
  if (!dataMatch) throw new Error(`No ytInitialData for ${playlistId}`);

  const seen = new Set();
  const all = [];
  const addBatch = (list) => {
    for (const v of list) {
      if (!seen.has(v.videoId)) {
        seen.add(v.videoId);
        all.push(v);
      }
    }
  };

  let { videos, continuationToken } = extractVideosAndContinuation(JSON.parse(dataMatch[1]));
  addBatch(videos);

  const apiKey = apiKeyMatch?.[1];
  const clientVersion = clientVerMatch?.[1] || "2.20260101.00.00";
  let pages = 1;

  while (continuationToken && apiKey && pages < 12) {
    pages++;
    const contRes = await fetch(
      `https://www.youtube.com/youtubei/v1/browse?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: {
          ...headers,
          "Content-Type": "application/json",
          Origin: "https://www.youtube.com",
          Referer: `https://www.youtube.com/playlist?list=${playlistId}`,
        },
        body: JSON.stringify({
          context: {
            client: {
              clientName: "WEB",
              clientVersion,
              hl: "en",
              gl: "US",
            },
          },
          continuation: continuationToken,
        }),
      }
    );
    if (!contRes.ok) break;
    const contJson = await contRes.json();
    const next = extractVideosAndContinuation(contJson);
    if (next.videos.length === 0) break;
    addBatch(next.videos);
    continuationToken = next.continuationToken;
    await new Promise((r) => setTimeout(r, 350));
  }

  return { videos: all, pages };
}

function parseTimestampToSeconds(ts) {
  const parts = String(ts || "").split(":").map(Number);
  if (parts.some((n) => !Number.isFinite(n))) return 0;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return 0;
}

async function fetchChapterVideo(videoId) {
  const res = await fetch("https://www.youtube.com/youtubei/v1/player", {
    method: "POST",
    headers: { "Content-Type": "application/json", "User-Agent": "Mozilla/5.0" },
    body: JSON.stringify({
      videoId,
      context: { client: { clientName: "WEB", clientVersion: "2.20250101.00.00" } },
    }),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} fetching chapters for ${videoId}`);
  const data = await res.json();
  const vd = data.videoDetails || {};
  const videoTitle = vd.title || videoId;
  const desc = vd.shortDescription || "";
  const chapters = [];
  for (const line of desc.split(/\r?\n/)) {
    const m = line.trim().match(/^(\d{1,2}:\d{2}(?::\d{2})?)\s+(.+)$/);
    if (!m) continue;
    const sec = parseTimestampToSeconds(m[1]);
    const gameTitle = m[2].trim();
    if (!gameTitle) continue;
    chapters.push({
      videoId,
      timestamp: m[1],
      seconds: sec,
      title: gameTitle,
      url: sec > 0 ? `https://youtu.be/${videoId}?t=${sec}` : `https://youtu.be/${videoId}`,
      fullTitle: `${gameTitle} (${m[1]} in ${videoTitle})`,
    });
  }
  return { chapters, videoTitle };
}

function loadSteamTitleIndex(db) {
  const rows = db
    .prepare(
      `
    SELECT t.appid, t.name, gc.positive
    FROM titles t
    JOIN discovery_titles d ON d.appid = t.appid
    JOIN game_cards gc ON gc.appid = t.appid
    LEFT JOIN catalogue_classifications cc ON cc.appid = t.appid
    WHERE coalesce(cc.exclude_from_recommendations, 0) = 0
  `
    )
    .all();

  const exact = new Map();
  const noEdition = new Map();
  const stripEd = (s) =>
    norm(s)
      .replace(
        /\b(definitive|remastered|enhanced|complete|goty|game of the year|special|anniversary|directors cut|director s cut|ultimate|deluxe|gold|premium|hd|legacy|classic)\s*(edition)?\b/g,
        " "
      )
      .replace(/\s+/g, " ")
      .trim();

  for (const r of rows) {
    const k = norm(r.name);
    const prev = exact.get(k);
    if (!prev || (r.positive ?? 0) > (prev.positive ?? 0)) exact.set(k, r);

    const k2 = stripEd(r.name);
    if (k2.length >= 4) {
      const prev2 = noEdition.get(k2);
      if (!prev2 || (r.positive ?? 0) > (prev2.positive ?? 0)) noEdition.set(k2, r);
    }
  }
  return { exact, noEdition, stripEd };
}

function matchSteamTitle(rawVideoTitle, index) {
  const cleaned = cleanVideoTitle(rawVideoTitle);
  if (!cleaned || cleaned.length < 2) return null;
  if (SKIP_VIDEO_PATTERN.test(cleaned) || SKIP_VIDEO_PATTERN.test(rawVideoTitle)) return null;

  const key = norm(cleaned);
  const aliased = TITLE_ALIASES.get(key) || key;

  if (index.exact.has(aliased)) return index.exact.get(aliased);
  if (index.exact.has(key)) return index.exact.get(key);

  // Try stripping trailing year like "Prey (2006)" -> "prey"
  const noYear = norm(cleaned.replace(/\(\s*(19|20)\d{2}\s*\)/g, ""));
  if (noYear !== key && index.exact.has(noYear)) return index.exact.get(noYear);

  // Only fall back to edition-stripped match when length >= 6 and well-known (> 1,000 positive reviews)
  const stripped = index.stripEd(aliased);
  if (stripped.length >= 6 && index.noEdition.has(stripped)) {
    const candidate = index.noEdition.get(stripped);
    if ((candidate.positive ?? 0) >= 1000) return candidate;
  }

  return null;
}

async function run() {
  const db = new DatabaseSync(DB_PATH, { readOnly: true });
  const index = loadSteamTitleIndex(db);
  db.close();

  const contributors = [];
  const byAppid = {};

  for (const creator of CREATORS) {
    let playableMatched = 0;
    let failedMatched = 0;
    let totalVideos = 0;
    const seenAppForCreator = new Set();

    for (const pl of creator.playlists || []) {
      console.log(`Fetching playlist ${pl.id} (${pl.outcome}) for ${creator.name}...`);
      const { videos, pages } = await fetchFullPlaylist(pl.id);
      totalVideos += videos.length;
      console.log(`  fetched ${videos.length} videos across ${pages} page(s)`);

      for (const v of videos) {
        const hit = matchSteamTitle(v.title, index);
        if (!hit) continue;
        const appKey = String(hit.appid);
        const dedupKey = `${creator.id}:${appKey}`;
        // Playable playlist is processed first; don't overwrite a playable test with a failed duplicate
        if (seenAppForCreator.has(dedupKey)) continue;
        seenAppForCreator.add(dedupKey);

        if (!byAppid[appKey]) byAppid[appKey] = [];
        byAppid[appKey].push({
          creatorId: creator.id,
          creator: creator.name,
          channelUrl: creator.channelUrl,
          outcome: pl.outcome,
          gpu: creator.rig.gpu,
          gpuLabel: creator.rig.gpuLabel,
          cpu: creator.rig.cpu,
          cpuLabel: creator.rig.cpuLabel,
          ramGb: creator.rig.ramGb,
          ramNote: creator.rig.ramNote,
          videoUrl: v.url,
          videoTitle: v.title,
        });

        if (pl.outcome === "playable") playableMatched++;
        else failedMatched++;
      }
    }

    for (const cv of creator.chapterVideos || []) {
      console.log(`Fetching chapter video ${cv.videoId} (${cv.outcome}) for ${creator.name}...`);
      const { chapters } = await fetchChapterVideo(cv.videoId);
      totalVideos += chapters.length;
      const unmatched = [];
      let matched = 0;

      for (const ch of chapters) {
        if (CHAPTER_SKIP_TITLES.has(norm(ch.title))) {
          unmatched.push(ch.title);
          continue;
        }
        const hit = matchSteamTitle(ch.title, index);
        if (!hit) {
          unmatched.push(ch.title);
          continue;
        }
        const appKey = String(hit.appid);
        const dedupKey = `${creator.id}:${appKey}`;
        if (seenAppForCreator.has(dedupKey)) continue;
        seenAppForCreator.add(dedupKey);

        if (!byAppid[appKey]) byAppid[appKey] = [];
        byAppid[appKey].push({
          creatorId: creator.id,
          creator: creator.name,
          channelUrl: creator.channelUrl,
          outcome: cv.outcome,
          gpu: creator.rig.gpu,
          gpuLabel: creator.rig.gpuLabel,
          cpu: creator.rig.cpu,
          cpuLabel: creator.rig.cpuLabel,
          ramGb: creator.rig.ramGb,
          ramNote: creator.rig.ramNote,
          videoUrl: ch.url,
          videoTitle: ch.fullTitle,
        });
        matched++;
        if (cv.outcome === "playable") playableMatched++;
        else failedMatched++;
      }
      console.log(`  matched ${matched}/${chapters.length} chapters; unmatched (${unmatched.length}): ${unmatched.join(", ")}`);
    }

    contributors.push({
      id: creator.id,
      name: creator.name,
      channelUrl: creator.channelUrl,
      rigLabel: `${creator.rig.cpuLabel} · ${creator.rig.gpuLabel} · ${creator.rig.ramNote}`,
      gpu: creator.rig.gpu,
      playableCount: playableMatched,
      failedCount: failedMatched,
      totalVideosScanned: totalVideos,
    });
  }

  const output = {
    generatedAt: new Date().toISOString().slice(0, 10),
    contributors,
    totalGames: Object.keys(byAppid).length,
    games: byAppid,
  };

  fs.mkdirSync(path.dirname(OUT_PATH), { recursive: true });
  fs.writeFileSync(OUT_PATH, JSON.stringify(output, null, 2), "utf8");
  console.log(`\nWrote ${OUT_PATH}`);
  console.log(JSON.stringify({ contributors, totalGames: output.totalGames }, null, 2));
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
