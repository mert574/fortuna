import { createHmac } from 'node:crypto'
import type { Rng } from './types.ts'

const WORD_RANGE = 2 ** 32
const WORDS_PER_BLOCK = 8

export class SeededRng implements Rng {
  position: number
  readonly #seed: Buffer
  #block: Buffer | undefined
  #blockIndex = -1

  constructor(seedHex: string, position = 0) {
    this.#seed = Buffer.from(seedHex, 'hex')
    this.position = position
  }

  intBelow(maxExclusive: number): number {
    const isValid = Number.isInteger(maxExclusive) && maxExclusive > 0 && maxExclusive <= WORD_RANGE
    if (!isValid) {
      throw new RangeError(`intBelow needs a whole number from 1 to 2^32, got ${maxExclusive}`)
    }
    // Rejecting the uneven tail keeps every result equally likely.
    const limit = WORD_RANGE - (WORD_RANGE % maxExclusive)
    let word = this.#nextWord()
    while (word >= limit) {
      word = this.#nextWord()
    }
    return word % maxExclusive
  }

  pickWeighted(weights: readonly number[]): number {
    const areWhole = weights.every((weight) => Number.isInteger(weight) && weight >= 0)
    if (!areWhole) {
      throw new RangeError('Weights must be whole numbers of 0 or more')
    }
    let remaining = this.intBelow(weights.reduce((sum, weight) => sum + weight, 0))
    return weights.findIndex((weight) => {
      remaining -= weight
      return remaining < 0
    })
  }

  shuffle<Item>(items: readonly Item[]): Item[] {
    const shuffled = [...items]
    for (let last = shuffled.length - 1; last > 0; last--) {
      const pick = this.intBelow(last + 1)
      const held = shuffled[last] as Item
      shuffled[last] = shuffled[pick] as Item
      shuffled[pick] = held
    }
    return shuffled
  }

  #nextWord(): number {
    const blockIndex = Math.floor(this.position / WORDS_PER_BLOCK)
    if (this.#block === undefined || blockIndex !== this.#blockIndex) {
      this.#block = createHmac('sha256', this.#seed).update(String(blockIndex)).digest()
      this.#blockIndex = blockIndex
    }
    const word = this.#block.readUInt32BE((this.position % WORDS_PER_BLOCK) * 4)
    this.position++
    return word
  }
}
