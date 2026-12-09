CREATE TABLE discovery_snapshot (
    snapshot_id TEXT PRIMARY KEY
);

CREATE TABLE discovery_details (
    appid INTEGER PRIMARY KEY,
    price_cents INTEGER CHECK (price_cents >= 0),
    genres TEXT NOT NULL CHECK (json_valid(genres)),
    review_count INTEGER NOT NULL CHECK (review_count >= 0),
    review_rank REAL NOT NULL
);

CREATE TABLE discovery_genres (
    genre TEXT NOT NULL COLLATE NOCASE,
    appid INTEGER NOT NULL,
    PRIMARY KEY (genre, appid)
) WITHOUT ROWID;
