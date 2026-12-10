# Genre and hardware coverage

## Classification

The pinned FronkonGames CSV carries tag names in sequence. FronkonGames reads
SteamSpy's tag dictionary and writes its keys in iteration order. The CSV
drops the numeric votes. Live SteamSpy spot checks for Stardew Valley and
Doki Doki Literature Club showed descending votes and the same leading
sequence as the pinned CSV. Later positions can move as voting changes.
Steamworks also describes ordering tags by relevance. LowSpec uses rank bands
as ordinal evidence, with the first five carrying substantially more weight
than the tail. Unordered inputs require corroboration.
[Collector](https://github.com/FronkonGames/Steam-Games-Scraper),
[SteamSpy](https://steamspy.com/about),
[Steamworks tag order](https://partner.steamgames.com/doc/store/tags#orderandweight)

The classifier combines Steam genre fields, gameplay tags, and specific
phrases in store descriptions. A leading cooking or farming signal raises
the evidence required to classify Horror. A central horror premise, such as
survival horror, can establish an overlap. Themes like Halloween, visual
styles like pixel art, and player modes like co-op carry no genre votes.
Crafting and Stealth are surfaced as mechanics. A game can qualify for
multiple collections. Catalogue and hardware ranking continue to order
the filtered titles by the selected view.

The pinned release has **31 collections** spanning 11 broad genres,
18 subgenres, and two mechanics across 144,071 of 154,152 Windows titles.
Eight collections are featured. The remaining collections are available
under **More genres** and in the genre filter. Membership includes
5,579 Horror titles (previously 9,709 on the exact-tag rule),
12,493 Puzzle titles (previously 16,416), 473 Cooking titles, 848 Farming
titles, 3,345 Management titles, 4,175 Visual Novels, 2,954 Interactive
Fiction titles, 9,906 Platformers, 3,069 Roguelikes, 1,850 Survival titles,
866 Crafting titles, 8,519 Shooters, 1,602 Tower Defence titles, and 5,149
Racing titles.

| Game | Previous Horror rule | Current classification check |
| --- | --- | --- |
| Cookie Clicker | Included | Excluded. Incremental gameplay and a secondary horror tag. |
| Cooking Witch | Included | Excluded. Arcade action with horror and comedy themes. |
| Gnomes Garden: Halloween | Included | Excluded. Management and strategy. |
| A Castle Full of Cats | Included | Excluded. Hidden object and point-and-click. |
| Cooking Companions | Included | Horror and Visual Novel. |
| Doki Doki Literature Club! | Included | Horror and Visual Novel. |
| Happy's Humble Burger Farm | Included | Horror and Cooking. |
| Cryptid Farm | Included | Horror and Farming. |
| Ib | Included | Horror. |
| Freddy Fazbear's Pizzeria Simulator | Included | Horror and Simulation. |
| Stardew Valley | Excluded | Farming and Simulation. |
| Portal 2 | Excluded | Puzzle and Platformer. |

These are targeted checks of overlap and known false positives. The table
does not measure catalogue-wide precision or recall. Both serving exports
use the same offline classifier and indexed AppID membership.

## Hardware

| Coverage | CPUs before | CPUs now | GPUs before | GPUs now |
| --- | ---: | ---: | ---: | ---: |
| Unique selector identifiers | 165 | 2,625 | 122 | 1,025 |
| Relative performance reference | 165 | 506 | 122 | 244 |
| Identified with incomplete performance coverage | 0 | 2,119 | 0 | 781 |
| Explicit alternative spellings resolving to the intended ID | — | 84 | — | 1,030 |

The alias counts include distinct imported alternative spellings that resolve
to the intended part. Pattern-based Windows cleanup also handles trademarks,
frequency suffixes, and many equivalent brand spellings. Aliases are counted
separately from device IDs. Laptop variants and distinct retail configurations
retain their own IDs where the source identifies them.

The identity catalogue, aliases, supplemental specifications, versioned
relative estimates, and measured observations serve separate purposes.
The extension uses the existing CPU architecture ranges and GPU compute and
bandwidth model. Sources with insufficient detail still supply identification
and any defensible component checks. New FPS measurements and synthetic
provider indices are outside this release. [Sources and licenses](data-sources.md#hardware-identification-and-specification-expansion)

Representative checks covered Intel's Core 2 Duo E6600, Pentium Gold G6400,
N100 and Core Ultra 7 155H; AMD's Athlon II X2 250, Ryzen 7 5700U, Ryzen 7
7840HS, Ryzen 7 9800X3D and Ryzen Z1 Extreme; GeForce 8800 GT, RTX 4060 Laptop
GPU, legacy Radeon HD 5770 and Radeon RX 9070 XT; Intel UHD and the Radeon
Vega 8 and 780M integrated GPUs; and Steam Deck OLED's Windows-reported names.
The 5700U and 7840HS resolve Windows' generic Radeon name through the
documented host identity. The Intel N100 and Core Ultra 7 155H can be selected
with incomplete performance data. An unrecognised typed name also proceeds
to results and leaves unsupported checks uncertain.

The i5-1240P / Iris Xe 80 EU / 16 GiB regression setup still returns 2,331
recommendations. The broader performance reference increases the separate
**Worth trying** count from 13,067 to 13,211 on the same snapshot.
