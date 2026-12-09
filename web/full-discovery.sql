CREATE TABLE IF NOT EXISTS requirement_groups (
    group_id INTEGER PRIMARY KEY,
    source_id TEXT,
    cpu TEXT,
    gpu TEXT,
    ram_mib INTEGER,
    gpu_vram_condition INTEGER,
    extra_hardware_conditions INTEGER,
    era INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS discovery_titles (
    appid INTEGER PRIMARY KEY REFERENCES titles(appid),
    group_id INTEGER NOT NULL REFERENCES requirement_groups(group_id),
    position INTEGER NOT NULL,
    search_name TEXT NOT NULL,
    price_cents INTEGER,
    genres TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS discovery_by_group ON discovery_titles(group_id, position, price_cents, genres, search_name);
