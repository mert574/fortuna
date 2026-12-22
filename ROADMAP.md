# Fortuna roadmap

## What we are building

Fortuna is a game logic engine for iGaming. You write the rules and the math of your game in TypeScript. Fortuna runs the rounds, draws the random numbers, keeps the records and lets you simulate the math before real players see it.

Fortuna handles:

- randomness and provably fair rounds
- round state, payouts and records
- simulation and math analysis
- a dashboard for all your games
- alerts when something looks wrong

Fortuna does not handle graphics, player accounts, wallets, balances, payments or operators.

## Decisions so far

- Games are written in JavaScript or TypeScript.
- Use it as a library or run it as your own server for other languages.
- The core knows nothing about any specific game.
- Randomness comes from a pluggable async function. It gives one seed per round so game code doesn't need `await`.
- Every round is multiplayer underneath. Single player is a table of one.
- Money is stored in the smallest unit of each currency. We round but we don't convert.
- There is no API for changing outcomes based on a player or profit.
- Outcomes can be drawn live or picked from a weighted table. Both are fully supported.
- The license is Apache 2.0.
- The dashboard is generic. A game can add its own panels and wording to it, but there is no separate app per game.
- We make certification easier. We don't promise compliance.

## Scale

Several instances run at the same time from the start. We design for this early.

- Any instance can handle any step of a single player round. A version check stops two instances from applying the same action.
- One instance owns each shared round and keeps it in memory. Other instances forward actions to it over gRPC.
- Ownership is recorded in Postgres. If an owner dies another instance replays the action log and takes over. The old owner can no longer write.
- A bet is confirmed only after it is saved.
- There are no global counters and no transactions across partitions.
- There is no message queue for now. We can add one later if forwarding gets messy.

## Data

The developer owns the data and it lives in their database. Fortuna writes it through a storage interface.

- Fortuna writes round state, actions, stake amounts, payouts, seeds, nonces and versions.
- The developer keeps balances, players, backups, retention and legal duties.

## Tech stack

| Area | Choice |
|---|---|
| Language | Strict TypeScript |
| Runtime | Node 24, also tested on 26 |
| Repo | pnpm workspaces |
| Build | tsdown for libraries, Vite for the dashboard |
| Tests | Vitest, Playwright for the dashboard |
| Server | Fastify with ConnectRPC |
| Database | Postgres in production, SQLite for local development |
| Database access | Kysely, better-sqlite3 |
| Analytics | ClickHouse, optional |
| Validation | Zod |
| Simulation | Worker threads with Piscina |
| Lint and format | Oxlint, Prettier |
| Dashboard | Vue, Vue Router, VueUse |
| Data and tables | TanStack Query, Table and Virtual |
| Components | Tailwind with shadcn-vue |
| Charts | ECharts |
| Utilities | es-toolkit |
| Releases | Changesets |

The core package has no dependencies if we can manage it. It is the part that gets audited.

## Phase 0: Design the API and architecture

- Type the sketches for dice, mines, blackjack, slot, poker and crash
- Settle actions, stakes, events, bet modes, players, private state and timers
- Design storage, partitioning, round ownership and recovery

**Done when:** all six games type check against one API and the multi instance design is written down.

## Phase 1: Core engine

- Round engine with actions and saved state
- Randomness interface with a local source and a provably fair source
- Number mapping without bias (dice rolls, shuffles, weighted picks)
- Payouts, rounding and max win
- Extra stakes during a round, safe to retry
- Round records, replay and a verifier
- Storage interface with SQLite and Postgres
- Version checks so several instances can share rounds
- Lint rules that block `Math.random` and clocks in game code

**Done when:** dice, mines and blackjack can be played, replayed and verified on more than one instance.

## Phase 2: Simulation and dashboard

- Simulator with RTP, volatility, hit rate, max win and error margins
- Exact calculation where the math allows it
- Player strategies for games with choices
- Long runs as background jobs with progress
- Forced scenarios, only inside the simulator
- Dashboard to view games and run and compare simulations
- First helpers for turns, phases, odds and single player games

**Done when:** a developer can change the math and see the effect in the dashboard.

## Phase 3: Slots and weighted tables

- Reels kit with lines, ways, clusters, pay anywhere, cascades and free spins
- Build a table from the same game code
- Visual weight editor with versioned publishing
- Target solver that suggests weights or settings for a wanted RTP

**Done when:** one slot works both live and from a table.

## Phase 4: Server and live monitoring

- Server with gRPC first
- One client for a language other than JavaScript
- Live analytics next to simulation results
- Game specific metrics
- Optional ClickHouse for heavy analytics
- Alerts for broken rules and unusual RTP
- Pause a game or a single player reference
- Webhooks and a log of who paused or resumed

**Done when:** a non JavaScript backend can run a game and we can watch and pause it.

## Phase 5: Multiplayer

- Shared rounds, turns, timers and private state
- Round ownership, forwarding and takeover
- Action log so busy rounds stay fast
- Cards and betting kits
- Crash first, then poker
- Load tests

**Done when:** crash and poker run with many players across several instances and replay correctly.

## Phase 6: Templates and release

- Ready made templates for common games
- Export of the files needed for certification with a math report
- Docs, examples and a public release

**Done when:** a new developer can ship a standard game from a template.

## Open questions

- Which other language gets the first client?
