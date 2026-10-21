import { localPlanPrompt } from './jev-plan-prompts.js'
import type { BaseChatModel } from '@langchain/core/language_models/chat_models'
import { HumanMessage, SystemMessage } from '@langchain/core/messages'
import { tool } from 'langchain'
import { z } from 'zod'
import type { ElementHandle, PageObservation } from '../shared/page-protocol.js'
import { agentDecisionSchema } from '../shared/agent-decision.js'
import type { RuntimeUserQuestion } from './agent.js'

export const localTaskPlanSchema = z.object({
  tasks: z.array(z.object({
    target: z.string().trim().min(1).describe('Element ID from this observation; a control, container or entry anchor, never a guessed future element.'),
    intent: z.string().trim().min(1).describe('One independent, explicit local outcome; may take several UI interactions.'),
    value: z.string().optional().describe('Exact prepared literal to input or match; omit for actions that need no content.'),
    constraints: z.array(z.string().trim().min(1)).optional().describe('Only effective user restrictions relevant to this task.'),
  }).strict()).min(1),
}).strict()
export type LocalTask = z.infer<typeof localTaskPlanSchema>['tasks'][number]
export type LocalPlanSnapshot = { observation: PageObservation; factsVersion: number }
export type LocalTaskBatch = {
  format: 'local-tasks-v1'
  version: number
  factsVersion: number
  observationId: string
  tasks: Array<LocalTask & { id: string; anchor: ElementHandle }>
  provenance: { kind: 'planner-output'; factsVersion: number; observationId: string }
}
export type LocalPlanIssue = { code: string; path: string; message: string }
export class LocalPlanError extends Error {
  constructor(readonly code: 'PLAN_INVALID' | 'STALE_PLAN', readonly issues: LocalPlanIssue[]) {
    super(code)
  }
}
function assertCurrentPlan(requested: LocalPlanSnapshot, current: LocalPlanSnapshot): void {
  const before = requested.observation.page
  const after = current.observation.page
  if (requested.factsVersion !== current.factsVersion || before.documentId !== after.documentId
    || before.observationId !== after.observationId || before.pageRevision !== after.pageRevision) {
    throw new LocalPlanError('STALE_PLAN', [{ code: 'STALE_PLAN', path: '', message: 'User facts or observation changed during planning' }])
  }
}
export function acceptLocalTaskBatch(input: unknown, requested: LocalPlanSnapshot, current: LocalPlanSnapshot, version: number): LocalTaskBatch {
  assertCurrentPlan(requested, current)
  const before = requested.observation.page
  const parsed = localTaskPlanSchema.safeParse(input)
  if (!parsed.success) throw new LocalPlanError('PLAN_INVALID', parsed.error.issues.map(issue => ({
    code: issue.code, path: issue.path.join('.'), message: issue.message,
  })))
  const issues: LocalPlanIssue[] = []
  const tasks = parsed.data.tasks.map((task, index) => {
    const matches = requested.observation.elements.filter(element => element.handle.elementId === task.target)
    const anchor = matches[0]?.handle
    // Observation membership includes same-origin frame documents; preserve the SDK's document ID.
    if (matches.length !== 1 || !anchor || anchor.observationId !== before.observationId || anchor.pageRevision !== before.pageRevision) {
      issues.push({ code: 'UNKNOWN_TARGET', path: `tasks.${index}.target`, message: 'Target must uniquely identify an element in the supplied observation' })
    }
    return { ...task, id: `${version}:${index}`, anchor: { ...anchor! } }
  })
  if (issues.length) throw new LocalPlanError('PLAN_INVALID', issues)
  return { format: 'local-tasks-v1', version, factsVersion: requested.factsVersion,
    observationId: before.observationId, tasks,
    provenance: { kind: 'planner-output', factsVersion: requested.factsVersion, observationId: before.observationId } }

}
export type LocalPlanContext = { userFacts?: unknown; previousBatch?: LocalTaskBatch; results?: unknown; handoff?: unknown }
export function localPlanInput(taskInput: string, requested: LocalPlanSnapshot, context?: LocalPlanContext) {
  const page = requested.observation
  const payload = {
    task: taskInput,
    ...context,
    page: { title: page.page.title, temporalContext: page.page.temporalContext, state: page.state,
      // PLAN reviews the whole request. Static receipts may exist only in SDK-visible text,
      // not in the interactive element list. Dispatch gets its own task-specific projection.
      content: page.content,
      validationErrors: page.validationErrors.map(error => ({ message: error.message })),
      elements: page.elements.map(element => ({
        target: element.handle.elementId, parent: element.parentHandle?.elementId,
        name: element.accessibleName || element.control?.label, role: element.role ?? element.tagName, inputType: element.inputType,
        row: element.rowContext, value: element.control?.value ?? element.value,
        state: element.state, actions: element.availableActions ?? element.affordances?.map(a => a.action),
        choices: element.choices, optionFor: element.optionFor,
      })) },
  }
  return payload
}
type LocalPlanOptions = {
  model: BaseChatModel; taskInput: string; snapshot: LocalPlanSnapshot; current: () => LocalPlanSnapshot
  version: number; thinking?: boolean; signal?: AbortSignal; invokeOptions?: object
  context?: LocalPlanContext
}
export type LocalPlanDecision =
  | { kind: 'batch'; batch: LocalTaskBatch }
  | { kind: 'ask_user'; question: RuntimeUserQuestion }
  | { kind: 'complete' | 'waiting_user'; message: string }

// Batch-only entry is also used by the isolated first-pass PLAN evaluation.
export async function planLocalTasks(options: LocalPlanOptions): Promise<LocalTaskBatch> {
  const result = await invokeLocalPlan(options, false)
  if (result.kind !== 'batch') throw new Error('Batch-only planner returned a control exit')
  return result.batch
}
export function planLocalDecision(options: LocalPlanOptions): Promise<LocalPlanDecision> {
  return invokeLocalPlan(options, true)
}
async function invokeLocalPlan(options: LocalPlanOptions, controlExits: boolean): Promise<LocalPlanDecision> {
  options.signal?.throwIfAborted()
  if (!options.model.bindTools) throw new LocalPlanError('PLAN_INVALID', [{ code: 'TOOLS_UNAVAILABLE', path: '', message: 'Planner requires tool calling' }])
  const requested = structuredClone(options.snapshot)
  const payload = localPlanInput(options.taskInput, requested, options.context)
  let repair: { invalidDraft: unknown; validationIssues: LocalPlanIssue[] } | undefined
  // A malformed response gets one targeted correction; new user facts start a new invocation.
  for (let attempt = 0; attempt < 2; attempt++) {
    const response = await options.model.bindTools(controlExits ? localPlanTools : [localPlanTool], { tool_choice: options.thinking ? 'auto' : controlExits ? 'required' : 'fill_plan' }).invoke([
      new SystemMessage(localPlanPrompt + (controlExits ? localPlanControlPrompt : '') + (repair ? localPlanRepairPrompt : '')),
      new HumanMessage(JSON.stringify({ ...payload, ...repair })),
    ], { ...options.invokeOptions, signal: options.signal })
    options.signal?.throwIfAborted()
    assertCurrentPlan(requested, options.current())
    try {
      if (response.tool_calls?.length !== 1 || (!controlExits && response.tool_calls[0]?.name !== 'fill_plan')) {
        throw new LocalPlanError('PLAN_INVALID', [{ code: 'TOOL_CALL_REQUIRED', path: 'tool_calls', message: controlExits ? 'Return exactly one fill_plan, ask_user or finish_task call' : 'Return exactly one fill_plan call' }])
      }
      return acceptLocalPlanDecision(response.tool_calls[0]!, requested, options.current(), options.version)
    } catch (error) {
      if (!(error instanceof LocalPlanError) || error.code === 'STALE_PLAN' || attempt === 1) throw error
      repair = { invalidDraft: response.tool_calls?.length === 1 ? response.tool_calls[0]!.args : response.tool_calls, validationIssues: error.issues }
    }
  }
  throw new Error('Unreachable planner state')
}


export const localPlanTool = tool(async input => input, {
  name: 'fill_plan',
  description: 'Provide the next batch of explicit local tasks anchored to elements in the current observation. Prepare exact values when needed; the host manages identity and execution state.',
  schema: localTaskPlanSchema,
})

const localQuestionSchema = z.object({
  question: agentDecisionSchema.shape.question.min(1),
  options: agentDecisionSchema.shape.options,
  allowFreeText: z.boolean(),
  target: z.string().trim().min(1).optional().describe('Optional current element ID for anchoring this question.'),
}).strict().superRefine((question, context) => {
  if (!question.options.length && !question.allowFreeText) context.addIssue({ code: 'custom', path: ['options'], message: 'A question must allow an answer' })
  if (new Set(question.options.map(option => option.id)).size !== question.options.length) context.addIssue({ code: 'custom', path: ['options'], message: 'Option IDs must be distinct' })
  if (question.options.filter(option => option.recommended).length > 1) context.addIssue({ code: 'custom', path: ['options'], message: 'At most one recommendation is allowed' })
})
const localFinishSchema = z.object({
  kind: z.enum(['ready_for_submit', 'waiting_user']), message: z.string().trim().min(1).max(500),
}).strict()
const localAskTool = tool(async input => input, {
  name: 'ask_user', description: 'Ask for genuinely required information not supplied or delegated by the user. Options are directly usable answers; use free text for an open question. The host assigns question identity.', schema: localQuestionSchema,
})
const localFinishTool = tool(async input => input, {
  name: 'finish_task', description: 'Finish only after reviewing the original request against current page evidence. Use waiting_user when further progress requires human help. This does not execute or authorize a page action.', schema: localFinishSchema,
})
export const localPlanTools = [localPlanTool, localAskTool, localFinishTool]
export const localPlanRepairPrompt = '\nRepair the supplied draft using validationIssues and the original request. Never drop requirements merely to make the structure valid.'
export const localPlanControlPrompt = '\nChoose exactly one control exit: fill_plan for outstanding local work, ask_user for a required fact missing from both the request and delegated preparation, or finish_task after global review. An empty batch or completion of the previous batch does not prove the original task complete. Review every original outcome and effective restriction using fresh page evidence. Unknown action effects need reconciliation before completion; ready_for_submit means the user-requested endpoint is met, never permission to submit. Questions must cite the actual missing requirement in the question, not speculate about unseen forms. Prefer directly usable answer options when known; allow free text when the answer is open. A user request to prepare a value is not missing authorization.'

export function acceptLocalPlanDecision(call: { name: string; args: unknown }, requested: LocalPlanSnapshot, current: LocalPlanSnapshot, version: number): LocalPlanDecision {
  assertCurrentPlan(requested, current)
  if (call.name === 'fill_plan') return { kind: 'batch', batch: acceptLocalTaskBatch(call.args, requested, current, version) }
  try {
    if (call.name === 'ask_user') {
      const { target, ...question } = localQuestionSchema.parse(call.args)
      const matches = target === undefined ? [] : requested.observation.elements.filter(element => element.handle.elementId === target)
      if (target !== undefined && (matches.length !== 1 || matches[0]!.handle.observationId !== requested.observation.page.observationId
        || matches[0]!.handle.pageRevision !== requested.observation.page.pageRevision)) {
        throw new LocalPlanError('PLAN_INVALID', [{ code: 'UNKNOWN_TARGET', path: 'target', message: 'Question anchor must be a current observed element' }])
      }
      return { kind: 'ask_user', question: { ...question, questionId: `local-plan:${version}:question`, ...(target === undefined ? {} : { target: { ...matches[0]!.handle } }) } }
    }
    if (call.name === 'finish_task') {
      const result = localFinishSchema.parse(call.args)
      return { kind: result.kind === 'ready_for_submit' ? 'complete' : 'waiting_user', message: result.message }
    }
  } catch (error) {
    if (error instanceof z.ZodError) throw new LocalPlanError('PLAN_INVALID', error.issues.map(issue => ({ code: issue.code, path: issue.path.join('.'), message: issue.message })))
    throw error
  }
  throw new LocalPlanError('PLAN_INVALID', [{ code: 'UNKNOWN_TOOL', path: 'name', message: 'Choose fill_plan, ask_user or finish_task' }])
}
