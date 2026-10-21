import { z } from 'zod'

export const jevModelSchema = z.enum(['jev-1.13.0', 'bocha-jev-v1', 'decision-model-preview'])
export type JevModel = z.infer<typeof jevModelSchema>

export const agentModelSchema = z.enum(['deepseek-v4-pro', 'deepseek-v4-flash', 'glm-5.3-flashx', 'mimo-v2.6-pro-ultraspeed', 'qwen3.8-flash'])
export type AgentModel = z.infer<typeof agentModelSchema>

export const runOptionsSchema = z.object({
  mode: z.enum(['scripted', 'agent', 'jev']),
  model: agentModelSchema,
  thinking: z.boolean(),
  gateEnabled: z.boolean().optional(),
  jevModel: jevModelSchema.optional(),
}).strict()

export type RunOptions = z.infer<typeof runOptionsSchema>

export * from './page-protocol.js'
export * from './agent-decision.js'
