# LowSpec repository instructions

Read [the product specification](docs/PRODUCT_SPEC.md) before making consequential product or compatibility decisions. It governs intended behaviour. The deployment guide, historical reports and fixtures describe particular implementations or releases.

Read [the visual direction](DESIGN.md) when changing the interface. It governs LowSpec's product-specific design decisions.

For reliability programme work, at session start and after context compaction read the product specification, [roadmap](docs/reliability/ROADMAP.md), [state](docs/reliability/STATE.md) and unresolved [audit findings](docs/reliability/AUDIT_LOG.md). Check Safi's authorised scope before resuming. Follow the [evaluation protocol](docs/RECOMMENDATION_EVALUATION.md), update state after consequential progress and before stopping, and wait for owner approval between gates.

Every product improvement must reach the shared production implementation. A private preview is a testing environment, not an independent product. Completion requires production parity and, when authorised, verified deployment.

- Solve engineering problems. Investigate missing data and try reasonable alternatives before reporting a blocker.
- Run `npm run prepare:release` before promoting improvements. If publication is authorised, verify the exact deployed commit with `npm run prepare:release -- --live`.
- Implement, execute, test and measure changes within the requested scope. Preserve useful existing functionality and revise obsolete product expectations explicitly.
- Prioritise useful game discovery. Keep historical reports and baseline outcomes intact when changing product behaviour.
- Avoid unrelated research and architectural expansion. Respect technical limits, evidence provenance and data rights.
- Keep additional infrastructure expenditure at zero unless explicitly authorised.
