# LowSpec visual direction

LowSpec should feel like browsing an independent games shop. Show players
what makes a game interesting, then help them judge whether it will play on
the hardware they already have. The [product specification](docs/PRODUCT_SPEC.md)
owns compatibility, evidence, and catalogue rules.

## Visual identity

- **Surfaces.** Deep spruce `#14201f` is the catalogue canvas,
  `#101917` is the masthead, and `#20302c` gives hardware and purchase
  controls a defined home. Warm paper text `#faf3e3` reads comfortably
  against all three.
- **Signage.** Use warm gold `#ffd684` for the wordmark's monitor glyph,
  primary actions, purchase prices, and the active collection. The small
  CRT mark is the recurring piece of brand decoration. Its proportions
  come from the desktop computers LowSpec helps people keep using.
- **Type.** Use self-hosted Barlow Semi Condensed for the wordmark, headings,
  and game titles. Its compact lettering borrows from printed shelf signage.
  Use system text for forms, metadata, and long descriptions.
  Keep statistics tabular and descriptive copy around 65–70 characters wide.
- **Artwork.** Use available Steam covers and screenshots in their native
  wide ratios. The masthead picks a cover at random from farther along the
  shelf, avoids repeating the previous pick in the same tab when possible,
  and keeps that pick when the visitor returns from a game. Stable artwork
  frames reserve space before an image arrives. Missing artwork has one
  subdued text fallback.
- **Spacing and shape.** Use 4–8px within related facts and 12–24px between
  interactive groups and shelves. Let artwork carry each game card.
  Use a thin shelf divider, unboxed card text, and a modest radius on covers
  and controls. Reserve filled panels for forms, dialogs, and the decision
  area on a game page.

## Catalogue and game pages

Start with the catalogue even when the visitor has not entered hardware.
Keep the hardware panel prominent and small. Start with it folded on a
phone or tablet so the game shelf is visible immediately. Place title search and
collections next to the results. **All games** uses the catalogue's pinned
review order. **Free to play** uses the recorded zero price, and **Indie**
uses the catalogue genre. Once a hardware setup is selected, **Best for
your PC** and **Worth trying** use the existing compatibility views.
Use the same queries for their corresponding filters and preserve the
selected query when a user returns from a game.

Use a shallow **Browse by genre** shelf above the results. Each tile takes
its cover from an offline classification of Steam genres, leading gameplay
tags and the store description. **More genres** opens a compact list of
additional genres, subgenres, and mechanics. Selecting a collection applies
the genre dropdown, keeps the current hardware and budget, and opens its results.

Use approximately six columns on wide desktop, three on tablet, and two
on the phone. Put price, Steam reviews, and a short verdict immediately
under the artwork. Tags are quiet text. On game pages keep the screenshot
strip directly under the cover on wide screens and beside a single
purchase-and-compatibility area. On a phone keep the cover, the decision
area, and screenshots in reading order. Defer component checks and source
details to an expandable disclosure.

Use mint for likely playable, soft apricot for uncertain estimates worth
trying, teal for tested results, and salmon for known shortfalls. Every
verdict also has text. An unprofiled catalogue item carries no verdict.
Use a visible gold focus ring and actionable link states. Keep motion tied
to an interaction, such as the cover's slight zoom on hover or the gallery
advancing. Honour reduced-motion settings.

## Design decisions

A retro magazine offered strong typography and art, with more editorial
space and content than this catalogue needs. A dense PC storefront offered
familiar navigation and speed, with a risk of repeating LowSpec's generic
dark interface. The shop direction keeps the density and gives the site
character through its signage, covers, and plain-language shelves.

Deku Deals demonstrates scannable cover rows and price hierarchy. Steam makes
artwork an entry point to the store. Backloggd puts the game and its reviews
at the centre of discovery. itch.io exposes genres and prices as useful
directions to browse. LowSpec uses these patterns with its own layout and
identity. [Deku Deals](https://www.dekudeals.com/) · [Steam](https://store.steampowered.com/) ·
[Backloggd](https://backloggd.com/) · [itch.io](https://itch.io/)

## Review standard

Use the project brief and rendered page to judge whether a visual detail
supports the games or the decision. Generic detector rules catch problems
such as unreadable labels, accidental overflow, and repeated decoration.
Keep visual character when it has a role. Review with real covers at
desktop, tablet, and mobile sizes and test the return from a game page with
hardware, filters, and scroll position intact.
