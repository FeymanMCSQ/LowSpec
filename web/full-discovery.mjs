import { ASSESSED_TYPES, assessmentFor } from "../prototype/performance/assessment.mjs";
import { BUDGET, presentProfile } from "./catalogue.mjs";

const schemas = new WeakMap();
const ranks = new WeakMap();
const PAGE_SIZE = 24;

export async function discoveryFeatures(db) {
  const cached = schemas.get(db);
  if (cached) return cached;
  const query = Promise.resolve().then(() => db.prepare(`SELECT name FROM sqlite_master
    WHERE type='table' AND name IN ('discovery_titles', 'publisher_minimum', 'discovery_genre_cards')`).all())
    .then(({ results }) => ({
      complete: results.some(({ name }) => name === "discovery_titles"),
      publisherText: results.some(({ name }) => name === "publisher_minimum"),
      indexedGenres: results.some(({ name }) => name === "discovery_genre_cards"),
    }));
  schemas.set(db, query);
  try {
    return await query;
  } catch (error) {
    schemas.delete(db);
    throw error;
  }
}

function genrePredicate(genreBit) {
  return genreBit ? "d.appid IN (SELECT appid FROM discovery_genre_members WHERE mask & ? <> 0)"
    : "(i.genre = '' OR EXISTS (SELECT 1 FROM json_each(d.genres) WHERE value = i.genre))";
}

const selectPage = (genreBit) => `
WITH input AS (
  SELECT ? AS cpu, ? AS gpu, ? AS ram_mib, ? AS genre, ? AS budget, ? AS cap,
    ? AS requested_view, ? AS requested_page, ? AS fallback, CAST(? AS INTEGER) AS page_size, ? AS title
), grades AS MATERIALIZED (
  SELECT CAST(key AS INTEGER) + 1 AS group_id, CAST(value AS INTEGER) AS rank
  FROM json_each(?)
), candidates AS MATERIALIZED (
  SELECT d.appid, d.position, grades.rank, m.observation,
    CASE WHEN i.title <> '' AND (d.search_name = i.title OR CAST(d.appid AS TEXT) = i.title) THEN 0 ELSE 1 END AS exact_match,
    CASE WHEN m.observation IS NOT NULL AND grades.rank / 10 <> 6 THEN 0 ELSE grades.rank / 10 END AS grade,
    CASE WHEN m.observation IS NOT NULL AND grades.rank / 10 <> 6 THEN
           coalesce(json_array_length(m.observation, '$.runs'), 0) > 0 AND NOT EXISTS (
             SELECT 1 FROM json_each(m.observation, '$.runs')
             WHERE coalesce(json_type(value, '$.average_fps'), '') NOT IN ('integer','real')
                OR json_extract(value, '$.average_fps') < 30)
         ELSE grades.rank / 10 IN (1, 2) END AS actionable
  FROM grades JOIN discovery_titles d USING (group_id)
  CROSS JOIN input i
  LEFT JOIN measurements m ON m.appid = d.appid AND m.cpu = i.cpu AND m.gpu = i.gpu AND m.ram_mib = i.ram_mib
  WHERE ${genrePredicate(genreBit)}
    AND CASE i.budget WHEN 'any' THEN 1 WHEN 'unknown' THEN d.price_cents IS NULL ELSE d.price_cents <= i.cap END
    AND (i.title = '' OR instr(d.search_name, i.title) > 0 OR CAST(d.appid AS TEXT) = i.title)
), filtered AS MATERIALIZED (
  SELECT candidates.*, CASE requested_view
    WHEN 'all' THEN 1 WHEN 'best' THEN actionable OR grade = 3 WHEN 'actionable' THEN actionable
    WHEN 'tested' THEN grade = 0 WHEN 'minimum' THEN grade = 1 WHEN 'likely' THEN grade = 2
    WHEN 'borderline' THEN grade = 3 WHEN 'unknown' THEN grade = 4 WHEN 'estimated' THEN grade = 5
    WHEN 'below' THEN grade = 6 ELSE 0 END AS matches_view
  FROM candidates CROSS JOIN input
), totals AS (
  SELECT count(*) AS total, count(*) FILTER (WHERE actionable) AS actionable,
    count(*) FILTER (WHERE grade = 0) AS tested, count(*) FILTER (WHERE grade = 1) AS minimum,
    count(*) FILTER (WHERE grade = 2) AS likely, count(*) FILTER (WHERE grade = 3) AS borderline,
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
  SELECT f.appid, f.observation, f.grade, f.actionable, f.rank, f.position, f.exact_match
  FROM filtered f CROSS JOIN nav n
  WHERE f.matches_view OR n.view = 'all'
  ORDER BY exact_match, f.grade, f.actionable DESC, f.rank, f.position, f.appid
  LIMIT (SELECT page_size FROM nav) OFFSET (SELECT (page - 1) * page_size FROM nav)
)
SELECT n.*, t.*, v.observation, r.era
FROM nav n LEFT JOIN visible v ON 1=1
LEFT JOIN titles t ON t.appid = v.appid
LEFT JOIN discovery_titles d ON d.appid = v.appid
LEFT JOIN requirement_groups r ON r.group_id = d.group_id
ORDER BY v.exact_match, v.grade, v.actionable DESC, v.rank, v.position, v.appid
`;

function rankCode({ type, tier }) {
  // Within a verdict, prefer usable evidence and a plausible central estimate.
  // Coarse bands keep the popularity order meaningful within each group.
  const uncertain = tier.confidence.level === "unassessed";
  const band = tier.suitability?.central ?? 1;
  const penalty = uncertain ? 9 : (band >= 1.25 ? 0 : band >= 1 ? 1 : 2)
    + tier.confidence.incompleteComponents * 2;
  return 10 * ASSESSED_TYPES.indexOf(type) + penalty;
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
    return JSON.stringify(Object.fromEntries(results.map((row) => [row.group_id - 1, rankCode(assess(row))])));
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
      for (const row of results) grades[row.group_id - 1] = rankCode(assess(row));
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

export async function browseCatalogue(db, { genre, budget, title, page }, genreBit, size = PAGE_SIZE) {
  // Catalogue position is already ranked using the pinned review snapshot.
  const { results } = await db.prepare(`
    WITH input AS (SELECT ? AS genre, ? AS budget, ? AS cap, ? AS title, ? AS requested_page, CAST(? AS INTEGER) AS page_size),
    candidates AS MATERIALIZED (
      SELECT d.appid, d.position,
        CASE WHEN d.search_name = i.title OR CAST(d.appid AS TEXT) = i.title THEN 0 ELSE 1 END AS exact_match
      FROM discovery_titles d CROSS JOIN input i
      WHERE ${genrePredicate(genreBit)}
        AND CASE i.budget WHEN 'any' THEN 1 WHEN 'unknown' THEN d.price_cents IS NULL ELSE d.price_cents <= i.cap END
        AND (i.title = '' OR instr(d.search_name, i.title) > 0 OR CAST(d.appid AS TEXT) = i.title)
    ), totals AS (
      SELECT c.total, (c.total + i.page_size - 1) / i.page_size AS pages, i.requested_page, i.page_size
      FROM (SELECT count(*) AS total FROM candidates) c CROSS JOIN input i
    ), nav AS (
      SELECT total, pages, min(requested_page, max(1, pages)) AS page, page_size FROM totals
    ), visible AS (
      SELECT * FROM candidates ORDER BY exact_match, position, appid
      LIMIT (SELECT page_size FROM nav) OFFSET (SELECT (page - 1) * page_size FROM nav)
    )
    SELECT nav.*, t.appid, t.name, t.genres, t.price_cents
    FROM nav LEFT JOIN visible ON 1=1 LEFT JOIN titles t ON t.appid = visible.appid
    ORDER BY visible.exact_match, visible.position, visible.appid
  `).bind(genre, budget, BUDGET.get(budget), title.toLowerCase(), page, size, ...(genreBit ? [genreBit] : [])).all();
  const summary = results[0];
  return {
    total: summary.total, shown: summary.total, page: summary.page, pages: summary.pages, pageSize: size,
    view: "all", requestedView: "all", scope: "catalogue", profile: null,
    items: results.filter(({ appid }) => appid != null).map(presentTitle),
  };
}

export async function searchCatalogue(db, info, config, genreBit, size = PAGE_SIZE) {
  const assess = assessmentFor(config);
  const grades = await groupGrades(db, info, config, assess);
  const { cpu, gpu, ram, genre, budget, view, page, title, browseFallback } = config;
  const { results } = await db.prepare(selectPage(genreBit)).bind(cpu, gpu, ram * 1024, genre, budget, BUDGET.get(budget),
    view, page, Number(browseFallback), size, title.toLowerCase(), grades, ...(genreBit ? [genreBit] : [])).all();
  const summary = results[0];
  return {
    counts: Object.fromEntries(ASSESSED_TYPES.map((type) => [type, summary[type]])),
    actionable: summary.actionable, total: summary.total, shown: summary.shown,
    page: summary.page, pages: summary.pages, pageSize: summary.page_size,
    view: summary.view, requestedView: view, scope: "catalogue", profile: presentProfile(config),
    items: results.filter(({ appid }) => appid != null).map((row) => presentAssessment(row, info, assess)),
  };
}
