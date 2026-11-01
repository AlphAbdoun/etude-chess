# Étude

Free, unlimited chess.com game review on your own computer. Étude syncs your chess.com games and reviews them with a local Stockfish 19. You get move classifications, accuracy, an eval graph, key positions you can re-solve as puzzles, a gallery of your brilliant moves, and insights across all your games.

Runs on Windows as a small local Node server opened in its own app window. No account, no subscription, nothing uploaded.

## Install

Needs Windows 10/11, [Node.js](https://nodejs.org) 18 or newer, and Microsoft Edge or Chrome.

```powershell
git clone https://github.com/RayanAbdoun/etude-chess.git
cd etude-chess
powershell -ExecutionPolicy Bypass -File app\install.ps1
```

`install.ps1` downloads the latest Stockfish release into `app/engine/` and puts an **Étude** shortcut on the desktop and in the Start menu. Run it again any time the shortcut goes missing.

Double-click **Étude** to open it. It starts the server and opens its own window. The server stops by itself about a minute after you close the window, or once queued analysis finishes. Set your chess.com username in **Settings**.

## Screens

| Screen | What it does |
|---|---|
| Games | Every game from your chess.com archive. Filter, search, and queue games for analysis. **Import PGN** adds games the public API leaves out, like games against chess.com bots. The **Bots** filter shows them. |
| Review | Board, eval bar and graph, move classes (!!, !, ?!, ?, ??), best lines, live engine, and free exploration (drag pieces). |
| Studies | Every mistake, blunder and missed chance from your analysed games, set as puzzles to solve. |
| Brilliancies | Every brilliant (!!) and great (!) move you've played, as diagrams. Scan any number of your most recent games, or only the ones chess.com reviewed. Analysis keeps running with the window closed and resumes after a restart. |
| Insights | Rating curve, results by colour and time of day, openings, accuracy trend, where the mistakes happen, and patterns. |
| Settings | chess.com username, analysis depth (Fast / Standard / Deep), theme, sound. |

In a review:
- `←` `→` step through the moves (or scroll over the board).
- `Home` / `End` jump to the start or the end.
- `F` flips the board.
- `E` toggles live engine lines.
- `M` turns sound on or off.
- `Esc` leaves a study or an exploration.

On the board, as on chess.com and Lichess:
- Right-click a square to mark it red.
- Right-drag to draw an arrow.
- Hold Shift for green, Ctrl for blue, Alt for the other colour.
- Left-click anywhere to clear them.

### Sounds

Étude synthesises its board sounds, so it needs no audio files. To use recordings instead, put these files in `app/public/sounds/` and pick **Recorded** in Settings → Sound: `move-self.mp3`, `capture.mp3`, `castle.mp3`, `move-check.mp3`, `promote.mp3` and `game-end.webm`. Any missing file falls back to the synthesised sound. The folder is git-ignored.

## How the numbers work

- **Accuracy:** when chess.com has reviewed a game, Étude shows **chess.com's own accuracy**, which comes with the game data. Otherwise it shows its own estimate (grey italic in the games list), computed with Lichess's published method. chess.com's formula (CAPS2) isn't public, so the estimate can be off by several points.
- **Move classes** come from how much winning chance a move gives up compared with the engine's best: Excellent < 2%, Good < 5%, Inaccuracy < 10%, Mistake < 20%, Blunder ≥ 20%.
  - **Book:** within the opening line named in chess.com's opening URL.
  - **Great:** the only move that holds.
  - **Brilliant:** a sound piece sacrifice.
  - **Miss:** failing to punish the opponent's mistake.

  Brilliant, Great and Miss are Étude's own approximations. chess.com doesn't publish its rules for these, or its per-move labels.

## Layout

- `app/server.mjs`: the local server (Node, no npm dependencies)
- `app/lib/`: the Stockfish UCI wrapper, the analysis pipeline, and chess.com sync and PGN import
- `app/public/`: the interface (vanilla HTML, CSS and ES modules)
- `app/launch.ps1`, `app/Etude.vbs`, `app/install.ps1`: launcher and installer
- `app/engine/`: Stockfish (downloaded, git-ignored)
- `app/data/`: your synced games, analyses and settings (git-ignored; delete it to start fresh)
- `DESIGN.md`, `PRODUCT.md`: the design system and product notes

## Credits

- [Stockfish](https://stockfishchess.org): GPL-3.0, downloaded at install time and not redistributed here.
- [chess.js](https://github.com/jhlywa/chess.js) 1.4.0: BSD-2-Clause, vendored in `app/public/vendor/`.
- Piece set "cburnett" by Colin M.L. Burnett: GPLv2+, via [Lichess](https://github.com/lichess-org/lila).
- [Spectral](https://fonts.google.com/specimen/Spectral) and [Hanken Grotesk](https://fonts.google.com/specimen/Hanken+Grotesk): SIL Open Font License 1.1.
- Accuracy model: [Lichess's published method](https://lichess.org/page/accuracy).
- Game data: the public [chess.com API](https://www.chess.com/news/view/published-data-api).
