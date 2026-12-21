// Whole steps and integers, so every machine gets the same curve.
const STEP_MS = 100
const GROWTH_DIVISOR = 166
const START = 10_000
const PER_HUNDREDTH = 100

function grow(value: number): number {
  return value + Math.ceil(value / GROWTH_DIVISOR)
}

export function multiplierAt(elapsedMs: number): number {
  let value = START
  for (let time = STEP_MS; time <= elapsedMs; time += STEP_MS) {
    value = grow(value)
  }
  return Math.floor(value / PER_HUNDREDTH)
}

export function timeToReach(targetHundredths: number): number {
  let elapsedMs = 0
  for (let value = START; value < targetHundredths * PER_HUNDREDTH; value = grow(value)) {
    elapsedMs += STEP_MS
  }
  return elapsedMs
}
