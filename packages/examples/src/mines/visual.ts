import type { Tile, Visual } from '@fortuna/simulator'
import type { MinesTypes, OpenInput } from './types.ts'

const COLUMNS = 5

export const minesVisual: Visual<MinesTypes> = ({ state, math, moves }) => {
  const { openedTiles } = state.public
  const { mineTiles } = state.secret
  const picked = moves.map((move) => (move.input as OpenInput | undefined)?.tile)

  function tile(index: number): Tile {
    if (mineTiles.includes(index)) {
      if (picked.includes(index)) {
        return { text: '💥', tone: 'bad' }
      }
      return { text: '💣', tone: 'muted' }
    }
    if (openedTiles.includes(index)) {
      return { text: '💎', tone: 'good' }
    }
    return { text: '', tone: 'plain' }
  }

  return [
    {
      kind: 'grid',
      label: `Safe tiles opened: ${openedTiles.length}, mines: ${mineTiles.length}`,
      columns: COLUMNS,
      cells: Array.from({ length: math.tileCount }, (_, index) => tile(index)),
    },
  ]
}
