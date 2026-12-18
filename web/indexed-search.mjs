import { BUDGET, gamePresenter, pageSize, presentProfile } from "./catalogue.mjs";

// Pick the page in SQLite. Only the returned titles are scored again
// to produce the detailed evidence shown alongside each result.
const INDEXED_PAGE = `
WITH input AS (
  SELECT ? AS cpu, ? AS gpu, ? AS ram_mib, ? AS genre, ? AS budget,
         ? AS price_cap, ? AS requested_view, ? AS requested_page, ? AS fallback, CAST(? AS INTEGER) AS page_size
), profile AS (
  SELECT * FROM input i
  WHERE EXISTS (SELECT 1 FROM profile_matches p WHERE p.cpu = i.cpu AND p.gpu = i.gpu)
), measured AS (
  SELECT m.appid, m.observation, j.value AS decision
  FROM profile i
  JOIN measurements m ON m.cpu = i.cpu AND m.gpu = i.gpu AND m.ram_mib = i.ram_mib
  JOIN json_each(?) j ON CAST(j.key AS INTEGER) = m.appid
), candidates AS (
  SELECT p.appid, p.grade + 1 AS grade, p.position, p.grade < 2 AS actionable, NULL AS observation
  FROM profile i
  JOIN profile_matches p ON p.cpu = i.cpu AND p.gpu = i.gpu
  JOIN titles t ON t.appid = p.appid
  WHERE t.ram_mib <= i.ram_mib AND NOT EXISTS (SELECT 1 FROM measured m WHERE m.appid = p.appid)
  UNION ALL
  SELECT appid, CASE WHEN decision < 0 THEN 6 ELSE 0 END, appid, decision > 0, observation FROM measured
), filtered AS (
  SELECT c.*, CASE i.requested_view
    WHEN 'all' THEN 1
    WHEN 'best' THEN c.actionable OR c.grade = 3
    WHEN 'actionable' THEN c.actionable
    WHEN 'tested' THEN c.grade = 0
    WHEN 'minimum' THEN c.grade = 1
    WHEN 'likely' THEN c.grade = 2
    WHEN 'borderline' THEN c.grade = 3
    WHEN 'below' THEN c.grade = 6
    ELSE 0
  END AS matches_view
  FROM candidates c
  JOIN titles t ON t.appid = c.appid
  CROSS JOIN input i
  WHERE (i.genre = '' OR EXISTS (SELECT 1 FROM json_each(t.genres) WHERE value = i.genre))
    AND CASE i.budget WHEN 'any' THEN 1 WHEN 'unknown' THEN t.price_cents IS NULL
        ELSE t.price_cents <= i.price_cap END
), totals AS (
  SELECT count(*) AS total, count(*) FILTER (WHERE actionable) AS actionable,
         count(*) FILTER (WHERE grade = 0) AS tested, count(*) FILTER (WHERE grade = 1) AS minimum,
         count(*) FILTER (WHERE grade = 2) AS likely, count(*) FILTER (WHERE grade = 3) AS borderline,
         count(*) FILTER (WHERE grade = 6) AS below, count(*) FILTER (WHERE matches_view) AS matched
  FROM filtered
), selected AS (
  SELECT t.*, CASE WHEN matched = 0 AND fallback = 1 THEN total ELSE matched END AS shown,
         CASE WHEN matched = 0 AND total > 0 AND fallback = 1 THEN 'all' ELSE requested_view END AS view
  FROM totals t CROSS JOIN input
), navigation AS (
  SELECT s.*, page_size, (shown + page_size - 1) / page_size AS pages,
         min(requested_page, max(1, (shown + page_size - 1) / page_size)) AS page
  FROM selected s CROSS JOIN input
), visible AS (
  SELECT f.appid, f.grade, f.position, f.actionable, f.observation
  FROM filtered f CROSS JOIN navigation n
  WHERE f.matches_view OR n.view = 'all'
  ORDER BY f.grade, f.actionable DESC, f.position, f.appid
  LIMIT (SELECT page_size FROM navigation) OFFSET (SELECT (page - 1) * page_size FROM navigation)
)
SELECT n.*, t.*, v.observation
FROM navigation n
LEFT JOIN visible v ON 1 = 1
LEFT JOIN titles t ON t.appid = v.appid
ORDER BY v.grade, v.actionable DESC, v.position, v.appid
`;

export async function searchIndexed(db, info, config, size = pageSize(info)) {
  if (!config.modernDirectX) return null;
  const { cpu, gpu, ram, genre, budget, view, page, browseFallback } = config;
  // This legacy index stores positive matches only. Check measured titles
  // against their actual requirements before choosing the page.
  const present = gamePresenter(info, config);
  const measured = await db.prepare(`SELECT t.*, m.observation FROM measurements m JOIN titles t USING(appid)
    WHERE m.cpu = ? AND m.gpu = ? AND m.ram_mib = ?`).bind(cpu, gpu, ram * 1024).all();
  const decisions = Object.fromEntries(measured.results.map(present).map(game =>
    [game.appid, game.type === "below" ? -1 : Number(game.actionable)]));
  const { results } = await db.prepare(INDEXED_PAGE).bind(
    cpu, gpu, ram * 1024, genre, budget, BUDGET.get(budget), view, page, Number(browseFallback), size,
    JSON.stringify(decisions),
  ).all();
  const summary = results[0];
  if (!summary.total) return null;
  return {
    counts: {
      tested: summary.tested, minimum: summary.minimum, likely: summary.likely,
      borderline: summary.borderline, below: summary.below, unknown: 0,
    },
    actionable: summary.actionable, total: summary.total, shown: summary.shown,
    page: summary.page, pages: summary.pages, pageSize: summary.page_size,
    view: summary.view, requestedView: view, scope: "indexed_matches",
    profile: presentProfile(config),
    items: results.filter((row) => row.appid != null).map(present),
  };
}
