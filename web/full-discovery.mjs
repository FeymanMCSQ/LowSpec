import { ASSESSED_TYPES, assessmentFor } from "../prototype/performance/assessment.mjs";
import { GENRE_TIER_SQL } from "../prototype/performance/ml-engine.mjs";
import { BUDGET, presentProfile } from "./catalogue.mjs";
import preferences from "./preferences.json" with { type: "json" };

const schemas = new WeakMap();
const ranks = new WeakMap();
const PAGE_SIZE = 24;

export async function discoveryFeatures(db) {
  const cached = schemas.get(db);
  if (cached) return cached;
  const query = Promise.resolve().then(() => db.prepare(`SELECT name FROM sqlite_master
    WHERE type='table' AND name IN ('discovery_titles', 'publisher_minimum', 'discovery_genre_cards', 'catalogue_classifications')`).all())
    .then(({ results }) => ({
      complete: results.some(({ name }) => name === "discovery_titles"),
      publisherText: results.some(({ name }) => name === "publisher_minimum"),
      indexedGenres: results.some(({ name }) => name === "discovery_genre_cards"),
      classifications: results.some(({ name }) => name === "catalogue_classifications"),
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

const selectPage = (genreBit, plan, { hasGenre, hasTitle, hasClassifications = false, hasIndexedGenres = false }) => {
  const rankExpr = hasIndexedGenres
    ? `((grades.packed >> (${GENRE_TIER_SQL} * 7)) & 127)`
    : "((grades.packed >> 14) & 127)";
  return `
WITH input AS (
  SELECT ? AS cpu, ? AS gpu, ? AS ram_mib, ? AS genre, ? AS budget, ? AS cap,
    ? AS requested_view, ? AS requested_page, ? AS fallback, CAST(? AS INTEGER) AS page_size, ? AS title
), grades AS MATERIALIZED (
  SELECT CAST(key AS INTEGER) + 1 AS group_id, CAST(value AS INTEGER) AS packed
  FROM json_each(?)
), measured AS MATERIALIZED (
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
    SELECT d.appid, d.position, ${rankExpr} AS rank, m.observation, i.requested_view${plan.fields},
      ${hasClassifications ? "coalesce(cc.exclude_from_recommendations, 0)" : "0"} AS excluded_non_game,
      ${hasTitle ? "CASE WHEN d.search_name = i.title OR CAST(d.appid AS TEXT) = i.title THEN 0 ELSE 1 END" : "1"} AS exact_match,
      CASE WHEN m.observation IS NOT NULL AND (${rankExpr}) / 10 <> 6 THEN 0 ELSE (${rankExpr}) / 10 END AS grade,
      CASE WHEN m.observation IS NOT NULL AND (${rankExpr}) / 10 <> 6 THEN m.measured_actionable
           ELSE (${rankExpr}) / 10 IN (1, 2) END AS actionable
    FROM grades JOIN discovery_titles d USING (group_id)
    ${hasIndexedGenres ? "LEFT JOIN discovery_genre_members gt_m ON gt_m.appid = d.appid" : ""}
    ${plan.join}
    CROSS JOIN input i
    LEFT JOIN measured m ON m.appid = d.appid
    ${hasClassifications ? "LEFT JOIN catalogue_classifications cc ON cc.appid = d.appid" : ""}
    WHERE ${genrePredicate(genreBit, hasGenre)} ${plan.dates}
      AND CASE i.budget WHEN 'any' THEN 1 WHEN 'unknown' THEN d.price_cents IS NULL ELSE d.price_cents <= i.cap END
      ${hasTitle ? "AND (instr(d.search_name, i.title) > 0 OR CAST(d.appid AS TEXT) = i.title)" : ""}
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
SELECT n.*, t.*, v.observation, r.era${hasIndexedGenres ? ", gt_m.mask AS genre_mask" : ""}
FROM nav n LEFT JOIN visible v ON 1=1
LEFT JOIN titles t ON t.appid = v.appid
LEFT JOIN discovery_titles d ON d.appid = v.appid
LEFT JOIN requirement_groups r ON r.group_id = d.group_id
${hasIndexedGenres ? "LEFT JOIN discovery_genre_members gt_m ON gt_m.appid = v.appid" : ""}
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

function packedRankCode(row, assess) {
  const r0 = rankCode(assess({ ...row, genreTier: 0 }));
  const r1 = rankCode(assess({ ...row, genreTier: 1 }));
  const r2 = rankCode(assess({ ...row, genreTier: 2 }));
  const r3 = rankCode(assess({ ...row, genreTier: 3 }));
  return r0 | (r1 << 7) | (r2 << 14) | (r3 << 21);
}

async function groupGrades(db, info, config, assess) {
  if (config.title) {
    const title = config.title.toLowerCase();
    // Exact-title checks should not need a full-profile assessment first.
    const { results } = await db.prepare(`
      SELECT g.* FROM requirement_groups g
      WHERE g.group_id IN (
        SELECT DISTINCT group_id FROM discovery_titles
        WHERE instr(search_name, ?) > 0 OR CAST(appid AS TEXT) = ?
      )
    `).bind(title, title).all();
    return JSON.stringify(Object.fromEntries(results.map((row) => [row.group_id - 1, packedRankCode(row, assess)])));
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
      for (const row of results) grades[row.group_id - 1] = packedRankCode(row, assess);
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
  const { results } = await db.prepare(`
    WITH input AS (SELECT ? AS genre, ? AS budget, ? AS cap, ? AS title, ? AS requested_page, CAST(? AS INTEGER) AS page_size),
    candidates AS MATERIALIZED (
      SELECT d.appid, d.position${plan.fields},
        ${title ? "CASE WHEN d.search_name = i.title OR CAST(d.appid AS TEXT) = i.title THEN 0 ELSE 1 END" : "1"} AS exact_match
      FROM discovery_titles d ${plan.join} CROSS JOIN input i
      WHERE ${genrePredicate(genreBit, Boolean(genre))} ${plan.dates}
        AND CASE i.budget WHEN 'any' THEN 1 WHEN 'unknown' THEN d.price_cents IS NULL ELSE d.price_cents <= i.cap END
        ${title ? "AND (instr(d.search_name, i.title) > 0 OR CAST(d.appid AS TEXT) = i.title)" : ""}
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
  `).bind(genre, budget, BUDGET.get(budget), title.toLowerCase(), page, size, ...(genreBit ? [genreBit] : []), ...plan.args).all();
  const summary = results[0];
  return {
    total: summary.total, shown: summary.total, page: summary.page, pages: summary.pages, pageSize: size,
    view: "all", requestedView: "all", scope: "catalogue", profile: null,
    items: results.filter(({ appid }) => appid != null).map(presentTitle),
  };
}

export async function searchCatalogue(db, info, config, genreBit, size = PAGE_SIZE) {
  const assess = assessmentFor(config);
  const [grades, features] = await Promise.all([groupGrades(db, info, config, assess), discoveryFeatures(db)]);
  const { cpu, gpu, ram, genre, budget, view, page, title, browseFallback } = config;
  const plan = ordering(config, true);
  const { results } = await db.prepare(selectPage(genreBit, plan, {
    hasGenre: Boolean(genre), hasTitle: Boolean(title), hasClassifications: features.classifications,
    hasIndexedGenres: features.indexedGenres,
  })).bind(cpu, gpu, ram * 1024, genre, budget, BUDGET.get(budget),
    view, page, Number(browseFallback), size, title.toLowerCase(), grades, ...(genreBit ? [genreBit] : []), ...plan.args).all();
  const summary = results[0];
  return {
    counts: Object.fromEntries(ASSESSED_TYPES.map((type) => [type, summary[type]])),
    actionable: summary.actionable, total: summary.total, shown: summary.shown,
    page: summary.page, pages: summary.pages, pageSize: summary.page_size,
    view: summary.view, requestedView: view, scope: "catalogue", profile: presentProfile(config),
    items: results.filter(({ appid }) => appid != null).map((row) => presentAssessment(row, info, assess)),
  };
}
