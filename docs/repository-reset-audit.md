# Repository instruction and documentation audit

The [product specification](PRODUCT_SPEC.md) governs intended behaviour.
This audit records the sources of the old policy, the status of each
implementation, and the test work for the next model iteration.

## Instruction inventory

The audit checked tracked and local project files, nested and hidden
directories, README files, configuration and rule files, technical reports,
fixtures and validation scripts. The initial inventory contained no
project-level `AGENTS.md`, `CLAUDE.md`, `GEMINI.md`, Copilot instructions,
Cursor rules, or separate architecture decision or acceptance files.
Project policy was spread across the documents and tests below.

The hidden `.github/modernize/.runtime/agent-hooks` directory contains ignored
tool automation. Its assessment coverage option governs that tool's workflow.
Wrangler state, dependency files and generated reports are build or tool
outputs. The new root [AGENTS.md](../AGENTS.md) points to the single product
specification. [CLAUDE.md](../CLAUDE.md) and [GEMINI.md](../GEMINI.md) are
references to the same authority.

## Conflicting or stale documentation

| Source | What the audit found | Disposition |
| --- | --- | --- |
| [README](../README.md) | The explicit-check CLI verdict table and lowest-component score read as a general compatibility policy. The serving guidance suggested bounded candidate pages and called Worker integration future work. | Separates the legacy offline CLI, bundled public release and full-catalogue private workflow. Points product decisions to the specification. |
| [Start Here](../START-HERE.md) | Only the bundled release path was described. A reader could mistake its coverage for the current private implementation. | Includes the private startup path and links to the build and specification. |
| [Hardware performance](hardware-performance.md) | The earlier estimator made the weakest-user/strongest-requirement comparison the decisive lower bound, labeled every threshold-crossing range borderline, and allowed incomplete conditions to block positives. Release language treated the historic low-coverage route as a blocker list. | Preserves the [historical study](archive/hardware-performance.md) and labels the present serving and baseline paths. The bound remains a historical measurement method. |
| [MVP](mvp.md) | The original private prototype used complete component passes, narrow same-group spec substitutions and a small discovery index. Its startup, worker status and publication assumptions reflected that prototype. | Archives the [original MVP](archive/mvp.md) with its numbers and screenshots, and routes setup to the current deployment guide. |
| [Hardware coverage](hardware-coverage.md) | Fully structured three-component requirements, provisional resolved-count targets and abstention-heavy validation described a dated milestone. | Archives the [original report](archive/hardware-coverage.md) and links current private evaluation. Historical metrics and targets remain in context. |
| [Coverage](coverage.md) | The initial snapshot report counted named and fully structured fields. Those data-quality measures could be mistaken for recommendation eligibility. | Retains the [original coverage report](archive/coverage.md) and indexes the evaluation records by scope. |
| [Deployment](deployment.md) | The traffic section described bounded candidate pools, conservative ranking and indexed matches as the general serving architecture. The earlier artwork preview and repaired catalogue shared an ambiguous startup sequence. | Documents the old rollout path as a specific release and distinguishes private build steps and full-catalogue access. |
| [Data sources](data-sources.md) and [rights audit](benchmark-and-steam-rights.md) | Primary-source selection sounded like a prohibition on evidence reconciliation. Ingestion-time rights statements could be read as deployment-wide status. | Distinguishes provenance and source-selection mechanics from product decisions. Separates the scoped public approval from underlying source records and private enrichment. |
| [Recommendation repair evaluation](recommendation-repair.md) | The experimental decision thresholds and 14-case publisher expectations could be taken as permanent acceptance criteria. | Labels the report as a measured private implementation record. Preserves its measurements and limitations. |

The four archives retain their original results and prose with a historical
notice and relocated links. The original benchmark fixtures, machine-readable
results and screenshots remain in their existing locations. Snapshot links
under `dist/` refer to local build artifacts and require the corresponding
archived snapshot to be present.

## Tests and evaluation

The tests below describe legacy contracts or implementation details.
Keep them as scoped regressions while those paths are supported. When moving
the product to a new model, add or revise the product-facing assertions
against the specification while retaining the original baseline outcomes.

| Test or evaluation | Legacy assumption | Next product-facing assertion |
| --- | --- | --- |
| [Strict compatibility tests](../tests/compatibility.test.mjs#L38) | Missing hardware evidence or an unresolved condition forces an unknown verdict. The exact CPU path declines frequency and family inferences. A satisfied VRAM check alone cannot settle an unresolved GPU branch. | Separate genuinely unsupported mandatory constraints from nonessential gaps. Test when a central estimate with limited evidence can support a qualified recommendation and when a case has too little evidence to assess. |
| [Strict CLI ranking test](../tests/compatibility.test.mjs#L150) | Exact verdict precedes preference and the legacy scalar evidence score. | Preserve this as the offline baseline. Test suitability and preference ordering independently in the discovery path, including mixed-confidence candidates. |
| [Prototype estimate tests](../tests/discovery.test.mjs#L19) | Comparable published specs are limited to the earlier narrow substitution path. The incomplete compound GPU check requires an unknown verdict. | Check alternative-aware and sourced capability inference. Preserve the compound constraint and its uncertainty without requiring every case to abstain. |
| [Performance range tests](../tests/performance.test.mjs#L39) | Some range comparisons and ambiguous GPU variants must return the lower-bound-derived `borderline` label. | Check the arithmetic, ranges and variant assumptions at the model level. Independently assert how the central estimate and bounds affect the product verdict. |
| [Performance compatibility tests](../tests/performance.test.mjs#L69) | Shared memory requires an explicitly recorded capacity and allowance. The legacy tier test requires all incidental conditions to be resolved for a positive or borderline result. | Add single- and dual-channel and shared-memory scenarios with provenance. Keep explicit dedicated-memory, unsupported instruction-set and Direct3D feature constraints enforced. Label unresolved legacy runtime or other nonessential conditions as confidence limitations where appropriate. |
| [Demo shortlist test](../tests/website.test.mjs#L69) and [browser shortlist and evidence cases](../prototype/e2e/discovery.spec.mjs#L40) | The demo expects shortlist scope, fixed page and evidence counts, and a distinct borderline-only tab with old copy. | Keep demo routing and evidence visibility. Test title lookup, full-catalogue counts, deep pagination, and qualified recommendations on the full-catalogue path. Page size controls delivery. |
| [Bundled public-release test](../tests/website.test.mjs#L131) | The released Iris Xe profile expects 233 borderline results, 236 visible matches and 30 pages. | Keep those numbers for the frozen release alone. Test complete availability independently of confidence, with no fixed recommendation count for the new model. Keep read-only release and data-rights checks. |
| [Baseline gameplay evaluator](../validation/evaluate.mjs#L52) and [historical performance evaluator](../validation/performance-validation.mjs#L117) | The older evaluator reports decision-only accuracy. The performance evaluator also reports recall including abstentions, alongside its directional and decision-only metrics. | Use end-to-end recall as a product metric. Count verified playable cases left without a recommendation and show the separate abstention and error counts. Keep the original metrics available for comparison. |
| [Private repair regressions](../tests/recommendation-repair.test.mjs#L17) and [catalogue audit](../validation/recommendation-audit.mjs#L78) | The new path already tests Stardew Valley, mandatory failures and full-catalogue lookup. The 14-case audit uses publisher-based expectations and keeps weak or missing evidence visible. | Retain those tests and add independently verified playable and unplayable cases. Measure false positives, false negatives, and end-to-end recall against both a simple heuristic and the previous model. Keep publisher controls separate. |

Retain source hashes and SQL integrity checks, real mandatory hardware
failures, per-adapter memory and alternatives, separation of rendering and
actual gameplay, calibration holdouts, privacy, private-data gating, input
validation and evidence provenance. Missing data alone does not establish a
hardware failure. Measurements remain tied to their stated scenario.

## Known implementation gaps

- At the time of this reset the public release served an indexed subset or
  shortlist. The follow-up complete serving export closes that gap using the
  approved inputs. [Public build and release procedure](deployment.md)
- The old CLI scorer and demo retain their baseline contracts. Future model
  acceptance applies to the discovery path under evaluation.
- The latest private report uses publisher controls with limited independent
  observations. There is no representative measured error rate for the full
  catalogue. The next evaluation needs independent gameplay validation and a
  simple heuristic baseline on the same cases.

These are recorded gaps between the status of the implementations and their
intended behaviour. The reset changes documentation and agent guidance.
