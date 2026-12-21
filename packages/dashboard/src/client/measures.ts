import { count, percent } from './format.ts'
import type { Measure } from './types.ts'

function points(value: number): string {
  return `${(value * 100).toFixed(2)} points`
}

export const MEASURES: Measure[] = [
  {
    label: 'Return to player',
    help: 'Paid back on average, out of everything staked',
    value: (stats) => stats.rtp,
    text: (value) => percent(value, 2),
    margin: (stats) => stats.rtpMargin,
    change: points,
  },
  {
    label: 'Winning rounds',
    help: 'Rounds that pay anything back',
    value: (stats) => stats.hitRate,
    text: (value) => percent(value, 2),
    margin: (stats) => stats.hitRateMargin,
    change: points,
  },
  {
    label: 'Volatility',
    help: 'How far rounds swing from the average. Higher is riskier',
    value: (stats) => stats.volatility,
    text: (value) => value.toFixed(2),
  },
  {
    label: 'Largest payout seen',
    help: 'Times the base bet',
    value: (stats) => stats.maxWinMultiple,
    text: (value) => `${value.toFixed(2)}x`,
  },
  {
    label: 'Hit the max win',
    help: 'Rounds cut off at the win limit',
    value: (stats) => stats.maxWinRate,
    text: (value) => percent(value, 4),
    change: points,
  },
  {
    label: 'Rounds played',
    help: 'Exact results count every possible outcome once',
    value: (stats) => stats.rounds,
    text: count,
  },
]
