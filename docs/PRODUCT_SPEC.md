# LowSpec product specification

This is the authoritative statement of intended product behaviour. The [deployment guide](deployment.md) describes the available builds. The [coverage index](coverage.md) separates current measurements from historical baselines.

## Mission

Help people discover interesting games their computers are reasonably likely to run. Someone should be able to enter familiar hardware names, find a particular game or browse worthwhile options, and understand the main reason for a recommendation.

## Product principles

- Aim for useful approximation. Balance precision, recall, and the consequences of a poor recommendation.
- Cover the applicable catalogue and help users navigate it with simple controls and plain-language verdicts.
- Make uncertainty visible where users make a decision. Use relevant measured evidence to improve and verify estimates over time.

## Compatibility

- Use the best defensible central estimate. Use conservative and optimistic scenarios to communicate risk, adjust ranking, and check sensitivity to memory configuration, power, drivers, resolution and settings where relevant. A range crossing a threshold can still support a recommendation when the central evidence and remaining constraints justify it.
- Assess estimated hardware suitability separately from evidence completeness and confidence. Use meaningful partial evidence. Missing nonessential information can lower confidence or rank while still allowing a qualified recommendation. Reserve an unassessed result for cases with insufficient evidence for a useful estimate. An absent specification remains an unknown.
- Preserve publisher wording and source provenance. Resolve gaps using recognised hardware aliases, documented specifications, defensible architecture or capability inferences, contextual game characteristics, and relevant measurements. Document the assumptions and method. Treat shared and dedicated graphics memory separately, and associate mandatory requirements with the hardware alternative and scenario to which they apply.
- Distinguish a documented mandatory incompatibility from an estimated performance shortfall. A known insufficient resource or unsupported mandatory capability affects the verdict for that configuration. Keep the affected game findable with an explanation.
- Estimates can qualify for recommendations without measured gameplay. Label measurements separately and give their game, hardware, settings, version and source when available. Compatibility judgments are conditional. Use FPS and statistical probabilities only when the evidence supports those quantities. Keep fabricated specifications, scores, measurements and guarantees out of the product.

## Discovery

- Evaluate and provide access to the complete applicable catalogue. Applicability follows the selected platform, legitimate data availability and explicit user filters. A title search must be able to retrieve uncertain or unassessed games in that catalogue.
- Rank by estimated suitability, evidence and user preferences. Offer lower-confidence options with distinct labels. Keep known shortfalls and unknowns clearly distinguishable when browsing all evidence.
- Use indexing, precomputation, caching and pagination. Page size controls delivery. Any explicitly scoped view must identify its scope and provide access to the broader applicable catalogue. Verify that filtering, ranking, pagination and fallback preserve discoverability.

## Evaluation and acceptance

- Evaluate independently sourced playable, unplayable and demanding cases across representative hardware and games, including integrated graphics. Record the game build, settings, and quality or FPS threshold used to establish the expected outcome. Report publisher-derived controls separately from gameplay validation.
- Report false positives, false negatives, abstentions, coverage and recommendation usefulness. Count abstentions on independently verified playable cases as failures to recommend in end-to-end recall. Report abstentions separately as well. Decision-only accuracy can supplement coverage and recall.
- Compare with a previous-model baseline and a simple, reproducible heuristic on the same evaluation set. Check whether users can find known titles and whether the results are useful across different hardware. Record changes in coverage and error types together. Preserve past results and distinguish curated validation from catalogue-wide performance.
- Acceptance requires catalogue-wide discoverability, defensible positive and uncertain results, clear treatment of known failures, and measured trade-offs against the baselines. A low error count with low coverage alone is insufficient. Preserve regressions for provenance, integrity, security and genuinely mandatory device constraints.

## Delivery constraints

Every product improvement must reach the shared production implementation. A private preview is a testing environment, not an independent product. Completion requires production parity and, when authorised, verified deployment.

The shared frontend, catalogue queries, ranking, compatibility checks and
game pages define product behaviour across environments. Release preparation
verifies equivalent results for the approved snapshot. Environment-specific
storage, authorised evidence fields, and available write services can differ.

Keep additional infrastructure spend at zero unless explicitly authorised. Respect technical limits, data rights and source terms. Publish only cleared material. The scope of a clearance follows the corresponding release and fields. Keep restricted catalogue data and raw publisher material in private evaluation.
