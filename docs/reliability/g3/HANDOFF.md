# G3 · READY_FOR_INDEPENDENT_REVIEW

2026-12-18 · [Frozen candidate 3fcf09122daedb230d591e4f6f995c68fc676a10](https://github.com/FeymanMCSQ/LowSpec/commit/3fcf09122daedb230d591e4f6f995c68fc676a10) · [Protocol E](../../RECOMMENDATION_EVALUATION.md) · [Orders](orders.json) · [Judgements](judgements.csv) · [Scores](scores.json)

**Review requested for the change in compatibility mix and diversity.** G2b predictions are unchanged. Relevance improved on the two development requests. Gameplay precision remains unmeasured.

| Ordering | Precision at 10 | NDCG at 10 | Precision at 20 | NDCG at 20 |
|---|---:|---:|---:|---:|
| G0 recorded | .400 | .280 | .325 | .284 |
| G2b | .400 | .280 | .300 | .268 |
| Smoothed rating | .550 | .528 | .550 | .550 |
| Review volume | .750 | .738 | .725 | .744 |
| Rating + log volume | .650 | .691 | .575 | .660 |
| G3 Best Match | .900 | .840 | .950 | .909 |

- Iris Xe 80 EU, 16 GiB, Windows runtime enabled, Best, no fallback. Sandbox building with RPG progression scored 8/10. Open-world survival crafting scored 10/10. Best Match missed on Super Dungeon Maker and FortressCraft Evolved! Their building systems offered limited character progression. Review volume also favoured People Playground. Low-volume controls included Dorpie and MotorSim 3.
- The hard genre filters returned 1,764 and 866 titles. The unchanged hardware gate retained 310 and 149. All six top twenties and controls fit those pools. G0 uses its historical top results. Other orders use current eligibility. No labels outside the 115 pooled query–game pairs. The effect of filtering out potentially relevant games remains unjudged.
- Two isolated AI judges saw shuffled prompts, IDs and approved title, tag and gameplay summaries. No method, position, review totals or hardware verdicts. They agreed on 108/115 grades, linear weighted κ .952. The implementer resolved seven differences before scoring. Shared model and metadata can correlate errors. These exposed prompts and AI judgements cannot establish human acceptance.
- [Score arrays](scores.json) give precision, NDCG, pooled recall, useful-query indicator, joint facet coverage, mean judge diversity and actionable fraction. Relevant means grade ≥2. All returned games had a positive or qualified assessment. Pooled recall at 20 rose from .179 at G0 to .706. Both queries had a relevant top-ten hit versus one at G0. At 20 the distinct-group fraction fell from .708 to .394 and actionable share from .875 to .100. [Within-tier check](tiers.json) restricts each method to already judged games of one verdict. The qualified sandbox pool yielded 17 relevant hits at 20 versus 5 previously. Only one of 20 judged likely sandbox games was relevant.

## Retrieval and limits

[Coverage](coverage.json) checks all 154,152 dates and review records, both exhaustive browses, every filtered page of the two judged requests, and customer lists. Zero missing or duplicate IDs. Known failure AppID 4000 remained searchable. C001 retained 15,717 eligible games. C002 had 18,638 eligible for Most Popular, Highest Rated and Hidden Gems, and 11,721 for Newest since 2020. The year is a test choice. Steam software such as Wallpaper Engine can appear in popular results. Customer usefulness and C002 gameplay remain unverified.

Genre, budget and year bounds filter. Preferences add graded tag or genre evidence in Best Match. [Ordering](../../../web/full-discovery.mjs) uses smoothed positive share, log review volume and a hardware bonus. Popular uses review count, Rated uses smoothing, Newest uses release date, and Gems discounts volume above roughly 100 reviews. Exact names and IDs lead within the selected filters. No favourite similarity.

## Reproduction

Run from the handoff with Node 24 and Python 3.13. Run `node --experimental-sqlite scripts/reliability/g3.mjs --tiers` with a local `.dist` directory, then `python -m scripts.reliability.g3_score` and repeat with `--tiers`. Run `node --experimental-sqlite scripts/reliability/g3_coverage.mjs` for the exhaustive checks. Compare the JSON with the linked files.

`npm run prepare:release -- --genres` passed on the approved snapshot. 64 Python, 84 Node, 26 browser and 5 parity tests passed. One viewport-independent API duplicate was skipped. The G0 eligibility test now checks the actual archived G0 bundle. The C002 test verifies the staged directory. Both fixes preserve the approval checks. Existing membership masks, media shards and prediction inputs stayed unchanged. The refreshed database uses the same approved fields.

The previous holdouts remain closed. The [historical rebuild discrepancy](../g2a/history.json), G0-A01 and [G2b limitations](../g2b/HANDOFF.md) stand. No G4 or deployment.
