import { z } from 'zod'
import {
  elementHandleSchema,
  pageActionResultSchema,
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
  'waiting_user',
  'ready_for_submit',
  'failed',
])

const requiredValueSchema = z.unknown().refine((value) => value !== undefined)

const toolRequestCommandSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('page.observe.request'),
    payload: z.object({}).strict(),
  }).strict(),
  z.object({
    type: z.literal('page.execute.request'),
    payload: z.object({ action: pageActionSchema }).strict(),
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
])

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
    mode: z.literal('agent'),
    taskInput: z.string().trim().min(1).max(2000),
    model: z.enum(['deepseek-v4-pro', 'deepseek-v4-flash']),
    thinking: z.boolean(),
  }),
  baseMessageSchema.extend({
    type: z.literal('run.start'),
    mode: z.literal('scripted'),
    runRef: z.string().min(1),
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
] as const

export const sdkToCoreMessageSchema = z.union(sdkToCoreMessageVariants)
export const coreToSdkMessageSchema = z.discriminatedUnion('type', coreToSdkMessageVariants)
export const runtimeMessageSchema = z.union([
  ...sdkToCoreMessageVariants,
  ...coreToSdkMessageVariants,
])

export type RuntimeMessage = z.infer<typeof runtimeMessageSchema>
