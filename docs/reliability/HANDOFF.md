# G0 — READY_FOR_INDEPENDENT_REVIEW

**Decision requested** · Review the baseline and measurement framework. No candidate verdict or authority to progress has been granted. All newly reported runs are implementer results. Safi relayed prior independent findings on the production baseline.

| Reference | Frozen scope |
|---|---|
| [Production baseline](https://github.com/FeymanMCSQ/LowSpec/commit/13984c39a024fa756dcd559a1f8a3b920aa7ba94) | `13984c39a024fa756dcd559a1f8a3b920aa7ba94` |
| [Evaluation candidate](https://github.com/FeymanMCSQ/LowSpec/commit/a7dd522b3fc49e54cb44f0b3a35d8c548bd3f0b5) | `a7dd522b3fc49e54cb44f0b3a35d8c548bd3f0b5` |
| [Review diff](https://github.com/FeymanMCSQ/LowSpec/compare/13984c39a024fa756dcd559a1f8a3b920aa7ba94...reliability/g0-baseline) | `reliability/g0-baseline`. The following documentation commit records this handoff and review state. Review the branch head for both. |
| Observed production on 2026-12-14 | [Marker](https://lowspec-azure.vercel.app/release.json) matched the baseline, local bundle and frontend. [Recorded response fields](evidence/runs.json). Snapshot `921589ebd591759d3b42c295`. Live responses can change. |

**Scope** · G0 diagnostics, measurements, independent evaluation design and governance only. Added the [session pointer](../../AGENTS.md), [protocol](../RECOMMENDATION_EVALUATION.md), [programme records](STATE.md), [offline scripts](../../scripts/reliability) and four G0 test files. No application code, thresholds, inputs, production configuration, release tests or historical fixtures were revised. No production deployment or additional expenditure. No known product regression from this change. The product failures remain open.

## Evidence against G0 criteria

| Criterion | Evidence and limits |
|---|---|
| Freeze production and audit current paths | [Manifest](evidence/baseline.json) and [architecture decisions](DECISIONS.md). Same production revision and identical serving files. The code diff is independently checkable. |
| Recompute data and model coverage | [Hardware](evidence/hardware.json), [raw joins](evidence/hardware-ingestion.json), [catalogue and profile matrix](evidence/matrix.json), [source replay](evidence/sources.json). Exact ID counts reconcile with earlier reference totals through seven extra CPU and twelve extra GPU references. |
| Record defects and reproduce customer failure | [Issue register and six-title explanations](ISSUES.md), [C001 trace](evidence/discovery.json) and [browser runs](evidence/runs.json). The observed customer result list was unavailable. The missing Sandbox option could not be reproduced. |
| Provide representative cases and a repeatable comparison | [20 profiles and eight prompts](../../scripts/reliability/cases.json), [gameplay](evidence/gameplay.json), [alternative orders](evidence/baseline.json) and [decision rationale](DECISIONS.md). Curated, unweighted development evidence. |
| Protect future evaluation | [Evaluation protocol](../RECOMMENDATION_EVALUATION.md) defines six suites, custody, uncertainty, failure accounting and zero-cost acquisition. [Judgement tool](../../scripts/reliability/relevance.py) prepares a blind order and scores adjudicated development grades. No sealed cases or actual independent grades yet. |
| Establish future decisions | [Roadmap](ROADMAP.md), [state](STATE.md) and [audit log](AUDIT_LOG.md). Review suggested G1 and G2 splits and proposed acceptance criteria before authorising further work. |

## Baseline versus candidate

The candidate runs the **unchanged** baseline engine. The observed production marker establishes revision identity. Metrics below are local replays of that implementation, with zero serving-code delta. No second live experiment was conducted.

| Metric and scope | G0 baseline | Review candidate |
|---|---:|---:|
| CPU / GPU references among identities | 1,065/2,618 · 745/1,353 | unchanged |
| CPU / GPU supplemental records | 2,375/2,618 · 798/1,353 | unchanged |
| Named Windows minima in release | 126,572/154,152 | unchanged |
| C001 Best matches in Sandbox | 0/1,764 | unchanged |
| Strict playable recall, precision | 0/7 · undefined (0/0) | unchanged |
| Including Worth trying, recall and precision | 3/7 · 3/5 | unchanged |
| Independently graded query-title pairs | unavailable | 0/391 graded, pool frozen |

The source snapshot has 126,586 selected Windows minima, including 14 outside the named Windows release. First-source replay found secondary labels omitted on 391/30,275 overlapping titles. This count is unrelated to the judgement pool size. The handpicked 14 publisher controls all agree under inclusive serving, while observed gameplay misses four of seven playable cases. Two directly checked mandatory RAM failures yielded zero positives. Wider mandatory accuracy remains unknown.

The 20-profile scan covers 3,083,040 title-profile pairs. 18/20 profiles have both references. Two have no inclusive matches. There are 492,789 partial decisions and 344,307 partial positives under the protocol's proxy. No relevance scores or customer success rates can be inferred. See [all policy errors, intervals and ranking trade-offs](DECISIONS.md).

## Reproduce from GitHub

Use a clean checkout of the review branch, Node 24 and Python 3.12+. Run from the root. The full portable check passed on a clean Git archive of the evaluation candidate without private data or installed npm packages. It checks the manifest, hardware, gameplay, C001 and the complete profile matrix. A quick check validates text hashes and derived statistics only.

```sh
git rev-parse HEAD
git diff --exit-code 13984c39a024fa756dcd559a1f8a3b920aa7ba94 HEAD -- api prototype runtime steam_pipeline web validation sources.lock.json package.json package-lock.json scripts/prepare-release.mjs scripts/release-bundle.mjs vercel.json
python -m scripts.reliability.baseline --quick
python -m scripts.reliability.baseline --check
python -m unittest discover -s tests -p "test_g0*.py"
node --experimental-sqlite tests/g0-gameplay.test.mjs
node --experimental-sqlite tests/g0-discovery.test.mjs
python -m scripts.reliability.relevance
```

The four Python and five Node checks passed in isolation. The final command prints an ungraded development form. Keep labels and private outputs outside tracked paths. The [matrix](../../scripts/reliability/matrix.mjs) compares the Worker to two full eligible-set orderings. The [trace](../../scripts/reliability/discovery.mjs) checks the full filtered rank order and game-page agreement. The [gameplay harness](../../scripts/reliability/gameplay.mjs) checks duplicate provenance, bound direction and measurement leakage.

Optional local browser verification uses `npm ci`, Chrome or installed Playwright Chromium and a free loopback port 3095. Run `node --experimental-sqlite scripts/reliability/discovery.mjs --browser`. Desktop Chrome and Pixel 7 emulation both matched the first 24 results, selected All after Best and showed the notice. Sandbox was visible in More genres. To cross-check the current public inventory without sending hardware, fetch `/release.json` and `/api/options` on the production origin. Compare revision, snapshot, `genres` and `genreCollections` against [runs](evidence/runs.json).

## Restricted-input verification and test record

Reproduction of the following checks requires the authorised original inputs, outside Git. Existing [deployment instructions](../deployment.md) cover the private database. [Raw hardware evidence](evidence/hardware-ingestion.json) pins the three original hashes for `.dist/source-tech-pinned.zip`, `.dist/source-video.json` and `.dist/source-cpu`. [Source evidence](evidence/sources.json) pins the snapshot and old `.dist/public-complete.sqlite`. Use `data/raw` matching [the lock](../../sources.lock.json). [Historical diagnostics](evidence/runs.json) identify the internal v1 archive. Do not upload originals, private publisher strings or full diagnostic logs.

```sh
python -m prototype.performance.build --check
python -m scripts.reliability.hardware --raw --check
python -m scripts.reliability.sources --check
node --experimental-sqlite validation/serving-holdout.mjs .dist/public-complete.sqlite web/releases/catalogue.sqlite .dist/private-recommendations.sqlite
node --experimental-sqlite validation/performance-validation.mjs dist/921589ebd591759d3b42c295/steam.sqlite
node --experimental-sqlite --max-old-space-size=2048 validation/recommendation-audit.mjs .dist/repair-serving-v1.sqlite web/releases/catalogue.sqlite
python -c "import subprocess,sys; subprocess.run([sys.executable,'-m','validation.requirement_presence','dist/921589ebd591759d3b42c295/steam.sqlite'],stdout=open('.dist/g0-requirement-presence.json','wb'),check=True)"
node --experimental-sqlite validation/performance-coverage.mjs .dist/g0-requirement-presence.json
npm run prepare:release
```

Hardware, source and legacy runs completed. All 13 current public/private gameplay cases agreed. The older offline estimator abstained on 13/13. The separate two-snapshot `validation/evaluate.mjs` comparison lacks the archived December 8 databases locally. Its historical report remains [intact](../archive/hardware-coverage.md).

Windows, Node 24.24.0 and Python 3.13.1. Release preparation passed 30/30 Python, 51/51 Node, 24/24 browser, 5/6 parity with one intentional mobile duplicate skipped by [the viewport-independent API test](../../prototype/parity/release.spec.mjs#L24). Initial sandbox temp-directory failures were resolved by running local checks with the required permissions. An initial matrix comparison treated SQLite row prototypes as differences. Normalising row objects fixed the harness without changing the frozen data. No live release check was requested or run.

Timing is descriptive. [One busy run](evidence/timing.json) took 72,705 ms on first profile search and 1,388 ms on repeat. [One subsequent run](evidence/runs.json) took 1,683 and 464 ms. The isolated Git archive replay took 1,798 and 411 ms. Each run had eight further warm preference queries. The host load varied. These are in-process requests with an initially cold profile cache, without browser, network or production latency claims.

## Rights, challenges and next action

[Source records](../data-sources.md) and [benchmark notes](../benchmark-and-steam-rights.md) govern these inputs. Serving traces use the approved snapshot's normalised minima, review and display fields. Credit FronkonGames, Steam Full Market, PCGameBenchmarks and Nik Davis for the respective inputs. Hardware aggregates adapt TechAPI, Video Card Review and CalculateBottleneck data under the recorded [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) and [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) terms. Attribution, input hashes and applicable first-party links accompany the evidence. Open GPU Benchmarks measurements are filtered and grouped under CC BY 4.0. [Benchmark credit](../benchmark-and-steam-rights.md#hardware-sources). The existing private gameplay transcriptions and rendering data supplied no new distributable raw records.

Ask the independent auditor to challenge ambiguous hosts with multiple adapters, same-family hybrid CPU bounds, dedicated-memory alternatives, the fastest-run selection, absent or conditional RAM and cross-page ordering for high-volume games. Test empty Best with no fallback and add unseen preferences and conflicting scenarios after freeze. Review the assumptions on default DirectX, partial-decision proxy, policy mix and lack of independent labels. **Stop for a G0 verdict and Safi's separate authorisation.**
