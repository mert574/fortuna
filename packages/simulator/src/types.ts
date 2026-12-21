import type { AnyGame, GameTypes, RoundState, SimulatedMove, SimulatedRound } from '@fortuna/core'
import type { Piscina } from 'piscina'

export type Method = 'simulate' | 'exact'

export interface GameSettings {
  gameId: string
  mode: string
  input?: unknown
  strategy?: string | undefined
  /** Replaces the math of the game, as encoded by the core codec. */
  mathJson?: string | undefined
  bet?: bigint
}

export interface RunRequest extends GameSettings {
  method: Method
  /** Only used when simulating. */
  rounds?: number | undefined
  seed?: string | undefined
}

export interface ScenarioRequest extends GameSettings {
  /** Returned by the random number draws in order. Later draws are random. */
  forcedDraws?: number[] | undefined
  seed?: string | undefined
}

/** Weighted sums over rounds. Payouts and stakes are multiples of the base bet. */
export interface Tally {
  rounds: number
  weight: number
  hits: number
  maxWinHits: number
  maxMultiple: number
  paid: number
  staked: number
  paidSquared: number
  stakedSquared: number
  paidTimesStaked: number
  returns: number
  returnsSquared: number
  buckets: number[]
}

export interface Bucket {
  label: string
  share: number
}

export interface Stats {
  rounds: number
  rtp: number
  /** Half width of the 95% interval. Missing when the result is exact. */
  rtpMargin?: number
  volatility: number
  hitRate: number
  hitRateMargin?: number
  maxWinMultiple: number
  maxWinRate: number
  buckets: Bucket[]
}

export interface Run {
  id: string
  request: RunRequest
  status: 'running' | 'done' | 'failed' | 'cancelled'
  startedAt: number
  finishedAt?: number
  completedRounds: number
  totalRounds: number
  mathHash?: string
  mathJson?: string
  stats?: Stats
  error?: string
}

export interface GameInfo {
  id: string
  version: number
  modes: AnyGame['modes']
  mathHash: string
  mathJson: string
  exampleInput: unknown
  takesInput: boolean
  actions: string[]
  strategies: string[]
}

export interface ScenarioResult {
  staked: string
  paid: string
  bet: string
  movesJson: string
  stateJson: string
  blocks: Block[]
}

export type Tone = 'good' | 'bad' | 'dark' | 'plain' | 'muted'

export interface Tile {
  text: string
  tone?: Tone
}

export interface Zone {
  from: number
  to: number
  tone: Tone
}

/** One moment of a round that is played back step by step. */
export interface Frame {
  label: string
  blocks: Block[]
}

/** Simple shapes the dashboard can draw, so any game can show what happened. */
export type Block =
  | { kind: 'cards'; label: string; cards: Tile[] }
  | { kind: 'grid'; label: string; columns: number; cells: Tile[] }
  | { kind: 'strip'; label: string; cells: Tile[]; marked: number; stopAt: number }
  | { kind: 'steps'; label: string; frames: Frame[] }
  | { kind: 'scale'; label: string; size: number; value: number; zones: Zone[] }

export interface VisualView<Types extends GameTypes = GameTypes> {
  state: RoundState<Types>
  input: Types['input']
  math: Types['math']
  mode: string
  moves: SimulatedMove[]
}

export type Visual<Types extends GameTypes = any> = (view: VisualView<Types>) => Block[]

/** What a games module exports. */
export interface GamesModule {
  games: AnyGame[]
  /** Keyed by game id. */
  visuals?: Record<string, Visual>
}

export interface ModuleTask {
  modulePath: string
}

export interface ChunkTask extends ModuleTask {
  request: RunRequest
  seed: string
  chunk: number
  rounds: number
}

export interface ExactTask extends ModuleTask {
  request: RunRequest
}

export interface ScenarioTask extends ModuleTask {
  request: ScenarioRequest
}

export interface TaskResult {
  tally: Tally
  mathHash: string
  mathJson: string
}

export type PlayedRound = Pick<SimulatedRound, 'staked' | 'paid' | 'reachedMaxWin'>

export interface SimulatorOptions {
  /** A module that exports `games`. It is read again for every run. */
  modulePath: string
  threads?: number
}

export interface Simulator {
  games(): Promise<GameInfo[]>
  start(request: RunRequest): Run
  runs(): Run[]
  run(id: string): Run | undefined
  cancel(id: string): void
  wait(id: string): Promise<Run>
  play(request: ScenarioRequest): Promise<ScenarioResult>
  close(): Promise<void>
}

export interface Job {
  run: Run
  pool: Piscina
  finished: Promise<void>
}
