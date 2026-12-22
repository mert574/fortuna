import type { InjectionKey } from 'vue'
import type { GameUi } from '../types.ts'
import SlotBoard from './slots/SlotBoard.vue'

export const GAME_UI: Record<string, GameUi> = {
  slots: { blocks: { grid: SlotBoard } },
}

export const GAME_ID: InjectionKey<string> = Symbol('gameId')
