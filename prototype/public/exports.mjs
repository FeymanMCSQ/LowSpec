import { csvText } from "./csv.mjs";
import { compatibilityReason, number, priceText, verdictLabel } from "./verdict.mjs";

const DISCORD_LIMIT = 2000;
const SORT_LABELS = {
  best: "Best Match",
  popular: "Most Popular",
  rated: "Highest Rated",
  newest: "Newest",
  gems: "Hidden Gems",
};
const BUDGET_LABELS = {
  free: "Free to play",
  5: "Up to $5",
  10: "Up to $10",
  20: "Up to $20",
  unknown: "Price unavailable",
};
const VIEW_HEADINGS = {
  best: "Best matches",
  actionable: "Recommended",
  tested: "Tested on matching hardware",
  minimum: "Strong matches",
  likely: "Likely playable",
  borderline: "Playable with tweaks",
  below: "Known incompatibilities (not recommended)",
  estimated: "Below estimated requirements (not recommended)",
  unknown: "Uncertain or unassessed (not recommended)",
  all: "All evidence (includes uncertain & incompatible)",
};

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  // A modal makes the rest of the document inert, including download links.
  (document.querySelector("dialog[open]") ?? document.body).append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

export function saveCsv(parts, filename) {
  downloadBlob(new Blob(["\ufeff", ...parts], { type: "text/csv;charset=utf-8" }), filename);
}

export function saveJson(payload, filename) {
  downloadBlob(new Blob([`${JSON.stringify(payload, null, 2)}\n`], { type: "application/json;charset=utf-8" }), filename);
}

export function hardwareCsv(kind, options) {
  if (kind === "ram") return csvText(["memory_gib", "memory_mib", "snapshot"],
    options.ram.map((ram) => [ram, ram * 1024, options.snapshot]));
  return csvText(["id", "name", "aliases", "requires_variant", "integrated_gpu", "snapshot", "performance_model"],
    options[kind].map((model) => [model.id, model.label, JSON.stringify(model.aliases ?? []),
      Boolean(model.requiresVariant), model.integratedGpu, options.snapshot, options.performanceModel]));
}

export function wireHardwareExports(root, options) {
  for (const button of root.querySelectorAll("[data-hardware-export]")) {
    const kind = button.dataset.hardwareExport;
    button.disabled = false;
    button.onclick = () => {
      const select = kind === "ram" && document.getElementById(button.closest(".field-heading").querySelector("label").htmlFor);
      const available = select ? { ...options, ram: [...select.options].map(({ value }) => Number(value)).filter((value) => value > 0) } : options;
      saveCsv([hardwareCsv(kind, available)], `lowspec-${kind === "ram" ? "memory" : kind}.csv`);
    };
  }
}

async function collectBatches(query, format, contentPrefix, { signal, onProgress = () => {}, expectedRows, fetcher = fetch } = {}) {
  const batches = [];
  const params = new URLSearchParams(query);
  params.set("format", format);
  let identity;
  let pages = 1;
  let completed = 0;
  let rows;
  for (let page = 1; page <= Math.max(1, pages); page++) {
    signal?.throwIfAborted();
    params.set("page", String(page));
    const response = await fetcher(`/api/games?${params}`, { signal });
    if (!response.ok) {
      const error = await response.json().catch(() => ({}));
      throw new Error(error.error || "Export failed. Please try again.");
    }
    if (!response.headers.get("Content-Type")?.startsWith(contentPrefix)) {
      throw new Error("The export response could not be read. Please try again.");
    }
    const actualPage = Number(response.headers.get("X-Export-Page"));
    const actualPages = Number(response.headers.get("X-Export-Pages"));
    const actualRows = Number(response.headers.get("X-Export-Rows"));
    const count = Number(response.headers.get("X-Export-Count"));
    const snapshot = response.headers.get("X-Catalogue-Snapshot");
    const stamp = JSON.stringify([snapshot, actualPages, actualRows]);
    if (actualPage !== page || !snapshot || !Number.isSafeInteger(actualPages) || actualPages < 0 ||
        !Number.isSafeInteger(actualRows) || actualRows < 0 || !Number.isSafeInteger(count) || count < 0 ||
        (identity && identity !== stamp) || (expectedRows != null && actualRows !== expectedRows)) {
      throw new Error("The results changed during export. Run the search again and retry.");
    }
    identity = stamp;
    pages = actualPages;
    rows = actualRows;
    batches.push(format === "csv" ? await response.text() : await response.json());
    signal?.throwIfAborted();
    completed += count;
    onProgress(completed, rows);
  }
  signal?.throwIfAborted();
  if (completed !== rows) throw new Error("The export is incomplete. Please try again.");
  return { batches, rows };
}

// Fetch bounded batches sequentially, so a large export doesn't fan out into
// thousands of catalogue-page requests or exceed a server response budget.
export async function collectGameCsv(query, options = {}) {
  const { batches, rows } = await collectBatches(query, "csv", "text/csv", options);
  return { parts: batches, rows };
}

export async function collectGameJson(query, options = {}) {
  const { batches, rows } = await collectBatches(query, "json", "application/json", options);
  const first = batches[0];
  if (!first || typeof first !== "object" || !Array.isArray(first.games)) {
    throw new Error("The export response could not be read. Please try again.");
  }
  const { page: _page, pages: _pages, ...header } = first;
  const games = batches.flatMap((batch) => batch.games ?? []);
  if (games.length !== rows) throw new Error("The export is incomplete. Please try again.");
  return { payload: { ...header, total_rows: rows, games }, rows };
}

function escapeDiscord(text) {
  return String(text ?? "").replaceAll("\\", "\\\\").replaceAll("*", "\\*").replaceAll("_", "\\_").replaceAll("`", "\\`");
}

export function formatDiscordCatalogue(data, filters = {}, { titleQuery = "", limit = 10 } = {}) {
  const viewText = data.profile ? (VIEW_HEADINGS[data.view] ?? data.view) : "Browse catalogue";
  const offset = ((data.page ?? 1) - 1) * (data.pageSize ?? 24);
  const subset = (data.items ?? []).slice(0, limit);
  const header = [
    `**LowSpec · ${viewText}** (${number.format(data.shown)} ${data.shown === 1 ? "match" : "matches"}${subset.length ? `, showing ${number.format(offset + 1)}–${number.format(offset + subset.length)}` : ""})`,
  ];
  if (data.profile) {
    header.push(`PC: ${data.profile.cpu} · ${data.profile.gpu} · ${data.profile.ram} GiB RAM`);
  }
  const activeFilters = [];
  if (titleQuery) activeFilters.push(`Title: ${titleQuery}`);
  if (filters.genre) activeFilters.push(`Genre: ${filters.genre}`);
  if (filters.budget && filters.budget !== "any") activeFilters.push(`Budget: ${BUDGET_LABELS[filters.budget] ?? filters.budget}`);
  if (filters.fromYear || filters.toYear) {
    activeFilters.push(`Years: ${filters.fromYear || "Any"}–${filters.toYear || "Any"}`);
  }
  if (filters.prefer) activeFilters.push(`Prefer: ${filters.prefer.split(",").join(", ")}`);
  if (filters.sort) activeFilters.push(`Sort: ${SORT_LABELS[filters.sort] ?? filters.sort}`);
  if (activeFilters.length) header.push(`Filters: ${activeFilters.join(" · ")}`);

  const footer = "*Compatibility verdicts are estimates or documented checks, not FPS guarantees. Check each game's evidence.*";
  const lines = [];
  for (const [index, game] of subset.entries()) {
    const verdict = verdictLabel(game);
    const reviews = game.reviews?.total
      ? `${game.reviews.percent}% positive (${number.format(game.reviews.total)})`
      : null;
    const parts = [
      verdict || null,
      priceText(game.priceCents),
      reviews,
      game.storeUrl ? `<${game.storeUrl}>` : null,
    ].filter(Boolean);
    const line = `${offset + index + 1}. **${escapeDiscord(game.name)}** — ${parts.join(" · ")}`;
    const candidate = [...header, ...lines, line, footer].join("\n");
    if (candidate.length > DISCORD_LIMIT) break;
    lines.push(line);
  }
  if (lines.length < data.shown) {
    const remaining = data.shown - lines.length;
    const more = `…and ${number.format(remaining)} more in this LowSpec view.`;
    if ([...header, ...lines, more, footer].join("\n").length <= DISCORD_LIMIT) {
      lines.push(more);
    }
  }
  return [...header, ...lines, footer].join("\n");
}

export function formatDiscordGame(game, componentNotes = []) {
  const reviews = game.reviews?.total
    ? `${game.reviews.percent}% positive (${number.format(game.reviews.total)} Steam reviews)`
    : null;
  const facts = [priceText(game.priceCents), reviews].filter(Boolean).join(" · ");
  const lines = [`**${escapeDiscord(game.name)}**${facts ? ` (${facts})` : ""}`];
  if (game.profile) {
    const verdict = verdictLabel(game);
    lines.push(`Verdict: **${verdict}** (${game.profile.cpu} · ${game.profile.gpu} · ${game.profile.ram} GiB RAM)`);
    lines.push(`Reason: ${compatibilityReason(game)}`);
    if (componentNotes.length) {
      const checks = `Checks — ${componentNotes.join(" | ")}`;
      if ([...lines, checks].join("\n").length <= DISCORD_LIMIT - 180) lines.push(checks);
    }
  } else {
    lines.push("No PC selected — add your specs in LowSpec to check compatibility.");
  }
  if (game.storeUrl) lines.push(`<${game.storeUrl}>`);
  lines.push("*Compatibility verdicts are estimates or documented checks, not FPS guarantees.*");
  return lines.join("\n").slice(0, DISCORD_LIMIT);
}

export async function copyText(text) {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall back to a temporary selection when clipboard permissions are restricted.
    }
  }
  const area = document.createElement("textarea");
  area.value = text;
  area.setAttribute("readonly", "");
  area.style.position = "fixed";
  area.style.opacity = "0";
  (document.querySelector("dialog[open]") ?? document.body).append(area);
  area.select();
  let copied = false;
  try {
    copied = document.execCommand("copy");
  } finally {
    area.remove();
  }
  return copied;
}
