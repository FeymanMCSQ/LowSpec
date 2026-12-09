# Hardware performance implementation

[The product specification](PRODUCT_SPEC.md) governs recommendation behaviour.
This page maps the implementations and explains which observations belong to each.

| Path | Behaviour |
| --- | --- |
| Rebuilt private catalogue | [The approximate assessor](../prototype/performance/assessment.mjs) separates suitability from confidence. It uses central values and scenario bounds, can use partial evidence, and distinguishes estimated shortfalls, known failures and unassessed games. [The full-catalogue query](../web/full-discovery.mjs) scores shared requirement groups and pages all applicable titles. |
| Bundled public serving export | Uses the same approximate assessor and full-catalogue query with the pinned approved requirements. Private enrichment and raw text stay in the separate preview. [Release and preview details](deployment.md) |
| Legacy offline scorer and demo | The offline [explicit requirements scorer](../runtime/compatibility.mjs) and [early prototype](../prototype/discovery.mjs) provide baselines. Some baseline rules require exact or fully resolved evidence for a positive verdict. The demo and earlier serving files use the shortlist path. |
| Earlier numerical model study | The archived report contains the original range construction, lower-bound verdict policy, calibration and before-and-after results. These are the recorded experimental decisions for that study. [Historical hardware performance report](archive/hardware-performance.md) |

## Evidence and assumptions

The [versioned hardware reference](../prototype/performance/reference.v1.json)
records specification links, model variants, measurements, derivations and
missing fields. CPU comparisons use separate single-thread and multithread
estimates. Older generic clock requirements can use a historical throughput
proxy. GPU comparisons model compute and memory bandwidth, with other graphics
resources when available. Integrated GPU estimates include memory and power
scenarios. Shared memory and dedicated VRAM remain separate.

Numeric bands describe modeled hardware resources under assumptions. Direct3D
runtime availability, GPU API support and hardware feature levels are distinct
checks. Measurements apply to their reported hardware, game build and settings.
Blender rendering comparisons remain rendering evidence.

The repaired private scorer's thresholds and catalogue results are described in
[the recommendation repair evaluation](recommendation-repair.md). Its exact
thresholds are implementation details. The policy and evaluation criteria for
future changes are in the [product specification](PRODUCT_SPEC.md).
[Benchmark provenance and rights](benchmark-and-steam-rights.md)
