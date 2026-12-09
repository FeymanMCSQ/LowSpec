CREATE TABLE IF NOT EXISTS game_metadata (
    appid INTEGER PRIMARY KEY,
    header_image TEXT,
    screenshots TEXT NOT NULL CHECK (json_valid(screenshots)),
    description TEXT,
    positive INTEGER,
    negative INTEGER,
    release_date TEXT,
    developers TEXT,
    publishers TEXT,
    tags TEXT NOT NULL CHECK (json_valid(tags))
);
