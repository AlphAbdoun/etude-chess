# Product notes

## What it is

Étude is a personal game-review tool for chess.com players. It pulls every game for a chess.com username, reviews each one with a local Stockfish, and shows the review: move classifications, accuracy, the evaluation graph, best-move arrows and key moments. On top of that it shows patterns across all games: openings, colours, time controls, rating, and where the mistakes happen.

The goal is to replace a paid Game Review subscription with something unlimited, private and offline-capable.

## Who it's for

A club-level online player reviewing their own games at their desk after playing. There is no built-in account: the first launch asks for a chess.com username, which can be changed later in Settings.

## What makes it different

- Unlimited reviews on your own hardware. Nothing is uploaded.
- Cross-game insights about your own play that a per-game review doesn't give.
- Your own mistakes become puzzles (Studies), and your best moves become a gallery (Brilliancies).

## Stack

A local Node.js server with no npm dependencies drives a native Stockfish binary over UCI. The front end is vanilla HTML, CSS and ES modules, so there's no build step. A desktop shortcut opens it in a chromeless Edge or Chrome app window. Native Stockfish is several times faster than a WebAssembly build.

## Capabilities and constraints

- **Data:** the chess.com public API (`api.chess.com/pub/player/<user>/games/archives`), with no key needed. Games are cached locally. Games the API leaves out (bot games) come in through PGN import.
- **Engine:** Stockfish, multi-threaded, with Fast, Standard and Deep presets.
- **Move classes:** Brilliant, Great, Best, Excellent, Good, Book, Forced, Inaccuracy, Miss, Mistake and Blunder. Thresholds are based on how much winning chance a move gives up.
- **Accuracy:** chess.com's own figure when chess.com has reviewed the game; otherwise an estimate using Lichess's published method.
- **Engine facts only:** no written commentary on moves.

## Principles

1. The board and the moves come first. Every number points back to a position.
2. Honest engine truth: show the eval and the line, never motivational fluff.
3. Fast to the mistake: one click from the game list to the worst moment.
4. Works offline once games are synced.
