import { gamePresenter, presentProfile } from "./catalogue.mjs";

const metadataTables = new WeakMap();

async function hasMetadata(db, info) {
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
  if (!data.items.length || !await hasMetadata(db, info)) return data;
  const ids = data.items.map(({ appid }) => appid);
  const { results } = await db.prepare(`
    SELECT appid, header_image, positive, negative, tags FROM game_metadata
    WHERE appid IN (${ids.map(() => "?").join(",")})
  `).bind(...ids).all();
  const metadata = new Map(results.map((row) => [row.appid, summary(row)]));
  return { ...data, items: data.items.map((item) => ({ ...item, ...metadata.get(item.appid) })) };
}

export async function gameDetails(db, info, appid, config, readOnly) {
  const row = config ? await db.prepare(`
    SELECT t.*, m.observation FROM titles t
    LEFT JOIN measurements m ON m.appid = t.appid AND m.cpu = ? AND m.gpu = ? AND m.ram_mib = ?
    WHERE t.appid = ?
  `).bind(config.cpu, config.gpu, config.ram * 1024, appid).first()
    : await db.prepare("SELECT * FROM titles WHERE appid = ?").bind(appid).first();
  if (!row) return null;
  const game = config ? gamePresenter(info, config)(row) : {
    appid, name: row.name, genres: JSON.parse(row.genres), priceCents: row.price_cents,
    storeUrl: info.mode === "demo" ? null : `https://store.steampowered.com/app/${appid}/`,
  };
  const details = await hasMetadata(db, info)
    ? await db.prepare("SELECT * FROM game_metadata WHERE appid = ?").bind(appid).first()
    : null;
  return {
    ...game, profile: config ? presentProfile(config) : null, readOnly,
    ...(details ? {
      ...summary(details), screenshots: JSON.parse(details.screenshots), description: details.description,
      releaseDate: details.release_date, developers: details.developers, publishers: details.publishers,
    } : {}),
  };
}
