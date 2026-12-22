# Fortuna

Fortuna is a game logic engine for iGaming. You write the rules and the math of your game in
TypeScript. Fortuna runs the rounds, draws the random numbers, keeps the records and lets you
simulate the math before real players see it.

It's in early development. Nothing is published to npm yet.

![The games in the dashboard](docs/screenshots/games.jpg)

## What it does

- Randomness with a local source or a provably fair one
- Round state, payouts and records, saved in Postgres or SQLite
- Safe retries: a repeated request returns the same result and the same credits
- Replay and verification of any round
- Simulation with RTP, volatility, hit rate and error margins
- A dashboard to try changes to your math and compare runs, with animated replays for each game
- Weight tables built from your game code, with a target RTP solver and versioned publishing
- A gRPC server so a backend in any language can run your games, with a Python client
- Live RTP, win rate and alerts, and a way to pause a game or a player

It doesn't handle graphics, player accounts, wallets, balances, payments or operators.

## Try the dashboard

You need Node 24 or newer and pnpm.

```bash
pnpm install
```

```bash
pnpm dashboard
```

Then open http://localhost:4700. It comes with dice, mines, blackjack, roulette and slots.

Change the math and compare the result with an earlier run:

![Two runs side by side](docs/screenshots/comparison.jpg)

Play single rounds and follow them step by step:

![A free spin being played back](docs/screenshots/slots.jpg)

## Write a game

A game says how a round starts and what a player can do in it. This one is a coin flip:

```ts
import { gameBuilder, instantRound, ratio } from '@fortuna/core'

interface CoinTypes {
  math: null
  public: { isHeads?: boolean }
  secret: null
  private: never
  input: null
  events: { flip: { isHeads: boolean } }
}

const builder = gameBuilder<CoinTypes>()

export const coin = builder.define({
  id: 'coin',
  version: 1,
  players: { min: 1, max: 1 },
  math: null,
  modes: { main: { costMultiplier: 1 } },
  initialState: () => ({ public: {}, secret: null, private: {} }),

  start: instantRound((context, player) => {
    const isHeads = context.rng.intBelow(2) === 0
    context.state.public.isHeads = isHeads
    context.emit('flip', { isHeads })
    if (isHeads) {
      context.pay(player, context.baseBet(player), ratio(19, 10))
    }
  }),
})
```

Run it with an engine. Fortuna never moves money. You take each stake from the player first and
pay the `credits` the engine returns. `memoryOperator` does that for tests and for trying things out.

```ts
import { createEngine, localSource, memoryOperator, memoryStorage } from '@fortuna/core'

const engine = createEngine({ games: [coin], storage: memoryStorage(), random: localSource })

// Without this helper: take `quoteStart` from the player, then call `engine.start` with it as `staked`.
const operator = memoryOperator(engine, { ann: 1000n })
const round = await operator.start({
  gameId: 'coin',
  requestId: 'first-flip',
  bets: { ann: 100n },
  currency: 'EUR',
})
```

Money is a `bigint` in the smallest unit of the currency. Game code gets randomness from
`context.rng` and time from `context.now`.

To see your game in the dashboard, export it from a module and point the dashboard at it:

```ts
export const games = [coin]
```

```bash
node packages/dashboard/src/server/cli.ts path/to/games.ts
```

## Run the server

The server lets a backend in any language play your games over gRPC. The contract is
[`fortuna.proto`](packages/server/proto/fortuna.proto).

```bash
pnpm server
```

Fortuna never moves money. Your backend asks for the stake (`QuoteStart`, `QuoteAct`), takes it from
the player, reports it as `staked` and pays the `credits` in the reply. Repeating a `requestId`
returns the same credits, so retries are safe. [`clients/python`](clients/python) has a client and an
example. Pass `--live host:port` to the dashboard to see live numbers next to your simulations and to
pause a game.

## Repository

| Package               | What's in it                                |
| --------------------- | ------------------------------------------- |
| `packages/core`       | Round engine, randomness, replay            |
| `packages/storage`    | Postgres and SQLite storage                 |
| `packages/simulator`  | Simulation and exact calculation            |
| `packages/tables`     | Table stats, weight solver and version store |
| `packages/dashboard`  | Dashboard server and UI                     |
| `packages/server`     | gRPC server, pause controls, live stats and alerts |
| `clients/python`      | Python client for the server                |
| `packages/examples`   | Example games                               |

- [Roadmap](ROADMAP.md)
- [Design](docs/design.md)
- [Contributing](CONTRIBUTING.md)

`pnpm check` runs the type check, lint, format check and tests. `pnpm dev` runs the dashboard with
hot reload while you work on it.

## Current limits

- Only single player games run. Shared rounds and timers come later.
- The dashboard has no login and only answers on your own machine.
- The server has one optional shared token and no TLS. Run it on a private network.
- Live counters are kept in memory and start again when the server restarts.
- Fortuna doesn't promise that your game will pass certification.

## License

[Apache 2.0](LICENSE)
