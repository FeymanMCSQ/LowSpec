# G1a evidence and reproduction

These are implementer results against [G0 f30bf5a](https://github.com/FeymanMCSQ/LowSpec/commit/f30bf5a287d317ce7847d9bc51caa00fd84cf63d). The [hardware summary](hardware-summary.json) includes input digests, per-family counts, the 20 panel rows, host associations, source conflicts, selector checks and CPU bounds. [Exclusions](exclusions.jsonl) has one line for each of the 2,161 distinct typed IDs without a G0 reference. All remain outside comparative admission. See the [audit record](../AUDIT_LOG.md) for review status.

| Measure | G0 | G1a |
|---|---:|---:|
| CPU identities | 2,618 | 2,618 |
| CPU identities with at least a partial supplement | 2,375 | 2,577 |
| CPU identities with a numerical reference | 1,065 | 1,065 |
| GPU identities | 1,353 | 1,353 |
| GPU identities with at least a partial supplement | 798 | 1,083 |
| GPU identities with a numerical reference | 745 | 745 |
| Source graphics labels without an identity link, of 1,039 | 436 | 373 |
| Selector CPUs with a link, including existing overrides | 621 | 677 |
| Panel profiles with two applicable supplements | 7 | 9 |
| Panel profiles with both comparative references | 18 | 18 |

A supplement may consist of a single field such as a rated clock or memory type. A manual model record may exist without a supplement. The reference also contains seven CPU and twelve GPU keys outside the identity tables. Among missing references, CPU supplement coverage rose from 1,310 to 1,512 and GPU coverage from 86 to 359. Twelve further new GPU supplements overlap existing comparisons. No previously present supplement was lost. No feature, bandwidth, instruction set, sustained speed, measurement or comparison is implied by a family label.

## Reading the ledger

- Join by kind and canonical ID to [identities](../../../runtime/device-identities.json) and [specifications](../../../prototype/performance/specifications.json). The identity source alone does not establish field provenance. CPU records cite source URLs. New TechAPI fields also carry the archive slug. Chart corrections list changed fields and superseded values. GPU arrays preserve separate source options. Host entries apply only to the named CPU. The [host manifest](../../../prototype/performance/host-evidence.json) gives field-level attribution.
- `g0` and `reason` each partition the same cohort. Identity-only and matched inputs with no usable fields come first. Shared host scenarios and multiple GPU variants require separate review. Otherwise the first missing field follows the order in [missing()](../../../scripts/reliability/g1a.py). A documented absent turbo needs a separate comparison scenario. `comparisonNotValidated` means the tracked fields are present but family transfer, clocks, power or calibration still need validation. Every ledger row is unsuitable for admission in G1a.
- `missing` is the union of unresolved fields. `variantMissing` follows the exact specification array order. The summary distinguishes missing on **any** versus **every** variant. A field found on one board never supplies another. Identities with no fields count as unresolved. Unknown memory topology leaves dedicated fields unresolved until applicability is established. Known shared hosts have no dedicated VRAM or dedicated bandwidth requirement in this accounting. Intel EUs remain distinct from shader lanes.
- Across 1,553 CPUs, 980 lack a classification, 205 lack cores, 236 lack threads, 56 lack base and 904 lack a verified maximum. Another 21 have an explicitly inapplicable turbo. Among 608 GPUs the **every-variant** counts are 409 architecture, 312 lanes, 287 base, 436 maximum, 396 memory topology, 411 dedicated capacity and 416 dedicated bandwidth. Counts overlap. Six older unmodelled GPU rows have unknown boost despite a repeated base in their legacy clock span. A notebook scenario floor is never the advertised base.
- Families use G0's first matching ID prefix. New CPU supplements include 68 Athlon, 44 Phenom, 38 Core Ultra and 14 Celeron. The 422 added CPU classifications include 85 Ryzen and 72 Core outside Ultra and Core 2. The 573 classified exclusions include 466 source families and 107 retained Intel generation proxies. Among excluded GPUs, 83 Radeon HD and 80 GeForce IDs gained specifications. 113 GPU IDs gained an architecture on at least one variant. All 86 previously rejected architecture sets now have canonical labels. See [vocabulary](../../../prototype/performance/architectures.py) and [tests](../../../tests/test_g1a_hardware.py).
- Product lines like Celeron or A-Series alone remain unclassified. Preserve explicitly reported families and normalise labelled codenames where the pinned data pairs the two. Keep source platform names distinct from legacy model proxies. The two AMD CPU variant collisions remain flagged in `cpuVariantIds`. G0's six ambiguous GPU aliases across three pairs still defer. No new duplicate labels, selector IDs or alias collisions were found.

## Source decisions

The [data register](../../data-sources.md) and [identity provenance](../../../runtime/device-identities.json) document licences and exact input hashes. TechAPI at [cbaa97f](https://github.com/GetTechAPI/TechAPI/tree/cbaa97f431417e44a9146547d8689aad1ab52455/data) and [Video Card Review](https://videocard.review/data) are CC BY-SA 4.0. Selected fields were normalised and combined with attribution. [CalculateBottleneck](https://calculatebottleneck.com/dataset) is CC BY 4.0 and supplies identity information only. Video Card Review and TechAPI rows for the same GPU remain separate if there was no prior usable supplement. DDR or LPDDR type alone does not establish a dedicated allocation. Comparison eligibility remains gated independently of the [Intel Xe architecture names](https://www.intel.com/content/www/us/en/docs/oneapi/optimization-guide-gpu/2025-2/intel-xe-gpu-architecture.html).

Missing core layouts, clocks and host details justified targeted manufacturer checks. [Intel's comparison chart](https://cdrdv2-public.intel.com/843334/Intel-Core-Comparison.pdf) supplied 47 exact processor rows, including 21 explicitly inapplicable turbo entries. Seven rows supersede 11 conflicting fields. Only the aggregate turbo maximum was taken from the conflicting 338H chart row, corroborated by [Intel's product listing](https://www.intel.com/content/www/us/en/products/sku/245531/intel-core-ultra-5-processor-338h-18m-cache-up-to-4-70-ghz/specifications.html). Its inconsistent core split was excluded. The two ambiguous Meteor Lake/Arrow Lake labels remain unresolved. Existing reviewed comparisons and their legacy fallback assumptions remain frozen.

- **9600X** has a Zen 5 family label. Two RDNA 2 compute units imply 128 shaders for this host. AMD's 2,200 MHz graphics frequency has no explicit base/boost distinction. Memory limits depend on DIMM layout. Generic Radeon still defers.
- **N100** has four efficiency cores and no performance cores. The 800 MHz CPU base comes from TechAPI. The 24-EU UHD maximum is 750 MHz and its base remains unknown. A single memory channel is supported.
- **i5-8265U** has an inferred UHD 620 association from the 15 W Whiskey Lake Core i5 rows and Intel's device list. Its 300/1,100 MHz graphics clocks and controller limits apply only to this host. The 128 MB compatibility report and shared memory ceiling establish no dedicated VRAM. The panel's i5-8250U cannot borrow this record.

The 63 new links require a specific graphics label. Seven were already represented through selector overrides. The two inferred host associations above never become automatic links. System memory types and maxima describe controller support, not installed speed, channels or allocation. The six existing model host overrides are unchanged.

## Public replay

Use a Git checkout containing G0, Node 24 and Python 3.12+ from the repository root. The G0 manifest commands belong at the G0 commit. No original downloads, private inputs or live calls are needed for these commands.

```sh
python -m prototype.performance.build --check
python -m scripts.reliability.g1a --check
python -m unittest discover -s tests -p "test_g*.py"
node --experimental-sqlite --test tests/g*.test.mjs
node --experimental-sqlite scripts/reliability/eligible.mjs
python -m scripts.reliability.relevance
node --experimental-sqlite scripts/reliability/gameplay.mjs --check
node --experimental-sqlite scripts/reliability/gameplay.mjs --cases --check
node --experimental-sqlite scripts/reliability/gameplay.mjs --cases --compare
node --experimental-sqlite scripts/reliability/discovery.mjs --check
node --experimental-sqlite scripts/reliability/customer-c002.mjs --check
node --experimental-sqlite scripts/reliability/matrix.mjs --check
```

The eligibility command emits the full public membership sets after checking the frozen digest. The relevance form is ungraded. [Exposed gameplay](gameplay-cases.json) and [paired transitions](gameplay-comparison.json) use pseudonyms derived from existing fixture IDs. They can be linked to those fixtures. All 65 policy decisions match G0. The [C002 replay](customer-c002.json) contains qualitative feedback only. Compare the complete [panel and rankings](../evidence/matrix.json) via the final command. Timing is machine-dependent. The profiles are fixed development cases with no traffic weights or independent gameplay implications.

## Local verification with authorised inputs

Use exact archived copies matching the manifest. Never replace a mismatched input with a current download under the same pin. The [host checker](../../../scripts/reliability/check_host_sources.py) lists the local filenames under `.dist/g1a-source`. The host manifest gives the locator, extraction scope, URL and SHA-256. Three Intel pages blocked direct downloads. Their digests cover the specified rendered selections only. HTML may change even at a pinned revision. Original vendor pages, restricted datasets, archives, private paths and source tables are excluded from the review branch.

```sh
python -m prototype.performance.import_catalogue .dist/source-tech-pinned.zip .dist/source-cpu .dist/source-video.json --check
python -m scripts.reliability.check_recovered
python -m scripts.reliability.check_intel_chart
python -m scripts.reliability.check_host_sources
python -m scripts.reliability.sources --check
npm run prepare:release
```

The PDF checks used pypdf 6.13.3. The final two commands also require the G0 private snapshot, original inputs, serving databases, installed project dependencies and Chromium as described in the [G0 handoff](../HANDOFF.md). No live release verification is authorised. The field verifier independently reads pinned values and units while sharing canonical names. It tests source fidelity. Only a custodian with the [independent evaluation packet](independent-evaluation.md) can establish the later quality evidence.
