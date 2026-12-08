import { z } from 'zod'
import { elementHandleSchema } from './page-protocol.js'

const modelTargetSchema = z.union([z.string().trim().min(1), elementHandleSchema])
export const modelActionSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('click'), target: modelTargetSchema }).strict(),
  z.object({ type: z.literal('input'), target: modelTargetSchema, value: z.string() }).strict(),
  z.object({ type: z.literal('select'), target: modelTargetSchema, value: z.string() }).strict(),
  z.object({ type: z.literal('scroll'), target: modelTargetSchema.optional(), direction: z.enum(['up', 'down', 'left', 'right']), amount: z.number().positive() }).strict(),
  z.object({ type: z.literal('pressKey'), target: modelTargetSchema.optional(), key: z.enum(['Enter', 'Space', 'Escape', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']) }).strict(),
  z.object({ type: z.literal('focus'), target: modelTargetSchema }).strict(),
])

const agentActionSchema = z.object({
  action: modelActionSchema,
  reason: z.string().trim().min(1).max(1_000),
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
  kind: z.enum(['actions', 'inspect_scope', 'ask_user', 'waiting_user', 'ready_for_submit', 'wait_page']),
  message: z.string().max(500),
  actions: z.array(agentActionSchema).max(12),
  scopeIds: z.array(z.string().trim().min(1).max(80)).max(8).default([]),
  target: z.string().trim().max(240).optional(),
  questionId: z.string().max(80),
  question: z.string().max(500),
  options: z.array(decisionOptionSchema).max(6),
  allowFreeText: z.boolean(),
}).strict().superRefine((decision, context) => {
  if (decision.kind === 'actions' && decision.actions.length === 0) context.addIssue({ code: 'custom', path: ['actions'], message: 'actions must not be empty' })
  if (decision.kind === 'inspect_scope' && decision.scopeIds.length === 0) context.addIssue({ code: 'custom', path: ['scopeIds'], message: 'inspect_scope requires scopeIds' })
  if (decision.kind !== 'inspect_scope' && decision.scopeIds.length > 0) context.addIssue({ code: 'custom', path: ['scopeIds'], message: 'scopeIds are only valid for inspect_scope' })
  if (decision.kind === 'ask_user' && (!decision.questionId || !decision.question)) context.addIssue({ code: 'custom', path: ['question'], message: 'ask_user requires questionId and question' })
  if (decision.kind === 'ask_user' && decision.options.length === 0) context.addIssue({ code: 'custom', path: ['options'], message: 'ask_user requires at least one concrete option in options (mark one preferred option recommended=true)' })
  if ((decision.kind === 'waiting_user' || decision.kind === 'ready_for_submit') && !decision.message) context.addIssue({ code: 'custom', path: ['message'], message: 'terminal decisions require message' })
})

export type AgentDecision = z.infer<typeof agentDecisionSchema>
export type AgentActionDecision = Extract<AgentDecision, { kind: 'actions' }>
export type AskUserDecision = AgentDecision & { kind: 'ask_user' }

const agentActionWireSchema = z.object({
  type: z.enum(['click', 'input', 'select', 'scroll', 'pressKey', 'focus']),
  target: z.string().describe('Current browserState element id; use an empty string only when the action type allows no target.'),
  value: z.string().describe('Input/select value; use an empty string for other action types.'),
  direction: z.enum(['', 'up', 'down', 'left', 'right']).describe('Scroll direction; use an empty string for non-scroll actions.'),
  amount: z.number().describe('Scroll amount; use 0 for non-scroll actions.'),
  key: z.enum(['', 'Enter', 'Space', 'Escape', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']).describe('Keyboard key; use an empty string for non-pressKey actions.'),
  reason: z.string().describe('Very short reason (<=15 chars) grounded only in userRequest and current browserState.'),
}).strict()

const decisionOptionWireSchema = z.object({
  id: z.string().describe('Short stable option id.'),
  label: z.string().describe('Directly selectable concrete answer or confirmation; never write process instructions such as "I will provide it".'),
  description: z.string().describe('Optional short rationale for this choice; use an empty string when unused.'),
  recommended: z.boolean().default(false).describe('Set true on the single preferred concrete answer when one option is recommended; false otherwise.'),
}).strict()

export const agentDecisionWireSchema = z.object({
  evaluationPreviousGoal: z.string().describe('Ultra-brief status of previous step (<=20 chars).'),
  memory: z.string().describe('Compact note (<=40 chars) of key facts not already visible on page; never repeat full userRequest or filled fields.'),
  nextGoal: z.string().describe('Ultra-brief next step (<=20 chars).'),
  kind: z.enum(['actions', 'inspect_scope', 'ask_user', 'waiting_user', 'ready_for_submit', 'wait_page']),
  message: z.string().describe('Terminal message for waiting_user/ready_for_submit; use an empty string for other kinds.'),
  actions: z.array(agentActionWireSchema).describe('Actions for kind=actions; use an empty array for other kinds.'),
  scopeIds: z.array(z.string()).default([]).describe('Current browserState actionSpace scope or region ids for kind=inspect_scope; use an empty array for other kinds.'),
  target: z.string().describe('ask_user anchor id; use an empty string when unused.'),
  questionId: z.string().describe('Stable id for ask_user; use an empty string for other kinds.'),
  question: z.string().describe('User-facing ask_user question; use an empty string for other kinds.'),
  options: z.array(decisionOptionWireSchema).describe('Required for kind=ask_user: 1-6 directly selectable concrete answers or suggested values (mark one preferred option with recommended=true); use an empty array for other kinds.'),
  allowFreeText: z.boolean().describe('Whether ask_user accepts free text; use false for other kinds.'),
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
