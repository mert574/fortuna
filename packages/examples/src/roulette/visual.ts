import type { Tone, Visual } from '@fortuna/simulator'
import { colorOf } from './colors.ts'
import { STOPS_PER_SLOT } from './game.ts'
import type { Color, RouletteTypes } from './types.ts'

const TONES: Record<Color, Tone> = { red: 'bad', black: 'dark', green: 'good' }

export const rouletteVisual: Visual<RouletteTypes> = ({ state, input, math }) => {
  const number = state.public.number ?? 0
  const middle = Math.floor(math.strip.length / 2)
  // Turned so that the result stops in the middle.
  const start = math.strip.indexOf(number) - middle
  const cells = math.strip.map((_, index) => {
    const slot = math.strip.at((start + index) % math.strip.length) as number
    return { text: String(slot), tone: TONES[colorOf(slot)] }
  })

  return [
    {
      kind: 'strip',
      label: `Landed on ${number} ${colorOf(number)}, bet on ${input.color}`,
      cells,
      marked: middle,
      stopAt: ((state.public.stop ?? 0) + 0.5) / STOPS_PER_SLOT,
    },
  ]
}
