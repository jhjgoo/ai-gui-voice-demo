import { agentModelSchema, jevModelSchema } from './protocol.js'
import { z } from 'zod'
import {
  elementHandleSchema,
  pageActionResultSchema,
  pageActionBatchResultSchema,
  pageActionSchema,
  pageObserveResultSchema,
} from './page-protocol.js'

const baseMessageSchema = z.object({
  protocolVersion: z.literal(3),
  messageId: z.string().min(1),
}).strict()

const sessionStatusSchema = z.enum([
  'confirmed',
  'executing',
  'pausing',
  'paused',
  'resuming',
  'waiting_user',
  'ready_for_submit',
  'failed',
  'cancelling',
  'cancelled',
])

const requiredValueSchema = z.unknown().refine((value) => value !== undefined)

export const humanHandoffEntrySchema = z.object({
  eventType: z.enum(['pointerdown', 'input', 'change']),
  target: z.object({
    name: z.string().trim().min(1).max(160).optional(),
    role: z.string().trim().min(1).max(80).optional(),
  }).strict(),
  finalState: z.string().trim().min(1).max(160).optional(),
}).strict()
export type HumanHandoffEntry = z.infer<typeof humanHandoffEntrySchema>

export const humanHandoffSchema = z.object({
  entries: z.array(humanHandoffEntrySchema).max(20),
}).strict()

export type HumanHandoff = z.infer<typeof humanHandoffSchema>

const userQuestionOptionSchema = z.object({
  id: z.string().min(1).max(80),
  label: z.string().min(1).max(160),
  description: z.string().min(1).max(240).optional(),
  recommended: z.boolean().optional(),
}).strict()

const toolRequestCommandSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('page.observe.request'),
    payload: z.object({}).strict(),
  }).strict(),
  z.object({
    type: z.literal('page.execute.request'),
    payload: z.object({ action: pageActionSchema }).strict(),
  }).strict(),
  z.object({
    type: z.literal('page.authorization.prepare.request'),
    payload: z.object({ action: pageActionSchema }).strict(),
  }).strict(),
  z.object({
    type: z.literal('page.execute.authorized.request'),
    payload: z.object({ action: pageActionSchema, authorizationId: z.string().min(1) }).strict(),
  }).strict(),
  z.object({
    type: z.literal('page.execute.batch.request'),
    payload: z.object({ actions: z.array(pageActionSchema).min(2).max(12) }).strict(),
  }).strict(),
])

const toolResultValueSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('page.observe.result'),
    payload: z.object({ result: pageObserveResultSchema }).strict(),
  }).strict(),
  z.object({
    type: z.literal('page.execute.result'),
    payload: z.object({ result: pageActionResultSchema }).strict(),
  }).strict(),
  z.object({
    type: z.literal('page.execute.batch.result'),
    payload: z.object({ result: pageActionBatchResultSchema }).strict(),
  }).strict(),
])

export const executionSnapshotSchema = z.object({
  sequence: z.number().int().nonnegative(),
  engine: z.enum(['jev', 'llm_plan', 'llm_recover', 'llm_verify']),
  jevCalls: z.number().int().nonnegative(),
  jevAccepted: z.number().int().nonnegative(),
  jevActions: z.number().int().nonnegative(),
  jevDispatched: z.number().int().nonnegative().optional(),
  jevReadbacks: z.number().int().nonnegative().optional(),
  jevFallbacks: z.number().int().nonnegative().optional(),
  llmPlanCalls: z.number().int().nonnegative(),
  llmRecoverCalls: z.number().int().nonnegative(),
  llmVerifyCalls: z.number().int().nonnegative(),
  reasonCode: z.string().min(1).optional(),
  reason: z.string().min(1).optional(),
}).strict()

export type ExecutionSnapshot = z.infer<typeof executionSnapshotSchema>

const sdkToCoreMessageVariants = [
  baseMessageSchema.extend({
    type: z.literal('sdk.hello'),
    sdkVersion: z.string().min(1),
    page: z.object({
      url: z.string().url(),
      title: z.string(),
      viewport: z.object({
        width: z.number().int().nonnegative(),
        height: z.number().int().nonnegative(),
      }).strict(),
    }).strict(),
  }),
  baseMessageSchema.extend({
    type: z.literal('page.register'),
    pageId: z.string().min(1),
  }),
  baseMessageSchema.extend({
    type: z.literal('run.start'),
    workspaceId: z.string().min(1),
    mode: z.enum(['agent', 'jev']),
    taskInput: z.string().trim().min(1).max(2000),
    model: agentModelSchema,
    thinking: z.boolean(),
    gateEnabled: z.boolean().optional(),
    jevModel: jevModelSchema.optional(),
  }),
  baseMessageSchema.extend({
    type: z.literal('run.start'),
    workspaceId: z.string().min(1),
    mode: z.literal('scripted'),
    runRef: z.string().min(1),
    gateEnabled: z.boolean().optional(),
    jevModel: jevModelSchema.optional(),
  }),
  baseMessageSchema.extend({
    type: z.literal('task.accepted'),
    taskId: z.string().min(1),
    pageId: z.string().min(1),
  }),
  baseMessageSchema.extend({
    type: z.literal('task.declined'),
    taskId: z.string().min(1),
    pageId: z.string().min(1),
  }),
  baseMessageSchema.extend({
    type: z.literal('tool.result'),
    sessionId: z.string().min(1),
    pageId: z.string().min(1),
    requestId: z.string().min(1),
    pageRevision: z.number().int().nonnegative(),
    payload: z.object({ result: toolResultValueSchema }).strict(),
  }),
  baseMessageSchema.extend({
    type: z.literal('user.confirmation'),
    sessionId: z.string().min(1),
    confirmationId: z.string().min(1),
    value: requiredValueSchema,
  }),
  baseMessageSchema.extend({
    type: z.literal('user.answer'),
    sessionId: z.string().min(1),
    questionId: z.string().min(1),
    value: z.string(),
    source: z.enum(['option', 'free_text', 'skip', 'cancel']),
    optionId: z.string().min(1).max(80).optional(),
  }),
  baseMessageSchema.extend({
    type: z.literal('user.takeover'),
    sessionId: z.string().min(1),
    pageId: z.string().min(1),
    pageRevision: z.number().int().nonnegative(),
    eventType: z.string().min(1),
    isTrusted: z.boolean(),
    target: z.object({
      elementId: z.string().min(1),
      name: z.string().min(1).optional(),
    }).strict(),
  }),
  baseMessageSchema.extend({
    type: z.literal('task.resume'),
    sessionId: z.string().min(1),
    handoff: humanHandoffSchema.optional(),
    amendment: z.string().trim().min(1).max(2000).optional(),
  }),
  baseMessageSchema.extend({
    type: z.literal('task.pause'),
    sessionId: z.string().min(1),
  }),
  baseMessageSchema.extend({
    type: z.literal('task.cancel'),
    sessionId: z.string().min(1),
  }),
] as const

const coreToSdkMessageVariants = [
  baseMessageSchema.extend({ type: z.literal('page.registered'), pageId: z.string().min(1) }),
  baseMessageSchema.extend({ type: z.literal('page.rejected'), message: z.string().min(1) }),
  baseMessageSchema.extend({
    type: z.literal('task.offered'),
    taskId: z.string().min(1),
    summary: z.string().min(1),
  }),
  baseMessageSchema.extend({
    type: z.literal('task.status'),
    sessionId: z.string().min(1),
    status: sessionStatusSchema,
  }),
  baseMessageSchema.extend({
    type: z.literal('tool.request'),
    sessionId: z.string().min(1),
    pageId: z.string().min(1),
    requestId: z.string().min(1),
    pageRevision: z.number().int().nonnegative(),
    payload: z.object({ command: toolRequestCommandSchema }).strict(),
  }),
  baseMessageSchema.extend({ type: z.literal('task.paused') }),
  baseMessageSchema.extend({ type: z.literal('task.resumed') }),
  baseMessageSchema.extend({
    type: z.literal('task.failed'),
    message: z.string().min(1),
  }),
  baseMessageSchema.extend({ type: z.literal('task.ready_for_submit') }),
  baseMessageSchema.extend({
    type: z.literal('activity.append'),
    sessionId: z.string().min(1),
    activity: z.object({
      id: z.string().min(1),
      kind: z.string().min(1),
      text: z.string().min(1),
      at: z.string().min(1),
      execution: executionSnapshotSchema.optional(),
    }).strict(),
  }),
  baseMessageSchema.extend({
    type: z.literal('candidate.request'),
    sessionId: z.string().min(1),
    confirmationId: z.string().min(1),
    label: z.string().min(1),
    options: z.array(z.object({
      id: z.string().min(1),
      label: z.string().min(1),
    }).strict()).min(1),
    target: elementHandleSchema.strict().optional(),
  }),
  baseMessageSchema.extend({
    type: z.literal('user.question'),
    sessionId: z.string().min(1),
    questionId: z.string().min(1),
    question: z.string().min(1).max(500),
    options: z.array(userQuestionOptionSchema).max(6),
    allowFreeText: z.boolean(),
    purpose: z.enum(['input', 'action_authorization']).optional(),
    target: elementHandleSchema.strict().optional(),
  }),
] as const

export const sdkToCoreMessageSchema = z.union(sdkToCoreMessageVariants)
export const coreToSdkMessageSchema = z.discriminatedUnion('type', coreToSdkMessageVariants)
export const runtimeMessageSchema = z.union([
  ...sdkToCoreMessageVariants,
  ...coreToSdkMessageVariants,
])

export type RuntimeMessage = z.infer<typeof runtimeMessageSchema>
