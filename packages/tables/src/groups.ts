import { returnOf } from './stats.ts'
import type {
  Component,
  Group,
  GroupableRow,
  GroupChange,
  SampleError,
  WeightedRow,
} from './types.ts'

export const TOTAL_WEIGHT = 2 ** 30

export const BANDS = [
  { label: 'No win', holds: (returned: number) => returned === 0 },
  { label: 'Under 1x', holds: (returned: number) => returned < 1 },
  { label: 'Money back', holds: (returned: number) => returned === 1 },
  { label: '1x to 2x', holds: (returned: number) => returned < 2 },
  { label: '2x to 5x', holds: (returned: number) => returned < 5 },
  { label: '5x to 10x', holds: (returned: number) => returned < 10 },
  { label: '10x to 50x', holds: (returned: number) => returned < 50 },
  { label: '50x to 100x', holds: (returned: number) => returned < 100 },
  { label: '100x to 1000x', holds: (returned: number) => returned < 1000 },
  { label: '1000x and up', holds: () => true },
]

export function bandOf(returned: number): number {
  return BANDS.findIndex((band) => band.holds(returned))
}

export const BASE_COMPONENT = 'Base game'

export function componentName(tags: readonly string[]): string {
  return tags.length === 0 ? BASE_COMPONENT : tags.join(' + ')
}

export function groupKey(component: string, band: number): string {
  return JSON.stringify([component, band])
}

export function groupRows(rows: readonly GroupableRow[], costMultiplier = 1): Group[] {
  const total = rows.reduce((sum, row) => sum + row.weight, 0)
  const groups = new Map<string, Group>()
  for (const [index, row] of rows.entries()) {
    const component = componentName(row.tags)
    const returned = returnOf(row.payout, costMultiplier)
    const band = bandOf(returned)
    const key = groupKey(component, band)
    const group = groups.get(key) ?? {
      key,
      component,
      band,
      bandLabel: BANDS[band]?.label ?? '',
      indices: [],
      chance: 0,
      rtp: 0,
    }
    const chance = total === 0 ? 0 : row.weight / total
    group.indices.push(index)
    group.chance += chance
    group.rtp += chance * returned
    groups.set(key, group)
  }
  return [...groups.values()].toSorted((left, right) => {
    const base =
      Number(right.component === BASE_COMPONENT) - Number(left.component === BASE_COMPONENT)
    return base || left.component.localeCompare(right.component) || left.band - right.band
  })
}

export function componentsOf(groups: readonly Group[]): Component[] {
  const found = new Map<string, Component>()
  for (const group of groups) {
    const component = found.get(group.component) ?? {
      name: group.component,
      chance: 0,
      rtp: 0,
      groups: [],
    }
    component.chance += group.chance
    component.rtp += group.rtp
    component.groups.push(group)
    found.set(group.component, component)
  }
  return [...found.values()]
}

export function setChance(
  rows: readonly WeightedRow[],
  target: readonly number[],
  chance: number,
  locked: ReadonlySet<number> = new Set(),
): number[] {
  const total = rows.reduce((sum, row) => sum + row.weight, 0)
  const chanceOf = (index: number) => (rows[index]?.weight ?? 0) / total
  const inTarget = new Set(target)
  const sum = (indices: readonly number[]) =>
    indices.reduce((all, index) => all + chanceOf(index), 0)
  const others = rows.map((_, index) => index).filter((index) => !inTarget.has(index))

  const now = sum(target)
  const fixed = sum(others.filter((index) => locked.has(index)))
  const free = sum(others.filter((index) => !locked.has(index)))
  if (now === 0) {
    throw new RangeError('There is no weight here to scale')
  }
  const wanted = Math.min(Math.max(chance, 0), 1 - fixed)
  if (free === 0 && Math.abs(chance - now) > 1e-12) {
    throw new RangeError('Everything else is locked, so there is nowhere to take the chance from')
  }
  const scaleTarget = wanted / now
  const scaleOthers = free === 0 ? 1 : (1 - wanted - fixed) / free

  return rows.map((row, index) => {
    if (row.weight === 0) {
      return 0
    }
    let scale = scaleOthers
    if (inTarget.has(index)) {
      scale = scaleTarget
    } else if (locked.has(index)) {
      scale = 1
    }
    const next = chanceOf(index) * scale
    return next === 0 ? 0 : Math.max(1, Math.round(next * TOTAL_WEIGHT))
  })
}

export function sampleError(rows: readonly GroupableRow[], costMultiplier = 1): SampleError {
  const rounds = rows.reduce((sum, row) => sum + row.observed, 0)
  let mean = 0
  let squares = 0
  let thin = 0
  let thinRows = 0
  for (const row of rows) {
    const returned = returnOf(row.payout, costMultiplier)
    mean += (row.observed * returned) / rounds
    squares += (row.observed * returned * returned) / rounds
    if (row.observed === 1) {
      thinRows++
      thin += (row.observed * returned) / rounds
    }
  }
  const variance = Math.max(squares - mean * mean, 0)
  return {
    rounds,
    rtp: mean,
    margin: rounds === 0 ? 0 : 1.96 * Math.sqrt(variance / rounds),
    thinRows,
    thinShare: mean === 0 ? 0 : thin / mean,
  }
}

export function compareGroups(
  groups: readonly Group[],
  before: readonly Group[],
): Map<string, GroupChange> {
  const changes = new Map<string, GroupChange>()
  for (const group of groups) {
    changes.set(group.key, { chance: group.chance, rtp: group.rtp })
  }
  for (const group of before) {
    const now = changes.get(group.key) ?? { chance: 0, rtp: 0 }
    changes.set(group.key, { chance: now.chance - group.chance, rtp: now.rtp - group.rtp })
  }
  return changes
}
