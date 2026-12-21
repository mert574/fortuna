import { randomBytes } from 'node:crypto'
import { decode, encode } from './codec.ts'
import { sha256 } from './sources.ts'
import type {
  Commit,
  CommitResult,
  FairStorage,
  Intent,
  SeedCommitment,
  SeedPair,
  MemoryWallet,
  MinorUnits,
  PendingCall,
  QueuedCall,
  PlayerId,
  RoundRecord,
  Step,
} from './types.ts'

const SERVER_SEED_BYTES = 32

function newServerSeed(): string {
  return randomBytes(SERVER_SEED_BYTES).toString('hex')
}

function commitmentOf(seeds: SeedPair): SeedCommitment {
  const { serverSeed, nextServerSeed, clientSeed, nonce } = seeds
  return {
    serverSeedHash: sha256(serverSeed),
    nextServerSeedHash: sha256(nextServerSeed),
    clientSeed,
    nonce,
  }
}

export function memoryStorage(): FairStorage {
  const seeds = new Map<PlayerId, SeedPair>()
  const rounds = new Map<string, string>()
  const steps = new Map<string, string[]>()
  const intents = new Map<string, Intent>()
  const abandoned = new Map<string, number>()
  const calls = new Map<string, QueuedCall>()

  function stepsOf(roundId: string): Step[] {
    return (steps.get(roundId) ?? []).map((text) => decode<Step>(text))
  }

  function seedsOf(player: PlayerId): SeedPair {
    const current = seeds.get(player) ?? {
      serverSeed: newServerSeed(),
      nextServerSeed: newServerSeed(),
      clientSeed: 'client',
      nonce: 0,
    }
    seeds.set(player, current)
    return current
  }

  function isSeedRotated({ snapshot, proof, revision }: RoundRecord): boolean {
    if (revision !== 1 || typeof proof?.['serverSeedHash'] !== 'string') {
      return false
    }
    const current = seedsOf(snapshot.players[0] ?? '')
    return sha256(current.serverSeed) !== proof['serverSeedHash']
  }

  function isSeedInUse(serverSeedHash: string): boolean {
    return [...rounds.values()]
      .map((text) => decode<RoundRecord>(text))
      .some(
        (record) => record.status === 'open' && record.proof?.['serverSeedHash'] === serverSeedHash,
      )
  }

  function check({ record, step, intentTxIds }: Commit): CommitResult {
    if (stepsOf(record.roundId).some((item) => item.requestId === step.requestId)) {
      return 'duplicate'
    }
    if (intentTxIds.some((txId) => !intents.has(txId))) {
      return 'abandoned'
    }
    if (isSeedRotated(record)) {
      return 'seed-rotated'
    }
    const stored = rounds.get(record.roundId)
    const storedRevision = stored ? decode<RoundRecord>(stored).revision : 0
    if (storedRevision !== record.revision - 1) {
      return 'conflict'
    }
    return 'ok'
  }

  return {
    async load(roundId) {
      const stored = rounds.get(roundId)
      return stored ? decode<RoundRecord>(stored) : undefined
    },
    async steps(roundId) {
      return stepsOf(roundId)
    },
    async findStep(roundId, requestId) {
      return stepsOf(roundId).find((step) => step.requestId === requestId)
    },
    async commit(change) {
      const result = check(change)
      if (result !== 'ok') {
        return result
      }
      const { record, step, credits, intentTxIds, claimCreditsUntil } = change
      rounds.set(record.roundId, encode(record))
      steps.set(record.roundId, [...(steps.get(record.roundId) ?? []), encode(step)])
      for (const transaction of credits) {
        const call: PendingCall = { kind: 'credit', transaction }
        calls.set(transaction.txId, { call, claimedUntil: claimCreditsUntil })
      }
      for (const txId of intentTxIds) {
        intents.delete(txId)
      }
      return 'ok'
    },
    async saveIntent(intent) {
      const { txId } = intent.transaction
      if (abandoned.has(txId)) {
        return 'abandoned'
      }
      if (stepsOf(intent.transaction.roundId).some((s) => s.requestId === intent.requestId)) {
        return 'duplicate'
      }
      const existing = intents.get(txId)
      if (existing && existing.fingerprint !== intent.fingerprint) {
        return 'mismatch'
      }
      intents.set(txId, intent)
      return 'ok'
    },
    async abandonIntent(txId, claimedUntil) {
      const intent = intents.get(txId)
      if (!intent) {
        return undefined
      }
      const refund: PendingCall = { kind: 'refund', transaction: intent.transaction }
      intents.delete(txId)
      abandoned.set(txId, intent.createdAt)
      calls.set(txId, { call: refund, claimedUntil })
      return refund
    },
    async intentsOlderThan(time, limit) {
      return [...intents.values()].filter((intent) => intent.createdAt < time).slice(0, limit)
    },
    async purgeAbandoned(createdBefore) {
      for (const [txId, createdAt] of abandoned) {
        if (createdAt < createdBefore && !calls.has(txId)) {
          abandoned.delete(txId)
        }
      }
    },
    async claimCalls({ now, until, limit }) {
      const free = [...calls.values()]
        .filter((queued) => queued.claimedUntil <= now)
        .slice(0, limit)
      free.forEach((queued) => (queued.claimedUntil = until))
      return free.map((queued) => queued.call)
    },
    async markSent(call) {
      calls.delete(call.transaction.txId)
    },
    async takeNonce(player) {
      const current = seedsOf(player)
      const { serverSeed, clientSeed, nonce } = current
      current.nonce++
      return { serverSeed, clientSeed, nonce }
    },
    async commitment(player) {
      return commitmentOf(seedsOf(player))
    },
    async rotate(player, clientSeed) {
      const current = seedsOf(player)
      if (isSeedInUse(sha256(current.serverSeed))) {
        return 'round-open'
      }
      const next = {
        serverSeed: current.nextServerSeed,
        nextServerSeed: newServerSeed(),
        clientSeed,
        nonce: 0,
      }
      seeds.set(player, next)
      return { revealedServerSeed: current.serverSeed, next: commitmentOf(next) }
    },
  }
}

export function memoryWallet(openingBalances: Record<PlayerId, MinorUnits>): MemoryWallet {
  const balances = new Map(Object.entries(openingBalances))
  const debits = new Map<string, MinorUnits>()
  const settled = new Set<string>()
  const refunded = new Set<string>()

  function add(player: PlayerId, amount: MinorUnits): void {
    balances.set(player, (balances.get(player) ?? 0n) + amount)
  }

  return {
    balance: (player) => balances.get(player) ?? 0n,
    async debit({ txId, player, amount }) {
      if (refunded.has(txId)) {
        return 'rejected'
      }
      if (debits.has(txId)) {
        return 'ok'
      }
      if ((balances.get(player) ?? 0n) < amount) {
        return 'rejected'
      }
      add(player, -amount)
      debits.set(txId, amount)
      return 'ok'
    },
    async credit({ txId, player, amount }) {
      if (!settled.has(txId)) {
        settled.add(txId)
        add(player, amount)
      }
    },
    async refund({ txId, player }) {
      if (refunded.has(txId)) {
        return
      }
      refunded.add(txId)
      add(player, debits.get(txId) ?? 0n)
    },
  }
}
