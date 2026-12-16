-- Private custodian query. Run on the requirements DB after attaching the
-- corresponding metadata DB read-only as metadata. Keep results restricted.
-- AppID is the minimum grouping unit. Combine editions/series before sampling.
-- No parser tags, selected source, model output or reviewer answers.
SELECT t.appid, t.platform, t.tier, t.source_id, s.revision, s.sha256,
       m.release_date, t.original_text, t.display_text,
       count(*) OVER (PARTITION BY t.appid, t.platform, t.tier) AS source_count
FROM requirement_text t
JOIN sources s ON s.id=t.source_id
LEFT JOIN metadata.game_metadata m ON m.appid=t.appid
ORDER BY t.appid, t.platform, t.tier, t.source_id;
