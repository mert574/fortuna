import type { Frame } from '@fortuna/simulator'
import type { GridBlock, ReelPlan, StatsBlock, Tile, Transition } from './types.ts'

export function gridOf(frame: Frame): GridBlock {
  const grid = frame.blocks.find((block): block is GridBlock => block.kind === 'grid')
  if (!grid) {
    throw new Error('A slot frame has no board')
  }
  return grid
}

export function statsOf(frame: Frame): StatsBlock | undefined {
  return frame.blocks.find((block): block is StatsBlock => block.kind === 'stats')
}

export function reelsOf(frame: Frame): Tile[][] {
  const { cells, columns } = gridOf(frame)
  const rows = cells.length / columns
  return Array.from({ length: columns }, (_, reel) => {
    return Array.from({ length: rows }, (_, row) => cells[row * columns + reel] as Tile)
  })
}

export function hasTone(frame: Frame, tone: Tile['tone']): boolean {
  return gridOf(frame).cells.some((cell) => cell.tone === tone)
}

function sameBoard(first: Frame, second: Frame): boolean {
  const left = gridOf(first).cells
  const right = gridOf(second).cells
  return left.length === right.length && left.every((cell, at) => cell.text === right[at]?.text)
}

export function transitionBetween(from: Frame, to: Frame): Transition {
  if (hasTone(from, 'muted')) {
    return 'cascade'
  }
  if (sameBoard(from, to)) {
    return hasTone(to, 'muted') ? 'pop' : 'highlight'
  }
  return 'respin'
}

export function cascadePlan(from: Frame, to: Frame): ReelPlan[] {
  const landed = reelsOf(to)
  return reelsOf(from).map((cells, reel) => {
    const rows = cells.length
    const kept = cells.flatMap((cell, row) => (cell.tone === 'muted' ? [] : [row]))
    const gone = rows - kept.length
    return {
      survivors: kept.map((fromRow, at) => ({ fromRow, toRow: gone + at })),
      fresh: Array.from({ length: gone }, (_, row) => ({
        row,
        text: landed[reel]?.[row]?.text ?? '',
      })),
    }
  })
}

export function totalOf(frame: Frame): number {
  const total = statsOf(frame)?.items.find((item) => item.label === 'Total')
  return Number.parseFloat(total?.value ?? '0')
}
