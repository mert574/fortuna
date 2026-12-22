import { pathToFileURL } from 'node:url'
import {
  calculateExact,
  collectChunk,
  describeGame,
  playScenario,
  simulateChunk,
  verifyTable,
} from './play.ts'
import type {
  ChunkTask,
  CollectTask,
  ExactTask,
  GamesModule,
  ModuleTask,
  ScenarioTask,
  VerifyTask,
} from './types.ts'

async function load({ modulePath }: ModuleTask): Promise<GamesModule> {
  const loaded = await import(pathToFileURL(modulePath).href)
  if (!Array.isArray(loaded.games)) {
    throw new Error(`${modulePath} must export an array called games`)
  }
  return loaded
}

export async function describe(task: ModuleTask) {
  return (await load(task)).games.map(describeGame)
}

export async function chunk(task: ChunkTask) {
  return simulateChunk(
    (await load(task)).games,
    task.request,
    `${task.seed}:${task.chunk}`,
    task.rounds,
  )
}

export async function exact(task: ExactTask) {
  return calculateExact((await load(task)).games, task.request)
}

export async function scenario(task: ScenarioTask) {
  const { games, visuals } = await load(task)
  return playScenario(games, task.request, visuals)
}

export async function collect(task: CollectTask) {
  const { games } = await load(task)
  return collectChunk(games, task.request, task.seed, task.rounds, task.request.stories ?? 1)
}

export async function verify(task: VerifyTask) {
  return verifyTable((await load(task)).games, task.table)
}
