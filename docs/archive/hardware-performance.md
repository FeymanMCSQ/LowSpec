# LowSpec hardware performance model

> Historical record. This page preserves the implementation, benchmarks and
> results from the period it describes. See the [product specification](../PRODUCT_SPEC.md)
> for current requirements and the [deployment guide](../deployment.md) for current commands.

LowSpec now estimates relative CPU and GPU capability for different models and architectures. The hardware reference is built offline from pinned inputs. The private browser prototype uses the existing SQLite catalogue, ingestion and discovery index. There are no additional infrastructure charges.

## Catalogue results

Snapshot `921589ebd591759d3b42c295` contains 154,221 catalogue records. The scan scored all **154,152 titled Windows candidates**. Of the snapshot’s 126,586 Windows minimum records, 126,572 are in that candidate set. Every profile declared the Windows 10/11 runtime and used all genres and budgets. Actionable counts include documented matches, strong estimated matches and matching measured runs averaging at least 30 FPS. The six profiles had zero matching measurements.

| Profile | Before actionable | Documented minimum | Strong estimated | Borderline | Below estimated | Hard failure | Unknown | After actionable |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Core i5-3317U · HD 4000 · 4 GiB | 48 | 69 | 0 | 1,100 | 9,650 | 29,081 | 114,252 | **69** |
| Core i5-8250U · UHD 620 · 8 GiB | 36 | 37 | 0 | 1,779 | 16,997 | 3,784 | 131,555 | **37** |
| Core i7-1165G7 · Iris Xe 96 EU · 8 GiB | 0 | 0 | 7 | 9,571 | 1,329 | 3,567 | 139,678 | **7** |
| Ryzen 7 5800H · Vega 8 · 8 GiB | 4 | 4 | 45 | 11,594 | 1,328 | 3,544 | 137,637 | **49** |
| Core i3-8100 · GT 1030 GDDR5 · 8 GiB | 2,308 | 3,395 | 1,544 | 5,045 | 12,803 | 5,051 | 126,314 | **4,939** |
| Core i5-6500 · GTX 1050 2 GB · 8 GiB | 2,375 | 3,459 | 2,240 | 10,330 | 3,017 | 5,051 | 130,055 | **5,699** |

The legacy scorer reproduced all six starting counts. The new scorer produced 3,836 strong estimates across the profiles, up from seven. The increased documented counts include checking explicit Direct3D feature levels where known and recognizing the core Direct3D 9, 10, 10.1 and 11.1 runtimes under the existing Windows 10/11 selection. Legacy helper DLLs and explicit GPU API support on a specific driver remain separate checks. The 37 UHD 620 and 69 HD 4000 recommendations are all documented matches. [Machine-readable catalogue audit](../../artifacts/lowspec-performance-coverage.json) · [Microsoft feature levels](https://learn.microsoft.com/en-us/windows/win32/direct3d12/hardware-feature-levels) · [Microsoft legacy runtime components](https://www.microsoft.com/en-us/download/details.aspx?id=35)

All four integrated graphics targets were missed. With two memory channels explicitly specified, the same model returns 76, 57, 34 and 284 actionable results for the four integrated profiles in table order. The six headline rows omit channel count and keep the lower scenario at one channel. The channel sensitivity addresses memory bandwidth only. Cooling, package power and GPU contention remain uncertain.

## Why classifications are unknown

The audit matches structured tiers to the original sources and records whether each labelled field is present and whether unresolved text resembles a product name. It assigns the first applicable cause as primary and the next as secondary. It also counts all additional causes. Missing fields include absent or unlabelled records. “Other” includes uncheckable generic text and missing or conditional RAM. Estimates with checkable CPU, GPU and RAM but overlapping ranges have a separate borderline classification. The detailed JSON gives counts and percentages for all ten requested causes, including zeroes, in both runs, with each profile’s own unknown total as denominator.

| Profile | Prior unknown | Current unknown | Ambiguous conditions, primary | Missing CPU, primary | Missing GPU, secondary | Unrecognised model, secondary |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| HD 4000 | 125,023 | 114,252 | 37,454 (32.78%) | 35,835 (31.36%) | 36,533 (31.98%) | 8,487 (7.43%) |
| UHD 620 | 150,332 | 131,555 | 46,810 (35.58%) | 36,411 (27.68%) | 37,161 (28.25%) | 13,457 (10.23%) |
| Iris Xe 96 EU | 150,585 | 139,678 | 50,559 (36.20%) | 36,710 (26.28%) | 37,172 (26.61%) | 13,990 (10.02%) |
| Vega 8 | 150,604 | 137,637 | 49,831 (36.20%) | 36,710 (26.67%) | 37,052 (26.92%) | 13,903 (10.10%) |
| GT 1030 | 146,793 | 126,314 | 46,988 (37.20%) | 36,441 (28.85%) | 37,042 (29.33%) | 12,703 (10.06%) |
| GTX 1050 | 146,726 | 130,055 | 48,158 (37.03%) | 36,679 (28.20%) | 37,046 (28.48%) | 12,186 (9.37%) |

The old model lacked a cross-architecture comparison despite known endpoint architecture on 23,831 to 43,069 unknown rows per profile when counted as an additional cause. The new model supplies numerical comparisons for covered endpoints. The audit now records a missing model specification when it cannot locate an endpoint. Missing required model specs account for 3,303 to 5,710 remaining primary unknowns per profile. Unverified user-side capabilities, including graphics memory or a driver feature, are the primary blocker for 17,567 Iris Xe unknowns. The largest remaining catalogue-wide gaps are missing requirements and ambiguous conditions. Narrower memory and graphics performance bounds matter most for unlocking the already-checkable iGPU rows. Iris Xe and Vega 8 alone have 21,165 borderline profile–game results. These counts describe opportunities for evaluation. Several rows have multiple independent blockers. [All primary, secondary and overlapping causes](../../artifacts/lowspec-performance-coverage.json)

## Hardware reference and provenance

The graph contains **157 CPU IDs and 120 GPU IDs**, including 30 integrated GPUs and three umbrella IDs for retail GPU variants. Of 1,483 CPU and 918 GPU models named in candidate requirements, 151 and 113 have estimates. At least one named CPU endpoint is covered in 23,247 games and one GPU endpoint in 39,663. Both endpoints are covered in 17,395 games, or 13.74% of the 126,572 candidate minimums. That is 75.31% of the 23,097 games with one or more named models in both components. These figures measure hardware reference availability. They include games with unassessed RAM, features or alternates.

| Rank | CPU | Games | GPU | Games |
| ---: | --- | ---: | --- | ---: |
| 1 | Core i5-4590 | 4,016 | GTX 970 | 4,759 |
| 2 | FX-8350 | 2,812 | GTX 1060 | 3,112 |
| 3 | FX-6300 | 1,767 | GTX 960 | 2,502 |
| 4 | Ryzen 3 1200 | 1,328 | Intel HD 4000 | 2,389 |
| 5 | Core i3-2100 | 1,209 | GTX 1050 | 2,239 |
| 6 | Core i3-6100 | 1,170 | Radeon R9 290 | 1,885 |
| 7 | Core i5-8400 | 913 | GTX 660 | 1,863 |
| 8 | Ryzen 5 1600 | 799 | GTX 750 Ti | 1,438 |
| 9 | Ryzen 5 2600 | 667 | Radeon RX 580 | 1,403 |
| 10 | Core i5-4460 | 606 | GTX 1050 Ti | 1,316 |

Each entity includes specification sources, measured or derived fields, and missing data flags. Edges connect GPUs to retail variants and host-specific iGPU profiles, and CPUs to related architectures and training hardware. All ten models on each list are covered. Each appearance counts distinct AppIDs with the model in any Windows minimum branch. [Complete model rankings](../../artifacts/lowspec-performance-coverage.json) · [Versioned reference](../../prototype/performance/reference.v1.json)

The hardware specification tables adapt Wikipedia contributors’ versioned NVIDIA, AMD and Intel lists, with source revisions recorded in the reference. The adaptations use CC BY-SA 4.0 and are marked as modified. The data links directly to individual Intel and AMD specifications for five host-specific variants. The CPU reference includes released SPEC disclosures under the documented Fair Use rules for derived values. Each record identifies the sponsor, date and original result. SPEC CPU 2006 is retired. SPEC and SPECint are trademarks of the Standard Performance Evaluation Corporation. SPEC has no responsibility for the LowSpec estimates. The catalogue snapshot and independently transcribed gameplay observations are for private evaluation. [Wikimedia Terms](https://foundation.wikimedia.org/wiki/Policy:Terms_of_Use) · [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) · [SPEC Fair Use](https://www.spec.org/products/fairuse/) · [SPEC CPU rules](https://www.spec.org/products/fairuse/spec_cpu/#retired-spec-cpu-2006-benchmark) · [Steam rights audit](../benchmark-and-steam-rights.md)

## Model and decisions

**CPU.** The reference supplies distinct single-thread and multithread indices. The structural baseline uses published front-end decode width, a shared-module divisor for Bulldozer and Piledriver, physical cores, and base and boost clocks. For each of nine calibrated architectures, fit the median of published integer throughput divided by front-end width times effective core count times the geometric mean of nominal clocks. Normalize the medians by their median. The numerical input is the retired SPEC CPU 2006 integer rate base result with one socket, SMT disabled, and one copy per physical core. The code reserves 10 of 41 CPU models for validation. For CPUs without same-architecture anchors, the model uses related-architecture evidence where available and retains the pooled spread. It falls back to a structural estimate elsewhere.

Multithread ranges use base-to-boost clock scenarios and physical-core to logical-thread capacity. The point estimate credits physical cores. Single-thread estimates use the square root of the calibrated rate multiplier and spread to shrink the adjustment toward published decode width. Their illustrative low clock is the greater of base clock and 65% of boost on mobile or 85% on desktop. A further 1.25× cross-architecture sensitivity widens the single-thread relative interval. Those factors are engineering stress assumptions. There were too few usable single-thread anchors to measure these assumptions independently. Same-architecture, same-form-factor comparisons use correlated base and boost ratios. A whole-game CPU match needs both axes. CPU clocks alone do not establish a cross-architecture match.

**GPU.** For a chip with its clock and width documented, compute is lanes × 2 operations per issue × GHz. Texture and pixel resources use their unit count × core GHz where known. The GTX 400/500 series and older NVIDIA parts use their separate shader clock where applicable. Single-issue-equivalent throughput avoids treating an ideal RDNA3 dual-issue workload as typical. Dedicated bandwidth uses pinned GB/s. The iGPU estimate uses 8 bytes per populated 64-bit channel per transfer. The lower scenario uses half the slower one-channel peak to account for CPU contention and the upper scenario uses the faster two-channel peak. The lower active-clock scenario uses the greater of the published base and 55% of boost. Five paired hosts use documented clocks, memory support and power envelopes. Watts are recorded as context, since no measured sustained gaming curve or chassis power reading is available. The archive leaves missing unit counts and unknown base clocks unset.

For compute and bandwidth resources, the selected GPU range evaluates `min(compute, bandwidth × intensity)` at 16 and 64 operations per byte. These endpoints span the compute-to-bandwidth crossover of common rows without inferring a game-specific intensity. Divide the weakest user scenario by the strongest requirement scenario for the lower ratio. Reverse the scenario choices for the upper ratio. Available texture and pixel axes can veto an otherwise strong result when even their favorable ratio is too low. A 2× cross-architecture sensitivity expands the band, with no vendor-specific fitted coefficient. The midpoint estimate uses the geometric mean of available per-resource ratios and is clipped to the evaluated range. GPU variant pairs use the least favorable lower bound and most favorable upper bound. These are engineering ranges with uncertain applicability. They express relative hardware resources and do not convert FP32 throughput to FPS.

The scorer checks each publisher option on its own. An exact documented match takes precedence. Relative lower bound ≥1 is strong, upper bound <1 is below estimated, and a span across 1 is borderline. Unparsed alternatives prevent a definitive estimated failure of a disjunction. Explicit RAM, video memory, Direct3D feature level and supported structured instruction sets are checked independently. Additional ambiguous conditions can block a positive call. Shared memory can satisfy an explicitly shared-capable threshold with a stated available capacity. The scorer leaves ambiguously worded VRAM requirements unresolved on an iGPU. It never derives dedicated VRAM from installed RAM. The existing snapshot collapses many instruction-set or shared-memory phrases into unresolved constraints. The new comparisons do not bypass those flags. The API adds the finer classification and the model version. The browser keeps its existing layout and shows ranges and estimate status in the evidence panel. [Implementation](../../prototype/performance/model.mjs) · [Reference builder](../../prototype/performance/build.py) · [Tier decision code](../../runtime/compatibility.mjs)

## Independent validation

CPU validation uses 10 held-out models with 45 pair comparisons in the same SPEC workload. The fitted multithread axis reached **97.8% ranking accuracy**, **7.9% mean absolute relative error**, and **0.988 Spearman correlation**. It produced a directional decision for 77.8% of the pairs, while its interval contained 86.7% of observed ratios. The combined CPU decision reached 93.3% ranking accuracy, 16.0% relative error and 0.952 Spearman, with 35.6% directional coverage. Closely related CPU bins share an architecture. These results measure interpolation on older integer-throughput systems. Independent single-thread or battery-constrained laptop accuracy is unmeasured.

The existing rendering cohort contains 33 distinct CPU models, with zero direct overlap with the pinned SPEC anchor models. SPEC CPU 2017 has a different workload, and no qualifying single-thread repeat set was found in the inspected disclosures. No SPEC and Blender values were normalized together. Blender GPU runs are rendering evidence, and the Open GPU Benchmarks runs in the fixture do not supply a matched-platform low-end bridge.

The GPU holdout comprises 292 directional pair observations from seven matched graphics tests. It contains AMD and NVIDIA models. Repeated cards and games make the observations correlated. Intel and AMD iGPU ratios remain unvalidated by this controlled holdout.

| GPU candidate | Pairwise ranking | Mean relative error | Macro Spearman | Directional coverage | Observations in interval |
| --- | ---: | ---: | ---: | ---: | ---: |
| Legacy | — | — | — | 0% | — |
| All-resource envelope | 84.6% | 21.6% | 0.867 | 15.8% | 95.9% |
| Two-axis envelope | 81.5% | 29.7% | 0.810 | 25.3% | 91.1% |
| Compute/bandwidth roofline | 85.6% | 28.9% | 0.865 | 25.3% | 91.1% |
| **Selected roofline with texture/pixel checks** | **84.6%** | **21.6%** | **0.867** | **25.3%** | **91.1%** |
| Roofline with 1.5× stress | 85.6% | 28.9% | 0.865 | 56.5% | 83.2% |

The selected model retains the lowest observed point error while making 74 directional decisions, versus 46 for the full envelope. Both agreed with the measurements on every directional decision in this fixture. The narrower roofline made five directional mistakes. DOOM on GTX 1050 and RX 460 reverses their measured order between Vulkan and OpenGL on the same test platform. The broader bands recognize that ambiguity. The independent holdout informed candidate selection and is too small for a final generalization estimate. Its gaming results are not inputs to the coefficients. [2016 GPU charts](https://www.techspot.com/review/1269-nvidia-geforce-gtx-1050/) · [2018 GT 1030 variant tests](https://www.techspot.com/review/1658-geforce-gt-1030-abomination/)

**Gameplay validation.** On 13 independent physical-PC gameplay cases spanning the six hardware families, both legacy and selected models abstained on all seven cases at or above 30 FPS and all six below 30 FPS. There were zero false positives and zero false negatives among decisions because there were zero decisions. Precision, recall on decisions and decision-conditional error rates are undefined. Recall including abstentions is 0%. Unresolved minimums for BioShock Infinite and the 2013 Tomb Raider and separate runtime evidence in the fixture contributed to abstentions. Narrower GPU stress produced one true negative and one false negative across those 13 cases. The four publisher requirement controls independently passed with two documented positives and two documented failures. [Detailed validation cases and metrics](../../artifacts/lowspec-performance-validation.json)

## Manual review of recommendations

| Stratum and title | Profile and outcome | Publisher minimum checked |
| --- | --- | --- |
| Older 3D · XCOM: Enemy Unknown | Vega 8, strong estimate | Dual-core at 2 GHz and 2 GB. The GPU estimate clears the GeForce 8600 GT alternative. [Steam](https://store.steampowered.com/app/200510/) |
| Older 3D · Worms Clan Wars | Iris Xe, strong estimate. HD 4000, borderline | Dual-core and 2 GB. The Windows page lists HD 3000, Radeon HD 4650 or GeForce 8600 GT. Shared memory and architecture differences explain the weaker HD 4000 result. [Steam](https://store.steampowered.com/app/233840/) |
| Popular 3D · Euro Truck Simulator 2 | GTX 1050, strong estimate. HD 4000, hard RAM failure | The 1050 profile clears the Core i5-6400 and the Intel HD 630 graphics alternative with the stated 2 GB. The 4 GiB profile falls short of the 8 GB minimum. [Steam](https://store.steampowered.com/app/227300/) |
| Indie 3D · DUSK | GT 1030 GDDR5, strong estimate. Vega 8, borderline | The publisher lists a 2.4 GHz dual-core CPU, 2 GB RAM, DirectX 9.0 and GeForce 9800 GT or equivalent. [Steam](https://store.steampowered.com/app/519860/) |
| Lightweight 2D · Rainswept | HD 4000, documented minimum | The listed GPU, 1.7 GHz dual-core and 4 GB all match. [Steam](https://store.steampowered.com/app/772290/) |
| Lightweight 2D · Utopia Must Fall | HD 4000, documented minimum | The publisher lists HD 4000, a 1 GHz CPU and 2 GB. [Steam](https://store.steampowered.com/app/2849680/) |
| Obscure indie · Protect Me | Iris Xe, strong estimate | The published HD 2000 branch is visible despite the misspelled equivalent clause. Dual core and 512 MB are explicitly listed. [Steam](https://store.steampowered.com/app/734820/) |
| Counterexample · ENCODYA | UHD 620, documented minimum. Iris Xe, borderline | The publisher explicitly lists i5-8250U and UHD 620. Both Iris Xe substitution bands straddle parity under the unknown memory and power scenarios. [Steam](https://store.steampowered.com/app/1137450/) |
| Counterexample · Counter-Strike 2 | HD 4000, hard RAM failure. All tested 8 GiB configs, unknown | The 8 GB minimum is structured. The combined CPU, VRAM, DirectX and Shader Model 5.0 wording remains unassessed in the snapshot. [Steam](https://store.steampowered.com/app/730/) |

Newer iGPUs can have fewer recommendations than older hardware because the catalogue names older models, same-name checks are direct evidence, and cross-model ranges can overlap. The 7 Iris Xe results and 37 UHD 620 results are therefore coverage figures, not a hardware ranking. Explicit RAM failures are different. Same iGPU names can also conceal genuine performance variation from memory, power and cooling. Average FPS at a particular preset remains separate from publisher minima.

## Reproduction and release status

Run from the repository root using the pinned private snapshot and its existing discovery index.

```sh
python prototype/performance/build.py --check
SNAPSHOT_PATH=dist/921589ebd591759d3b42c295/steam.sqlite
python -m validation.requirement_presence "$SNAPSHOT_PATH" > /tmp/lowspec-requirement-presence.json
node validation/performance-coverage.mjs /tmp/lowspec-requirement-presence.json > artifacts/lowspec-performance-coverage.json
node validation/performance-validation.mjs "$SNAPSHOT_PATH" > artifacts/lowspec-performance-validation.json
python -m unittest discover -s tests
npm test
PLAYWRIGHT_CHROMIUM_EXECUTABLE=/usr/bin/chromium npm run test:e2e
```

The build checks a byte-identical reference generated from the three input tables. Model comparisons are memoized by profile and pair. The SQLite schema and catalogue imports are the existing ones. Verified locally with 18 Python tests, 27 Node tests and 10 Chromium Playwright tests. The browser run covered all six profiles, evidence display, filters, pagination and desktop and mobile layout.

Remaining release blockers are commercially cleared Steam data, controlled gaming anchors spanning Intel and AMD iGPUs, independent CPU single-thread and laptop-power observations, and nonzero classification coverage on a representative low-end gameplay validation set. The prototype and analysis artifacts remain private. [Deployment instructions](mvp.md#run-and-verify) · [Steam rights](mvp.md#steam-data-rights-and-deployment)
