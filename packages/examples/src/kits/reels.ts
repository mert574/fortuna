import type { Rng } from '@fortuna/core'
import type { Board, BoardSize, Paytable, Strips, Win } from './types.ts'

export declare function spin(rng: Rng, strips: Strips, size: BoardSize): Board
export declare function cascade(board: Board, win: Win, strips: Strips): Board
export declare function evaluateWays(board: Board, paytable: Paytable): Win
