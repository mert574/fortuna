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
  PendingCall,
  PlayerId,
  RequestIdentity,
  RoundRecord,
  RoundView,
  StartRequest,
  Step,
  StepContext,
  Transaction,
} from './types.ts'

const MAX_ATTEMPTS = 10
const CLAIM_MS = 30_000
const RECOVERY_BATCH = 100
const ABANDONED_RETENTION_MS = 24 * 60 * 60 * 1000
const BACKOFF_MS = 5
const START_ACTION = 'start'

function backOff(attempt: number): Promise<void> {
  const delayMs = Math.random() * BACKOFF_MS * attempt
  return new Promise((resolve) => setTimeout(resolve, delayMs))
}

export function createEngine(options: EngineOptions): Engine {
  const { storage, wallet, random } = options
  const clock = options.clock ?? Date.now
  const retentionMs = options.abandonedRetentionMs ?? ABANDONED_RETENTION_MS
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

  // A failing call stays in the outbox for recover() and never holds back the others.
  async function send(calls: readonly PendingCall[]): Promise<void> {
    for (const call of calls) {
      try {
        await wallet[call.kind](call.transaction)
        await storage.markSent(call)
      } catch (error) {
        console.error('Wallet call failed and will be retried', call.transaction.txId, error)
      }
    }
  }

  async function abandon(transactions: readonly Transaction[]): Promise<void> {
    for (const transaction of transactions) {
      const refund = await storage.abandonIntent(transaction.txId, clock() + CLAIM_MS)
      if (refund) {
        await send([refund])
      }
    }
  }

  async function abandonStaleIntents(createdBefore: number): Promise<void> {
    let stale = await storage.intentsOlderThan(createdBefore, RECOVERY_BATCH)
    while (stale.length > 0) {
      await abandon(stale.map((intent) => intent.transaction))
      stale = await storage.intentsOlderThan(createdBefore, RECOVERY_BATCH)
    }
  }

  async function sendUnclaimedCalls(): Promise<void> {
    const now = clock()
    const claim = { now, until: now + CLAIM_MS, limit: RECOVERY_BATCH }
    let calls = await storage.claimCalls(claim)
    while (calls.length > 0) {
      await send(calls)
      calls = await storage.claimCalls(claim)
    }
  }

  function refunded(): FortunaError {
    return new FortunaError('conflict', 'This request was refunded. Send a new requestId')
  }

  function reused(): FortunaError {
    return new FortunaError('invalid-request', 'This requestId was used for a different request')
  }

  async function debit(transactions: readonly Transaction[], request: RequestIdentity) {
    const taken: Transaction[] = []
    for (const transaction of transactions) {
      const intent = { transaction, ...request, createdAt: clock() }
      const saved = await storage.saveIntent(intent)
      if (saved === 'duplicate') {
        return saved
      }
      if (saved === 'mismatch') {
        await abandon(taken)
        throw reused()
      }
      if (saved === 'abandoned') {
        await abandon(taken)
        throw refunded()
      }
      if ((await wallet.debit(transaction)) === 'rejected') {
        await abandon([...taken, transaction])
        throw new FortunaError('debit-rejected', 'The wallet rejected the stake')
      }
      // recover() may have refunded while the debit was still on its way.
      if ((await storage.saveIntent(intent)) === 'abandoned') {
        await wallet.refund(transaction)
        await abandon(taken)
        throw refunded()
      }
      taken.push(transaction)
    }
    return 'ok'
  }

  function transaction(context: StepContext, player: PlayerId, kind: string, amount: bigint) {
    const { roundId, requestId, currency } = context
    const txId = `${roundId}:${player}:${requestId}:${kind}`
    return { txId, roundId, player, amount, currency }
  }

  function transactions(context: StepContext, amounts: Amounts, kind: string): Transaction[] {
    return Object.entries(amounts)
      .filter(([, amount]) => amount > 0n)
      .map(([player, amount]) => transaction(context, player, kind, amount))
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

  async function repeatedResult(roundId: string, request: RequestIdentity, player: PlayerId) {
    const result = await earlierResult(roundId, request, player)
    if (!result) {
      throw new FortunaError('conflict', 'The request is still being applied. Try again')
    }
    return result
  }

  async function save(
    record: RoundRecord,
    step: Step,
    context: StepContext,
    debits: readonly Transaction[],
  ) {
    const credits = transactions(context, step.payouts, 'credit')
    const result = await storage.commit({
      record,
      step,
      credits,
      intentTxIds: debits.map((item) => item.txId),
      claimCreditsUntil: clock() + CLAIM_MS,
    })
    if (result === 'ok') {
      await send(credits.map((transaction) => ({ kind: 'credit', transaction })))
    }
    return result
  }

  function stepFrom(applied: Applied, details: Omit<Step, 'events' | 'payouts'>): Step {
    return { ...details, events: applied.events, payouts: applied.payouts }
  }

  async function start(request: StartRequest): Promise<RoundView> {
    const game = findGame(request.gameId)
    const { requestId, currency, bets } = request
    checkId('requestId', requestId)
    checkId('currency', currency)
    const players = Object.keys(bets)
    players.forEach((player) => checkId('player id', player))
    const [firstPlayer = ''] = players
    // Sorted, so a retry that lists the players in another order finds the same round.
    const roundId = sha256(JSON.stringify([game.id, players.toSorted(), requestId])).slice(0, 32)
    const { mode: chosenMode, input } = request
    const identity = {
      requestId,
      fingerprint: sha256(stableEncode({ bets, currency, mode: chosenMode, input })),
    }

    const earlier = await earlierResult(roundId, identity, firstPlayer)
    if (earlier) {
      return earlier
    }

    const mode = request.mode ?? Object.keys(game.modes)[0] ?? ''
    const setup = checkSetup(game, {
      roundId,
      players,
      mode,
      bets,
      currency,
      input: request.input,
    })
    const { seed, proof } = await random({ gameId: game.id, roundId, players })
    const table = tableFor(game.id, mode)
    const empty = newSnapshot(game, setup, Buffer.from(seed).toString('hex'), table)
    const now = clock()
    const stakes = openingStakes(game, empty, now)
    const context = { roundId, requestId, currency }
    const debits = transactions(context, stakes, 'debit')
    if ((await debit(debits, identity)) === 'duplicate') {
      return repeatedResult(roundId, identity, firstPlayer)
    }

    let applied: Applied
    try {
      applied = applyStart(game, empty, stakes, now, table)
    } catch (error) {
      await abandon(debits)
      throw error
    }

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

    const result = await save(record, step, context, debits)
    if (result === 'ok') {
      return view(record, firstPlayer, step)
    }
    const twin = await earlierResult(roundId, identity, firstPlayer)
    if (twin) {
      return twin
    }
    await abandon(debits)
    if (result === 'seed-rotated') {
      throw new FortunaError('conflict', 'The server seed was rotated. Send a new requestId')
    }
    throw new FortunaError('conflict', 'The round could not be saved')
  }

  async function act(request: ActRequest): Promise<RoundView> {
    const { roundId, requestId, player, action } = request
    checkId('requestId', requestId)
    checkId('player id', player)
    const input = request.input ?? null
    const identity = { requestId, fingerprint: sha256(stableEncode({ action, player, input })) }
    let debits: Transaction[] = []

    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
      const record = await findRecord(roundId)
      const earlier = await earlierResult(roundId, identity, player)
      if (earlier) {
        return earlier
      }

      const game = findGame(record.gameId)
      if (record.gameVersion !== game.version || record.mathHash !== mathHash(game)) {
        await abandon(debits)
        throw new FortunaError('unsupported', 'The round was started on another game version')
      }
      const context = { roundId, requestId, currency: record.snapshot.currency }
      const stepRequest = { action, player, input, now: clock() }

      let applied: Applied
      try {
        const stake = stakeFor(game, record.snapshot, stepRequest)
        if (debits.length === 0 && stake > 0n) {
          debits = transactions(context, { [player]: stake }, 'debit')
          if ((await debit(debits, identity)) === 'duplicate') {
            return repeatedResult(roundId, identity, player)
          }
        }
        if (stake !== (debits[0]?.amount ?? 0n)) {
          throw new FortunaError('conflict', 'The stake changed while the step was applied')
        }
        applied = applyAction(game, record.snapshot, stepRequest)
      } catch (error) {
        await abandon(debits)
        throw error
      }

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
      const result = await save(next, step, context, debits)
      if (result === 'ok') {
        return view(next, player, step)
      }
      if (result === 'abandoned') {
        throw refunded()
      }
      await backOff(attempt)
    }
    // The stake stays pending so the same request can be retried. recover() refunds it otherwise.
    throw new FortunaError('conflict', 'The round kept changing. Try again')
  }

  return {
    start,
    act,
    async view(roundId, player) {
      return view(await findRecord(roundId), player)
    },
    async recover(olderThanMs) {
      await abandonStaleIntents(clock() - olderThanMs)
      await sendUnclaimedCalls()
      await storage.purgeAbandoned(clock() - retentionMs)
    },
  }
}
