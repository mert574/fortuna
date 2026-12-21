# Design

The types in `packages/core/src` are the contract. The six games in `packages/examples/src` use it.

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

1. Load the round. Reject a repeated `requestId` and return the earlier result.
2. Check `isAllowed` and the input schema.
3. If there is a stake, save the intent and then call `wallet.debit`.
4. Run the action on a copy of the state. If it throws, nothing is kept and the stake is refunded.
5. Commit the record, the step, the timers and the pending credits in one transaction.
6. Send events and run the outbox. Wallet calls are retried with the same `txId`.

If an instance dies between 3 and 5, a recovery job finds the intent with no step and refunds it. It only picks up intents old enough that no step can still be running.

`txId` is built from the round, player and request so it never changes on retry.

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

| Table | Key | Holds |
|---|---|---|
| rounds | roundId | record, revision, status, snapshot |
| steps | roundId, revision | action, player, input, time |
| intents | txId | stakes debited but not yet committed |
| outbox | txId | credits and refunds still to send |
| leases | roundId | owner, token, expiry |
| timers | roundId, action, player | due time |

Everything about a round is keyed by `roundId`, so tables can be partitioned by it. Nothing needs
a transaction across rounds.

## Not settled yet

- Provably fair needs a counter per player. It should live with the player's seed so it isn't a
  global counter.
- Crash keeps all bets in one state object. That may be slow to snapshot with thousands of
  players. Measure it in phase 5.
- Table mode only fits games without actions. The engine should refuse it otherwise.
- `schedule` takes an action name as plain text. A typo is only caught when the game runs.
