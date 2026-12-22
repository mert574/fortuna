import { readFileSync, writeFileSync } from 'node:fs'
import type {
  ControlChange,
  ControlEntry,
  ControlPersistence,
  ControlState,
  Controls,
  Scope,
} from './types.ts'

const LOG_LIMIT = 1000

export function memoryControlStore(): ControlPersistence {
  let kept: ControlState = { paused: [], log: [] }
  return {
    load: () => kept,
    save(state) {
      kept = state
    },
  }
}

export function fileControlStore(path: string): ControlPersistence {
  return {
    load() {
      try {
        return JSON.parse(readFileSync(path, 'utf8')) as ControlState
      } catch {
        return { paused: [], log: [] }
      }
    },
    save(state) {
      writeFileSync(path, JSON.stringify(state, null, 2))
    },
  }
}

function sameTarget(entry: ControlEntry, scope: Scope, target: string): boolean {
  return entry.scope === scope && entry.target === target
}

export function createControls(
  store: ControlPersistence,
  clock: () => number = Date.now,
): Controls {
  const state = store.load()

  function record(action: ControlEntry['action'], change: ControlChange): ControlEntry {
    const entry = { time: clock(), action, ...change }
    state.log.push(entry)
    state.log.splice(0, Math.max(0, state.log.length - LOG_LIMIT))
    store.save(state)
    return entry
  }

  function isPaused(scope: Scope, target: string): boolean {
    return state.paused.some((entry) => sameTarget(entry, scope, target))
  }

  return {
    pause(change) {
      const entry = record('pause', change)
      if (!isPaused(change.scope, change.target)) {
        state.paused.push(entry)
        store.save(state)
      }
      return entry
    },
    resume(change) {
      const entry = record('resume', change)
      state.paused = state.paused.filter((item) => !sameTarget(item, change.scope, change.target))
      store.save(state)
      return entry
    },
    isGamePaused: (gameId) => isPaused('game', gameId),
    isPlayerPaused: (player) => isPaused('player', player),
    state: () => structuredClone(state),
  }
}
