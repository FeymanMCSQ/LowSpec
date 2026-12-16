# LowSpec reliability roadmap

[Product contract](../PRODUCT_SPEC.md) · [Protocol](../RECOMMENDATION_EVALUATION.md) · [State](STATE.md) · [Issues](ISSUES.md) · [Audit log](AUDIT_LOG.md)

G0 and G1a received conditional passes. G1b implementation passed conditionally on inspection. **Only the G1b evaluation follow-up is authorised.** Await [auditor clearance](g1b/ELIGIBILITY.md) before scoring. G2a, G2b, G3, G4, G5A and G5B each require explicit progression. Later acceptance criteria remain proposals. Keep changes in shared production paths, cost at zero, preserve historical evidence and obtain explicit permission for new release data, scope or deployment.

At each stop, freeze a candidate SHA and data hashes. Compare it with G0 and the last approved candidate on identical inputs, including losses, subgroup results and failed cases. Publish permitted evidence, test and skip counts, open issues and a reproduction guide on an authorised branch. Record the independent outcome and owner decision separately. Block on a mandatory violation, data leak, inaccessible eligible titles or unreviewed material regression. Insufficient labels means insufficient evidence for a quality claim.

## G0 · baseline and investigation

Accept for review when the production SHA, bundle and frontend match a reproducible baseline, the reported findings have evidence or explicit limits, the six customer titles and fallback are traced, current and simpler approaches are compared on common inputs, development and sealed evaluation are separated, and the auditor can reproduce public results and identify private dependencies. Require a prioritised issue list, protocol, governance records and handoff. No serving change or deployment.

## G1a · hardware evidence recovery and normalisation

Include G0-A02 through A04 and prepare independent evaluation material for A01. Report identity, specification and comparative counts separately, by family and on the 20 fixed profiles. Verify every newly acquired specification, architecture aliases, duplicates, collision handling, all 1,553 CPU and 608 GPU exclusions and exact unresolved-field counts. Preserve a regression for H4 with zero new invalid ranges. Prioritise the 9600X, N100 and UHD 620. Stop before expanding model admission or recalibrating.

- Account for every identity and rejection by source, field, architecture and reason. Distinguish missing, inapplicable, inferred and measured fields. Audit all overlapping missing-clock populations and GPU architecture aliases. Seek new sources only for demonstrated residual gaps, with rights and hashes.

## G1b · comparative integrity and host-aware identification

Validate comparative estimates and the selector, host and DxDiag paths. Correct H4 here. Keep the effects of bounds changes and hardware admission separate.
- Freeze a bounded independent-source set with the auditor before final scoring. Separate source fidelity, coverage and empirical accuracy. Check the effects of partial specifications outside the fixed panel, including losses.
- Require traceable support for each admitted field and model, zero invalid ranges or new identity collisions, central estimates inside their stated scenarios, and no unsupported variant selection. Check shared memory, host, laptop power, RAM channels and desktop variants. Preserve partial checks without inventing comparisons.
- Improve supported pairs above 18/20 on the fixed panel **with verified evidence**, preserve supported cases and demonstrate improved useful support in a separately sampled low-end panel. Report unresolved cases even if the count target proves infeasible. Require no regression in verified identification, safe deferral or comparable benchmark direction and error on frozen applicable cohorts. Review applicability separately for CPUs and GPUs. Cover C001 and N100 explicitly.

## G2a · requirements and source conflicts

Hold the assessor fixed in G2a, then hold extracted requirements fixed for G2b model comparisons. Compare combinations to measure interactions.

- Review disagreements and complementary fields by source, age, tier, branch and hardware. Improve field-level and mandatory-scope correctness over G0 on the independent parser set, preserve source text privately, and retain alternatives, optional clauses and conflicts. Exercise shared and dedicated memory, CPU family and clock, instructions, API and feature levels.

## G2b · prediction and calibration

When authorised, obtain matched independent iGPU measurements for empirical calibration, controlling the host, memory configuration and power limits. Carry forward the clock-times-threads CPU baseline from the [Blender development comparison](g1b/rendering.json). Evaluate rendering separately from gaming. Keep the G1b holdout out of tuning.

Investigate the bounded feasibility of measured or defensibly estimated 720p Low ranges for C002. Leave unsupported scenarios unknown. Universal FPS prediction is outside scope.
- Investigate C002's follow-up on publisher minima versus real playability. Evaluate the distinction against observed gameplay separately from documented mandatory constraints.

- Compare G0, prior approved, simple RAM, exact, point, benchmark where applicable, specification and justified hybrid policies. Predeclare the primary policy and trade-off on development data. Require higher end-to-end recall without lower precision at the agreed operating point versus the best eligible baseline, or send the measured trade-off for explicit review before acceptance. Report both recommendation tiers, abstentions, false positives and negatives, uncertainty and subgroup losses. Preserve meaningful partial evidence and zero positive violations on mandatory controls.
- Resolve the fastest-run selection risk. Keep exact gameplay scenarios distinct. Target 200 independent observations and 80% recall with 90% precision provisionally. Require fresh evidence and pre-agreed precision/recall floors before evaluation. The 13 exposed cases cannot certify those goals.

## G3 · discovery and ranking

Keep one gate with isolated retrieval and ranking comparisons. Freeze eligible sets to compare ranking, then measure end-to-end loss including filtering. Evaluate C002's popular, well-rated and separate recent-games request here and its presentation in G4.

- Separate exact title lookup and discovery. Verify complete filtered pagination against an exhaustive reference with no missing or duplicated IDs. Keep documented failures searchable outside positives.
- Test combined graded preferences including Sandbox, RPG, CRPG, Open World, Loot, Exploration and Crafting, optional years and Best Match, Most Popular, Highest Rated, Newest and Hidden Gems. Compare smoothed sentiment, volume and defensible combinations such as log volume. Favourite similarity requires separate scope approval.
- On independently judged queries improve macro precision and NDCG at **both** 10 and 20 versus G0 and compare with the strongest simple eligible ordering. Require no material loss of pooled recall, coverage, diversity, compatibility precision or useful-query rate. Inspect popular and obscure negatives. Target eight relevant top-ten slots provisionally. Freeze margins and sample size before seeing sealed results.

## G4 · customer workflow

- On the approved desktop and mobile task set, verify manual and imported hardware, ambiguity resolution, multi-preference, year and sort controls, explanations, mode preservation, game details and back navigation. Keep design and accessibility consistent with [DESIGN](../../DESIGN.md).
- Require no silent fallback, no unknown or failed result presented as recommended, and agreement across cards, detail, Discord-friendly copy, existing CSV and proposed JSON. Compare filtered exports with the full eligible set across page boundaries and retain privacy, safe spreadsheet cells and cancellation.
- Require improved independently observed useful-task completion over G0, no increase in misunderstood verdicts or unintentional filter resets, and zero failures of critical scripted flows. Record C001 separately. A browser passing assertions cannot establish user understanding.

## G5 · integration and production

**G5A** freezes the integrated candidate. Run a documented machine-readable quality command and integrate approved thresholds into release preparation. Preserve integrity, provenance, privacy, mandatory failures and public/private parity. Archive obsolete order-specific expectations before replacing them. Cross-test hardware, parsing, ranking, filters, pagination, fallback, exports and details together. Require approved quality floors, no unresolved release blockers and no material cold or warm latency regression under the matched protocol. Run `npm run prepare:release`. Stop for independent review and explicit release authorisation.

**G5B** follows that authorisation only. Verify the deployed SHA, frontend and bundle with `npm run prepare:release -- --live` from that exact commit. Repeat approved searches and workflows on production, compare IDs, ordering and explanations, record deviations and rollback decision. Require parity and independent review of the evidence. Start the sanitised feedback process in [ISSUES](ISSUES.md). Do not infer production success from a preview.

## Scope control

Within an approved gate an independent custodian can prepare unseen challenges in parallel with development, with no labels flowing to the implementer. Within G1a, CPU and GPU source audits can proceed separately against the same frozen schema. Keep G3 and G4 sequential to avoid testing a changing ranking while judging the workflow. Escalate further splits to Safi if a gate cannot be reviewed reliably.
