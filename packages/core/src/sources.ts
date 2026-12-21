import { createHash, createHmac, randomBytes } from 'node:crypto'
import type { FairSeeds, FairSeedStore, RandomSource } from './types.ts'

const SEED_BYTES = 32

export const localSource: RandomSource = async () => ({ seed: randomBytes(SEED_BYTES) })

export function sha256(text: string): string {
  return createHash('sha256').update(text).digest('hex')
}

export function fairSeed({ serverSeed, clientSeed, nonce }: FairSeeds): Uint8Array {
  return createHmac('sha256', serverSeed).update(`${clientSeed}:${nonce}`).digest()
}

export function provablyFairSource(store: FairSeedStore): RandomSource {
  return async ({ players }) => {
    const [player, ...others] = players
    if (player === undefined || others.length > 0) {
      throw new Error('The provably fair source only supports single player rounds for now')
    }
    const seeds = await store.takeNonce(player)
    return {
      seed: fairSeed(seeds),
      proof: {
        serverSeedHash: sha256(seeds.serverSeed),
        clientSeed: seeds.clientSeed,
        nonce: seeds.nonce,
      },
    }
  }
}
