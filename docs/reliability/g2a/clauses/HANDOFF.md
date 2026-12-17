# G2a · clause correction for re-audit

2026-12-17 · [Frozen candidate 84c0fe627e9abda57d4cc96c8108bdf61574d2bf](https://github.com/FeymanMCSQ/LowSpec/commit/84c0fe627e9abda57d4cc96c8108bdf61574d2bf) · [Review branch](https://github.com/FeymanMCSQ/LowSpec/tree/reliability/g2a-requirements) · [Correction diff](https://github.com/FeymanMCSQ/LowSpec/compare/4c940eeba580a2077241ec53d5e521fd75d708de...84c0fe627e9abda57d4cc96c8108bdf61574d2bf) · [Audit log](../../AUDIT_LOG.md)

**Both sentence-boundary failures now return incompatible.** With unrelated components matched, a four-core CPU lacking AVX2 fails the instruction requirement. A GTX 660 with 2 GiB fails the dedicated memory minimum. The rejected parser returned compatible in both cases. The auditor's CHANGES REQUIRED verdict remains in force until re-audit.

## What changed

- [Clause scope](../../../../steam_pipeline/scoped.py) · The previous splitter treated an AND as a boundary while looking past the full stop. Sentence and list breaks now isolate the text considered for a recommendation before splitting local conjunctions. The parser protects decimal dots and commas, instruction versions and parenthetical qualifiers, retains offsets, and keeps explicit force in instruction notes.
- [Processor alternatives](../../../../steam_pipeline/constraints.py) · A slash inside x86 and x64 architecture shorthand no longer creates an unknown alternative that can bypass an instruction failure. Architecture itself remains unresolved. A standalone count and explicitly required instruction separated by a slash are conjunctive. Separate processor models and ISA alternatives remain choices.
- [Graphics attributes](../../../../steam_pipeline/constraints.py) · An explicit shared quantity and OpenGL version can coexist on the same adapter, including the standalone capacity / API form. Unknown or ambiguous capacities stay unresolved while the independent API survives. No shared capacity is inferred from system RAM. API extraction alone cannot establish driver support.

## Fresh public comparison

[Cases and runner](../../../../scripts/reliability/g2a_clauses.py) · [All errors and counts](results.json) · [Unit tests](../../../../tests/test_requirements.py)

| Parser | Exact cases | Correct / expected tuples | Correct / extracted | Correct statuses | Missed failures | False compatible | False hard failures |
|---|---:|---:|---:|---:|---:|---:|---:|
| G0 and G1b | 18/63 | 70/129 | 70/75 | 29/63 | 17/46 | 1/46 | 1/17 |
| 684c51a | 24/63 | 75/129 | 75/78 | 24/63 | 29/46 | 14/46 | 0/17 |
| 84c0fe6 | 63/63 | 129/129 | 129/129 | 63/63 | 0/46 | 0/46 | 0/17 |

All previously exact cases and correct statuses survived. A miss counts any failure to report incompatible, including abstentions. False compatible counts only a positive verdict on those probes. An exact case requires the whole expected tuple set, including branch indices and memory type, without extras. All three architecture probes went from unknown to incompatible. All five graphics combinations preserved both shared capacity and OpenGL. Replayed earlier public controls also matched 36/36 original cases (51 tuples) and 13/13 mixed outcomes and tuple sets.

The 63 cases comprise ten separators applied to four field templates, fourteen wording and placement variants, four slash probes and five shared-memory examples. They include the two auditor examples. These correlated, exposed regressions demonstrate improvement over G0 within the suite. They cannot estimate catalogue accuracy. No sealed data was scored, and the [earlier Protocol C result](../review/protocol.json), [edition challenge](../review/edition-result.json) and historical panel remain unchanged. No new independent score or full-catalogue delta is claimed.

## Reproduction and limits

Use a full checkout of the handoff with Node 24.24.0 and Python 3.13.1 on Windows. The public runner extracts G0 and 684c51a from Git, verifies G1b parser equivalence to G0, holds the [assessor](../../../../runtime/compatibility.mjs) fixed at eaec767, and compares with the stored results. No private review packet is needed. Release preparation requires the approved cache for snapshot `921589ebd591759d3b42c295`.

```sh
python -X utf8 -m unittest discover -s tests -p test_requirements.py
python -X utf8 -m scripts.reliability.g2a_clauses
npm run prepare:release
```

Targeted tests passed 17/17. The public replay completed, and the frozen verification matched [results.json](results.json) (SHA-256 of LF bytes `d04fd04dfc1b7c2f2e0107895612b8d2e3a903446d99aed49a4900064008f2bc`). One intermediate comparison process exited with Windows code `0xC0000005` after printing the counts. An unchanged retry with Python fault diagnostics exited 0. The cause is unconfirmed.

Approved-cache preparation verified the data, then passed 58 Python and 79 Node tests. The combined command exited 1 after 22/26 browser checks passed. Four mobile tests exceeded the 25-second timeout (host selection, budget and genre filters, empty intersections and CSV export). All four passed on the unchanged Playwright `--last-failed` retry. The remaining parity suite ran separately with the same approved cache, with five passes and [one intentional skip](../../../../prototype/parity/release.spec.mjs#L25) for the duplicate viewport-independent API comparison. All individual checks were accounted for across runs. No single uninterrupted release pass is claimed.

The verified bundle for 154,152 games was `fe3b2e7730b31f414c2864721860e4b2253543ab66723907e5ecd59ef0e509ab`.

**Historical rebuild reproducibility remains a release blocker.** [Earlier digest rejection](../runs.json) · [Historical comparison](../history.json). The release guard, approval files and SQLite hashes are unchanged. Only the preparation fingerprint changed in the bundle manifest. No G2b work, deployment, production merge, replacement data or spending.

**Requested audit** · Challenge fresh wording, conjuncts around optional phrases, genuine alternatives and graphics constraints with unclear capacities. Assess R2 separately from historical release approval. Keep G0-A01 open for broader accuracy claims.
