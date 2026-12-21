export class Ratio {
  readonly numerator: bigint
  readonly denominator: bigint

  constructor(numerator: bigint, denominator: bigint) {
    if (numerator < 0n || denominator <= 0n) {
      throw new RangeError('A ratio needs a numerator of 0 or more and a positive denominator')
    }
    this.numerator = numerator
    this.denominator = denominator
  }

  times(other: Ratio): Ratio {
    return new Ratio(this.numerator * other.numerator, this.denominator * other.denominator)
  }

  min(other: Ratio): Ratio {
    const isSmaller = this.numerator * other.denominator <= other.numerator * this.denominator
    if (isSmaller) {
      return this
    }
    return other
  }

  applyTo(amount: bigint): bigint {
    return (amount * this.numerator) / this.denominator
  }
}

export function ratio(numerator: number | bigint, denominator: number | bigint = 1): Ratio {
  return new Ratio(BigInt(numerator), BigInt(denominator))
}

export function percent(value: number | bigint): Ratio {
  return ratio(value, 100)
}

export function hundredths(value: number | bigint): Ratio {
  return ratio(value, 100)
}
