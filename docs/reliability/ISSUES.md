# Reliability issues and customer failures

Intake and G0 retest at `13984c39a024fa756dcd559a1f8a3b920aa7ba94`, snapshot `921589ebd591759d3b42c295`. P0 blocks a core workflow or defensible sign-off. P1 materially affects correctness or usefulness. P2 limits diagnosis or scope. All product items remain open. Gates indicate proposed responsibility, without implementation permission.

## Sanitised customer register

**C001 · P0 · development regression · open · production fix unverified.** Ryzen 5 9600X, Radeon Graphics 128SP integrated, 32 GB DDR5. The customer wanted Sandbox, RPG, exploration, looting and item collection, favoured Baldur's Gate 3 and preferred relatively modern games. The supplied observation was predominantly uncertain, poorly matched results with Sandbox unavailable. No original response, screenshots, date-specific build, exact filters or ordered list were supplied or found in repository records. Preserve that account separately from the [frozen reconstruction](evidence/discovery.json).

Expected behaviour is a useful set of defensibly assessed games matching the combined intent, or a clear empty state with optional access to broader evidence. The six probes below have no prescribed verdict or required position. Run `node --experimental-sqlite scripts/reliability/discovery.mjs --check` and `--browser`. Inputs use 32 GiB and the modern Windows runtime flag. DDR generation and channel count cannot be entered. Repeated genre arguments retain the first. The observed workflow cannot be represented exactly.

Both specific IDs resolve without performance references. The CPU has clock and core data but no instruction-set evidence. The GPU has no established capacity, memory type, API or feature level in this profile. Generic Radeon remains unresolved. The unfiltered Best view qualifies **0/154,152**, with 154,038 unknown and 114 known shortfalls. Sandbox qualifies **0/1,764**, RPG **0/27,107**. Fallback returns every filtered title, including 2 and 33 shortfalls respectively. All six AppIDs are present, searchable with identical detail assessments, sourced from Steam Full Market Windows minima, RAM checks pass, and none has a measured match. Each is **uncertain**. The same zero-positive failure affects the N100 panel case. No inference of real playability follows.

| Probe and snapshot year | Parsed evidence and decisive gap | Preference signals recorded in snapshot | Reviews, positive share | Sandbox / RPG fallback rank |
|---|---|---|---|---|
| Terraria · 2011 | 2 GHz, 2.5 GiB. Runtime inferred, 128 MiB and shader 2 unresolved | Sandbox #2, exploration #10, crafting #8 | 1,409,473 · 97% | 8 / 69 |
| Stardew Valley · 2016 | 2 GHz, 2 GiB. Runtime passes, 256 MiB and shader 3 unresolved | RPG #5, crafting #9. Sandbox #10 is too weak for membership | 886,195 · 98% | outside / 57 |
| Necesse · 2025 | 2 or 4 cores with unparsed terms, 4 GiB. GT 440 or HD 6570 with 1 GiB, extra condition and no GPU comparison | Open World #3, Sandbox #4, exploration #15 | 17,071 · 94% | 1,611 / 22,010 |
| Moonring · 2023 | 4 GiB alone, CPU and GPU absent from parsed minimum | RPG collection, no corresponding Sandbox tag or recorded overlap with the favourite | 0 · undefined | outside / 14,910 |
| Caves of Qud · 2024 | 1 GHz branch passes, partially parsed SSE2 alternative, 4 GiB. GPU unresolved | Open World #3, CRPG #16, choices and turn-based combat overlap, no Sandbox tag | 10,410 · 95% | outside / 100 |
| Core Keeper · 2024 | Ryzen 3 1200 or i5-2300, HD 5850 or GTX 460, 8 GiB. Both comparisons unavailable | Sandbox #4, exploration #8, crafting #7 | 54,979 · 93% | 447 / 5,196 |

Ranks are one-based among all evidence. The six titles only surface there in these collection searches. A missing tag cannot rule out a mechanic. Year, favourite similarity and loot have no direct ranking contribution. Within the unknown grade, evidence penalties precede smoothed sentiment, review count and AppID. For Necesse, 21,982 RPG results lead on the hardware code and 27 on catalogue position. The trace gives this breakdown, normalised constraints, component reasons, favourite overlap and full first pages for every probe. No customer diagnosis establishes that a specific game should have been recommended.

## Register by proposed gate

| ID · priority | Finding and status | Evidence and next check |
|---|---|---|
| H1 · P0 · G1 | Confirmed identity and model gaps. 1,553/2,618 CPU and 608/1,353 GPU identities lack matching references. | [Intersections and family breakdown](evidence/hardware.json). Of the missing CPUs, 1,159 lack architecture, 147 max and 4 base clock after architecture, 243 lack supplements. Only 566/1,159 have both clocks. Inspect Zen 5, missing threads and all overlapping gaps before admission. |
| H2 · P1 · G1 | Confirmed transformation and input limits. Of the 608 GPUs, 86 have supplements, 522 lack them. | [Raw joins](evidence/hardware-ingestion.json) and [importer](../../prototype/performance/import_catalogue.py). Check RDNA 2.0/3.0, GCN 4.0, Xe-HPG and Alchemist against [builder](../../prototype/performance/build.py). Shared-memory exclusions and dedicated-field checks exist. Zero of 137 matching Video Card Review IDs had explicit shared labels, so the direct effect is unproven. Preserve a reason per device. |
| H3 · P0 · G1 | Confirmed incomplete links and host evidence. 436/1,039 graphics strings lack an identity link. Some may be inapplicable. Only 6/621 selector links have host-specific overrides. | [Host controls](evidence/hardware.json). C001's source says generic graphics with two CUs. Verify host and adapter independently. Recheck generic Intel/AMD, hybrid, mobile and memory variants through [API](../../web/catalogue.mjs) and [import UI](../../prototype/public/hardware-ui.mjs). |
| H4 · P1 · G1 | Confirmed CPU point outside scenario range on 56/57,174 distinct ordered same-architecture, same-mobile-flag pairs. All 56 in 5,282 Golden Cove pairs. | [Model](../../prototype/performance/model.mjs#L62) narrows bounds with actual performance cores divided by required total cores. Inspect this asymmetry and clock assumptions. i5-12450H vs i7-1255U has central 1.40177 above 1.17647. Verdict impact unknown. |
| H5 · P2 · G1 | Confirmed ambiguous aliases and sparse calibration. Six of 1,399 GPU alias rows do not round-trip. 506/1,072 CPU estimates are extrapolated and 316 have no architecture anchors. | [Resolver and integrity results](evidence/hardware.json). Test deliberate deferral on collisions and generalisation beyond known anchors. Avoid unsupported certainty. |
| R1 · P1 · G2 | Confirmed first-source selection. Impact on semantic correctness remains unknown. | [Ingest](../../steam_pipeline/ingest.py#L104), [source replay](evidence/sources.json). 30,275/126,572 have another source. 391/30,275 add a labelled value missing in the primary row. Check recency, conflicts, scope and unlabelled clauses. |
| R2 · P1 · G2 | Confirmed incomplete evidence. Parsing accuracy and mandatory scope remain unmeasured independently. | [Catalogue](evidence/matrix.json). 27,580/154,152 lack minima. Of 126,572 with minima, 80,512 have three non-null fields, 1,297 memory flags and 2,718 extra-condition flags. Audit alternatives, API vs runtime, instructions, RAM and dedicated graphics conditions with independent examples. |
| C1 · P0 · G2 | Confirmed weak exposed gameplay recall and false positives. Contradictory outcomes share selectable inputs. | [Gameplay](evidence/gameplay.json) and [comparison](DECISIONS.md). Test resolution, power and settings sensitivity. Preserve uncertainty, mandatory checks and partial evidence. |
| C2 · P1 · G2 | Confirmed optimistic measurement selection risk. The exporter retains the fastest eligible run per AppID, CPU, GPU and RAM. Two of three groups cross 30 FPS. | [Export](../../web/export_catalogue.py#L144), [aggregates](evidence/sources.json). Reconcile settings and check measured overrides against applicable constraints. No such match on the 13 cases. |
| D1 · P1 · G3 | Confirmed grade and rank before catalogue position. Popularity mostly affects ties and smoothing. Relevance impact unjudged. | [SQL](../../web/full-discovery.mjs#L78), [comparison](evidence/baseline.json). Judge both tiers and varied popularity bands blind. |
| D2 · P1 · G3 | Confirmed single genre and binary matching. No combination, year preference, favourite matching or requested sort modes. | [Classifier](../../web/genre_index.py#L89) computes weights but persists membership masks for retrieval. Compare original intent with supported filters and verify all pages. |
| U1 · P0 · G4 | Confirmed automatic view change with a visible notice. Perceived personalisation is a user risk. | [Client](../../prototype/public/app.mjs#L319), [API](../../web/full-discovery.mjs#L67), [browser evidence](evidence/runs.json). Test preservation, explicit broadening and comprehension. |
| U2 · P1 · G4 | Reported missing Sandbox control, cause **unresolved**. | Live options returned 1,764 members. Both local widths showed it before menu scroll under More genres. Check the actual release, device, search path, loading failures and discoverability on recurrence. |
| U3 · P2 · G4 | Confirmed workflow gaps for copying, JSON export and preference controls. | [Worker](../../web/worker.mjs) and [current CSV](../csv-exports.md). Preserve existing downloads and page context. Review with actual customers. |
| E1 · P0 · G2–G5 | Insufficient independent gameplay, parser, relevance and human workflow labels. | [Protocol](../RECOMMENDATION_EVALUATION.md). No sealed cases at intake. Obtain permissioned outcomes and blind judgements before claiming improvement. |
| E2 · P1 · G5 | Confirmed release gap. No mandatory independent quality check. A Puzzle parity assertion encodes historical order. | [Release](../../scripts/prepare-release.mjs), [assertion](../../prototype/parity/release.spec.mjs#L77). Preserve results before changing expectations. Check cold latency variability under controlled load. |
| E3 · P2 · G5 | Read-only production has no feedback writer. | [Deployment boundary](../deployment.md). Continue owner-relayed anonymous cases. No new service or spend authorised. |

## G1a follow-up · 2026-12-15

**C002 · P0 · G0-A04 · development regression · open.** Owner-relayed, original release unknown. Intel Core i5-8265U, UHD 620, 16 GB dual-channel DDR4, Windows 11 64-bit. The customer reported smooth play in Outlast and Outlast 2 and uncertainty from LowSpec. They needed an assessment of The Outlast Trials. No gameplay outcome for Trials or measured frame rates, versions or settings were supplied. Retain the anonymous configuration and qualitative outcomes only.

The [replay](g1a/customer-c002.json) returns uncertainty for all three despite adequate RAM and existing CPU/GPU comparisons. Outlast and Trials have unresolved graphics alternatives. Outlast 2 has only a runtime capability pass with an incomplete GPU comparison. CPU estimates are borderline on the latter two titles. No exact measurement matches. The 128 MB reported dedicated and up to 8 GB shared are distinct from installed VRAM. The form cannot represent the channel layout. [Host evidence](../../prototype/performance/host-evidence.json) records the inferred adapter association separately. This is another low-end assessment gap with a different immediate cause from C001.

**C002 follow-up · 2026-12-15 · qualitative and unverified.** The same customer cited Batman Arkham, Crysis, Red Dead Redemption, Need for Speed and Dishonored 2 in questioning whether publisher minima correspond to real playability. Exact editions, per-title outcomes, builds, settings and measurements were not provided. Assign threshold interpretation to G2b. Do not infer passes, failures, frame rates or AppIDs from these names. Preserve the separate mandatory-constraint checks.

G2a should examine the alternatives. G2b should assess compatibility and whether measured or defensible **720p Low** ranges are feasible for these configurations and builds. Leave unsupported estimates unknown. G3 owns popularity, rating and a separate recent-games list. G4 owns presentation. No fix or production verification yet.

| Finding | G1a implementer status | Outstanding review |
|---|---|---|
| G0-A01 · E1 | [Custody plan and blank forms](g1a/independent-evaluation.md) ready | Open. No independent labels. Required before relevant later quality claims. |
| G0-A02 | Additional nominations checked against pinned eligible sets and hard filters, with [tests](../../tests/test_g0_relevance.py) | Verify ineligible additions fail before scoring. Preserve 391 original pairs. |
| G0-A03 | [13 exposed cases](g1a/gameplay-cases.json), five policies with stable IDs and paired comparison | Verify case linkage, losses and rights. Keep separate from sealed evaluation. |
| H1–H3 | [Recovery ledger](g1a/exclusions.jsonl) and [counts](g1a/hardware-summary.json) ready | All excluded IDs still lack a comparative reference. Check platform evidence before any G1b admission. |
| H4–H5 | [Regression](../../tests/g1a-hardware.test.mjs) pins identical 56 failures and existing alias collisions | Open. Repair bounds and review identification in G1b only after authorisation. |

## G1b follow-up · 2026-12-15

- **H1–H3 and H5 · partial.** [Numerical coverage](g1b/hardware.json) increased by 77 CPU and 48 GPU IDs. Two GPU estimates require exact hosts. There are still 1,476 CPU and 560 GPU identities without references. Six legacy GPU aliases remain ambiguous. Manual input now requires an explicit choice for a bare desktop/laptop name. Multiple adapters remain separate, including unknown devices. Empirical identification and comparative accuracy remain open.
- **H4 · corrected in candidate.** [Original 56](g1b/benchmarks.json) and [full sweeps](g1b/ranges.json) now have zero invalid ranges. [Panel](g1b/panel.json) records six xe16 shortfalls that became uncertain and 14 L7 borderline positives that became uncertain. Review both groups before accepting the trade-off.
- **C001 · partial.** [Reconstruction](g1b/C001.json) has 15,331 Best results including 3,399 actionable. Terraria, Stardew Valley and Necesse are borderline. Moonring and Caves of Qud remain uncertain. Core Keeper has an estimated shortfall. Customer usefulness and production behaviour are unverified.
- **C002 · open.** [Replay](g1b/C002.json) still defers on all three Outlast titles with host-specific UHD 620 data. No new measured outcomes. The follow-up about publisher minima stays in G2b.
- **G0-A01 · open.** [Identification](g1b/identification-commitment.json) and [performance](g1b/comparisons-commitment.json) inputs collected separately. Auditor agreement and independent scoring pending. G0-A02 through A04 were satisfactory on G1a inspection.

## G1b · implementation reviewed, empirical acceptance pending · 2026-12-16

- **G0-A01** remains open. [Eligibility review](g1b/ELIGIBILITY.md) precedes scoring. H4, admission and host-aware identification were satisfactory on inspection. Neither empirical acceptance nor production verification follows from that verdict.
- **H1 · demand-led backlog.** All 719 identities across these four [CPU prefixes](g1b/hardware.json) have at least a partial supplement. Numerical coverage and remaining gaps are below. Prioritise recurring customer configurations and demonstrated comparison failures before further recovery. These counts measure inventory, not demand.

| CPU family | Identities | Numerical references | Without references |
|---|---:|---:|---:|
| Intel Atom | 134 | 0 | 134 |
| Intel Celeron | 215 | 2 | 213 |
| Intel Pentium | 187 | 9 | 178 |
| AMD Athlon | 183 | 16 | 167 |
| Total | 719 | 27 | 692 |

- **G2b · deferred.** Both iGPU performance pairs were confounded. No independent calibration is available. In the [exposed Blender comparison](g1b/rendering.json) clock times threads had 323/378 correct directions and 0.138825 median absolute log-ratio error versus 254/378 and 0.421284 for the candidate. Retain this baseline for workload-specific testing.

## G1b · cleared replay · 2026-12-16

**H1, H5 and G0-A01.** The [paired replay](g1b/REPLAY.md) found no new substitutions or lost correct identifications. Manual resolution still missed six of ten. API resolution missed five of ten including one rejection. The API now requests a choice on the multiple-adapter case. Two discrete GPU comparisons remain unsupported in both versions. Five common direction errors and one interval miss persist. Treat the 33 cases as exposed. No tuning or rescoring. Await the final verdict. Source custody, transcription and independent iGPU performance remain unverified.

## G1b · closed by the auditor · 2026-12-16

The [final conditional pass](AUDIT_LOG.md) supersedes the pending status above. Preserve all residual limits. Keep G1b closed, including its holdout. G0-A01 remains open for claims at later gates.

## G2a · R1 and R2 · pending independent review

- **R2 slash handling** · [0a56a96 evidence](g2a/slashes/HANDOFF.md). The auditor reproduced the 63 controls at 84c0fe6 but found three slash combinations that still allowed false positives. The new parser keeps complementary attributes together. Fresh public probes detected all 64 shortfalls and preserved the parse on 30 optional variants. These repeated controls leave catalogue accuracy open. Await the independent verdict.

- **R2 second correction** · [84c0fe6 evidence](g2a/clauses/HANDOFF.md). The re-audit identified two new false compatibles at sentence boundaries. Both are corrected. Fresh development probes cover punctuation, architecture slashes and the loss of OpenGL beside shared memory. G0 missed 17/46 mandatory failures on this suite and 84c0fe6 missed none. Keep the original independent findings below as the record for 684c51a. A new independent verdict is pending.

- **R2 correction pending re-audit** · [684c51a evidence](g2a/review/HANDOFF.md). Both audit controls now enforce their mandatory conjuncts. The bounded comparison still missed a required CPU instruction failure on a slash-separated architecture. Versus G0 the RAM recovery was offset by an OpenGL loss beside shared memory. Overall clause agreement did not improve. Retain these findings for the auditor and preserve the frozen labels. The [historical mismatch](g2a/history.json) remains a release blocker independently of the parser verdict.

- **Historical rebuild** · The tracked G0 parser and approved compatibility dataset differ for 1,484 titles. The fresh rebuild correctly failed its digest check. Keep this release blocker visible through G5A. Preserve the existing approvals and recover the historical transformation or seek explicit clearance for changed inputs before release.

- **R1** now compares records within AppID, platform and tier. The primary survives any disagreement. One Windows minimum changed source under the strict whole-record rule. Review that choice and disagreements involving historical or undated evidence. Matching hardware is evidence of similarity, with no guarantee of a common game build.
- **R2** now tracks clause scope, optional values, conflicts and memory type in the shared parser. The [authored controls](g2a/controls.json) measure parser behaviour. The [catalogue replay](g2a/catalogue.json) counts losses as well as gains. Missing minima, mixed free text and complex cross-component conditions remain unresolved. Independently adjudicated publisher accuracy and scope are still open under G0-A01.

## G2b review · 2026-12-18

- **R2** — [G2a closed conditionally](AUDIT_LOG.md). Preserve empirical limitations and the historical release blocker.
- **C1, C001, C002 and G0-A01** — [Development replay](g2b/HANDOFF.md) expands qualified coverage with one new false positive. Strict recall, the reported Outlast 2 disagreement and independent iGPU validation remain unresolved. No customer or production verification.
- **C2** — Candidate preserves the runs in all three measured groups. Two straddle the threshold. The approved cache retains legacy single observations. Await review and separately authorised data refresh.

## G3 review · 2026-12-18

**D1, D2 and C002** — [Discovery evidence](g3/HANDOFF.md) covers combined preferences, dates, rankings and exhaustive retrieval. Assess the change in compatibility mix, lower group diversity at 20 and non-game software among popular results. Independent human usefulness and gameplay precision are unresolved. Favourite similarity remains out of scope.

## G4 review · 2026-12-18

- **U1 · addressed in candidate `5c55de8` (pending review & production verification).** Client no longer sends `fallback=1`; zero-match compatibility views preserve the user's chosen mode, display zero cards, explain available evidence counts, and require explicit opt-in broadening. Non-recommended views (`all`, `unknown`, `below`, `estimated`) show an explicit notice.
- **U2 · addressed in candidate `5c55de8`.** `Sandbox` remains visible before menu scroll in `More genres`, is filterable via the new `#genre-filter` search input, and is selectable in `Genre` and `Prefer in Best Match`. Quick-sort controls, active-filter chips, inline year validation and a `Recent releases (2020+)` shortcut expose G3/C002 controls without vertical bloat at 1366×768.
- **U3 · addressed in candidate `5c55de8`.** Added paginated `format=json` export (`lowspec-games-export-v1`), `verdict_label` in CSV/JSON, and `Copy for Discord` (catalogue + game detail), sharing one verdict/reason source with cards and detail pages while retaining cancellation, snapshot checks, formula-safe CSV cells and privacy.
- **C001, C002 & G0-A01 · open for human observation and production verification.** [G4 workflow evidence](g4/workflow.json) records C001 (142 Sandbox 2020+ Best matches, 0 unknown/failed) and C002 (exact match to G3 popular/rated/gems/recent2020 counts and top-5 IDs) across 1440×900, 1366×768 and 390×844. Independent human comprehension and task completion remain open under G0-A01.
- **G4 audit corrections (`6905a50`) · verified.** Corrected `showCollection()` so `unknown`, `below`, and `estimated` views use accurate mode-specific headings and never `"Game recommendations"`, and persisted `viewBeforeTitle` across `browse-return` session storage, `restoreBrowse()`, and full page reloads, verified on desktop and mobile.

## G5A review · 2026-12-18

- **E2 · addressed in candidate `3ebba23` and follow-up `3fc99da`.** Machine-readable `npm run quality:gate` ([quality-gate.mjs](../../scripts/reliability/quality-gate.mjs)) is integrated into [prepare-release.mjs](../../scripts/prepare-release.mjs) and separates `engineeringChecks`, `evidenceGaps`, and dynamically evaluated `releaseAuthorisation`, distinguishing 2 full-hash vs 4 total/first-5 ranking comparisons.
- **Unfiltered latency regression · recovered in `3fc99da`.** Pure SQL optimisation in [full-discovery.mjs](../../web/full-discovery.mjs) preserved bit-identical ranking and eligibility across all 154,152 titles while reducing warm repeat unfiltered median from `1,080.8 ms` (G3) to `462.1 ms` (matching G0 `411–464 ms`) and cold unfiltered median from `2,385.7 ms` to `1,877.2 ms`.
- **Historical rebuild discrepancy · deferred for MVP beta only.** Owner accepted the [1,484-title historical rebuild discrepancy](g2a/history.json) as deferred technical debt for this MVP beta release only; the approved public release database (`eeeb7a51...`) remains unchanged.
- **G0-A01 & E3 · preserved.** Independent gameplay (0/200) and human workflow comprehension (0) remain unresolved empirical beta limitations; E3 (read-only production feedback boundary) remains unchanged at zero spend.

## G5B follow-up · 2026-12-18

- **P1 · Ambiguous Steam requirement attribution & unparsed publisher wording · open (post-MVP beta).** In the frozen approved catalogue (`921589ebd591759d3b42c295`, 154,152 titles), [compatibility.mjs](../../runtime/compatibility.mjs) emits `unresolved_alternative` for both genuinely omitted fields (e.g. *Lethal Running* with `gpu: null`) and developer-written specs the parser failed to recognise (e.g. *Lethal Company* `1966720`, where Steam lists `"Intel Core i5-7400 CPU @ 3.00GHz ; Shader Model 5"` and `"NVIDIA GForce GTX 1050"` with typo `"GForce"`, while omitting Memory). Catalogue-wide, 21,188 titles have unparsed CPUs and 25,118 have unparsed GPUs — including ~23% of 100k+ review titles (e.g. *Counter-Strike 2*, *GTA V Legacy*, *Lethal Company*, *Palworld*, *Bloons TD 6*). Immediate UI wording mitigation shipped at `14a945c` (separating `Not listed on Steam` for genuinely absent fields from `Spec not recognised` / `LowSpec couldn't automatically read...` for unparsed text so LowSpec never falsely claims Steam omitted published specs). Underlying fix — distinguishing omitted vs unparsed fields at ingestion/evaluation time plus deterministic typo normalization, clause splitting, and auditing the top ~1,000–2,000 most-reviewed titles — is deferred to a post-MVP beta catalogue refresh so the approved beta database stays unchanged.
- **Ongoing sanitised beta feedback · active.** Production remains read-only (`E3`, `POST /api/feedback` and `POST /api/analytics` return `404`). Continue logging owner-relayed anonymous beta issues under `## Ongoing intake` below, never storing raw reports or identifying data.

## Ongoing intake

Append an anonymous ID, configuration, preferences, expected and observed behaviour, release marker if known, permissions, sanitised evidence and reproduction, severity, affected subsystem, hypotheses, confirmed cause, regression ID, assigned gate, correction and production verification status. Never attach raw reports, identifying data or private correspondence. Reproduce recurring and consequential cases, search for affected cohorts and measure before and after. Record review separately and only close after authorised production verification. Escalate priority changes to Safi.
