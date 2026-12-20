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
    tldr: "Intel UHD 620 (8th–10th gen Intel laptops) supports DirectX 12, OpenGL 4.6, and Vulkan 1.3. It handles 2D indies, strategy classics, and pre-2016 3D games at 720p Low — especially with dual-channel RAM.",
    summary: "Below are top-rated Steam games that pass LowSpec's hardware checks on a typical Core i5-8250U + Intel UHD 620 + 8 GB RAM laptop. Click any game to see its exact CPU, GPU, RAM, and API evidence.",
    profile: { cpu: "intel core i5-8250u", gpu: "intel uhd graphics 620", ram: 8, modernDirectX: true },
    profileSummary: "Intel Core i5-8250U · Intel UHD Graphics 620 · 8 GB RAM",
    extraHtml: `    <section class="guide-section">
      <h2>Real-World Video-Tested Games on Intel UHD 620 (314 Steam Titles)</h2>
      <p>Steam's official minimums often mark games as unplayable on integrated graphics even when they run at 720p Low. Thanks to real-world gameplay testing contributed by <a href="https://www.youtube.com/@Lowestendgaming" target="_blank" rel="noopener noreferrer"><strong>Lowest-end gaming (Somnath Das)</strong></a> on an <strong>Intel Core i5-8265U · Intel UHD 620 · 16 GB dual-channel DDR4</strong> laptop, LowSpec now includes direct YouTube video proof across <strong>250 games tested running</strong> and <strong>64 games tested failing</strong> on UHD 620:</p>
      <table class="guide-table">
        <thead>
          <tr><th>Steam Game</th><th>Real UHD 620 Video Result</th><th>Proof Video</th></tr>
        </thead>
        <tbody>
          <tr><td><a href="/game/271590">Grand Theft Auto V Legacy</a></td><td>Ran on Intel UHD 620 (16GB dual-channel)</td><td><a href="https://youtu.be/KxxqIidgZio" target="_blank" rel="noopener noreferrer">Watch gameplay &nearr;</a></td></tr>
          <tr><td><a href="/game/200260">Batman: Arkham City GOTY</a></td><td>Ran on Intel UHD 620 (16GB dual-channel)</td><td><a href="https://youtu.be/wnl0kMGW_no" target="_blank" rel="noopener noreferrer">Watch gameplay &nearr;</a></td></tr>
          <tr><td><a href="/game/403640">Dishonored 2</a></td><td>Ran on Intel UHD 620 (16GB dual-channel)</td><td><a href="https://youtu.be/5IcM1yjvvDI" target="_blank" rel="noopener noreferrer">Watch gameplay &nearr;</a></td></tr>
          <tr><td><a href="/game/241930">Middle-earth: Shadow of Mordor</a></td><td>Ran on Intel UHD 620 (16GB dual-channel)</td><td><a href="https://youtu.be/5fgLGHaKyOM" target="_blank" rel="noopener noreferrer">Watch gameplay &nearr;</a></td></tr>
          <tr><td><a href="/game/108800">Crysis 2: Maximum Edition</a></td><td>Ran on Intel UHD 620 (16GB dual-channel)</td><td><a href="https://youtu.be/rGyZZPvgaJo" target="_blank" rel="noopener noreferrer">Watch gameplay &nearr;</a></td></tr>
          <tr><td><a href="/game/1113000">Persona 4 Golden</a></td><td>Ran on Intel UHD 620 (16GB dual-channel)</td><td><a href="https://youtu.be/YuPOoRVwmjo" target="_blank" rel="noopener noreferrer">Watch gameplay &nearr;</a></td></tr>
          <tr><td><a href="/game/1808500">ARC Raiders</a></td><td>Failed to run on Intel UHD 620</td><td><a href="https://youtu.be/u_2Ountu3wM" target="_blank" rel="noopener noreferrer">Watch test &nearr;</a></td></tr>
          <tr><td><a href="/game/1222140">Detroit: Become Human</a></td><td>Failed to run on Intel UHD 620</td><td><a href="https://youtu.be/-CKkKbP5HBY" target="_blank" rel="noopener noreferrer">Watch test &nearr;</a></td></tr>
        </tbody>
      </table>
      <p style="font-size: 0.9rem; opacity: 0.85;">Click any of the 314 video-tested Steam games inside LowSpec to see the creator's real footage right next to Steam's official hardware checks.</p>
    </section>`,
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
    tldr: "Intel Iris Xe (80 EU on Core i5, 96 EU on Core i7 11th–13th gen laptops) is roughly GT 1030 / MX350 class with dual-channel RAM. It comfortably plays thousands of Steam indies, esports games, and classic 3D hits at 720p–1080p Low.",
    summary: "Checked against a Core i5-1240P + Intel Iris Xe 80 EU + 16 GB RAM setup. If your laptop has a Core i7 (96 EU) or 8 GB RAM, open the live filter and swap your exact chip in two clicks.",
    profile: { cpu: "intel core i5-1240p", gpu: "intel iris xe 80 eu", ram: 16, modernDirectX: true },
    profileSummary: "Intel Core i5-1240P · Intel Iris Xe 80 EU · 16 GB RAM",
    strengths: [
      "Strong compute throughput for an iGPU — roughly comparable to entry-level GT 1030 / MX350 class in many titles",
      "Supports modern APIs (DirectX 12, OpenGL 4.6, Vulkan 1.3)",
      "16 GB RAM configs avoid the memory bottlenecks common on older 4–8 GB laptops",
    ],
    limits: [
      "Still uses shared system RAM — titles strictly requiring dedicated VRAM are flagged",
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
    tldr: "Intel HD 4000 (3rd-gen Ivy Bridge) has no Windows Vulkan driver and caps at OpenGL 4.0. LowSpec enforces both limits strictly so you only see Steam classics and 2D indies that actually launch.",
    summary: "Over a decade later, thousands of beloved Steam games still run smoothly on HD 4000. Below are top-rated titles verified against a Core i5-3317U + Intel HD Graphics 4000 + 4 GB RAM baseline.",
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
    tldr: "AMD Radeon Vega 8 (Ryzen 5 3500U / 4500U / 5500U and Ryzen 7 5800H laptops) is one of the strongest budget iGPUs, supporting DirectX 12, OpenGL 4.6, Vulkan 1.3, and AMD FSR upscaling.",
    summary: "Checked on an AMD Ryzen 7 5800H + Radeon Vega 8 + 8 GB RAM baseline. If your laptop has 16 GB RAM or a Ryzen 5 3500U / 5500U, open the live filter to customize your exact specs.",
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
    tldr: "On a 4 GB RAM laptop, Windows takes ~2 GB on its own. LowSpec enforces RAM minimums strictly so every 6 GB, 8 GB, and 16 GB game is stripped out before you waste time downloading it.",
    summary: "Checked against a conservative 4 GB RAM + Intel HD 4000 baseline so you only see genuinely lightweight Steam classics. If your laptop has 8 GB RAM, check our dedicated 8GB RAM Laptop guide instead.",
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
        q: "What if I have 4GB RAM with a newer CPU like Intel UHD 620?",
        a: "Click the button above, then swap your exact CPU and GPU in the hardware picker while keeping System memory at 4 GiB — LowSpec recalculates all 154,000+ games for your exact chip.",
      },
    ],
  },
  // === WAVE 2 (DataForSEO-backed high-opportunity hubs) ===
  {
    slug: "games-for/8gb-ram-laptop",
    shortLabel: "8GB RAM Laptops",
    title: "Best 8GB RAM Games on Steam (No Graphics Card Required)",
    metaDescription: "Browse thousands of verified 8GB RAM Steam games that run on everyday laptops with integrated graphics. Hard RAM and GPU checks across 154,152 titles — free, no download.",
    h1: "Best 8GB RAM Games for Laptops (No Dedicated GPU)",
    tldr: "8 GB RAM is the sweet spot for older and everyday laptops: it unlocks thousands of acclaimed Steam games that fail on 4 GB PCs — from Stardew Valley and Hollow Knight to Portal 2, Terraria, Hades, and classic 3D RPGs — while keeping 16 GB AAA titles filtered out.",
    summary: "Checked against a typical 8 GB RAM thin-and-light laptop (Intel Core i5-8250U + Intel UHD Graphics 620). Have a Ryzen Vega 8 or Intel Iris Xe laptop with 8 GB RAM? Click the filter button below and swap your GPU in one click.",
    profile: { cpu: "intel core i5-8250u", gpu: "intel uhd graphics 620", ram: 8, modernDirectX: true },
    profileSummary: "8 GB System RAM · Intel Core i5-8250U · Intel UHD Graphics 620",
    strengths: [
      "Removes every 12 GB and 16 GB minimum Steam release automatically",
      "Huge library of 95%+ rated indies, roguelikes, co-op games, and 2005–2017 PC classics",
      "Works on everyday school and office laptops with integrated Intel or AMD graphics",
    ],
    limits: [
      "Windows + integrated graphics reserve ~2.5–3.5 GB, so close Chrome tabs before gaming",
      "Single-stick 8 GB laptops have half the GPU memory bandwidth of dual-channel (2×4 GB or 2×8 GB)",
      "Modern Unreal Engine 5 and 2023+ AAA titles generally need 16 GB RAM and a dedicated GPU",
    ],
    faqs: [
      {
        q: "Is 8GB RAM enough for Steam gaming in 2026?",
        a: "Yes — for indies, strategy games, esports titles, and classic 3D games, 8 GB RAM runs over 20,000 Steam titles cleanly. It is mainly modern AAA releases (2022–2026) that require 16 GB RAM and a dedicated graphics card.",
      },
      {
        q: "Can an 8GB RAM laptop with no graphics card run GTA 5 or Minecraft?",
        a: "On Intel UHD 620 / Iris Xe or AMD Vega 8 with 8 GB RAM, older 3D titles can run at 720p Low, though upgrading to 16 GB dual-channel RAM makes a huge difference in reducing stutters.",
      },
      {
        q: "How do I check if my laptop has 8GB RAM and which graphics chip it uses?",
        a: "Press Windows + R, type dxdiag, and hit Enter — or read our 30-second How to Check PC Specs guide to import your exact hardware straight into LowSpec.",
      },
    ],
  },
  {
    slug: "games-for/low-end-pc",
    shortLabel: "Low-End PC Games",
    title: "Best Low-End PC Games on Steam (2026) — Verified Playable Picks",
    metaDescription: "Discover the best low-end and low-spec PC games on Steam that actually run on potato PCs and everyday laptops. Filter 154,152 titles by your real CPU, GPU, and RAM.",
    h1: "Best Low-End PC Games on Steam (Verified for Real Hardware)",
    tldr: "Instead of a recycled 10-game blog list, LowSpec checks all 154,152 Steam games against real low-end hardware limits (shared VRAM, OpenGL/Vulkan caps, CPU and RAM minimums). Below are top-rated games verified on a modest Core i5-7200U + Intel HD 620 + 8 GB RAM laptop.",
    summary: "Whether you have an old office desktop, a 6-year-old student laptop, or a true 'potato PC' with 4 GB RAM, start with these verified hits — or plug in your exact specs to filter by Free, Under $5, Co-op, RPG, or Hidden Gems.",
    profile: { cpu: "intel core i5-7200u", gpu: "intel hd graphics 620", ram: 8, modernDirectX: true },
    profileSummary: "Intel Core i5-7200U · Intel HD Graphics 620 · 8 GB RAM (Low-End Baseline)",
    extraHtml: `    <section class="guide-section">
      <h2>Pick Your Low-End Tier (Quick Presets)</h2>
      <p>Not all low-end PCs are the same. Jump straight to the tier closest to your machine:</p>
      <table class="guide-table">
        <thead>
          <tr><th>PC Tier</th><th>Typical Hardware</th><th>Best For</th><th>Quick Guide</th></tr>
        </thead>
        <tbody>
          <tr><td><strong>Ultra-Low / Potato PC</strong></td><td>Intel HD 4000 / Celeron · 4 GB RAM</td><td>2D indies, pixel RPGs, visual novels, 2004–2012 classics</td><td><a href="/games-for/4gb-ram-laptop/">4GB RAM Guide &rarr;</a></td></tr>
          <tr><td><strong>Everyday Student / Work Laptop</strong></td><td>Intel HD 620 / UHD 620 · 8 GB RAM</td><td>Modern 2D hits, roguelikes, strategy, older 3D at 720p Low</td><td><a href="/games-for/8gb-ram-laptop/">8GB RAM Guide &rarr;</a></td></tr>
          <tr><td><strong>Modern Thin-and-Light</strong></td><td>Intel Iris Xe / AMD Vega 8 · 16 GB RAM</td><td>Esports, co-op indies, 2012–2019 3D games at 720p–1080p Low</td><td><a href="/games-for/intel-iris-xe/">Iris Xe Guide &rarr;</a></td></tr>
          <tr><td><strong>Zero Budget ($0)</strong></td><td>Any low-end laptop with 8 GB RAM</td><td>Free-to-play Steam multiplayer &amp; co-op games</td><td><a href="/games-for/free-multiplayer-low-end-pc/">Free Multiplayer &rarr;</a></td></tr>
        </tbody>
      </table>
    </section>`,
    strengths: [
      "Every single pick is verified against real Steam hardware requirements — no fake FPS promises",
      "Covers every genre: survival, RPG, strategy, multiplayer, story-rich, and cozy games",
      "Instant filtering by budget (Free, Under $5, Under $10) and release year",
    ],
    limits: [
      "Older laptops (Intel HD 4000 and below) cannot run Vulkan or OpenGL 4.1+ games",
      "Laptops with 4 GB RAM must filter out 8 GB minimum titles (use our 4 GB RAM preset)",
      "Always verify your exact CPU/GPU using DxDiag if you aren't sure what's inside your PC",
    ],
    faqs: [
      {
        q: "What are the best Steam games for a potato PC?",
        a: "Stardew Valley, Terraria, Undertale, Portal, Vampire Survivors, Balatro, Papers Please, and FTL are legendary low-spec picks that run smoothly even on 10-year-old laptops with 4 GB RAM and integrated graphics.",
      },
      {
        q: "How do I know which low-end PC games will actually run on MY laptop?",
        a: "Click 'Enter your exact PC specs' above and select your CPU, GPU, and RAM — or import a Windows DxDiag.txt file locally in 10 seconds. LowSpec filters all 154,152 Steam games specifically for your machine.",
      },
      {
        q: "Are there good free games for low-end PCs on Steam?",
        a: "Yes — see our dedicated Free Multiplayer Games for Low-End PCs guide or set the Budget filter to Free inside LowSpec.",
      },
    ],
  },
  {
    slug: "games-for/free-multiplayer-low-end-pc",
    shortLabel: "Free Multiplayer (Low-End)",
    title: "Best Free Multiplayer Games on Steam for Low-End PCs (2026)",
    metaDescription: "Play top free multiplayer and co-op Steam games on a low-end PC or laptop with integrated graphics. Verified $0 titles checked against real CPU, GPU, and RAM limits.",
    h1: "Best Free Multiplayer Games on Steam for Low-End PCs",
    tldr: "You don't need a gaming PC — or a credit card — to play with friends on Steam. Every game below is 100% Free to Play ($0 on Steam), tagged Multiplayer or Co-op, and verified playable on an everyday Intel UHD 620 / 8 GB RAM laptop.",
    summary: "Checked against a Core i5-8250U + Intel UHD 620 + 8 GB RAM baseline. Want to play on a 4 GB RAM laptop or Intel Iris Xe instead? Open the live filter and switch your specs in two clicks.",
    profile: { cpu: "intel core i5-8250u", gpu: "intel uhd graphics 620", ram: 8, modernDirectX: true },
    profileSummary: "Free ($0) Multiplayer & Co-op · Intel Core i5-8250U · Intel UHD 620 · 8 GB RAM",
    filterMode: "free-multiplayer",
    strengths: [
      "100% Free to Play ($0 upfront) on Steam — zero risk trying them with friends",
      "Filtered specifically for Multiplayer, Online Co-Op, and PvP Steam tags",
      "Enforces real GPU, RAM, and API limits so heavy free AAA shooters don't clog the list",
    ],
    limits: [
      "Live-service games receive frequent updates that can raise system requirements over time",
      "Competitive shooters benefit heavily from dual-channel RAM and 720p Low settings",
      "Some free games include optional cosmetics or DLCs — check Steam reviews before spending",
    ],
    faqs: [
      {
        q: "What are the best free multiplayer Steam games for laptops with no graphics card?",
        a: "Games like Brawlhalla, Team Fortress 2, Unturned, Dota 2, Goose Goose Duck, and World of Tanks Blitz are popular free multiplayer Steam titles that run on integrated graphics laptops.",
      },
      {
        q: "Can I run free Steam multiplayer games on 4GB RAM?",
        a: "A few lightweight ones (like Brawlhalla or older Source-engine classics) still run on 4 GB RAM, though most modern online games now need 8 GB RAM. Open LowSpec and set System memory to 4 GiB + Budget to Free to see the exact list.",
      },
    ],
  },
  {
    slug: "games-for/intel-hd-graphics",
    shortLabel: "Intel HD Graphics",
    title: "Best Steam Games for Intel HD Graphics & Intel Celeron Laptops (2026)",
    metaDescription: "Find Steam games that run on Intel HD Graphics (HD 4000, 4600, 520, 620) and Intel Celeron laptops. Real OpenGL, Vulkan, and RAM checks across 154,152 titles.",
    h1: "Best Steam Games for Intel HD Graphics (HD 4000, 520, 620 & Celeron)",
    tldr: "'Intel HD Graphics' covers over a decade of laptops — from older HD 4000/4600 and Celeron chips to much more capable HD 520 and HD 620 models. Pick your exact model below so LowSpec enforces the right OpenGL and Vulkan limits for your laptop.",
    summary: "Below are top-rated Steam games checked against Intel HD Graphics 620 (Core i5-7200U, 8 GB RAM), plus a quick breakdown showing how HD 4000, HD 4600, HD 520, HD 620, and Intel Celeron compare.",
    profile: { cpu: "intel core i5-7200u", gpu: "intel hd graphics 620", ram: 8, modernDirectX: true },
    profileSummary: "Intel Core i5-7200U · Intel HD Graphics 620 · 8 GB RAM",
    extraHtml: `    <section class="guide-section">
      <h2>Which Intel HD Graphics Model Do You Have?</h2>
      <p>Windows often just says "Intel HD Graphics" in basic menus. Here is how the most common generations differ for Steam games (use <a href="/guides/how-to-check-pc-specs/">DxDiag</a> to see your exact number):</p>
      <table class="guide-table">
        <thead>
          <tr><th>Intel GPU</th><th>CPU Generation</th><th>Max OpenGL / Vulkan (Windows)</th><th>What It Plays Well</th></tr>
        </thead>
        <tbody>
          <tr><td><strong>Intel HD 4000</strong></td><td>3rd Gen (Ivy Bridge)</td><td>OpenGL 4.0 · No Vulkan</td><td>2D indies, classic DX9/DX11 games (<a href="/games-for/intel-hd-4000/">HD 4000 list</a>)</td></tr>
          <tr><td><strong>Intel HD 4600</strong></td><td>4th Gen (Haswell)</td><td>OpenGL 4.3 · No Vulkan</td><td>2D indies, strategy, older 3D at 720p Low</td></tr>
          <tr><td><strong>Intel HD 520 / 620</strong></td><td>6th–7th Gen (Skylake/Kaby Lake)</td><td>OpenGL 4.6 · Vulkan 1.3</td><td>Modern 2D hits, roguelikes, pre-2016 3D at 720p</td></tr>
          <tr><td><strong>Intel UHD 620 / 630</strong></td><td>8th–10th Gen</td><td>OpenGL 4.6 · Vulkan 1.3</td><td>Broad indie + esports catalog (<a href="/games-for/intel-uhd-620/">UHD 620 list</a>)</td></tr>
          <tr><td><strong>Intel Celeron (HD / UHD 600)</strong></td><td>Budget laptops</td><td>Varies (usually DX11/DX12, low shader count)</td><td>Lightweight 2D indies, visual novels, pixel RPGs</td></tr>
        </tbody>
      </table>
    </section>`,
    strengths: [
      "Distinguishes exact Intel HD generations instead of treating all 'Intel HD Graphics' the same",
      "Enforces Windows OpenGL and Vulkan driver caps so games don't crash on launch",
      "Works for older Intel Celeron and Core i3/i5 laptops with 4 GB or 8 GB RAM",
    ],
    limits: [
      "Intel HD 4000 and 4600 lack Windows Vulkan support completely",
      "Budget Intel Celeron dual-core CPUs bottleneck physics-heavy and open-world games even in 2D",
      "No dedicated VRAM — shared RAM speed (single vs dual-channel) heavily affects smoothness",
    ],
    faqs: [
      {
        q: "How do I find out which Intel HD Graphics number I have?",
        a: "Press Windows + R, type dxdiag, hit Enter, and open the Display tab. Look at the 'Name' line — it will show the exact model like Intel(R) HD Graphics 620 or UHD Graphics 620. You can also save that report and drop it straight into LowSpec.",
      },
      {
        q: "Can an Intel Celeron laptop run Steam games?",
        a: "Yes — stick to lightweight 2D indies, visual novels, turn-based RPGs, and retro classics. Select your exact Celeron CPU and RAM inside LowSpec to filter out CPU-heavy games automatically.",
      },
    ],
  },
];

const EXTRA_GUIDES = [
  { slug: "guides/how-to-check-pc-specs", label: "How to Check PC Specs" },
  { slug: "guides/is-can-you-run-it-safe", label: "Is Can You Run It Safe?" },
  { slug: "alternatives/can-you-run-it", label: "Can You Run It Alternative" },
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
    ...EXTRA_GUIDES,
  ];
  return all
    .filter((item) => item.slug !== currentSlug)
    .map((item) => `<a href="/${item.slug}/">${escapeHtml(item.label)}</a>`)
    .join("\n        ");
}

const TOP_MP_TAGS = new Set([
  "multiplayer",
  "massively multiplayer",
  "online co-op",
  "co-op",
  "pvp",
  "mmorpg",
  "local multiplayer",
  "team-based",
  "moba",
  "battle royale",
]);

function isFreeMultiplayerRow(row) {
  if (row.price_cents !== 0) return false;
  const genres = JSON.parse(row.genres || "[]").map((g) => g.toLowerCase());
  if (genres.includes("massively multiplayer")) return true;
  const topTags = JSON.parse(row.tags || "[]")
    .slice(0, 6)
    .map((t) => t.toLowerCase());
  return topTags.some((t) => TOP_MP_TAGS.has(t));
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
           gc.header_image, gc.positive, gc.negative, gc.tags
    FROM discovery_titles d
    JOIN titles t ON t.appid = d.appid
    JOIN game_cards gc ON gc.appid = d.appid
    LEFT JOIN catalogue_classifications cc ON cc.appid = d.appid
    WHERE coalesce(cc.exclude_from_recommendations, 0) = 0
    ORDER BY d.position ASC, d.appid ASC
  `);

  const freeMultiOnly = guide.filterMode === "free-multiplayer";
  const minPosLikely = freeMultiOnly ? 500 : 2000;
  const minPosBorderline = freeMultiOnly ? 3000 : 15000;
  const freeMultiPool = [];

  for (const row of stmt.iterate()) {
    if (freeMultiOnly && !isFreeMultiplayerRow(row)) continue;
    const res = groupStatus.get(row.group_id);
    if (!res) continue;
    if (res.type === "minimum" || res.type === "likely" || res.type === "tested") {
      likelyCount++;
      if (freeMultiOnly) {
        if (row.header_image && (row.positive ?? 0) >= minPosLikely) {
          freeMultiPool.push({ ...row, verdictType: res.type });
        }
      } else if (picks.length < 18 && row.header_image && (row.positive ?? 0) >= minPosLikely) {
        picks.push({ ...row, verdictType: res.type });
      }
    } else if (res.type === "borderline") {
      worthCount++;
      if (freeMultiOnly) {
        if (row.header_image && (row.positive ?? 0) >= minPosBorderline) {
          freeMultiPool.push({ ...row, verdictType: res.type });
        }
      } else if (
        picks.length < 18 &&
        row.header_image &&
        (row.positive ?? 0) >= minPosBorderline &&
        picks.filter((p) => p.verdictType === "borderline").length < 8
      ) {
        picks.push({ ...row, verdictType: res.type });
      }
    }
  }

  if (freeMultiOnly) {
    freeMultiPool.sort((a, b) => (b.positive ?? 0) - (a.positive ?? 0));
    picks.push(...freeMultiPool.slice(0, 18));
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

  const statLabel1 = freeMultiOnly ? "Playable free multiplayer games" : "Playable &amp; worth-trying Steam games";
  const ctaLabel = freeMultiOnly
    ? `Filter all ${totalPlayable.toLocaleString("en-US")} free multiplayer games &rarr;`
    : `Filter all ${totalPlayable.toLocaleString("en-US")} ${escapeHtml(guide.shortLabel)} games &rarr;`;

  const html = `${renderHead({ title: guide.title, description: guide.metaDescription, canonical, jsonLd })}
<body data-guide-slug="${escapeHtml(guide.slug)}">
${renderHeader()}
  <main class="guide-shell">
    <nav class="guide-breadcrumb" aria-label="Breadcrumb">
      <a href="/">LowSpec</a> <span aria-hidden="true">/</span> <span>${escapeHtml(guide.shortLabel)}</span>
    </nav>

    <section class="guide-hero">
      <h1>${escapeHtml(guide.h1)}</h1>
      <div class="guide-tldr"><strong>Quick answer:</strong> ${escapeHtml(guide.tldr)}</div>
      <p class="guide-summary">${escapeHtml(guide.summary)}</p>
      <div class="guide-stats">
        <div class="guide-stat"><strong>${totalPlayable.toLocaleString("en-US")}</strong><span>${statLabel1}</span></div>
        <div class="guide-stat"><strong>${likelyCount.toLocaleString("en-US")}</strong><span>Likely playable / meets minimum</span></div>
        <div class="guide-stat"><strong>154,152</strong><span>Total Steam titles checked</span></div>
      </div>
      <div class="guide-cta-row">
        <a class="primary" href="${presetUrl}" data-cta="hero_preset" data-preset-gpu="${escapeHtml(guide.profile.gpu)}">${ctaLabel}</a>
        <a class="secondary" href="/#hardware" data-cta="custom_specs">Enter your exact PC specs</a>
      </div>
    </section>

${guide.extraHtml ? `${guide.extraHtml}\n` : ""}    <section class="guide-section">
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
      <h2>Pros &amp; Real-World Limits on ${escapeHtml(guide.shortLabel)}</h2>
      <div class="guide-points">
        <div class="guide-box">
          <h3>What Works Well (Pros)</h3>
          <ul>
            ${guide.strengths.map((s) => `<li>${escapeHtml(s)}</li>`).join("\n            ")}
          </ul>
        </div>
        <div class="guide-box">
          <h3>Watch Out For (Cons &amp; Limits)</h3>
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
      <h2>More Low-Spec Guides</h2>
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

function buildHowToCheckPcSpecs() {
  const slug = "guides/how-to-check-pc-specs";
  const canonical = `${SITE_ORIGIN}/${slug}/`;
  const title = "How to Check Your PC Specs on Windows 10 & 11 (In 10 Seconds) | LowSpec";
  const description = "Fastest way to check your CPU, GPU, and RAM on Windows 10 or 11 using DxDiag or Task Manager — and instantly see which of 154,000+ Steam games your PC can run.";

  const faqs = [
    {
      q: "What is the fastest way to check PC specs on Windows 10 and 11?",
      a: "Press Windows + R, type dxdiag, and press Enter. The System tab shows your exact processor (CPU) and memory (RAM), and the Display tab shows your exact graphics card (GPU).",
    },
    {
      q: "Is DxDiag safe to run?",
      a: "Yes. DxDiag (DirectX Diagnostic Tool) is built directly into Windows by Microsoft — you do not need to download any third-party software or .exe scanner.",
    },
    {
      q: "Why does my laptop show two graphics cards in DxDiag?",
      a: "Many laptops have an integrated GPU (like Intel UHD or AMD Radeon) for battery life plus a dedicated GPU (like NVIDIA GeForce GTX/RTX) for gaming. Check both Display 1 and Display 2 (or Render) tabs — when checking games on LowSpec, pick the faster dedicated GPU.",
    },
    {
      q: "How do I know which Steam games my specs can run?",
      a: "Click 'Save All Information...' inside DxDiag to save DxDiag.txt, then drop that text file into LowSpec's 'Import Windows specs' button. It stays 100% in your browser and filters 154,152 Steam games for your exact hardware.",
    },
  ];

  const jsonLd = [
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "LowSpec", item: `${SITE_ORIGIN}/` },
        { "@type": "ListItem", position: 2, name: "How to Check PC Specs", item: canonical },
      ],
    },
    {
      "@context": "https://schema.org",
      "@type": "HowTo",
      name: "How to Check Your PC Specs on Windows 10 & 11 with DxDiag",
      description: "Find your exact CPU, GPU, and RAM on Windows in 10 seconds with zero downloads.",
      step: [
        { "@type": "HowToStep", name: "Open Run", text: "Press Windows + R on your keyboard." },
        { "@type": "HowToStep", name: "Launch DxDiag", text: "Type dxdiag and press Enter." },
        { "@type": "HowToStep", name: "Read CPU and RAM", text: "Under the System tab, read Processor and Memory." },
        { "@type": "HowToStep", name: "Read GPU", text: "Open the Display tab (and Render tab if present) to read your exact graphics chip name." },
        { "@type": "HowToStep", name: "Optional: Save for LowSpec", text: "Click Save All Information to save DxDiag.txt and drop it into LowSpec to check 154,152 Steam games locally." },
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
      <a href="/">LowSpec</a> <span aria-hidden="true">/</span> <span>How to Check PC Specs</span>
    </nav>

    <section class="guide-hero">
      <h1>How to Check Your PC Specs on Windows 10 &amp; 11</h1>
      <div class="guide-tldr"><strong>Quickest method (10 seconds, zero downloads):</strong> Press <kbd>Windows</kbd> + <kbd>R</kbd>, type <code>dxdiag</code>, and press <kbd>Enter</kbd>. Read your <strong>Processor</strong> and <strong>Memory</strong> on the first tab, then click <strong>Display</strong> to see your exact graphics card.</div>
      <p class="guide-summary">You never need to download a sketchy scanner app just to see what's inside your laptop. Windows already includes three built-in ways to check your specs — and if you want to see which Steam games your PC can actually run, you can drop your <code>DxDiag.txt</code> straight into LowSpec locally in your browser.</p>
      <div class="guide-cta-row">
        <a class="primary" href="/#hardware" data-cta="hero_check_specs">Check which Steam games your PC can run &rarr;</a>
        <a class="secondary" href="/guides/is-can-you-run-it-safe/" data-cta="hero_cyri_safe">Is Can You Run It safe?</a>
      </div>
    </section>

    <section class="guide-section">
      <h2>Method 1: Use DxDiag (Best for Gaming &amp; Auto-Import)</h2>
      <p>DxDiag is Microsoft's built-in DirectX Diagnostic Tool. It shows the exact GPU model name (not just generic "Intel HD Graphics") and DirectX version.</p>
      <ol class="guide-steps">
        <li>Press <kbd>Windows</kbd> + <kbd>R</kbd> on your keyboard to open the Run box.</li>
        <li>Type <code>dxdiag</code> and press <kbd>Enter</kbd>. (If it asks about checking digital signatures, click <strong>Yes</strong>.)</li>
        <li>On the <strong>System</strong> tab, note your <strong>Processor</strong> (e.g. <em>Intel Core i5-8250U</em>) and <strong>Memory</strong> (e.g. <em>8192MB RAM = 8 GB</em>).</li>
        <li>Click the <strong>Display</strong> tab (and <strong>Display 2 / Render</strong> if your laptop has two GPUs) and read the <strong>Name</strong> line (e.g. <em>Intel UHD Graphics 620</em> or <em>NVIDIA GeForce GTX 1050</em>).</li>
        <li><strong>Shortcut:</strong> Click <strong>Save All Information…</strong> to save <code>DxDiag.txt</code>, open <a href="/#hardware">LowSpec</a>, click <strong>Import Windows specs</strong>, and drop the file in. Your specs stay in your browser — nothing is uploaded — and LowSpec instantly checks all 154,152 Steam games.</li>
      </ol>
      <div class="guide-cta-row" style="margin-top: 1.25rem;">
        <a class="primary" href="/#hardware" data-cta="mid_dxdiag_import">Import your DxDiag.txt into LowSpec &rarr;</a>
      </div>
    </section>

    <section class="guide-section">
      <h2>Method 2: Task Manager (Best for Checking RAM Speed &amp; GPU Live)</h2>
      <p>Want to check if your laptop has 1 RAM stick or 2 (dual-channel matters a lot for integrated graphics)?</p>
      <ol class="guide-steps">
        <li>Press <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>Esc</kbd> to open Task Manager.</li>
        <li>Click the <strong>Performance</strong> tab (the graph icon on the left).</li>
        <li>Click <strong>CPU</strong> (top right shows exact model), <strong>Memory</strong> (shows total GB and <em>Slots used: 1 of 2</em> vs <em>2 of 2</em>), and <strong>GPU 0 / GPU 1</strong> (shows exact graphics model and Dedicated vs Shared GPU memory).</li>
      </ol>
    </section>

    <section class="guide-section">
      <h2>Method 3: Windows Settings (Quickest for CPU &amp; RAM Only)</h2>
      <p>Open <strong>Settings &rarr; System &rarr; About</strong>. You'll see <strong>Processor</strong> and <strong>Installed RAM</strong> right away. Note: Settings does <em>not</em> show your graphics card, so use DxDiag or Task Manager for gaming.</p>
    </section>

    <section class="guide-section">
      <h2>What Each Spec Actually Means for Low-Spec Gaming</h2>
      <table class="guide-table">
        <thead>
          <tr><th>Spec</th><th>What to Look For</th><th>Why It Matters on Low-End PCs</th></tr>
        </thead>
        <tbody>
          <tr><td><strong>Graphics (GPU)</strong></td><td>Integrated (Intel HD/UHD/Iris Xe, AMD Vega) vs Dedicated (GTX/RTX/RX)</td><td>Biggest gaming bottleneck. Older Intel HD 4000 lacks Vulkan and caps at OpenGL 4.0.</td></tr>
          <tr><td><strong>System Memory (RAM)</strong></td><td>4 GB, 8 GB, or 16 GB (and 1 stick vs 2 sticks)</td><td>Hard pass/fail limit. Integrated GPUs share your RAM — 2 sticks (dual-channel) boosts FPS noticeably.</td></tr>
          <tr><td><strong>Processor (CPU)</strong></td><td>Core i3/i5/i7 generation (e.g. <strong>8</strong>250U = 8th gen), Ryzen 3/5/7, or Celeron</td><td>Determines core count, clock speed, and required instruction sets (like AVX2 in newer games).</td></tr>
        </tbody>
      </table>
    </section>

    <section class="guide-section guide-faq">
      <h2>Frequently Asked Questions</h2>
      ${faqs.map((f) => `<details><summary>${escapeHtml(f.q)}</summary><p>${escapeHtml(f.a)}</p></details>`).join("\n      ")}
    </section>

    <section class="guide-section">
      <h2>Popular Hardware Game Lists</h2>
      <div class="guide-related">
        ${renderRelatedLinks(slug)}
      </div>
    </section>

    <footer class="site-footer">
      <p>LowSpec is a free, zero-download Steam game compatibility finder for low-spec PCs and laptops.</p>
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

function buildIsCanYouRunItSafe() {
  const slug = "guides/is-can-you-run-it-safe";
  const canonical = `${SITE_ORIGIN}/${slug}/`;
  const title = "Is Can You Run It Safe? (What Detection.exe Actually Does) | LowSpec";
  const description = "Wondering if Can You Run It (System Requirements Lab) and Detection.exe are safe? Honest breakdown of what it scans, why antivirus flags happen, and how to check games with zero downloads.";

  const faqs = [
    {
      q: "Is Can You Run It (System Requirements Lab) a virus?",
      a: "No. System Requirements Lab has operated since 2005 and its Detection.exe tool is not malware — it reads your local Windows hardware details (CPU, GPU, RAM, OS) to compare them against game specs. Still, many users prefer not to download executables from ad-heavy websites.",
    },
    {
      q: "Why does Windows or antivirus sometimes warn about Detection.exe?",
      a: "Because Detection.exe is a standalone executable downloaded from the web that queries Windows system hardware (WMI/DirectX). Browser security filters and strict antivirus tools frequently flag unsigned or hardware-probing .exe downloads as potentially unwanted.",
    },
    {
      q: "Can I delete Detection.exe after using Can You Run It?",
      a: "Yes. Detection.exe does not install a permanent background service — you can delete it straight from your Downloads folder after running it.",
    },
    {
      q: "How do I check if my PC can run a game without downloading anything?",
      a: "Use LowSpec (lowspecgames.com). Pick your CPU, GPU, and RAM directly in your browser — or drop in a standard Windows DxDiag.txt file locally — to check all 154,152 Steam games with zero .exe downloads and zero pop-up ads.",
    },
  ];

  const jsonLd = [
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "LowSpec", item: `${SITE_ORIGIN}/` },
        { "@type": "ListItem", position: 2, name: "Is Can You Run It Safe?", item: canonical },
      ],
    },
    {
      "@context": "https://schema.org",
      "@type": "Article",
      headline: "Is Can You Run It Safe? What Detection.exe Actually Does",
      description,
      url: canonical,
      publisher: { "@type": "Organization", name: "LowSpec", url: `${SITE_ORIGIN}/` },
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
      <a href="/">LowSpec</a> <span aria-hidden="true">/</span> <span>Is Can You Run It Safe?</span>
    </nav>

    <section class="guide-hero">
      <h1>Is "Can You Run It" Safe? (Honest Breakdown)</h1>
      <div class="guide-tldr"><strong>Short answer:</strong> Yes — <strong>Can You Run It</strong> (System Requirements Lab) is a legitimate site that's been around since 2005, and its <code>Detection.exe</code> is not a virus. <strong>However</strong>, you don't actually need to download an <code>.exe</code> file or sit through heavy ads just to check if your laptop can run a Steam game.</div>
      <p class="guide-summary">If you paused when the site prompted you to download <code>Detection.exe</code>, that's completely reasonable. Here is exactly what the file does, what the real downsides are, and how to check 154,152 Steam games without downloading any executable.</p>
      <div class="guide-cta-row">
        <a class="primary" href="/#hardware" data-cta="hero_no_download_check">Check your PC with zero downloads &rarr;</a>
        <a class="secondary" href="/alternatives/can-you-run-it/" data-cta="hero_full_comparison">Full LowSpec vs CYRI comparison</a>
      </div>
    </section>

    <section class="guide-section">
      <h2>What Detection.exe Actually Does</h2>
      <p>Web browsers deliberately block websites from reading your exact CPU model, RAM size, and full GPU specs for privacy reasons. To get around that, System Requirements Lab asks you to download and run <code>Detection.exe</code>, which reads your hardware info from Windows and sends a summary back to their webpage.</p>
      <div class="guide-points">
        <div class="guide-box">
          <h3>What's Fine About It (Pros)</h3>
          <ul>
            <li>Operated by Husdawg / System Requirements Lab since 2005 — not known malware</li>
            <li>Reads hardware specs (CPU, GPU, RAM, OS, disk space), not personal documents</li>
            <li>Does not need to stay installed — you can delete <code>Detection.exe</code> right after</li>
          </ul>
        </div>
        <div class="guide-box">
          <h3>Real Downsides (Cons)</h3>
          <ul>
            <li>Still asks you to download and run an executable from a website</li>
            <li>Ad-heavy interface with misleading "Download" buttons if you don't use an ad blocker</li>
            <li>Checks one game at a time and often mis-flags integrated laptop GPUs on generic VRAM rules</li>
          </ul>
        </div>
      </div>
    </section>

    <section class="guide-section">
      <h2>The Zero-Download Alternative (Built Into Windows + Browser)</h2>
      <p>If you'd rather never run a third-party <code>.exe</code> on your laptop, you have two clean options on <strong>LowSpec</strong>:</p>
      <ol class="guide-steps">
        <li><strong>Type your specs manually (10 seconds):</strong> Pick your CPU, graphics card, and RAM from the searchable picker — no file needed at all.</li>
        <li><strong>Or drop a built-in Windows <code>DxDiag.txt</code> file:</strong> Press <kbd>Windows</kbd> + <kbd>R</kbd>, run <code>dxdiag</code>, click <strong>Save All Information</strong>, and select that plain text file inside LowSpec. It is parsed 100% locally inside your browser (never uploaded) — see our <a href="/guides/how-to-check-pc-specs/">10-second PC specs guide</a>.</li>
      </ol>
      <div class="guide-cta-row" style="margin-top: 1.25rem;">
        <a class="primary" href="/#hardware" data-cta="mid_try_lowspec">Try LowSpec free in your browser &rarr;</a>
        <a class="secondary" href="/games-for/low-end-pc/" data-cta="mid_low_end_games">Browse verified low-end PC games</a>
      </div>
    </section>

    <section class="guide-section guide-faq">
      <h2>Frequently Asked Questions</h2>
      ${faqs.map((f) => `<details><summary>${escapeHtml(f.q)}</summary><p>${escapeHtml(f.a)}</p></details>`).join("\n      ")}
    </section>

    <section class="guide-section">
      <h2>Related Guides</h2>
      <div class="guide-related">
        ${renderRelatedLinks(slug)}
      </div>
    </section>

    <footer class="site-footer">
      <p>LowSpec is an independent, free Steam game finder for low-spec PCs — no .exe downloads, no pop-ups.</p>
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
      <div class="guide-tldr"><strong>Short answer:</strong> If you want to check whether your laptop can run a Steam game — or discover <em>all</em> Steam games your PC can play — without downloading <code>Detection.exe</code>, creating an account, or fighting pop-up ads, <strong>LowSpec</strong> does it directly in your browser across 154,152 Steam games.</div>
      <p class="guide-summary">Not sure whether CYRI's scanner is safe? Read our honest breakdown in <a href="/guides/is-can-you-run-it-safe/">Is Can You Run It Safe?</a> or compare both tools below.</p>
      <div class="guide-cta-row">
        <a class="primary" href="/#hardware" data-cta="hero_try_lowspec">Check your PC in 10 seconds &rarr;</a>
        <a class="secondary" href="/games-for/8gb-ram-laptop/" data-cta="hero_8gb_ram">Browse 8GB RAM laptop games</a>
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
            <li>Filter by Free to Play, Under $5, Under $10, Release Year, or Hidden Gems</li>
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
      <h2>Popular Low-Spec Guides</h2>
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
  results.push(buildHowToCheckPcSpecs());
  results.push(buildIsCanYouRunItSafe());
  results.push(buildCanYouRunItAlternative());
  console.log(JSON.stringify({ generated: results }, null, 2));
} finally {
  db.close();
}
