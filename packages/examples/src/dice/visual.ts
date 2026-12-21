import type { Visual } from '@fortuna/simulator'
import type { DiceTypes } from './types.ts'

const SIDES = 100

export const diceVisual: Visual<DiceTypes> = ({ state, input }) => [
  {
    kind: 'scale',
    label: `Rolled ${state.public.roll}, wins under ${input.rollUnder}`,
    size: SIDES,
    value: state.public.roll ?? 0,
    zones: [
      { from: 0, to: input.rollUnder, tone: 'good' },
      { from: input.rollUnder, to: SIDES, tone: 'bad' },
    ],
  },
]
