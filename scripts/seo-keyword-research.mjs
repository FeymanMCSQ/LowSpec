import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();

function loadAuthHeader() {
  if (process.env.DATAFORSEO_BASIC_AUTH) {
    return `Basic ${process.env.DATAFORSEO_BASIC_AUTH.trim()}`;
  }
  const devVarsPath = path.join(ROOT, ".dev.vars.local");
  if (fs.existsSync(devVarsPath)) {
    const raw = fs.readFileSync(devVarsPath, "utf8");
    const match = raw.match(/^DATAFORSEO_BASIC_AUTH=(.+)$/m);
    if (match) {
      return `Basic ${match[1].trim()}`;
    }
  }
  throw new Error("DATAFORSEO_BASIC_AUTH not found in env or .dev.vars.local");
}

const AUTH = loadAuthHeader();
const BASE = "https://api.dataforseo.com/v3";

async function dfsGet(endpoint) {
  const res = await fetch(`${BASE}${endpoint}`, {
    method: "GET",
    headers: { Authorization: AUTH },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} on GET ${endpoint}`);
  return res.json();
}

async function dfsPost(endpoint, payload) {
  const res = await fetch(`${BASE}${endpoint}`, {
    method: "POST",
    headers: {
      Authorization: AUTH,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`HTTP ${res.status} on POST ${endpoint}: ${text.slice(0, 300)}`);
  }
  return res.json();
}

function normalizeIdeaItem(item, source) {
  const info = item.keyword_info || {};
  const props = item.keyword_properties || {};
  const intent = item.search_intent_info || {};
  return {
    keyword: item.keyword,
    search_volume: info.search_volume ?? 0,
    cpc: info.cpc ?? null,
    competition_level: info.competition_level ?? null,
    keyword_difficulty: props.keyword_difficulty ?? null,
    main_intent: intent.main_intent ?? null,
    monthly_searches: (info.monthly_searches || []).slice(0, 6),
    source,
  };
}

function normalizeRankedItem(item, domain) {
  const kd = item.keyword_data || {};
  const info = kd.keyword_info || {};
  const props = kd.keyword_properties || {};
  const intent = kd.search_intent_info || {};
  const serp = item.ranked_serp_element?.serp_item || {};
  return {
    keyword: kd.keyword,
    search_volume: info.search_volume ?? 0,
    cpc: info.cpc ?? null,
    competition_level: info.competition_level ?? null,
    keyword_difficulty: props.keyword_difficulty ?? null,
    main_intent: intent.main_intent ?? null,
    competitor_domain: domain,
    competitor_rank: serp.rank_group ?? null,
    competitor_url: serp.url ?? null,
    source: `competitor:${domain}`,
  };
}

async function run() {
  const startUser = await dfsGet("/appendix/user_data");
  const startBalance = startUser.tasks?.[0]?.result?.[0]?.money?.balance ?? null;
  console.log(`Starting DataForSEO balance: $${startBalance}`);

  const batches = [
    {
      name: "core-hardware-and-lowspec",
      endpoint: "/dataforseo_labs/google/keyword_ideas/live",
      payload: [
        {
          keywords: [
            "best games for intel uhd 620",
            "best games for intel iris xe",
            "best games for intel hd 4000",
            "best games for 4gb ram laptop",
            "best games for 8gb ram no graphics card",
            "low end pc games",
            "low spec pc games",
            "can you run it alternative",
            "games for integrated graphics",
            "best free low spec steam games",
          ],
          location_code: 2840,
          language_code: "en",
          include_seed_keyword: true,
          limit: 200,
          order_by: ["keyword_info.search_volume,desc"],
        },
      ],
      kind: "ideas",
    },
    {
      name: "gpu-cpu-and-can-i-run",
      endpoint: "/dataforseo_labs/google/keyword_ideas/live",
      payload: [
        {
          keywords: [
            "games for intel uhd graphics",
            "games for amd radeon vega 8",
            "games for intel n100",
            "games for gt 1030",
            "games for gt 710",
            "games for gtx 750 ti",
            "games for intel hd 520",
            "games for intel uhd 600",
            "can my laptop run",
            "check if my pc can run a game",
          ],
          location_code: 2840,
          language_code: "en",
          include_seed_keyword: true,
          limit: 200,
          order_by: ["keyword_info.search_volume,desc"],
        },
      ],
      kind: "ideas",
    },
    {
      name: "lowspec-genres-and-steam",
      endpoint: "/dataforseo_labs/google/keyword_ideas/live",
      payload: [
        {
          keywords: [
            "best low end steam games",
            "best multiplayer games for low end pc",
            "best free games for low end pc",
            "best rpg games for low end pc",
            "best co op games for low end pc",
            "best story games for low end pc",
            "games for bad laptop",
            "games that run on any pc",
            "laptop games no graphics card",
            "best potato pc games",
          ],
          location_code: 2840,
          language_code: "en",
          include_seed_keyword: true,
          limit: 150,
          order_by: ["keyword_info.search_volume,desc"],
        },
      ],
      kind: "ideas",
    },
    {
      name: "competitor-pcgamebenchmark",
      endpoint: "/dataforseo_labs/google/ranked_keywords/live",
      payload: [
        {
          target: "pcgamebenchmark.com",
          location_code: 2840,
          language_code: "en",
          limit: 100,
          order_by: ["ranked_serp_element.serp_item.etv,desc"],
        },
      ],
      kind: "ranked",
      domain: "pcgamebenchmark.com",
    },
    {
      name: "competitor-systemrequirementslab",
      endpoint: "/dataforseo_labs/google/ranked_keywords/live",
      payload: [
        {
          target: "systemrequirementslab.com",
          location_code: 2840,
          language_code: "en",
          limit: 100,
          order_by: ["ranked_serp_element.serp_item.etv,desc"],
        },
      ],
      kind: "ranked",
      domain: "systemrequirementslab.com",
    },
  ];

  const outDir = path.join(ROOT, "docs", "seo");
  fs.mkdirSync(outDir, { recursive: true });
  const cachePath = path.join(outDir, ".dataforseo-cache.json");
  const cache = fs.existsSync(cachePath)
    ? JSON.parse(fs.readFileSync(cachePath, "utf8"))
    : {};

  const merged = new Map();
  const competitorTop = {};
  let totalCost = 0;

  for (const batch of batches) {
    let items = cache[batch.name];
    if (items) {
      console.log(`Loaded ${batch.name} from cache (${items.length} items)`);
    } else {
      console.log(`Running ${batch.name}...`);
      const data = await dfsPost(batch.endpoint, batch.payload);
      const task = data.tasks?.[0];
      const cost = data.cost ?? task?.cost ?? 0;
      totalCost += cost;
      items = task?.result?.[0]?.items || [];
      console.log(
        `  status=${task?.status_code} (${task?.status_message}) items=${items.length} cost=$${cost}`
      );
      if (task?.status_code === 20000 && items.length > 0) {
        cache[batch.name] = items;
        fs.writeFileSync(cachePath, JSON.stringify(cache, null, 2));
      }
      await new Promise((r) => setTimeout(r, 1500));
    }
    if (batch.kind === "ranked") {
      competitorTop[batch.domain] = items.map((it) => normalizeRankedItem(it, batch.domain));
    }

    for (const rawItem of items) {
      const norm =
        batch.kind === "ideas"
          ? normalizeIdeaItem(rawItem, batch.name)
          : normalizeRankedItem(rawItem, batch.domain);
      if (!norm.keyword) continue;
      const key = norm.keyword.toLowerCase().trim();
      const prev = merged.get(key);
      if (!prev) {
        merged.set(key, { ...norm, sources: [norm.source] });
      } else {
        if (!prev.sources.includes(norm.source)) prev.sources.push(norm.source);
        if ((norm.search_volume ?? 0) > (prev.search_volume ?? 0)) {
          prev.search_volume = norm.search_volume;
        }
        if (prev.keyword_difficulty == null && norm.keyword_difficulty != null) {
          prev.keyword_difficulty = norm.keyword_difficulty;
        }
        if (norm.competitor_domain && !prev.competitor_domain) {
          prev.competitor_domain = norm.competitor_domain;
          prev.competitor_rank = norm.competitor_rank;
          prev.competitor_url = norm.competitor_url;
        }
      }
    }
  }

  const endUser = await dfsGet("/appendix/user_data");
  const endBalance = endUser.tasks?.[0]?.result?.[0]?.money?.balance ?? null;

  const allKeywords = [...merged.values()].sort(
    (a, b) => (b.search_volume || 0) - (a.search_volume || 0)
  );

  const outPath = path.join(outDir, "dataforseo-research.json");
  fs.writeFileSync(
    outPath,
    JSON.stringify(
      {
        generated_at: new Date().toISOString(),
        location: "United States (2840)",
        language: "en",
        api_cost_usd: Number(totalCost.toFixed(4)),
        start_balance_usd: startBalance,
        end_balance_usd: endBalance,
        total_unique_keywords: allKeywords.length,
        keywords: allKeywords,
        competitors: competitorTop,
      },
      null,
      2
    )
  );

  console.log(`\nSaved ${allKeywords.length} unique keywords to ${outPath}`);
  console.log(`Total batch cost: $${totalCost.toFixed(4)} | Remaining balance: $${endBalance}`);

  const ideaOnly = allKeywords.filter((k) =>
    k.sources.some((s) => !s.startsWith("competitor:"))
  );
  console.log("\n=== TOP 35 LOW-SPEC KEYWORD IDEAS (BY US MONTHLY VOLUME) ===");
  for (const k of ideaOnly.slice(0, 35)) {
    console.log(
      `${String(k.search_volume).padStart(7)} | KD ${String(k.keyword_difficulty ?? "-").padStart(2)} | ${String(k.main_intent ?? "-").padEnd(13)} | ${k.keyword}`
    );
  }

  const easyWins = ideaOnly
    .filter((k) => (k.search_volume || 0) >= 150 && (k.keyword_difficulty ?? 99) <= 25)
    .sort((a, b) => (b.search_volume || 0) - (a.search_volume || 0));
  console.log("\n=== TOP 35 EASY WINS (VOL >= 150, KD <= 25) ===");
  for (const k of easyWins.slice(0, 35)) {
    console.log(
      `${String(k.search_volume).padStart(7)} | KD ${String(k.keyword_difficulty ?? "-").padStart(2)} | ${String(k.main_intent ?? "-").padEnd(13)} | ${k.keyword}`
    );
  }

  for (const [domain, rows] of Object.entries(competitorTop)) {
    console.log(`\n=== TOP 15 RANKED KEYWORDS FOR ${domain} ===`);
    for (const k of rows.slice(0, 15)) {
      console.log(
        `#${String(k.competitor_rank ?? "-").padStart(2)} | Vol ${String(k.search_volume).padStart(7)} | KD ${String(k.keyword_difficulty ?? "-").padStart(2)} | ${k.keyword} -> ${k.competitor_url}`
      );
    }
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
