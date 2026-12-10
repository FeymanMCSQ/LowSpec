# Customer reliability repair

The December 11, 2026 repair covers the shared catalogue and game pages.
The production release uses the same metadata, hardware normalization and
assessment code as private evaluation.

## Causes and repairs

- The pinned CSV has 8,547 empty descriptions. Cyberpunk 2077 is one of them.
  Steam's About section can consist entirely of media. The fallback reads
  usable official Steam text, with a source-linked cache for popular gaps
  and a bounded lookup for other missing descriptions.
- Confirmed hardware used tab-only storage. It now persists locally across
  pages, tabs and visits, with migration from existing tab storage and
  cross-tab updates. Changing specs on a game page preserves return filters.
- Game pages previously redirected hardware editing to the homepage.
  Their shared model selector and report parser now run in a local dialog.
  Results explain the main assessment and retain expandable evidence.
- Broad genre membership previously depended on the publisher genre list.
  Leading gameplay tags now supplement that list. Nine additional subgenres
  are indexed. Tail mood tags retain their weaker treatment.
- The specification importer discarded useful CPU architecture information
  and dedicated GPU capacity. The regenerated reference covers 1,072 CPUs
  and 757 GPUs, compared with 506 and 244. Identity coverage is broader.
  Existing verified TechAPI graphics specifications add notebook GPUs.
  Notebook estimates expose a wider power scenario in their evidence.
  Inferred capability and ambiguous-capacity floors establish passing
  checks up to that floor. They never establish an unsupported mandatory
  shortfall above it.
- Low-resource games could pass available checks and still be unassessed.
  Basic legacy graphics or low video-memory requirements can now support a
  qualified Worth trying result when CPU and RAM checks also support it.
  Confidence follows nested evidence independently of recommendation
  eligibility. Known failures and absent requirements remain explicit.

## Verification

The same unfiltered Windows catalogue was queried before and after the repair.
Stronger matches include the Likely and Strong match categories.

| Selected PC | Earlier stronger matches | Current stronger matches | Earlier Worth trying | Current Worth trying |
| --- | ---: | ---: | ---: | ---: |
| i5-1240P, Iris Xe 80 EU, 16 GiB | 2,331 | 2,472 | 13,211 | 20,398 |
| Ryzen 5 5600, RTX 3060, 16 GiB | 4,633 | 5,853 | 27,171 | 42,824 |
| i7-13700K, RTX 4060, 32 GiB | 2,849 | 13,168 | 10,516 | 37,075 |
| i5-8250U, UHD 620, 8 GiB | 2,162 | 2,217 | 8,788 | 15,936 |

The release gate checks unit regressions, the complete catalogue, public and
private API parity, and desktop/mobile browser flows. The regression cases
include Cyberpunk descriptions, twenty real game metadata records, setting
specs directly on a game page, a second tab, reload, title search, genre
filters, recommendation evidence, missing artwork and return navigation.

Catalogue counts measure coverage of the snapshot. They provide no new
gameplay measurements or FPS guarantees. Hardware ranges retain their
documented assumptions. Some games lack usable requirements or publicly
available descriptions. [Product specification](PRODUCT_SPEC.md)
