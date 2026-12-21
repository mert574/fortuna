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
