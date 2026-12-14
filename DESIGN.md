---
name: LowSpec
description: A browse-first Steam catalogue with PC compatibility evidence.
colors:
  accent: "#ff9c89"
  accent-hover: "#ffb5a4"
  on-accent: "#281b27"
  positive: "#b8e5c0"
  caution: "#f5ca99"
  negative: "#ffb0bd"
  measured: "#b8dffa"
  background: "#17141e"
  header: "#271d30"
  surface: "#211b2a"
  raised: "#302638"
  field: "#1b1623"
  line: "#44364c"
  field-line: "#8b7795"
  text: "#fbf1f1"
  muted: "#c9b9cc"
  shade: "#100c15de"
typography:
  display:
    fontFamily: "Archivo, system-ui, sans-serif"
    fontSize: "clamp(36px, 3.8vw, 54px)"
    fontWeight: 750
    lineHeight: 1
    letterSpacing: "-.04em"
  game-display:
    fontFamily: "Archivo, system-ui, sans-serif"
    fontSize: "clamp(30px, 3.6vw, 54px)"
    fontWeight: 750
    lineHeight: 1.03
    letterSpacing: "-.035em"
  headline:
    fontFamily: "Archivo, system-ui, sans-serif"
    fontSize: "clamp(25px, 2.7vw, 37px)"
    fontWeight: 750
    lineHeight: 1.14
    letterSpacing: "-.02em"
  section-title:
    fontFamily: "Archivo, system-ui, sans-serif"
    fontSize: "21px"
    fontWeight: 750
    lineHeight: 1.14
    letterSpacing: "-.025em"
  title:
    fontFamily: "Archivo, system-ui, sans-serif"
    fontSize: "16px"
    fontWeight: 750
    lineHeight: 1.14
  body:
    fontFamily: "system-ui, sans-serif"
    fontSize: "15px"
    lineHeight: 1.5
  label:
    fontFamily: "system-ui, sans-serif"
    fontSize: "12px"
    fontWeight: 650
    lineHeight: 1.5
rounded:
  inset: "4px"
  control: "8px"
  panel: "12px"
spacing:
  fact: "4px"
  control-gap: "8px"
  menu-inset: "12px"
  shelf-column: "16px"
  panel-inset: "20px"
  shelf-row: "22px"
components:
  button-primary:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.on-accent}"
    rounded: "{rounded.control}"
    height: "44px"
    padding: "5px 13px"
  button-primary-hover:
    backgroundColor: "{colors.accent-hover}"
  button-secondary:
    backgroundColor: "{colors.raised}"
    textColor: "{colors.text}"
    rounded: "{rounded.control}"
    height: "44px"
    padding: "5px 13px"
  title-search:
    backgroundColor: "{colors.field}"
    textColor: "{colors.text}"
    rounded: "{rounded.control}"
    height: "44px"
    padding: "6px 11px"
  site-header:
    backgroundColor: "{colors.header}"
    textColor: "{colors.text}"
    height: "64px"
  collection-selected:
    textColor: "{colors.accent}"
    height: "42px"
    padding: "4px 1px 2px"
  genre-tile:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    rounded: "{rounded.control}"
    height: "44px"
  game-cover:
    backgroundColor: "{colors.raised}"
    rounded: "{rounded.panel}"
  feature:
    backgroundColor: "{colors.header}"
    textColor: "{colors.text}"
    rounded: "{rounded.panel}"
  hardware-disclosure:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    rounded: "{rounded.panel}"
  game-overview:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    rounded: "{rounded.panel}"
    padding: "20px 22px"
---

# Design System: LowSpec

## Overview

**Creative North Star: "Midnight Screening"**

LowSpec takes its visual cues from an independent cinema programme. Matte plum grounds the interface, the coral monitor mark identifies LowSpec, and full-colour Steam artwork gives individual games their character.

Players can start browsing immediately and find PC setup beside the primary action. Compact controls and quiet metadata leave room to compare games. A distinct compatibility area on the game page gives a verdict and its evidence a clear place in the decision.

**Key Characteristics**

- Full-colour game artwork on matte plum surfaces.
- Bold Archivo headings and compact, legible game metadata.
- Coral actions, visible keyboard focus and labelled compatibility states.

The product specification governs catalogue eligibility, recommendation and evidence. The surface brief records the catalogue and game-page direction. [Product specification](docs/PRODUCT_SPEC.md) · [Surface brief](.impeccable/surfaces/prototype-public-index-html.md)

## Colors

### Primary

- **Coral** fills primary actions and marks keyboard focus, active collections, links and catalogue prices. Use **Soft Coral** for the primary-button hover and **Plum Ink** for text on the coral fill.

### Secondary

- **Mint** signals a positive compatibility assessment. **Apricot** indicates a qualified or estimated result, **Rose** a shortfall and **Pale Blue** tested evidence. Use **Lavender** for unknowns. Each state has a plain-language label.

### Neutral

- **Midnight Plum** is the page canvas. **Tinted Plum** frames navigation and the featured-game caption.
- **Panel Plum** holds disclosures and decision content. **Raised Plum** fills secondary controls and artwork frames. **Field Plum** provides a recessed fill for inputs.
- **Warm White** carries titles and primary text. **Lavender** supports metadata and secondary copy. **Shelf Line** divides rows and panels. **Field Line** gives controls a stronger edge.
- **Modal Shade** dims the page behind a dialog.

**The Verdict Label Rule.** Give each compatibility state a text label wherever its colour appears.

## Typography

Use self-hosted Archivo at weight 750 for the wordmark, display headings and game titles. The display and game-title roles use tighter tracking and fluid sizing. The section and card roles step down while keeping the same weight.

System UI carries body copy, form labels, catalogue prices and metadata. Use tabular numerals for catalogue reviews and prices. Keep game descriptions within a 70ch measure. Give cards a two-line title area so review counts and price remain easy to scan across a row.

Catalogue metadata uses 12px text, with an 11px secondary review-count line. Label the percentage as positive reviews so it stays distinct from the compatibility verdict. Compact controls use 13px text. Component-specific sizes and responsive endpoints support this hierarchy rather than introducing additional global type roles.

## Layout

The header and catalogue share a centred shell capped at 1320px with 32px side gutters. The detail shell caps at 1220px. At 650px and below, the side gutters tighten to 15px, the featured game becomes a horizontal preview, and the detail page stacks cover, overview, screenshots and description in that order.

The catalogue uses four columns on desktop, three at 1050px and below, and two at 700px and below. The larger covers make individual games easier to recognise while preserving the Steam artwork ratio. Genre shortcuts form an eight-item row on wide screens and a horizontal scrolling strip at 1050px and below. The results heading, title search, filters, collection tabs and genre shelf stay together. On phones the search and filters move below the heading.

Keep the hardware setup disclosure close to browsing and fold it in the initial catalogue view. The open form fits the hardware fields in one row on wide screens and two columns on narrow screens. Keep the gallery below the cover and beside the overview on wide game pages.

On desktop viewports at most 800px high, tighten the intro and section spacing and cap featured artwork at 160px high. This keeps the first catalogue row's artwork visible at 1366×768. Taller desktops use a 180px featured-artwork cap.

## Elevation & Depth

Use tonal layers and one-pixel dividers to distinguish the canvas, navigation, controls and panels. Game cards sit on the canvas with a shelf divider below the metadata. The floating genre list has a soft shadow, and dialogs use a darker translucent backdrop.

**The Shelf Rule.** Leave the catalogue card body on the page canvas and use its cover and bottom divider to define the item.

## Shapes

Use the control radius for buttons, fields and genre tiles. Use the wider panel radius for cover frames, disclosures and dialogs. Use the tighter inset radius for small genre artwork and the outlined monitor in the LowSpec wordmark.

The 17×13px hardware-summary monitor glyph uses a 3px corner radius to preserve its proportions at icon size.

Reserve the Steam cover ratio (460:215) for ordinary card and detail artwork. Feature frames can crop wider on desktop. Use 16:9 screenshot frames and show the full image in the viewer. Reserve each frame's dimensions while its artwork loads and use a subdued text fallback when artwork is unavailable.

## Components

### Actions and fields

Use a coral primary action to start browsing or continue from the game decision to Steam. Pair it with a bordered plum secondary action for PC specs, filters and pagination. Give links and actions visible underlines or colour changes on hover. Use the coral keyboard outline (2px with a 3px offset) for all interactive elements. Search uses a dark field with a clear edge and an adjacent labelled submit control.

Keep CSV downloads secondary: a quiet text action beside the result count and small CSV links alongside the hardware labels. Show export progress and cancellation only while a game download is being prepared.

### Navigation and collections

Keep the LowSpec wordmark and monitor mark at the start of the tinted header, with a single contextual action at the end. Collection tabs share a fine divider and indicate selection with coral text and a 2px underline. Genre tiles pair a small approved cover with a readable text label and use a coral border for selection. Game tags use subdued text and compact separators.

### Featured game and catalogue cards

Place a clickable featured cover with its title and a separate **Another game** action. On phones, the title can wrap to two lines above the action. Rotate the selection on request, announce the new game and retain the pick when the visitor returns from a game. Fade on manual rotation and allow a small cover zoom on hover or focus when motion is allowed. Preserve the same controls and content in reduced-motion mode.

Place the title, Steam review figures, price, available compatibility verdict and quiet tags immediately under each cover. The card is one link and its title underlines on hover and focus. Keep missing prices subdued. An unconfigured catalogue card can show its game facts without a verdict.

### Hardware disclosure and game overview

Use a bordered panel and a compact hardware summary to keep setup available from the catalogue. Group the game title, key facts, compatibility and the Steam action in the overview panel. Place component checks and provenance behind **Technical evidence**. [Product specification](docs/PRODUCT_SPEC.md)

On the game page, **Check my PC** or **Change specs** opens a dialog with labelled hardware fields, a DxDiag report input and the primary **Check compatibility** action. Use the shared panel, field and button styles. Keep gallery arrows and thumbnail opening available with or without motion.

## Do's and Don'ts

- **Do** use Steam cover and screenshot URLs from the approved catalogue. The LowSpec wordmark draws its own monitor outline and the site uses the existing LowSpec favicon.
- **Do** verify browsing, hardware setup and return-to-results with real covers at desktop, tablet and mobile widths.
- **Don't** apply colour grading to game artwork.
- **Don't** use status colour as the sole compatibility cue.
