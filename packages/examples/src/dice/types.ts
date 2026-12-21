export interface DiceMath {
  rtpPercent: number
}

export interface DicePublic {
  roll?: number
}

export interface DiceInput {
  rollUnder: number
}

export interface RollEvent {
  roll: number
  won: boolean
}

export interface DiceEvents {
  roll: RollEvent
}

export interface DiceTypes {
  math: DiceMath
  public: DicePublic
  secret: null
  private: never
  input: DiceInput
  events: DiceEvents
}
