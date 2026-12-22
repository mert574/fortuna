import { decode, encode, stableEncode } from './codec.ts'
import { FortunaError } from './errors.ts'
import { SeededRng } from './random.ts'
import { checkTable, pickStory, TableRng } from './tables.ts'
import type { Ratio } from './ratio.ts'
import { sha256 } from './sources.ts'
import type {
  Amounts,
  AnyGame,
  Applied,
  Context,
  GameEvent,
  GameTypes,
  MinorUnits,
  PlayerId,
  Rng,
  RoundSetup,
  Schema,
  Snapshot,
  StepRequest,
  OutcomeTable,
  ValidationResult,
} from './types.ts'

export function mathHash(game: AnyGame): string {
  return sha256(stableEncode({ math: game.math, modes: game.modes }))
}

const MAX_ID_LENGTH = 128

/** Refuses ids such as "constructor" that collide with built in object properties. */
export function checkId(kind: string, id: unknown): void {
  const isText = typeof id === 'string' && id.length > 0 && id.length <= MAX_ID_LENGTH
  if (!isText || id in Object.prototype || id.includes('\0')) {
    throw new FortunaError('invalid-request', `Invalid ${kind}`)
  }
}

export function checkGame(game: AnyGame): void {
  const modes = Object.values(game.modes)
  if (modes.length === 0) {
    throw new Error(`${game.id} needs at least one mode`)
  }
  const multipliers = modes.flatMap((mode) => [mode.costMultiplier, mode.maxWinMultiplier])
  const areWhole = multipliers.every((value) => {
    return value === undefined || (Number.isInteger(value) && value > 0)
  })
  if (!areWhole) {
    throw new Error(`${game.id} multipliers must be whole numbers above zero`)
  }
  mathHash(game)
}

export function checkSetup(game: AnyGame, setup: RoundSetup): RoundSetup {
  const { players, mode, bets } = setup
  const { min, max } = game.players
  if (players.length < min || players.length > max) {
    throw new FortunaError('invalid-request', `${game.id} takes ${min} to ${max} players`)
  }
  if (!Object.hasOwn(game.modes, mode)) {
    throw new FortunaError('invalid-request', `Unknown mode ${mode}`)
  }
  players.forEach((player) => checkId('player id', player))
  if (Object.values(bets).some((bet) => typeof bet !== 'bigint' || bet <= 0n)) {
    throw new FortunaError('invalid-request', 'Every bet must be above zero')
  }
  return { ...setup, input: parse(game.input, setup.input) }
}

export function newSnapshot(
  game: AnyGame,
  setup: RoundSetup,
  seed: string,
  table?: OutcomeTable,
): Snapshot {
  const { players, mode, input } = setup
  const state = game.initialState({ players, mode, input, math: game.math })
  const snapshot: Snapshot = {
    ...setup,
    state,
    staked: {},
    paid: {},
    rake: 0n,
    tags: [],
    seed,
    randomPosition: 0,
    status: 'open',
  }
  delete snapshot.table
  if (table) {
    checkTable(game, table)
    const { pick, position } = pickStory(table, seed)
    snapshot.table = pick
    snapshot.randomPosition = position
  }
  return snapshot
}

export function openingStakes(game: AnyGame, snapshot: Snapshot, now: number): Amounts {
  const { context } = createPreview(game, snapshot, now)
  if (game.openingStakes) {
    return game.openingStakes(context)
  }
  const multiplier = BigInt(game.modes[snapshot.mode]?.costMultiplier ?? 1)
  return Object.fromEntries(
    snapshot.players.map((player) => [player, context.baseBet(player) * multiplier]),
  )
}

export function applyStart(
  game: AnyGame,
  before: Snapshot,
  stakes: Amounts,
  now: number,
  table?: OutcomeTable,
): Applied {
  const snapshot = clone(before)
  addStakes(snapshot, stakes)
  return run(game, snapshot, now, (context) => game.start(context), table)
}

export function stakeFor(game: AnyGame, before: Snapshot, step: StepRequest): MinorUnits {
  const { action, input } = allowedAction(game, before, step)
  const { context } = createPreview(game, before, step.now)
  return action.extraStake?.(context, { player: step.player, input }) ?? 0n
}

export function applyAction(game: AnyGame, before: Snapshot, step: StepRequest): Applied {
  const { action, input } = allowedAction(game, before, step)
  const stake = stakeFor(game, before, step)
  const snapshot = clone(before)
  addStakes(snapshot, { [step.player]: stake })
  return run(game, snapshot, step.now, (context) => {
    action.run(context, { player: step.player, input })
  })
}

function allowedAction(game: AnyGame, snapshot: Snapshot, step: StepRequest) {
  const actions = game.actions ?? {}
  const action = Object.hasOwn(actions, step.action) ? actions[step.action] : undefined
  if (snapshot.status === 'ended') {
    throw new FortunaError('not-allowed', 'The round has ended')
  }
  if (!action || action.timerOnly) {
    throw new FortunaError('not-allowed', `Unknown action ${step.action}`)
  }
  if (!snapshot.players.includes(step.player)) {
    throw new FortunaError('not-allowed', 'The player is not in this round')
  }
  const { context } = createPreview(game, snapshot, step.now)
  if (action.isAllowed && !action.isAllowed(context, { player: step.player })) {
    throw new FortunaError('not-allowed', `${step.action} is not allowed right now`)
  }
  return { action, input: parse(action.input, step.input) }
}

const NO_RANDOMNESS: Rng = {
  intBelow: refuseRandomness,
  pickWeighted: refuseRandomness,
  shuffle: refuseRandomness,
  choose: refuseRandomness,
}

function refuseRandomness(): never {
  throw new Error('Random numbers are only available in start and run')
}

// Checks work on a copy and get no randomness, because their draws would not be kept.
function createPreview(game: AnyGame, snapshot: Snapshot, now: number) {
  return createContext(game, clone(snapshot), now, NO_RANDOMNESS)
}

function run(
  game: AnyGame,
  snapshot: Snapshot,
  now: number,
  play: (context: Context<GameTypes>) => void,
  table?: OutcomeTable,
): Applied {
  const pick = snapshot.table
  const draws = table && pick ? table.rows[pick.row]?.stories[pick.story] : undefined
  if (pick && !draws) {
    throw new Error('The table has no outcome for this round')
  }
  const rng = draws ? new TableRng(draws) : new SeededRng(snapshot.seed, snapshot.randomPosition)
  const { context, events, payouts } = createContext(game, snapshot, now, rng)
  play(context)
  if (rng instanceof TableRng) {
    rng.finish()
  } else {
    snapshot.randomPosition = rng.position
  }
  return { snapshot, events, payouts }
}

export function createContext(
  game: AnyGame,
  snapshot: Snapshot,
  now: number,
  rng: Rng,
  keepsEvents = true,
) {
  const events: GameEvent[] = []
  const payouts: Amounts = {}

  function baseBet(player: PlayerId): MinorUnits {
    return snapshot.bets[player] ?? 0n
  }

  function maxWin(player: PlayerId): MinorUnits | undefined {
    const multiplier = game.modes[snapshot.mode]?.maxWinMultiplier
    if (multiplier === undefined) {
      return undefined
    }
    return baseBet(player) * BigInt(multiplier)
  }

  function reachedMaxWin(player: PlayerId): boolean {
    const limit = maxWin(player)
    return limit !== undefined && (snapshot.paid[player] ?? 0n) >= limit
  }

  function pay(player: PlayerId, amount: MinorUnits, multiplier?: Ratio): void {
    if (!snapshot.players.includes(player) || amount < 0n) {
      throw new Error(`Invalid payout of ${amount} to ${player}`)
    }
    let payout = multiplier?.applyTo(amount) ?? amount
    const paidSoFar = snapshot.paid[player] ?? 0n
    const limit = maxWin(player)
    if (limit !== undefined && paidSoFar + payout > limit) {
      payout = limit - paidSoFar
    }
    if (payout > 0n) {
      snapshot.paid[player] = paidSoFar + payout
      payouts[player] = (payouts[player] ?? 0n) + payout
    }
  }

  const context: Context<GameTypes> = {
    players: snapshot.players,
    mode: snapshot.mode,
    math: game.math,
    input: snapshot.input,
    now,
    rng,
    state: snapshot.state,
    baseBet,
    totalStaked: (player) => snapshot.staked[player] ?? 0n,
    reachedMaxWin,
    pay,
    rake(amount) {
      snapshot.rake += amount
    },
    emit(name, data, options) {
      if (!keepsEvents) {
        return
      }
      // Copied so later changes to state don't rewrite past events.
      const event: GameEvent = { name, data: clone(data) }
      if (options) {
        event.to = options.to
      }
      events.push(event)
    },
    tag(name) {
      if (!snapshot.tags.includes(name)) {
        snapshot.tags.push(name)
      }
    },
    schedule() {
      throw new FortunaError('unsupported', 'Timers arrive with multiplayer in phase 5')
    },
    end() {
      snapshot.status = 'ended'
    },
  }
  return { context, events, payouts }
}

export function addStakes(snapshot: Snapshot, stakes: Amounts): void {
  for (const [player, amount] of Object.entries(stakes)) {
    snapshot.staked[player] = (snapshot.staked[player] ?? 0n) + amount
  }
}

export function parse(schema: Schema<unknown> | undefined, value: unknown): unknown {
  if (!schema) {
    if (value !== undefined && value !== null) {
      throw new FortunaError('invalid-request', 'This takes no input')
    }
    return null
  }
  const result = schema['~standard'].validate(value)
  if (result instanceof Promise) {
    throw new FortunaError('unsupported', 'Input schemas must validate synchronously')
  }
  const { issues, value: parsed } = result as ValidationResult
  if (issues) {
    throw new FortunaError('invalid-request', `Invalid input: ${encode(issues)}`)
  }
  return parsed
}

function clone<Value>(value: Value): Value {
  return decode<Value>(encode(value))
}
