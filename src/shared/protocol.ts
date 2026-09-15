import { z } from 'zod'

export const runOptionsSchema = z.object({
  mode: z.enum(['scripted', 'agent']),
  model: z.enum(['deepseek-v4-pro', 'deepseek-v4-flash']),
  thinking: z.boolean(),
}).strict()

export type RunOptions = z.infer<typeof runOptionsSchema>

export * from './page-protocol.js'
export * from './agent-decision.js'
