CREATE TABLE snapshot (
    id TEXT PRIMARY KEY,
    steam_redistribution_verified INTEGER NOT NULL CHECK (steam_redistribution_verified IN (0, 1))
);

CREATE TABLE sources (
    id TEXT PRIMARY KEY,
    revision TEXT NOT NULL,
    sha256 TEXT NOT NULL,
    url TEXT NOT NULL,
    license TEXT NOT NULL,
    upstream_rights TEXT NOT NULL
);

CREATE TABLE games (
    appid INTEGER PRIMARY KEY CHECK (appid > 0),
    name TEXT,
    windows INTEGER CHECK (windows IN (0, 1)),
    mac INTEGER CHECK (mac IN (0, 1)),
    linux INTEGER CHECK (linux IN (0, 1)),
    source_id TEXT NOT NULL REFERENCES sources(id)
);

CREATE TABLE preferences (
    appid INTEGER NOT NULL REFERENCES games(appid),
    label TEXT NOT NULL COLLATE NOCASE,
    PRIMARY KEY (appid, label)
) WITHOUT ROWID;

CREATE TABLE requirements (
    appid INTEGER NOT NULL REFERENCES games(appid),
    platform TEXT NOT NULL CHECK (platform IN ('windows', 'mac', 'linux')),
    tier TEXT NOT NULL CHECK (tier IN ('minimum', 'recommended')),
    source_id TEXT NOT NULL REFERENCES sources(id),
    cpu TEXT CHECK (json_valid(cpu)),
    gpu TEXT CHECK (json_valid(gpu)),
    ram_mib INTEGER CHECK (ram_mib > 0),
    gpu_vram_condition INTEGER NOT NULL CHECK (gpu_vram_condition IN (0, 1)),
    extra_hardware_conditions INTEGER NOT NULL CHECK (extra_hardware_conditions IN (0, 1)),
    PRIMARY KEY (appid, platform, tier)
) WITHOUT ROWID;

CREATE TABLE benchmarks (
    kind TEXT NOT NULL CHECK (kind IN ('cpu', 'gpu')),
    model TEXT NOT NULL,
    version TEXT NOT NULL,
    backend TEXT NOT NULL,
    score REAL NOT NULL CHECK (score > 0),
    sample_count INTEGER NOT NULL CHECK (sample_count >= 3),
    PRIMARY KEY (kind, model, version, backend)
) WITHOUT ROWID;

CREATE TABLE gaming_observations (
    observation_id TEXT PRIMARY KEY,
    source_id TEXT NOT NULL REFERENCES sources(id),
    appid INTEGER NOT NULL CHECK (appid > 0),
    scenario TEXT NOT NULL CHECK (scenario IN ('gameplay', 'built_in_benchmark', 'standalone_benchmark')),
    cpu_label TEXT NOT NULL,
    gpu_label TEXT NOT NULL,
    cpu_model TEXT,
    gpu_model TEXT,
    ram_mib INTEGER NOT NULL CHECK (ram_mib > 0),
    platform TEXT NOT NULL CHECK (platform IN ('windows', 'mac', 'linux')),
    average_fps REAL NOT NULL CHECK (average_fps > 0),
    settings TEXT NOT NULL CHECK (json_valid(settings)),
    proof_url TEXT NOT NULL
);
