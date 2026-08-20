import { z } from 'zod'

export const sourceRefSchema = z.object({
  type: z.enum(['invoice', 'expense_record', 'mcp', 'voice', 'user']),
  id: z.string().min(1).optional(),
  label: z.string().min(1),
})

export type SourceRef = z.infer<typeof sourceRefSchema>

export const formValueSchema = z.object({
  fieldCode: z.string().min(1),
  value: z.unknown(),
  assurance: z.enum(['verified', 'needs_confirmation', 'missing']),
  sourceRefs: z.array(sourceRefSchema).optional(),
  rationale: z.string().min(1).optional(),
})

export type FormValue = z.infer<typeof formValueSchema>

export const subformValueSchema = z.object({
  subformCode: z.string().min(1),
  rows: z.array(
    z.object({
      rowId: z.string().min(1),
      fields: z.array(formValueSchema),
    }),
  ),
})

export type SubformValue = z.infer<typeof subformValueSchema>

export const formSessionSchema = z.object({
  sessionId: z.string().min(1),
  revision: z.number().int().nonnegative(),
  form: z.object({
    platform: z.literal('maycur-demo'),
    formType: z.literal('expense'),
    schemaVersion: z.string().min(1),
  }),
  fields: z.array(formValueSchema),
  subforms: z.array(subformValueSchema),
  status: z.enum([
    'confirmed',
    'executing',
    'waiting_user',
    'ready_for_submit',
    'failed',
  ]),
})

export type FormSession = z.infer<typeof formSessionSchema>

export const elementHandleSchema = z.object({
  documentId: z.string().min(1),
  observationId: z.string().min(1),
  pageRevision: z.number().int().nonnegative(),
  elementId: z.string().min(1),
})

export type ElementHandle = z.infer<typeof elementHandleSchema>

export const validationErrorSchema = z.object({
  fieldCode: z.string().min(1).optional(),
  message: z.string().min(1),
})

export type ValidationError = z.infer<typeof validationErrorSchema>

export const pageElementSchema = z.object({
  handle: elementHandleSchema,
  role: z.string().min(1).optional(),
  name: z.string().min(1).optional(),
  value: z.unknown().optional(),
  states: z.array(z.string().min(1)).optional(),
  fieldBinding: z
    .object({
      fieldCode: z.string().min(1),
      lastWriter: z.enum(['ai', 'user']),
    })
    .optional(),
})

export type PageElement = z.infer<typeof pageElementSchema>

export const pageObservationSchema = z.object({
  page: z.object({
    runtimeId: z.string().min(1),
    documentId: z.string().min(1),
    observationId: z.string().min(1),
    pageRevision: z.number().int().nonnegative(),
    url: z.string().url(),
    title: z.string(),
  }),
  state: z.enum(['ready', 'loading', 'blocked']),
  content: z.string(),
  elements: z.array(pageElementSchema),
  validationErrors: z.array(validationErrorSchema),
})

export type PageObservation = z.infer<typeof pageObservationSchema>

export const pageActionSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('click'), target: elementHandleSchema }),
  z.object({
    type: z.literal('input'),
    target: elementHandleSchema,
    value: z.string(),
  }),
  z.object({
    type: z.literal('select'),
    target: elementHandleSchema,
    value: z.string(),
  }),
  z.object({
    type: z.literal('scroll'),
    direction: z.enum(['up', 'down']),
    amount: z.number().positive(),
  }),
])

export type PageAction = z.infer<typeof pageActionSchema>

export const pageObserveResultSchema = z.discriminatedUnion('status', [
  z.object({
    status: z.literal('succeeded'),
    observation: pageObservationSchema,
  }),
  z.object({
    status: z.literal('failed'),
    message: z.string().min(1),
    observation: z.null(),
  }),
])

export type PageObserveResult = z.infer<typeof pageObserveResultSchema>

const observedActionResultSchema = <
  T extends 'succeeded' | 'failed' | 'stale' | 'blocked',
>(status: T) =>
  z.object({
    status: z.literal(status),
    message: z.string().min(1),
    observation: pageObservationSchema,
  })

export const pageActionResultSchema = z.discriminatedUnion('status', [
  observedActionResultSchema('succeeded'),
  observedActionResultSchema('failed'),
  observedActionResultSchema('stale'),
  observedActionResultSchema('blocked'),
  z.object({
    status: z.literal('uncertain'),
    message: z.string().min(1),
    observation: z.null(),
  }),
])

export type PageActionResult = z.infer<typeof pageActionResultSchema>

const envelopeSchema = z.object({
  protocolVersion: z.literal(1),
  sessionId: z.string().min(1),
  requestId: z.string().min(1),
})

const pageObserveRequestMessageSchema = envelopeSchema.extend({
  type: z.literal('page.observe.request'),
  payload: z.object({}).strict(),
})

const pageObserveResultMessageSchema = envelopeSchema.extend({
  type: z.literal('page.observe.result'),
  payload: z.object({ result: pageObserveResultSchema }),
})

const pageExecuteRequestMessageSchema = envelopeSchema.extend({
  type: z.literal('page.execute.request'),
  payload: z.object({ action: pageActionSchema }),
})

const pageExecuteResultMessageSchema = envelopeSchema.extend({
  type: z.literal('page.execute.result'),
  payload: z.object({ result: pageActionResultSchema }),
})

export const toolRequestMessageSchema = z.discriminatedUnion('type', [
  pageObserveRequestMessageSchema,
  pageExecuteRequestMessageSchema,
])

export type ToolRequestMessage = z.infer<typeof toolRequestMessageSchema>

export const toolResultMessageSchema = z.discriminatedUnion('type', [
  pageObserveResultMessageSchema,
  pageExecuteResultMessageSchema,
])

export type ToolResultMessage = z.infer<typeof toolResultMessageSchema>

export const toolMessageSchema = z.discriminatedUnion('type', [
  pageObserveRequestMessageSchema,
  pageObserveResultMessageSchema,
  pageExecuteRequestMessageSchema,
  pageExecuteResultMessageSchema,
])

export type ToolMessage = z.infer<typeof toolMessageSchema>

export const agentEventSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('task.started'),
    sessionId: z.string().min(1),
  }),
  z.object({
    type: z.literal('tool.request'),
    message: toolRequestMessageSchema,
  }),
  z.object({
    type: z.literal('tool.result'),
    message: toolResultMessageSchema,
  }),
  z.object({
    type: z.literal('task.ready_for_submit'),
    sessionId: z.string().min(1),
  }),
  z.object({
    type: z.literal('task.failed'),
    sessionId: z.string().min(1),
    message: z.string().min(1),
  }),
])

export type AgentEvent = z.infer<typeof agentEventSchema>
