# G1a — READY_FOR_INDEPENDENT_REVIEW

**Decision requested** · Independently review hardware evidence recovery, normalisation and the G0 corrections. All G1a tests and measurements below are implementer results. No independent G1a verdict has been recorded. Safi retains the progression decision.

| Review item | Frozen identifier |
|---|---|
| Production baseline from G0 | [13984c39a024fa756dcd559a1f8a3b920aa7ba94](https://github.com/FeymanMCSQ/LowSpec/commit/13984c39a024fa756dcd559a1f8a3b920aa7ba94) · snapshot `921589ebd591759d3b42c295` |
| G0 comparison parent · conditional pass | [f30bf5a287d317ce7847d9bc51caa00fd84cf63d](https://github.com/FeymanMCSQ/LowSpec/commit/f30bf5a287d317ce7847d9bc51caa00fd84cf63d) |
| G1a candidate | [cd009a1e6aa8f5fc298fb067d974faf5c7ed0c1b](https://github.com/FeymanMCSQ/LowSpec/commit/cd009a1e6aa8f5fc298fb067d974faf5c7ed0c1b) |
| Review | [reliability/g1a-hardware](https://github.com/FeymanMCSQ/LowSpec/tree/reliability/g1a-hardware) · [candidate diff](https://github.com/FeymanMCSQ/LowSpec/compare/f30bf5a287d317ce7847d9bc51caa00fd84cf63d...cd009a1e6aa8f5fc298fb067d974faf5c7ed0c1b) · [frozen evidence](https://github.com/FeymanMCSQ/LowSpec/tree/cd009a1e6aa8f5fc298fb067d974faf5c7ed0c1b/docs/reliability/g1a) |

The later documentation commit records these identifiers. The owner authorised G1a, framework corrections and a sanitised branch push with any automatic preview. No recalibration, expanded model admission, ranking change, production promotion, paid service or later gate work was authorised. Additional spend was zero.

## Acceptance evidence

| Check | Implementer result and review path |
|---|---|
| All missing references | [2,161 rows](exclusions.jsonl) cover 1,553 CPU and 608 GPU exclusions once each. [Summary](hardware-summary.json) partitions reasons and counts overlapping missing and inapplicable fields. 41 CPUs and 249 GPUs still lack a supplement. |
| Meaningful recovery | Of 2,618 CPU and 1,353 GPU identities, supplements rose from 2,375 to 2,577 and 798 to 1,083. That includes 202 CPU and 273 GPU additions on excluded IDs, plus 12 on previously referenced GPUs. [Ledger guide](README.md) explains families, field counts and scope. |
| Normalisation and integrity | [Vocabulary](../../../prototype/performance/architectures.py) and [field selection](../../../prototype/performance/recovery.py) added classifications to 422 CPU and 113 GPU IDs among exclusions. Existing Intel generation proxies remain labelled. The [tests](../../../tests/test_g1a_hardware.py) cover ambiguous labels, missing clocks, zero performance cores, shared memory and archive pins. |
| Provenance and verification | [Source register and exact commands](README.md#source-decisions) · [host terms, fields and hashes](../../../prototype/performance/host-evidence.json) · [run counts](runs.json). Pinned CC BY-SA 4.0 inputs supplied most fields. The CC BY 4.0 input remains identity-only. Checked 377 CPU and 898 GPU numeric fields, 63 new links, 47 chart records and 12 host source digests. Manufacturer extracts retain factual fields only. Original pages, archives, chart tables and private snapshots remain local. |
| Duplicates, collisions and link scope | Two existing AMD CPU variant collisions are identified. Six GPU alias rows still defer across three pairs. No new ambiguous aliases or duplicate selector IDs or labels. New identity links yield 56 additional effective selector links. Inferred 9600X and i5-8265U pairings remain host evidence. [Checks](../../../tests/g1a-hardware.test.mjs). |
| Comparative integrity | [Builder](../../../prototype/performance/build.py) and [G0 comparison](../../../scripts/reliability/g1a.py) reproduce every numerical reference. Only the supplemental input digest changes. Identity reference coverage stays at 1,065 CPUs and 745 GPUs. All excluded records remain unsuitable for admission pending review, including 225 CPU and 80 GPU records with all tracked fields. |
| H4 | The same 56 of 57,174 ordered pairs violate bounds. The [regression](../../../tests/g1a-hardware.test.mjs) pins all affected IDs by digest and i5-12450H vs i7-1255U at 1.40177 above 1.17647. No new violations. Repair belongs to G1b. |
| Fixed panel | Profiles with two applicable supplements rose from 7 to 9 of 20, adding C001 and N100. Comparative support stayed at 18 of 20. The complete [frozen matrix](../evidence/matrix.json) matched, including eight ranking queries and both zero-positive profiles. No traffic inference or gameplay improvement claim. |

## G0 findings

- **A01 remains open.** [Independent evaluation material](independent-evaluation.md) includes blank custody and scoring forms for the later reviews. No sealed observations or independent grades were acquired.
- **A02 corrected for review.** The [scorer](../../../scripts/reliability/relevance.py) checks new AppIDs against [verified Best membership](../../../scripts/reliability/eligible.mjs), hard filters and the applicable year requirement. [Tests](../../../tests/test_g0_relevance.py) reject invalid additions. The original 391 development pairs remain unchanged.
- **A03 supplied.** [Opaque case decisions](gameplay-cases.json) and [G0 to G1a transitions](gameplay-comparison.json) match for all 13 exposed cases across five policies. Their IDs are reproducible and linkable to the development fixture. No restricted raw gameplay data is included.
- **A04 supplied.** [C002](customer-c002.json) reproduces all three uncertainties. Two smooth-play reports remain qualitative and Trials has no reported outcome. [Issues](../ISSUES.md) assigns the assessment and bounded 720p Low question to G2 and ranking, recency and presentation to G3/G4. Customer failures remain open.

## Replay, limits and challenges

Follow the [public commands](README.md#public-replay) at the exact candidate. A clean local clone without private data passed 21 Python and 15 Node tests, the eligibility and comparison checks, both customer traces and the complete matrix. [Local checks](README.md#local-verification-with-authorised-inputs) passed including archive regeneration and the historical private aggregate replay. On Windows with Node 24.24.0 and Python 3.13.1, `npm run prepare:release` passed 41 Python, 61 Node, 24 browser and five parity tests. These counts overlap the public tests. One duplicate mobile API parity test was intentionally skipped because the check is viewport-independent and passed on desktop. No live verification or deployment.

No regression was observed on those inputs. Partial clocks, corrected core counts and new adapter links can affect untested profiles. Source fidelity alone cannot establish device correctness or gameplay. Three Intel page digests cover specified rendered selections. The legacy proxies, original clock fallbacks, unresolved variants and absence of independent labels limit further claims.

Challenge the missing 235HX base, a dual-source GPU with disagreeing fields, the 338H maximum versus split, an ambiguous Iris Xe name without EU count, UHD 620 on the panel's different host, and C001 with a discrete adapter. Check that N100 never inherits performance cores or dedicated VRAM. Try a valid Best nomination, a genre mismatch, a pre-2020 Horror title and a nonexistent AppID. Return a verdict with executed checks and inaccessible evidence to Safi. Await his decision before any G1b work.
