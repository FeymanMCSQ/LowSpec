# Reproduce G2a

Use a full Git clone with G0 `f30bf5a287d317ce7847d9bc51caa00fd84cf63d` and G1b `eaec767d860eca5286ffd2441f5da0c8fe3b9010` in history. Check out the [handoff](HANDOFF.md) revision to compare the stored aggregates. Run from the root using Node 24 and Python 3.12+. All replay commands are local. Never run a G1b holdout scorer.

## Public checks

```sh
python -X utf8 -m scripts.reliability.g2a --check
python -X utf8 -m unittest discover -s tests
node --experimental-sqlite --test "tests/*.test.mjs"
node --experimental-sqlite --input-type=module -e "import {verifyBundle} from './scripts/release-bundle.mjs'; console.log(await verifyBundle())"
```

The [control replay](../../../scripts/reliability/g2a.py) extracts the actual G0 parser from Git, checks G1b had identical parser inputs, verifies agreement with the legacy parser, and rejects changes to the G1b assessment modules. It compares the [36 authored cases](../../../scripts/reliability/g2a-controls.json) with the first integer GB/MB value following a RAM or Memory label, legacy primary parsing and scoped parsing. The RAM rule deliberately has no CPU or graphics extraction.

Each expected tuple identifies a field, scope and literal value. A branch index identifies an alternative. Bare model lists use the historical sorted order. Qualified alternatives retain their order. Common runtime, feature and capacity fields sit above branches. Count duplicated common VRAM once. Absent fields contribute no positive label, and extra extractions count against precision. The mandatory control unit is the entire nonempty case. It only matches when all required tuples and branches agree without extras. This is stricter than per-field recall. The 24 hard-failure probes use [the existing assessor](../../../scripts/reliability/g2a-constraints.mjs) with i5-8265U, UHD 620, 4 GiB and modern DirectX, except the three ISA probes that use the existing explicit capability check with SSE2 present and AVX2 absent. A non-failure can include abstention. The other 12 cases have no verdict label.

## Restricted reproduction

Use only authorised local archives matching [the source commitments](catalogue.json), the pinned Steam snapshot and discovery index. Use fresh ignored paths and enough local space for SQLite staging. A previous file at an output path causes the build to stop. These commands do not fetch data.

```sh
python -X utf8 -m prototype.prepare_metadata --snapshot dist/921589ebd591759d3b42c295 --enrich data/discovery/921589ebd591759d3b42c295.sqlite --output .dist/g2a-metadata.sqlite
python -X utf8 -m steam_pipeline.reparse_requirements dist/921589ebd591759d3b42c295 .dist/g2a-legacy.sqlite --legacy-primary
python -X utf8 -m steam_pipeline.reparse_requirements dist/921589ebd591759d3b42c295 .dist/g2a-final.sqlite
python -X utf8 -m web.export_catalogue .dist/g2a-final-serving.sqlite --snapshot dist/921589ebd591759d3b42c295 --requirements-db .dist/g2a-final.sqlite --metadata .dist/g2a-metadata.sqlite
python -X utf8 -m scripts.reliability.g2a_history .dist/g2a-legacy.sqlite .dist/g2a-final-serving.sqlite --check
python -X utf8 -m scripts.reliability.g2a_private .dist/g2a-final.sqlite .dist/g2a-final-serving.sqlite .dist/g2a-legacy.sqlite --check
```

[Catalogue checks](../../../scripts/reliability/g2a_private.py) use exact source hashes, original and display text commitments, key joins, the historical approval digest and private serving inputs. Count source pairs separately for each primary and secondary, including the same game more than once where applicable. The era is the game release year, separate from the source capture date. Fields with unequal non-null normalized structures count as disagreements even if semantically equivalent. The 391 G0 cases count missing labels first, before interpretation. The structured RAM check compares the original numeric column with the converted output in MiB at 1,024 MiB per GB, rounding upward. This measures transfer fidelity only.

The [paired replay](../../../scripts/reliability/g2a-panel.mjs) checks exact title membership, measurement equivalence and zero matching overrides. It reproduces every historical profile's G0 and G1b counts from the [original public panel](../g1b/panel.json), then compares the private inputs under each fixed assessor. It reuses identical input groups. Positive includes minimum, likely and borderline. Recovered and lost refer to movement out of or into unknown. Each transition includes a SHA-256 commitment over the JSON array of sorted numeric AppIDs with no spaces. Review changes in both directions. Profiles and titles are repeated observations.

The [historical replay](../../../scripts/reliability/g2a_history.py) verifies a fresh legacy parse against the actual G0 code. In the panel, `drift` compares approved data with fresh G0 extraction, `parser` compares that extraction with G2a primary parsing, and `reconciliation` measures whole-record selection. `fromFresh` and `total` compare the final inputs with fresh G0 and approved data respectively. Movements between stages can cancel.

For local release checks use `npm run prepare:release` with the existing approved private database, pinned local inputs, browser dependencies and Chrome or Playwright. The approved files and preparation fingerprint are verified separately. **Fresh historical reconstruction is blocked.** Forcing `-- --rebuild` or starting without the matching private cache runs the G0 primary parser. Its output differs from the earlier approval, so the compatibility hash check rejects it. Preserve the approved files and do not override the digest. No live command is needed for G2a.

For coverage, a CPU projection containing an empty option list and an unresolved alternative counts as missing. Such a marker keeps a supplied, ambiguous requirement from qualifying for fallback as a genuinely absent CPU. Changed-input counts include the marker. Counts of extracted values exclude it.

## Independent review

Only an authorised custodian should access the source files. With the private requirements database open, attach the matching metadata database read-only as `metadata`. Use the [review query](../../../scripts/reliability/g2a-review.sql) in restricted storage. Give reviewers only the permitted source material for the agreed sample, excluding predictions and selection decisions. Group all variants and repeated records by game and related edition. Use [protocol C](../../RECOMMENDATION_EVALUATION.md#c--requirements) and the [existing blank template](../g1a/templates/requirements.csv). Freeze the strata, adjudicated labels, boundaries and hashes under independent custody before scoring. Keep any source text, reviewer data and per-title predictions private. Authored controls and catalogue aggregates cannot provide the two independent judgements.
