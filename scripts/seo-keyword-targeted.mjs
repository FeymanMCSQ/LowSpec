import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();

function loadAuthHeader() {
  const devVarsPath = path.join(ROOT, ".dev.vars.local");
  const raw = fs.readFileSync(devVarsPath, "utf8");
  const match = raw.match(/^DATAFORSEO_BASIC_AUTH=(.+)$/m);
  if (!match) throw new Error("DATAFORSEO_BASIC_AUTH missing in .dev.vars.local");
  return `Basic ${match[1].trim()}`;
}

const AUTH = loadAuthHeader();
const BASE = "https://api.dataforseo.com/v3";

async function dfsPost(endpoint, payload) {
  const res = await fetch(`${BASE}${endpoint}`, {
    method: "POST",
    headers: { Authorization: AUTH, "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} on ${endpoint}: ${await res.text()}`);
  return res.json();
}

async function dfsGet(endpoint) {
  const res = await fetch(`${BASE}${endpoint}`, {
    method: "GET",
    headers: { Authorization: AUTH },
  });
  return res.json();
}

const EXACT_CANDIDATES = [
  // Hardware iGPUs & low-end GPUs
  "best games for intel uhd 620",
  "games for intel uhd 620",
  "intel uhd 620 games",
  "best games for intel iris xe",
  "games for intel iris xe",
  "intel iris xe games",
  "what games can intel iris xe run",
  "best games for intel hd 4000",
  "games for intel hd 4000",
  "intel hd 4000 games",
  "best games for intel uhd graphics",
  "games for intel uhd graphics",
  "intel uhd graphics games",
  "best games for intel hd 520",
  "best games for intel hd 5500",
  "best games for intel hd 620",
  "best games for intel uhd 600",
  "best games for intel uhd 630",
  "best games for intel n100",
  "intel n100 gaming",
  "best games for amd radeon vega 8",
  "vega 8 games",
  "amd radeon graphics games",
  "best games for integrated graphics",
  "games for integrated graphics",
  "best games for laptop without graphics card",
  "games without graphics card",
  "best games for gt 1030",
  "best games for gt 710",
  "best games for gt 730",
  "best games for gtx 750 ti",
  "best games for gtx 1050",
  "best games for gtx 1050 ti",
  "best games for mx150",
  "best games for mx250",
  "best games for apple m1 steam",
  // RAM-based
  "best games for 4gb ram laptop",
  "games for 4gb ram pc",
  "4gb ram games",
  "best steam games for 4gb ram",
  "best games for 8gb ram laptop",
  "best games for 8gb ram no graphics card",
  "8gb ram games",
  "games for 2gb ram pc",
  // Low-spec & genre
  "low end pc games",
  "best low end pc games",
  "low spec pc games",
  "best low spec pc games",
  "best low end steam games",
  "best free low end pc games",
  "best free games for low end pc",
  "best multiplayer games for low end pc",
  "best co op games for low end pc",
  "best rpg games for low end pc",
  "best open world games for low end pc",
  "best survival games for low end pc",
  "best story games for low end pc",
  "best fps games for low end pc",
  "best games for potato pc",
  "potato pc games",
  "games for bad laptops",
  "games that run on any pc",
  "games that run on bad laptops",
  "best laptop games no graphics card",
  // Tool & Alternative intent
  "can you run it alternative",
  "can i run it alternative",
  "can i run it without download",
  "check if my pc can run a game",
  "check if my laptop can run a game",
  "what games can my pc run",
  "what games can my laptop run",
  "what steam games can my pc run",
  "pc game compatibility checker",
  "steam game compatibility checker",
  "can my laptop run games",
  // Specific game + low-spec combos
  "can intel uhd 620 run gta 5",
  "can intel iris xe run gta 5",
  "can intel uhd graphics run valorant",
  "can intel iris xe run elden ring",
  "can intel uhd 620 run minecraft",
  "can 4gb ram run gta 5",
  "can 8gb ram run gta 5",
  "can my laptop run lethal company",
  "can my laptop run stardew valley",
  "can my laptop run minecraft",
  "can my laptop run valorant",
  "can my laptop run sims 4",
  "can my laptop run baldurs gate 3",
  "can my laptop run palworld",
  "can my laptop run roblox",
  "can my laptop run cs2",
  "can my laptop run schedule 1",
  "can my laptop run repo",
  "games like stardew valley low end pc",
  "games like gta 5 for low end pc",
];

async function run() {
  const outDir = path.join(ROOT, "docs", "seo");
  let totalCost = 0;

  console.log(`1) Querying keyword_overview for ${EXACT_CANDIDATES.length} exact LowSpec targets...`);
  const ovRes = await dfsPost("/dataforseo_labs/google/keyword_overview/live", [
    {
      keywords: EXACT_CANDIDATES,
      location_code: 2840,
      language_code: "en",
    },
  ]);
  totalCost += ovRes.cost ?? 0;
  const overviewItems = (ovRes.tasks?.[0]?.result?.[0]?.items || []).map((it) => ({
    keyword: it.keyword,
    search_volume: it.keyword_info?.search_volume ?? 0,
    cpc: it.keyword_info?.cpc ?? null,
    kd: it.keyword_properties?.keyword_difficulty ?? null,
    intent: it.search_intent_info?.main_intent ?? null,
  }));
  console.log(`   got ${overviewItems.length} items, cost=$${ovRes.cost}`);
  await new Promise((r) => setTimeout(r, 1500));

  const suggestionSeeds = [
    "low end pc games",
    "can my laptop run",
    "what games can my",
    "games for 4gb ram",
    "games for intel",
    "can you run it",
  ];

  const suggestionsBySeed = {};
  for (const seed of suggestionSeeds) {
    console.log(`2) Querying keyword_suggestions for "${seed}"...`);
    const res = await dfsPost("/dataforseo_labs/google/keyword_suggestions/live", [
      {
        keyword: seed,
        location_code: 2840,
        language_code: "en",
        include_seed_keyword: true,
        limit: 80,
        order_by: ["keyword_info.search_volume,desc"],
      },
    ]);
    totalCost += res.cost ?? 0;
    const items = (res.tasks?.[0]?.result?.[0]?.items || []).map((it) => ({
      keyword: it.keyword,
      search_volume: it.keyword_info?.search_volume ?? 0,
      cpc: it.keyword_info?.cpc ?? null,
      kd: it.keyword_properties?.keyword_difficulty ?? null,
      intent: it.search_intent_info?.main_intent ?? null,
    }));
    suggestionsBySeed[seed] = items;
    console.log(`   got ${items.length} items, cost=$${res.cost}`);
    await new Promise((r) => setTimeout(r, 1500));
  }

  const endUser = await dfsGet("/appendix/user_data");
  const endBalance = endUser.tasks?.[0]?.result?.[0]?.money?.balance ?? null;

  const outPath = path.join(outDir, "dataforseo-targeted.json");
  fs.writeFileSync(
    outPath,
    JSON.stringify(
      {
        generated_at: new Date().toISOString(),
        location: "United States (2840)",
        api_cost_usd: Number(totalCost.toFixed(4)),
        end_balance_usd: endBalance,
        exact_candidates: overviewItems.sort((a, b) => b.search_volume - a.search_volume),
        suggestions_by_seed: suggestionsBySeed,
      },
      null,
      2
    )
  );

  console.log(`\nSaved to ${outPath}`);
  console.log(`Cost: $${totalCost.toFixed(4)} | Remaining balance: $${endBalance}`);

  console.log("\n=== EXACT CANDIDATES (SORTED BY VOLUME) ===");
  for (const r of overviewItems.sort((a, b) => b.search_volume - a.search_volume)) {
    if (r.search_volume >= 30) {
      console.log(
        `${String(r.search_volume).padStart(7)} | KD ${String(r.kd ?? "-").padStart(2)} | ${String(r.intent ?? "-").padEnd(13)} | ${r.keyword}`
      );
    }
  }

  for (const [seed, rows] of Object.entries(suggestionsBySeed)) {
    console.log(`\n=== TOP 18 PHRASE SUGGESTIONS: "${seed}" ===`);
    for (const r of rows.slice(0, 18)) {
      console.log(
        `${String(r.search_volume).padStart(7)} | KD ${String(r.kd ?? "-").padStart(2)} | ${String(r.intent ?? "-").padEnd(13)} | ${r.keyword}`
      );
    }
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
