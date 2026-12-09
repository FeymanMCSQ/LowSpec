CREATE TABLE IF NOT EXISTS catalogue (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    revision TEXT NOT NULL,
    mode TEXT NOT NULL CHECK (mode IN ('demo', 'cleared', 'private')),
    genres TEXT NOT NULL CHECK (json_valid(genres))
);

CREATE TABLE IF NOT EXISTS titles (
    appid INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    price_cents INTEGER,
    genres TEXT NOT NULL CHECK (json_valid(genres)),
    source_id TEXT,
    cpu TEXT,
    gpu TEXT,
    ram_mib INTEGER,
    gpu_vram_condition INTEGER,
    extra_hardware_conditions INTEGER
);

CREATE TABLE IF NOT EXISTS pools (
    scope TEXT NOT NULL,
    position INTEGER NOT NULL CHECK (position BETWEEN 1 AND 24),
    appid INTEGER NOT NULL REFERENCES titles(appid),
    PRIMARY KEY (scope, position)
) WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS measurements (
    appid INTEGER NOT NULL REFERENCES titles(appid),
    cpu TEXT NOT NULL,
    gpu TEXT NOT NULL,
    ram_mib INTEGER NOT NULL,
    observation TEXT NOT NULL CHECK (json_valid(observation)),
    PRIMARY KEY (appid, cpu, gpu, ram_mib)
) WITHOUT ROWID;

CREATE INDEX IF NOT EXISTS measurements_by_profile ON measurements(cpu, gpu, ram_mib, appid);

CREATE TABLE IF NOT EXISTS profile_matches (
    cpu TEXT NOT NULL,
    gpu TEXT NOT NULL,
    grade INTEGER NOT NULL CHECK (grade BETWEEN 0 AND 2),
    position INTEGER NOT NULL,
    appid INTEGER NOT NULL REFERENCES titles(appid),
    PRIMARY KEY (cpu, gpu, grade, position)
) WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS daily_events (
    day TEXT NOT NULL,
    event TEXT NOT NULL CHECK (event IN ('page_view')),
    count INTEGER NOT NULL,
    PRIMARY KEY (day, event)
) WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS feedback (
    appid INTEGER NOT NULL REFERENCES titles(appid),
    outcome TEXT NOT NULL CHECK (outcome IN ('played', 'performance_issues', 'would_not_launch')),
    count INTEGER NOT NULL,
    PRIMARY KEY (appid, outcome)
) WITHOUT ROWID;
