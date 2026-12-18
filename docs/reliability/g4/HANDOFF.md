# G4 · READY_FOR_INDEPENDENT_REVIEW

2026-12-18 · Frozen candidate `5c55de85c714b169d2b7885645fe1ba0ba9e8049` on local branch `reliability/g4-workflow` (branched from `reliability/g3-discovery` at `27a1bc647709952e89c306c7c95d3a7e1e5e5689`) · [Protocol F](../../RECOMMENDATION_EVALUATION.md) · [Workflow evidence](workflow.json)

**Decision requested** — Review the G4 customer workflow implementation, cross-surface export/copy agreement, mode preservation, explicit broadening, and mobile/desktop verification. Implementer results only. **No independent human usability or comprehension study has been conducted (G0-A01 remains open); scripted browser assertions pass but cannot establish human user understanding.** No push, deployment, expenditure or G5 progression.

## Frozen artefacts and hashes

- **Candidate SHA:** `5c55de85c714b169d2b7885645fe1ba0ba9e8049`
- **Starting base SHA:** `27a1bc647709952e89c306c7c95d3a7e1e5e5689` (`reliability/g3-discovery`)
- **Approved snapshot:** `921589ebd591759d3b42c295` (154,152 games)
- **Bundle SHA-256:** `eeeb7a5144e99a2ad43e6c6f1086605fcc70a0df09cae99436d02ea033264166` (unchanged from G3)
- **Frontend digest:** `7e68c05f45f99d34c8179d1fa8bfc954d6e3b39e8b84ffe86e9b1290afc9ca1a`
- **Workflow evidence (`docs/reliability/g4/workflow.json`, LF) SHA-256:** `042c2d5c8e255a41aa32fa4e459bfa7137c4b0b47d81e28ef85a6c5d8f45347e`
- **Vercel branch guard:** `"reliability/g4-workflow": false` added in [vercel.json](../../../vercel.json).
- **G3 ranking & G2b prediction preservation:** `git diff --exit-code 27a1bc6 5c55de8 -- prototype/performance runtime steam_pipeline web/full-discovery.mjs web/catalogue.mjs web/genre_index.py web/preferences.json` exited 0; `scripts/reliability/g3_coverage.mjs` matched frozen [G3 coverage](../g3/coverage.json) exactly across all 154,152 titles.

## Workflow changes (U1, U2, U3, C001, C002)

1. **U1 · No silent fallback & mode preservation:** [app.mjs](../../../prototype/public/app.mjs) now sends `fallback=0` instead of `fallback=1`. Zero-match compatibility views preserve the selected mode (`best`, `actionable`, etc.), display zero cards, explain the breakdown of other evidence in plain language, and offer explicit opt-in broadening buttons (`Show all N games (all evidence)` and, when on `Recommended` with borderline hits, `Show N Worth trying`). Viewing `all`, `unknown`, `below`, or `estimated` with hardware configured displays a non-recommendation banner so uncertain or incompatible games are never mistaken for recommendations. Genre tile clicks, configured hardware edits, title-search clear, and back navigation (`restoreBrowse` + `pageshow` bfcache sync) preserve compatibility mode.
2. **U2 & C002 · Preference, sort, year and genre presentation:** Added inline quick-sort controls (`Best Match`, `Most Popular`, `Highest Rated`, `Newest`, `Hidden Gems`) synced 1:1 with `#sort` on the collection bar (preserving first-row artwork visibility at 1366×768 per [DESIGN.md](../../../DESIGN.md)), a removable `#active-filters` chip bar, inline release-year validation, a `Recent releases (2020+)` shortcut for C002's separate recent-games workflow, and an instant genre filter inside `More genres` while keeping `Sandbox` visible before menu scroll.
3. **U3 · Cross-surface agreement (cards, detail, Discord copy, CSV, JSON):** Extracted shared pure verdict and reason helpers into [verdict.mjs](../../../prototype/public/verdict.mjs) consumed by cards, detail pages, Discord copy, CSV (`verdict_label` column), and the new paginated `format=json` export (`lowspec-games-export-v1`) in [game-export.mjs](../../../web/game-export.mjs), [worker.mjs](../../../web/worker.mjs) and [exports.mjs](../../../prototype/public/exports.mjs). Added `Export JSON` and `Copy for Discord` beside `Export CSV` on the catalogue page and `Copy for Discord` on the game detail page. Preserves sequential 1,000-row batching, progress, cancellation, snapshot-drift rejection, formula-safe CSV cells, <=2,000-character Discord formatting, and zero private publisher text leakage.
4. **Explanations, visual fidelity & mobile hardware import parity:** Updated `#method` ("How it works") in [index.html](../../../prototype/public/index.html) to document every verdict label displayed in the UI; aligned `.evidence-badge.estimated` to Rose (`--negative`) per [DESIGN.md](../../../DESIGN.md); added plain-language messages in [evidence.mjs](../../../prototype/public/evidence.mjs) for all G2a/G2b evidence codes (instruction sets, Shader Model, OpenGL, Vulkan, legacy DirectX, CPU family, unparsed clauses). Fixed game-page DxDiag import parity in [game.mjs](../../../prototype/public/game.mjs) (resolved model labels on multi-GPU buttons, missing-adapter handling, Iris Xe hint, inline submit validation) and fixed a real mobile UX bug in [app.mjs](../../../prototype/public/app.mjs) and [game.mjs](../../../prototype/public/game.mjs) where choosing a recognised dual-GPU button refocused `#gpu` and reopened its listbox directly over the `Find games` submit button on 390px viewports.

## Verification summary (G0 vs G4)

| Workflow dimension | G0 baseline (`f30bf5a`) | G4 candidate (`5c55de8`) |
|---|---|---|
| Zero-match compatibility view | Silent fallback to `all`; mixes unknowns/incompatibilities into results | Mode preserved; 0 cards; clear empty state + explicit broadening button |
| Unrecognised GPU + Sandbox (`Best`) | 0/1,764 → silently switched to 1,764 `all` results | `best` preserved, 0 cards shown; explicit button broadens to 1,764 with notice |
| Multi-preference, year, quick-sort & chips | Single genre only; no year/sort/preference controls | 15 graded preferences, year bounds + validation, 5 quick-sorts, removable chips |
| Exports & Discord sharing | CSV only; no JSON export or Discord copy | CSV + paginated JSON + Discord copy (catalogue & detail), verified identical across pages |
| Scripted desktop + laptop + mobile flows | C001 browser replay only | 27/27 checks pass across 1440×900, 1366×768 (`firstRowVisible: true`), 390×844 |
| Independent human comprehension (G0-A01) | Unmeasured | Unmeasured (open; scripted pass cannot substitute for human observation) |

### Separate customer workflow records

- **C001 (`AMD Ryzen 5 9600X`, `AMD Radeon Graphics 128SP`, `32 GiB`, `Sandbox`, `From 2020`, `Prefer: RPG, Exploration, Loot, Crafting`, `Best Match`):** 142 matches in `Best matches` (27 recommended, 115 worth trying, 0 unknown or failed). Top 5: *Star Valor* (833360, Worth trying), *Ruins of Majika* (1902640, Worth trying), *Necesse* (1169040, Worth trying), *Tinkerlands* (2617700, Worth trying), *Scraplers* (1500760, Likely playable). All six C001 probes retain their exact G2b verdicts (Terraria, Stardew Valley, Necesse = Worth trying; Moonring, Caves of Qud = Compatibility uncertain; Core Keeper = Below estimated requirements).
- **C002 (`Intel Core i5-8265U`, `Intel UHD Graphics 620`, `16 GiB`, `Best matches`):** Quick-sort and `Recent releases (2020+)` match frozen G3 totals and top-5 AppIDs identically across all three viewports — `popular`: 18,638 (`[105600, 431960, 413150, 227300, 322330]`), `rated`: 18,638 (`[2070550, 1089980, 620, 1118200, 413150]`), `gems`: 18,638 (`[1668190, 2857730, 2781210, 2769210, 2736480]`), `recent2020`: 11,721 (`[2698140, 3788110, 3911720, 4359360, 1802240]`).

## Test results and explicit expectation revisions

- **`npm run prepare:release`** (Windows, Node 24.24.0, Python 3.13.1): **64/64 Python**, **87/87 Node**, **28/28 Playwright E2E** (desktop + mobile), **5/6 parity** passed (`1 skipped`: intentional viewport-independent mobile API duplicate in [release.spec.mjs](../../../prototype/parity/release.spec.mjs#L24)).
- **Explicitly revised obsolete E2E expectations:** Two tests in [discovery.spec.mjs](../../../prototype/e2e/discovery.spec.mjs) (`typed hardware can browse with the available checks` and `a shortlist with no recommendations...`) previously expected the G0 silent fallback (`fallback=1` automatically switching `view` to `all` and displaying cards). Both were revised explicitly to assert mode preservation (`0` cards shown on zero-match recommendations) followed by explicit click-to-broaden.
- **G4 workflow harness ([g4.mjs](../../../scripts/reliability/g4.mjs)):** 27/27 checks passed across Desktop 1440×900, Laptop 1366×768, and Mobile Pixel 7 390×844 (0 horizontal overflows, 0 failures of critical scripted flows).

## Open issues and limits

- **G0-A01 / human workflow comprehension:** Independent human observation of useful-task completion, verdict comprehension and filter clarity remains open. Scripted browser assertions verify mechanical correctness and visual/accessibility invariants only.
- **Prior open items preserved intact:** G1b and G2a/G2b empirical holdouts remain closed; C002 gameplay calibration, Steam non-game software in popular results, G2a's [1,484-title historical rebuild discrepancy](../g2a/history.json), and G5A/G5B integration & live verification remain open.

## Reproduction

Run locally on Windows with Node 24.24.0, Python 3.13.1, and local Chrome/Playwright from the frozen checkout:

```sh
git rev-parse HEAD
git diff --exit-code 27a1bc647709952e89c306c7c95d3a7e1e5e5689 5c55de85c714b169d2b7885645fe1ba0ba9e8049 -- prototype/performance runtime steam_pipeline web/full-discovery.mjs web/catalogue.mjs web/genre_index.py web/preferences.json
npm run prepare:release
node --experimental-sqlite scripts/reliability/g4.mjs --check
node --experimental-sqlite scripts/reliability/g3_coverage.mjs
```

## Independent audit corrections (`6905a5003be08b808cb006bc0a3829be5446467e`)

The independent audit of `5c55de8` identified two bounded defects:
1. `showCollection()` in [app.mjs](../../../prototype/public/app.mjs) fell back to `"Game recommendations"` for `unknown`, `below`, and `estimated` views. Corrected with explicit mode-specific headings (`Uncertain or unassessed` / `Compatibility unknown`, `Known incompatibilities` / `Below stated minimum`, `Below estimated requirements`).
2. `viewBeforeTitle` was not saved in `browse-return` session storage or restored by `restoreBrowse()`. Corrected by saving `viewBeforeTitle` in `lowspec-browse-return` and active-title `lowspec-title-return` session storage and restoring it in `restoreBrowse()` across navigation and full page reload.

- **Corrected frontend digest:** `179ecb0ae56bf6c60406d6442ba686cb393facaca1e7e28db207c4d445f4ef44`
- **Updated [workflow.json](workflow.json) (LF) SHA-256:** `67ee738bb6d6caa637bd48acf8ba09cf724aad5c85eb14bc23a6783a49222988`
- **Verified regressions:** Desktop and mobile regressions passed in [discovery.spec.mjs](../../../prototype/e2e/discovery.spec.mjs), [release.spec.mjs](../../../prototype/parity/release.spec.mjs), and all 3 viewports of [g4.mjs](../../../scripts/reliability/g4.mjs). G3 ranking and G2b predictions remain unchanged.
