import { stableEncode } from './codec.ts'
import { applyAction, applyStart, mathHash, newSnapshot, openingStakes } from './round.ts'
import { fairSeed, sha256 } from './sources.ts'
import { tableHash } from './tables.ts'
import type {
  AnyGame,
  Applied,
  PlayerCommitment,
  OutcomeTable,
  Replayable,
  RoundRecord,
  Step,
  Verification,
} from './types.ts'

export function replay(replayable: Replayable): Verification {
  try {
    return check(replayable)
  } catch (error) {
    return invalid(`Replay failed: ${error instanceof Error ? error.message : error}`)
  }
}

function check({ game, record, steps, seed, table }: Replayable): Verification {
  if (record.gameVersion !== game.version || record.mathHash !== mathHash(game)) {
    return invalid('The game version or math is different')
  }
  const [first, ...rest] = steps
  if (!first || !isUnbroken(record, steps)) {
    return invalid('Steps are missing or out of order')
  }
  if (first.action !== 'start' || first.player !== '') {
    return invalid('The first step is not a start')
  }

  const used = record.snapshot.table
  if (used && (!table || tableHash(table) !== used.hash)) {
    return invalid('The round was drawn from a table that was not given')
  }
  if (!used && table) {
    return invalid('The round was not drawn from the given table')
  }
  const empty = newSnapshot(game, { ...record.snapshot, input: first.input }, seed, table)
  const stakes = openingStakes(game, empty, first.now)
  let applied = applyStart(game, empty, stakes, first.now, table)
  if (!matches(applied, first)) {
    return invalid('The start does not match')
  }

  for (const step of rest) {
    applied = applyAction(game, applied.snapshot, step)
    if (!matches(applied, step)) {
      return invalid(`Step ${step.revision} does not match`)
    }
  }
  if (stableEncode(applied.snapshot) !== stableEncode(record.snapshot)) {
    return invalid('The final result does not match')
  }
  return { valid: true }
}

function isUnbroken(record: RoundRecord, steps: readonly Step[]): boolean {
  const isSameRound = record.roundId === record.snapshot.roundId
  const hasEveryStep = steps.length === record.revision
  const areInOrder = steps.every((step, index) => {
    return step.roundId === record.roundId && step.revision === index + 1
  })
  return isSameRound && record.status === record.snapshot.status && hasEveryStep && areInOrder
}

/** Pass what the player saw before betting to also check the operator kept its promise. */
export function verifyFairRound(
  game: AnyGame,
  record: RoundRecord,
  steps: readonly Step[],
  serverSeed: string,
  seen?: PlayerCommitment,
  table?: OutcomeTable,
): Verification {
  const { serverSeedHash, clientSeed, nonce } = record.proof ?? {}
  if (typeof clientSeed !== 'string' || typeof nonce !== 'number') {
    return invalid('The round has no provably fair proof')
  }
  if (sha256(serverSeed) !== serverSeedHash) {
    return invalid('The server seed does not match its hash')
  }
  if (seen && (seen.serverSeedHash !== serverSeedHash || seen.clientSeed !== clientSeed)) {
    return invalid('The seeds differ from what the player was shown')
  }
  const seed = Buffer.from(fairSeed({ serverSeed, clientSeed, nonce })).toString('hex')
  return replay(table ? { game, record, steps, seed, table } : { game, record, steps, seed })
}

function matches(applied: Applied, step: Step): boolean {
  const replayed = stableEncode({ events: applied.events, payouts: applied.payouts })
  return replayed === stableEncode({ events: step.events, payouts: step.payouts })
}

function invalid(reason: string): Verification {
  return { valid: false, reason }
}
