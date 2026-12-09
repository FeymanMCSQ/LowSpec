# Recommendation repair evaluation

This report records a measured private implementation. Its thresholds,
test outcomes and publication status apply to that build. Current product
requirements and acceptance criteria are in the [product specification](PRODUCT_SPEC.md).

The private evaluation used the 154,152 named Windows records in snapshot
`921589ebd591759d3b42c295` and a Windows laptop profile with an Intel Core
i5-1240P, Iris Xe 80 EU graphics and 16 GiB RAM. No genre or price filters were applied.

## Coverage by implementation stage

The same validation runner scored all catalogue rows at each stage. Stronger
recommendations and results worth trying are counted separately.

| Stage | Likely or strong | Worth trying | Uncertain or unassessed | Estimated below | Known shortfall |
| --- | ---: | ---: | ---: | ---: | ---: |
| Original scorer, complete Windows catalogue | 3 | 233 | 153,732 | 0 | 184 |
| Repaired scorer, original requirement rows | 1,947 | 8,150 | 124,678 | 19,192 | 185 |
| Repaired scorer, first reparse of publisher text | 2,229 | 13,173 | 118,366 | 20,029 | 355 |
| Final clauses and aliases | 2,331 | 13,067 | 118,150 | 20,247 | 357 |

Previously the website exposed the 236 likely and borderline matches from its
profile index. The repaired All evidence view returns all 154,152 eligible
records. The last page is 6,423 at 24 games per page. Exact title and AppID
search can surface games in any verdict.

## Ranked causes of omission

Counts below group each title outside the final recommendation and worth-trying
views once. Component reasons within a title can overlap.

| Primary reason | Count | Resolution applied |
| --- | ---: | --- |
| CPU and graphics checks remain inconclusive | 57,953 | Added model and family resolution, preserved alternatives, scored known parts, and kept games discoverable. |
| No Windows minimum requirements in the pinned sources | 27,580 | Retained titles as unassessed. Positive assessments require evidence. |
| Estimated performance below listed requirements | 20,247 | Used the model range and central estimate. These titles remain visible under All evidence. |
| CPU check remains inconclusive | 12,253 | Parsed compound clocks and instructions, added documented CPU specs, and used an explicitly labeled historical throughput proxy for older generic clock requirements. |
| Graphics check remains inconclusive | 9,641 | Recovered video memory, shader and API clauses, shared-memory cases, and manufacturer-backed aliases. |
| CPU, graphics and system memory checks remain inconclusive | 7,387 | Kept the original clauses and exposed partial evidence. Ambiguous conditional memory amounts remain unresolved. |
| Other partial or documented shortfall cases | 3,693 | Kept viewable verdicts and preserved documented failures, including insufficient system RAM. |

The first audit of 126,586 selected Windows minimum records found 19,918
unresolved CPU fields mentioning clock speed, 14,943 unresolved GPU fields
mentioning an API or feature level, and 14,329 unresolved GPU fields mentioning
video memory. These pattern counts overlap. Older free-form text and unsupported
alternatives remain available in the private requirements database. The selected
publisher text is also available under Technical evidence on the game page.
The regression sweep recovered the five previously recognized CPU clauses
and 38 of the last 40 graphics clauses with missing structured values.
The remaining two are the Windows-version-specific listings for AppIDs 47810
and 60800. Their graphics alternatives differ by OS and remain visible in the
publisher text. The engine keeps ambiguous shared graphics-memory qualifiers
separate from documented failures.

## Estimation and validation

- The engine evaluates CPU, graphics and RAM per requirement variant. A single
  adapter must satisfy the constraints in its own branch. Known RAM, required
  dedicated graphics memory and directly verified capability shortfalls remain
  distinct from estimates and missing data.
- Suitability carries lower, central and upper modeled values when available.
  Confidence separately describes documented, estimated, limited, or unassessed
  evidence. The Likely threshold uses a central margin of at least 1.2 and a
  lower scenario of at least 0.65 when a comparison is present. These are ranking
  thresholds and carry no statistical calibration.
- Historical clock estimates use documented older CPU anchors and assumed
  sustained single-thread scenarios. Intel's published P-core base and maximum
  rates remain separate. Shared graphics capacity uses scenarios that reserve
  memory for Windows and the game. Driver allocation and memory channels can
  change the usable capacity and bandwidth.
  [Intel processor brief](https://download.intel.com/newsroom/2022/ces2022/12th-gen-intel-mobile-product-brief.pdf#page=8)
  · [Microsoft graphics-memory accounting](https://learn.microsoft.com/en-us/windows-hardware/drivers/display/calculating-graphics-memory)
  · [Microsoft feature-level documentation](https://learn.microsoft.com/en-us/windows/win32/direct3d11/overviews-direct3d-11-devices-downlevel-intro)
- Stardew Valley and Terraria returned Likely playable. Undertale, FTL, Papers,
  Please, Celeste, Portal 2, Half-Life 2, Hollow Knight and Dead Cells returned
  Worth trying. Cyberpunk 2077, Starfield, The Last of Us Part I and Black Myth:
  Wukong returned Below estimated requirements.
- The 14-case suite had 14 substantive assessments, zero abstentions, and zero
  positive or negative mismatches against the publisher-based expectations.
  The suite records independent evidence where available. Nearby laptop
  reports for lightweight games and a same-GPU-class Cyberpunk benchmark
  corroborate direction under their own conditions. The exact profile had no
  matching measured runs in the local catalogue, so a measured false-positive
  or false-negative rate for the full catalogue is unavailable.
  [Validation cases and sources](../validation/recommendation-cases.json)
  · [Notebookcheck Iris Xe 80 EU benchmarks](https://www.notebookcheck.net/Intel-Tiger-Lake-U-Xe-Graphics-G7-80EUs-GPU-Benchmarks-and-Specs.466209.0.html)

## Verification and reproduction

The private API returned all 154,152 records and the last full-catalogue page.
The first repaired implementation took about 28 seconds for the first results
and 21 seconds for the last page on the test machine. The compact covering
index and shared assessment cache reduced those observed requests to about
4.5 seconds and 1.0 second respectively. Chrome desktop and mobile verified
full Windows hardware names, title lookup, game detail and original requirements.

## Gameplay comparison of the original public and repaired private inputs

The tiered recommendation and full title search paths now work with the
approved public export and the rebuilt private catalogue. Independent
validation used the 13 previously sourced gameplay readings at their
recorded settings and a 30 FPS threshold. Seven readings were playable
and six fell below the threshold. The RAM-only baseline recommended a
game when the stated minimum RAM was satisfied.

| Decision policy | Correct positive | Incorrect positive | Missed playable through abstention | Missed playable through below verdict |
| --- | ---: | ---: | ---: | ---: |
| Original public inputs, likely or strong only | 0 | 0 | 5 | 2 |
| Private catalogue, likely or strong only | 0 | 0 | 5 | 2 |
| Original public inputs, including Worth trying | 1 | 0 | 4 | 2 |
| Private catalogue, including Worth trying | 3 | 2 | 2 | 2 |
| RAM-only baseline, either catalogue | 6 | 5 | 1 | 0 |

The holdout includes outcomes that change with resolution and across laptops
with the same reported hardware. It measures agreement at the reported
settings. The private preview passes catalogue and browsing checks, with
substantial remaining uncertainty in real gameplay prediction.
[Reproduce with the existing gameplay fixture](../validation/serving-holdout.mjs)

## Compatibility data promoted to the public release

The public release now uses the repaired requirements and CPU release-era
buckets. All 154,152 Windows AppIDs match the private preview on those inputs.
For the i5-1240P test profile, the public counts rose from 1,389 to 2,331
likely matches and from 8,227 to 13,067 Worth trying. The private gameplay
holdout above now applies to both builds.
[Public export procedure](deployment.md#public-vercel-site)

See [private build commands](deployment.md#build-the-repaired-recommendation-catalogue).
Run `validation/recommendation-audit.mjs` with the previous serving database
followed by one or more repaired serving databases to reproduce the stage
counts, the per-game verdicts, and the overlapping exclusion details.
