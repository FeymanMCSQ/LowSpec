# Coverage and verification

> Historical record. This page preserves the implementation, benchmarks and
> results from the period it describes. See the [product specification](../PRODUCT_SPEC.md)
> for current requirements and the [deployment guide](../deployment.md) for current commands.

Measured on December 8, 2026 for snapshot `8faff19fcdb26308e678a02b`. The denominator is **154,221 distinct AppIDs** in the December 6 Fronkon Games release. The build retained every AppID, including two with missing titles. **146,223** AppIDs have at least one preference label. A complete live Steam catalogue count was unavailable. [Machine-readable coverage](../../dist/8faff19fcdb26308e678a02b/coverage.json)

## Requirements coverage

| Platform and tier | AppIDs with a source record | Named CPU | Named GPU | Parsed RAM | All three without additional conditions |
| --- | ---: | ---: | ---: | ---: | ---: |
| Windows minimum | 126,586 | 24,567 | 41,845 | 114,064 | 14,223 |
| Windows recommended | 83,410 | 16,840 | 30,219 | 59,246 | 10,487 |
| macOS minimum | 10,193 | 70 | 1,039 | 6,819 | 32 |
| macOS recommended | 5,227 | 63 | 483 | 2,410 | 27 |
| Linux minimum | 7,655 | 131 | 641 | 4,522 | 52 |
| Linux recommended | 4,457 | 100 | 392 | 1,722 | 45 |

Windows minimum source coverage is **82.08%** of the snapshot. Windows minimum CPU, GPU and RAM coverage is **15.93%**, **27.13%** and **73.96%**, respectively. **9.22%** have all three parsed without an additional hardware condition. The selected source can supply text that describes a generic class or an unsupported expression, so raw text coverage is higher than parsed coverage.

| Input | Source rows | AppIDs joined to the catalogue | Selected Windows minimum | Selected Windows recommended |
| --- | ---: | ---: | ---: | ---: |
| Steam Full Market Dataset | 220,702 | 126,243 | 125,994 | 83,052 |
| PCGameBenchmarks | 16,811 | 14,570 | 355 | 179 |
| Nik Davis Steam Store Games | 27,319 | 24,390 | 237 | 179 |

The two supplements contributed **592 additional Windows minimum records**. Nik Davis supplied all macOS and Linux records in the table above. Fronkon Games lists native support for 154,154 Windows, 26,283 macOS and 20,049 Linux AppIDs.

## Hardware evidence

The two CC0 extracts supplied **18,253 unique submissions**. **18,040** were eligible for **73 cohorts across 33 CPU and 40 GPU models**. The benchmark coverage excludes 213 submissions for an ambiguous GPU variant. Each cohort also has a minimum sample threshold.

The Windows minimum tier contains **755** AppIDs with at least one benchmarked CPU model and **4,209** with at least one benchmarked GPU model. **185** have both kinds of benchmarked reference plus parsed RAM and no extra hardware conditions. Matching a user's device through a proxy also requires a common test version and backend. Actual game performance accuracy was not measured. [Sources and licenses](../data-sources.md)

## Verification

- **24 automated tests passed**, split evenly between Python and Node. They cover ingestion, source hashes and priority, table joins, hardware names, RAM, scores, unknown verdicts, ranking, and SQLite SQL replay.
- Independent full rebuilds produced identical artifact SHA-256 hashes. The SQLite snapshot is **95,072,256 bytes** and the D1 SQL export is **68,525,561 bytes**. [Artifact checksums](../../dist/8faff19fcdb26308e678a02b/checksums.json)
- A full SQL replay in SQLite reproduced every row in all six tables. Integrity and foreign key checks passed.
- The local D1 engine in workerd 1.20261203.1 imported all **868 SQL statements** in batches and reproduced the row counts of all six tables. A parameterized game and requirements lookup returned the expected result. The largest statement was **79,997 bytes**. Hosted D1 import and production usage remain unverified.
- The real-data CLI smoke test scored **ENCODYA** as compatible for a listed Core i5-8250U and Intel UHD 620 with 8 GiB RAM, incompatible against minimum RAM with 2 GiB, and unknown with a generic GPU name. It also checked recommended requirements, an absent AppID, and preference-ranked results.
