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

export function compatibilityReason(game) {
  if (game.type === "tested" && game.observation) {
    const { runs, average_fps } = game.observation;
    if (!runs) return `One saved run averaged ${number.format(average_fps)} FPS. Other results are unavailable. Check its settings before deciding.`;
    const passing = runs.filter(run => run.average_fps >= 30).length;
    return `${passing} of ${runs.length} recorded runs averaged at least 30 FPS. Check the settings for each run.`;
  }
  const components = game.tier?.components;
  if (!components) return "The catalogue has no usable PC requirements for this game.";
  if (components.ram?.state === "below") {
    return `The listed minimum needs ${number.format(components.ram.required_mib / 1024)} GiB of system memory.`;
  }
  const graphics = components.gpu?.checks ?? [components.gpu];
  if (graphics.some((check) => check?.evidence === "requires_dedicated_video_memory")) {
    return "The listed minimum explicitly requires dedicated graphics memory.";
  }
  if (game.type === "below") return "A required hardware capability falls below the listed minimum. Open the evidence for the affected component.";
  if (game.type === "estimated") return "The hardware estimate falls below the listed minimum. Actual playability at lower settings is unknown.";
  if (game.type === "unknown") {
    const missing = [["cpu", "processor"], ["gpu", "graphics"], ["ram", "memory"]]
      .filter(([key]) => components[key]?.state === "unknown").map(([, name]) => name);
    return missing.length ? `The listed ${missing.join(" and ")} requirement could not be assessed for this setup.`
      : "Some requirements are only partially specified. The available checks are shown in the evidence.";
  }
  if (game.tier?.sharedGraphicsRisk) return "Graphics compute looks sufficient, but shared memory may limit performance. Try low settings first.";
  if (game.type === "borderline") return "The available checks support trying this game. An estimate or a partially specified requirement lowers confidence.";
  return "Your selected hardware passes the available requirement checks.";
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
