---
name: Étude
description: Your chess.com games re-set as an endgame-study journal, reviewed by local Stockfish.
colors:
  ink-ground: "#10141c"
  ink-raised: "#161b25"
  ink-sunk: "#0a0d13"
  ink-rule: "#283040"
  ink-rule-soft: "#1d2330"
  paper-text: "#f1eee6"
  text-secondary: "#a7aebb"
  text-muted: "#8b94a6"
  engine-violet: "#b69cff"
  board-light: "#e6e2d6"
  board-slate: "#8492a8"
  plate-paper: "#efebe1"
  plate-ink: "#1a1d24"
  class-brilliant: "#2fd0c0"
  class-great: "#6ea8fe"
  class-best: "#5fcf7e"
  class-excellent: "#8ccf70"
  class-good: "#a9b98c"
  class-book: "#c9a77c"
  class-inaccuracy: "#f2c94c"
  class-miss: "#f47a9b"
  class-mistake: "#f39a4a"
  class-blunder: "#ef5350"
  light-ground: "#f4f2ec"
  light-text: "#141821"
  light-engine-violet: "#6d3fe0"
  glyph-ink: "#fff"
  object-shadow: "rgba(0,0,0,.3)"
typography:
  display:
    fontFamily: "Spectral, Georgia, serif"
    fontSize: "34px"
    fontWeight: 600
    lineHeight: 1.1
    letterSpacing: "-0.015em"
  headline:
    fontFamily: "Spectral, Georgia, serif"
    fontSize: "20px"
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: "-0.01em"
  notation:
    fontFamily: "Spectral, Georgia, serif"
    fontSize: "15.5px"
    fontWeight: 500
    lineHeight: 1.45
  stipulation:
    fontFamily: "Spectral, Georgia, serif"
    fontSize: "22px"
    fontWeight: 400
    lineHeight: 1.25
  figure:
    fontFamily: "Spectral, Georgia, serif"
    fontSize: "38px"
    fontWeight: 600
    lineHeight: 1.05
    letterSpacing: "-0.02em"
  figure-unit:
    fontFamily: "Spectral, Georgia, serif"
    fontSize: "18px"
    fontWeight: 500
  body:
    fontFamily: "Hanken Grotesk, system-ui, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.45
    fontFeature: "'tnum' 1, 'lnum' 1"
  label:
    fontFamily: "Hanken Grotesk, system-ui, sans-serif"
    fontSize: "12.5px"
    fontWeight: 500
    lineHeight: 1.3
rounded:
  hairline: "2px"
  board: "3px"
  tick: "4px"
  inner: "5px"
  control: "6px"
  segment: "7px"
  toast: "8px"
  scrollbar: "10px"
  pill: "17px"
  chip: "50%"
spacing:
  unit: "8px"
  gutter: "16px"
  section: "40px"
components:
  button-primary:
    backgroundColor: "{colors.paper-text}"
    textColor: "{colors.ink-ground}"
    rounded: "{rounded.control}"
    height: "34px"
    padding: "0 14px"
  button-quiet:
    backgroundColor: "{colors.ink-ground}"
    textColor: "{colors.paper-text}"
    rounded: "{rounded.control}"
    height: "34px"
    padding: "0 14px"
  field:
    backgroundColor: "{colors.ink-raised}"
    textColor: "{colors.paper-text}"
    rounded: "{rounded.control}"
    height: "34px"
    padding: "0 12px"
  segment-selected:
    backgroundColor: "{colors.ink-rule}"
    textColor: "{colors.paper-text}"
    rounded: "5px"
    height: "28px"
  study-plate:
    backgroundColor: "{colors.plate-paper}"
    textColor: "{colors.plate-ink}"
    rounded: "0"
---

# Design System: Étude

## Overview

**Creative North Star: "The Study Journal"**

Étude treats a player's own games the way endgame-study journals (EG, The Problemist) treat compositions. Every game gets a catalogue number. Every turning point becomes a printed diagram with a stipulation ("White to play and win") that you can solve. The working shell is an evening ink ground, because reviews happen after play, at a desk, often in a dim room. The board and the plates are the paper objects lying on it.

It's a working tool first. The navigation, tables, tabs, segmented filters and the board are the standard controls of the category. The world shows up only through type (a book serif for notation), palette (ink and paper, with a single reserved engine colour), density (tight tabular rows) and one signature move: the hatched study plate.

**Key Characteristics:**
- Ink ground with paper objects. Structure comes from 1px hairlines, never boxes inside boxes.
- Spectral carries everything you read as chess: notation, stipulations, accuracies, headings. Hanken Grotesk carries the UI, in tabular figures.
- Move classes speak in Informator glyphs (!!, !, ?!, ?, ??), each paired with its colour.
- Engine violet means "the engine's line" and nothing else.

## Colors

Ink and paper neutrals from one fixed tonal ramp. One reserved engine colour. A classification set that only ever appears next to its glyph.

### Primary
- **Engine Violet** (`engine-violet`; `light-engine-violet` in light mode): the engine's line only. Best-move and live-engine arrows, the PV eval figures, the graph's current-position marker, and the current move in the list.

### Neutral
- **Evening Ink** (`ink-ground`): the page ground. `ink-sunk` is the top bar, `ink-raised` holds fields and the eval figure chip.
- **Hairline** (`ink-rule`, `ink-rule-soft`): every divider, table rule and control outline.
- **Paper Text** (`paper-text`): primary text. It's also the fill of the primary button, inverted.
- **Slate Board** (`board-light`, `board-slate`): the live board. Cool slate dark squares keep it clear of chess.com green and Lichess brown.
- **Plate Paper and Plate Ink** (`plate-paper`, `plate-ink`): the printed diagram. Dark squares are hatched with ink at 45°, and each piece sits on a paper halo.
- **Light theme** (`light-ground`, `light-text`): the same roles on a warm paper ground, chosen by Windows or by a toggle in Settings.

### Classification
- **Brilliant** teal, **Great** blue, **Best** green, **Excellent** and **Good** in fading greens, **Book** tan, **Inaccuracy** yellow, **Miss** rose, **Mistake** orange, **Blunder** red. They appear in the move badge, the summary chips, the graph markers and the last-move tint.

### Named Rules
**The Engine Owns Violet Rule.** Violet marks the engine's line (arrows, PV, the current-position marker) and is never used on buttons, progress, focus, selection or chrome.

**The Glyph Travels With Colour Rule.** A classification colour never appears alone. It always sits with its Informator glyph or its drawn mark, so a colour-blind reader loses nothing.

## Typography

**Display Font:** Spectral (with Georgia, serif)
**Body Font:** Hanken Grotesk (with system-ui)

**Character:** A literary book serif for the chess, which is what you read slowly and think about. A plain grotesk with tabular figures for the instrument around it.

### Hierarchy
- **Display** (600, 34px, 1.1): page titles: the username on Games, "Studies", "Insights".
- **Headline** (600, 20px, 1.2): section heads and the game's players line.
- **Figure** (600, 38px, 1.05): accuracy percentages. The % sign is set smaller and muted.
- **Stipulation** (italic 400, 22px in solve mode, 13.5px under plates): "White to play and win".
- **Notation** (500, 15.5px): move list, PV lines, captions.
- **Body** (400, 14px, tabular lining figures): all UI text.
- **Label** (500, 12.5px): table headers, meta lines, notes.

### Named Rules
**The Chess Is Serif Rule.** Any move, line, stipulation or accuracy is set in Spectral. Controls, counts and metadata are set in Hanken Grotesk.

## Layout

The top bar is 52px: wordmark, four tabs, then queue status, sync and the account chip on the right. Pages sit in a 1480px container with 40px side padding, or 16px under 1100px.

The review is two columns:
- **Left:** a stage with the 24px eval bar, a board sized `min(100vh − 230px, 100vw − 640px, 760px)` with a player strip above and below, and transport controls.
- **Right:** a 380–520px panel, divided from the stage by a hairline. It holds the game head, eval graph, verdict and tabbed Summary/Moves.

Under 1100px the review stacks. Under 720px the top bar drops its labels and tables scroll inside their own container.

Spacing comes from an 8px unit, and every section has more space above its heading than below.

## Elevation & Depth

Flat by default. Depth belongs only to physical objects: the board carries a soft drop (`0 18px 40px -18px rgba(0,0,0,.55)`), a dragged piece gets a drop shadow, and a plate lifts 2px on hover with `0 10px 22px -12px rgba(0,0,0,.6)`. Containers never take shadows.

### Named Rules
**The Only Objects Cast Shadows Rule.** Only the board, a held piece and a lifted plate cast shadows. UI surfaces stay flat and are separated by hairlines.

## Shapes

- Controls use soft 6px corners. Segmented groups are 7px with 5px inner segments. Clocks, result marks and small ticks use 4–5px; tiny marks (move highlights, swatches) use 2px. The account chip is a 17px pill and the toast 8px.
- The board has a 3px corner.
- Study plates are square-cornered, with a 1px rule frame and a 2px ink border on the diagram itself, like a printed figure.
- Classification chips and move badges are circles.

## Components

### Buttons
- **Shape:** gently rounded (6px), 34px tall, or 28px for the small size.
- **Primary:** paper fill on ink, 600 weight. Inverted in light mode.
- **Quiet:** transparent with a hairline outline. On hover the outline brightens and a 5% wash appears.
- **Icon:** 40×36, borderless. `aria-pressed` shows a hairline frame.

### Segmented filters
- **Style:** a hairline-outlined group. The selected segment fills with the next ramp step (paper-on-ink in light mode).

### Inputs / Fields
- **Style:** `ink-raised` fill, hairline stroke, 6px radius. On focus the border takes the focus colour (paper in dark mode, ink in light).

### Navigation
- **Style:** text tabs in Hanken 500, secondary colour. The active tab is primary with a 2px paper underline sitting on the bar's bottom rule.

### Study Plate (signature)
A printed diagram: the plate-paper ground, hatched dark squares (45°, ink 1.6px on 5px pitch), each piece on a paper halo, and a 2px ink frame. Below it sit a Spectral caption (number, move, glyph in class colour) and an italic stipulation. Solved plates take the Best-green frame and a "solved" tag. Clicking a plate opens solve mode on that position.

### Move Badge
A circle in the class colour on the destination square's top-right corner. It holds the Informator glyph, or a drawn mark (star, check, book, arrow, cross), and pops in with an exponential ease.

## Do's and Don'ts

### Do:
- **Do** give every game its catalogue number (No. 412) wherever the game is referenced.
- **Do** set every chess fact (moves, lines, stipulations, accuracies) in Spectral.
- **Do** pair every classification colour with its glyph or drawn mark.
- **Do** separate regions with 1px hairlines (`ink-rule`) instead of filled containers.

### Don't:
- **Don't** use engine violet for anything other than the engine's line.
- **Don't** put kicker or eyebrow labels above headings.
- **Don't** wrap content in shadowed cards. Only physical objects (board, held piece, lifted plate) cast shadows.
- **Don't** redraw piece artwork. The cburnett set is the only piece style.
