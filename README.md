# Hearts

A quiet, typographic game of Hearts: you against three bots. Built with plain HTML, CSS and JavaScript. No build step, no dependencies.

[Play Now](https://iamyvj.github.io/hearts)

## How to play

- Four players, thirteen cards each, thirteen tricks per round.
- Each heart you take is 1 point; the queen of spades is 13. Lowest total wins.
- Rounds begin by passing three cards: left, right, across, then none.
- The 2 of clubs opens. Follow suit if you can. No points on the first trick.
- Hearts cannot lead until broken (a heart or the queen of spades has been played).
- Take every point card in a round and you shoot the moon: you score 0, everyone else 26.
- The game ends when someone reaches 100.

## Controls

| Action | Keys |
| ------ | ---- |
| Browse hand / play | Left, Right, Enter (or click, tap) |
| Pause, New, Scores, Rules | P, N, S, ? |
| Sound, Theme | M, T |

## Structure

- `engine.js`: pure rules (deal, pass, legal moves, scoring). No DOM.
- `ai.js`: heuristic bots using only their own hand and public information.
- `ui.js`: rendering, input, persistence (`localStorage`: game in progress, stats, theme, sound).
- `test/engine.test.js`: `node test/engine.test.js` runs rule checks and fuzzes 300 bot-only games.

Cards are drawn with type only. All code and design are original; no third-party card art or branding.
