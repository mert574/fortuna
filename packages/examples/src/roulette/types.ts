export type Color = 'red' | 'black' | 'green'

export interface RouletteMath {
  rtpPercent: number
  /** The numbers in the order they pass by. */
  strip: readonly number[]
}

export interface RoulettePublic {
  number?: number
  stop?: number
}

export interface RouletteInput {
  color: Color
}

export interface SpinEvent {
  number: number
  color: Color
  stop: number
}

export interface RouletteEvents {
  spin: SpinEvent
}

export interface RouletteTypes {
  math: RouletteMath
  public: RoulettePublic
  secret: null
  private: never
  input: RouletteInput
  events: RouletteEvents
}
