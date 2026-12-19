import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { readFile, readdir, stat } from "node:fs/promises";
import { extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { openReleaseDatabase, releaseDirectory } from "../web/release-database.mjs";

export const root = fileURLToPath(new URL("../", import.meta.url));
export const bundleFiles = ["catalogue.sqlite", "game-details-0.sqlite", "game-details-1.sqlite"];
export const bundleMarker = "bundle.json";
const allowedTables = new Set([
  "catalogue", "titles", "pools", "measurements", "profile_matches", "daily_events", "feedback",
  "requirement_groups", "discovery_titles", "game_cards", "discovery_genre_cards", "discovery_genre_members",
  "catalogue_classifications",
]);

export const readJson = async (path) => JSON.parse(await readFile(path, "utf8"));
const sha = (value) => createHash("sha256").update(value).digest("hex");

export async function fileSha(path) {
  const hash = createHash("sha256");
  for await (const bytes of createReadStream(path)) hash.update(bytes);
  return hash.digest("hex");
}

async function treeDigest(directory, paths, textExtensions) {
  const entries = [];
  for (const name of paths.sort()) {
    const file = join(directory, name);
    const value = textExtensions.includes(extname(name))
      ? sha((await readFile(file, "utf8")).replaceAll("\r\n", "\n"))
      : await fileSha(file);
    entries.push([name, value]);
  }
  return sha(JSON.stringify(entries));
}

export async function preparationDigest() {
  const pipeline = (await readdir(join(root, "steam_pipeline")))
    .filter((name) => /\.(py|sql|json)$/.test(name))
    .map((name) => `steam_pipeline/${name}`);
  return treeDigest(root, [
    ...pipeline, "runtime/hardware-rules.json", "prototype/prepare_metadata.py",
    "prototype/game-metadata.sql", "prototype/discovery-schema.sql", "web/export_catalogue.py",
    "web/export_game_media.py", "web/schema.sql", "web/full-discovery.sql",
    "web/catalogue-classifications.json", "web/external-requirements-supplement.json",
  ], [".py", ".sql", ".json"]);
}

export async function frontendDigest() {
  const directory = join(root, "prototype/public");
  const paths = (await readdir(directory, { recursive: true, withFileTypes: true }))
    .filter((entry) => entry.isFile()).map((entry) => {
      const parent = (entry.parentPath ?? entry.path).slice(directory.length);
      return join(parent, entry.name).replaceAll("\\", "/").replace(/^\//, "");
    }).filter((name) => name !== "release.json");
  return treeDigest(directory, paths, [".html", ".css", ".mjs", ".js", ".txt", ".json", ""]);
}

export async function approvals(snapshot) {
  if (!/^[a-f0-9]{24}$/.test(snapshot)) throw new Error("The bundle needs a pinned Steam snapshot ID.");
  const compatibilityPath = join(releaseDirectory, `${snapshot}-compatibility.json`);
  const mediaPath = join(releaseDirectory, `${snapshot}-media.json`);
  const [compatibility, media] = await Promise.all([readJson(compatibilityPath), readJson(mediaPath)]);
  if ([compatibility, media].some((record) => record.snapshot_id !== snapshot || record.redistribution !== "approved") ||
      compatibility.compatibility_sha256 !== media.compatibility_sha256) {
    throw new Error("The compatibility and media approvals do not agree for this snapshot.");
  }
  return { compatibilityPath, mediaPath, compatibility, media };
}

async function hashFiles(directory) {
  const files = {};
  let total = 0;
  for (const name of bundleFiles) {
    const path = join(directory, name);
    const { size } = await stat(path);
    total += size;
    if (size >= 100 * 1024 ** 2) throw new Error(`${name} exceeds the release's Git file budget.`);
    files[name] = await fileSha(path);
  }
  if (total >= 245_000_000) throw new Error("The release exceeds the budget for the Vercel game detail bundle.");
  return files;
}

export async function createManifest(snapshot, directory) {
  const { compatibilityPath, mediaPath } = await approvals(snapshot);
  const [compatibility, media, preparation, genreIndex, files] = await Promise.all([
    readFile(compatibilityPath, "utf8"), readFile(mediaPath, "utf8"), preparationDigest(),
    treeDigest(root, ["web/genre_index.py", "web/preferences.json"], [".py", ".json"]), hashFiles(directory),
  ]);
  return {
    format: 1, snapshot, preparation, genreIndex,
    approvals: { compatibility: sha(compatibility.replaceAll("\r\n", "\n")), media: sha(media.replaceAll("\r\n", "\n")) },
    files,
  };
}

export async function verifyBundle(directory = releaseDirectory) {
  const expected = await readJson(join(directory, bundleMarker));
  const actual = await createManifest(expected.snapshot, directory);
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error("The bundle has stale preparation inputs, approvals, or database files.");
  }
  const db = await openReleaseDatabase(true, directory);
  try {
    const row = db.prepare("SELECT revision, mode FROM catalogue").get();
    const tables = db.prepare("SELECT name FROM sqlite_schema WHERE type='table'").all().map(({ name }) => name);
    if (row?.revision !== expected.snapshot || row.mode !== "cleared" ||
        tables.length !== allowedTables.size || tables.some((name) => !allowedTables.has(name))) {
      throw new Error("The bundle contains unexpected data or does not use the approved snapshot.");
    }
    const countRows = (table) => db.prepare(`SELECT count(*) AS total FROM ${table}`).get().total;
    const games = countRows("titles");
    if (!games || countRows("discovery_titles") !== games || countRows("game_cards") !== games) {
      throw new Error("The bundle does not cover the same titles for search and artwork.");
    }
    if (!countRows("discovery_genre_cards") || countRows("discovery_genre_members") !== games || db.prepare(`
      SELECT 1 FROM discovery_genre_cards c
      LEFT JOIN discovery_genre_members m ON m.appid = c.cover_appid
      WHERE c.members <= 0 OR (c.cover_appid IS NOT NULL AND COALESCE(m.mask & c.bit, 0) = 0)
    `).get()) throw new Error("The genre collection index is inconsistent.");
    const batches = new Set();
    for (const part of [0, 1]) {
      const layout = db.prepare(`SELECT name FROM details_${part}.sqlite_schema WHERE type='table'`).all();
      if (layout.length !== 1 || layout[0].name !== "batches") throw new Error("Unexpected tables in a media shard.");
      for (const { id } of db.prepare(`SELECT id FROM details_${part}.batches`).all()) {
        if (id % 2 !== part) throw new Error("A detail batch is in the wrong shard.");
        batches.add(id);
      }
    }
    const cards = db.prepare("SELECT DISTINCT detail_batch FROM game_cards").all();
    if (cards.length !== batches.size || cards.some(({ detail_batch }) => !batches.has(detail_batch))) {
      throw new Error("The artwork cards and detail shards are out of sync.");
    }
    return { snapshot: actual.snapshot, games, bundle: sha(JSON.stringify(actual.files)) };
  } finally {
    db.close();
  }
}
