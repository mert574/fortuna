import type { Rng } from '@fortuna/core'

export class TooManyOutcomes extends Error {
  constructor(limit: number) {
    super(`There are more than ${limit} outcomes. Simulate this one instead`)
    this.name = 'TooManyOutcomes'
  }
}

/** Walks every possible result of the random draws, one path per round. */
export class EnumeratingRng implements Rng {
  /** The chance of the current path. */
  probability = 1
  #picks: number[] = []
  #sizes: number[] = []
  #depth = 0
  #paths = 1
  readonly #limit: number

  constructor(limit: number) {
    this.#limit = limit
  }

  /** Moves to the next path. Returns false when all have been visited. */
  advance(): boolean {
    while (this.#picks.length > 0) {
      const last = this.#picks.length - 1
      const next = (this.#picks[last] as number) + 1
      if (next < (this.#sizes[last] as number)) {
        this.#picks[last] = next
        this.#depth = 0
        this.probability = 1
        this.#paths = 1
        return true
      }
      this.#picks.pop()
      this.#sizes.pop()
    }
    return false
  }

  intBelow(maxExclusive: number): number {
    const pick = this.#branch(maxExclusive)
    this.probability /= maxExclusive
    return pick
  }

  pickWeighted(weights: readonly number[]): number {
    const possible = weights.flatMap((weight, index) => (weight > 0 ? [index] : []))
    const index = possible[this.#branch(possible.length)] as number
    const total = weights.reduce((sum, weight) => sum + weight, 0)
    this.probability *= (weights[index] as number) / total
    return index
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

  // One path per set of items instead of one per order of picking them.
  choose<Item>(items: readonly Item[], count: number): Item[] {
    const sets = combinations(items.length, count)
    let rank = this.#branch(sets)
    this.probability /= sets
    const chosen: Item[] = []
    for (let index = 0; chosen.length < count; index++) {
      const setsWithThis = combinations(items.length - index - 1, count - chosen.length - 1)
      if (rank < setsWithThis) {
        chosen.push(items[index] as Item)
      } else {
        rank -= setsWithThis
      }
    }
    return chosen
  }

  #branch(size: number): number {
    this.#paths *= size
    if (this.#paths > this.#limit) {
      throw new TooManyOutcomes(this.#limit)
    }
    if (this.#depth === this.#picks.length) {
      this.#picks.push(0)
      this.#sizes.push(size)
    }
    return this.#picks[this.#depth++] as number
  }
}

function combinations(total: number, count: number): number {
  if (count < 0 || count > total) {
    return 0
  }
  let result = 1
  for (let step = 1; step <= count; step++) {
    result = (result * (total - count + step)) / step
  }
  return Math.round(result)
}
