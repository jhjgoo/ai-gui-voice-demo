import { z } from 'zod'

export const agentModelSchema = z.enum(['deepseek-v4-pro', 'deepseek-v4-flash', 'glm-5.3-flashx', 'mimo-v2.6-pro-ultraspeed', 'qwen3.8-flash'])
export type AgentModel = z.infer<typeof agentModelSchema>

export const runOptionsSchema = z.object({
  mode: z.enum(['scripted', 'agent']),
  model: agentModelSchema,
  thinking: z.boolean(),
}).strict()

export type RunOptions = z.infer<typeof runOptionsSchema>

export * from './page-protocol.js'
export * from './agent-decision.js'
