import type { GameUi } from '@fortuna/dashboard/ui'
import DiceScale from './DiceScale.vue'
import MinesBoard from './MinesBoard.vue'
import PlayingCards from './PlayingCards.vue'
import RouletteStrip from './RouletteStrip.vue'
import SlotReplay from './SlotReplay.vue'

export const gameUi: Record<string, GameUi> = {
  dice: { blocks: { scale: DiceScale } },
  mines: { blocks: { grid: MinesBoard } },
  blackjack: { blocks: { cards: PlayingCards } },
  roulette: { blocks: { strip: RouletteStrip } },
  slots: { blocks: { steps: SlotReplay } },
}
