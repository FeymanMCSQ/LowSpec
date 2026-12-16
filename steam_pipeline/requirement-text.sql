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

-- Private only, excluded from the D1 and catalogue exports.
CREATE TABLE IF NOT EXISTS requirement_analysis (
    appid INTEGER NOT NULL, platform TEXT NOT NULL, tier TEXT NOT NULL,
    source_id TEXT NOT NULL, parsed TEXT NOT NULL CHECK(json_valid(parsed)),
    evidence TEXT NOT NULL CHECK(json_valid(evidence)),
    PRIMARY KEY (appid, platform, tier, source_id)
) WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS requirement_resolution (
    appid INTEGER NOT NULL, platform TEXT NOT NULL, tier TEXT NOT NULL,
    primary_source TEXT NOT NULL, selected_source TEXT NOT NULL, reason TEXT NOT NULL,
    conflicts TEXT NOT NULL CHECK(json_valid(conflicts)),
    additions TEXT NOT NULL CHECK(json_valid(additions)),
    PRIMARY KEY (appid, platform, tier)
) WITHOUT ROWID;
