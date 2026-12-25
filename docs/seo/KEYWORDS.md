# LowSpec — DataForSEO Keyword Research & Page Roadmap

**Research date:** 2026-12-19  
**Source:** DataForSEO Labs API (`location: United States 2840`, `language: en`) — global volume is typically 3–5× US volume for low-spec PC gaming queries.  
**API spend:** \$0.3007 total (initial + targeted batches) · **Remaining free credit:** \$0.6273

---

## 1. Key Takeaways From Real Search Data

1. **Competitor vulnerability #1 — "How to check PC specs" (`systemrequirementslab.com/my-computer-details`):**
   - `how to check pc specs` has **5,400 US searches/mo at KD 13**, and `what are my pc specs` has **720/mo at KD 15**.
   - LowSpec already has **one-click `DxDiag.txt` import** locally in the browser (no `.exe` download). A crisp guide explaining `Win + R → dxdiag` that leads straight into LowSpec's DxDiag dropzone is our single highest-volume, lowest-difficulty conversion funnel.
2. **Competitor vulnerability #2 — "Is Can You Run It safe?" (High purchase/tool-switch intent):**
   - `is can you run it safe` and `can you run it is it safe` pull **590 US searches/mo each at KD 10–15**.
   - Users searching this are *literally hesitating to download `detection.exe`*. An honest, non-fearmongering explanation of what `detection.exe` does + an instant browser-based alternative converts straight to `specs_submitted`.
3. **8 GB RAM beats 4 GB RAM by 18× in search demand:**
   - `8gb ram games` = **720 US searches/mo, KD 0** (vs. `4gb ram games` = 40/mo, KD 0).
4. **"What games can my PC / laptop run?" is our core homepage/tool head-term cluster:**
   - `can my laptop run games` (720/mo, KD 16), `what games can my pc run` (720/mo, KD 20), `games that my laptop can run` (720/mo, KD 17), `what games can my laptop run` (210/mo, KD 22).
   - Updating our homepage `<title>` / meta / H1 copy to naturally answer **"What games can my PC or laptop run?"** aligns directly with this cluster.
5. **"Low end PC games" & "Free multiplayer Steam games for low end PC" are wide open (KD 0–11):**
   - `low end pc games` (320/mo, KD 11), `best games for low end pc` (210/mo, KD 7), `low spec pc games` (210/mo, KD 0), `free multiplayer games on steam for low end pc` (90/mo, KD 2).
6. **Hardware phrasing matters:**
   - Users search **`games for intel hd graphics`** (70/mo, KD 0), **`games for intel graphics`** (70/mo, KD 0), **`games for intel hd graphics 620`** (50/mo, KD 0), and **`games for intel celeron`** (20/mo, KD 0) more often than narrower SKU-only phrasing.

---

## 2. Prioritized Wave 2 Page Queue (Ranked by Opportunity)

| Priority | Planned URL | Primary Keyword | US Vol/mo | KD | Secondary Keywords Covered | LowSpec Conversion Angle |
|---:|---|---|---:|---:|---|---|
| **1** | `/guides/how-to-check-pc-specs/` | `how to check pc specs` | **5,400** | **13** | `what are my pc specs` (720, KD 15), `check my pc specs` (320, KD 24), `spec checker` (1,000, KD 26) | `Win+R → dxdiag` walkthrough → drop `DxDiag.txt` directly into LowSpec |
| **2** | `/guides/is-can-you-run-it-safe/` | `is can you run it safe` | **590** | **10** | `can you run it is it safe` (590, KD 15), `can you run it without download`, `can you run it alternative` | Honest breakdown of `detection.exe` → zero-download check on LowSpec |
| **3** | `/games-for/8gb-ram-laptop/` | `8gb ram games` | **720** | **0** | `best games for 8gb ram laptop`, `games for integrated graphics` (50, KD 0) | Real verified catalogue list + 1-click 8 GB RAM / UHD 620 preset |
| **4** | `/games-for/low-end-pc/` | `low end pc games` | **320** | **11** | `best games for low end pc` (210, KD 7), `low spec pc games` (210, KD 0), `best low spec pc games` (110, KD 9), `potato pc games` (90, KD 0) | Flagship directory of verified low-spec Steam games across hardware tiers |
| **5** | `/games-for/free-multiplayer-low-end-pc/` | `free multiplayer games on steam for low end pc` | **90** | **2** | `best free games for low end pc`, `free low spec steam games` | Live catalogue filter: Free (`$0`) + Multiplayer/Co-op + playable on low-end iGPUs |
| **6** | `/games-for/intel-hd-graphics/` | `games for intel hd graphics` | **70** | **0** | `games for intel graphics` (70, KD 0), `games for intel hd graphics 620` (50, KD 0), `games for intel celeron` (20, KD 0) | Hub covering Intel HD 4000 / 4600 / 520 / 620 + Celeron integrated graphics |
| **7** | Homepage SEO refresh (`/`) | `what games can my pc run` / `can my laptop run games` | **720+720** | **16–20** | `games that my laptop can run` (720, KD 17), `what games can my laptop run` (210, KD 22) | Sharpen `<title>`, meta description, and concise FAQ/helper copy without cluttering the app |

---

## 3. High-Volume Competitor Game Benchmarks (Wave 3 Reference)

Top single-game queries where `systemrequirementslab.com` and `pcgamebenchmark.com` pull large organic traffic (US monthly volume):

- `can you run it gta v` / `can you run it gta 5` — **480/mo, KD 16–18** (already have `/game/271590`)
- `can my laptop run minecraft` — **110/mo, KD 10** (non-Steam; good guide candidate if we expand beyond Steam)
- `baldur's gate 3 pc` — **12,100/mo, KD 10** (Steam `/game/1086940`)
- `fallout new vegas pc` — **12,100/mo, KD 18** (Steam `/game/22380` — huge low-spec classic!)
- `subnautica pc` — **8,100/mo, KD 21** (Steam `/game/264710`)
- `red dead redemption pc` — **5,400/mo, KD 23** (Steam `/game/2668510`)
- `can i run arc raiders` — **210/mo, KD 0** (Steam new release)
- `can my pc run crimson desert` — **210/mo, KD 2** (Steam new release)

**Takeaway for `/game/:appid` SSR pages:** Our SSR `<title>` and meta descriptions for Steam games already serve `2,000` top titles in `sitemap.xml`. Adding a concise `"Can my PC/laptop run [Game]?"` phrasing to `/game/:appid` titles/descriptions can capture low-KD game-specific queries automatically across all 154,152 titles.

---

## 4. Shipped Waves (Live on `lowspecgames.com`)

### Wave 1
- `/games-for/intel-uhd-620/`
- `/games-for/intel-iris-xe/`
- `/games-for/intel-hd-4000/`
- `/games-for/amd-radeon-vega-8/`
- `/games-for/4gb-ram-laptop/`
- `/alternatives/can-you-run-it/`

### Wave 2
- `/guides/how-to-check-pc-specs/` (`how to check pc specs`, 5,400/mo KD 13)
- `/guides/is-can-you-run-it-safe/` (`is can you run it safe`, 590/mo KD 10)
- `/games-for/8gb-ram-laptop/` (`8gb ram games`, 720/mo KD 0)
- `/games-for/low-end-pc/` (`low end pc games`, 320/mo KD 11; `steam games for low end pc`, 70/mo KD 0)
- `/games-for/free-multiplayer-low-end-pc/` (`free multiplayer games on steam for low end pc`, 90/mo KD 2)
- `/games-for/intel-hd-graphics/` (`games for intel hd graphics`, 70/mo KD 0)

### Wave 3 (2026-12-25 — DataForSEO batch \$0.0157, remaining balance ~\$0.61)
- `/games-for/integrated-graphics/` (`games for integrated graphics`, 50/mo KD 0; `games without graphics card`, 10/mo KD 0)
- `/games-for/gtx-750-ti/` (`gtx 750 ti games`, 50/mo KD 4)
- `/games-for/gt-1030/` (`gt 1030 games`, 20/mo KD 7)
- `/games-for/intel-n100/` (`intel n100 gaming`, 20/mo KD 1)
- `/guides/can-intel-uhd-620-run-gta-5/` (`can my pc run gta 5`, 320/mo; `can my laptop run gta 5`, 50/mo; `can you run it gta v`, 480/mo — backed by `Lowest-end gaming`'s real UHD 620 gameplay proof)

### Wave 4 Backlog (Verified KD 0–7 on 2026-12-25)
- `/games-for/gtx-1050-ti/` (`gtx 1050 ti games`, 30/mo KD 0)
- `/games-for/gtx-1650/` (`gtx 1650 games`, 30/mo KD 0)
- `/guides/can-my-laptop-run-skyrim/` (`can my laptop run skyrim`, 30/mo KD 0)
- `/guides/can-my-laptop-run-sims-4/` (`can my laptop run sims 4`, 30/mo KD 7)
- `/games-for/open-world-low-end-pc/` (`open world games for low end pc`, 20/mo KD 1)
