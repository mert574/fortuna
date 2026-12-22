import { stableEncode } from './codec.ts'
import { FortunaError } from './errors.ts'
import { SeededRng, WordRng } from './random.ts'
import { mathHash } from './round.ts'
import { sha256 } from './sources.ts'
import type { AnyGame, OutcomeTable, TablePick } from './types.ts'

const MAX_TOTAL_WEIGHT = 2 ** 32

export function tableHash(table: OutcomeTable): string {
  return sha256(stableEncode(table))
}

export function checkTable(game: AnyGame, table: OutcomeTable): void {
  if (table.gameId !== game.id || !Object.hasOwn(game.modes, table.mode)) {
    throw new FortunaError('invalid-request', `The table is not for ${game.id} ${table.mode}`)
  }
  if (table.mathHash !== mathHash(game)) {
    throw new FortunaError('invalid-request', 'The table was built for different math')
  }
  if (Object.keys(game.actions ?? {}).length > 0) {
    throw new FortunaError('invalid-request', 'Tables only fit games without actions')
  }
  if (game.input) {
    throw new FortunaError('invalid-request', 'Tables only fit games without an input')
  }
  const total = table.rows.reduce((sum, row) => sum + row.weight, 0)
  const areWhole = table.rows.every((row) => Number.isInteger(row.weight) && row.weight >= 0)
  if (!areWhole || total === 0 || total > MAX_TOTAL_WEIGHT) {
    throw new FortunaError(
      'invalid-request',
      'Weights must be whole numbers adding up to 1 to 2^32',
    )
  }
  const isSorted = (tags: string[]) =>
    tags.every((tag, at) => at === 0 || (tags[at - 1] ?? '') < tag)
  if (table.rows.some((row) => !Array.isArray(row.tags) || !isSorted(row.tags))) {
    throw new FortunaError('invalid-request', 'Row tags must be sorted and without repeats')
  }
  if (table.rows.some((row) => row.weight > 0 && row.stories.length === 0)) {
    throw new FortunaError('invalid-request', 'A row with weight needs at least one story')
  }
}

export function pickStory(
  table: OutcomeTable,
  seed: string,
): { pick: TablePick; position: number } {
  const rng = new SeededRng(seed)
  const row = rng.pickWeighted(table.rows.map((candidate) => candidate.weight))
  const story = rng.intBelow(table.rows[row]?.stories.length ?? 1)
  return { pick: { hash: tableHash(table), row, story }, position: rng.position }
}

export class TableRng extends WordRng {
  readonly #draws: readonly number[]
  #next = 0

  constructor(draws: readonly number[]) {
    super()
    this.#draws = draws
  }

  override intBelow(maxExclusive: number): number {
    const draw = this.#draws[this.#next++]
    if (draw === undefined || !(draw < maxExclusive)) {
      throw new Error('The table does not match the game code')
    }
    return draw
  }

  protected nextWord(): number {
    throw new Error('The table does not match the game code')
  }

  finish(): void {
    if (this.#next !== this.#draws.length) {
      throw new Error('The table does not match the game code')
    }
  }
}
