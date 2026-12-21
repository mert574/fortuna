import { type AnyGame, decode, encode, type Rng, type SimulatedRound } from '@fortuna/core'
import { checkGame, mathHash, playRound } from '@fortuna/core/simulation'
import { EnumeratingRng } from './exact.ts'
import { FastRng, ForcedRng } from './rng.ts'
import { addRound, emptyTally } from './tally.ts'
import type {
  GameInfo,
  GameSettings,
  RunRequest,
  ScenarioRequest,
  ScenarioResult,
  Tally,
  TaskResult,
  Visual,
} from './types.ts'

// Large, so that rounding to whole units barely moves the results.
const DEFAULT_BET = 1_000_000n
const MAX_OUTCOMES = 20_000_000

export function describeGame(game: AnyGame): GameInfo {
  return {
    id: game.id,
    version: game.version,
    modes: game.modes,
    mathHash: mathHash(game),
    mathJson: encode(game.math),
    exampleInput: game.exampleInput ?? null,
    takesInput: game.input !== undefined,
    actions: Object.keys(game.actions ?? {}),
    strategies: Object.keys(game.strategies ?? {}),
  }
}

function prepare(games: readonly AnyGame[], settings: GameSettings) {
  const found = games.find((candidate) => candidate.id === settings.gameId)
  if (!found) {
    throw new Error(`Unknown game ${settings.gameId}`)
  }
  let game = found
  if (settings.mathJson !== undefined) {
    game = { ...found, math: decode(settings.mathJson) }
  }
  checkGame(game)
  const bet = settings.bet ?? DEFAULT_BET
  const cost = game.modes[settings.mode]?.costMultiplier ?? 1
  return { game, bet, cost }
}

function play(game: AnyGame, settings: GameSettings, bet: bigint, rng: Rng, trace = false) {
  const { mode, input, strategy } = settings
  return playRound(game, { mode, input, strategy, bet, rng, trace })
}

function result(game: AnyGame, tally: Tally): TaskResult {
  return { tally, mathHash: mathHash(game), mathJson: encode(game.math) }
}

export function simulateChunk(
  games: readonly AnyGame[],
  request: RunRequest,
  seed: string,
  rounds: number,
): TaskResult {
  const { game, bet, cost } = prepare(games, request)
  const rng = new FastRng(seed)
  const tally = emptyTally()
  for (let index = 0; index < rounds; index++) {
    addRound(tally, play(game, request, bet, rng), bet, cost)
  }
  return result(game, tally)
}

export function calculateExact(games: readonly AnyGame[], request: RunRequest): TaskResult {
  const { game, bet, cost } = prepare(games, request)
  const rng = new EnumeratingRng(MAX_OUTCOMES)
  const tally = emptyTally()
  do {
    const round = play(game, request, bet, rng)
    addRound(tally, round, bet, cost, rng.probability)
  } while (rng.advance())
  return result(game, tally)
}

export function playScenario(
  games: readonly AnyGame[],
  request: ScenarioRequest,
  visuals: Record<string, Visual> = {},
): ScenarioResult {
  const { game, bet } = prepare(games, request)
  const seed = request.seed ?? crypto.randomUUID()
  const rng = new ForcedRng(seed, request.forcedDraws ?? [])
  const round: SimulatedRound = play(game, request, bet, rng, true)
  return {
    bet: String(bet),
    staked: String(round.staked),
    paid: String(round.paid),
    movesJson: encode(round.moves),
    stateJson: encode(round.snapshot.state),
    blocks:
      visuals[game.id]?.({
        state: round.snapshot.state,
        input: round.snapshot.input,
        math: game.math,
        mode: round.snapshot.mode,
        moves: round.moves,
      }) ?? [],
  }
}
