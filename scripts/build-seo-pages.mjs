import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { assessmentFor } from "../prototype/performance/assessment.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DB_PATH = path.join(ROOT, "web/releases/catalogue.sqlite");
const PUBLIC_DIR = path.join(ROOT, "prototype/public");
const SITE_ORIGIN = "https://lowspecgames.com";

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

function formatPrice(cents) {
  if (cents == null) return "Check Steam";
  if (cents === 0) return "Free";
  return `$${(cents / 100).toFixed(2)}`;
}

function formatReviews(pos, neg) {
  const total = (pos ?? 0) + (neg ?? 0);
  if (!total) return "";
  const pct = Math.round((pos / total) * 100);
  const label = total >= 1000 ? `${(total / 1000).toFixed(total >= 100000 ? 0 : 1)}K` : String(total);
  return `${pct}% positive (${label})`;
}

const HARDWARE_GUIDES = [
  {
    slug: "games-for/intel-uhd-620",
    shortLabel: "Intel UHD 620",
    title: "Best Steam Games for Intel UHD 620 Laptops (2026)",
    metaDescription: "Browse verified playable Steam games for Intel UHD Graphics 620 laptops. Real hardware checks, honest 720p expectations, and 1-click filtering across 154,000+ games.",
    h1: "Best Steam Games for Intel UHD 620 Laptops",
    summary: "Intel UHD Graphics 620 (found in 8th- and 10th-gen Intel laptops like the Core i5-8250U and i5-8265U) supports DirectX 12, OpenGL 4.6, and Vulkan 1.3 — making it surprisingly capable for 2D indies, strategy classics, and older 3D titles at 720p Low. Below are top-rated Steam games that pass LowSpec's compatibility checks on an i5-8250U with 8 GB RAM.",
    profile: { cpu: "intel core i5-8250u", gpu: "intel uhd graphics 620", ram: 8, modernDirectX: true },
    profileSummary: "Intel Core i5-8250U · Intel UHD Graphics 620 · 8 GB RAM",
    strengths: [
      "Full OpenGL 4.6 and Vulkan 1.3 driver support on Windows 10/11",
      "Handles acclaimed 2D indies, roguelikes, RPGs, and pre-2016 3D games smoothly",
      "Dual-channel RAM (2 sticks, e.g. 16 GB) dramatically boosts iGPU memory bandwidth",
    ],
    limits: [
      "No dedicated VRAM — games requiring a dedicated graphics card fail hard checks",
      "Modern AAA releases (UE5, ray-traced, or 4+ GB VRAM titles) fall well below minimum",
      "Single-channel 8 GB RAM laptops see noticeably lower framerates than dual-channel setups",
    ],
    faqs: [
      {
        q: "Can Intel UHD 620 run GTA V or Skyrim?",
        a: "Yes — older 3D titles like GTA V Legacy can run at 720p Low on dual-channel UHD 620 laptops (especially with 16 GB RAM), though framerates depend heavily on thermal throttling and dual-channel memory. LowSpec flags shared-memory trade-offs clearly instead of promising guaranteed FPS.",
      },
      {
        q: "How much VRAM does Intel UHD 620 have?",
        a: "Intel UHD 620 has no dedicated VRAM. Windows dynamically allocates shared system memory (up to half of your installed RAM). Games whose official requirements explicitly demand dedicated video memory are flagged as incompatible.",
      },
      {
        q: "Does upgrading from 8 GB to 16 GB RAM help UHD 620?",
        a: "Yes, especially if your laptop currently has a single 8 GB stick. Adding a second matching stick activates dual-channel memory, doubling memory bandwidth for integrated graphics.",
      },
    ],
  },
  {
    slug: "games-for/intel-iris-xe",
    shortLabel: "Intel Iris Xe",
    title: "Best Steam Games for Intel Iris Xe Laptops (2026)",
    metaDescription: "Discover Steam games that actually run on Intel Iris Xe (80 EU & 96 EU) laptops. Filter 154,000+ titles by real CPU, GPU, and RAM checks — free, no download.",
    h1: "Best Steam Games for Intel Iris Xe Laptops",
    summary: "Intel Iris Xe Graphics (80 EU on Core i5 and 96 EU on Core i7 11th–13th gen laptops) is a huge jump over older UHD graphics, supporting DirectX 12, OpenGL 4.6, and Vulkan 1.3. It comfortably runs thousands of Steam indies, esports titles, and many classic 3D games at 720p–1080p Low when paired with 16 GB RAM.",
    profile: { cpu: "intel core i5-1240p", gpu: "intel iris xe 80 eu", ram: 16, modernDirectX: true },
    profileSummary: "Intel Core i5-1240P · Intel Iris Xe 80 EU · 16 GB RAM",
    strengths: [
      "Strong compute throughput for an iGPU — roughly comparable to entry-level GT 1030 / MX350 class in many titles",
      "Supports modern APIs (DirectX 12, OpenGL 4.6, Vulkan 1.3)",
      "16 GB RAM configs avoid the memory bottlenecks common on older 4–8 GB laptops",
    ],
    limits: [
      "Still uses shared system RAM — titles strictly requiring dedicated VRAM (like Project Zomboid's updated 4 GB dedicated spec) are flagged",
      "Only runs in full Iris Xe mode with dual-channel RAM (single-channel laptops fall back to UHD mode)",
      "Heavy modern AAA titles still struggle past 720p Low",
    ],
    faqs: [
      {
        q: "What is the difference between Intel Iris Xe 80 EU and 96 EU?",
        a: "Intel Core i5 11th–13th gen laptops typically ship with the 80 EU variant, while Core i7 models ship with 96 EU (about 15–20% more shader cores). LowSpec automatically resolves the exact EU count when you pick your Intel processor.",
      },
      {
        q: "Why does my Iris Xe laptop perform worse than benchmarks?",
        a: "Two common causes: single-channel memory (which forces Intel's driver to run in slower UHD Graphics mode) and thin-laptop power/thermal limits (15W vs 28W).",
      },
      {
        q: "Do I need to download software to check my Iris Xe laptop?",
        a: "No. Pick your CPU, Intel Iris Xe variant, and RAM directly in LowSpec — or optionally drop in a Windows DxDiag text file locally in your browser.",
      },
    ],
  },
  {
    slug: "games-for/intel-hd-4000",
    shortLabel: "Intel HD 4000",
    title: "Best Steam Games for Intel HD 4000 PCs & Laptops (2026)",
    metaDescription: "Find Steam games that still run on Intel HD Graphics 4000 (3rd-gen Intel laptops & desktops). Enforces real OpenGL 4.0 and no-Vulkan limits so you avoid crashes.",
    h1: "Best Steam Games for Intel HD 4000",
    summary: "Intel HD Graphics 4000 (3rd-gen Ivy Bridge CPUs like Core i5-3317U and i5-3570K) is over a decade old, yet thousands of classic and 2D Steam games still run great on it. The biggest trap on HD 4000 isn't just speed — it's API support: HD 4000 has no Windows Vulkan driver and tops out at OpenGL 4.0. LowSpec enforces both limits strictly so you don't buy games that refuse to launch.",
    profile: { cpu: "intel core i5-3317u", gpu: "intel hd graphics 4000", ram: 4, modernDirectX: true },
    profileSummary: "Intel Core i5-3317U · Intel HD Graphics 4000 · 4 GB RAM",
    strengths: [
      "Massive library of beloved 2D indies, visual novels, strategy games, and 2005–2013 classics",
      "DirectX 11 hardware support covers a huge chunk of Steam's golden-era catalog",
      "LowSpec automatically filters out Vulkan-only and OpenGL 4.1+ games that crash on HD 4000",
    ],
    limits: [
      "Zero Windows Vulkan support — Vulkan-required games fail immediately",
      "OpenGL caps at version 4.0 on Windows (OpenGL 4.1–4.6 games are filtered out)",
      "Often paired with 4 GB RAM, which locks out modern 8 GB minimum releases",
    ],
    faqs: [
      {
        q: "Can Intel HD 4000 run Vulkan games on Windows?",
        a: "No. Intel never released a Windows Vulkan driver for 3rd-gen Ivy Bridge (HD 4000). LowSpec automatically marks Vulkan-required games as incompatible for HD 4000 profiles.",
      },
      {
        q: "What is the max OpenGL version for Intel HD 4000?",
        a: "On Windows, Intel HD 4000 supports up to OpenGL 4.0. Any game listing OpenGL 4.1, 4.3, or 4.5 as a minimum is flagged as a hard incompatibility.",
      },
      {
        q: "Can I still find great multiplayer and co-op games for HD 4000?",
        a: "Yes — click the button above to open the live HD 4000 filter, then narrow by genres like Strategy, RPG, Puzzle, or Free to Play.",
      },
    ],
  },
  {
    slug: "games-for/amd-radeon-vega-8",
    shortLabel: "Radeon Vega 8",
    title: "Best Steam Games for AMD Radeon Vega 8 Laptops (2026)",
    metaDescription: "Explore playable Steam games for AMD Ryzen 5 / Ryzen 7 laptops with Radeon Vega 8 integrated graphics. Real compatibility checks across 154,000+ titles.",
    h1: "Best Steam Games for AMD Radeon Vega 8",
    summary: "AMD Radeon Vega 8 (found in popular Ryzen 5 3500U, 4500U, 5500U, and Ryzen 7 5800H laptops) is one of the best integrated GPUs for budget gaming. With DirectX 12, OpenGL 4.6, and Vulkan 1.3 support, it plays thousands of Steam games smoothly — especially when paired with dual-channel RAM.",
    profile: { cpu: "amd ryzen 7 5800h", gpu: "amd radeon vega 8", ram: 8, modernDirectX: true },
    profileSummary: "AMD Ryzen 7 5800H · AMD Radeon Vega 8 · 8 GB RAM",
    strengths: [
      "Mature AMD Adrenalin drivers with full DirectX 12, OpenGL 4.6, and Vulkan 1.3 support",
      "Strong shader performance for esports, indie hits, and older AAA games at 720p–900p",
      "Works great with AMD FSR upscaling in supported titles",
    ],
    limits: [
      "8 GB RAM laptops reserve 512 MB–2 GB for Vega 8, leaving less RAM for heavy games",
      "Games strictly requiring dedicated VRAM still fail hardware checks",
      "Performance varies across Ryzen 3000 vs 5000 series clock speeds",
    ],
    faqs: [
      {
        q: "Is AMD Radeon Vega 8 good for Steam gaming?",
        a: "Yes — for an integrated GPU, Vega 8 is very capable for indies, esports, and 2010–2018 3D titles at 720p Low/Medium. Upgrading from 8 GB to 16 GB dual-channel RAM unlocks its full speed.",
      },
      {
        q: "Does Vega 8 support Vulkan and DirectX 12?",
        a: "Yes. Vega architecture supports DirectX 12, OpenGL 4.6, and Vulkan 1.3 on Windows 10/11.",
      },
    ],
  },
  {
    slug: "games-for/4gb-ram-laptop",
    shortLabel: "4GB RAM Laptops",
    title: "Best Steam Games for a 4GB RAM Laptop (No Graphics Card)",
    metaDescription: "Find genuinely playable Steam games for a 4GB RAM laptop with integrated graphics. Hard RAM filtering removes 8GB+ games automatically — free, no download.",
    h1: "Best Steam Games for a 4GB RAM Laptop",
    summary: "Having 4 GB of RAM is the single strictest bottleneck on an older Windows laptop — Windows itself uses ~2 GB, leaving very little headroom. LowSpec enforces RAM minimums as a hard requirement so every 6 GB, 8 GB, and 16 GB game is automatically filtered out before you waste time downloading it.",
    profile: { cpu: "intel core i5-3317u", gpu: "intel hd graphics 4000", ram: 4, modernDirectX: true },
    profileSummary: "4 GB System RAM · Integrated Graphics (Intel HD 4000 baseline)",
    strengths: [
      "Strict 4 GB RAM cap removes all 6 GB / 8 GB / 16 GB minimum games automatically",
      "Thousands of acclaimed low-memory classics: roguelikes, deckbuilders, pixel RPGs, puzzle & strategy gems",
      "Easy to filter further by Free to Play or Under $5",
    ],
    limits: [
      "Close browser tabs and Discord before launching games on 4 GB RAM",
      "Integrated graphics share that same 4 GB pool, limiting texture-heavy 3D games",
      "Modern multiplayer live-service games almost always require 8 GB+ RAM",
    ],
    faqs: [
      {
        q: "Can a 4GB RAM laptop run good Steam games in 2026?",
        a: "Absolutely. Classics like Stardew Valley, Terraria, Undertale, Portal, Hotline Miami, FTL, and thousands of 2D/retro games run great on 4 GB RAM.",
      },
      {
        q: "What if I have 4GB RAM with a newer CPU like Intel N100 or UHD 620?",
        a: "Click the button above, then swap your exact CPU and GPU in the hardware picker while keeping System memory at 4 GiB — LowSpec recalculates all 154,000+ games for your exact chip.",
      },
    ],
  },
];

function renderHead({ title, description, canonical, jsonLd }) {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="theme-color" content="#271d30">
  <title>${escapeHtml(title)}</title>
  <meta name="description" content="${escapeHtml(description)}">
  <link rel="canonical" href="${escapeHtml(canonical)}">
  <meta property="og:type" content="article">
  <meta property="og:site_name" content="LowSpec">
  <meta property="og:title" content="${escapeHtml(title)}">
  <meta property="og:description" content="${escapeHtml(description)}">
  <meta property="og:url" content="${escapeHtml(canonical)}">
  <meta property="og:image" content="${SITE_ORIGIN}/assets/icon.png">
  <meta name="twitter:card" content="summary">
  <meta name="twitter:title" content="${escapeHtml(title)}">
  <meta name="twitter:description" content="${escapeHtml(description)}">
  <script type="application/ld+json">${escapeJsonLd(jsonLd)}</script>
  <link rel="icon" href="/assets/icon.png" type="image/png">
  <link rel="stylesheet" href="/styles.css">
  <link rel="stylesheet" href="/guide.css">
  <script type="module" src="/guide.mjs"></script>
</head>`;
}

function renderHeader() {
  return `  <header class="site-header">
    <div class="header-inner">
      <a class="brand" href="/" aria-label="LowSpec home"><span class="brand-mark" aria-hidden="true"><i></i></span>LowSpec</a>
      <a class="header-link" href="/#hardware">Check your PC specs</a>
    </div>
  </header>`;
}

function renderRelatedLinks(currentSlug) {
  const all = [
    ...HARDWARE_GUIDES.map((g) => ({ slug: g.slug, label: g.shortLabel })),
    { slug: "alternatives/can-you-run-it", label: "Can You Run It Alternative" },
  ];
  return all
    .filter((item) => item.slug !== currentSlug)
    .map((item) => `<a href="/${item.slug}/">${escapeHtml(item.label)}</a>`)
    .join("\n        ");
}

function buildHardwareGuide(guide, db) {
  const assess = assessmentFor(guide.profile);
  const groups = db.prepare("SELECT * FROM requirement_groups").all();
  const groupStatus = new Map();
  for (const row of groups) {
    const res = assess(row);
    groupStatus.set(row.group_id, res);
  }

  let likelyCount = 0;
  let worthCount = 0;
  const picks = [];
  const stmt = db.prepare(`
    SELECT d.appid, d.group_id, d.position, d.price_cents, t.name, t.genres,
           gc.header_image, gc.positive, gc.negative
    FROM discovery_titles d
    JOIN titles t ON t.appid = d.appid
    JOIN game_cards gc ON gc.appid = d.appid
    LEFT JOIN catalogue_classifications cc ON cc.appid = d.appid
    WHERE coalesce(cc.exclude_from_recommendations, 0) = 0
    ORDER BY d.position ASC, d.appid ASC
  `);

  for (const row of stmt.iterate()) {
    const res = groupStatus.get(row.group_id);
    if (!res) continue;
    if (res.type === "minimum" || res.type === "likely" || res.type === "tested") {
      likelyCount++;
      if (picks.length < 18 && row.header_image && (row.positive ?? 0) >= 2000) {
        picks.push({ ...row, verdictType: res.type });
      }
    } else if (res.type === "borderline") {
      worthCount++;
      if (picks.length < 18 && row.header_image && (row.positive ?? 0) >= 15000 && picks.filter((p) => p.verdictType === "borderline").length < 8) {
        picks.push({ ...row, verdictType: res.type });
      }
    }
  }

  const totalPlayable = likelyCount + worthCount;
  const presetUrl = `/?cpu=${encodeURIComponent(guide.profile.cpu)}&gpu=${encodeURIComponent(guide.profile.gpu)}&ram=${guide.profile.ram}&from=${encodeURIComponent(guide.slug)}`;
  const canonical = `${SITE_ORIGIN}/${guide.slug}/`;

  const jsonLd = [
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "LowSpec", item: `${SITE_ORIGIN}/` },
        { "@type": "ListItem", position: 2, name: guide.shortLabel, item: canonical },
      ],
    },
    {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: guide.faqs.map((f) => ({
        "@type": "Question",
        name: f.q,
        acceptedAnswer: { "@type": "Answer", text: f.a },
      })),
    },
  ];

  const cardsHtml = picks.map((g) => {
    const isLikely = g.verdictType !== "borderline";
    const badgeLabel = isLikely ? "Likely playable" : "Worth trying";
    const badgeClass = isLikely ? "guide-badge" : "guide-badge worth";
    const genres = JSON.parse(g.genres || "[]").slice(0, 2).join(" · ");
    return `        <a class="guide-card" href="/game/${g.appid}">
          <img src="${escapeHtml(g.header_image)}" alt="${escapeHtml(g.name)} cover art" loading="lazy" width="460" height="215">
          <div class="guide-card-body">
            <h3>${escapeHtml(g.name)}</h3>
            <div class="guide-card-meta"><span>${escapeHtml(formatReviews(g.positive, g.negative))}</span><span>${escapeHtml(formatPrice(g.price_cents))}</span></div>
            <span class="${badgeClass}">${badgeLabel}</span>
            <span class="guide-card-meta">${escapeHtml(genres)}</span>
          </div>
        </a>`;
  }).join("\n");

  const html = `${renderHead({ title: guide.title, description: guide.metaDescription, canonical, jsonLd })}
<body data-guide-slug="${escapeHtml(guide.slug)}">
${renderHeader()}
  <main class="guide-shell">
    <nav class="guide-breadcrumb" aria-label="Breadcrumb">
      <a href="/">LowSpec</a> <span aria-hidden="true">/</span> <span>${escapeHtml(guide.shortLabel)}</span>
    </nav>

    <section class="guide-hero">
      <h1>${escapeHtml(guide.h1)}</h1>
      <p class="guide-summary">${escapeHtml(guide.summary)}</p>
      <div class="guide-stats">
        <div class="guide-stat"><strong>${totalPlayable.toLocaleString("en-US")}</strong><span>Playable &amp; worth-trying Steam games</span></div>
        <div class="guide-stat"><strong>${likelyCount.toLocaleString("en-US")}</strong><span>Likely playable / meets minimum</span></div>
        <div class="guide-stat"><strong>154,152</strong><span>Total Steam titles checked</span></div>
      </div>
      <div class="guide-cta-row">
        <a class="primary" href="${presetUrl}" data-cta="hero_preset" data-preset-gpu="${escapeHtml(guide.profile.gpu)}">Filter all ${totalPlayable.toLocaleString("en-US")} ${escapeHtml(guide.shortLabel)} games &rarr;</a>
        <a class="secondary" href="/#hardware" data-cta="custom_specs">Enter your exact PC specs</a>
      </div>
    </section>

    <section class="guide-section">
      <h2>Top Verified Steam Picks for ${escapeHtml(guide.shortLabel)}</h2>
      <p>Checked against <strong>${escapeHtml(guide.profileSummary)}</strong>. Click any game to inspect CPU, GPU, RAM, and API evidence — or swap in your exact laptop processor.</p>
      <div class="guide-games">
${cardsHtml}
      </div>
      <div class="guide-cta-row" style="margin-top: 1.25rem;">
        <a class="primary" href="${presetUrl}" data-cta="mid_preset" data-preset-gpu="${escapeHtml(guide.profile.gpu)}">Browse all ${totalPlayable.toLocaleString("en-US")} games by genre, price &amp; rating &rarr;</a>
      </div>
    </section>

    <section class="guide-section">
      <h2>What to Expect on ${escapeHtml(guide.shortLabel)}</h2>
      <div class="guide-points">
        <div class="guide-box">
          <h3>Strengths</h3>
          <ul>
            ${guide.strengths.map((s) => `<li>${escapeHtml(s)}</li>`).join("\n            ")}
          </ul>
        </div>
        <div class="guide-box">
          <h3>Real-World Limits</h3>
          <ul>
            ${guide.limits.map((s) => `<li>${escapeHtml(s)}</li>`).join("\n            ")}
          </ul>
        </div>
      </div>
    </section>

    <section class="guide-section guide-faq">
      <h2>Frequently Asked Questions</h2>
      ${guide.faqs.map((f) => `<details><summary>${escapeHtml(f.q)}</summary><p>${escapeHtml(f.a)}</p></details>`).join("\n      ")}
    </section>

    <section class="guide-section">
      <h2>More Low-Spec Hardware Guides</h2>
      <div class="guide-related">
        ${renderRelatedLinks(guide.slug)}
      </div>
    </section>

    <footer class="site-footer">
      <p>Compatibility verdicts use published Steam requirements and manufacturer hardware specs — never fabricated FPS promises.</p>
      <a href="/">Back to LowSpec game finder</a>
    </footer>
  </main>
</body>
</html>
`;

  const outPath = path.join(PUBLIC_DIR, guide.slug, "index.html");
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, html, "utf8");
  return { slug: guide.slug, totalPlayable, likelyCount, worthCount, picks: picks.length };
}

function buildCanYouRunItAlternative() {
  const slug = "alternatives/can-you-run-it";
  const canonical = `${SITE_ORIGIN}/${slug}/`;
  const title = "Best Can You Run It Alternative (Free, No Download) | LowSpec";
  const description = "Looking for a Can You Run It alternative without downloading Detection.exe or pop-up ads? LowSpec checks 154,000+ Steam games against your CPU, GPU, and RAM right in your browser.";

  const faqs = [
    {
      q: "Do I have to download an .exe file to use LowSpec?",
      a: "No. Unlike System Requirements Lab (Can You Run It), LowSpec runs 100% in your browser. Just type your CPU, GPU, and RAM — or optionally import a standard Windows DxDiag text file locally without uploading it.",
    },
    {
      q: "Can LowSpec tell me WHICH games my PC can run, not just check one game?",
      a: "Yes. Instead of typing one game at a time, LowSpec filters the entire 154,152-title Steam catalogue for your exact hardware, letting you sort by Most Popular, Highest Rated, Free to Play, Genre, and Budget.",
    },
    {
      q: "Why does LowSpec mark some games as 'Compatibility uncertain' instead of guessing?",
      a: "Many Steam developers publish vague requirements like 'Intel Core i5' or omit VRAM entirely. Rather than guessing and wasting your money, LowSpec shows you exactly which check is missing and keeps uncertain games out of your top recommendations.",
    },
  ];

  const jsonLd = [
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "LowSpec", item: `${SITE_ORIGIN}/` },
        { "@type": "ListItem", position: 2, name: "Can You Run It Alternative", item: canonical },
      ],
    },
    {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: faqs.map((f) => ({
        "@type": "Question",
        name: f.q,
        acceptedAnswer: { "@type": "Answer", text: f.a },
      })),
    },
  ];

  const html = `${renderHead({ title, description, canonical, jsonLd })}
<body data-guide-slug="${slug}">
${renderHeader()}
  <main class="guide-shell">
    <nav class="guide-breadcrumb" aria-label="Breadcrumb">
      <a href="/">LowSpec</a> <span aria-hidden="true">/</span> <span>Can You Run It Alternative</span>
    </nav>

    <section class="guide-hero">
      <h1>A Faster, No-Download Alternative to "Can You Run It"</h1>
      <p class="guide-summary"><strong>Short answer:</strong> If you want to check whether your laptop can run a Steam game — or discover <em>all</em> Steam games your PC can play — without downloading <code>Detection.exe</code>, creating an account, or fighting pop-up ads, <strong>LowSpec</strong> does it directly in your browser across 154,152 Steam games.</p>
      <div class="guide-cta-row">
        <a class="primary" href="/#hardware" data-cta="hero_try_lowspec">Check your PC in 10 seconds &rarr;</a>
        <a class="secondary" href="/games-for/intel-uhd-620/" data-cta="hero_uhd620">Try Intel UHD 620 preset</a>
      </div>
    </section>

    <section class="guide-section">
      <h2>LowSpec vs. Can You Run It (System Requirements Lab)</h2>
      <table class="guide-table">
        <thead>
          <tr><th>Feature</th><th>LowSpec (lowspecgames.com)</th><th>Can You Run It (CYRI)</th></tr>
        </thead>
        <tbody>
          <tr><td><strong>Requires downloading an .exe?</strong></td><td>No — works 100% in your browser (optional local DxDiag import)</td><td>Yes — prompts to download Detection.exe for auto-detect</td></tr>
          <tr><td><strong>Discover games by your PC specs</strong></td><td>Yes — filters all 154,152 Steam games by genre, budget &amp; rating</td><td>Primarily one-game-at-a-time checking</td></tr>
          <tr><td><strong>Integrated GPU accuracy</strong></td><td>Distinguishes Intel Iris Xe 80/96 EU, UHD 620, HD 4000 OpenGL/Vulkan caps &amp; shared VRAM</td><td>Often flags integrated GPUs broadly on generic VRAM checks</td></tr>
          <tr><td><strong>Honest uncertainty</strong></td><td>Explains exact CPU, GPU, RAM &amp; API checks; never fabricates FPS</td><td>Pass/fail badge even when publisher specs are ambiguous</td></tr>
          <tr><td><strong>Price &amp; ads</strong></td><td>100% free, zero pop-ups, no account required</td><td>Free with heavy display ads</td></tr>
        </tbody>
      </table>
    </section>

    <section class="guide-section">
      <h2>Why Low-Spec Gamers Switch to LowSpec</h2>
      <div class="guide-points">
        <div class="guide-box">
          <h3>Built for Integrated Graphics</h3>
          <ul>
            <li>Enforces real Windows API limits (e.g. Intel HD 4000 lacks Vulkan and caps at OpenGL 4.0)</li>
            <li>Separates dedicated VRAM requirements from shared laptop memory</li>
            <li>Recognizes exact laptop variants like Iris Xe 80 EU vs 96 EU and Intel N100 24EU</li>
          </ul>
        </div>
        <div class="guide-box">
          <h3>No Guesswork or Bloat</h3>
          <ul>
            <li>Check one specific Steam game or browse your entire playable library</li>
            <li>Filter by Free to Play, Under \$5, Under \$10, Release Year, or Hidden Gems</li>
            <li>Export your playable list to CSV, JSON, or copy straight to Discord</li>
          </ul>
        </div>
      </div>
      <div class="guide-cta-row" style="margin-top: 1.25rem;">
        <a class="primary" href="/#hardware" data-cta="mid_try_lowspec">Enter your CPU, GPU &amp; RAM now &rarr;</a>
      </div>
    </section>

    <section class="guide-section guide-faq">
      <h2>Frequently Asked Questions</h2>
      ${faqs.map((f) => `<details><summary>${escapeHtml(f.q)}</summary><p>${escapeHtml(f.a)}</p></details>`).join("\n      ")}
    </section>

    <section class="guide-section">
      <h2>Popular Low-Spec Hardware Guides</h2>
      <div class="guide-related">
        ${renderRelatedLinks(slug)}
      </div>
    </section>

    <footer class="site-footer">
      <p>LowSpec is an independent, free Steam game finder for low-spec PCs.</p>
      <a href="/">Back to LowSpec game finder</a>
    </footer>
  </main>
</body>
</html>
`;

  const outPath = path.join(PUBLIC_DIR, slug, "index.html");
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, html, "utf8");
  return { slug };
}

const db = new DatabaseSync(DB_PATH, { readOnly: true });
try {
  const results = HARDWARE_GUIDES.map((guide) => buildHardwareGuide(guide, db));
  results.push(buildCanYouRunItAlternative());
  console.log(JSON.stringify({ generated: results }, null, 2));
} finally {
  db.close();
}
