CREATE TABLE IF NOT EXISTS requirement_text (
    appid INTEGER NOT NULL,
    platform TEXT NOT NULL,
    tier TEXT NOT NULL,
    source_id TEXT NOT NULL,
    original_text TEXT NOT NULL,
    display_text TEXT NOT NULL,
    unresolved_fields TEXT NOT NULL CHECK (json_valid(unresolved_fields)),
    PRIMARY KEY (appid, platform, tier, source_id)
) WITHOUT ROWID;
