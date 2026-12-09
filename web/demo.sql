INSERT INTO catalogue VALUES (1, 'demo-v2', 'demo', '["Adventure","Puzzle","Strategy"]')
ON CONFLICT(id) DO UPDATE SET revision = excluded.revision WHERE catalogue.mode = 'demo';

INSERT INTO titles VALUES
  (1, 'Paper Harbor', 0, '["Adventure","Puzzle"]', 'demo', '["intel core i5-8250u"]', '["intel uhd graphics 620"]', 4096, 0, 0),
  (2, 'Lantern Post', 499, '["Puzzle"]', 'demo', '["intel core i5-8250u"]', '["intel uhd graphics 620"]', 8192, 0, 0),
  (3, 'Garden of Signals', 599, '["Strategy"]', 'demo', '["intel core i5-8250u"]', '["intel hd graphics 4000"]', 4096, 0, 0),
  (4, 'The Old Switchyard', 999, '["Adventure","Strategy"]', 'demo', '["intel core i5-8250u"]', '["intel uhd graphics 620"]', 16384, 0, 0),
  (5, 'Cloud Cartographer', NULL, '["Adventure"]', NULL, NULL, NULL, NULL, NULL, NULL),
  (6, 'Rooftop Relay', 199, '["Puzzle"]', 'demo', '[{"cores":2}]', '[{"feature_level":"11_0"}]', 4096, 0, 0),
  (7, 'Tiny Observatory', 0, '["Strategy"]', 'demo', '["intel core i5-8250u"]', '["intel uhd graphics 620"]', 4096, 0, 0),
  (8, 'Moonlit Workshop', 299, '["Puzzle"]', 'demo', '[{"cores":2}]', '[{"feature_level":"11_0"}]', 4096, 0, 0),
  (9, 'Pocket Orchard', 599, '["Strategy"]', 'demo', '[{"cores":4}]', '[{"feature_level":"11_0"}]', 4096, 0, 0),
  (10, 'Harbor Letters', 499, '["Adventure"]', 'demo', '["intel core i5-8250u"]', '["intel uhd graphics 620"]', 4096, 0, 0),
  (11, 'Night Train Atlas', 999, '["Adventure"]', 'demo', '["intel core i5-8250u"]', '["intel uhd graphics 620"]', 4096, 0, 0),
  (12, 'Bramble Bridge', 0, '["Puzzle","Adventure"]', 'demo', '["intel core i5-8250u"]', '["intel uhd graphics 620"]', 4096, 0, 0),
  (13, 'Semaphore Station', 499, '["Strategy"]', 'demo', '["intel core i5-8250u"]', '["intel uhd graphics 620"]', 4096, 0, 0)
ON CONFLICT(appid) DO UPDATE SET cpu = excluded.cpu, gpu = excluded.gpu WHERE titles.source_id = 'demo';

DELETE FROM pools WHERE EXISTS (SELECT 1 FROM catalogue WHERE mode = 'demo');

WITH budgets(id, cap) AS (VALUES ('any', NULL), ('free', 0), ('5', 500), ('10', 1000), ('20', 2000), ('unknown', NULL)),
genres(value) AS (VALUES (''), ('Adventure'), ('Puzzle'), ('Strategy'))
INSERT OR IGNORE INTO pools
SELECT json_array('browse', g.value, b.id),
       row_number() OVER (PARTITION BY g.value, b.id ORDER BY t.appid), t.appid
FROM titles t CROSS JOIN genres g CROSS JOIN budgets b
WHERE (g.value = '' OR EXISTS (SELECT 1 FROM json_each(t.genres) WHERE value = g.value))
  AND (b.id = 'any' OR (b.id = 'unknown' AND t.price_cents IS NULL) OR t.price_cents <= b.cap);

WITH models AS (
  SELECT 'cpu' AS kind, value AS model, appid FROM titles, json_each(cpu) WHERE json_each.type = 'text'
  UNION ALL
  SELECT 'gpu', value, appid FROM titles, json_each(gpu) WHERE json_each.type = 'text'
)
INSERT OR IGNORE INTO pools
SELECT json_array(kind, model), row_number() OVER (PARTITION BY kind, model ORDER BY appid), appid
FROM models;
