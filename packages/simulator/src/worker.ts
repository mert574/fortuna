import { pathToFileURL } from 'node:url'
import type { AnyGame } from '@fortuna/core'
import { calculateExact, describeGame, playScenario, simulateChunk } from './play.ts'
import type { ChunkTask, ExactTask, ModuleTask, ScenarioTask } from './types.ts'

async function load({ modulePath }: ModuleTask): Promise<AnyGame[]> {
  const loaded = await import(pathToFileURL(modulePath).href)
  if (!Array.isArray(loaded.games)) {
    throw new Error(`${modulePath} must export an array called games`)
  }
  return loaded.games
}

export async function describe(task: ModuleTask) {
  return (await load(task)).map(describeGame)
}

export async function chunk(task: ChunkTask) {
  return simulateChunk(await load(task), task.request, `${task.seed}:${task.chunk}`, task.rounds)
}

export async function exact(task: ExactTask) {
  return calculateExact(await load(task), task.request)
}

export async function scenario(task: ScenarioTask) {
  return playScenario(await load(task), task.request)
}
