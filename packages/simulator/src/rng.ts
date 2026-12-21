import { createHash } from 'node:crypto'
import { WordRng } from '@fortuna/core/simulation'

/** sfc32. Much faster than the generator used for real rounds, with the same result mapping. */
export class FastRng extends WordRng {
  #a: number
  #b: number
  #c: number
  #counter: number

  constructor(seed: string) {
    super()
    const digest = createHash('sha256').update(seed).digest()
    this.#a = digest.readUInt32BE(0)
    this.#b = digest.readUInt32BE(4)
    this.#c = digest.readUInt32BE(8)
    this.#counter = digest.readUInt32BE(12)
  }

  protected nextWord(): number {
    const result = (this.#a + this.#b + this.#counter) >>> 0
    this.#counter = (this.#counter + 1) >>> 0
    this.#a = this.#b ^ (this.#b >>> 9)
    this.#b = (this.#c + (this.#c << 3)) >>> 0
    this.#c = (((this.#c << 21) | (this.#c >>> 11)) + result) >>> 0
    return result
  }
}

/** Plays out chosen draws to test rare cases. It only exists in the simulator. */
export class ForcedRng extends FastRng {
  readonly #forced: number[]

  constructor(seed: string, forced: readonly number[]) {
    super(seed)
    this.#forced = [...forced]
  }

  override intBelow(maxExclusive: number): number {
    const value = this.#forced.shift()
    if (value === undefined) {
      return super.intBelow(maxExclusive)
    }
    if (!Number.isInteger(value) || value < 0 || value >= maxExclusive) {
      throw new RangeError(`Forced draw ${value} is not below ${maxExclusive}`)
    }
    return value
  }
}
