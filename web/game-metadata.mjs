import { gamePresenter, presentProfile } from "./catalogue.mjs";
import { discoveryFeatures, presentAssessment } from "./full-discovery.mjs";
import { assessmentFor } from "../prototype/performance/assessment.mjs";
import { descriptionSupplement } from "./steam-description.mjs";

const metadataTables = new WeakMap();
const genreIndexes = new WeakMap();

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

async function loadGenreCollections(db, info, indexed) {
  if (!indexed) return [];
  const { results } = await db.prepare(`
    SELECT c.genre, c.kind, c.bit, c.members, c.featured, c.version, m.header_image AS headerImage
    FROM discovery_genre_cards c LEFT JOIN ${cardTable(info)} m ON m.appid = c.cover_appid
    ORDER BY c.featured IS NULL, c.featured, c.genre
  `).all();
  return results;
}

export async function genreCollections(db, info, indexed) {
  const cached = genreIndexes.get(db);
  if (cached?.revision === info.revision) return cached.value;
  const value = loadGenreCollections(db, info, indexed);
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
    WHERE appid IN (SELECT value FROM json_each(?))
  `).bind(JSON.stringify(ids)).all();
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
  const [{ complete, publisherText, indexedGenres }, gameMetadata] = await Promise.all([
    discoveryFeatures(db),
    hasGameMetadata(db, info),
  ]);
  const era = complete ? ", (SELECT g.era FROM discovery_titles d JOIN requirement_groups g USING(group_id) WHERE d.appid=t.appid) AS era" : "";
  const genreMask = indexedGenres ? ", (SELECT gm.mask FROM discovery_genre_members gm WHERE gm.appid=t.appid) AS genre_mask" : "";
  const cardTags = gameMetadata ? `, (SELECT c.tags FROM ${cardTable(info)} c WHERE c.appid=t.appid) AS card_tags` : "";
  const row = config ? await db.prepare(`
    SELECT t.*, m.observation ${era} ${genreMask} ${cardTags} FROM titles t
    LEFT JOIN measurements m ON m.appid = t.appid AND m.cpu = ? AND m.gpu = ? AND m.ram_mib = ?
    WHERE t.appid = ?
  `).bind(config.cpu, config.gpu, config.ram * 1024, appid).first()
    : await db.prepare("SELECT * FROM titles WHERE appid = ?").bind(appid).first();
  if (!row) return null;
  const game = config ? (complete ? presentAssessment(row, info, assessmentFor(config)) : gamePresenter(info, config)(row)) : {
    appid, name: row.name, genres: JSON.parse(row.genres), priceCents: row.price_cents,
    storeUrl: info.mode === "demo" ? null : `https://store.steampowered.com/app/${appid}/`,
  };
  const details = gameMetadata ? await readGameMetadata(db, info, appid) : null;
  if (details && !details.description?.trim()) {
    const supplement = await descriptionSupplement(appid);
    if (supplement) {
      details.description = supplement.description;
      details.descriptionSource = supplement.source;
    }
  }
  const publisher = publisherText && info.mode === "private" ? await db.prepare(
    "SELECT display_text, unresolved_fields FROM publisher_minimum WHERE appid = ?",
  ).bind(appid).first() : null;
  return {
    ...game, profile: config ? presentProfile(config) : null, readOnly, gameMetadata,
    ...(publisher ? { publisherMinimum: publisher.display_text, unresolvedFields: JSON.parse(publisher.unresolved_fields) } : {}),
    ...details,
  };
}
