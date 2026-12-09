import { gamePresenter, presentProfile } from "./catalogue.mjs";
import { discoveryFeatures, presentAssessment } from "./full-discovery.mjs";
import { assessmentFor } from "../prototype/performance/assessment.mjs";

const metadataTables = new WeakMap();

export async function hasGameMetadata(db, info) {
  // The enriched metadata export is intentionally available only on localhost.
  if (info.mode !== "private") return false;
  const cached = metadataTables.get(db);
  if (cached?.revision === info.revision) return cached.present;
  const present = Boolean(await db.prepare(
    "SELECT 1 AS present FROM sqlite_master WHERE type = 'table' AND name = 'game_metadata'",
  ).first());
  metadataTables.set(db, { revision: info.revision, present });
  return present;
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
    SELECT appid, header_image, positive, negative, tags FROM game_metadata
    WHERE appid IN (${ids.map(() => "?").join(",")})
  `).bind(...ids).all();
  const metadata = new Map(results.map((row) => [row.appid, summary(row)]));
  return { ...data, items: data.items.map((item) => ({ ...item, ...metadata.get(item.appid) })) };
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
  const details = gameMetadata
    ? await db.prepare("SELECT * FROM game_metadata WHERE appid = ?").bind(appid).first()
    : null;
  const publisher = publisherText && info.mode === "private" ? await db.prepare(
    "SELECT display_text, unresolved_fields FROM publisher_minimum WHERE appid = ?",
  ).bind(appid).first() : null;
  return {
    ...game, profile: config ? presentProfile(config) : null, readOnly, gameMetadata,
    ...(publisher ? { publisherMinimum: publisher.display_text, unresolvedFields: JSON.parse(publisher.unresolved_fields) } : {}),
    ...(details ? {
      ...summary(details), screenshots: JSON.parse(details.screenshots), description: details.description,
      releaseDate: details.release_date, developers: details.developers, publishers: details.publishers,
    } : {}),
  };
}
