import supplements from "./game-description-supplements.json" with { type: "json" };

const cache = new Map();
const HOUR = 60 * 60 * 1000;
let inFlight = 0;

function plainText(html) {
  const entities = { amp: "&", quot: '"', apos: "'", lt: "<", gt: ">", nbsp: " ", ndash: "–", mdash: "—", rsquo: "’" };
  return html.replace(/<br\s*\/?\s*>|<\/(?:p|div|h[1-6]|li)>/gi, "\n")
    .replace(/<[^>]*>/g, "").replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (entity, name) => {
      if (!name.startsWith("#")) return entities[name.toLowerCase()] ?? entity;
      const value = name[1].toLowerCase() === "x" ? parseInt(name.slice(2), 16) : Number(name.slice(1));
      return value > 0 && value <= 0x10ffff ? String.fromCodePoint(value) : "";
    }).trim();
}

export async function descriptionSupplement(appid) {
  const pinned = supplements.games[appid];
  if (pinned) return pinned;
  const now = Date.now();
  const prior = cache.get(appid);
  if (prior?.expires > now) return prior.value;
  if (inFlight >= 4) return null;
  const source = `https://store.steampowered.com/api/appdetails?appids=${appid}&l=english`;
  inFlight++;
  const value = (async () => {
    try {
      const response = await fetch(source, { signal: AbortSignal.timeout(3000) });
      if (!response.ok) return null;
      const item = (await response.json())[appid];
      const fields = item?.success ? [item.data?.short_description, item.data?.about_the_game, item.data?.detailed_description] : [];
      const description = fields.map((html) => typeof html === "string" && html.length <= 200_000 ? plainText(html) : "")
        .find((text) => text);
      return description ? { description, source } : null;
    } catch {
      return null;
    } finally {
      inFlight--;
    }
  })();
  cache.set(appid, { value, expires: now + HOUR });
  if (cache.size > 256) cache.delete(cache.keys().next().value);
  return value;
}
