import type { ErrorCode } from './types.ts'

export class FortunaError extends Error {
  readonly code: ErrorCode

  constructor(code: ErrorCode, message: string) {
    super(message)
    this.name = 'FortunaError'
    this.code = code
  }
}
