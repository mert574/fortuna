import { blackjack } from './blackjack/game.ts'
import { blackjackVisual } from './blackjack/visual.ts'
import { dice } from './dice/game.ts'
import { diceVisual } from './dice/visual.ts'
import { mines } from './mines/game.ts'
import { minesVisual } from './mines/visual.ts'
import { roulette } from './roulette/game.ts'
import { rouletteVisual } from './roulette/visual.ts'
import { slot } from './slot/game.ts'
import { slotVisual } from './slot/visual.ts'

export const games = [dice, mines, blackjack, roulette, slot]

export const visuals = {
  dice: diceVisual,
  mines: minesVisual,
  blackjack: blackjackVisual,
  roulette: rouletteVisual,
  slots: slotVisual,
}
