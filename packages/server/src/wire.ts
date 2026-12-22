import type {
  ActRequest,
  Amounts,
  Proof,
  RoundView,
  ActQuote,
  SeedCommitment,
  StartQuote,
  StartRequest,
  Transaction,
} from '@fortuna/core'
import { fromJson, toJson } from './json.ts'
import type {
  Alert,
  ControlEntry,
  ModeStats,
  StatsReport,
  WireAct,
  WireQuoteAct,
  WireQuoteStart,
  WireStart,
} from './types.ts'

function amountsFrom(wire: Record<string, string>): Amounts {
  return Object.fromEntries(
    Object.entries(wire).map(([player, amount]) => [player, BigInt(amount)]),
  )
}

function amountsTo(amounts: Amounts): Record<string, string> {
  return Object.fromEntries(
    Object.entries(amounts).map(([player, amount]) => [player, amount.toString()]),
  )
}

function proofTo(proof: Proof | undefined): Record<string, string> {
  return Object.fromEntries(Object.entries(proof ?? {}).map(([key, value]) => [key, String(value)]))
}

export function startFrom(wire: WireStart): StartRequest {
  const request: StartRequest = {
    gameId: wire.game_id,
    requestId: wire.request_id,
    currency: wire.currency,
    bets: amountsFrom(wire.bets),
    staked: amountsFrom(wire.staked),
  }
  if (wire.mode !== '') {
    request.mode = wire.mode
  }
  if (wire.input_json !== '') {
    request.input = fromJson(wire.input_json)
  }
  return request
}

export function quoteStartFrom(wire: WireQuoteStart): StartQuote {
  const quote: StartQuote = {
    gameId: wire.game_id,
    currency: wire.currency,
    bets: amountsFrom(wire.bets),
  }
  if (wire.mode !== '') {
    quote.mode = wire.mode
  }
  if (wire.input_json !== '') {
    quote.input = fromJson(wire.input_json)
  }
  return quote
}

export function quoteActFrom(wire: WireQuoteAct): ActQuote {
  const quote: ActQuote = { roundId: wire.round_id, player: wire.player, action: wire.action }
  if (wire.input_json !== '') {
    quote.input = fromJson(wire.input_json)
  }
  return quote
}

function transactionTo(transaction: Transaction) {
  return {
    tx_id: transaction.txId,
    round_id: transaction.roundId,
    player: transaction.player,
    amount: transaction.amount.toString(),
    currency: transaction.currency,
  }
}

export function quoteTo(stakes: Amounts) {
  return { stakes: amountsTo(stakes), stake: '' }
}

export function actQuoteTo(stake: bigint) {
  return { stakes: {}, stake: stake.toString() }
}

export function actFrom(wire: WireAct): ActRequest {
  const request: ActRequest = {
    roundId: wire.round_id,
    requestId: wire.request_id,
    player: wire.player,
    action: wire.action,
    staked: BigInt(wire.staked || '0'),
  }
  if (wire.input_json !== '') {
    request.input = fromJson(wire.input_json)
  }
  return request
}

export function viewTo(view: RoundView) {
  return {
    round_id: view.roundId,
    revision: view.revision,
    status: view.status,
    public_json: toJson(view.public),
    private_json: toJson(view.private),
    events: view.events.map((event) => ({
      name: event.name,
      data_json: toJson(event.data),
      to: event.to ?? '',
    })),
    payouts: amountsTo(view.payouts),
    credits: view.credits.map(transactionTo),
    proof: proofTo(view.proof),
  }
}

export function entryTo(entry: ControlEntry) {
  return { ...entry, scope: entry.scope.toUpperCase() }
}

function modeTo(stats: ModeStats) {
  return {
    game_id: stats.gameId,
    mode: stats.mode,
    currency: stats.currency,
    rounds: stats.rounds,
    staked: stats.staked.toString(),
    paid: stats.paid.toString(),
    rtp: stats.rtp,
    hit_rate: stats.hitRate,
    window_rounds: stats.windowRounds,
    window_rtp: stats.windowRtp,
    expected_rtp: stats.expectedRtp,
    tags: stats.tags.map((tag) => ({ ...tag, paid: tag.paid.toString() })),
  }
}

export function statsTo(report: StatsReport) {
  return {
    since: report.since,
    open_rounds: report.openRounds,
    modes: report.modes.map(modeTo),
  }
}

export function alertTo(alert: Alert) {
  const { gameId, ...rest } = alert
  return { ...rest, game_id: gameId }
}

export function commitmentTo(commitment: SeedCommitment) {
  return {
    server_seed_hash: commitment.serverSeedHash,
    next_server_seed_hash: commitment.nextServerSeedHash,
    client_seed: commitment.clientSeed,
    nonce: commitment.nonce,
  }
}
