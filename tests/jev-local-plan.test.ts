import { describe, expect, it, vi } from 'vitest'
import type { BaseChatModel } from '@langchain/core/language_models/chat_models'
import { pageObservationSchema } from '../src/shared/page-protocol.js'
import { type LocalPlanExecution, acceptLocalTaskBatch, acceptLocalPlanDecision, localTaskPlanSchema, localPlanTool, localPlanInput, observeLocalPageChange, planLocalTasks, planLocalDecision } from '../src/server/jev-local-plan.js'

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
  it('repairs a thinking response that puts one valid exit in plain JSON content', async () => {
    const invalid = { content: '{"kind":"ready_for_submit","message":"The requested record is ready."}', tool_calls: [] }
    const p = modelWith(invalid, { tool_calls: [{ name: 'finish_task', args: { kind: 'ready_for_submit', message: 'The requested record is ready.' } }] })
    const result = await planLocalDecision({ model: p.model, taskInput: 'Prepare the record', snapshot: snapshot(), current: () => snapshot(), version: 1, thinking: true })
    expect(result).toMatchObject({ kind: 'complete' })
    expect(p.invoke).toHaveBeenCalledTimes(1)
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
    expect(result).toEqual({ kind: 'complete', message: '当前页面已满足本次任务要求。' })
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

it('does not forward caller completion claims as observed facts', () => {
  const current = snapshot()
  const input = localPlanInput('Fill the reference', current, {
    previousBatch: acceptLocalTaskBatch(draft(), current, current, 1),
    results: { localTasksComplete: true }, handoff: { reason: 'All tasks complete' },
  } as any)
  expect(input).not.toHaveProperty('results')
  expect(input).not.toHaveProperty('handoff')
  expect(input.page.elements[1]!.value).toBe('')
  expect(input.previousBatch).toBeDefined()
})
it('projects prior proposals without constraints while preserving original facts, execution and internal batch', () => {
  const current = snapshot(2), before = observation(), after = current.observation
  const previousBatch = acceptLocalTaskBatch(draft(), current, current, 1)
  const userFacts = { prior: { amendment: 'Keep the first record unchanged' },
    question: { question: 'What is the second reference?' }, answer: { value: '012' } }
  const execution = [{ factsVersion: 1, taskId: 'execution', action: { type: 'input', target: before.elements[2]!.handle, value: '012' },
    result: { status: 'succeeded', dispatch: 'sent', effect: 'satisfied', observation: after, message: 'Sent', evidence: [] },
    before, after }] satisfies LocalPlanExecution[]
  const context = { previousBatch, userFacts, execution,
    dispatchFeedback: { taskId: previousBatch.tasks[1]!.id, reason: 'LOW_CONFIDENCE' as const } }
  const original = structuredClone(context)
  const task = 'Set second reference to 012; keep the first record unchanged'
  const input = localPlanInput(task, current, context)
  expect(input.previousBatch).toEqual({ tasks: draft().tasks.map(({ intent, value }) => ({ intent, value })) })
  expect(input.task).toBe(task)
  expect(input.userFacts).toEqual(original.userFacts)
  expect(input.execution).toEqual(localPlanInput(task, current, { execution }).execution)
  expect(input.dispatchFeedback).toEqual({ task: original.previousBatch.tasks[1]!.intent, reason: 'LOW_CONFIDENCE' })
  expect(context).toEqual(original)
  expect(previousBatch.tasks[1]!.constraints).toEqual(['Leave the first record unchanged afterwards'])
})
it('presents receipt success separately from actual readback and the previous values', () => {
  const before = observation(), after = observation(2)
  before.elements[1]!.value = 'old'
  const execution = [{ factsVersion: 1, taskId: 'execution', action: { type: 'input', target: before.elements[1]!.handle, value: 'wanted' },
    result: { status: 'succeeded', dispatch: 'sent', effect: 'satisfied', observation: after, message: 'Sent', evidence: [] },
    before, after }] satisfies LocalPlanExecution[]
  const input = localPlanInput('Fill wanted', { observation: after, factsVersion: 1 }, { execution }) as any
  expect(input.execution[0].receipt).toMatchObject({ status: 'succeeded', effect: 'satisfied' })
  expect(input.execution[0].actionTarget.before.value).toBe('old')
  expect(input.execution[0].actionTarget.after.value).toBe('')
  expect(input.execution[0].action.value).toBe('wanted')
  expect(input.execution[0]).not.toHaveProperty('completed')
})

it('prunes PLAN execution history to decision-value deltas while retaining causal evidence', () => {
  const before = observation(), after = observation(2)
  before.elements[1]!.value = 'old'
  before.elements[2]!.value = 'KEEP-001'
  after.elements[1]!.value = 'wanted'
  after.elements[2]!.value = 'KEEP-001'
  after.elements.splice(0, 1)
  before.content = 'Records\nSave failed: changes were not persisted.'
  after.content = 'Records\nSaved the record: wanted'
  const execution = [{ factsVersion: 1, taskId: 'execution', action: { type: 'input', target: before.elements[1]!.handle, value: 'wanted' },
    result: { status: 'succeeded', dispatch: 'sent', effect: 'satisfied', observation: after, message: 'Sent', evidence: [] },
    before, after }] satisfies LocalPlanExecution[]
  const input = localPlanInput('Fill wanted and save it', { observation: after, factsVersion: 1 }, { execution }) as any
  const record = input.execution[0]
  expect(record).not.toHaveProperty('before')
  expect(record).not.toHaveProperty('after')
  expect(record.observation).toEqual({ before: 'obs-1', after: 'obs-2', sameCurrentDocument: true })
  expect(record.actionTarget).toMatchObject({ before: { target: 'input-1', value: 'old' }, after: { target: 'input-1', value: 'wanted' } })
  expect(record.elements.changed).toEqual([expect.objectContaining({ before: expect.objectContaining({ value: 'old' }), after: expect.objectContaining({ value: 'wanted' }) })])
  expect(record.elements.removed).toEqual([expect.objectContaining({ before: expect.objectContaining({ target: 'section' }), after: null })])
  expect(record.contentDelta).toEqual({ added: ['Saved the record: wanted'], removed: ['Save failed: changes were not persisted.'] })
  expect(JSON.stringify(record.elements.changed)).not.toContain('"name":"Items"')
  expect(JSON.stringify(record)).not.toContain('Records\\n')
  expect(input.page.elements.map((element: { target: string }) => element.target)).toEqual(['input-1', 'input-2'])
})

it('keeps an unknown historical action without inventing an after delta', () => {
  const before = observation(), current = snapshot(3, 2)
  const execution = [{ factsVersion: 1, taskId: 'execution', action: { type: 'input', target: before.elements[1]!.handle, value: 'wanted' },
    result: { status: 'uncertain', observation: null, message: 'Unknown effect' }, before }] satisfies LocalPlanExecution[]
  const record = (localPlanInput('Use current page', current, { execution }) as any).execution[0]
  expect(record.observation).toEqual({ before: 'obs-1', after: null, sameCurrentDocument: false })
  expect(record.actionTarget.before).toMatchObject({ target: 'input-1' })
  expect(record.actionTarget.after).toBeNull()
  expect(record.elements).toEqual({ changed: [], added: [], removed: [] })
  expect(record.contentDelta).toEqual({ added: [], removed: [] })
})

it('marks execution under old facts/documents as historical and omits unlinked action evidence', () => {
  const before = observation(), after = observation(2), current = snapshot(3, 2)
  current.observation.page.documentId = 'new-document'
  const record = { factsVersion: 1, taskId: 'execution', action: { type: 'input', target: before.elements[1]!.handle, value: 'old-request' },
    result: { status: 'uncertain', observation: null, message: 'Unknown effect' }, before, after }
  const input = localPlanInput('New request', current, { execution: [record, { ...record, action: { ...record.action, target: { ...record.action.target, observationId: 'unrelated' } } }] } as any) as any
  expect(input.execution).toHaveLength(1)
  expect(input.execution[0]).toMatchObject({ currentUserFacts: false, observation: { before: 'obs-1', after: 'obs-2', sameCurrentDocument: false } })
  expect(input.task).toBe('New request')
})

it.each(['wrong-document', 'future-receipt', 'before-action'] as const)('does not combine an unrelated %s receipt with a valid current readback', mismatch => {
  const before = observation(2), after = observation(4), receipt = observation(3)
  if (mismatch === 'wrong-document') receipt.page.documentId = 'elsewhere'
  if (mismatch === 'future-receipt') receipt.page.pageRevision = 5
  if (mismatch === 'before-action') receipt.page.pageRevision = 1
  const execution: LocalPlanExecution[] = [{ factsVersion: 1, taskId: 'execution',
    action: { type: 'input', target: before.elements[1]!.handle, value: 'wanted' }, before, after,
    result: { status: 'succeeded', dispatch: 'sent', effect: 'satisfied', message: 'Sent', evidence: [], observation: receipt } }]
  expect(localPlanInput('Fill wanted', { observation: after, factsVersion: 1 }, { execution }).execution).toEqual([])
})

it.each(['before-action', 'after-current'] as const)('omits readback whose observation is %s', mismatch => {
  const before = observation(2), after = observation(mismatch === 'before-action' ? 1 : 4), current = snapshot(3)
  const execution: LocalPlanExecution[] = [{ factsVersion: 1, taskId: 'execution',
    action: { type: 'click', target: before.elements[1]!.handle }, before, after,
    result: { status: 'uncertain', observation: null, message: 'Unknown effect' } }]
  expect(localPlanInput('Open editor', current, { execution }).execution).toEqual([])
})
it('retains a navigation history across documents without treating old user facts as current', () => {
  const before = observation(2), after = observation(1)
  after.page.documentId = 'new-document'
  const execution: LocalPlanExecution[] = [{ factsVersion: 1, taskId: 'execution',
    action: { type: 'click', target: before.elements[1]!.handle }, before, after,
    result: { status: 'succeeded', dispatch: 'sent', effect: 'not-observed', message: 'Clicked', evidence: [], observation: after } }]
  const input = localPlanInput('Changed task', { observation: after, factsVersion: 2 }, { execution })
  expect(input.execution).toHaveLength(1)
  expect(input.execution![0]).toMatchObject({ currentUserFacts: false, observation: { sameCurrentDocument: true } })
})

it('renders completion status without forwarding invented action history', () => {
  const current = snapshot()
  const result = acceptLocalPlanDecision({ name: 'finish_task', args: { kind: 'ready_for_submit', message: 'Nothing was ever changed and Save was never clicked' } }, current, current, 1)
  expect(result).toEqual({ kind: 'complete', message: '当前页面已满足本次任务要求。' })
  expect(() => acceptLocalPlanDecision({ name: 'finish_task', args: { kind: 'ready_for_submit' } }, current, current, 1)).toThrow(/PLAN_INVALID/)
  expect(() => acceptLocalPlanDecision({ name: 'finish_task', args: { kind: 'waiting_user' } }, current, current, 1)).toThrow(/PLAN_INVALID/)
})


it('accepts a valid first PLAN decision without a second semantic-review request', async () => {
  const clean = { tasks: [{ target: 'input-2', intent: 'Set second reference to 012', value: '012' }] }
  const p = modelWith(response(clean))
  const result = await planLocalDecision({ model: p.model, taskInput: 'Set second reference to 012', snapshot: snapshot(), current: () => snapshot(), version: 1 })
  expect(result).toMatchObject({ kind: 'batch', batch: { tasks: [expect.objectContaining(clean.tasks[0])] } })
  expect(p.invoke).toHaveBeenCalledTimes(1)
  const payload = JSON.parse(String(p.invoke.mock.calls[0]![0][1].content))
  expect(payload.task).toBe('Set second reference to 012')
  expect(payload.page.elements[2].value).toBe('')
  expect(payload).not.toHaveProperty('draftForReview')
  expect(p.invoke.mock.calls[0]![1].metadata.localPlanPhase).toBe('plan')
})
it('rejects facts changed during repair instead of dispatching the earlier invalid draft', async () => {
  const p = modelWith(response({ tasks: [{ target: 'missing', intent: 'Set reference' }] }), response(draft()))
  await expect(planLocalDecision({ model: p.model, taskInput: 'Set references', snapshot: snapshot(),
    current: () => p.invoke.mock.calls.length > 1 ? snapshot(1, 2) : snapshot(), version: 1 })).rejects.toThrow(/STALE_PLAN/)
})
it('never falls back to an invalid draft when the single repair remains invalid', async () => {
  const invalid = response({ tasks: [{ target: 'missing', intent: 'Set reference', value: '007' }] })
  const p = modelWith(invalid, invalid)
  await expect(planLocalDecision({ model: p.model, taskInput: 'Set first reference 007', snapshot: snapshot(), current: () => snapshot(), version: 1 })).rejects.toMatchObject({ code: 'PLAN_INVALID' })
  expect(p.invoke).toHaveBeenCalledTimes(2)
  const repair = JSON.parse(String(p.invoke.mock.calls[1]![0][1].content))
  expect(repair.invalidDraft.tasks[0].value).toBe('007')
  expect(repair.validationIssues[0].code).toBe('UNKNOWN_TARGET')
  expect(p.invoke.mock.calls[1]![1].metadata.localPlanPhase).toBe('repair')
})
it('accepts a first-pass global completion when the requested state is already present', async () => {
  const p = modelWith({ tool_calls: [{ name: 'finish_task', args: { kind: 'ready_for_submit', message: 'Current reference is 007' } }] })
  const current = snapshot(); current.observation.elements[1]!.value = '007'
  const result = await planLocalDecision({ model: p.model, taskInput: 'Set first reference 007', snapshot: current, current: () => current, version: 1 })
  expect(result.kind).toBe('complete')
  expect(p.invoke).toHaveBeenCalledTimes(1)
})

it('carries typed Dispatch uncertainty into replanning without a completion assertion', () => {
  const current = snapshot()
  const batch = acceptLocalTaskBatch(draft(), current, current, 1)
  const input = localPlanInput('Set references', current, { previousBatch: batch,
    dispatchFeedback: { taskId: batch.tasks[0]!.id, reason: 'LOW_CONFIDENCE' } } as any)
  expect(input).toHaveProperty('dispatchFeedback', { task: batch.tasks[0]!.intent, reason: 'LOW_CONFIDENCE' })
  expect(JSON.stringify(input)).not.toContain('completed')
})

it('bounds structural repair to two model calls with the same original facts', async () => {
  const invalid = response({ tasks: [{ target: 'missing', intent: 'Set reference' }] })
  const valid = response({ tasks: [draft().tasks[0]] })
  const p = modelWith(invalid, valid)
  const result = await planLocalDecision({ model: p.model, taskInput: 'Set first reference to 007', snapshot: snapshot(), current: () => snapshot(), version: 1 })
  expect(result.kind).toBe('batch')
  expect(p.invoke).toHaveBeenCalledTimes(2)
  for (const call of p.invoke.mock.calls) expect(JSON.parse(String(call[0][1].content)).task).toBe('Set first reference to 007')
})
it('honors cancellation received during repair and never returns the prepared draft', async () => {
  const cancel = new AbortController()
  const p = modelWith()
  p.invoke.mockImplementationOnce(async () => response({ tasks: [{ target: 'missing', intent: 'Set reference' }] }))
  p.invoke.mockImplementationOnce(async () => { cancel.abort(); return response({ tasks: [draft().tasks[0]] }) })
  await expect(planLocalDecision({ model: p.model, taskInput: 'Set first reference to 007', snapshot: snapshot(), current: () => snapshot(), version: 1, signal: cancel.signal })).rejects.toThrow()
  expect(p.invoke).toHaveBeenCalledTimes(2)
})

it('offers observation while an asynchronous page effect is pending without ending for user help', () => {
  const current = snapshot()
  expect(acceptLocalPlanDecision({ name: 'observe_page', args: { reason: 'The page is still processing the requested change' } }, current, current, 1))
    .toEqual({ kind: 'observe', reason: 'The page is still processing the requested change' })
})
it('waits through handle churn and returns changed page facts without deciding completion', async () => {
  vi.useFakeTimers()
  try {
    const before = snapshot(), later = snapshot(3)
    later.observation.content = 'Response received'
    const churned = snapshot(2)
    churned.observation.elements.forEach((element, index) => { element.handle.elementId = `new-handle-${index}` })
    const observe = vi.fn().mockResolvedValueOnce(churned).mockResolvedValueOnce(later)
    const pending = observeLocalPageChange({ before, observe, signal: new AbortController().signal })
    await vi.advanceTimersByTimeAsync(250)
    expect(await pending).toEqual(later)
    expect(observe).toHaveBeenCalledTimes(2)
  } finally { vi.useRealTimers() }
})
it('cancels unchanged-page waiting under the original task signal', async () => {
  const controller = new AbortController()
  const before = snapshot()
  const pending = observeLocalPageChange({ before, observe: async () => before, signal: controller.signal })
  const rejection = expect(pending).rejects.toThrow()
  controller.abort()
  await rejection
})

it('requests explicit constraint arrays from the model while retaining legacy batch parsing', () => {
  const old = { tasks: [draft().tasks[0]] }
  expect(localTaskPlanSchema.safeParse(old).success).toBe(true)
  const schema = localPlanTool.schema
  expect(schema.safeParse(old).success).toBe(false)
  expect(schema.safeParse({ tasks: [{ ...draft().tasks[0], constraints: [] }] }).success).toBe(true)
})

it('describes final field outcomes as value-bearing even when opening precedes input', () => {
  expect(localTaskPlanSchema.shape.tasks.element.shape.value.description).toContain('Keep value even when the first interaction only opens or reveals that surface')
  expect(localPlanTool.description).toContain('requested field/selection/storage outcome carries its exact final content in value')
  const task = localTaskPlanSchema.shape.tasks.element.parse({
    target: 'input-1', intent: 'Set legal entity to Maycur', value: 'Maycur', constraints: [],
  })
  expect(task.value).toBe('Maycur')
})

it('cancels while the observation provider is still pending even if it ignores the signal', async () => {
  const controller = new AbortController()
  const pending = observeLocalPageChange({ before: snapshot(), observe: () => new Promise(() => {}), signal: controller.signal })
  controller.abort()
  expect(await Promise.race([pending.then(() => 'resolved', () => 'cancelled'), new Promise(resolve => setTimeout(() => resolve('still pending'), 20))])).toBe('cancelled')
})


it('does not inject execution-effect correction instructions into initial planning or invalid history', async () => {
  const run = async (execution?: LocalPlanExecution[]) => {
    const p = modelWith(response(draft()))
    const current = snapshot()
    await planLocalDecision({ model: p.model, taskInput: 'Set references', snapshot: current, current: () => current, version: 1, context: { execution } })
    return p.invoke.mock.calls.map(call => String(call[0][0].content))
  }
  const initial = await run()
  const invalid = await run([{ factsVersion: 1, action: { type: 'input', value: '007', target: { ...snapshot().observation.elements[1]!.handle, elementId: 'unobserved' } },
    result: { status: 'succeeded', message: 'attempted' }, before: snapshot().observation, after: snapshot().observation } as LocalPlanExecution])
  expect(invalid).toEqual(initial)
  for (const prompt of initial) expect(prompt).not.toContain('Reconcile the effects of execution')
})

it('provides effect correction instructions through planning and repair when valid execution exists', async () => {
  const invalid = response({ tasks: [{ target: 'missing', intent: 'Set reference' }] })
  const p = modelWith(invalid, response(draft()))
  const current = snapshot()
  const execution = [{ factsVersion: 1, taskId: 'execution', action: { type: 'input', value: '007', target: current.observation.elements[1]!.handle },
    result: { status: 'succeeded', message: 'attempted' }, before: current.observation, after: current.observation }] as LocalPlanExecution[]
  await planLocalDecision({ model: p.model, taskInput: 'Set references', snapshot: current, current: () => current, version: 1, context: { execution } })
  expect(p.invoke).toHaveBeenCalledTimes(2)
  for (const call of p.invoke.mock.calls) expect(String(call[0][0].content)).toContain('Reconcile the effects of execution')
})


it('uses effect-aware tool contracts only for valid execution, without mutating initial tools', async () => {
  const current = snapshot()
  const execution = [{ factsVersion: 1, taskId: 'execution', action: { type: 'input', value: '007', target: current.observation.elements[1]!.handle },
    result: { status: 'succeeded', message: 'attempted' }, before: current.observation, after: current.observation }] as LocalPlanExecution[]
  const run = async (history?: LocalPlanExecution[]) => {
    const p = modelWith(response(draft()))
    await planLocalDecision({ model: p.model, taskInput: 'Set references', snapshot: current, current: () => current, version: 1, context: { execution: history } })
    return p
  }
  const originalDescription = localPlanTool.description
  const recovery = await run(execution)
  for (const call of recovery.bindTools.mock.calls) {
    const tools = call[0] as Array<{ name: string; description: string; schema: unknown }>
    expect(tools.find(t => t.name === 'fill_plan')!.description).toContain('Correction of unintended effects')
    expect(tools.find(t => t.name === 'finish_task')!.description).toContain('Correction of unintended effects')
    expect(tools.find(t => t.name === 'fill_plan')!.schema).toBe(localPlanTool.schema)
  }
  const initial = await run()
  expect((initial.bindTools.mock.calls[0]![0] as unknown[])[0]).toBe(localPlanTool)
  expect(localPlanTool.description).toBe(originalDescription)
  expect(recovery.invoke).toHaveBeenCalledTimes(1)
})

it('repairs observed technical references in semantic text before accepting a batch', async () => {
  const bad = { tasks: [{ target: 'input-2', intent: 'Set the second reference to 012', value: '012', constraints: ['Keep input-1 unchanged'] }] }
  const valid = { tasks: [{ ...bad.tasks[0], constraints: ['Keep the first reference unchanged'] }] }
  const p = modelWith(response(bad), response(valid))
  const decision = await planLocalDecision({ model: p.model, taskInput: 'Set second reference to 012. Keep first reference unchanged.', snapshot: snapshot(), current: () => snapshot(), version: 1 })
  expect(decision.kind).toBe('batch')
  expect(p.invoke).toHaveBeenCalledTimes(2)
  const repair = JSON.parse(String(p.invoke.mock.calls[1]![0][1].content))
  expect(repair.validationIssues).toContainEqual(expect.objectContaining({ code: 'TRANSIENT_REFERENCE', path: 'tasks.0.constraints.0' }))
  expect(repair.invalidDraft.tasks[0].constraints).toEqual(['Keep input-1 unchanged'])
})

it('retains a user-provided literal that happens to equal an observed ID', async () => {
  const value = { tasks: [{ target: 'input-2', intent: 'Set the reference to input-1', value: 'input-1', constraints: [] }] }
  const p = modelWith(response(value))
  const decision = await planLocalDecision({ model: p.model, taskInput: 'Set the reference to input-1', snapshot: snapshot(), current: () => snapshot(), version: 1 })
  expect(decision).toMatchObject({ kind: 'batch', batch: { tasks: [{ value: 'input-1', intent: value.tasks[0]!.intent }] } })
  expect(p.invoke).toHaveBeenCalledTimes(1)
})

it('does not match ID substrings or ordinary observed labels as technical references', async () => {
  const current = snapshot()
  current.observation.elements[0]!.handle.elementId = 'Reference'
  const value = { tasks: [{ target: 'input-2', intent: 'Set Reference to input-12', value: 'input-12', constraints: [] }] }
  const p = modelWith(response(value))
  const decision = await planLocalDecision({ model: p.model, taskInput: 'Set Reference to input-12', snapshot: current, current: () => current, version: 1 })
  expect(decision.kind).toBe('batch')
  expect(p.invoke).toHaveBeenCalledTimes(1)
})

it('repairs transient IDs adjacent to Chinese semantic text', async () => {
  const bad = { tasks: [{ target: 'input-2', intent: '设置第二条记录', value: '012', constraints: ['保持input-1不变'] }] }
  const valid = { tasks: [{ ...bad.tasks[0], constraints: ['保持第一条记录不变'] }] }
  const p = modelWith(response(bad), response(valid))
  await planLocalDecision({ model: p.model, taskInput: '设置第二条记录为012，保持第一条记录不变', snapshot: snapshot(), current: () => snapshot(), version: 1 })
  expect(p.invoke).toHaveBeenCalledTimes(2)
})

it('does not exempt a technical ID because the user supplied a different prefixed literal', async () => {
  const bad = { tasks: [{ target: 'input-2', intent: 'Set second reference to input-10', value: 'input-10', constraints: ['Keep input-1 unchanged'] }] }
  const valid = { tasks: [{ ...bad.tasks[0], constraints: ['Keep first reference unchanged'] }] }
  const p = modelWith(response(bad), response(valid))
  await planLocalDecision({ model: p.model, taskInput: 'Set second reference to input-10. Keep first reference unchanged.', snapshot: snapshot(), current: () => snapshot(), version: 1 })
  expect(p.invoke).toHaveBeenCalledTimes(2)
})

it('retains an unknown historical attempt without inventing a post-action observation', () => {
  const before = observation(), current = snapshot(3, 2)
  const execution: LocalPlanExecution[] = [{ factsVersion: 1, taskId: 'execution',
    action: { type: 'input', target: before.elements[1]!.handle, value: 'wanted' },
    result: { status: 'uncertain', observation: null, message: 'Interrupted receipt' }, before }]
  const input = localPlanInput('Use current page', current, { execution })
  expect(input.execution).toHaveLength(1)
  expect(input.execution![0]).toMatchObject({ factsVersion: 1, currentUserFacts: false, receipt: { status: 'uncertain' } })
  expect(input.execution![0]).not.toHaveProperty('after')
  expect(input.execution![0]).not.toHaveProperty('afterObservation')
})

it('preserves a real receipt readback while exposing that its observation crossed an intervention', () => {
  const before = observation(), after = observation(2)
  after.elements[1]!.value = 'User and SDK effects may overlap'
  const execution: LocalPlanExecution[] = [{ factsVersion: 1, taskId: 'execution',
    action: { type: 'input', target: before.elements[1]!.handle, value: 'wanted' },
    result: { status: 'succeeded', dispatch: 'sent', effect: 'not-observed', evidence: [], observation: after, message: 'Receipt after intervention' },
    before, after, afterEvidence: { source: 'sdk_receipt', factsVersion: 2, interrupted: true } }]
  const input = localPlanInput('Use current page', { observation: after, factsVersion: 2 }, { execution })
  expect(input.execution![0]).toMatchObject({ currentUserFacts: false,
    afterEvidence: { source: 'sdk_receipt', factsVersion: 2, interrupted: true },
    elements: { changed: expect.arrayContaining([expect.objectContaining({ after: expect.objectContaining({ value: 'User and SDK effects may overlap' }) })]) },
  })
})

it('scopes the dispatched missing-value contract to the requested endpoint while retaining unrelated required evidence', async () => {
  const current = snapshot()
  current.observation.elements[1]!.value = '007'
  current.observation.elements[2]!.accessibleName = 'Unrelated approval code'
  current.observation.elements[2]!.state = { required: true }
  const p = modelWith({ tool_calls: [{ name: 'finish_task', args: { kind: 'ready_for_submit', message: 'Requested reference is filled' } }] })
  await planLocalDecision({ model: p.model, taskInput: 'Set the first reference to 007, then stop without saving or submitting.', snapshot: current, current: () => current, version: 1 })
  expect(p.invoke).toHaveBeenCalledTimes(1)
  const [system, user] = p.invoke.mock.calls[0]![0]
  const wire = JSON.parse(String(user.content))
  expect(wire.page.elements[2]).toMatchObject({ name: 'Unrelated approval code', value: '', state: { required: true } })
  // This is the model-facing instruction contract, not a claim that the fake model understood it.
  expect(String(system.content)).not.toContain('a requested or observed-required value')
  expect(String(system.content)).toContain("Before crossing an endpoint that needs that fact")
  expect(String(system.content)).toContain('A no-save edit need not satisfy unrelated save-required fields')
})

it('shares field-role and evidence contracts across initial planning, recovery and structural repair', async () => {
  const current = snapshot()
  for (const recovery of [false, true]) {
    const p = modelWith(response({ tasks: [{ target: 'missing', intent: 'Set reference' }] }), response(draft()))
    const execution = recovery ? [{ factsVersion: 1, action: { type: 'input', value: '007', target: current.observation.elements[1]!.handle }, result: { status: 'succeeded', message: 'attempted' }, before: current.observation, after: current.observation }] as LocalPlanExecution[] : undefined
    await planLocalDecision({ model: p.model, taskInput: 'Set references', snapshot: current, current: () => current, version: 1, context: { execution } })
    expect(p.invoke).toHaveBeenCalledTimes(2)
    for (const call of p.invoke.mock.calls) {
      const system = String(call[0][0].content)
      expect(system).toContain('An achieved target does not create a prohibition on changing it')
      expect(system).toContain('Continuing is not authority to guess or leave requested content blank')
      expect(system).toContain('It does not supply verified facts or permission for unrelated fields')
      expect(system).toContain('do not assign unknown changes to the user or automatic execution without evidence')
      expect(system).toContain('A requested restriction does not prove it was obeyed in the past')
      expect(system).toContain('interpret answer ONLY in relation to its question')
      expect(system).toContain('Carry genuine continuous protection even when satisfied')
    }
    for (const call of p.bindTools.mock.calls) {
      const tools = call[0] as Array<{ name: string; description: string; schema: any }>
      const fill = tools.find(t => t.name === 'fill_plan')!
      expect(fill.schema.shape.tasks.element.shape.constraints.description).toContain('Achieved values and drafting authority are not restrictions')
      const finish = tools.find(t => t.name === 'finish_task')!
      expect(finish.schema.shape.message.description).toContain('Current state, action history and causation are different claims')
    }
  }
})


it('projects matching answers as indivisible question-answer evidence while retaining amendments and prior facts', () => {
  const question = { questionId: 'q1', question: 'Which date?', options: [], allowFreeText: true }
  const answer = { questionId: 'q1', source: 'free_text', value: '2026-10-13' }
  const prior = { question: { ...question, questionId: 'q0', question: 'Which code?' }, answer: { ...answer, questionId: 'q0', value: '007' }, amendment: 'Keep the original endpoint' }
  const facts = { prior, question, answer, humanHandoff: { source: 'user_manual_actions', entries: [] } }
  const input = localPlanInput('Fill the requested fields', snapshot(), { userFacts: facts })
  expect(input.userFacts).toEqual({ prior: { amendment: prior.amendment, answerToQuestion: { question: prior.question, answer: prior.answer } },
    answerToQuestion: { question, answer }, humanHandoff: facts.humanHandoff })
  expect(facts).toEqual({ prior, question, answer, humanHandoff: { source: 'user_manual_actions', entries: [] } })
  const incompatible = { question, answer: { ...answer, questionId: 'expired' } }
  expect(localPlanInput('Fill', snapshot(), { userFacts: incompatible }).userFacts).toEqual(incompatible)
})
