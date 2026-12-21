# Design

The types in `packages/core/src` are the contract. The games in `packages/examples/src` use it.

## Game contract

- A round is a state machine. `initialState` builds it, `start` runs once and `actions` move it forward.
- Every round is multiplayer underneath. A single player game is a table of one.
- State has three parts: `public`, `secret` and `private` per player.
- Game code is synchronous. It gets randomness from `ctx.rng` and time from `ctx.now`.
- Money is a `bigint` in the smallest unit. Multipliers are exact ratios. Payouts round down.
- Events are the output a frontend plays.
- Extra money is declared with `extraStake` so the engine can debit it before the action runs.
- Timers run actions marked `timerOnly`. Players can't call them. Timers due at the same moment run
  in the order they were set.

## Randomness

The random source is async and returns 32 bytes once per round. The engine stores that seed with
the secret state and expands it into every number the round needs. A step resumed on another
instance continues from the same position.

This suits provably fair well. A source that must produce every single number itself doesn't fit
and would need a change here.

## Applying a step

1. Load the round. A repeated `requestId` returns the earlier result.
2. Check `isAllowed` and the input schema.
3. If there is a stake, save an intent and then call `wallet.debit`.
4. Run the action on a copy of the state. If it throws, nothing is kept.
5. Commit the record, the step and the pending credits in one transaction. The commit uses up the
   intent.
6. Send the pending wallet calls. They are retried with the same `txId`.

A retry must be the same request. A `requestId` reused for something else is rejected.

The wallet must reject a debit whose `txId` it has already refunded, because a slow debit can
arrive after its refund.

A stake that can't be committed is abandoned. That turns its intent into a pending refund, and its
`txId` can never be used again. `engine.recover` does this for intents left behind by a crash.

`txId` is built from the round, player and request so it never changes on retry.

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
| fortuna_intents | txId | stakes debited but not yet committed, or abandoned |
| fortuna_outbox | txId | credits and refunds still to send |
| fortuna_fair_seeds | player | server seed, client seed, nonce |
| fortuna_leases | roundId | owner, token, expiry |
| fortuna_timers | roundId, action, player | due time |

Everything about a round is keyed by `roundId`, so tables can be partitioned by it. Nothing needs
a transaction across rounds.

## Simulation

The simulator plays rounds with the same game code but without storage, a wallet or state copies.
It uses a faster generator than real rounds. The mapping from random words to results is the same.

- Payouts and stakes are measured in multiples of the base bet. RTP is total paid over total staked.
- Error margins are 95% intervals. With rare big wins the real error can be larger than shown.
- Exact calculation walks every possible draw. Use `rng.choose` when the order of picks doesn't
  matter, so there are fewer paths to walk.
- Forced draws replace the first results of `rng.intBelow`. Only the simulator has them.
- Every run uses new worker threads, so it always reads the current game code.

## Dashboard

Point it at a module that exports `games`. It only listens on the local machine and has no login.

```
node packages/dashboard/src/server/cli.ts path/to/games.ts
```

The module can also export `visuals`, one function per game id. It turns a finished round into
simple blocks (cards, a grid of tiles or a scale) that the dashboard draws for a single round.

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
- Table mode only fits games without actions. The engine should refuse it otherwise.
- `schedule` takes an action name as plain text. A typo is only caught when the game runs.
