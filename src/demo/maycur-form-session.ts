import { z } from 'zod'
import { runOptionsSchema } from '../shared/protocol.js'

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
  rows: z.array(z.object({
    rowId: z.string().min(1),
    fields: z.array(formValueSchema),
  })),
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
  status: z.enum(['confirmed', 'executing', 'waiting_user', 'ready_for_submit', 'failed']),
})

export type FormSession = z.infer<typeof formSessionSchema>

export const runRequestSchema = z.object({
  session: formSessionSchema,
  options: runOptionsSchema,
}).strict()

export type RunRequest = z.infer<typeof runRequestSchema>
