# G5B — Final production verification report

**Date:** 2026-12-18  
**Production URL:** https://lowspec-azure.vercel.app  
**Verified live production revision (`origin/main`):** `14a945c453c44f97172ae1713efa826310dc3c12` (unmodified during G5B; no redeployment)  
**Approved snapshot & bundle:** `921589ebd591759d3b42c295` (`154,152` games) · bundle `eeeb7a5144e99a2ad43e6c6f1086605fcc70a0df09cae99436d02ea033264166` (unchanged)  
**Live frontend digest:** `56cabef1c6492814576a61534030ebc7270557e35eddf0fd68124f7b8b431f68`  
**Final implementer verdict:** **PASS — READY_FOR_INDEPENDENT_REVIEW**  
**Material production defects:** None observed  
**Rollback recommendation:** **No rollback indicated**

---

## 1. Governance & revision note

- **Independent G5A verdict (recorded separately):** **PASSED for MVP beta** ([AUDIT_LOG.md](../AUDIT_LOG.md), [approvals.json](../approvals.json)).
- **Owner G5B authorisation (recorded separately):** Safi explicitly authorised G5B final production verification without redeploying unchanged code ([AUDIT_LOG.md](../AUDIT_LOG.md), [approvals.json](../approvals.json)).
- **Live revision vs `d1b0dfa`:** Safi's G5B authorisation referenced `d1b0dfa`. Immediately prior to G5B authorisation, Safi requested and approved a single 3-file UI wording fix (`14a945c453c44f97172ae1713efa826310dc3c12` atop `d1b0dfa`) separating genuinely missing Steam specs from unrecognised spec text. Per Safi's no-redeploy rule, `origin/main` was left untouched at `14a945c` and verified live as-is. Zero diff exists from `27a1bc6` on `prototype/performance`, `runtime`, `steam_pipeline`, `web/catalogue.mjs`, `web/genre_index.py`, `web/preferences.json`, and `web/releases`.
- **Quality report approval-state consumption:** [quality-gate.mjs](../../../scripts/reliability/quality-gate.mjs) now reads [approvals.json](../approvals.json) via `loadRecordedApprovals()` instead of permanently supplying `"pending"`, while continuing to fail closed on engineering checks, mandatory constraint violations, unwaived blockers, or missing audit/owner approvals ([g5a-quality-gate.test.mjs](../../../tests/g5a-quality-gate.test.mjs)).

---

## 2. Production verification summary

Evidence files: [production-verification.json](production-verification.json) · [quality-gate.json](quality-gate.json)

| Check area | Result | Live / verified evidence |
|---|---|---|
| **Exact production identity** | **PASS** | Live `/release.json` matches `origin/main` (`14a945c453c44f97172ae1713efa826310dc3c12`), approved snapshot `921589ebd591759d3b42c295` (`154,152` games), bundle `eeeb7a51...`, and local `frontendDigest()` (`56cabef1...`). |
| **Live desktop & mobile parity (`--live`)** | **PASS** | `npm run prepare:release -- --live` at `14a945c` passed **7/8** live Playwright parity checks across desktop and mobile (1 intentional mobile skip of API-only check), matching live production against the local private SQLite database. |
| **API integrity, read-only & privacy** | **PASS** | `/api/options` reports `readOnly: true`, `completeCatalogue: true`, `gameMetadata: true`, `2,625` CPUs, `1,365` GPUs, `15` preferences, key genres present; `POST /api/feedback` and `POST /api/analytics` return `404`; `0` private-prose leaks (`publisherMinimum`, `unresolvedFields`). |
| **Live G3 ranking parity** | **PASS** | Exhaustive full-hash match on `xe16:Sandbox` (13 pages, `310` unique IDs) and `xe16:Crafting` (7 pages, `149` unique IDs) against frozen [g3/coverage.json](../g3/coverage.json); exact totals and first-5 IDs on all 4 `C002` sorts (`popular`, `rated`, `gems`, `newest` 2020+). |
| **Live C001 customer replay** | **PASS** | `C001` (`Ryzen 5 9600X`, `Radeon Graphics 128SP`, `32 GiB`, `Sandbox`, `2020+`, `Best`, `fallback=0`) returns `142` matches with `0` unknown/failed items on page 1; all `6/6` C001 probe titles agree between live catalogue and detail APIs. |
| **Compatibility explanations & mandatory controls** | **PASS** | Mandatory RAM shortfall (`AppID 4000` on `2 GiB`) returns `below` / `Known incompatibility`, is excluded from `view=best`, and agrees on detail; host-aware ID resolves `N100` → `Intel UHD Graphics 24EU` and `12th Gen i5-1240P` + `Iris Xe` → `Intel Iris Xe · 80 EU`; uncertain titles (`1966720` *Lethal Company*, `645200` *Lethal Running*) agree across catalogue & detail without false Steam-omission wording. |
| **No silent fallback & paginated exports** | **PASS** | Zero-match `Unlisted Example Graphics` + `Sandbox` + `view=best&fallback=0` preserves `view: "best"` with `shown: 0` (`total: 1,764`); multi-page filtered query (`88` rows across 4 pages) matches 100% between live paginated `/api/games`, `format=csv`, `format=json`, Discord copy (`1,481` chars), and top-5 `/api/game` details. |
| **Live customer workflows (3 viewports)** | **PASS** | Playwright live runs across `1440×900`, `1366×768`, and `390×844` passed with `0` console errors, `0` failed requests, `0` horizontal overflow, `firstRowVisible: true` at `1366×768`, quick-sort chips, mode-specific `Uncertain or unassessed` heading, visible `.card-checks` and `.component-summary`, and `Recommended → title search → detail → Browse games → reload → clear title → Recommended` round-trip. |
| **Quality gate with recorded approvals** | **PASS** | Full 5-sample [quality-gate.json](quality-gate.json): `engineeringChecks.passed = true` (`1,881.5 ms` cold median, `404.1 ms` warm repeat median, `150.1 ms` warm filtered median / `343.9 ms` p95, `0` errors), consuming [approvals.json](../approvals.json) to evaluate `releaseAuthorisation.status = "authorised_for_g5b"`. |

---

## 3. Material defects & rollback recommendation

- **Material production defects:** None observed during G5B verification.
- **Rollback recommendation:** **No rollback indicated.**
  - If a full production rollback to the prior G3 live release is ever needed: revert `origin/main` to `e361bc3f11cc9b39fd26f3b27c6a205812a50a7c`.
  - If only the provisional playful CSS theme is ever reverted (keeping all G4/G5A/G5B functional improvements): run `git revert 8d2f583b240290fca3dac7e7e91f00867413cd12` (isolated single-file commit on [styles.css](../../../prototype/public/styles.css)).

---

## 4. Preserved limitations, follow-up issues & ongoing beta intake

- **G0-A01 (unresolved empirical beta limitation):** Independent gameplay calibration (`0/200`) and independent human workflow comprehension (`0`) remain open for beta validation; no unsupported accuracy or comprehension claims are made.
- **Historical rebuild discrepancy (deferred for MVP beta only):** Owner accepted the 1,484-title rebuild discrepancy ([g2a/history.json](../g2a/history.json)) as deferred technical debt for this MVP beta release only; the approved release bundle (`eeeb7a51...`) remains unchanged.
- **Previous holdouts:** All G1b, G2a, G2b, and G3 holdouts remain closed and untouched.
- **Ambiguous Steam requirement attribution & unparsed publisher wording (recorded in [ISSUES.md](../ISSUES.md)):** Tracked as a post-MVP beta P1 follow-up (distinguishing genuinely omitted fields from unparsed developer text/typos at ingestion/evaluation time and normalizing high-traffic unparsed strings during a future authorised catalogue refresh).
- **Sanitised feedback process:** Active under `## Ongoing intake` in [ISSUES.md](../ISSUES.md); production remains read-only (`E3`) at zero additional infrastructure expenditure.
