import { expect, it, vi } from 'vitest'
import { pageObservationSchema } from '../src/shared/page-protocol.js'
import { acceptLocalTaskBatch } from '../src/server/jev-local-plan.js'
import { decideLocalTool } from '../src/server/jev-local-dispatch.js'
import type { JevRequest } from '../src/server/jev-client.js'

function setup(value: string | undefined = '007') {
  const observation = pageObservationSchema.parse({
    page: { runtimeId: 'r', documentId: 'd', observationId: 'o', pageRevision: 1, url: 'https://example.test', title: 'Items' },
    state: 'ready', content: 'Items', validationErrors: [], elements: [
      { handle: { documentId: 'd', observationId: 'o', pageRevision: 1, elementId: 'first' }, tagName: 'input', availableActions: ['input'], accessibleName: 'Reference', rowContext: 'First record', value: '' },
      { handle: { documentId: 'd', observationId: 'o', pageRevision: 1, elementId: 'second' }, tagName: 'input', availableActions: ['input'], accessibleName: 'Reference', rowContext: 'Second record', value: '' },
    ],
  })
  const snapshot = { observation, factsVersion: 1, batchVersion: 1 }
  const batch = acceptLocalTaskBatch({ tasks: [{ target: 'second', intent: 'Set the second reference', ...(value === undefined ? {} : { value }), constraints: ['Keep the first record unchanged'] }] }, snapshot, snapshot, 1)
  return { batch, taskId: batch.tasks[0]!.id, snapshot, current: () => snapshot }
}
export function choose(request: JevRequest, key: string, probability = .99) {
  const [questionId, question] = Object.entries(request.questions)[0]!
  const keys = Object.keys(question.criteria!)
  if (question.type === 'noul') return { model: 'test', answers: { [questionId]: { type: 'noul', noul: key === 'true' ? probability : 1 - probability } }, usage: { input_tokens: 1, output_tokens: 1 } }
  return { model: 'test', answers: { [questionId]: { type: 'choice', choice: key, confidence: probability,
    probabilities: Object.fromEntries(keys.map(k => [k, k === key ? probability : (1 - probability) / (keys.length - 1)])) } }, usage: { input_tokens: 1, output_tokens: 1 } }
}
it('limits action candidates to the selected local object', async () => {
  const input = setup()
  const page = input.snapshot.observation
  const outside = structuredClone(page.elements[1]!)
  outside.handle = { ...outside.handle, elementId: 'outside' }
  outside.parentHandle = page.elements[0]!.handle
  page.elements.push(outside)
  const evaluate = vi.fn(async (request: JevRequest) => choose(request, request.questions.tool ? 'execute_action' : 'true'))
  expect(await decideLocalTool({ ...input, evaluate })).toMatchObject({ kind: 'action', action: { target: { elementId: 'second' } } })
  const firstRequest = evaluate.mock.calls[0]![0] as JevRequest
  const nodes = (firstRequest.state as { page: { nodes: unknown[] } }).page.nodes
  expect(JSON.stringify(nodes)).not.toContain('n3')
})
it('compacts an oversized ancestor name while preserving localizable structure', async () => {
  const input = setup()
  const page = input.snapshot.observation
  page.elements.unshift({
    handle: { documentId: 'd', observationId: 'o', pageRevision: 1, elementId: 'root' },
    tagName: 'div', role: 'div', accessibleName: `Record ${Array.from({ length: 3000 }, (_, i) => `field-${i}`).join(' ')}`,
    availableActions: ['focus'],
  })
  page.elements[1]!.parentHandle = page.elements[0]!.handle
  page.elements[2]!.parentHandle = page.elements[0]!.handle
  const requests: JevRequest[] = []
  const evaluate = vi.fn(async (request: JevRequest) => {
    requests.push(request)
    return choose(request, 'observe_local')
  })
  await decideLocalTool({ ...input, evaluate })
  const wire = JSON.stringify(requests[0])
  expect(wire).not.toContain('field-2999')
  expect(wire).toContain('[oversized accessible name: ')
  expect(wire).toContain('"nameLength":')
  const nodes = (requests[0]!.state as { page: { nodes: unknown[] } }).page.nodes
  expect(nodes[0]).toMatchObject({ role: 'div', actions: ['focus'] })
})
it('marks whether the local task requires prepared content without inventing a value', async () => {
  const requests: JevRequest[] = []
  const evaluate = vi.fn(async (request: JevRequest) => {
    requests.push(request)
    return choose(request, 'return_plan')
  })
  const withoutValue = setup(undefined)
  delete withoutValue.batch.tasks[0]!.value
  withoutValue.batch.tasks[0]!.intent = 'Open the record'
  await decideLocalTool({ ...withoutValue, evaluate })
  await decideLocalTool({ ...setup('007'), evaluate })
  const tasks = requests.map(request => (request.state as { task: Record<string, unknown> }).task)
  expect(tasks[0]).not.toHaveProperty('value')
  expect(tasks[0]!.valueRequired).toBe(false)
  expect(tasks[1]!.value).toBe('007')
  expect(tasks[1]!.valueRequired).toBe(true)
})
it('asks executability for the grounded value action instead of a candidate lottery', async () => {
  const input = setup()
  const page = input.snapshot.observation
  page.elements.push({ handle: { ...page.elements[1]!.handle, elementId: 'nearby' }, tagName: 'input', accessibleName: 'Nearby', availableActions: ['input'] })
  const evaluate = vi.fn(async (request: JevRequest) => choose(request, request.questions.tool ? 'execute_action' : 'true'))
  await decideLocalTool({ ...input, evaluate })
  const argumentRequest = evaluate.mock.calls[1]![0] as JevRequest
  expect(argumentRequest.questions.arguments!.type).toBe('noul')
  expect(JSON.stringify(argumentRequest.questions.arguments!.criteria)).not.toContain('Nearby')
})
it('keeps a directly actionable anchor out of same-object alternatives', async () => {
  const input = setup()
  const page = input.snapshot.observation
  page.elements.push({ handle: { ...page.elements[1]!.handle, elementId: 'nearby' }, tagName: 'input', accessibleName: 'Nearby', availableActions: ['input'] })
  const evaluate = vi.fn(async (request: JevRequest) => choose(request, request.questions.tool ? 'execute_action' : 'true'))
  await decideLocalTool({ ...input, evaluate })
  const argumentRequest = evaluate.mock.calls[1]![0] as JevRequest
  expect(Object.keys(argumentRequest.questions.arguments!.criteria!)).toEqual(['action', 'true', 'false'])
  expect(JSON.stringify(argumentRequest.questions.arguments!.criteria)).not.toContain('Nearby')
})
it('executes the value action when JEV marks it executable', async () => {
  const evaluate = vi.fn(async (request: JevRequest) => choose(request, request.questions.tool ? 'execute_action' : 'true'))
  expect(await decideLocalTool({ ...setup(), evaluate })).toMatchObject({ kind: 'action', action: { type: 'input', value: '007', target: { elementId: 'second' } } })
  expect(evaluate).toHaveBeenCalledTimes(2)
})
it('returns the value action to PLAN when JEV marks it incompatible', async () => {
  const input = setup()
  input.snapshot.observation.elements[1]!.availableActions = ['click', 'input', 'focus']
  const requests: JevRequest[] = []
  const evaluate = vi.fn(async (request: JevRequest) => {
    requests.push(request)
    return choose(request, request.questions.tool ? 'execute_action' : 'false')
  })
  expect(await decideLocalTool({ ...input, evaluate })).toMatchObject({ kind: 'tool', tool: 'return_plan', reason: 'PARAMETERS_DECLINED' })
  expect(requests[1]!.questions.arguments!.type).toBe('noul')
})
it('carries the observed anchor value beside the prepared value', async () => {
  const input = setup('007')
  input.snapshot.observation.elements[1]!.value = 'old-value'
  const requests: JevRequest[] = []
  const evaluate = vi.fn(async (request: JevRequest) => {
    requests.push(request)
    return choose(request, 'return_plan')
  })
  await decideLocalTool({ ...input, evaluate })
  expect(requests[0]!.state).toMatchObject({ task: { anchorValue: 'old-value', value: '007' } })
})
it('keeps unrelated click and focus out of a prepared-value action question', async () => {
  const input = setup('007')
  const requests: JevRequest[] = []
  const evaluate = vi.fn(async (request: JevRequest) => {
    requests.push(request)
    return choose(request, request.questions.tool ? 'execute_action' : 'true')
  })
  await decideLocalTool({ ...input, evaluate })
  expect(requests[1]!.questions.arguments!.type).toBe('noul')
  expect(JSON.stringify(requests[1]!.questions.arguments!.criteria)).not.toContain('"type":"click"')
  expect(JSON.stringify(requests[1]!.questions.arguments!.criteria)).not.toContain('"type":"focus"')
})
it('builds only the select option that exactly matches the prepared value', async () => {
  const input = setup('opaque-b')
  const anchor = input.snapshot.observation.elements[1]!
  anchor.tagName = 'select'
  anchor.value = 'opaque-current'
  anchor.availableActions = ['select']
  anchor.affordances = [{ action: 'select', source: 'native', evidence: [{ kind: 'native-element' }] }]
  anchor.control = { id: 'type-control', label: 'Type', value: 'opaque-current' }
  input.batch = acceptLocalTaskBatch({ tasks: [{ target: 'second', intent: 'Set the second reference', value: 'opaque-b', constraints: ['Keep the first record unchanged'] }] }, input.snapshot, input.snapshot, 1)
  input.taskId = input.batch.tasks[0]!.id
  anchor.choices = [
    { text: 'Current', value: 'opaque-current', disabled: false },
    { text: 'Blue', value: 'opaque-b', disabled: false },
    { text: 'Disabled Blue', value: 'Blue', disabled: true },
  ]
  const evaluate = vi.fn(async (request: JevRequest) => choose(request, request.questions.tool ? 'execute_action' : 'true'))
  const decision = await decideLocalTool({ ...input, evaluate })
  expect(decision).toMatchObject({ kind: 'action', action: { type: 'select', value: 'opaque-b', target: { elementId: 'second' } } })
  const argumentRequest = evaluate.mock.calls[1]![0] as JevRequest
  expect(JSON.parse(argumentRequest.questions.arguments!.criteria!.action!)).toMatchObject({ type: 'select', value: 'opaque-b', target: 'n0' })
  expect(argumentRequest.questions.arguments!.criteria!.action).not.toContain('opaque-current')
  expect(argumentRequest.questions.arguments!.criteria!.action).not.toContain('opaque-b2')
})
it('uses a click as the first step for a value task on a read-only composite control', async () => {
  const input = setup('Blue')
  const anchor = input.snapshot.observation.elements[1]!
  anchor.tagName = 'input'; anchor.role = 'combobox'; anchor.state = { disabled: false, readOnly: true, expanded: false, required: false }
  anchor.affordances = [
    { action: 'click', source: 'legacy', evidence: [{ kind: 'legacy-available-action' }] },
    { action: 'focus', source: 'legacy', evidence: [{ kind: 'legacy-available-action' }] },
  ]
  delete anchor.availableActions
  const evaluate = vi.fn(async (request: JevRequest) => choose(request, request.questions.tool ? 'execute_action' : 'true'))
  expect(await decideLocalTool({ ...input, evaluate })).toMatchObject({ kind: 'action', action: { type: 'click', target: { elementId: 'second' } } })
  expect(evaluate).toHaveBeenCalledTimes(2)
  const argumentRequest = evaluate.mock.calls[1]![0] as JevRequest
  expect(argumentRequest.questions.arguments!.type).toBe('noul')
  expect(JSON.parse(argumentRequest.questions.arguments!.criteria!.action!)).toMatchObject({ type: 'click', target: 'n0' })
  expect(argumentRequest.state).toMatchObject({ task: { value: 'Blue' }, page: { anchor: 'n0' } })
})
it('uses a click first when the select has no enabled exact-value option', async () => {
  const input = setup('Blue')
  const anchor = input.snapshot.observation.elements[1]!
  anchor.tagName = 'select'
  anchor.value = 'opaque-current'
  anchor.availableActions = ['click', 'select', 'focus']
  anchor.affordances = [
    { action: 'click', source: 'legacy', evidence: [{ kind: 'legacy-available-action' }] },
    { action: 'select', source: 'legacy', evidence: [{ kind: 'legacy-available-action' }] },
    { action: 'focus', source: 'legacy', evidence: [{ kind: 'legacy-available-action' }] },
  ]
  anchor.choices = [{ text: 'Blue', value: 'Blue', disabled: true }]
  const evaluate = vi.fn(async (request: JevRequest) => choose(request, request.questions.tool ? 'execute_action' : 'true'))
  expect(await decideLocalTool({ ...input, evaluate })).toMatchObject({ kind: 'action', action: { type: 'click', target: { elementId: 'second' } } })
  expect(evaluate).toHaveBeenCalledTimes(2)
})
it('returns to PLAN when an exact-value select is disabled and the anchor cannot open it', async () => {
  const input = setup('Blue')
  const anchor = input.snapshot.observation.elements[1]!
  anchor.tagName = 'select'
  anchor.value = 'opaque-current'
  anchor.availableActions = ['select', 'focus']
  anchor.affordances = [
    { action: 'select', source: 'legacy', evidence: [{ kind: 'legacy-available-action' }] },
    { action: 'focus', source: 'legacy', evidence: [{ kind: 'legacy-available-action' }] },
  ]
  anchor.choices = [{ text: 'Blue', value: 'Blue', disabled: true }]
  const evaluate = vi.fn(async (request: JevRequest) => choose(request, request.questions.tool ? 'execute_action' : 'true'))
  expect(await decideLocalTool({ ...input, evaluate })).toMatchObject({ kind: 'tool', tool: 'return_plan', reason: 'NO_SUPPORTED_ARGUMENTS', stage: 'tool_arguments' })
  expect(evaluate).toHaveBeenCalledTimes(1)
})
it('uses a click anchor alias for an action-only task without inventing content', async () => {
  const input = setup(undefined)
  const page = input.snapshot.observation
  const anchor = page.elements[1]!
  anchor.tagName = 'button'
  anchor.affordances = [
    { action: 'click', source: 'legacy', evidence: [{ kind: 'legacy-available-action' }] },
    { action: 'focus', source: 'legacy', evidence: [{ kind: 'legacy-available-action' }] },
  ]
  delete anchor.availableActions
  delete anchor.accessibleName
  delete input.batch.tasks[0]!.value
  const evaluate = vi.fn(async (request: JevRequest) => {
    if (request.questions.tool) return choose(request, 'execute_action')
    const click = Object.entries(request.questions.arguments!.criteria!).find(([, value]) => String(value).includes('"type":"click"'))!
    return choose(request, click[0])
  })
  expect(await decideLocalTool({ ...input, evaluate })).toMatchObject({ kind: 'action', action: { type: 'click', target: { elementId: 'second' } } })
})
it('chooses a tool before building action arguments and preserves exact value and target', async () => {
  const requests: JevRequest[] = []
  const input = setup()
  const evaluate = vi.fn(async (r: JevRequest) => {
    requests.push(r)
    if (requests.length === 1) {
      expect(Object.keys(r.questions)).toEqual(['tool'])
      expect(Object.keys(r.questions.tool!.criteria!)).toEqual(['observe_local', 'compare_candidates', 'execute_action', 'verify_result', 'return_plan'])
      expect(JSON.stringify(r)).not.toContain('"arguments"')
      return choose(r, 'execute_action')
    }
    expect(Object.keys(r.questions)).toEqual(['arguments'])
    expect(r.questions.arguments!.type).toBe('noul')
    return choose(r, 'true')
  })
  const result = await decideLocalTool({ ...input, evaluate })
  expect(result).toMatchObject({ kind: 'action', tool: 'execute_action', action: { type: 'input', value: '007', target: { elementId: 'second' } } })
  expect(requests).toHaveLength(2)
})
it.each(['observe_local', 'return_plan'] as const)('does not build or query action arguments when %s was selected', async tool => {
  const evaluate = vi.fn(async (r: JevRequest) => choose(r, tool))
  expect(await decideLocalTool({ ...setup(), evaluate })).toMatchObject({ kind: 'tool', tool })
  expect(evaluate).toHaveBeenCalledTimes(1)
})
it('runs independent Noul result propositions only after verification is selected', async () => {
  const input = setup()
  const stages: unknown[] = []
  const evaluate = vi.fn(async (r: JevRequest, _signal?: AbortSignal, metadata?: unknown) => {
    stages.push(metadata)
    if (r.questions.tool) return choose(r, 'verify_result')
    expect(Object.values(r.questions).every(q => q.type === 'noul')).toBe(true)
    expect(r.questions.arguments).toBeUndefined()
    return { model: 'bocha-jev-v1', usage: { input_tokens: 2, output_tokens: 0 }, answers: {
      satisfied: { type: 'noul', noul: .99 }, unsatisfied: { type: 'noul', noul: .01 },
      constraint_0_satisfied: { type: 'noul', noul: .99 }, constraint_0_unsatisfied: { type: 'noul', noul: .01 },
    } }
  })
  expect(await decideLocalTool({ ...input, evaluate, resultPolicy: { model: 'bocha-jev-v1', positiveMin: .95, negativeMax: .05, evidence: 'unit-only' } } as any)).toMatchObject({ kind: 'verification', result: { status: 'satisfied' } })
  expect(stages).toContainEqual(expect.objectContaining({ decisionStage: 'result_check' }))
  expect(evaluate).toHaveBeenCalledTimes(2)
})
it('does not execute the highest scored candidate and preserves current target mapping', async () => {
  const input = setup()
  const evaluate = vi.fn(async (r: JevRequest) => choose(r, 'compare_candidates'))
  const evaluateScore = vi.fn(async (r: any) => ({ model: 'bocha-jev-v1', usage: { input_tokens: 1, output_tokens: 0 },
    answers: Object.fromEntries(Object.entries(r.questions).map(([id, q]: any) => [id, { type: 'score', score: 3, confidence: 1,
      probabilities: { 0: 0, 1: 0, 2: 0, 3: 1 }, legend: Object.fromEntries(q.criteria.map((text: string, i: number) => [i, text])) }])) }))
  const decision = await decideLocalTool({ ...input, evaluate, evaluateScore } as any)
  expect(decision).toMatchObject({ kind: 'comparison', scores: [{ score: 3, target: input.snapshot.observation.elements[1]!.handle }] })
  expect(evaluate).toHaveBeenCalledTimes(1)
  expect(evaluateScore).toHaveBeenCalledTimes(1)
})
it('does not derive a missing literal from intent even if it contains digits', async () => {
  const input = setup()
  delete input.batch.tasks[0]!.value
  input.batch.tasks[0]!.intent = 'Set the reference to 007'
  const evaluate = vi.fn(async (r: JevRequest) => choose(r, 'execute_action'))
  expect(await decideLocalTool({ ...input, evaluate })).toMatchObject({ kind: 'tool', tool: 'return_plan', reason: 'NO_SUPPORTED_ARGUMENTS' })
  expect(evaluate).toHaveBeenCalledTimes(1)
})
it.each([undefined, '', '007'])('preserves missing versus supplied content in the JEV wire (%s)', async value => {
  const input = setup()
  if (value === undefined) delete input.batch.tasks[0]!.value
  else input.batch.tasks[0]!.value = value
  const evaluate = vi.fn(async (request: JevRequest) => {
    const wire = JSON.parse(JSON.stringify(request))
    if (value === undefined) expect(wire.state.task).not.toHaveProperty('value')
    else expect(wire.state.task.value).toBe(value)
    return choose(request, 'return_plan')
  })
  expect(await decideLocalTool({ ...input, evaluate })).toEqual({ kind: 'tool', tool: 'return_plan' })
  expect(evaluate).toHaveBeenCalledTimes(1)
})
it('preserves an explicit empty literal as a clear-input argument', async () => {
  const input = setup('')
  input.batch.tasks[0]!.intent = 'Clear the second reference'
  const evaluate = async (request: JevRequest) => {
    expect((request.state as any).task.value).toBe('')
    if (request.questions.tool) return choose(request, 'execute_action')
    expect(request.questions.arguments!.type).toBe('noul')
    return choose(request, 'true')
  }
  expect(await decideLocalTool({ ...input, evaluate })).toMatchObject({ kind: 'action', action: { type: 'input', value: '' } })
})
it('keeps a refusal choice even when one actionable candidate remains', async () => {
  const evaluate = vi.fn(async (r: JevRequest) => choose(r, r.questions.tool ? 'execute_action' : 'decline'))
  expect(await decideLocalTool({ ...setup(), evaluate })).toMatchObject({ kind: 'tool', tool: 'return_plan', reason: 'PARAMETERS_DECLINED' })
  expect(evaluate).toHaveBeenCalledTimes(2)
})
it('executes a legal action despite low route probability and a close argument vote', async () => {
  const evaluate = vi.fn(async (r: JevRequest) => choose(r,
    r.questions.tool ? 'execute_action' : (r.questions.arguments!.type === 'noul' ? 'true' : Object.keys(r.questions.arguments!.criteria!).find(k => k !== 'decline')!),
    r.questions.tool ? .26 : .51))
  expect(await decideLocalTool({ ...setup(), evaluate })).toMatchObject({ kind: 'action', action: { type: 'input', value: '007', target: { elementId: 'second' } } })
  expect(evaluate).toHaveBeenCalledTimes(2)
})
it('rejects a late route after user facts change without querying arguments', async () => {
  const input = setup()
  const evaluate = vi.fn(async (r: JevRequest) => { input.snapshot.factsVersion++; return choose(r, 'execute_action') })
  expect(await decideLocalTool({ ...input, evaluate })).toMatchObject({ kind: 'blocked', reason: 'STALE_DECISION' })
  expect(evaluate).toHaveBeenCalledTimes(1)
})
it('rejects a late argument decision after observation changes', async () => {
  const input = setup()
  const evaluate = vi.fn(async (r: JevRequest) => {
    if (r.questions.tool) return choose(r, 'execute_action')
    input.snapshot.observation.page.observationId = 'new-observation'
    return choose(r, r.questions.arguments!.type === 'noul' ? 'true' : Object.keys(r.questions.arguments!.criteria!)[0]!)
  })
  expect(await decideLocalTool({ ...input, evaluate })).toMatchObject({ kind: 'blocked', reason: 'STALE_DECISION' })
})
it('rejects a route from a replaced batch even when facts and page are unchanged', async () => {
  const input = setup()
  const evaluate = vi.fn(async (r: JevRequest) => { input.snapshot.batchVersion++; return choose(r, 'execute_action') })
  expect(await decideLocalTool({ ...input, evaluate })).toMatchObject({ kind: 'blocked', reason: 'STALE_DECISION' })
  expect(evaluate).toHaveBeenCalledTimes(1)
})
it('propagates a provider failure without recasting it as a semantic failure', async () => {
  const error = new Error('outage')
  await expect(decideLocalTool({ ...setup(), evaluate: vi.fn().mockRejectedValue(error) })).rejects.toBe(error)
})
it('preserves portal option ownership when identical labels belong to different controls', async () => {
  const input = setup()
  const page = input.snapshot.observation
  for (const element of page.elements) element.role = 'combobox'
  page.elements.push(...['first', 'second'].map((owner, i) => ({
    handle: { ...page.elements[0]!.handle, elementId: `option-${i}` }, tagName: 'div', role: 'option',
    accessibleName: 'Blue', availableActions: ['click' as const], optionFor: owner,
  })))
  const states: any[] = []
  const evaluate = async (request: JevRequest) => { states.push(request.state); return choose(request, 'observe_local') }
  await decideLocalTool({ ...input, expanded: true, evaluate })
  page.elements[2]!.optionFor = 'second'
  page.elements[3]!.optionFor = 'first'
  await decideLocalTool({ ...input, expanded: true, evaluate })
  const before = states[0].page.nodes
  const after = states[1].page.nodes
  expect(before[2].owners).toEqual([before[0].id])
  expect(after[2].owners).toEqual([after[1].id])
  expect(states[0]).not.toEqual(states[1])
  expect(JSON.stringify(states)).not.toContain('option-0')
})
it.each(['compare_candidates', 'verify_result'] as const)('rejects late %s answers after facts change', async tool => {
  const input = setup()
  const evaluate = async (r: JevRequest) => {
    if (r.questions.tool) return choose(r, tool)
    input.snapshot.factsVersion++
    return { model: 'bocha-jev-v1', usage: { input_tokens: 1, output_tokens: 0 }, answers: {
      satisfied: { type: 'noul', noul: 1 }, unsatisfied: { type: 'noul', noul: 0 },
      constraint_0_satisfied: { type: 'noul', noul: 1 }, constraint_0_unsatisfied: { type: 'noul', noul: 0 },
    } }
  }
  const evaluateScore = async () => { input.snapshot.factsVersion++; return { model: 'bocha-jev-v1', answers: {}, usage: { input_tokens: 1, output_tokens: 0 } } }
  expect(await decideLocalTool({ ...input, evaluate, evaluateScore, resultPolicy: { model: 'bocha-jev-v1', positiveMin: .95, negativeMax: .05, evidence: 'unit-only' } })).toMatchObject({ kind: 'blocked', reason: 'STALE_DECISION' })
})
it.each([['compare_candidates', 'SCORE_UNAVAILABLE'], ['verify_result', 'RESULT_POLICY_UNAVAILABLE']] as const)('reports missing %s configuration without faking a primitive call', async (tool, reason) => {
  const evaluate = vi.fn(async (r: JevRequest) => choose(r, tool))
  expect(await decideLocalTool({ ...setup(), evaluate })).toEqual({ kind: 'blocked', reason })
  expect(evaluate).toHaveBeenCalledTimes(1)
})
it('keeps observed values outside the anchor region when checking cross-object constraints', async () => {
  const input = setup()
  const requests: JevRequest[] = []
  const evaluate = async (request: JevRequest) => {
    if (request.questions.tool) return choose(request, 'verify_result')
    requests.push(request)
    return { model: 'bocha-jev-v1', usage: { input_tokens: 1, output_tokens: 0 }, answers: {
      satisfied: { type: 'noul', noul: .5 }, unsatisfied: { type: 'noul', noul: .5 },
      constraint_0_satisfied: { type: 'noul', noul: .5 }, constraint_0_unsatisfied: { type: 'noul', noul: .5 },
    } }
  }
  const options = { ...input, evaluate, resultPolicy: { model: 'bocha-jev-v1', positiveMin: .95, negativeMax: .05, evidence: 'unit-only' } }
  input.snapshot.observation.elements[0]!.value = 'KEEP'
  await decideLocalTool(options)
  input.snapshot.observation.elements[0]!.value = 'BROKEN'
  await decideLocalTool(options)
  expect(requests[0]).not.toEqual(requests[1])
  expect(JSON.stringify(requests[0])).toContain('KEEP')
  expect(JSON.stringify(requests[1])).toContain('BROKEN')
})
it('provides actual static readback to the router after a tool result', async () => {
  const input = setup()
  input.snapshot.observation.content = 'Record editor is open'
  await decideLocalTool({ ...input, recentResult: { tool: 'execute_action', outcome: { action: 'click', status: 'succeeded' } },
    evaluate: async request => { expect((request.state as any).page.content).toBe('Record editor is open'); return choose(request, 'observe_local') } })
})
it('resolves a rotating execution handle through the SDK instance, without label matching', async () => {
  const input = setup()
  input.snapshot.observation.elements[1]!.instanceId = 'same-control'
  input.batch = acceptLocalTaskBatch({ tasks: [{ target: 'second', intent: 'Set second Reference', value: '007' }] }, input.snapshot, input.snapshot, 1)
  const page = input.snapshot.observation
  page.page.observationId = 'next'
  page.elements.forEach((e, i) => { e.handle.observationId = 'next'; e.handle.elementId = `fresh-${i}` })
  const evaluate = async (r: JevRequest) => {
    const state = r.state as any
    expect(state.page.anchor).toBeDefined()
    expect(state.page.nodes.find((n: any) => n.id === state.page.anchor).row).toBe('Second record')
    return choose(r, 'observe_local')
  }
  await decideLocalTool({ ...input, evaluate })
})
it('does not rebind a recreated same-label control through an old handle or row', async () => {
  const input = setup()
  input.snapshot.observation.elements[1]!.instanceId = 'old-instance'
  input.batch = acceptLocalTaskBatch({ tasks: [{ target: 'second', intent: 'Set second Reference', value: '007' }] }, input.snapshot, input.snapshot, 1)
  input.snapshot.observation.page.observationId = 'next'
  input.snapshot.observation.elements[1]!.instanceId = 'replacement-instance'
  input.snapshot.observation.elements.forEach(e => { e.handle.observationId = 'next' })
  await decideLocalTool({ ...input, evaluate: async r => {
    expect((r.state as any).page.anchor).toBeUndefined()
    expect((r.state as any).page.nodes).toHaveLength(2)
    return choose(r, 'observe_local')
  } })
})
it('projects an unambiguous native selected label without treating a combobox query as selection', async () => {
  const input = setup()
  const element = input.snapshot.observation.elements[1]!
  element.tagName = 'select'; element.value = 'opaque-b'
  element.choices = [{ text: 'Blue', value: 'opaque-b', disabled: false }]
  const seen: any[] = []
  const evaluate = async (r: JevRequest) => { seen.push((r.state as any).page.nodes); return choose(r, 'observe_local') }
  await decideLocalTool({ ...input, evaluate })
  element.tagName = 'input'; element.role = 'combobox'
  await decideLocalTool({ ...input, evaluate })
  expect(seen[0][0].selectedOption).toEqual({ text: 'Blue', value: 'opaque-b' })
  expect(seen[1][0].selectedOption).toBeUndefined()
})

it('distinguishes existing static results before any tool has run', async () => {
  const input = setup()
  const states: unknown[] = []
  const evaluate = async (request: JevRequest) => { states.push(request.state); return choose(request, 'observe_local') }
  input.snapshot.observation.content = 'No receipt is available'
  await decideLocalTool({ ...input, evaluate })
  input.snapshot.observation.content = 'Reference 007 has been saved'
  await decideLocalTool({ ...input, evaluate })
  expect(states[0]).not.toEqual(states[1])
  expect(JSON.stringify(states[1])).toContain('Reference 007 has been saved')
})

it('distinguishes preservation histories with identical current fields and text', async () => {
  const input = setup()
  const page = input.snapshot.observation
  page.elements.forEach((element, i) => { element.instanceId = `instance-${i}` })
  page.elements[0]!.value = 'KEEP'
  page.elements[1]!.value = '007'
  const before = structuredClone(page)
  before.elements[1]!.value = ''
  const requests: JevRequest[] = []
  const evaluate = async (r: JevRequest) => {
    if (r.questions.tool) return choose(r, 'verify_result')
    requests.push(r)
    return { model: 'test', usage: { input_tokens: 0, output_tokens: 0 }, answers: {
      satisfied: { type: 'noul', noul: .5 }, unsatisfied: { type: 'noul', noul: .5 },
      constraint_0_satisfied: { type: 'noul', noul: .5 }, constraint_0_unsatisfied: { type: 'noul', noul: .5 },
    } }
  }
  const options = { ...input, evaluate, previousObservation: before,
    resultPolicy: { model: 'test', positiveMin: .8, negativeMax: .2, evidence: 'unit-only' } }
  await decideLocalTool(options)
  before.elements[0]!.value = 'OTHER'
  await decideLocalTool(options)
  expect(requests[0]).not.toEqual(requests[1])
  const first = requests[0]!.state as any
  expect(first.observationsByInstance[0].before.valueReadback.value).toBe('KEEP')
  expect((requests[1]!.state as any).observationsByInstance[0].before.valueReadback.value).toBe('OTHER')
  expect(first.before.retainedInstances).toContainEqual({ before: 'p0', current: 'n0' })
  before.elements[0]!.instanceId = 'replaced-instance'
  await decideLocalTool(options)
  expect((requests[2]!.state as any).before.retainedInstances).not.toContainEqual({ before: 'p0', current: 'n0' })
  before.page.documentId = 'other-document'
  await decideLocalTool(options)
  expect((requests[3]!.state as any).before).toBeUndefined()
})

it.each([.699, .7, .7929660677909851])('accepts route probability %s and a formerly rejected action', async p => {
  const evaluate = vi.fn(async (r: JevRequest) => choose(r,
    r.questions.tool ? 'execute_action' : (r.questions.arguments!.type === 'noul' ? 'true' : Object.keys(r.questions.arguments!.criteria!).find(k => k !== 'decline')!),
    r.questions.tool ? p : .79))
  expect(await decideLocalTool({ ...setup(), evaluate })).toMatchObject({ kind: 'action' })
  expect(evaluate).toHaveBeenCalledTimes(2)
})
it('preserves an explicit refusal even when its probability is low', async () => {
  const evaluate = vi.fn(async (r: JevRequest) => choose(r, r.questions.tool ? 'execute_action' : 'decline', r.questions.tool ? .26 : .51))
  expect(await decideLocalTool({ ...setup(), evaluate })).toMatchObject({ kind: 'tool', tool: 'return_plan', reason: 'PARAMETERS_DECLINED' })
})
it.each(['unknown-option', 'invalid-probability'])('does not execute a malformed %s answer', async defect => {
  const evaluate = vi.fn(async (r: JevRequest) => {
    const response = choose(r, 'execute_action', .26)
    const answer = Object.values(response.answers)[0]!
    if (defect === 'unknown-option') answer.choice = 'not-observed'
    else answer.probabilities.execute_action = -1
    return response
  })
  await expect(decideLocalTool({ ...setup(), evaluate })).rejects.toThrow()
  expect(evaluate).toHaveBeenCalledTimes(1)
})

// Dynamic observations must preserve facts outside the original anchor subtree.
function dynamicSetup() {
  const input = setup()
  for (const e of input.snapshot.observation.elements) e.instanceId = `instance-${e.handle.elementId}`
  input.batch = acceptLocalTaskBatch({ tasks: [{ target: 'second', intent: 'Open the editor' }] }, input.snapshot, input.snapshot, 1)
  const previousObservation = structuredClone(input.snapshot.observation)
  return { ...input, previousObservation }
}
async function routeNames(input: ReturnType<typeof dynamicSetup>) {
  let nodes: any[] = []
  await decideLocalTool({ ...input, evaluate: async request => {
    nodes = (request.state as any).page.nodes
    return choose(request, 'observe_local')
  } })
  return nodes
}
it('keeps a newly opened sibling editor and its ancestors', async () => {
  const input = dynamicSetup()
  const old = input.snapshot.observation.elements[0]!
  old.tagName = 'section'; old.accessibleName = 'Editor container'
  input.previousObservation = structuredClone(input.snapshot.observation)
  input.snapshot.observation.elements.push({ ...structuredClone(old),
    instanceId: 'new-input', handle: { ...old.handle, elementId: 'new' },
    parentHandle: { ...old.handle }, tagName: 'input', accessibleName: 'New reference' })
  expect((await routeNames(input)).map(n => n.name)).toEqual(['Editor container', 'Reference', 'New reference'])
})
it.each(['parent', 'owner'] as const)('keeps an existing element when only its %s changes', async relation => {
  const input = dynamicSetup()
  const first = input.snapshot.observation.elements[0]!, anchor = input.snapshot.observation.elements[1]!
  const outside = { ...structuredClone(first), instanceId: 'outside', handle: { ...first.handle, elementId: 'outside' }, accessibleName: 'New owner', tagName: 'section' }
  input.snapshot.observation.elements.push(outside)
  input.previousObservation = structuredClone(input.snapshot.observation)
  if (relation === 'parent') first.parentHandle = outside.handle
  else first.optionFor = outside.handle.elementId
  const nodes = await routeNames(input)
  expect(nodes.map(n => n.name)).toEqual(['Reference', 'Reference', 'New owner'])
  expect(relation === 'parent' ? nodes[0].parent : nodes[0].owners).toEqual(relation === 'parent' ? 'n2' : ['n2'])
  expect(anchor.handle.elementId).toBe('second')
})
it('does not broaden the region for observation handle churn alone', async () => {
  const input = dynamicSetup()
  input.snapshot.observation.page.observationId = 'new-obs'
  for (const e of input.snapshot.observation.elements) {
    e.handle.observationId = 'new-obs'; e.handle.elementId += '-new'
  }
  expect((await routeNames(input)).map(n => n.row)).toEqual(['Second record'])
})
it('exposes new controls to argument selection as well as tool routing', async () => {
  const input = dynamicSetup()
  input.batch.tasks[0]!.value = 'new-value'
  const first = input.snapshot.observation.elements[0]!
  input.snapshot.observation.elements.push({ ...structuredClone(first), instanceId: 'new-control',
    handle: { ...first.handle, elementId: 'new-control' }, accessibleName: 'New control' })
  input.batch = acceptLocalTaskBatch({ tasks: [{ target: 'new-control', intent: 'Open the editor', value: 'new-value' }] }, input.snapshot, input.snapshot, 1)
  const decision = await decideLocalTool({ ...input, evaluate: async request => {
    if (request.questions.tool) return choose(request, 'execute_action')
    const node = (request.state as any).page.nodes.find((n: any) => n.name === 'New control')
    expect(node).toBeDefined()
    expect((request.state as { page: { anchor: string } }).page.anchor).toBe(node.id)
    return choose(request, 'true')
  } })
  expect(decision).toMatchObject({ kind: 'action', action: { target: { elementId: 'new-control' } } })
})

it('ignores changed owner handles when the owner instance remains the same', async () => {
  const input = dynamicSetup()
  const first = input.snapshot.observation.elements[0]!
  const owner = { ...structuredClone(first), instanceId: 'owner', handle: { ...first.handle, elementId: 'owner' }, tagName: 'section', accessibleName: 'Outside' }
  input.snapshot.observation.elements.push(owner); first.optionFor = 'owner'
  input.previousObservation = structuredClone(input.snapshot.observation)
  owner.handle.elementId = 'new-owner-handle'; first.optionFor = 'new-owner-handle'
  expect((await routeNames(input)).map(n => n.row)).toEqual(['Second record'])
})
it('keeps an option when its owner instance changes behind a reused handle', async () => {
  const input = dynamicSetup()
  const first = input.snapshot.observation.elements[0]!
  const owner = { ...structuredClone(first), instanceId: 'owner', handle: { ...first.handle, elementId: 'owner' }, tagName: 'section', accessibleName: 'Outside' }
  input.snapshot.observation.elements.push(owner); first.optionFor = 'owner'
  input.previousObservation = structuredClone(input.snapshot.observation)
  owner.instanceId = 'replacement-owner'
  const nodes = await routeNames(input)
  expect(nodes.map(n => n.name)).toEqual(['Reference', 'Reference', 'Outside'])
  expect(nodes[0].owners).toEqual(['n2'])
})
it('retains the surviving parent after a child disappears outside the old anchor', async () => {
  const input = dynamicSetup()
  const first = input.snapshot.observation.elements[0]!
  const child = { ...structuredClone(first), instanceId: 'gone', handle: { ...first.handle, elementId: 'gone' }, parentHandle: { ...first.handle } }
  input.previousObservation.elements.push(child)
  expect((await routeNames(input)).map(n => n.row)).toEqual(['First record', 'Second record'])
})


it('checks the result immediately after a page action without competing tool choices', async () => {
  const input = setup()
  const evaluate = vi.fn(async (request: JevRequest) => ({ model: 'test', usage: { input_tokens: 1, output_tokens: 0 },
    answers: Object.fromEntries(Object.keys(request.questions).map(key => [key, { type: 'noul', noul: .5 }])) }))
  const result = await decideLocalTool({ ...input, evaluate,
    dispatched: true,
    recentResult: { tool: 'execute_action', outcome: { status: 'succeeded' } },
    resultPolicy: { model: 'test', positiveMin: .8, negativeMax: .2, evidence: 'unit-only' } })
  expect(Object.keys(evaluate.mock.calls[0]![0].questions)).not.toContain('tool')
  expect(result).toMatchObject({ kind: 'tool', tool: 'return_plan', reason: 'RESULT_UNKNOWN' })
  expect(evaluate).toHaveBeenCalledTimes(1)
})

it.each(['satisfied', 'unsatisfied'] as const)('keeps the model %s verdict after an action and resumes free routing after consumption', async status => {
  const input = setup()
  const evaluate = vi.fn(async (request: JevRequest) => {
    if (request.questions.tool) return choose(request, 'observe_local')
    return { model: 'test', usage: { input_tokens: 1, output_tokens: 0 }, answers: Object.fromEntries(Object.keys(request.questions).map(key => {
      const negative = key === 'unsatisfied' || key.endsWith('_unsatisfied')
      const unmet = !key.startsWith('constraint_') && status === 'unsatisfied'
      return [key, { type: 'noul', noul: negative === unmet ? .99 : .01 }]
    })) }
  })
  const resultPolicy = { model: 'test', positiveMin: .8, negativeMax: .2, evidence: 'unit-only' }
  const decision = await decideLocalTool({ ...input, evaluate, resultPolicy, dispatched: true, recentResult: { tool: 'execute_action', outcome: { status: 'succeeded' } } })
  expect(decision).toMatchObject({ kind: 'verification', result: { status } })
  const next = await decideLocalTool({ ...input, evaluate, resultPolicy, recentResult: { tool: 'verify_result', outcome: decision } })
  expect(next).toEqual({ kind: 'tool', tool: 'observe_local' })
  expect(evaluate.mock.calls[1]![0].questions.tool).toBeDefined()
})
it('rejects a post-action result response after the batch changes', async () => {
  const input = setup()
  const evaluate = vi.fn(async (request: JevRequest) => {
    input.snapshot.batchVersion++
    return { model: 'test', usage: { input_tokens: 1, output_tokens: 0 }, answers: Object.fromEntries(Object.keys(request.questions).map(key => [key, { type: 'noul', noul: .5 }])) }
  })
  expect(await decideLocalTool({ ...input, evaluate, resultPolicy: { model: 'test', positiveMin: .8, negativeMax: .2, evidence: 'unit-only' },
    dispatched: true,
    recentResult: { tool: 'execute_action', outcome: 'attempted' } })).toEqual({ kind: 'blocked', reason: 'STALE_DECISION' })
  expect(evaluate).toHaveBeenCalledTimes(1)
})


it.each([
  { outcome: [.5, .5], restriction: [.01, .99], reason: 'CONSTRAINT_VIOLATED' },
  { outcome: [.99, .01], restriction: [.01, .99], reason: 'CONSTRAINT_VIOLATED' },
  { outcome: [.01, .99], restriction: [.5, .5], reason: 'RESULT_UNKNOWN' },
])('returns a $reason result to PLAN without another verification route', async ({ outcome, restriction, reason }) => {
  const evaluate = vi.fn(async () => ({ model: 'test', usage: { input_tokens: 1, output_tokens: 0 }, answers: {
    satisfied: { type: 'noul', noul: outcome[0] }, unsatisfied: { type: 'noul', noul: outcome[1] },
    constraint_0_satisfied: { type: 'noul', noul: restriction[0] }, constraint_0_unsatisfied: { type: 'noul', noul: restriction[1] },
  } }))
  const result = await decideLocalTool({ ...setup(), evaluate, dispatched: true, recentResult: { tool: 'execute_action', outcome: { status: 'succeeded' } },
    resultPolicy: { model: 'test', positiveMin: .8, negativeMax: .2, evidence: 'unit-only' } })
  expect(result).toMatchObject({ kind: 'tool', tool: 'return_plan', reason, result: { conditions: [
    expect.objectContaining({ id: 'outcome' }), expect.objectContaining({ id: 'constraint_0' }),
  ] } })
  expect(evaluate).toHaveBeenCalledTimes(1)
})
