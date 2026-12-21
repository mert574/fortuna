import { createHmac } from 'node:crypto'
import type { Rng } from './types.ts'

const WORD_RANGE = 2 ** 32
const WORDS_PER_BLOCK = 8

/** Turns random 32 bit words into unbiased game results. */
export abstract class WordRng implements Rng {
  protected abstract nextWord(): number

  intBelow(maxExclusive: number): number {
    const isValid = Number.isInteger(maxExclusive) && maxExclusive > 0 && maxExclusive <= WORD_RANGE
    if (!isValid) {
      throw new RangeError(`intBelow needs a whole number from 1 to 2^32, got ${maxExclusive}`)
    }
    // Rejecting the uneven tail keeps every result equally likely.
    const limit = WORD_RANGE - (WORD_RANGE % maxExclusive)
    let word = this.nextWord()
    while (word >= limit) {
      word = this.nextWord()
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

  choose<Item>(items: readonly Item[], count: number): Item[] {
    const isValid = Number.isInteger(count) && count >= 0 && count <= items.length
    if (!isValid) {
      throw new RangeError(`choose needs a count from 0 to ${items.length}, got ${count}`)
    }
    const indexes = items.map((_, index) => index)
    for (let taken = 0; taken < count; taken++) {
      const pick = taken + this.intBelow(indexes.length - taken)
      const held = indexes[taken] as number
      indexes[taken] = indexes[pick] as number
      indexes[pick] = held
    }
    return indexes
      .slice(0, count)
      .toSorted((left, right) => left - right)
      .map((index) => items[index] as Item)
  }
}

export class SeededRng extends WordRng {
  position: number
  readonly #seed: Buffer
  #block: Buffer | undefined
  #blockIndex = -1

  constructor(seedHex: string, position = 0) {
    super()
    this.#seed = Buffer.from(seedHex, 'hex')
    this.position = position
  }

  protected nextWord(): number {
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
