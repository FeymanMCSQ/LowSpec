import { ASSESSED_TYPES, assessmentFor, assessmentTiersFor } from "../prototype/performance/assessment.mjs";
import { genreTierNonDefault, genreTierSql } from "../prototype/performance/ml-engine.mjs";
import { BUDGET, presentProfile } from "./catalogue.mjs";
import preferences from "./preferences.json" with { type: "json" };

const schemas = new WeakMap();
const ranks = new WeakMap();
const titleIndexes = new WeakMap();
const visualTierCaches = new WeakMap();
const visualTierPayloads = new Map();
const PAGE_SIZE = 24;

const ROMAN_WORDS = new Map([
  ["ii", "2"], ["iii", "3"], ["iv", "4"], ["v", "5"],
  ["vi", "6"], ["vii", "7"], ["viii", "8"], ["ix", "9"],
]);
const TITLE_ALIASES = new Map([
  ["gta", "grand theft auto"],
  ["rdr", "red dead redemption"],
  ["rdr2", "red dead redemption 2"],
  ["cs2", "counter strike 2"],
  ["csgo", "counter strike"],
  ["cod", "call of duty"],
  ["gow", "god of war"],
  ["re2", "resident evil 2"],
  ["re4", "resident evil 4"],
  ["bg3", "baldurs gate 3"],
  ["civ", "civilization"],
]);

export function normalizeTitleSearch(raw) {
  const lower = String(raw || "").trim().toLowerCase();
  if (!lower) return { raw: "", spaced: "", compact: "", tokens: [] };
  const stripped = lower
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[™®©]/g, "")
    .replace(/([a-z]{3,})tm(?=(?:[:\s\-/]|$))/g, "$1")
    .replace(/['’`]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
  if (!stripped) {
    const fallback = lower.replace(/\s+/g, "");
    return { raw: lower, spaced: fallback, compact: fallback, tokens: fallback ? [fallback] : [] };
  }
  const words = stripped.split(" ").map((w, i) => (i > 0 && ROMAN_WORDS.has(w) ? ROMAN_WORDS.get(w) : w));
  return { raw: lower, spaced: words.join(" "), compact: words.join(""), tokens: words };
}

function normalizeTitleQuery(raw) {
  const base = normalizeTitleSearch(raw);
  if (!base.tokens.length) return base;
  const expanded = base.tokens.flatMap((w) => (TITLE_ALIASES.has(w) ? TITLE_ALIASES.get(w).split(" ") : [w]));
  return { raw: base.raw, spaced: expanded.join(" "), compact: expanded.join(""), tokens: expanded };
}

// Bounded Optimal String Alignment (Damerau-Levenshtein) with fast early exit
function boundedDamerau(a, b, maxDist) {
  const al = a.length;
  const bl = b.length;
  if (Math.abs(al - bl) > maxDist) return maxDist + 1;
  if (a === b) return 0;
  if (al === 0) return bl;
  if (bl === 0) return al;
  let prev2 = new Int16Array(bl + 1);
  let prev1 = new Int16Array(bl + 1);
  let curr = new Int16Array(bl + 1);
  for (let j = 0; j <= bl; j++) prev1[j] = j;
  for (let i = 1; i <= al; i++) {
    curr[0] = i;
    let rowMin = i;
    const ac = a.charCodeAt(i - 1);
    for (let j = 1; j <= bl; j++) {
      const cost = ac === b.charCodeAt(j - 1) ? 0 : 1;
      let v = prev1[j] + 1;
      const ins = curr[j - 1] + 1;
      if (ins < v) v = ins;
      const sub = prev1[j - 1] + cost;
      if (sub < v) v = sub;
      if (i > 1 && j > 1 && ac === b.charCodeAt(j - 2) && a.charCodeAt(i - 2) === b.charCodeAt(j - 1)) {
        const trans = prev2[j - 2] + 1;
        if (trans < v) v = trans;
      }
      curr[j] = v;
      if (v < rowMin) rowMin = v;
    }
    if (rowMin > maxDist) return maxDist + 1;
    const tmp = prev2; prev2 = prev1; prev1 = curr; curr = tmp;
  }
  return prev1[bl];
}

const FUZZY_POPULAR_LIMIT = 25000;

async function loadTitleIndex(db) {
  const cached = titleIndexes.get(db);
  if (cached) return cached;
  const promise = Promise.resolve()
    .then(async () => {
      const { indexedGenres } = await discoveryFeatures(db);
      const sql = indexedGenres
        ? `SELECT d.appid, d.group_id, d.search_name
           FROM discovery_titles d
           LEFT JOIN discovery_genre_members m ON m.appid = d.appid
           ORDER BY coalesce(m.volume, 0) DESC, d.position`
        : "SELECT appid, group_id, search_name FROM discovery_titles ORDER BY position";
      return db.prepare(sql).all();
    })
    .then(({ results }) => {
      const n = results.length;
      const appids = new Int32Array(n);
      const groupIds = new Int32Array(n);
      const keys = new Array(n);
      const topCount = Math.min(n, FUZZY_POPULAR_LIMIT);
      const spacedTop = new Array(topCount);
      for (let i = 0; i < n; i++) {
        const row = results[i];
        appids[i] = row.appid;
        groupIds[i] = row.group_id;
        const norm = normalizeTitleSearch(row.search_name);
        keys[i] = norm.compact;
        if (i < topCount) spacedTop[i] = norm.spaced;
      }
      return { appids, groupIds, keys, spacedTop, cacheable: n >= 1000 };
    });
  titleIndexes.set(db, promise);
  try {
    const built = await promise;
    if (!built.cacheable) titleIndexes.delete(db);
    return built;
  } catch (error) {
    titleIndexes.delete(db);
    throw error;
  }
}

function fuzzyMatchTokens(qTokens, qCompact, spaced, compact) {
  if (qTokens.length === 1 && qCompact.length >= 6) {
    const fullDist = boundedDamerau(qCompact, compact, 2);
    if (fullDist <= 2) return fullDist;
  }
  const words = spaced.split(" ");
  let totalEdits = 0;
  for (let t = 0; t < qTokens.length; t++) {
    const qt = qTokens[t];
    const maxDist = qt.length <= 3 ? 0 : qt.length <= 6 ? 1 : 2;
    let best = maxDist + 1;
    for (let j = 0; j < words.length; j++) {
      const w = words[j];
      const d = boundedDamerau(qt, w, maxDist);
      if (d < best) {
        best = d;
        if (best === 0) break;
      }
      // Also match compound single-token queries against adjacent word pairs (e.g., "spidreman" -> "spider" + "man")
      if (j + 1 < words.length && qt.length >= 6) {
        const pair = w + words[j + 1];
        const dp = boundedDamerau(qt, pair, maxDist);
        if (dp < best) {
          best = dp;
          if (best === 0) break;
        }
      }
    }
    if (best > maxDist) return -1;
    totalEdits += best;
  }
  return totalEdits;
}

async function findTitleMatches(db, rawTitle) {
  const q = normalizeTitleQuery(rawTitle);
  const idx = await loadTitleIndex(db);
  const isId = /^\d+$/.test(q.raw);
  const targetId = isId ? Number(q.raw) : -1;
  const hits = {};
  const ordered = [];
  const groupIds = new Set();
  const { appids, groupIds: rowGroups, keys, spacedTop } = idx;
  const n = appids.length;
  const qCompact = q.compact;
  const qTokens = q.tokens;
  const multiToken = qTokens.length > 1;
  for (let i = 0; i < n; i++) {
    const appid = appids[i];
    let rank = -1;
    if (isId && appid === targetId) {
      rank = 0;
    } else if (qCompact) {
      const key = keys[i];
      if (key === qCompact) rank = 0;
      else if (key.startsWith(qCompact)) rank = 1;
      else if (key.includes(qCompact)) rank = 2;
      else if (multiToken) {
        let all = true;
        for (let t = 0; t < qTokens.length; t++) {
          if (!key.includes(qTokens[t])) { all = false; break; }
        }
        if (all) rank = 3;
      }
    }
    if (rank >= 0) {
      hits[appid] = rank;
      ordered.push({ appid, rank, pos: i });
      groupIds.add(rowGroups[i]);
    }
  }
  // Typo-tolerant fuzzy fallback over top popular games when normalized search returns 0 hits
  if (ordered.length === 0 && !isId && qCompact.length >= 4 && qTokens.length > 0 && qTokens.length <= 6) {
    const topN = spacedTop.length;
    const fuzzyHits = [];
    for (let i = 0; i < topN; i++) {
      const spaced = spacedTop[i];
      if (!spaced) continue;
      const edits = fuzzyMatchTokens(qTokens, qCompact, spaced, keys[i]);
      if (edits >= 0) {
        fuzzyHits.push({ appid: appids[i], groupId: rowGroups[i], rank: 4 + edits, pos: i });
        if (fuzzyHits.length >= 50) break;
      }
    }
    for (const hit of fuzzyHits) {
      hits[hit.appid] = hit.rank;
      ordered.push({ appid: hit.appid, rank: hit.rank, pos: hit.pos });
      groupIds.add(hit.groupId);
    }
  }
  return { hitsJson: JSON.stringify(hits), groupIds: [...groupIds], ordered };
}

export async function suggestTitles(db, rawTitle, limit = 6) {
  const query = String(rawTitle || "").trim();
  if (query.length < 2) return [];
  const { ordered } = await findTitleMatches(db, query);
  if (!ordered.length) return [];
  // Put exact matches first, then let popularity (review volume) rank prefix/substring hits
  // so "spid" surfaces Marvel's Spider-Man Remastered above obscure 5-review titles.
  const bucket = (r) => (r === 0 ? 0 : r <= 2 ? 1 : r === 3 ? 2 : r);
  ordered.sort((a, b) => bucket(a.rank) - bucket(b.rank) || a.pos - b.pos);
  const topIds = ordered.slice(0, limit).map((item) => item.appid);
  const { results } = await db.prepare(`
    SELECT appid, name FROM titles
    WHERE appid IN (SELECT value FROM json_each(?))
  `).bind(JSON.stringify(topIds)).all();
  const byId = new Map(results.map((row) => [row.appid, row.name]));
  return topIds.filter((id) => byId.has(id)).map((appid) => ({ appid, name: byId.get(appid) }));
}

export async function discoveryFeatures(db) {
  const cached = schemas.get(db);
  if (cached) return cached;
  const query = Promise.resolve().then(() => db.prepare(`SELECT name FROM sqlite_master
    WHERE type='table' AND name IN ('discovery_titles', 'publisher_minimum', 'discovery_genre_cards', 'catalogue_classifications', 'game_cards', 'game_metadata')`).all())
    .then(({ results }) => ({
      complete: results.some(({ name }) => name === "discovery_titles"),
      publisherText: results.some(({ name }) => name === "publisher_minimum"),
      indexedGenres: results.some(({ name }) => name === "discovery_genre_cards"),
      classifications: results.some(({ name }) => name === "catalogue_classifications"),
      gameCards: results.some(({ name }) => name === "game_cards"),
      gameMetadata: results.some(({ name }) => name === "game_metadata"),
    }));
  schemas.set(db, query);
  try {
    return await query;
  } catch (error) {
    schemas.delete(db);
    throw error;
  }
}

function genrePredicate(genreBit, hasGenre) {
  if (genreBit) return "d.appid IN (SELECT appid FROM discovery_genre_members WHERE mask & ? <> 0)";
  return hasGenre ? "EXISTS (SELECT 1 FROM json_each(d.genres) WHERE value = i.genre)" : "1";
}

// Only fixed SQL fragments and local bit offsets enter the query text.
// Explicit sorts never silently trade review volume or chronology for grade.
function ordering(config, hardware) {
  const { ranked, prefer, sort, fromYear, toYear } = config;
  if (!ranked) return {
    join: "", fields: ", 0 AS priority", visibleJoin: "", visibleFields: "", dates: "", args: [],
    order: hardware ? "v.grade, v.actionable DESC, v.rank, v.position, v.appid" : "position, appid",
    visibleOrder: hardware ? "v.grade, v.actionable DESC, v.rank, v.position, v.appid" : "position, appid",
  };
  const rating = "(coalesce(idx.positive,0)+30.0)/(coalesce(idx.volume,0)+50)";
  const popularity = "log10(1+coalesce(idx.volume,0))";
  const interests = prefer.map(name => {
    const offset = 2 * preferences.indexOf(name);
    return `(CASE ((idx.signals >> ${offset}) & 3) WHEN 3 THEN 1.30 WHEN 2 THEN 1.15 WHEN 1 THEN 1 ELSE 0 END)`;
  });
  const priority = {
    best: [rating, `0.06 * ${popularity}`, ...interests].join(" + "),
    popular: "idx.volume",
    rated: "CASE WHEN idx.volume > 0 THEN " + rating + " END",
    newest: "idx.released",
    gems: `CASE WHEN idx.volume > 0 THEN ${rating} - 0.12 * max(0,${popularity}-2) END`,
  }[sort];
  const grade = hardware && sort === "best";
  const dates = (fromYear ? " AND idx.released >= ?" : "") + (toYear ? " AND idx.released <= ?" : "");
  const deferJoin = hardware && !dates;
  const orderFor = (expr) => grade
    ? `CASE WHEN v.actionable OR v.grade=3 THEN 0 ELSE 1 END, (${expr} + 0.14*v.actionable - 0.012*(v.rank%10)) DESC, v.rank, v.position, v.appid`
    : hardware ? `${expr} DESC, v.position, v.appid` : "priority DESC, position, appid";
  return {
    join: deferJoin ? "" : "LEFT JOIN discovery_genre_members idx ON idx.appid = d.appid",
    fields: deferJoin ? "" : `, ${priority} AS priority`,
    visibleJoin: deferJoin ? "LEFT JOIN discovery_genre_members idx ON idx.appid = v.appid" : "",
    visibleFields: deferJoin ? `, ${priority} AS priority` : "",
    dates,
    args: [...(fromYear ? [Number(fromYear) * 10000 + 101] : []), ...(toYear ? [Number(toYear) * 10000 + 1231] : [])],
    visibleOrder: orderFor(deferJoin ? priority : "v.priority"),
    order: orderFor("v.priority"),
  };
}

async function ensureVisualTierTable(db, info, features, cardTable) {
  if (!cardTable) return false;
  const cached = visualTierCaches.get(db);
  if (cached) return cached;
  const build = (async () => {
    try {
      await db.prepare(
        "CREATE TEMP TABLE IF NOT EXISTS discovery_visual_tiers (appid INTEGER PRIMARY KEY, tier INTEGER NOT NULL)",
      ).run();
      const existing = await db.prepare("SELECT 1 AS ok FROM temp.discovery_visual_tiers LIMIT 1").first();
      if (!existing) {
        const revKey = info?.revision ? `${info.revision}|${cardTable}|${Number(features.indexedGenres)}` : null;
        let json = revKey ? visualTierPayloads.get(revKey) : null;
        if (json == null) {
          const sql = features.indexedGenres
            ? `SELECT gt_c.appid, gt_c.tags, gt_m.mask FROM ${cardTable} gt_c LEFT JOIN discovery_genre_members gt_m ON gt_m.appid = gt_c.appid`
            : `SELECT gt_c.appid, gt_c.tags FROM ${cardTable} gt_c`;
          const { results } = await db.prepare(sql).all();
          json = JSON.stringify(genreTierNonDefault(results, features.indexedGenres));
          if (revKey && results.length >= 1000) {
            if (visualTierPayloads.size > 4) visualTierPayloads.clear();
            visualTierPayloads.set(revKey, json);
          }
        }
        if (json.length > 2) {
          await db.prepare(
            "INSERT INTO temp.discovery_visual_tiers (appid, tier) SELECT CAST(key AS INTEGER), CAST(value AS INTEGER) FROM json_each(?)",
          ).bind(json).run();
        }
      }
      return true;
    } catch {
      return false;
    }
  })();
  visualTierCaches.set(db, build);
  try {
    return await build;
  } catch {
    visualTierCaches.delete(db);
    return false;
  }
}

const selectPage = (genreBit, plan, { hasGenre, hasTitle, hasClassifications = false, hasIndexedGenres = false, cardTable = null, hasVisualTierTable = false }) => {
  const maskTierSql = hasIndexedGenres
    ? genreTierSql({ hasIndexedGenres: true, tagCol: null })
    : "2";
  const tagTierSql = cardTable
    ? genreTierSql({ hasIndexedGenres, tagCol: "gt_c.tags" })
    : null;
  const sameAllTiers = "((grades.packed & 127) = ((grades.packed >> 7) & 127) AND (grades.packed & 127) = ((grades.packed >> 14) & 127) AND (grades.packed & 127) = ((grades.packed >> 21) & 127))";
  const rankExpr = hasVisualTierTable
    ? "((grades.packed >> (coalesce(gt_v.tier, 2) * 7)) & 127)"
    : cardTable
      ? `(CASE WHEN ${sameAllTiers} THEN (grades.packed & 127) ELSE coalesce((SELECT ((grades.packed >> (${tagTierSql} * 7)) & 127) FROM ${cardTable} gt_c WHERE gt_c.appid = d.appid), ((grades.packed >> (${maskTierSql} * 7)) & 127)) END)`
      : hasIndexedGenres
        ? `((grades.packed >> (${maskTierSql} * 7)) & 127)`
        : "((grades.packed >> 14) & 127)";
  return `
WITH input AS (
  SELECT ? AS cpu, ? AS gpu, ? AS ram_mib, ? AS genre, ? AS budget, ? AS cap,
    ? AS requested_view, ? AS requested_page, ? AS fallback, CAST(? AS INTEGER) AS page_size, ? AS title
), grades AS MATERIALIZED (
  SELECT CAST(key AS INTEGER) + 1 AS group_id, CAST(value AS INTEGER) AS packed
  FROM json_each(?)
)${hasTitle ? `, title_hits AS MATERIALIZED (
  SELECT CAST(key AS INTEGER) AS appid, CAST(value AS INTEGER) AS match_rank
  FROM json_each(?)
)` : ""}, measured AS MATERIALIZED (
  SELECT m.appid, m.observation,
    coalesce(json_array_length(m.observation, '$.runs'), 0) > 0 AND NOT EXISTS (
      SELECT 1 FROM json_each(m.observation, '$.runs')
      WHERE coalesce(json_type(value, '$.average_fps'), '') NOT IN ('integer','real')
         OR json_extract(value, '$.average_fps') < 30) AS measured_actionable
  FROM measurements m CROSS JOIN input i
  WHERE m.cpu = i.cpu AND m.gpu = i.gpu AND m.ram_mib = i.ram_mib
), filtered AS MATERIALIZED (
  SELECT base.*,
    CASE requested_view
      WHEN 'all' THEN 1
      WHEN 'best' THEN (actionable OR grade = 3) AND NOT excluded_non_game
      WHEN 'actionable' THEN actionable AND NOT excluded_non_game
      WHEN 'tested' THEN grade = 0 AND NOT excluded_non_game
      WHEN 'minimum' THEN grade = 1 AND NOT excluded_non_game
      WHEN 'likely' THEN grade = 2 AND NOT excluded_non_game
      WHEN 'borderline' THEN grade = 3 AND NOT excluded_non_game
      WHEN 'unknown' THEN grade = 4 WHEN 'estimated' THEN grade = 5
      WHEN 'below' THEN grade = 6 ELSE 0 END AS matches_view
  FROM (
    SELECT raw.*,
      CASE WHEN raw.observation IS NOT NULL AND raw.rank / 10 <> 6 THEN 0 ELSE raw.rank / 10 END AS grade,
      CASE WHEN raw.observation IS NOT NULL AND raw.rank / 10 <> 6 THEN raw.measured_actionable
           ELSE raw.rank / 10 IN (1, 2) END AS actionable
    FROM (
      SELECT d.appid, d.position, ${rankExpr} AS rank, m.observation, m.measured_actionable, i.requested_view${plan.fields},
        ${hasClassifications ? "coalesce(cc.exclude_from_recommendations, 0)" : "0"} AS excluded_non_game,
        ${hasTitle ? "th.match_rank" : "1"} AS exact_match
      FROM ${hasTitle ? "title_hits th JOIN discovery_titles d ON d.appid = th.appid JOIN grades USING (group_id)" : "grades JOIN discovery_titles d USING (group_id)"}
      ${hasVisualTierTable ? "LEFT JOIN temp.discovery_visual_tiers gt_v ON gt_v.appid = d.appid" : hasIndexedGenres ? "LEFT JOIN discovery_genre_members gt_m ON gt_m.appid = d.appid" : ""}
      ${plan.join}
      CROSS JOIN input i
      LEFT JOIN measured m ON m.appid = d.appid
      ${hasClassifications ? "LEFT JOIN catalogue_classifications cc ON cc.appid = d.appid" : ""}
      WHERE ${genrePredicate(genreBit, hasGenre)} ${plan.dates}
        AND CASE i.budget WHEN 'any' THEN 1 WHEN 'unknown' THEN d.price_cents IS NULL ELSE d.price_cents <= i.cap END
    ) raw
  ) base
), totals AS (
  SELECT count(*) AS total, count(*) FILTER (WHERE actionable AND NOT excluded_non_game) AS actionable,
    count(*) FILTER (WHERE grade = 0 AND NOT excluded_non_game) AS tested,
    count(*) FILTER (WHERE grade = 1 AND NOT excluded_non_game) AS minimum,
    count(*) FILTER (WHERE grade = 2 AND NOT excluded_non_game) AS likely,
    count(*) FILTER (WHERE grade = 3 AND NOT excluded_non_game) AS borderline,
    count(*) FILTER (WHERE grade = 4) AS unknown, count(*) FILTER (WHERE grade = 5) AS estimated,
    count(*) FILTER (WHERE grade = 6) AS below, count(*) FILTER (WHERE matches_view) AS matched
  FROM filtered
), selected AS (
  SELECT totals.*, input.title, page_size, requested_page,
    CASE WHEN matched = 0 AND fallback = 1 THEN total ELSE matched END AS shown,
    CASE WHEN matched = 0 AND total > 0 AND fallback = 1 THEN 'all' ELSE requested_view END AS view
  FROM totals CROSS JOIN input
), nav AS (
  SELECT selected.*, (shown + page_size - 1) / page_size AS pages,
    min(requested_page, max(1, (shown + page_size - 1) / page_size)) AS page
  FROM selected
), visible AS (
  SELECT v.*${plan.visibleFields}
  FROM filtered v CROSS JOIN nav n
  ${plan.visibleJoin}
  WHERE v.matches_view OR n.view = 'all'
  ORDER BY v.exact_match, ${plan.visibleOrder}
  LIMIT (SELECT page_size FROM nav) OFFSET (SELECT (page - 1) * page_size FROM nav)
)
SELECT n.*, t.*, v.observation, r.era${hasIndexedGenres ? ", gt_m.mask AS genre_mask" : ""}${cardTable ? ", gt_c.tags AS card_tags" : ""}
FROM nav n LEFT JOIN visible v ON 1=1
LEFT JOIN titles t ON t.appid = v.appid
LEFT JOIN discovery_titles d ON d.appid = v.appid
LEFT JOIN requirement_groups r ON r.group_id = d.group_id
${hasIndexedGenres ? "LEFT JOIN discovery_genre_members gt_m ON gt_m.appid = v.appid" : ""}
${cardTable ? `LEFT JOIN ${cardTable} gt_c ON gt_c.appid = v.appid` : ""}
ORDER BY v.exact_match, ${plan.order}
`;
};

function rankCode({ type, tier }) {
  // Within a verdict, prefer usable evidence and a plausible central estimate.
  // Coarse bands keep the popularity order meaningful within each group.
  const uncertain = tier.confidence.level === "unassessed";
  const band = tier.suitability?.central ?? 1;
  const penalty = uncertain ? 9 : (band >= 1.25 ? 0 : band >= 1 ? 1 : 2)
    + tier.confidence.incompleteComponents * 2;
  return 10 * ASSESSED_TYPES.indexOf(type) + penalty;
}

function packedRankCode(row, assessTiers) {
  const [a0, a1, a2, a3] = assessTiers(row);
  const r0 = rankCode(a0);
  if (a0 === a1 && a0 === a2 && a0 === a3) {
    return r0 | (r0 << 7) | (r0 << 14) | (r0 << 21);
  }
  const r1 = rankCode(a1);
  const r2 = rankCode(a2);
  const r3 = rankCode(a3);
  return r0 | (r1 << 7) | (r2 << 14) | (r3 << 21);
}

async function groupGrades(db, info, config, assessTiers, matchedGroupIds = null) {
  if (config.title) {
    if (!matchedGroupIds?.length) return "{}";
    // Exact-title checks should not need a full-profile assessment first.
    const { results } = await db.prepare(`
      SELECT g.* FROM requirement_groups g
      WHERE g.group_id IN (SELECT value FROM json_each(?))
    `).bind(JSON.stringify(matchedGroupIds)).all();
    return JSON.stringify(Object.fromEntries(results.map((row) => [row.group_id - 1, packedRankCode(row, assessTiers)])));
  }
  let cache = ranks.get(db);
  if (!cache) {
    cache = new Map();
    ranks.set(db, cache);
  }
  const { cpu, gpu, ram, modernDirectX } = config;
  const key = JSON.stringify([info.revision, cpu, gpu, ram, modernDirectX]);
  const cached = cache.get(key);
  if (cached) {
    cache.delete(key);
    cache.set(key, cached);
    return cached;
  }
  const result = Promise.resolve().then(() => db.prepare("SELECT * FROM requirement_groups ORDER BY group_id").all())
    .then(({ results }) => {
      const grades = [];
      for (const row of results) grades[row.group_id - 1] = packedRankCode(row, assessTiers);
      return JSON.stringify(grades);
    });
  cache.set(key, result);
  if (cache.size > 12) cache.delete(cache.keys().next().value);
  try {
    return await result;
  } catch (error) {
    if (cache.get(key) === result) cache.delete(key);
    throw error;
  }
}

function presentTitle(row) {
  return {
    appid: row.appid, name: row.name, genres: JSON.parse(row.genres), priceCents: row.price_cents,
    storeUrl: `https://store.steampowered.com/app/${row.appid}/`,
  };
}

export function presentAssessment(row, info, assess) {
  return { ...presentTitle(row), ...assess(row), requirementsSource: row.source_id };
}

export async function browseCatalogue(db, config, genreBit, size = PAGE_SIZE) {
  const { genre, budget, title, page } = config;
  const plan = ordering(config, false);
  const titleMatch = title ? await findTitleMatches(db, title) : null;
  const { results } = await db.prepare(`
    WITH input AS (SELECT ? AS genre, ? AS budget, ? AS cap, ? AS title, ? AS requested_page, CAST(? AS INTEGER) AS page_size)${title ? `,
    title_hits AS MATERIALIZED (
      SELECT CAST(key AS INTEGER) AS appid, CAST(value AS INTEGER) AS match_rank
      FROM json_each(?)
    )` : ""},
    candidates AS MATERIALIZED (
      SELECT d.appid, d.position${plan.fields},
        ${title ? "th.match_rank" : "1"} AS exact_match
      FROM ${title ? "title_hits th JOIN discovery_titles d ON d.appid = th.appid" : "discovery_titles d"} ${plan.join} CROSS JOIN input i
      WHERE ${genrePredicate(genreBit, Boolean(genre))} ${plan.dates}
        AND CASE i.budget WHEN 'any' THEN 1 WHEN 'unknown' THEN d.price_cents IS NULL ELSE d.price_cents <= i.cap END
    ), totals AS (
      SELECT c.total, (c.total + i.page_size - 1) / i.page_size AS pages, i.requested_page, i.page_size
      FROM (SELECT count(*) AS total FROM candidates) c CROSS JOIN input i
    ), nav AS (
      SELECT total, pages, min(requested_page, max(1, pages)) AS page, page_size FROM totals
    ), visible AS (
      SELECT * FROM candidates ORDER BY exact_match, ${plan.order}
      LIMIT (SELECT page_size FROM nav) OFFSET (SELECT (page - 1) * page_size FROM nav)
    )
    SELECT nav.*, t.appid, t.name, t.genres, t.price_cents
    FROM nav LEFT JOIN visible ON 1=1 LEFT JOIN titles t ON t.appid = visible.appid
    ORDER BY visible.exact_match, visible.priority DESC, visible.position, visible.appid
  `).bind(genre, budget, BUDGET.get(budget), title.toLowerCase(), page, size, ...(title ? [titleMatch.hitsJson] : []), ...(genreBit ? [genreBit] : []), ...plan.args).all();
  const summary = results[0];
  return {
    total: summary.total, shown: summary.total, page: summary.page, pages: summary.pages, pageSize: size,
    view: "all", requestedView: "all", scope: "catalogue", profile: null,
    items: results.filter(({ appid }) => appid != null).map(presentTitle),
  };
}

export async function searchCatalogue(db, info, config, genreBit, size = PAGE_SIZE) {
  const assess = assessmentFor(config);
  const assessTiers = assessmentTiersFor(config);
  const { cpu, gpu, ram, genre, budget, view, page, title, browseFallback } = config;
  const titleMatch = title ? await findTitleMatches(db, title) : null;
  const [grades, features] = await Promise.all([
    groupGrades(db, info, config, assessTiers, titleMatch?.groupIds ?? null),
    discoveryFeatures(db),
  ]);
  const plan = ordering(config, true);
  const tagTable = info.mode === "private"
    ? (features.gameMetadata ? "game_metadata" : features.gameCards ? "game_cards" : null)
    : (features.gameCards ? "game_cards" : features.gameMetadata ? "game_metadata" : null);
  const hasVisualTierTable = !title && tagTable ? await ensureVisualTierTable(db, info, features, tagTable) : false;
  const { results } = await db.prepare(selectPage(genreBit, plan, {
    hasGenre: Boolean(genre), hasTitle: Boolean(title), hasClassifications: features.classifications,
    hasIndexedGenres: features.indexedGenres, cardTable: tagTable, hasVisualTierTable,
  })).bind(cpu, gpu, ram * 1024, genre, budget, BUDGET.get(budget),
    view, page, Number(browseFallback), size, title.toLowerCase(), grades,
    ...(title ? [titleMatch.hitsJson] : []), ...(genreBit ? [genreBit] : []), ...plan.args).all();
  const summary = results[0];
  return {
    counts: Object.fromEntries(ASSESSED_TYPES.map((type) => [type, summary[type]])),
    actionable: summary.actionable, total: summary.total, shown: summary.shown,
    page: summary.page, pages: summary.pages, pageSize: summary.page_size,
    view: summary.view, requestedView: view, scope: "catalogue", profile: presentProfile(config),
    items: results.filter(({ appid }) => appid != null).map((row) => presentAssessment(row, info, assess)),
  };
}
