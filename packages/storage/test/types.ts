import type { Storage } from '@fortuna/core'

export interface CounterPublic {
  count: number
}

export interface CounterTypes {
  math: null
  public: CounterPublic
  secret: null
  private: never
  input: null
  events: object
}

export interface OpenedStorage extends Storage {
  close?(): Promise<void>
}

export interface Backend {
  name: string
  open(): Promise<OpenedStorage>
}
