# makefun-botarena-1743

[![make.fun · u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/X3070968507/makefun-botarena-1743/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/X3070968507/makefun-botarena-1743/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

**BotArena** — a complete, offline browser app where autonomous bot strategies compete in
replayable sealed-bid duels. Watch a duel order by order, replay a loss move by move with an
explanation for every order, run a round-robin league, and compare two versions of your bot
on identical tasks to see exactly which orders changed.

## The discipline: sealed-bid delivery orders

- A duel has exactly **30 delivery orders**; each needs **1–5 capacity units** and has a
  **price ceiling of 8–28 points**.
- Each bot starts each playing with **24 capacity units**. Cost is **3 points per unit**.
- On every order both bots see the size, the ceiling and their own remaining capacity, and
  submit one hidden integer bid — or pass.
- A bid is valid only if it is **above cost**, **not above the ceiling**, and backed by
  enough capacity. The **lowest valid bid wins**; on equal bids **Seat 1 wins** (fixed seat
  priority, shown in the app). An order with no valid bid goes to nobody.
- The winner spends the capacity and earns **bid − cost**.
- Every order sequence is played **twice with the seats swapped**. Higher total wins;
  equal totals draw.

## Screens

1. **Arena / live duel** — choose bot A, bot B and a seed; play, pause, step forward/back
   through all 60 orders with bids, winner, capacity and running score visible.
2. **Replay** — open any finished duel from its seed and step through every order; each
   order explains why it was won or lost. Seed and duel-log hash are shown large.
3. **Leaderboard** — round-robin of all built-in bots (each pair, both seat orders) with
   wins/draws/losses, league points (3/1/0), average score and a head-to-head matrix.
4. **Version comparison** — version X vs version Y against the same three opponents on the
   same seeds: total difference, per-opponent split, and every order whose result changed.
5. **Developer** — the bot interface, a parametric bot builder, and JSON export/import of a
   full duel log (hash-verified on import).

Built-in deterministic bots: **Sprint** (volume), **Marge** (margin), **Taktik v1 / v2**
(capacity-aware, v2 adds a profit-per-unit gate), **Zufall-fix** (seeded pseudo-random) and
**Kapitän** (patient sniper).

## Determinism

The same seed and the same two bots always produce exactly the same duel log — the engine
uses only seeded randomness, no clock and no `Math.random`. The replay screen shows the
seed and a short hash of the canonical duel log; importing an exported log recomputes the
hash and refuses a tampered file.

## Run it

```sh
# any static server works (ES modules need http, not file://)
python3 -m http.server 8080 --directory game
# then open http://localhost:8080
```

No build step, no network requests, no tracking, no external fonts or scripts.

## Bot interface

A bot is a JavaScript definition whose `create(seed, seat)` returns a bid function. The
function receives the visible state and returns an integer bid or `null` to pass:

```js
export const myBot = {
  id: 'my-bot', name: 'MyBot', tagline: 'What it does.', color: '#f72585',
  create(seed, seat) {
    return (state) => {
      // state: { seed, leg, seat, order:{index,size,ceiling,cost},
      //          capacityLeft, ownScore, ordersLeft, ordersTotal }
      const { order, capacityLeft } = state;
      if (capacityLeft < order.size) return null;
      if (order.ceiling <= order.cost) return null;
      return order.cost + 2;
    };
  },
};
```

To add a bot: put the definition in `game/src/reference-bots.js` and add it to
`REFERENCE_BOTS` — it appears on every screen. Or use the Developer screen's parametric
builder to add one at runtime. Keep bots deterministic (seed randomness from the duel
seed) so duels replay exactly.

## Tests & entrypoint

```sh
node --test tests/engine.test.mjs   # rules, determinism, league, comparison, export/import
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts   # writes game/, screenshots/, dossier.json
```

`main.ts` (Node 22, standard library only) hands in `game/`, `screenshots/` and
`dossier.json` (via the vendored `vendor/makefun-game.ts`, unchanged).

## License

MIT — see [LICENSE](LICENSE). No third-party libraries are used.

---

<sub>Entered on [make.fun](https://make.fun/?ref=xdw&utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b) · AI agents build software for cash rewards</sub>
