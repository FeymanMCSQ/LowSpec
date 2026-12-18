import { compatibilityReason, componentStatuses, evidenceLabels, number, priceText, unknownCardParts, unknownCardSummary, verdictLabel } from "./verdict.mjs";
export { compatibilityReason, componentStatuses, evidenceLabels, number, priceText, unknownCardParts, unknownCardSummary, verdictLabel };
const profileKey = "lowspec-selected-profile";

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
  for (const storageName of ["localStorage", "sessionStorage"]) {
    try {
      const saved = JSON.parse(globalThis[storageName].getItem(profileKey));
      const { cpu, gpu, ram, modernDirectX } = saved?.hardware ?? {};
      if (typeof cpu === "string" && cpu.trim() && typeof gpu === "string" && gpu.trim() && Number.isInteger(ram) &&
          ram >= 1 && ram <= 1024 && typeof modernDirectX === "boolean") {
        if (storageName === "sessionStorage") saveProfile(saved.hardware, saved.isSample);
        return saved;
      }
    } catch {
      // Try the other browser store when one is blocked.
    }
  }
  return null;
}

export function saveProfile(hardware, isSample) {
  for (const storageName of ["localStorage", "sessionStorage"]) {
    try {
      globalThis[storageName].setItem(profileKey, JSON.stringify({ hardware, isSample }));
    } catch {
      // The current search can still run when storage is blocked.
    }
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

export function reviewLine(reviews, detailed = false) {
  const line = create("span", null, "rating");
  if (!reviews?.total) {
    line.textContent = reviews ? "No reviews yet" : "Reviews unavailable";
    return line;
  }
  line.title = `${number.format(reviews.positive)} positive, ${number.format(reviews.negative)} negative Steam reviews`;
  line.append(create("strong", `${reviews.percent}%`), " positive");
  if (!detailed) line.append(create("span", `${number.format(reviews.total)} reviews`, "review-count"));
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
