const SITE_ORIGIN = "https://lowspecgames.com";
const SEO_BLOCK = /<!-- SEO_HEAD_START -->[\s\S]*?<!-- SEO_HEAD_END -->/;

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function escapeJsonLd(value) {
  return JSON.stringify(value).replaceAll("<", "\\u003c");
}

function summarize(game) {
  const parts = [`Check if your low-spec PC or laptop can run ${game.name} on Steam.`];
  const genres = Array.isArray(game.genres) ? game.genres.slice(0, 3) : [];
  if (genres.length) parts.push(`Genres: ${genres.join(", ")}.`);
  const summary = typeof game.summary === "string" ? game.summary.trim() : "";
  if (summary) {
    const clipped = summary.length > 140 ? `${summary.slice(0, 137).trimEnd()}...` : summary;
    parts.push(clipped);
  }
  const text = parts.join(" ");
  return text.length > 160 ? `${text.slice(0, 157).trimEnd()}...` : text;
}

export function renderGamePageHtml(template, game, appid) {
  if (!game) {
    const head = [
      "<title>Game not found | LowSpec</title>",
      '<meta name="description" content="This Steam game is not in the LowSpec catalogue.">',
      '<meta name="robots" content="noindex, nofollow">',
    ].join("\n  ");
    return template.replace(SEO_BLOCK, head);
  }
  const canonical = `${SITE_ORIGIN}/game/${appid}`;
  const title = `Can my PC run ${game.name}? Low-Spec Requirements | LowSpec`;
  const description = summarize(game);
  const image = typeof game.headerImage === "string" && game.headerImage.startsWith("https://")
    ? game.headerImage
    : `${SITE_ORIGIN}/assets/icon.png`;
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "VideoGame",
    name: game.name,
    url: canonical,
    image,
    applicationCategory: "Game",
    operatingSystem: "Windows",
    ...(Array.isArray(game.genres) && game.genres.length ? { genre: game.genres } : {}),
    ...(game.releaseDate ? { datePublished: game.releaseDate } : {}),
    ...(Array.isArray(game.developers) && game.developers.length
      ? { author: game.developers.map((name) => ({ "@type": "Organization", name })) }
      : {}),
    ...(Array.isArray(game.publishers) && game.publishers.length
      ? { publisher: game.publishers.map((name) => ({ "@type": "Organization", name })) }
      : {}),
    sameAs: `https://store.steampowered.com/app/${appid}/`,
  };
  const head = [
    `<title>${escapeHtml(title)}</title>`,
    `<meta name="description" content="${escapeHtml(description)}">`,
    `<link rel="canonical" href="${escapeHtml(canonical)}">`,
    '<meta property="og:type" content="website">',
    '<meta property="og:site_name" content="LowSpec">',
    `<meta property="og:title" content="${escapeHtml(title)}">`,
    `<meta property="og:description" content="${escapeHtml(description)}">`,
    `<meta property="og:url" content="${escapeHtml(canonical)}">`,
    `<meta property="og:image" content="${escapeHtml(image)}">`,
    `<meta name="twitter:card" content="${image.includes("steamstatic.com") ? "summary_large_image" : "summary"}">`,
    `<meta name="twitter:title" content="${escapeHtml(title)}">`,
    `<meta name="twitter:description" content="${escapeHtml(description)}">`,
    `<meta name="twitter:image" content="${escapeHtml(image)}">`,
    `<script type="application/ld+json">${escapeJsonLd(jsonLd)}</script>`,
  ].join("\n  ");
  return template.replace(SEO_BLOCK, head);
}
