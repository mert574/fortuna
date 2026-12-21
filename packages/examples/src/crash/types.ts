import type { Context, MinorUnits, PlayerId } from '@fortuna/core'

export interface CrashBet {
  amount: MinorUnits
  autoCashOutHundredths: number | undefined
  isPaid: boolean
}

export interface CrashMath {
  rtpPercent: number
  maxMultiplierHundredths: number
  bettingMs: number
}

export interface CrashPublic {
  phase: 'betting' | 'flying'
  launchedAt: number
  bets: Record<PlayerId, CrashBet>
}

export interface CrashSecret {
  crashPointHundredths: number
}

export interface BetInput {
  amount: MinorUnits
  autoCashOutHundredths?: number | undefined
}

export interface CashOutEvent {
  player: PlayerId
  atHundredths: number
}

export interface BustEvent {
  crashPointHundredths: number
}

export interface CrashEvents {
  launch: null
  cashOut: CashOutEvent
  bust: BustEvent
}

export interface CrashTypes {
  math: CrashMath
  public: CrashPublic
  secret: CrashSecret
  private: never
  input: null
  events: CrashEvents
}

export type CrashContext = Context<CrashTypes>
