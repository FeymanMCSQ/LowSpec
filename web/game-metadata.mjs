import { gamePresenter, presentProfile } from "./catalogue.mjs";
import { discoveryFeatures, presentAssessment } from "./full-discovery.mjs";
import { assessmentFor } from "../prototype/performance/assessment.mjs";

const metadataTables = new WeakMap();
const genreIndexes = new WeakMap();
const FEATURED_GENRES = ["Action", "RPG", "Strategy", "Simulation", "Adventure", "Puzzle", "Racing", "Horror"];
export const TAG_GENRES = new Set(["Puzzle", "Horror"]);

function cardTable(info) {
  return info.mode === "private" ? "game_metadata" : "game_cards";
}

export async function hasGameMetadata(db, info) {
  if (info.mode === "demo") return false;
  const cached = metadataTables.get(db);
  if (cached?.revision === info.revision) return cached.present;
  const present = Boolean(await db.prepare(
    "SELECT 1 AS present FROM sqlite_master WHERE type = 'table' AND name = ?",
  ).bind(cardTable(info)).first());
  metadataTables.set(db, { revision: info.revision, present });
  return present;
}

async function loadGenreCollections(db, info, complete) {
  const genres = FEATURED_GENRES.filter((genre) => info.genres.includes(genre));
  const tagged = new Map();
  if (!await hasGameMetadata(db, info)) {
    return { collections: genres.map((genre) => ({ genre, headerImage: null })), tagged };
  }

  const table = cardTable(info);
  const { results: nativeCovers } = await db.prepare(`
    SELECT json_extract(p.scope, '$[1]') AS genre, p.appid, m.header_image AS headerImage,
      EXISTS (SELECT 1 FROM json_each(m.tags)
              WHERE value = json_extract(p.scope, '$[1]') AND CAST(key AS INTEGER) < 5) AS featured
    FROM pools p JOIN ${table} m USING (appid)
    WHERE p.scope IN (SELECT value FROM json_each(?)) AND m.header_image IS NOT NULL
    ORDER BY featured DESC, p.position, p.appid
  `).bind(JSON.stringify(genres.map((genre) => JSON.stringify(["browse", genre, "any"])))).all();

  const tagCovers = [];
  if (complete) {
    // Steam exposes these genres as tags. Build their membership once per catalogue
    // revision so genre searches can match AppIDs without scanning each game's tags.
    const { results } = await db.prepare(`
      SELECT tag.value AS genre, d.appid, m.header_image AS headerImage,
             CAST(tag.key AS INTEGER) < 5 AS featured
      FROM ${table} m JOIN discovery_titles d USING (appid)
      CROSS JOIN json_each(m.tags) tag
      WHERE (instr(m.tags, '"Puzzle"') > 0 OR instr(m.tags, '"Horror"') > 0)
        AND tag.value IN ('Puzzle', 'Horror')
      ORDER BY featured DESC, d.position, d.appid
    `).all();
    for (const genre of TAG_GENRES) {
      const members = results.filter((row) => row.genre === genre);
      if (!members.length) continue;
      tagged.set(genre, JSON.stringify(members.map(({ appid }) => appid)));
      tagCovers.push(...members.filter(({ headerImage }) => headerImage));
    }
  }

  const used = new Set();
  const collections = FEATURED_GENRES.filter((genre) => genres.includes(genre) || tagged.has(genre)).map((genre) => {
    const candidates = [...nativeCovers, ...tagCovers].filter((cover) => cover.genre === genre);
    const cover = candidates.find(({ appid }) => !used.has(appid)) ?? candidates[0];
    if (cover) used.add(cover.appid);
    return { genre, headerImage: cover?.headerImage ?? null };
  });
  return { collections, tagged };
}

export async function genreCollections(db, info, complete) {
  const cached = genreIndexes.get(db);
  if (cached?.revision === info.revision) return cached.value;
  const value = loadGenreCollections(db, info, complete);
  genreIndexes.set(db, { revision: info.revision, value });
  try {
    return await value;
  } catch (error) {
    if (genreIndexes.get(db)?.value === value) genreIndexes.delete(db);
    throw error;
  }
}

function summary(row) {
  const total = (row.positive ?? 0) + (row.negative ?? 0);
  return {
    headerImage: row.header_image,
    tags: JSON.parse(row.tags),
    reviews: row.positive == null || row.negative == null ? null : {
      positive: row.positive,
      negative: row.negative,
      total,
      percent: total ? Math.round(row.positive * 100 / total) : null,
    },
  };
}

export async function enrichPage(db, info, data) {
  if (!data.items.length || !await hasGameMetadata(db, info)) return data;
  const ids = data.items.map(({ appid }) => appid);
  const { results } = await db.prepare(`
    SELECT appid, header_image, positive, negative, tags FROM ${cardTable(info)}
    WHERE appid IN (${ids.map(() => "?").join(",")})
  `).bind(...ids).all();
  const metadata = new Map(results.map((row) => [row.appid, summary(row)]));
  return { ...data, items: data.items.map((item) => ({ ...item, ...metadata.get(item.appid) })) };
}

async function readGameMetadata(db, info, appid) {
  if (info.mode === "private") {
    const row = await db.prepare("SELECT * FROM game_metadata WHERE appid = ?").bind(appid).first();
    return row ? {
      ...summary(row), screenshots: JSON.parse(row.screenshots), description: row.description,
      releaseDate: row.release_date, developers: row.developers, publishers: row.publishers,
    } : null;
  }

  const row = await db.prepare("SELECT * FROM game_cards WHERE appid = ?").bind(appid).first();
  if (!row) return null;
  const { payload } = await db.prepare("SELECT payload FROM game_detail_batches WHERE id = ?")
    .bind(row.detail_batch).first();
  const stream = new Blob([payload]).stream().pipeThrough(new DecompressionStream("gzip"));
  const batch = await new Response(stream).json();
  const [screenshots, description, releaseDate, developers, publishers] = batch[appid];
  return { ...summary(row), screenshots, description, releaseDate, developers, publishers };
}

export async function gameDetails(db, info, appid, config, readOnly) {
  const { complete, publisherText } = await discoveryFeatures(db);
  const era = complete ? ", (SELECT g.era FROM discovery_titles d JOIN requirement_groups g USING(group_id) WHERE d.appid=t.appid) AS era" : "";
  const row = config ? await db.prepare(`
    SELECT t.*, m.observation ${era} FROM titles t
    LEFT JOIN measurements m ON m.appid = t.appid AND m.cpu = ? AND m.gpu = ? AND m.ram_mib = ?
    WHERE t.appid = ?
  `).bind(config.cpu, config.gpu, config.ram * 1024, appid).first()
    : await db.prepare("SELECT * FROM titles WHERE appid = ?").bind(appid).first();
  if (!row) return null;
  const game = config ? (complete ? presentAssessment(row, info, assessmentFor(config)) : gamePresenter(info, config)(row)) : {
    appid, name: row.name, genres: JSON.parse(row.genres), priceCents: row.price_cents,
    storeUrl: info.mode === "demo" ? null : `https://store.steampowered.com/app/${appid}/`,
  };
  const gameMetadata = await hasGameMetadata(db, info);
  const details = gameMetadata ? await readGameMetadata(db, info, appid) : null;
  const publisher = publisherText && info.mode === "private" ? await db.prepare(
    "SELECT display_text, unresolved_fields FROM publisher_minimum WHERE appid = ?",
  ).bind(appid).first() : null;
  return {
    ...game, profile: config ? presentProfile(config) : null, readOnly, gameMetadata,
    ...(publisher ? { publisherMinimum: publisher.display_text, unresolvedFields: JSON.parse(publisher.unresolved_fields) } : {}),
    ...details,
  };
}
