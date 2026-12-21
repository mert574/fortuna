import type { Simulator } from '@fortuna/simulator'

export interface ServerOptions {
  simulator: Simulator
  /** The built client. Without it only the API is served. */
  clientDir?: string
}
