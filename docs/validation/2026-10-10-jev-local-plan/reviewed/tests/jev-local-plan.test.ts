import { describe, expect, it, vi } from 'vitest'
import type { BaseChatModel } from '@langchain/core/language_models/chat_models'
import { pageObservationSchema } from '../src/shared/page-protocol.js'
import { acceptLocalTaskBatch, acceptLocalPlanDecision, localTaskPlanSchema, localPlanInput, planLocalTasks, planLocalDecision } from '../src/server/jev-local-plan.js'

const observation = (revision = 1) => pageObservationSchema.parse({
  page: { runtimeId: 'r', documentId: 'doc', observationId: `obs-${revision}`, pageRevision: revision, url: 'https://example.test', title: 'Records' },
  state: 'ready', content: 'Records', validationErrors: [],
  elements: [
    { handle: { documentId: 'doc', observationId: `obs-${revision}`, pageRevision: revision, elementId: 'section' }, tagName: 'section', availableActions: [], accessibleName: 'Items' },
    { handle: { documentId: 'doc', observationId: `obs-${revision}`, pageRevision: revision, elementId: 'input-1' }, tagName: 'input', availableActions: ['input'], value: '', accessibleName: 'Reference' },
    { handle: { documentId: 'doc', observationId: `obs-${revision}`, pageRevision: revision, elementId: 'input-2' }, tagName: 'input', availableActions: ['input'], value: '', accessibleName: 'Reference' },
  ],
})
const snapshot = (revision = 1, factsVersion = 1) => ({ observation: observation(revision), factsVersion })
const draft = () => ({ tasks: [
  { target: 'input-1', intent: 'Set the first reference to 007', value: '007' },
  { target: 'input-2', intent: 'Set the second reference to 012', value: '012', constraints: ['Leave the first record unchanged afterwards'] },
] })

describe('current-observation local task contract', () => {
  it('preserves a current same-origin iframe handle for task and question anchors', () => {
    const current = snapshot()
    current.observation.elements[1]!.handle.documentId = 'doc:frame-a'
    const batch = acceptLocalTaskBatch({ tasks: [draft().tasks[0]] }, current, current, 1)
    expect(batch.tasks[0]!.anchor.documentId).toBe('doc:frame-a')
    const question = acceptLocalPlanDecision({ name: 'ask_user', args: { question: 'Which reference?', options: [], allowFreeText: true, target: 'input-1' } }, current, current, 1)
    expect(question).toMatchObject({ kind: 'ask_user', question: { target: { documentId: 'doc:frame-a' } } })
    current.observation.elements[1]!.handle.observationId = 'older-observation'
    expect(() => acceptLocalTaskBatch({ tasks: [draft().tasks[0]] }, current, current, 1)).toThrow(/PLAN_INVALID/)
  })
  it('binds each exact value to its own observed anchor with host-owned identity', () => {
    const batch = acceptLocalTaskBatch(draft(), snapshot(), snapshot(), 4)
    expect(batch.version).toBe(4)
    expect(batch.tasks.map(t => [t.target, t.value])).toEqual([['input-1', '007'], ['input-2', '012']])
    expect(new Set(batch.tasks.map(t => t.id)).size).toBe(2)
    expect(batch.tasks[0]!.anchor).toEqual({ documentId: 'doc', observationId: 'obs-1', pageRevision: 1, elementId: 'input-1' })
    expect(batch.provenance).toEqual({ kind: 'planner-output', factsVersion: 1, observationId: 'obs-1' })
  })
  it('accepts an observed structural anchor with no value without guessing one from intent', () => {
    const batch = acceptLocalTaskBatch({ tasks: [{ target: 'section', intent: 'Inspect the 12 records' }] }, snapshot(), snapshot(), 1)
    expect(batch.tasks[0]!.value).toBeUndefined()
  })
  it.each([
    ['unknown target', { tasks: [{ target: 'missing', intent: 'Open details' }] }],
    ['empty intent', { tasks: [{ target: 'input-1', intent: '   ' }] }],
    ['model-owned version', { ...draft(), version: 1 }],
    ['model-owned identity', { tasks: [{ ...draft().tasks[0], id: 'made-up' }] }],
    ['empty batch', { tasks: [] }],
  ])('rejects %s before any execution', (_name, input) => {
    expect(() => acceptLocalTaskBatch(input, snapshot(), snapshot(), 1)).toThrow()
  })
  it.each([snapshot(2), snapshot(1, 2)])('rejects a response against changed page or user facts', current => {
    expect(() => acceptLocalTaskBatch(draft(), snapshot(), current, 1)).toThrow(/STALE_PLAN/)
  })
  it('does not normalize the literal value or silently accept the old reference graph', () => {
    const parsed = localTaskPlanSchema.parse({ tasks: [{ target: 'input-1', intent: 'Enter literal spacing', value: '  007  ' }] })
    expect(parsed.tasks[0]!.value).toBe('  007  ')
    expect(localTaskPlanSchema.safeParse({ version: 1, goals: [], values: [], gaps: [], coverage: [] }).success).toBe(false)
  })
})

function modelWith(...responses: unknown[]) {
  const invoke = vi.fn()
  responses.forEach(response => invoke.mockResolvedValueOnce(response))
  const bindTools = vi.fn((_tools: unknown, _options: unknown) => ({ invoke }))
  return { model: { bindTools } as unknown as BaseChatModel, invoke, bindTools }
}
const response = (args: unknown) => ({ tool_calls: [{ name: 'fill_plan', args }] })

describe('local PLAN invocation and repair boundary', () => {
  it('repairs an unknown target with the original request and precise issue, then accepts a fresh batch', async () => {
    const p = modelWith(response({ tasks: [{ target: 'ghost', intent: 'Set first reference to 007', value: '007' }] }), response(draft()))
    const batch = await planLocalTasks({ model: p.model, taskInput: 'First reference 007, second 012', snapshot: snapshot(), current: () => snapshot(), version: 1 })
    expect(batch.tasks.map(t => t.value)).toEqual(['007', '012'])
    const payload = JSON.parse(String(p.invoke.mock.calls[1]![0][1].content))
    expect(payload.task).toBe('First reference 007, second 012')
    expect(payload.validationIssues).toContainEqual(expect.objectContaining({ code: 'UNKNOWN_TARGET', path: 'tasks.0.target' }))
    expect(payload.invalidDraft.tasks[0].value).toBe('007')
    expect(payload.page.elements.map((e: { target: string }) => e.target)).toContain('section')
  })
  it('does not accept a late planner response after a user amendment', async () => {
    const p = modelWith(response(draft()))
    await expect(planLocalTasks({ model: p.model, taskInput: 'Set references', snapshot: snapshot(), current: () => snapshot(1, 2), version: 1 })).rejects.toThrow(/STALE_PLAN/)
    expect(p.invoke).toHaveBeenCalledTimes(1)
  })
  it('returns repeat-invalid output as a typed failure without infinite repair or dropping tasks', async () => {
    const invalid = { tasks: [{ target: 'unknown', intent: 'Keep this requirement' }] }
    const p = modelWith(response(invalid), response(invalid))
    await expect(planLocalTasks({ model: p.model, taskInput: 'Keep this requirement', snapshot: snapshot(), current: () => snapshot(), version: 1 })).rejects.toMatchObject({ code: 'PLAN_INVALID' })
    expect(p.invoke).toHaveBeenCalledTimes(2)
  })
  it('does not treat provider failure as an invalid plan or call content repair', async () => {
    const p = modelWith()
    const error = new Error('network unavailable')
    p.invoke.mockRejectedValue(error)
    await expect(planLocalTasks({ model: p.model, taskInput: 'Set references', snapshot: snapshot(), current: () => snapshot(), version: 1 })).rejects.toBe(error)
    expect(p.invoke).toHaveBeenCalledTimes(1)
  })
  it('keeps thinking-compatible tool choice and rejects multiple exits', async () => {
    const p = modelWith({ tool_calls: [{ name: 'fill_plan', args: draft() }, { name: 'finish_task', args: {} }] }, response(draft()))
    await planLocalTasks({ model: p.model, thinking: true, taskInput: 'Set references', snapshot: snapshot(), current: () => snapshot(), version: 1 })
    expect(p.bindTools.mock.calls[0]![1]).toEqual({ tool_choice: 'auto' })
    expect(JSON.parse(String(p.invoke.mock.calls[1]![0][1].content)).validationIssues[0].code).toBe('TOOL_CALL_REQUIRED')
  })
})

it('does not issue repair against stale facts even when the old model response is malformed', async () => {
  const p = modelWith({ tool_calls: [] }, response(draft()))
  await expect(planLocalTasks({ model: p.model, taskInput: 'Set references', snapshot: snapshot(), current: () => snapshot(1, 2), version: 1 })).rejects.toThrow(/STALE_PLAN/)
  expect(p.invoke).toHaveBeenCalledTimes(1)
})

it('rejects ambiguous observed IDs rather than choosing the first field', () => {
  const input = snapshot()
  input.observation.elements.push({ ...input.observation.elements[1]! })
  expect(() => acceptLocalTaskBatch(draft(), input, input, 1)).toThrow(/PLAN_INVALID/)
})

describe('dedicated PLAN control exits', () => {
  it('distinguishes opposite static result evidence even when the interactive controls are identical', () => {
    const saved = snapshot()
    const unsaved = snapshot()
    saved.observation.content = 'Record saved successfully'
    unsaved.observation.content = 'Record has not been saved'
    const a = localPlanInput('Save the record', saved)
    const b = localPlanInput('Save the record', unsaved)
    expect(a.page).not.toEqual(b.page)
    expect(JSON.stringify(a)).toContain('Record saved successfully')
    expect(JSON.stringify(b)).toContain('Record has not been saved')
  })
  it('keeps an observed control label when no accessible name was returned', () => {
    const page = snapshot()
    delete page.observation.elements[1]!.accessibleName
    page.observation.elements[1]!.control = { id: 'field-reference', label: 'Reference' }
    expect(localPlanInput('Fill the reference', page).page.elements[1]!.name).toBe('Reference')
  })
  it('retains loading and validation evidence needed to avoid false global completion', () => {
    const page = snapshot()
    page.observation.state = 'loading'
    page.observation.validationErrors = [{ message: 'Reference has not been accepted' }]
    const input = localPlanInput('Set reference', page)
    expect(input.page).toMatchObject({ state: 'loading', validationErrors: [{ message: 'Reference has not been accepted' }] })
  })
  it('accepts a real question using host identity and a current target handle', async () => {
    const p = modelWith({ tool_calls: [{ name: 'ask_user', args: {
      question: 'Which reference should be used?', options: [{ id: 'keep', label: 'Keep the current reference' }],
      allowFreeText: true, target: 'input-1',
    } }] })
    const result = await planLocalDecision({ model: p.model, taskInput: 'Set the reference', snapshot: snapshot(), current: () => snapshot(), version: 5 })
    expect(result).toEqual({ kind: 'ask_user', question: {
      questionId: 'local-plan:5:question', question: 'Which reference should be used?',
      options: [{ id: 'keep', label: 'Keep the current reference' }], allowFreeText: true,
      target: observation().elements[1]!.handle,
    } })
    expect(p.bindTools.mock.calls[0]![1]).toEqual({ tool_choice: 'required' })
  })
  it('returns a fresh global review exit without pretending an empty batch is completion', async () => {
    const p = modelWith(response({ tasks: [] }), { tool_calls: [{ name: 'finish_task', args: { kind: 'ready_for_submit', message: 'The requested fields match the current readback.' } }] })
    const result = await planLocalDecision({ model: p.model, taskInput: 'Fill reference', snapshot: snapshot(), current: () => snapshot(), version: 2 })
    expect(result).toEqual({ kind: 'complete', message: 'The requested fields match the current readback.' })
    expect(p.invoke).toHaveBeenCalledTimes(2)
  })
  it('does not accept a stale completion or repair it against an older request', async () => {
    const p = modelWith({ tool_calls: [{ name: 'finish_task', args: { kind: 'ready_for_submit', message: 'Done' } }] })
    await expect(planLocalDecision({ model: p.model, taskInput: 'Fill reference', snapshot: snapshot(), current: () => snapshot(1, 2), version: 2 })).rejects.toThrow(/STALE_PLAN/)
    expect(p.invoke).toHaveBeenCalledTimes(1)
  })
  it('repairs an unanswerable question and preserves the original requirement', async () => {
    const p = modelWith({ tool_calls: [{ name: 'ask_user', args: { question: 'Choose a reference', options: [], allowFreeText: false } }] }, response(draft()))
    const result = await planLocalDecision({ model: p.model, taskInput: 'First 007, second 012', snapshot: snapshot(), current: () => snapshot(), version: 2 })
    expect(result.kind).toBe('batch')
    expect(JSON.parse(String(p.invoke.mock.calls[1]![0][1].content)).task).toBe('First 007, second 012')
  })
})
