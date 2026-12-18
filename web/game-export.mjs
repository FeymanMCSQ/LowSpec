import { csvText } from "../prototype/public/csv.mjs";

export const EXPORT_PAGE_SIZE = 1000;
const columns = [
  "appid", "name", "price_usd", "genres", "tags", "positive_reviews", "negative_reviews", "review_percent",
  "compatibility", "classification", "actionable", "confidence", "suitability_central", "suitability_lower", "suitability_upper",
  "cpu_state", "cpu_evidence", "gpu_state", "gpu_evidence", "ram_state", "required_ram_mib", "requirements_source",
  "selected_cpu", "selected_gpu", "selected_ram_gib", "modern_directx", "genre_filter", "budget_filter", "title_search",
  "requested_view", "applied_view", "scope", "snapshot", "assessment_version", "header_image_url", "steam_url",
  "preferences", "from_year", "to_year", "sort",
];
const list = (values) => values == null ? "" : JSON.stringify(values);
const evidence = (component) => component?.evidence ?? component?.checks?.map(({ evidence }) => evidence).filter(Boolean).join(" | ");

export function gameCsv(data, info, config, assessmentVersion) {
  const rows = data.items.map((game) => {
    const { cpu, gpu, ram } = game.tier?.components ?? {};
    const suitability = game.tier?.suitability;
    return [
      game.appid, game.name, game.priceCents == null ? null : (game.priceCents / 100).toFixed(2),
      list(game.genres), list(game.tags), game.reviews?.positive, game.reviews?.negative, game.reviews?.percent,
      game.type, game.classification, game.actionable, game.tier?.confidence?.level,
      suitability?.central, suitability?.lower, suitability?.upper,
      cpu?.state, evidence(cpu), gpu?.state, evidence(gpu), ram?.state, ram?.required_mib, game.requirementsSource,
      config.cpu, config.gpu, config.ram, config.browse ? null : config.modernDirectX,
      config.genres?.join(" | ") ?? config.genre, config.budget, config.title, data.requestedView, data.view, data.scope, info.revision, assessmentVersion,
      game.headerImage, game.storeUrl,
      config.prefer?.join(" | "), config.fromYear, config.toYear, config.sort,
    ];
  });
  return csvText(columns, rows, data.page === 1);
}
