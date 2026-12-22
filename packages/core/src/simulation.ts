import { FortunaError } from './errors.ts'
import { addStakes, checkSetup, createContext, newSnapshot, parse } from './round.ts'
import type {
  AnyGame,
  Move,
  SimulatedMove,
  SimulatedRound,
  SimulationRequest,
  Strategy,
} from './types.ts'

export { checkGame, mathHash } from './round.ts'
export { WordRng } from './random.ts'
export { checkTable, TableRng } from './tables.ts'

const PLAYER = 'player'
const MAX_MOVES = 10_000

/**
 * Plays a whole single player round in memory, for simulation only.
 * It skips the copies the engine makes, so never use it to run real rounds.
 */
export function playRound(game: AnyGame, request: SimulationRequest): SimulatedRound {
  const { mode, bet, rng, trace = false } = request
  if (game.players.min > 1) {
    throw new FortunaError('unsupported', 'Only single player games can be simulated for now')
  }
  const setup = checkSetup(game, {
    roundId: 'simulation',
    players: [PLAYER],
    mode,
    input: request.input,
    bets: { [PLAYER]: bet },
    currency: 'SIM',
  })
  const snapshot = newSnapshot(game, setup, '')
  const { context, events } = createContext(game, snapshot, 0, rng, trace)
  const moves: SimulatedMove[] = []

  function record(move: Move): void {
    if (trace) {
      moves.push({ ...move, events: events.splice(0) })
    }
  }

  const multiplier = BigInt(game.modes[mode]?.costMultiplier ?? 1)
  addStakes(snapshot, game.openingStakes?.(context) ?? { [PLAYER]: bet * multiplier })
  game.start(context)
  record({ action: 'start' })

  const strategy = snapshot.status === 'open' ? findStrategy(game, request.strategy) : undefined
  let moveCount = 0
  while (strategy && snapshot.status === 'open') {
    if (moveCount++ === MAX_MOVES) {
      throw new FortunaError('not-allowed', `The round did not end after ${MAX_MOVES} moves`)
    }
    const move = strategy({
      public: snapshot.state.public,
      private: snapshot.state.private[PLAYER],
    })
    const actions = game.actions ?? {}
    const action = Object.hasOwn(actions, move.action) ? actions[move.action] : undefined
    const call = { player: PLAYER }
    if (!action || action.timerOnly || action.isAllowed?.(context, call) === false) {
      throw new FortunaError(
        'not-allowed',
        `The strategy chose ${move.action}, which is not allowed`,
      )
    }
    const input = parse(action.input, move.input)
    const stake = action.extraStake?.(context, { ...call, input }) ?? 0n
    addStakes(snapshot, { [PLAYER]: stake })
    action.run(context, { ...call, input })
    record(move)
  }

  return {
    staked: snapshot.staked[PLAYER] ?? 0n,
    paid: snapshot.paid[PLAYER] ?? 0n,
    reachedMaxWin: context.reachedMaxWin(PLAYER),
    moves,
    snapshot,
  }
}

function findStrategy(game: AnyGame, name: string | undefined): Strategy<any> {
  const strategies = game.strategies ?? {}
  const strategy = name && Object.hasOwn(strategies, name) ? strategies[name] : undefined
  if (!strategy) {
    throw new FortunaError('invalid-request', `${game.id} needs a strategy to be simulated`)
  }
  return strategy
}
