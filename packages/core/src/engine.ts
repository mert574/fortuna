import { FortunaError } from './errors.ts'
import { stableEncode } from './codec.ts'
import {
  applyAction,
  applyStart,
  checkGame,
  checkId,
  checkSetup,
  mathHash,
  newSnapshot,
  openingStakes,
  stakeFor,
} from './round.ts'
import { sha256 } from './sources.ts'
import { checkTable } from './tables.ts'
import type {
  ActRequest,
  Amounts,
  AnyGame,
  Applied,
  Engine,
  EngineOptions,
  OutcomeTable,
  PlayerId,
  RequestIdentity,
  RoundRecord,
  RoundView,
  StartRequest,
  Step,
  StartQuote,
  ActQuote,
  MinorUnits,
  Transaction,
} from './types.ts'

const MAX_ATTEMPTS = 10
const BACKOFF_MS = 5
const START_ACTION = 'start'

function backOff(attempt: number): Promise<void> {
  const delayMs = Math.random() * BACKOFF_MS * attempt
  return new Promise((resolve) => setTimeout(resolve, delayMs))
}

export function createEngine(options: EngineOptions): Engine {
  const { storage, random } = options
  const clock = options.clock ?? Date.now
  const games = new Map(options.games.map((game) => [game.id, game]))
  if (games.size !== options.games.length) {
    throw new Error('Game ids must be unique')
  }
  options.games.forEach(checkGame)
  const tables = new Map<string, OutcomeTable>()
  for (const table of options.tables ?? []) {
    const game = games.get(table.gameId)
    if (!game) {
      throw new Error(`The table is for an unknown game ${table.gameId}`)
    }
    checkTable(game, table)
    tables.set(JSON.stringify([table.gameId, table.mode]), table)
  }

  function tableFor(gameId: string, mode: string): OutcomeTable | undefined {
    return tables.get(JSON.stringify([gameId, mode]))
  }

  function findGame(gameId: string): AnyGame {
    const game = games.get(gameId)
    if (!game) {
      throw new FortunaError('unknown-game', `Unknown game ${gameId}`)
    }
    return game
  }

  async function findRecord(roundId: string): Promise<RoundRecord> {
    const record = await storage.load(roundId)
    if (!record) {
      throw new FortunaError('unknown-round', `Unknown round ${roundId}`)
    }
    return record
  }

  function reused(): FortunaError {
    return new FortunaError('invalid-request', 'This requestId was used for a different request')
  }

  function credits({ roundId, snapshot }: RoundRecord, step: Step): Transaction[] {
    return Object.entries(step.payouts)
      .filter(([, amount]) => amount > 0n)
      .map(([player, amount]) => ({
        txId: `${roundId}:${player}:${step.requestId}:credit`,
        roundId,
        player,
        amount,
        currency: snapshot.currency,
      }))
  }

  function view(record: RoundRecord, player: PlayerId, step?: Step): RoundView {
    const { snapshot, roundId, revision, status, proof } = record
    const events = step?.events.filter((event) => !event.to || event.to === player) ?? []
    const result: RoundView = {
      roundId,
      revision,
      status,
      public: snapshot.state.public,
      private: snapshot.state.private[player],
      events,
      payouts: step?.payouts ?? {},
      credits: step ? credits(record, step) : [],
    }
    if (proof) {
      result.proof = proof
    }
    return result
  }

  async function earlierResult(roundId: string, request: RequestIdentity, player: PlayerId) {
    const step = await storage.findStep(roundId, request.requestId)
    if (!step) {
      return undefined
    }
    if (step.fingerprint !== request.fingerprint) {
      throw reused()
    }
    return view(await findRecord(roundId), player, step)
  }

  function stepFrom(applied: Applied, details: Omit<Step, 'events' | 'payouts'>): Step {
    return { ...details, events: applied.events, payouts: applied.payouts }
  }

  function checkStakes(required: Amounts, given: Amounts): void {
    const players = new Set([...Object.keys(required), ...Object.keys(given)])
    for (const player of players) {
      checkStake(required[player] ?? 0n, given[player] ?? 0n, player)
    }
  }

  function checkStake(required: MinorUnits, given: MinorUnits, player: PlayerId): void {
    if (required !== given) {
      throw new FortunaError(
        'wrong-stake',
        `Player ${player} must be charged ${required} but ${given} was reported`,
      )
    }
  }

  function roundIdFor(game: AnyGame, players: readonly string[], requestId: string): string {
    // Sorted, so a retry that lists the players in another order finds the same round.
    return sha256(JSON.stringify([game.id, players.toSorted(), requestId])).slice(0, 32)
  }

  async function setupFor(request: StartQuote, requestId: string) {
    const game = findGame(request.gameId)
    checkId('currency', request.currency)
    const players = Object.keys(request.bets)
    players.forEach((player) => checkId('player id', player))
    const roundId = roundIdFor(game, players, requestId)
    const mode = request.mode ?? Object.keys(game.modes)[0] ?? ''
    const setup = checkSetup(game, {
      roundId,
      players,
      mode,
      bets: request.bets,
      currency: request.currency,
      input: request.input,
    })
    return { game, setup, players, roundId, mode }
  }

  async function quoteStart(request: StartQuote): Promise<Amounts> {
    const { game, setup, mode } = await setupFor(request, 'quote')
    const empty = newSnapshot(game, setup, '', tableFor(game.id, mode))
    return openingStakes(game, empty, clock())
  }

  async function quoteAct(request: ActQuote): Promise<MinorUnits> {
    const record = await findRecord(request.roundId)
    const game = findGame(record.gameId)
    const step = {
      action: request.action,
      player: request.player,
      input: request.input ?? null,
      now: clock(),
    }
    return stakeFor(game, record.snapshot, step)
  }

  async function start(request: StartRequest): Promise<RoundView> {
    const { requestId, currency, bets, staked } = request
    checkId('requestId', requestId)
    const { game, setup, players, roundId, mode } = await setupFor(request, requestId)
    const [firstPlayer = ''] = players
    const identity = {
      requestId,
      fingerprint: sha256(
        stableEncode({ bets, staked, currency, mode: request.mode, input: request.input }),
      ),
    }

    const earlier = await earlierResult(roundId, identity, firstPlayer)
    if (earlier) {
      return earlier
    }

    const { seed, proof } = await random({ gameId: game.id, roundId, players })
    const table = tableFor(game.id, mode)
    const empty = newSnapshot(game, setup, Buffer.from(seed).toString('hex'), table)
    const now = clock()
    const stakes = openingStakes(game, empty, now)
    checkStakes(stakes, staked)
    const applied = applyStart(game, empty, stakes, now, table)

    const record: RoundRecord = {
      roundId,
      gameId: game.id,
      gameVersion: game.version,
      mathHash: mathHash(game),
      revision: 1,
      status: applied.snapshot.status,
      snapshot: applied.snapshot,
    }
    if (proof) {
      record.proof = proof
    }
    const step = stepFrom(applied, {
      roundId,
      revision: 1,
      requestId,
      action: START_ACTION,
      player: '',
      input: setup.input,
      now,
      fingerprint: identity.fingerprint,
    })

    const result = await storage.commit({ record, step })
    if (result === 'ok') {
      return view(record, firstPlayer, step)
    }
    const twin = await earlierResult(roundId, identity, firstPlayer)
    if (twin) {
      return twin
    }
    if (result === 'seed-rotated') {
      throw new FortunaError('conflict', 'The server seed was rotated. Send a new requestId')
    }
    throw new FortunaError('conflict', 'The round could not be saved')
  }

  async function act(request: ActRequest): Promise<RoundView> {
    const { roundId, requestId, player, action, staked } = request
    checkId('requestId', requestId)
    checkId('player id', player)
    const input = request.input ?? null
    const identity = {
      requestId,
      fingerprint: sha256(stableEncode({ action, player, input, staked })),
    }

    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
      const record = await findRecord(roundId)
      const earlier = await earlierResult(roundId, identity, player)
      if (earlier) {
        return earlier
      }

      const game = findGame(record.gameId)
      if (record.gameVersion !== game.version || record.mathHash !== mathHash(game)) {
        throw new FortunaError('unsupported', 'The round was started on another game version')
      }
      const stepRequest = { action, player, input, now: clock() }
      checkStake(stakeFor(game, record.snapshot, stepRequest), staked, player)
      const applied = applyAction(game, record.snapshot, stepRequest)

      const revision = record.revision + 1
      const next = {
        ...record,
        revision,
        status: applied.snapshot.status,
        snapshot: applied.snapshot,
      }
      const step = stepFrom(applied, {
        roundId,
        revision,
        requestId,
        ...stepRequest,
        fingerprint: identity.fingerprint,
      })
      if ((await storage.commit({ record: next, step })) === 'ok') {
        return view(next, player, step)
      }
      await backOff(attempt)
    }
    throw new FortunaError('conflict', 'The round kept changing. Try again')
  }

  return {
    start,
    act,
    quoteStart,
    quoteAct,
    async view(roundId, player) {
      return view(await findRecord(roundId), player)
    },
  }
}
