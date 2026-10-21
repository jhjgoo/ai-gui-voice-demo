import { z } from 'zod'

export const jevModelSchema = z.enum(['jev-1.13.0', 'bocha-jev-v1'])
export type JevModel = z.infer<typeof jevModelSchema>

export const runOptionsSchema = z.object({
  mode: z.enum(['scripted', 'agent', 'jev']),
  model: z.enum(['deepseek-v4-pro', 'deepseek-v4-flash']),
  thinking: z.boolean(),
  gateEnabled: z.boolean().optional(),
  jevModel: jevModelSchema.optional(),
}).strict()

export type RunOptions = z.infer<typeof runOptionsSchema>

export * from './page-protocol.js'
export * from './agent-decision.js'
