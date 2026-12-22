# Design

The types in `packages/core/src` are the contract. The games in `packages/examples/src` use it.

## Game contract

- A round is a state machine. `initialState` builds it, `start` runs once and `actions` move it forward.
- Every round is multiplayer underneath. A single player game is a table of one.
- State has three parts: `public`, `secret` and `private` per player.
- Game code is synchronous. It gets randomness from `ctx.rng` and time from `ctx.now`.
- Money is a `bigint` in the smallest unit. Multipliers are exact ratios. Payouts round down.
- Events are the output a frontend plays.
- Extra money is declared with `extraStake`. The engine tells the operator how much to take first.
- Timers run actions marked `timerOnly`. Players can't call them. Timers due at the same moment run
  in the order they were set.

## Randomness

The random source is async and returns 32 bytes once per round. The engine stores that seed with
the secret state and expands it into every number the round needs. A step resumed on another
instance continues from the same position.

This suits provably fair well. A source that must produce every single number itself doesn't fit
and would need a change here.

## Money

Fortuna never moves money. The operator's backend does, and Fortuna checks and records it.

- **Before a call.** The operator asks `quoteStart` or `quoteAct` for the stake, takes it from the
  player and passes the amount as `staked`. A call whose `staked` doesn't match is refused with
  `wrong-stake` and nothing is kept.
- **After a call.** The reply has `credits`, one per paid player. The operator pays them.
- **Retries.** A repeated `requestId` returns the earlier result with the same credits. A credit's
  `txId` is built from the round, player and request, so it never changes and the operator can skip
  credits it has already paid. If a call fails, nothing is kept and the operator gives the stake back.

Both sides dedupe by id, so a crash between taking a stake and calling Fortuna, or between a reply
and the payout, ends with the money in one place once the operator repeats the request.

## Applying a step

1. Load the round. A repeated `requestId` returns the earlier result.
2. Check `isAllowed` and the input schema.
3. Check that `staked` matches the stake the game needs.
4. Run the action on a copy of the state. If it throws, nothing is kept.
5. Commit the record and the step in one transaction. The commit fails if the revision moved. The
   loser reloads and checks again.

A retry must be the same request. A `requestId` reused for something else is rejected.

## Provably fair

Before betting the player can see the hash of the current server seed and of the next one. Each
round seed is made from the server seed, the client seed and a nonce. Rotating reveals the current
server seed, moves to the next one and applies the player's new client seed. It is refused while a
round using the seed is open, because the seed would give away hidden state.

The first pair uses a default client seed, so a player should rotate once before betting. To check
a round, pass the verifier the hash and client seed the player saw.

Replay proves a record follows the rules. It can't prove the bets and inputs are the ones the
player sent. That needs receipts kept outside the record.

## Several instances

Single player rounds have no owner. Any instance applies a step and the commit fails if the
revision moved. The loser reloads and checks again.

Shared rounds have one owner that holds the state in memory and applies actions one at a time.

- Ownership is a lease row with a token that grows on every takeover.
- Every commit carries the token. An old owner's commit fails.
- Other instances look up the owner and forward actions over gRPC.
- A new owner loads the last record and replays the steps after it.
- Timers are stored with the round, so the new owner can set them again.

Busy rounds commit steps in batches and write the snapshot less often. A bet is confirmed only
after its batch is saved.

## Storage

Fortuna can share the developer's database. Every table starts with `fortuna_`, including its
migration history. On Postgres the tables also live in their own `fortuna` schema.

| Table | Key | Holds |
|---|---|---|
| fortuna_rounds | roundId | record, revision, status, snapshot |
| fortuna_steps | roundId, revision | action, player, input, time |
| fortuna_fair_seeds | player | server seed, client seed, nonce |
| fortuna_leases | roundId | owner, token, expiry |
| fortuna_timers | roundId, action, player | due time |

Everything about a round is keyed by `roundId`, so tables can be partitioned by it. Nothing needs
a transaction across rounds.

## Server

`fortuna-server` runs the engine behind gRPC so a backend in any language can use it. The contract is
`packages/server/proto/fortuna.proto`.

- **Calls.** `Start`, `Act` and `View` mirror the engine. Amounts are decimal strings. Game input and
  state are JSON text. `Commitment` and `RotateSeed` are the provably fair calls.
- **Money.** The calls follow the Money section above. `QuoteStart` and `QuoteAct` give the stake and
  `Start` and `Act` return the credits. There is no wallet service to run.
- **Auth.** An optional token is checked in the `authorization` metadata of every call.
- **Pause.** A game or a player reference can be paused. A paused game refuses new rounds and rounds
  already open can finish. A paused player can't start or act. Pauses survive a restart, and every pause
  and resume is logged with who did it and why.
- **Live stats.** Finished rounds are counted per game, mode and currency: RTP, win rate and the tags
  the game sets (`context.tag`), which are the game specific metrics. The counters live in memory and
  start again when the server restarts. Send rounds to ClickHouse with `--clickhouse` to keep them.
- **Alerts.** When the RTP over the last 1000 rounds is more than four standard errors from the mode's
  `targetRtp`, an alert goes to `Watch` streams and to the webhooks, signed with HMAC SHA-256. Pauses and
  unexpected errors raise alerts too.
- **Dashboard.** `--live host:port` shows the live numbers next to simulations and adds a pause button.

```
node packages/server/src/cli.ts path/to/games.ts
```

The Python client is in `clients/python`. A games module may also export `server` with settings such
as `expectedRtp` and `alertRules`.

## Simulation

The simulator plays rounds with the same game code but without storage or state copies.
It uses a faster generator than real rounds. The mapping from random words to results is the same.

- Payouts and stakes are measured in multiples of the base bet. RTP is total paid over total staked.
- Error margins are 95% intervals. With rare big wins the real error can be larger than shown.
- Exact calculation walks every possible draw. Use `rng.choose` when the order of picks doesn't
  matter, so there are fewer paths to walk.
- Forced draws replace the first results of `rng.intBelow`. Only the simulator has them.
- Every run uses new worker threads, so it always reads the current game code.

## Tables

A table lets a mode draw its rounds from a list of results instead of from live randomness. The
game code is the same either way, so one slot works both ways.

- **Building.** The simulator plays the game and writes down every draw the game makes. Rounds are
  grouped by payout and by the tags the game set (`context.tag`). A row holds the payout, its tags,
  how often it was seen (`observed`, which never changes), its `weight` and a few `stories`, which
  are lists of draws that give that payout. Tags make the parts of a game, such as free spins,
  show up as components of the RTP.
- **Playing.** The engine is given `tables`. A mode with a table picks a row by weight and a story
  at random, using the round's seed. It then runs the game code with the story's draws in place of
  random numbers. The game must use every draw and no more, or the round fails. The record keeps
  the table hash and the pick.
- **Replay.** `replay` needs the table. It checks the hash, makes the same pick from the seed and
  plays the story again, so a round from a table verifies like any other.
- **Rules.** Only games without actions and without input fit. A table is tied to the math hash of
  the game and the engine refuses it when the math has changed.
- **Weights.** Only weights are edited. Stories stay as built, so each one still gives its payout.
  Publishing replays every story through the current game code first.
- **Editor.** Designers think in parts of the game and payout bands, not in thousands of rows, so
  the dashboard groups rows by component (the tags) and band (what a round returns compared to its
  cost). It shows where the RTP comes from, lets you set the chance of a group while the others
  give or take the difference, and lets you lock a group or a whole component to keep its chance.
  Every number is compared with the live version, and a row can be played from one of its stories.
  Tables can be exported as a lookup CSV (id, weight, payout) and a summary CSV.
- **Sample error.** The editor shows the RTP of the build with its 95% margin, and how many rows
  were seen only once and how much of the RTP they carry. Edits never change these numbers.
- **Solver.** `solveWeights` tilts the unlocked rows by e^(k * return) until the table pays the
  target RTP. It keeps the shape of the table and gives the same result every time. Locked rows
  keep their chance. `solveSetting` finds a number in the math, such as a paytable scale, for a
  wanted RTP by bisection. It is a library function and has no dashboard control yet.
- **Versions.** The file store keeps `<dir>/<game>/<mode>/<version>.json`. A version never changes.
  The latest is live, and going back means publishing an old version again. `store.live()` gives
  the tables to pass to the engine.

A table made from a sample has the error of that sample, and rare big wins may be missing. Build
with more rounds, then use the solver to land on the RTP you want.

## Dashboard

Point it at a module that exports `games`. It only listens on the local machine and has no login.

```
node packages/dashboard/src/server/cli.ts path/to/games.ts [--tables .fortuna/tables] [--live host:port]
```

The module can also export `visuals`, one function per game id. It turns a finished round into
simple blocks (cards, a grid of tiles or a scale) that the dashboard draws for a single round.

A game can replace how the dashboard draws a kind of block. The slot does this for its grid, which
becomes a reel board. The game keeps its UI next to its math (`packages/examples/src/ui`) and the
dashboard picks it up through the `game-ui` alias in `vite.config.ts`. To use another game's UI,
set `FORTUNA_GAME_UI` to its entry file when building or running the dashboard. The entry exports
`gameUi`, keyed by game id, and the type comes from `@fortuna/dashboard/ui`. The dashboard has to
be built again for a new UI, because it is bundled with it.

Every game has its own UI for its blocks, with GSAP animations that respect `prefers-reduced-motion`.
Planned: whole panels, such as a reel strip editor, and wording that a game can override.

While working on Fortuna itself, `pnpm dev` runs it on http://localhost:4701 with hot reload.

`pnpm dashboard` builds it and serves the example games. It needs Node 24 or newer to read
TypeScript files directly.

## Not settled yet

- An open round has no expiry or way to cancel it. After a game update it can't be finished.
- `isAllowed` doesn't see the input, so input can only be rejected in `run`.
- Exact calculation can't handle games that shuffle a deck, such as blackjack.
- The simulator only plays single player games.
- The dashboard keeps runs in memory. They are gone after a restart.
- A strategy can't see the round input, such as the mine count.
- Max win is based on the bet a round starts with. Crash takes bets later, so this needs work
  in phase 5, along with letting players join a running round.
- The poker sketch doesn't check raise sizes or reveal hands at showdown.
- Timers, leases and round ownership are not built yet. They come in phase 5.
- Crash keeps all bets in one state object. That may be slow to snapshot with thousands of
  players. Measure it in phase 5.
- Tables are drawn from a sample, so the rarest wins are missing or have only one story. A way to
  add them on purpose, for example from forced draws, is not built.
- The table editor changes weights only. It can't add a row or edit what a row pays. The solver
  can pin chances through locks, but not a hit frequency or an average win directly.
- `schedule` takes an action name as plain text. A typo is only caught when the game runs.
- The server's live counters and alerts live in memory. Only the ClickHouse sink keeps history, and
  it has not been tried against a real ClickHouse.
- If the server can't reach storage it answers with a generic internal error instead of
  `UNAVAILABLE`.
- The provably fair source only supports single player rounds, so shared rounds need it extended.
- The target solver suggests weights only. It can't suggest math settings such as `rtpPercent`.
- The server has no TLS and one shared token. A real deployment needs both stronger.
