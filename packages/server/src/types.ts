import type {
  AnyGame,
  Engine,
  FairSeedStore,
  OutcomeTable,
  PlayerId,
  RandomSource,
  Storage,
} from '@fortuna/core'

export type Scope = 'game' | 'player'

export interface ControlEntry {
  time: number
  action: 'pause' | 'resume'
  scope: Scope
  target: string
  actor: string
  reason: string
}

export interface ControlChange {
  scope: Scope
  target: string
  actor: string
  reason: string
}

export interface ControlState {
  paused: ControlEntry[]
  log: ControlEntry[]
}

export interface Controls {
  pause(change: ControlChange): ControlEntry
  resume(change: ControlChange): ControlEntry
  isGamePaused(gameId: string): boolean
  isPlayerPaused(player: PlayerId): boolean
  state(): ControlState
}

export interface ControlPersistence {
  load(): ControlState
  save(state: ControlState): void
}

export interface Tally {
  name: string
  rounds: number
  paid: bigint
}

export interface ModeStats {
  gameId: string
  mode: string
  currency: string
  rounds: number
  staked: bigint
  paid: bigint
  rtp: number
  hitRate: number
  windowRounds: number
  windowRtp: number
  expectedRtp: number
  tags: Tally[]
}

export interface StatsReport {
  since: number
  openRounds: number
  modes: ModeStats[]
}

export interface FinishedRound {
  roundId: string
  gameId: string
  mode: string
  currency: string
  staked: bigint
  paid: bigint
  tags: string[]
}

export interface Alert {
  time: number
  kind: 'rtp-drift' | 'round-failed' | 'paused' | 'resumed'
  gameId: string
  mode: string
  message: string
}

export interface Webhook {
  url: string
  /** Signs the body with HMAC SHA-256 in the `x-fortuna-signature` header. */
  secret?: string
}

export interface AlertRules {
  /** Rounds in the sliding window the live RTP is measured over. */
  windowRounds: number
  /** Standard errors the live RTP may be off before an alert fires. */
  maxDeviations: number
}

export interface RoundSink {
  record(round: FinishedRound & { time: number }): Promise<void>
}

export interface ServerOptions {
  games: readonly AnyGame[]
  tables?: readonly OutcomeTable[]
  storage: Storage
  random: RandomSource
  /** Needed for the Commitment and RotateSeed calls. */
  fair?: FairSeedStore
  /** The RTP each game and mode should have, as a fraction, keyed by `game/mode`. */
  expectedRtp?: Record<string, number>
  alertRules?: Partial<AlertRules>
  webhooks?: readonly Webhook[]
  controlStore?: ControlPersistence
  sinks?: readonly RoundSink[]
  /** Clients must send this in the `authorization` metadata. */
  token?: string
  engine?: Engine
}

export interface WireStart {
  game_id: string
  request_id: string
  currency: string
  bets: Record<string, string>
  staked: Record<string, string>
  mode: string
  input_json: string
}

export interface WireQuoteStart {
  game_id: string
  currency: string
  bets: Record<string, string>
  mode: string
  input_json: string
}

export interface WireQuoteAct {
  round_id: string
  player: string
  action: string
  input_json: string
}

export interface WireAct {
  round_id: string
  request_id: string
  player: string
  action: string
  input_json: string
  staked: string
}

export interface WirePause {
  scope: string
  target: string
  actor: string
  reason: string
}

export interface WireView {
  round_id: string
  player: string
}

export interface WirePlayer {
  player: string
}

export interface WireRotate {
  player: string
  client_seed: string
}

export interface GamesModule {
  games: readonly AnyGame[]
  /** Optional settings such as the expected RTP and the alert rules. */
  server?: Partial<ServerOptions>
}

export interface LiveMode {
  game_id: string
  mode: string
  currency: string
  rounds: number
  staked: string
  paid: string
  rtp: number
  hit_rate: number
  window_rounds: number
  window_rtp: number
  expected_rtp: number
  tags: { name: string; rounds: number; paid: string }[]
}

export interface LiveStats {
  since: number
  open_rounds: number
  modes: LiveMode[]
}

export interface LiveControl {
  time: number
  action: string
  scope: string
  target: string
  actor: string
  reason: string
}

export interface LiveControls {
  paused: LiveControl[]
  log: LiveControl[]
}

export interface LiveSource {
  stats(): Promise<LiveStats>
  controls(): Promise<LiveControls>
  pause(change: WirePause): Promise<LiveControl>
  resume(change: WirePause): Promise<LiveControl>
  close(): void
}
