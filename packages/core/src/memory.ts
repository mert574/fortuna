import { randomBytes } from 'node:crypto'
import { decode, encode } from './codec.ts'
import { sha256 } from './sources.ts'
import type {
  Commit,
  CommitResult,
  FairStorage,
  SeedCommitment,
  SeedPair,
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

  function check({ record, step }: Commit): CommitResult {
    if (stepsOf(record.roundId).some((item) => item.requestId === step.requestId)) {
      return 'duplicate'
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
      const { record, step } = change
      rounds.set(record.roundId, encode(record))
      steps.set(record.roundId, [...(steps.get(record.roundId) ?? []), encode(step)])
      return 'ok'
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
