import { csvText } from "../prototype/public/csv.mjs";
import { verdictLabel } from "../prototype/public/verdict.mjs";

export const EXPORT_PAGE_SIZE = 1000;
const columns = [
  "appid", "name", "price_usd", "genres", "tags", "positive_reviews", "negative_reviews", "review_percent",
  "compatibility", "classification", "actionable", "confidence", "suitability_central", "suitability_lower", "suitability_upper",
  "cpu_state", "cpu_evidence", "gpu_state", "gpu_evidence", "ram_state", "required_ram_mib", "requirements_source",
  "selected_cpu", "selected_gpu", "selected_ram_gib", "modern_directx", "genre_filter", "budget_filter", "title_search",
  "requested_view", "applied_view", "scope", "snapshot", "assessment_version", "header_image_url", "steam_url",
  "preferences", "from_year", "to_year", "sort", "verdict_label",
];
const list = (values) => values == null ? "" : JSON.stringify(values);
const evidence = (component) => component?.evidence ?? component?.checks?.map(({ evidence }) => evidence).filter(Boolean).join(" | ") ?? null;

export function exportGameRecord(game) {
  const { cpu, gpu, ram } = game.tier?.components ?? {};
  const suitability = game.tier?.suitability ?? null;
  const label = verdictLabel(game);
  return {
    appid: game.appid,
    name: game.name,
    price_usd: game.priceCents == null ? null : (game.priceCents / 100).toFixed(2),
    genres: game.genres ?? [],
    tags: game.tags ?? null,
    positive_reviews: game.reviews?.positive ?? null,
    negative_reviews: game.reviews?.negative ?? null,
    review_percent: game.reviews?.percent ?? null,
    compatibility: game.type ?? null,
    verdict_label: label || null,
    classification: game.classification ?? null,
    actionable: game.actionable ?? null,
    confidence: game.tier?.confidence?.level ?? null,
    suitability: suitability ? {
      central: suitability.central ?? null,
      lower: suitability.lower ?? null,
      upper: suitability.upper ?? null,
    } : null,
    cpu: cpu ? { state: cpu.state ?? null, evidence: evidence(cpu) } : null,
    gpu: gpu ? { state: gpu.state ?? null, evidence: evidence(gpu) } : null,
    ram: ram ? { state: ram.state ?? null, required_mib: ram.required_mib ?? null } : null,
    requirements_source: game.requirementsSource ?? null,
    header_image_url: game.headerImage ?? null,
    steam_url: game.storeUrl ?? null,
  };
}

export function gameCsv(data, info, config, assessmentVersion) {
  const rows = data.items.map((game) => {
    const record = exportGameRecord(game);
    return [
      record.appid, record.name, record.price_usd,
      list(record.genres), list(record.tags), record.positive_reviews, record.negative_reviews, record.review_percent,
      record.compatibility, record.classification, record.actionable, record.confidence,
      record.suitability?.central, record.suitability?.lower, record.suitability?.upper,
      record.cpu?.state, record.cpu?.evidence, record.gpu?.state, record.gpu?.evidence, record.ram?.state, record.ram?.required_mib,
      record.requirements_source,
      config.cpu, config.gpu, config.ram, config.browse ? null : config.modernDirectX,
      config.genres?.join(" | ") ?? config.genre, config.budget, config.title, data.requestedView, data.view, data.scope, info.revision, assessmentVersion,
      record.header_image_url, record.steam_url,
      config.prefer?.join(" | "), config.fromYear, config.toYear, config.sort, record.verdict_label,
    ];
  });
  return csvText(columns, rows, data.page === 1);
}

export function gameJson(data, info, config, assessmentVersion) {
  return {
    format: "lowspec-games-export-v1",
    snapshot: info.revision,
    assessment_version: assessmentVersion,
    scope: data.scope,
    requested_view: data.requestedView,
    applied_view: data.view,
    page: data.page,
    pages: data.pages,
    total_rows: data.shown,
    filters: {
      genre: config.genre || "",
      genres: config.genres ?? (config.genre ? [config.genre] : []),
      budget: config.budget,
      title: config.title || "",
      preferences: config.prefer ?? [],
      from_year: config.fromYear || "",
      to_year: config.toYear || "",
      sort: config.sort || "best",
    },
    hardware: config.browse ? null : {
      cpu: config.cpu,
      gpu: config.gpu,
      ram_gib: config.ram,
      modern_directx: Boolean(config.modernDirectX),
    },
    games: data.items.map(exportGameRecord),
  };
}
