# G2a · slash handling for re-audit

2026-12-17 · [Frozen candidate 0a56a9681db0a5fc8242b86727b11c8002af8403](https://github.com/FeymanMCSQ/LowSpec/commit/0a56a9681db0a5fc8242b86727b11c8002af8403) · [Review branch](https://github.com/FeymanMCSQ/LowSpec/tree/reliability/g2a-requirements) · [Correction diff](https://github.com/FeymanMCSQ/LowSpec/compare/c2b933a2313939500daa6f843626e768c8f94576...0a56a9681db0a5fc8242b86727b11c8002af8403) · [Audit log](../../AUDIT_LOG.md)

**All three reported false compatibilities now return incompatible.** The auditor reproduced the earlier 63 regressions and accepted the sentence, architecture shorthand and OpenGL work on inspection. The current verdict is CHANGES REQUIRED pending independent re-audit.

| Auditor input | Isolated shortfall | G0 | 84c0fe6 | 0a56a96 |
|---|---|---|---|---|
| CPU · 4 cores / AVX2 required. 8 cores recommended. | AVX2 known absent | Compatible | Compatible | Incompatible |
| CPU · 4 cores / 8 threads, AVX2 required | AVX2 known absent | Compatible | Compatible | Incompatible |
| GPU · 4 GB dedicated VRAM / DirectX 11 | 2 GiB dedicated and DX11 present | Compatible | Compatible | Incompatible |

## Why the change works

The earlier CPU exception required a literal force suffix beside one count. Removing an optional tail could strip that suffix. The GPU exception omitted the dedicated flag. Both paths could emit separate branches, allowing a single met attribute to satisfy the component.

The [parser](../../../../steam_pipeline/constraints.py) separates explicit OR branches first. Within each branch it parses slash terms by attribute. Complementary constraints stay on the same device, including cores, threads, instruction support, memory type and API. Competing models, instruction sets or API choices retain their own qualifiers. One group of alternatives can share other mandatory constraints. Two competing lists or overlapping attributes with no clear pairing cause deferral. The [scope pass](../../../../steam_pipeline/scoped.py) keeps optional recommendations local and preserves separators around retained terms. [Normalisation](../../../../steam_pipeline/normalize.py) keeps an unresolved slash list distinct from an absent CPU.

## Paired public checks

[Runner](../../../../scripts/reliability/g2a_slash.py) · [Hardware probes](../../../../scripts/reliability/g2a-slash.mjs) · [Counts and individual errors](results.json) · [Permutation and scope tests](../../../../tests/test_slash_requirements.py)

| Parser | Correct statuses | Missed hard failures | False compatible | False hard failures | Incorrect unknown controls | Optional variants changing parse |
|---|---:|---:|---:|---:|---:|---:|
| G0 and G1b | 50/128 | 61/64 | 60/64 | 3/56 | 8/8 | 27/30 |
| Rejected 84c0fe6 | 58/128 | 62/64 | 62/64 | 0/56 | 8/8 | 6/30 |
| Frozen 0a56a96 | 128/128 | 0/64 | 0/64 | 0/56 | 0/8 | 0/30 |

Ten templates each run unchanged and with three optional suffixes. The 128 decisions reuse those 40 texts. The 64 hard failures remove one mandatory attribute at a time. The 56 positive controls include viable alternatives. Eight controls with no recorded GPU API support must stay unknown. False compatible counts explicit positives among hard failures. Any other failure to reject is also a miss. The corrected candidate gained 78 correct decisions over G0 and 70 over 84c0fe6, with zero losses on these probes.

These are exposed, correlated development cases deliberately concentrated on the defect. They do not establish population accuracy or gameplay performance. In particular, a slash can denote a choice or a list. The parser cannot establish the author's intent in arbitrary prose. Review combinations of branch-specific qualifiers and shared constraints independently. Earlier [Protocol C evidence](../review/HANDOFF.md), [edition challenge](../review/edition-result.json) and [catalogue results](../HANDOFF.md) remain attached to their original candidates. No sealed replay, scoring change or hardware calibration.

## Reproduction and release boundary

Use the handoff checkout with full history, Python 3.13 and Node 24. The public runner extracts G0 `f30bf5a287d317ce7847d9bc51caa00fd84cf63d` and prior `84c0fe627e9abda57d4cc96c8108bdf61574d2bf` from Git. It verifies G1b and G0 parser equivalence and holds the assessor fixed at `eaec767d860eca5286ffd2441f5da0c8fe3b9010`. The new results file has SHA-256 `bf7637dca10f2c016fab616320b5ee8283e8eb1ecffaec97bba89df9eb28f30f` using LF endings.

```sh
python -X utf8 -m unittest discover -s tests -p "test*requirements.py"
python -X utf8 -m scripts.reliability.g2a_slash
python -X utf8 -m scripts.reliability.g2a_clauses
npm run prepare:release
```

21 targeted tests passed. The existing public comparison reproduced the [63 cases](../clauses/results.json) with all 129 expected tuples, all 13 mixed probes and all 36 original controls. The first three commands use public inputs. Release preparation requires the approved cache for snapshot `921589ebd591759d3b42c295`.

The first local preparation verified approved data and passed 62 Python and 79 Node tests. It exited 1 after 23/26 browser tests passed. Two desktop discovery checks (filters and an empty shortlist) and the mobile CSV check exceeded 25 seconds. All three passed on the unchanged Playwright `--last-failed` retry. The separate parity suite passed five checks and [skipped one duplicate API comparison](../../../../prototype/parity/release.spec.mjs#L25) because the API is viewport independent. The verified bundle for 154,152 games was `fe3b2e7730b31f414c2864721860e4b2253543ab66723907e5ecd59ef0e509ab`.

**Full confirmation passed.** On unchanged 0a56a96 the complete local `npm run prepare:release` command exited 0 in a single run. All 62 Python, 79 Node, 26 browser and five applicable parity tests passed. The same one intentional parity skip remained.

**Release blocker** · The [historical rebuild](../history.json) still differs from approved data. Approval enforcement, approved hashes and SQLite files are unchanged. Only the preparation fingerprint changed in the bundle manifest. No G2b work, G1b reopening, production merge, deployment, new release data or expenditure. Await independent review and separate owner authorisation.
