import { z } from 'zod'

const settings = {
  gameId: z.string(),
  mode: z.string(),
  input: z.unknown().optional(),
  strategy: z.string().optional(),
  mathJson: z.string().optional(),
  seed: z.string().max(200).optional(),
}

export const runSchema = z.strictObject({
  ...settings,
  method: z.enum(['simulate', 'exact']),
  rounds: z.int().positive().optional(),
})

export const scenarioSchema = z.strictObject({
  ...settings,
  forcedDraws: z.array(z.int().min(0)).max(10_000).optional(),
})

const MAX_ROWS = 100_000
const MAX_STORIES = 100

const weights = z
  .array(
    z
      .int()
      .min(0)
      .max(2 ** 32),
  )
  .max(MAX_ROWS)

export const buildTableSchema = z.strictObject({
  gameId: z.string(),
  mode: z.string(),
  rounds: z.int().positive().max(50_000_000).optional(),
  stories: z.int().min(1).max(MAX_STORIES).optional(),
  seed: z.string().max(200).optional(),
})

export const openTableSchema = z.strictObject({
  gameId: z.string(),
  mode: z.string(),
  version: z.int().positive(),
})

export const solveTableSchema = z.strictObject({
  weights,
  targetRtp: z.number().positive(),
  costMultiplier: z.number().positive().optional(),
  locked: z.array(z.int().min(0)).optional(),
})

export const publishTableSchema = z.strictObject({
  weights,
  note: z.string().max(500),
})

export const pauseSchema = z.object({
  scope: z.enum(['GAME', 'PLAYER']),
  target: z.string().min(1),
  reason: z.string().min(1),
})
