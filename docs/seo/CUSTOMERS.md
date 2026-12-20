# LowSpec — Customer Profile, SEO Strategy & Writing Rules

**Domain:** https://lowspecgames.com  
**Analytics:** Google Analytics 4 (`G-H0CN3KZSPQ`, linked to Google Search Console `sc-domain:lowspecgames.com`)  
**Core Conversion Events:** `specs_submitted` → `game_opened` → `steam_clicked` (plus `dxdiag_imported`, `export_used`, `landing_cta_clicked`)

---

## 1. Who Our Customers Are (ICP)

LowSpec is **NOT** for hardcore PC builders with RTX 4080 rigs or synthetic-benchmark enthusiasts. Our real users are:

1. **Students & Everyday Laptop Gamers (Largest Segment)**
   - **Hardware:** Thin-and-light work/school laptops with integrated graphics — especially **Intel UHD 620 / 630**, **Intel Iris Xe (80 EU / 96 EU)**, **Intel HD 4000 / 520 / 5500**, **AMD Radeon Vega 8 / Radeon Graphics**, **Intel N100**, and **4 GB – 16 GB RAM**.
   - **Pain:** They want great Steam games to play tonight without wasting money on a game that runs at 9 FPS or crashes on launch — and without downloading sketchy `.exe` system scanners full of pop-up ads.
   - **What they search:** `"best games for intel uhd 620"`, `"best steam games for 4gb ram laptop"`, `"can my laptop run gta 5"`, `"low end pc games without graphics card"`.

2. **Budget / Older Desktop Gamers**
   - **Hardware:** Older office towers or entry GPUs — **GT 710**, **GT 1030**, **GTX 750 Ti**, **GTX 1050**, **RX 550**, 2nd–6th gen Intel Core i3/i5 CPUs.
   - **Pain:** Modern "best PC games" lists ignore older DirectX/OpenGL/Vulkan limits and 2 GB VRAM ceilings.
   - **What they search:** `"games that run on gt 1030"`, `"best games for intel hd 4000"`, `"can you run it alternative without download"`.

3. **Low-Spec Content Creators & Community Helpers**
   - **Examples:** Small-to-mid YouTube benchmarkers (e.g. Lowest-end gaming and similar 1K–25K sub iGPU testers) and `r/lowendgaming` community members.
   - **Value:** They verify real-world 720p Low playability, link to LowSpec in descriptions/replies, and want a clean, ad-free, trustworthy tool they aren't embarrassed to recommend.

---

## 2. Editorial & Anti-Slop Writing Rules

Every SEO page on `lowspecgames.com` must pass these rules before shipping:

- **Answer first:** Always open with a tight, scannable top summary (2–4 sentences + 1-click preset button into the live tool). No 300-word "In today's fast-paced gaming world..." intros.
- **Short sentences, plain English, zero fluff:** Write like a knowledgeable friend helping someone with an old laptop, not a corporate blog or AI essay.
- **Real data only:** Every game listed must come from LowSpec's actual verified catalogue (`web/releases/catalogue.sqlite`) and match its live verdict on that exact hardware. Never fabricate FPS numbers, pretend estimated verdicts are measured tests, or recommend confirmed DLCs/utilities.
- **Be honest about limits:** Explicitly explain real hardware constraints (e.g. Intel HD 4000 lacks Windows Vulkan and caps at OpenGL 4.0; integrated GPUs share system RAM so dual-channel memory matters; publisher Steam specs can still be conservative or incomplete).
- **Strong internal linking:** Every guide links to individual `/game/:appid` pages, sibling hardware guides, and a pre-filled 1-click button into `https://lowspecgames.com/?cpu=...&gpu=...&ram=...`.

---

## 3. Prioritized Keyword Backlog (Wave 1 → Wave 3)

### Wave 1 — Shipped (Core High-Intent Hubs)
1. `/games-for/intel-uhd-620/` — *"best games for intel uhd 620"*, *"intel uhd 620 playable steam games"*
2. `/games-for/intel-iris-xe/` — *"best games for intel iris xe"*, *"what games can intel iris xe run"*
3. `/games-for/intel-hd-4000/` — *"best games for intel hd 4000"*, *"intel hd 4000 steam games"*
4. `/games-for/amd-radeon-vega-8/` — *"best games for ryzen 5 vega 8"*, *"radeon vega 8 laptop games"*
5. `/games-for/4gb-ram-laptop/` — *"best steam games for 4gb ram laptop"*, *"low spec 4gb ram pc games"*
6. `/alternatives/can-you-run-it/` — *"can you run it alternative"*, *"check if my pc can run a game without downloading"*

### Wave 2 — Next Expansion (After First Search Console Data)
- `/games-for/8gb-ram-laptop/` — *"best games for 8gb ram no graphics card"*
- `/games-for/intel-uhd-graphics/` — *"best games for intel uhd graphics laptop"* (10th/11th/12th/13th gen UHD)
- `/games-for/intel-n100/` — *"best games for intel n100 mini pc"*
- `/games-for/gt-1030/` — *"best games for gt 1030"*
- `/games-for/free-low-spec-steam-games/` — *"best free low spec steam games"*
- Top `"Can [GPU] run [Mega-Hit Game]?"` guides driven by Search Console queries (*GTA V*, *Stardew Valley*, *Terraria*, *Hollow Knight*, *Civilization VI*, *Skyrim*, *Minecraft-like / Valheim*, *CS2*).

### Weekly SEO Loop (Research → Write → Audit → Improve)
1. **Audit (weekly):** Check Google Search Console impressions, clicks, CTR, and average position + GA4 conversion rates (`landing_cta_clicked`, `specs_submitted`, `steam_clicked`) by landing page.
2. **Improve:** Prioritize pages sitting at positions 5–30 or high impressions / low CTR — sharpen titles, refresh game picks, add real tested creator notes (when permitted), and expand FAQs to answer actual Search Console queries.
3. **Expand:** Ship 1–2 new high-intent pages per week targeting validated queries rather than guessing.
