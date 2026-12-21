import type { BetMode, Transaction } from '../src/index.ts'

export interface TestTypes {
  math: unknown
  public: object
  secret: null
  private: never
  input: null
  events: object
}

export interface GameOverrides {
  modes?: Record<string, BetMode>
  math?: unknown
}

export type Debit = (transaction: Transaction) => Promise<'ok' | 'rejected'>
