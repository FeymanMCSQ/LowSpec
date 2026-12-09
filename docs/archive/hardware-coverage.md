# Hardware compatibility coverage and validation

> Historical record. This page preserves the implementation, benchmarks and
> results from the period it describes. See the [product specification](../PRODUCT_SPEC.md)
> for current requirements and the [deployment guide](../deployment.md) for current commands.

Measured December 8, 2026. The existing 154,221-AppID catalogue and all **126,586 Windows minimum source records** were retained. The AppID denominator is the pinned FronkonGames catalogue. The baseline is `8faff19fcdb26308e678a02b` and the current snapshot is `ff354e636dffd963f20ef4f1`. [Current coverage JSON](../../dist/ff354e636dffd963f20ef4f1/coverage.json) · [Baseline report](coverage.md)

## Before and after

| Windows minimum measure | Before | After |
| --- | ---: | ---: |
| Minimum source records | 126,586 | 126,586 |
| An explicit named CPU option | 24,567 | 29,430 |
| An explicit named GPU option | 41,845 | 45,857 |
| Parsed RAM | 114,064 | 116,542 |
| Named CPU, named GPU and RAM with no unresolved additional hardware condition | 14,223 | 21,121 |
| All three structured, including a checkable generic threshold | 14,223 | **32,017** |
| All three with CPU and GPU Blender reference names | 185 | 267 |
| Defensible gaming performance comparisons for both CPU and GPU | 0 | **0** |
| Licensed measured game observations | 0 | **224** |

A record is structured when each component has a checkable requirement and the parser identifies no unresolved extra hardware condition. A branch can contain a named part or an explicit numerical or feature threshold. Profiles still need the corresponding capabilities for a compatibility verdict. The total rose by **17,794** and reached **25.3%** of games with Windows minimum source records. The provisional targets of 50,000 resolved games and 10,000 with defensible performance comparisons were both missed. The comparison deficit is a measured source coverage limitation. [Benchmark provenance](../benchmark-and-steam-rights.md)

| Named GPU option in a Windows minimum | Before | After |
| --- | ---: | ---: |
| Intel HD 4000 | 2,350 | 2,391 |
| Intel UHD 620 | 336 | 384 |
| Iris Xe with 80 or 96 EUs | 0 | 2 |
| Radeon Vega 8 | 88 | 172 |
| GT 1030 family | 539 | 562 |
| GTX 1050 desktop and mobile | 2,160 | 2,244 |

A game can list multiple models. These are counts of parsed references and include records that still need other evidence. The aliases retain DDR4 and GDDR5 GT 1030 variants, laptop versus desktop GTX names, and Iris Xe EU counts. Bare family names remain unknown when they do not establish a checkable performance threshold.

## Ranked baseline parsing gaps

The audit revisits the raw source actually selected for each of the **126,586 Windows minimum records**. Counts below overlap because a row can contain several patterns. Generic clock speed and core counts are separate from uniquely named models. [Full audit JSON](../../dist/windows-requirements-audit.json)

| Component | Most common unresolved patterns, largest first |
| --- | --- |
| CPU, 102,019 unresolved | Clock speed **49,232** · Core or thread counts **18,991** · Other labelled expressions **18,322** · Family only **10,521** · Missing or unlabelled **9,891** · Named model syntax **9,147** · Instruction set or bitness **6,473** |
| GPU, 90,680 unresolved or VRAM unassessed | Video memory **27,609** · API or feature-level wording **22,200** · Missing or unlabelled **18,261** · Named model syntax **16,116** · Other labelled expressions **15,638** · Generic integrated graphics **8,486** |
| RAM, 12,522 unresolved | Missing or unlabelled **8,643** · A memory unit in an unresolved expression **3,733** · Additional hardware notes **2,718** · Alternatives or conditions **158** |

Parsing gained **33,830 CPU**, **23,158 GPU**, and **2,478 RAM** component records under the audit's baseline-to-current comparison. The stricter parser moved **9 previous CPU** and **79 previous GPU** component resolutions to unknown. The CPU cases had promoted parenthesized recommendations into minimum options. The GPU cases include unsupported qualifications inside parentheses or a trailing VRAM threshold whose scope across alternatives is unclear. No RAM component regressed.

The new rules preserve explicit CPU core count, thread count and clock thresholds, scoped GPU alternatives and VRAM, binary RAM units including KiB, and Direct3D feature levels separately from DirectX runtime and GPU API support. RAM and VRAM fields with legacy labels such as “Video Card Memory” are now distinguished. Model names and architecture support are kept separate from inferred performance.

## Independent low-end validation

The holdout contains **13 measured game and hardware cases across ten reviewed builds**. It covers HD 4000, UHD 620, Iris Xe 96 EU, Radeon Vega 8, GT 1030 DDR4, and GTX 1050 Mobile. Each case records a review configuration, game AppID, source locator, settings, and observed average FPS or a source-stated bound. Review measurements are evaluation data. The scorer does not ingest them. [Holdout cases and source links](../../validation/low-end.json) · [Case-level results](../../dist/low-end-validation.json)

For the measurement check, a positive is at least 30 average FPS at the cited settings. Seven cases were positive and six were negative. This measures agreement with the chosen settings on historical review builds. It cannot establish catalogue-wide accuracy or present-day game performance.

| Validation | Snapshot | True positives | True negatives | False positives | False negatives | Unknown |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Independent game measurements, 13 cases | Before | 0 | 0 | 0 | 0 | 13 |
| Independent game measurements, 13 cases | After | 0 | 0 | 0 | 0 | 13 |
| Publisher-requirement controls, 4 cases | Before | 1 | 2 | 0 | 0 | 1 |
| Publisher-requirement controls, 4 cases | After | 2 | 2 | 0 | 0 | 0 |

All seven playable and all six below-threshold measured cases remained unknown. Gaming accuracy is undefined because there were zero classified measured cases. The four documentary controls are constructed exact model or RAM checks against publisher-published facts. They measure agreement with listed requirements, independently of measured gaming performance. The parser now resolves the publisher-listed desktop configuration for Shadow of the Tomb Raider, and it recovers the published 2 GiB minimum for BioShock Infinite for four measured cases. The two UHD 620 BioShock runs used the same stated CPU, GPU, RAM size and settings and returned 18.3 and 32.6 FPS on different machines.

## Verification and cost

- **33 automated tests passed** across Python and Node, including new parsing and alias cases, VRAM scoping across adapters, DirectX, rendering evidence isolation, source provenance and SQL replay.
- The current SQLite snapshot is **112,500,736 bytes**. The SQL export is **83,464,154 bytes**. Local workerd imported all **1,057 statements** and matched the row counts of all seven tables. The largest statement was 79,997 bytes.
- Independent full rebuilds produced identical artifact hashes. [Checksums](../../dist/ff354e636dffd963f20ef4f1/checksums.json)
- Acquisition, audit, scoring, rebuilds and import verification ran locally at zero additional infrastructure cost. The Steam snapshot remains for local evaluation while commercial reuse rights are verified.
