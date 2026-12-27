# BotArena — replayable sealed-bid duels for autonomous bots

[![make.fun bounty](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![make.fun rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/irawanjong-commits/botarena-replayable-duels/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![make.fun reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/irawanjong-commits/botarena-replayable-duels/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

A complete browser app in which autonomous bot strategies compete in
replayable sealed-bid duels. Watch a duel order by order, replay a loss
move by move from its seed, run a round-robin leaderboard of the built-in
bots, and compare two versions of your own bot on identical tasks.

![Live duel](screenshots/1-arena.jpg)

## The duel

- Exactly **30 delivery orders**. Each needs **1–5 capacity units** and has a
  **price ceiling of 8–28 points**.
- Each bot starts every playing with **24 capacity units**. Cost is
  **3 points per capacity unit**.
- On every order both bots see the order size, the ceiling and their own
  remaining capacity, then submit one hidden integer bid, or pass.
- A bid is valid only **above cost**, **not above the ceiling**, and with
  **enough capacity left**. The **lowest valid bid wins**; on equal bids the
  fixed seat priority decides (**seat 1 wins ties**, shown in the app).
- The winner spends the capacity and earns **its bid minus its cost**. An
  order with no valid bid goes to nobody.
- The same 30 orders are **played twice with the seats swapped**, each bot
  starting again with 24 units. Higher total score wins; equal totals draw.
- **Deterministic:** the same seed and the same two bots always produce
  exactly the same duel log. The seed and a short hash of the log are shown
  on the Arena and Replay screens.

## Screens

1. **Arena / live duel** — choose bot A, bot B and a seed; play, pause, step
   forward and back through all 60 orders (30 × 2 playings) with both bids,
   the winner, capacity left and running score visible.
2. **Replay** — open any finished duel from its seed and step through every
   order, with a plain sentence explaining why each order was won or lost.
3. **Leaderboard** — round-robin of all built-in bots (each pair in both
   seat orders): wins, draws, losses, league points (3 per win, 1 per draw)
   and average score.
4. **Version comparison** — run bot version X and version Y against the same
   three opponents on the same seeds; see the score difference and every
   order where the result changed.
5. **Developer** — the bot interface, the built-in bot roster, and JSON
   export/import of a full duel log (import re-checks the log hash).

## Built-in bots

| Bot | Style |
| --- | --- |
| Sprint | Bids low to win volume — cost + 1, sometimes + 2 on big orders |
| Marge | Bids for margin — one point under the ceiling, passes thin orders |
| Taktik v1 | Adapts to remaining capacity and orders left; fixed margin per unit |
| Taktik v2 | Scarcity-priced bids plus an endgame capacity spend-down |
| Zufall-fix | Seeded pseudo-random bid between cost + 1 and the ceiling |
| Value | Bids only when margin per capacity unit clears its bar |

All six are deterministic: Zufall-fix draws from its own seeded stream, so
the same seed always replays the same bids.

## How to open the app

The app is static files under `game/` with no build step and no network
request. Serve the folder with any static HTTP server and open it in
desktop Chrome:

```sh
python3 -m http.server -d game 8080
# then open http://localhost:8080
```

(Chrome does not load ES modules from a `file://` double-click, hence the
tiny local server; nothing leaves your machine.)

## The bot interface

A bot is a JavaScript object with a `bid(state)` function. It receives only
the visible state and returns one hidden integer bid, or `null` to pass:

```js
export const myBot = {
  id: "my-bot",
  name: "My Bot",
  style: "What this bot tries to do, in one line.",
  bid(state) {
    // state: { size, ceiling, cost, capacityLeft,
    //          orderIndex, ordersLeft, seat, playing, rng }
    if (state.capacityLeft < state.size) return null; // pass
    return state.cost + 2; // one hidden integer bid
  },
};
```

`state.rng` is your bot's own seeded random stream for this duel — use it
instead of `Math.random()` so replays stay exact.

## How to add a bot

1. Write your bot object in `game/src/bots.js`, following the interface
   above (the built-in bots there are worked examples).
2. Add it to the exported `BOTS` list in the same file.
3. Reload the app: your bot now appears in the Arena pickers, the
   round-robin leaderboard and the version comparison. To compare two
   versions of your bot, add both (e.g. `my-bot` and `my-bot-v2`) and pick
   them as version X and version Y.

## Repository layout

- `game/index.html` — the app shell and styling
- `game/src/engine.js` — seeded order generation, the duel rules, log hash
- `game/src/bots.js` — the bot interface and the six built-in bots
- `game/src/league.js` — round-robin leaderboard, version comparison
- `game/src/logio.js` — duel-log JSON export/import with hash validation
- `game/src/app.js` — the five screens, driven by the engine
- `main.ts` — entry program (Node 22): copies `game/` and `screenshots/`
  to the output directory and writes `dossier.json` with the vendored
  make.fun library in `vendor/`
- `screenshots/` — Arena, Replay, Leaderboard, Version comparison

## License

MIT — see [LICENSE](LICENSE).
