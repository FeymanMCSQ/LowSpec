export const number = new Intl.NumberFormat("en-US");
const dollars = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const profileKey = "lowspec-selected-profile";

export const evidenceLabels = {
  tested: "Tested on matching hardware",
  minimum: "Meets publisher minimum",
  likely: "Likely compatible",
  borderline: "Near minimum",
  below: "Below stated minimum",
  unknown: "Compatibility unknown",
};

export function verdictLabel(game) {
  if (game.type === "unknown" && game.tier?.confidence?.level === "unassessed") return "Compatibility unassessed";
  return (game.tier?.confidence && {
    minimum: "Strong match", likely: "Likely playable", borderline: "Worth trying",
    below: "Known incompatibility", estimated: "Below estimated requirements", unknown: "Compatibility uncertain",
  }[game.type]) || evidenceLabels[game.type];
}

export function create(tag, value, className) {
  const node = document.createElement(tag);
  if (value != null) node.textContent = value;
  if (className) node.className = className;
  return node;
}

export function option(select, value, label) {
  const node = create("option", label);
  node.value = value;
  select.append(node);
}

export function readProfile() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(profileKey));
    const { cpu, gpu, ram, modernDirectX } = saved?.hardware ?? {};
    if (typeof cpu === "string" && typeof gpu === "string" && Number.isInteger(ram) &&
        typeof modernDirectX === "boolean") return saved;
  } catch {
    // Browsing still works if session storage is unavailable.
  }
  return null;
}

export function saveProfile(hardware, isSample) {
  try {
    sessionStorage.setItem(profileKey, JSON.stringify({ hardware, isSample }));
  } catch {
    // The current search can still run.
  }
}

export function hardwareCoverageNote(profile) {
  return [["cpu", "Processor"], ["gpu", "Graphics card"]].map(([kind, label]) => {
    const status = profile?.hardwareCoverage?.[kind];
    if (status === "unrecognised") return `${label} name isn’t recognised. Available checks still apply.`;
    if (status === "incomplete") return `${label} identified, with incomplete performance data.`;
    return "";
  }).filter(Boolean).join(" ");
}

export function priceText(cents) {
  return cents == null ? "Price unavailable" : cents === 0 ? "Free to play" : dollars.format(cents / 100);
}

export function reviewLine(reviews, detailed = false) {
  const line = create("span", null, "rating");
  if (!reviews?.total) {
    line.textContent = reviews ? "No reviews yet" : "Reviews unavailable";
    return line;
  }
  line.title = `${number.format(reviews.positive)} positive, ${number.format(reviews.negative)} negative Steam reviews`;
  line.append(create("strong", `${reviews.percent}%`), detailed ? " positive" : ` (${number.format(reviews.total)})`);
  return line;
}

export function tagList(game, limit = 3) {
  const tags = create("ul", null, "tags");
  for (const tag of (game.tags?.length ? game.tags : game.genres).slice(0, limit)) {
    const item = create("li", tag);
    item.title = tag;
    tags.append(item);
  }
  return tags;
}

export function artwork(url, name, { screenshot = false, eager = false } = {}) {
  const frame = create("div", null, screenshot ? "artwork screenshot" : "artwork");
  const fallback = create("span", screenshot ? "Screenshot unavailable" : "Artwork unavailable", "artwork-fallback");
  frame.append(fallback);
  if (!url) return frame;
  const image = create("img");
  image.alt = screenshot ? name : `Artwork for ${name}`;
  image.loading = eager ? "eager" : "lazy";
  image.decoding = "async";
  image.width = screenshot ? 640 : 460;
  image.height = screenshot ? 360 : 215;
  fallback.hidden = true;
  image.addEventListener("error", () => {
    image.remove();
    fallback.hidden = false;
  }, { once: true });
  image.src = url;
  frame.append(image);
  return frame;
}

export function post(url, data) {
  return fetch(url, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data), keepalive: true,
  });
}
