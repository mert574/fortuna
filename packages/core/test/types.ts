import type { BetMode } from '../src/index.ts'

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
