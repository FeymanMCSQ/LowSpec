// The SQLite queries also work with a D1 binding's prepare/bind API.

export const BENCHMARKS = "SELECT * FROM benchmarks ORDER BY kind, model, version, backend";
export const GAME = "SELECT appid, name, windows, mac, linux FROM games WHERE appid = ?";
export const GAME_TIERS = "SELECT * FROM requirements WHERE appid = ? AND platform = ? ORDER BY tier";
export const GAMING_OBSERVATIONS = `
  SELECT observation_id, source_id, scenario, cpu_label, gpu_label, ram_mib,
         platform, average_fps, settings, proof_url
  FROM gaming_observations
  WHERE appid = ? AND platform = ? AND cpu_model = ? AND ram_mib = ?
    AND gpu_model IN (SELECT value FROM json_each(?))
  ORDER BY observation_id LIMIT 30
`;

// This query considers the whole pinned catalogue for the offline ranking command.
export const CATALOGUE_CANDIDATES = `
  WITH matches AS (
    SELECT appid, COUNT(*) AS preference_matches
    FROM preferences WHERE label IN (SELECT value FROM json_each(?))
    GROUP BY appid
  )
  SELECT g.appid, g.name, COALESCE(m.preference_matches, 0) AS preference_matches,
         r.source_id, r.cpu, r.gpu, r.ram_mib, r.gpu_vram_condition, r.extra_hardware_conditions
  FROM games g
  LEFT JOIN matches m ON m.appid = g.appid
  LEFT JOIN requirements r ON r.appid = g.appid AND r.platform = ? AND r.tier = 'minimum'
  WHERE (? = 1 OR m.appid IS NOT NULL)
    AND COALESCE(CASE ? WHEN 'windows' THEN g.windows WHEN 'mac' THEN g.mac ELSE g.linux END, 1) = 1
  ORDER BY g.appid
`;

const STATUS_ORDER = { compatible: 0, unknown: 1, incompatible: 2 };

export function compareRecommendations(a, b) {
  return STATUS_ORDER[a.status] - STATUS_ORDER[b.status]
    || b.preference_matches - a.preference_matches
    || (b.score ?? -1) - (a.score ?? -1)
    || a.appid - b.appid;
}
