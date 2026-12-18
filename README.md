# Ember & Tide — a lantern duel

[![make.fun · best-card-game-20261218-0000](https://make.fun/badge/best-card-game-20261218-0000.svg)](https://make.fun/bounty/best-card-game-20261218-0000?utm_source=github&utm_medium=readme&utm_campaign=best-card-game-20261218-0000)
[![rank](https://make.fun/badge/best-card-game-20261218-0000/ululnuta72/ember-and-tide/rank.svg)](https://make.fun/bounty/best-card-game-20261218-0000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-card-game-20261218-0000)
[![reward](https://make.fun/badge/best-card-game-20261218-0000/ululnuta72/ember-and-tide/reward.svg)](https://make.fun/bounty/best-card-game-20261218-0000?utm_source=github&utm_medium=readme&utm_campaign=best-card-game-20261218-0000)

A simultaneous-commit card duel against the Lantern Keeper, played on a
night-market table under swaying paper lanterns. Both duelists hold 30
lantern-light and five cards; every round you secretly commit one card and
reveal together.

## How it plays

- **Three elements in a cycle** — Ember burns Verdant, Verdant drinks Tide,
  Tide douses Ember. A card's power is its number (2–9), **+4** if its
  element beats the other. Higher power deals damage equal to the
  difference; equal power is a clash and both lanterns sputter (−1 each).
- **Streaks** — win rounds with the same element in a row and each streak
  step adds +1 damage, so reading the Keeper's habits pays twice.
- **Three specials** bend the rules: **Surge** (power 6, doubles its
  damage), **Aegis** (power 3, blocks all damage and mends 2 light), and
  **Echo** (copies the Keeper's element at his number +1).
- **Three Keeper brains** — Cozy plays at random, Keen counters the element
  you have been favouring, and Ruthless also saves his big cards, shields
  when hurt, and surges for the kill.
- Draw back up to five after every round; when the deck and hands run out,
  the brighter lantern wins. Snuff the Keeper to 0 to win at once.

Mouse or keys 1–5 play a card (←/→ + Enter works too), H opens the rules,
M mutes the synthesized chimes. The whole game is plain static files under
`game/` — no build step, no library, no network request — with hand-drawn
SVG suits and WebAudio sound.

## Screenshots

![The duel table mid-round](screenshots/1-table.jpg)
![Title screen](screenshots/2-title.jpg)
![Victory screen](screenshots/3-win.jpg)
![Defeat screen](screenshots/4-loss.jpg)

## Running it

Serve the folder and open the game, or hand it in exactly as the grader does:

```
node serve.ts            # then open http://localhost:8080
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

`main.ts` (Node 22, standard library only) copies `game/` and
`screenshots/` to the output directory and writes `dossier.json` with the
vendored make.fun library in `vendor/makefun-game.ts`.
