import { z } from 'zod'
import { elementHandleSchema } from './page-protocol.js'

const modelTargetSchema = z.union([z.string().trim().min(1), elementHandleSchema])
const modelActionSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('click'), target: modelTargetSchema }).strict(),
  z.object({ type: z.literal('input'), target: modelTargetSchema, value: z.string() }).strict(),
  z.object({ type: z.literal('select'), target: modelTargetSchema, value: z.string() }).strict(),
  z.object({ type: z.literal('scroll'), target: modelTargetSchema.optional(), direction: z.enum(['up', 'down', 'left', 'right']), amount: z.number().positive() }).strict(),
  z.object({ type: z.literal('pressKey'), target: modelTargetSchema.optional(), key: z.enum(['Enter', 'Space', 'Escape', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']) }).strict(),
  z.object({ type: z.literal('focus'), target: modelTargetSchema }).strict(),
])

const agentActionSchema = z.object({
  action: modelActionSchema,
  reason: z.string().trim().min(1).max(80),
}).strict()

const decisionOptionSchema = z.object({
  id: z.string().trim().min(1).max(80),
  label: z.string().trim().min(1).max(160),
  description: z.string().trim().max(240).optional(),
  recommended: z.boolean().optional(),
}).strict()

// Keep every property required and the top level a plain object. Some
// OpenAI-compatible providers reject JSON Schema unions/null at the root.
export const agentDecisionSchema = z.object({
  evaluationPreviousGoal: z.string().trim().min(1).max(500),
  memory: z.string().trim().min(1).max(1_000),
  nextGoal: z.string().max(500),
  kind: z.enum(['actions', 'ask_user', 'waiting_user', 'ready_for_submit', 'wait_page']),
  message: z.string().max(500),
  actions: z.array(agentActionSchema).max(12),
  target: z.string().trim().max(240).optional(),
  questionId: z.string().max(80),
  question: z.string().max(500),
  options: z.array(decisionOptionSchema).max(6),
  allowFreeText: z.boolean(),
}).strict().superRefine((decision, context) => {
  if (decision.kind === 'actions' && decision.actions.length === 0) context.addIssue({ code: 'custom', path: ['actions'], message: 'actions must not be empty' })
  if (decision.kind === 'ask_user' && (!decision.questionId || !decision.question)) context.addIssue({ code: 'custom', path: ['question'], message: 'ask_user requires questionId and question' })
  if ((decision.kind === 'waiting_user' || decision.kind === 'ready_for_submit') && !decision.message) context.addIssue({ code: 'custom', path: ['message'], message: 'terminal decisions require message' })
})

export type AgentDecision = z.infer<typeof agentDecisionSchema>
export type AgentActionDecision = Extract<AgentDecision, { kind: 'actions' }>
export type AskUserDecision = AgentDecision & { kind: 'ask_user' }

const agentActionWireSchema = z.object({
  type: z.enum(['click', 'input', 'select', 'scroll', 'pressKey', 'focus']),
  target: z.string(),
  value: z.string(),
  direction: z.enum(['', 'up', 'down', 'left', 'right']),
  amount: z.number(),
  key: z.enum(['', 'Enter', 'Space', 'Escape', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']),
  reason: z.string(),
}).strict()

const decisionOptionWireSchema = z.object({
  id: z.string(),
  label: z.string(),
  description: z.string(),
  recommended: z.boolean(),
}).strict()

export const agentDecisionWireSchema = z.object({
  evaluationPreviousGoal: z.string(),
  memory: z.string(),
  nextGoal: z.string(),
  kind: z.enum(['actions', 'ask_user', 'waiting_user', 'ready_for_submit', 'wait_page']),
  message: z.string(),
  actions: z.array(agentActionWireSchema),
  target: z.string(),
  questionId: z.string(),
  question: z.string(),
  options: z.array(decisionOptionWireSchema),
  allowFreeText: z.boolean(),
}).strict()

export type AgentDecisionWire = z.infer<typeof agentDecisionWireSchema>
export type AgentActionEntry = AgentDecision['actions'][number]

const invalidSentinel = (type: AgentDecisionWire['actions'][number]['type']): never => {
  throw new Error(`Invalid inactive sentinel for ${type} action`)
}

export function decodeAgentDecision(input: unknown): AgentDecision {
  const wire = agentDecisionWireSchema.parse(input)
  const actions = wire.actions.map((entry) => {
    const action = (() => {
      switch (entry.type) {
        case 'click':
          if (entry.value || entry.direction || entry.amount || entry.key) return invalidSentinel(entry.type)
          return { type: 'click' as const, target: entry.target }
        case 'input':
          if (entry.direction || entry.amount || entry.key) return invalidSentinel(entry.type)
          return { type: 'input' as const, target: entry.target, value: entry.value }
        case 'select':
          if (entry.direction || entry.amount || entry.key) return invalidSentinel(entry.type)
          return { type: 'select' as const, target: entry.target, value: entry.value }
        case 'scroll':
          if (entry.value || entry.key) return invalidSentinel(entry.type)
          return entry.target === ''
            ? { type: 'scroll' as const, direction: entry.direction, amount: entry.amount }
            : { type: 'scroll' as const, target: entry.target, direction: entry.direction, amount: entry.amount }
        case 'pressKey':
          if (entry.value || entry.direction || entry.amount) return invalidSentinel(entry.type)
          return entry.target === ''
            ? { type: 'pressKey' as const, key: entry.key }
            : { type: 'pressKey' as const, target: entry.target, key: entry.key }
        case 'focus':
          if (entry.value || entry.direction || entry.amount || entry.key) return invalidSentinel(entry.type)
          return { type: 'focus' as const, target: entry.target }
      }
    })()
    return { action, reason: entry.reason }
  })

  return agentDecisionSchema.parse({ ...wire, actions })
}
