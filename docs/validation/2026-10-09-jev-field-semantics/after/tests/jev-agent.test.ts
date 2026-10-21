import { afterEach, expect, it, vi } from 'vitest'
import { createHash } from 'node:crypto'
import { FakeToolCallingModel } from 'langchain'
import { AgentCore, systemPrompt, type RuntimeTask, type RuntimeTaskChannel } from '../src/server/agent.js'
import type { AgentEvent, RunOptions } from '../src/shared/protocol.js'
import { pageObservationSchema } from '../src/shared/page-protocol.js'
import type { RuntimePageAction } from '../src/shared/page-protocol.js'
import type { JevEvaluator, JevRequest, JevResponse } from '../src/server/jev-client.js'
import type { ExecutionSnapshot } from '../src/shared/runtime-protocol.js'
import { ModelObserver } from '../src/server/model-observer.js'

afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.restoreAllMocks() })

it('freezes the selected execution mode for a run', () => {
  const options: RunOptions = { mode: 'jev', model: 'deepseek-v4-flash', thinking: false }
  const core = new AgentCore()
  const run = core.createRun('run', () => {}, options, '填写说明')
  options.mode = 'agent'
  expect(run.runOptions.mode).toBe('jev')
})

it.each([false, true])('routes JEV actions through the common Gate seam only when enabled (%s)', async gateEnabled => {
  const current = pageObservationSchema.parse({
    page: { runtimeId: 'gate-r', documentId: 'gate-d', observationId: 'gate-o', pageRevision: 1,
      url: 'https://example.test/gate', title: 'Gate form' },
    state: 'ready', content: '', validationErrors: [],
    elements: [{ handle: { documentId: 'gate-d', observationId: 'gate-o', pageRevision: 1, elementId: 'field' },
      tagName: 'input', accessibleName: 'Reference', value: '', availableActions: ['input'] }],
  })
  const action: RuntimePageAction = { type: 'input', target: current.elements[0]!.handle, value: '123' }
  const evaluate = vi.fn(async (request: JevRequest): Promise<JevResponse> => ({
    model: 'jev-test', usage: { input_tokens: 1, output_tokens: 1 },
    answers: Object.fromEntries(Object.entries(request.questions).map(([id, question]) => {
      const choice = id === 'repeat_judgment' ? 'needed' : 'ordinary'
      return [id, { type: 'choice', choice, confidence: 1,
        probabilities: Object.fromEntries(Object.keys(question.criteria ?? {}).map(key => [key, key === choice ? 1 : 0])) }]
    })),
  }))
  const core = new AgentCore({ jevEvaluate: evaluate, toolTimeoutMs: 1_000 })
  const dispatched: RuntimePageAction[] = []
  let context: ReturnType<AgentCore['createRun']>
  context = core.createRun(`jev-gate-${gateEnabled}`, event => {
    if (event.type !== 'tool.request' || event.message.type !== 'page.execute.request') return
    dispatched.push(event.message.payload.action)
    queueMicrotask(() => context.gateway.resolve({
      protocolVersion: 1, sessionId: event.message.sessionId, requestId: event.message.requestId,
      type: 'page.execute.result', payload: { result: { status: 'succeeded', message: 'done',
        dispatch: 'sent', effect: 'satisfied', evidence: [], observation: current } },
    }))
  }, { mode: 'jev', model: 'deepseek-v4-flash', thinking: false, gateEnabled }, 'Set reference')
  context.latestObservation = current

  await core.runScripted(context, async port => { await port.execute(action) })

  expect(dispatched).toEqual([action])
  expect(evaluate).toHaveBeenCalledTimes(gateEnabled ? 1 : 0)
})

const plan = { goal: 'Fill Name, Amount and City', slots: [
  { id: 'name', semanticName: 'Name', scope: '', value: 'Alice', dependsOn: [] },
  { id: 'amount', semanticName: 'Amount', scope: '', value: '001.2300', dependsOn: [] },
  { id: 'city', semanticName: 'City', scope: '', value: 'Paris', dependsOn: ['name'] },
], unresolved: [] }
const materialPlan = {
  version: 1, request: 'Fill Name, Amount and City',
  values: [
    { id: 'v-name', revision: 1, value: 'Alice', source: 'user-request' },
    { id: 'v-amount', revision: 1, value: '001.2300', source: 'user-request' },
    { id: 'v-city', revision: 1, value: 'Paris', source: 'user-request' },
  ],
  goals: [
    { id: 'name', outcome: 'Name is Alice', objectRef: 'form', dependsOn: [], valueRefs: ['v-name'], fieldIntents: [{ id: 'i-name', meaning: 'Name', valueRef: 'v-name' }], hints: [], completion: 'field_state' },
    { id: 'amount', outcome: 'Amount is 001.2300', objectRef: 'form', dependsOn: [], valueRefs: ['v-amount'], fieldIntents: [{ id: 'i-amount', meaning: 'Amount', valueRef: 'v-amount' }], hints: [], completion: 'field_state' },
    { id: 'city', outcome: 'City is Paris', objectRef: 'form', dependsOn: ['name'], valueRefs: ['v-city'], fieldIntents: [{ id: 'i-city', meaning: 'City', valueRef: 'v-city' }], hints: [], completion: 'field_state' },
  ],
  gaps: [], coverage: [{ requirement: 'Fill form', goalIds: ['name', 'amount', 'city'], gapIds: [] }],
}

const gradedProbabilities = (choices: string[], selected: string, selectedProbability = .94) => {
  const alternatives = choices.filter(choice => choice !== selected)
  if (alternatives.length === 0) return { [selected]: .99 }
  const alternativeProbability = alternatives.length ? (1 - selectedProbability) / alternatives.length : 0
  return Object.fromEntries(choices.map(choice => [choice, choice === selected ? selectedProbability : alternativeProbability]))
}

type JevMockSelector = (input: {
  request: JevRequest
  questionId: string
  criteria: Record<string, string>
}) => string

type JevMockScenario =
  | { kind: 'answers'; select: JevMockSelector; selectedProbability: number }
  | { kind: 'missing-answer'; select: JevMockSelector; selectedProbability: number; omit: (questionId: string) => boolean }
  | { kind: 'timeout' }

const jevEvaluatorFor = (scenario: JevMockScenario): JevEvaluator => async request => {
  if (scenario.kind === 'timeout') {
    throw Object.assign(new Error('mock provider timeout'), { reasonCode: 'PROVIDER_TIMEOUT' })
  }
  const answers = Object.fromEntries(Object.entries(request.questions).flatMap(([questionId, question]) => {
    if (scenario.kind === 'missing-answer' && scenario.omit(questionId)) return []
    const criteria = question.criteria ?? {}
    const choice = scenario.select({ request, questionId, criteria })
    if (!Object.hasOwn(criteria, choice)) throw new Error(`Mock scenario selected unknown choice ${choice} for ${questionId}`)
    return [[questionId, { type: 'choice' as const, choice, confidence: scenario.selectedProbability,
      probabilities: gradedProbabilities(Object.keys(criteria), choice, scenario.selectedProbability) }]]
  }))
  return { model: 'jev-1.13.0', usage: { input_tokens: 100, output_tokens: 10 }, answers }
}

const answerFor = (request: JevRequest): JevResponse => ({
  model: 'jev-1.13.0', usage: { input_tokens: 100, output_tokens: 10 },
  answers: Object.fromEntries(Object.entries(request.questions).map(([key, question]) => {
    const slot = plan.slots.find(s => key === `slot_${s.id}`)
    const choice = Object.entries(question.criteria ?? {}).find(([, description]) => {
      if (!slot) return false
      const reference = description.startsWith('{') ? JSON.parse(description).id : description
      return (request.state as { elements: { id: string; label: string }[] }).elements.some(e => e.id === reference && e.label === slot.semanticName)
    })?.[0] ?? 'no_match'
    const choices = Object.keys(question.criteria ?? {})
    return [key, { type: 'choice', choice, confidence: .94,
      probabilities: gradedProbabilities(choices, choice) }]
  })),
})

const materialOracle: JevMockSelector = ({ request, criteria }) => {
  const facts = (request.state as { candidates?: Record<string, unknown> }).candidates
  criteria = Object.fromEntries(Object.entries(criteria).map(([id, text]) => [id, facts?.[id] ? JSON.stringify(facts[id]) : text]))
  const candidates = Object.entries(criteria).filter(([id]) => id !== 'none' && id !== 'no_match')
  const explicit = candidates.filter(([, raw]) => {
    try {
      const candidate = JSON.parse(raw) as { label?: string; value?: string }
      return [['Name', 'Alice'], ['Amount', '001.2300'], ['City', 'Paris'], ['Department', 'Finance']]
        .some(([label, value]) => candidate.label === label && (candidate.value === undefined || candidate.value === value))
        || candidate.label === 'Finance'
    } catch {
      return false
    }
  })
  if (explicit.length === 1) return explicit[0]![0]
  const knownChoice = ['continue', 'input', 'click', 'needed', 'ordinary'].find(choice => Object.hasOwn(criteria, choice))
  if (knownChoice) return knownChoice
  if (candidates.length === 1) return candidates[0]![0]
  throw new Error(`Material oracle requires an explicit choice for: ${Object.keys(criteria).join(', ')}`)
}

const materialEvaluator = () => jevEvaluatorFor({ kind: 'answers', select: materialOracle, selectedProbability: .94 })

it('freezes the pre-JEV Agent prompt as an exact regression prerequisite', () => {
  expect(createHash('sha256').update(systemPrompt).digest('hex'))
    .toBe('7c34a2dc34f1dd8f1cdccffacfeaeb3ebb7410dd27beb85631ab2fe7d3cfd689')
})

it('keeps the shared JEV answer fixture probabilistic instead of making every choice infallible', async () => {
  const request = {
    state: { elements: [] },
    questions: { target: { type: 'choice', criteria: { c0: 'first', c1: 'near alternative', none: 'not applicable' } } },
  } as unknown as JevRequest

  const answer = await jevEvaluatorFor({ kind: 'answers', select: () => 'c1', selectedProbability: .94 })(request).then(response => response.answers.target!)

  expect(answer.type).toBe('choice')
  if (answer.type !== 'choice') throw new Error('expected a choice answer')
  expect(answer.confidence).toBeLessThan(1)
  expect(Object.values(answer.probabilities ?? {}).filter(probability => probability > 0)).toHaveLength(3)
})

it('selects the explicit oracle answer after candidate order changes', async () => {
  for (const criteria of [
    { wrong: 'plausible but wrong', right: 'explicit oracle', none: 'not applicable' },
    { right: 'explicit oracle', none: 'not applicable', wrong: 'plausible but wrong' },
  ]) {
    const request = { state: {}, questions: { target: { type: 'choice', criteria } } } as unknown as JevRequest
    const response = await jevEvaluatorFor({ kind: 'answers', select: () => 'right', selectedProbability: .94 })(request)
    expect(response.answers.target).toMatchObject({ choice: 'right' })
  }
})

it('drives explicit wrong-high, correct-close, missing-answer and timeout scenarios from one typed evaluator', async () => {
  const request = {
    state: {}, questions: { target: { type: 'choice', criteria: { wrong: 'plausible', right: 'oracle', none: 'not applicable' } } },
  } as unknown as JevRequest
  const wrong = await jevEvaluatorFor({ kind: 'answers', select: () => 'wrong', selectedProbability: .97 })(request)
  expect(wrong.answers.target).toMatchObject({ choice: 'wrong', confidence: .97 })

  const close = await jevEvaluatorFor({ kind: 'answers', select: () => 'right', selectedProbability: .55 })(request)
  expect(close.answers.target).toMatchObject({ choice: 'right', confidence: .55 })

  const missing = await jevEvaluatorFor({ kind: 'missing-answer', select: () => 'right', selectedProbability: .94, omit: id => id === 'target' })(request)
  expect(missing.answers).not.toHaveProperty('target')

  await expect(jevEvaluatorFor({ kind: 'timeout' })(request)).rejects.toMatchObject({ reasonCode: 'PROVIDER_TIMEOUT' })
})

function startForm(mode: 'agent' | 'jev', evaluate: JevEvaluator, required = false, options: { largeFirst?: boolean; noEffect?: boolean; failFirstEffect?: boolean; pauseOnResult?: boolean; plainCompletion?: boolean; wrongValue?: boolean; resultEffect?: 'satisfied' | 'not-applicable'; delayedReadback?: boolean; recoverName?: boolean; freshRecoveryAlias?: boolean; extraRecoveryAction?: boolean; recoverOutside?: true | 'batch' | 'effect'; materialPlan?: boolean; ambiguousName?: boolean; initialNavigation?: boolean; uncertainFirst?: 'effect-happened' | 'effect-absent'; dropFirstResultAfterEffect?: boolean; maxSteps?: number; model?: FakeToolCallingModel; thinking?: boolean; taskInput?: string; formOwner?: boolean } = {}) {
  const values = ['', '', '']
  let revision = 0
  let observations = 0
  let task: RuntimeTask
  const snapshot = () => pageObservationSchema.parse({
    page: { runtimeId: 'r', documentId: 'd', observationId: `o${revision}`, pageRevision: revision,
      url: 'https://example.test/form', title: 'Form' },
    state: 'ready', content: 'Form', validationErrors: [],
    elements: options.initialNavigation ? ['Open editor', 'Show help'].map((name, i) => ({ handle: { documentId: 'd', observationId: `o${revision}`, pageRevision: revision, elementId: `nav-${i}` }, tagName: 'button', accessibleName: name, availableActions: ['click'] })) : [...(options.formOwner ? [{ handle: { documentId: 'd', observationId: `o${revision}`, pageRevision: revision, elementId: 'form' }, tagName: 'form', role: 'form', accessibleName: 'form', availableActions: [] }] : []), ...['Name', 'Amount', 'City'].map((name, i) => ({
      handle: { documentId: 'd', observationId: `o${revision}`, pageRevision: revision, elementId: `field-${i}` },
      tagName: 'input', role: 'textbox', accessibleName: name, value: values[i],
      ...(options.formOwner ? { parentHandle: { documentId: 'd', observationId: `o${revision}`, pageRevision: revision, elementId: 'form' } } : {}),
      state: { required },
      affordances: [{ action: 'input', source: 'native', evidence: [{ kind: 'native-editable' }] }],
    })), ...(options.ambiguousName ? [{ handle: { documentId: 'd', observationId: `o${revision}`, pageRevision: revision, elementId: 'field-name-duplicate' }, tagName: 'input', role: 'textbox', accessibleName: 'Name', value: '', availableActions: ['input'] }] : []), ...(options.recoverOutside ? [{ handle: { documentId: 'd', observationId: `o${revision}`, pageRevision: revision, elementId: 'outside' }, tagName: 'button', accessibleName: 'Unrelated operation', availableActions: ['click'] }] : [])],
  })
  const model = options.model ?? new FakeToolCallingModel({ toolCalls: [
    ...(mode === 'jev' ? [[{ id: 'plan', name: 'fill_plan', args: options.materialPlan ? materialPlan : plan }]] : []),
    ...(options.delayedReadback ? [[{ id: 'readback', name: 'wait_page', args: {} }]] : []),
    ...(options.recoverOutside ? [[{ id: 'outside', name: options.recoverOutside === 'batch' ? 'execute_page_actions' : 'execute_page_action', args: options.recoverOutside === 'batch'
      ? { actions: [{ action: { type: 'click', target: 'e4' }, reason: 'Guessed omitted alias' }] }
      : { action: { type: 'click', target: { documentId: 'd', observationId: 'o0', pageRevision: 0, elementId: options.recoverOutside === 'effect' ? 'field-0' : 'outside' },
        ...(options.recoverOutside === 'effect' ? { expectedEffect: { kind: 'state', target: { documentId: 'd', observationId: 'o0', pageRevision: 0, elementId: 'outside' }, key: 'expanded', equals: true } } : {}) }, reason: 'Guessed target outside the local page' } }]] : []),
    ...(options.recoverName ? [[{ id: 'recover-name', name: 'execute_page_action', args: { action: { type: 'input', target: options.freshRecoveryAlias ? 'e1' : { documentId: 'd', observationId: 'o0', pageRevision: 0, elementId: 'field-0' }, value: 'Alice' }, reason: 'Resolve the current field' } },
      ...(options.extraRecoveryAction ? [{ id: 'unneeded-recovery', name: 'execute_page_action', args: { action: { type: 'input', target: { documentId: 'd', observationId: 'o0', pageRevision: 0, elementId: 'field-2' }, value: 'Paris' }, reason: 'Continue beyond this obstacle' } }] : []),
    ]] : []),
    options.plainCompletion ? [] : [{ id: 'finish', name: 'finish_task', args: { kind: 'ready_for_submit', message: 'Fields checked' } }],
  ] })
  const core = new AgentCore({ model, jevEvaluate: evaluate, toolTimeoutMs: options.dropFirstResultAfterEffect ? 20 : 500, pageWaitMs: 0, maxSteps: options.maxSteps ?? 8 })
  const events: AgentEvent[] = []
  const activities: string[] = []
  const snapshots: ExecutionSnapshot[] = []
  const executeRequests: Array<{ requestId: string; elementId?: string }> = []
  let returnedUncertain = false
  const context = core.createRun('form-run', event => {
    events.push(event)
    if (event.type !== 'tool.request') return
    const message = event.message
    queueMicrotask(() => {
      if (message.type === 'page.observe.request') {
        const observation = snapshot()
        if (options.largeFirst && observations++ === 0) {
          observation.elements.push(...Array.from({ length: 513 }, (_, i) => ({ ...observation.elements[0]!, accessibleName: `Unrelated ${i}`, handle: { ...observation.elements[0]!.handle, elementId: `unrelated-${i}` } })))
        }
        core.resolveRuntimeToolResult(task, { protocolVersion: 1, sessionId: 'form-run', requestId: message.requestId,
          type: 'page.observe.result', payload: { result: { status: 'succeeded', observation } } })
        return
      }
      if (message.type !== 'page.execute.request' && message.type !== 'page.execute.batch.request') return
      const before = snapshot()
      const actions = message.type === 'page.execute.request' ? [message.payload.action] : message.payload.actions
      if (message.type === 'page.execute.request') {
        executeRequests.push({ requestId: message.requestId, elementId: message.payload.action.target?.elementId })
      }
      if (message.type === 'page.execute.request' && options.dropFirstResultAfterEffect && !returnedUncertain) {
        returnedUncertain = true
        if (message.payload.action.type === 'input') {
          values[Number(message.payload.action.target.elementId.slice(6))] = message.payload.action.value
        }
        revision++
        return
      }
      if (message.type === 'page.execute.request' && options.uncertainFirst && !returnedUncertain) {
        returnedUncertain = true
        if (options.uncertainFirst === 'effect-happened' && message.payload.action.type === 'input') {
          values[Number(message.payload.action.target.elementId.slice(6))] = message.payload.action.value
        }
        revision++
        core.resolveRuntimeToolResult(task, { protocolVersion: 1, sessionId: 'form-run', requestId: message.requestId,
          type: 'page.execute.result', payload: { result: { status: 'uncertain', message: 'Transport acknowledgement was lost', observation: null } } })
        return
      }
      const suppressEffect = options.noEffect || options.failFirstEffect && executeRequests.length === 1
      for (const action of actions) {
        if (!suppressEffect && action.type === 'input') values[Number(action.target.elementId.slice(6))] = options.wrongValue ? 'Wrong' : action.value
      }
      revision++
      const observation = snapshot()
      const result = { status: 'succeeded', message: 'Applied', observation: options.delayedReadback && revision === 1 ? before : observation,
        dispatch: 'sent', effect: suppressEffect ? 'not-observed' : options.resultEffect ?? 'satisfied', evidence: [{ kind: 'event-dispatched' }] }
      core.resolveRuntimeToolResult(task, { protocolVersion: 1, sessionId: 'form-run', requestId: message.requestId,
        type: message.type === 'page.execute.request' ? 'page.execute.result' : 'page.execute.batch.result',
        payload: { result: message.type === 'page.execute.request' ? result : {
          status: 'succeeded', results: actions.map(() => result), observation: result.observation,
        } } })
      if (options.pauseOnResult) core.suspendRuntimeTask(task)
    })
  }, { mode, model: 'deepseek-v4-flash', thinking: options.thinking ?? false }, options.taskInput ?? 'Fill Name Alice, Amount 001.2300 and City Paris', (text, execution) => { activities.push(text); if (execution) snapshots.push(execution) })
  task = { taskId: 'form-task', context }
  return { core, context, task, events, activities, values, model, snapshots, executeRequests }
}

it('reuses batched JEV mappings with a fresh observation after each action and one final model verification', async () => {
  const generate = vi.spyOn(FakeToolCallingModel.prototype, '_generate')
  const recorded = vi.spyOn(ModelObserver.prototype, 'record')
  const evaluate = vi.fn(async (request: JevRequest) => answerFor(request))
  const form = startForm('jev', evaluate)
  await form.core.run(form.context)
  expect(form.values).toEqual(['Alice', '001.2300', 'Paris'])
  expect(form.context.outcome).toBe('ready_for_submit')
  expect(evaluate).toHaveBeenCalledTimes(2)
  expect(generate).toHaveBeenCalledTimes(2)
  expect(form.events.filter(e => e.type === 'tool.request').map(e => e.type === 'tool.request' && e.message.type))
    .toEqual(['page.observe.request', 'page.execute.request', 'page.execute.request', 'page.execute.request'])
  expect(form.activities.some(t => t.includes('JEV 已转交主模型'))).toBe(true)
  expect(recorded.mock.calls.map(([sample]) => sample.purpose)).toEqual(['jev_plan', 'jev', 'jev', 'llm_verify'])
})

it('keeps the original Agent mode independent of Jev', async () => {
  const evaluate = vi.fn(async (request: JevRequest) => answerFor(request))
  const form = startForm('agent', evaluate)
  await form.core.run(form.context)
  expect(evaluate).not.toHaveBeenCalled()
  expect(form.activities.some(t => t.includes('JEV'))).toBe(false)
})

it('reobserves a JEV sent-unknown result and does not repeat an action whose effect happened', async () => {
  const form = startForm('jev', materialEvaluator(), false, { materialPlan: true, uncertainFirst: 'effect-happened' })

  await form.core.run(form.context)

  expect(form.values).toEqual(['Alice', '001.2300', 'Paris'])
  expect(form.context.outcome).toBe('ready_for_submit')
  expect(form.executeRequests.filter(request => request.elementId === 'field-0')).toHaveLength(1)
  expect(form.events.filter(event => event.type === 'tool.request' && event.message.type === 'page.observe.request').length).toBeGreaterThanOrEqual(2)
})

it('treats a lost execution acknowledgement as sent-unknown and reconciles the page effect', async () => {
  const recorded = vi.spyOn(ModelObserver.prototype, 'recordEvent')
  const form = startForm('jev', materialEvaluator(), false, { materialPlan: true, dropFirstResultAfterEffect: true })

  await form.core.run(form.context)
  expect(recorded.mock.calls.map(([event]) => event)).toContainEqual(expect.objectContaining({
    event: 'execution.result', details: expect.objectContaining({ status: 'uncertain', businessReadback: 'unknown' }),
  }))

  expect(form.values).toEqual(['Alice', '001.2300', 'Paris'])
  expect(form.context.outcome).toBe('ready_for_submit')
  expect(form.executeRequests.filter(request => request.elementId === 'field-0')).toHaveLength(1)
  expect(form.events.filter(event => event.type === 'tool.request' && event.message.type === 'page.observe.request').length).toBeGreaterThanOrEqual(2)
})

it('reobserves a JEV sent-unknown result and retries once with a new request id when its effect is absent', async () => {
  const form = startForm('jev', materialEvaluator(), false, { materialPlan: true, uncertainFirst: 'effect-absent' })

  await form.core.run(form.context)

  expect(form.values).toEqual(['Alice', '001.2300', 'Paris'])
  expect(form.context.outcome).toBe('ready_for_submit')
  const nameRequests = form.executeRequests.filter(request => request.elementId === 'field-0')
  expect(nameRequests).toHaveLength(2)
  expect(nameRequests[0]!.requestId).not.toBe(nameRequests[1]!.requestId)
})

it.each(['plan', 'generated_value'] as const)('repairs a goal-scoped %s gap in PLAN and resumes JEV Dispatch without ReAct recovery', async gapKind => {
  const material = {
    version: 1, request: 'Set Code to Zeta',
    values: [{ id: 'v-code', revision: 1, value: 'Zeta', source: 'user-request' }],
    goals: [{
      id: 'g-code', outcome: 'Code is Zeta', objectRef: 'Code', dependsOn: [], valueRefs: ['v-code'],
      fieldIntents: [{ id: 'intent-code', meaning: 'Code', valueRef: 'v-code' }], hints: ['Code uses Zeta'],
    }],
    gaps: [{ id: 'gap-code', goalIds: ['g-code'], kind: gapKind, detail: 'Resolve plan alignment' }],
    coverage: [{ requirement: 'Set Code to Zeta', goalIds: ['g-code'], gapIds: ['gap-code'] }],
  }
  const model = new FakeToolCallingModel({ toolCalls: [
    [{ id: 'plan', name: 'fill_plan', args: material }],
    [{ id: 'patch', name: 'fill_plan_patch', args: { baseVersion: 1, values: [], goals: [], gaps: [], resolvedGapIds: ['gap-code'] } }],
    [{ id: 'finish', name: 'finish_task', args: { kind: 'ready_for_submit', message: 'Code checked' } }],
  ] })
  const evaluate = vi.fn(async (request: JevRequest): Promise<JevResponse> => ({
    model: 'jev-test', usage: { input_tokens: 10, output_tokens: 1 },
    answers: Object.fromEntries(Object.entries(request.questions).map(([id, question]) => {
      const choice = Object.entries(question.criteria ?? {})
        .find(([candidateId, description]) => candidateId !== 'none' && description.includes('v-code'))?.[0] ?? 'c0'
      return [id, { type: 'choice', choice, confidence: 1,
        probabilities: Object.fromEntries(Object.keys(question.criteria ?? {}).map(key => [key, key === choice ? 1 : 0])) }]
    })),
  }))
  const core = new AgentCore({ model, jevEvaluate: evaluate, toolTimeoutMs: 500, pageWaitMs: 0, maxSteps: 8 })
  const recorded = vi.spyOn(ModelObserver.prototype, 'record')
  let revision = 0
  let value = ''
  const snapshot = () => pageObservationSchema.parse({
    page: { runtimeId: 'r', documentId: 'd', observationId: `o${revision}`, pageRevision: revision,
      url: 'https://example.test/form', title: 'Form' },
    state: 'ready', content: 'Code form', validationErrors: [], elements: [{
      handle: { documentId: 'd', observationId: `o${revision}`, pageRevision: revision, elementId: 'code' },
      tagName: 'input', role: 'textbox', accessibleName: 'Code', value,
      affordances: [{ action: 'input', source: 'native', evidence: [{ kind: 'native-editable' }] }],
    }],
  })
  let task!: RuntimeTask
  const context = core.createRun('patch-run', event => {
    if (event.type !== 'tool.request') return
    queueMicrotask(() => {
      if (event.message.type === 'page.observe.request') {
        core.resolveRuntimeToolResult(task, { protocolVersion: 1, sessionId: 'patch-run', requestId: event.message.requestId,
          type: 'page.observe.result', payload: { result: { status: 'succeeded', observation: snapshot() } } })
      } else if (event.message.type === 'page.execute.request') {
        const action = event.message.payload.action
        if (action.type === 'input') value = action.value
        revision++
        core.resolveRuntimeToolResult(task, { protocolVersion: 1, sessionId: 'patch-run', requestId: event.message.requestId,
          type: 'page.execute.result', payload: { result: { status: 'succeeded', message: 'Applied', observation: snapshot(),
            dispatch: 'sent', effect: 'satisfied', evidence: [{ kind: 'event-dispatched' }] } } })
      }
    })
  }, { mode: 'jev', model: 'deepseek-v4-flash', thinking: false }, 'Set Code to Zeta')
  task = { taskId: 'patch-task', context }

  await core.run(context)
  expect(value).toBe('Zeta')
  expect(context.outcome).toBe('ready_for_submit')
  expect(recorded.mock.calls.map(([entry]) => entry.purpose)).toContain('jev_plan_patch')
  expect(context.executionSnapshot?.llmRecoverCalls).toBe(0)
})

it('does not dispatch a late JEV answer after the user pauses', async () => {
  let release!: (response: JevResponse) => void
  let request: JevRequest | undefined
  let signal: AbortSignal | undefined
  const evaluate: JevEvaluator = (input, abort) => {
    request = input; signal = abort
    return new Promise(resolve => { release = resolve })
  }
  const form = startForm('jev', evaluate)
  const running = form.core.run(form.context)
  await vi.waitFor(() => expect(request).toBeDefined())
  form.core.suspendRuntimeTask({ taskId: 'task', context: form.context })
  expect(signal?.aborted).toBe(true)
  release(answerFor(request!))
  await running
  expect(form.values).toEqual(['', '', ''])
  expect(form.context.runOptions.mode).toBe('jev')
  expect(form.events.some(e => e.type === 'task.ready_for_submit')).toBe(false)
})

it('waits without ReAct on provider failure and preserves required-field completion guards in JEV mode', async () => {
  const recorded = vi.spyOn(ModelObserver.prototype, 'record')
  const evaluate = vi.fn(jevEvaluatorFor({ kind: 'timeout' }))
  const form = startForm('jev', evaluate, true)
  await form.core.run(form.context)
  expect(evaluate).toHaveBeenCalledTimes(1)
  expect(recorded.mock.calls.find(([entry]) => entry.purpose === 'jev')?.[0].output).toEqual({ status: 'failed', reasonCode: 'JEV_REQUEST_FAILED', responseAvailable: false })
  expect(form.context.waitingForUser).toBe(true)
  expect(form.events.some(e => e.type === 'task.ready_for_submit')).toBe(false)
  expect(form.context.executionSnapshot?.llmRecoverCalls).toBe(0)
})

it('does not enter ReAct when Dispatch confidence is below the acceptance threshold', async () => {
  const generate = vi.spyOn(FakeToolCallingModel.prototype, '_generate')
  const evaluate = vi.fn(async (request: JevRequest): Promise<JevResponse> => ({
    model: 'jev-1.13.0', usage: { input_tokens: 20, output_tokens: 1 },
    answers: Object.fromEntries(Object.entries(request.questions).map(([key, question]) => {
      const choices = Object.keys(question.criteria ?? {})
      const choice = choices[0]!
      return [key, { type: 'choice', choice, confidence: .6,
        probabilities: Object.fromEntries(choices.map((candidate, index) => [candidate,
          index === 0 ? .6 : .4 / Math.max(1, choices.length - 1)])) }]
    })),
  }))
  const form = startForm('jev', evaluate, false, { materialPlan: true, initialNavigation: true })

  await form.core.run(form.context)

  expect(form.context.waitingForUser).toBe(true)
  expect(form.context.outcome).not.toBe('failed')
  expect(form.events.filter(event => event.type === 'tool.request' && event.message.type === 'page.observe.request').length).toBeGreaterThan(1)
  expect(form.context.executionSnapshot?.llmRecoverCalls).toBe(0)
  expect(evaluate).toHaveBeenCalled()
  expect(form.activities.some(text => text.includes('LOW_CONFIDENCE'))).toBe(true)
  expect(generate).toHaveBeenCalledTimes(1)
})

it('parks a malformed injected JEV response as a protocol error without entering ReAct', async () => {
  const form = startForm('jev', jevEvaluatorFor({
    kind: 'missing-answer', select: () => 'unused', selectedProbability: .94, omit: () => true,
  }))

  await form.core.run(form.context)

  expect(form.context.waitingForUser).toBe(true)
  expect(form.context.executionSnapshot?.llmRecoverCalls).toBe(0)
  expect(form.activities.some(text => text.includes('PROVIDER_MALFORMED_RESPONSE'))).toBe(true)
})

it('reobserves a missing object binding once and terminates the unchanged stall without ReAct', async () => {
  const material = {
    version: 1,
    request: 'Update the saved line amount',
    values: [{ id: 'v-amount', revision: 1, value: '480', source: 'user-request' }],
    goals: [{
      id: 'g-line',
      outcome: 'The saved line amount is 480',
      objectRef: 'saved line',
      dependsOn: [],
      valueRefs: ['v-amount'],
      fieldIntents: [{ id: 'i-amount', meaning: 'Amount', valueRef: 'v-amount' }],
      hints: [],
      completion: 'object_state',
    }],
    gaps: [],
    coverage: [{ requirement: 'Update saved line', goalIds: ['g-line'], gapIds: [] }],
  }
  const model = new FakeToolCallingModel({ toolCalls: [[{ id: 'plan', name: 'fill_plan', args: material }]] })
  const evaluate = vi.fn()
  const events: AgentEvent[] = []
  const core = new AgentCore({ model, jevEvaluate: evaluate, toolTimeoutMs: 500, pageWaitMs: 0, maxSteps: 6 })
  let observations = 0
  let task!: RuntimeTask
  const context = core.createRun('binding-stall', event => {
    events.push(event)
    if (event.type !== 'tool.request' || event.message.type !== 'page.observe.request') return
    queueMicrotask(() => {
      const revision = ++observations
      const observation = pageObservationSchema.parse({
        page: {
          runtimeId: 'binding-r', documentId: 'binding-d', observationId: `binding-o${revision}`,
          pageRevision: revision, url: 'https://example.test/form', title: 'Form',
        },
        state: 'ready',
        content: 'Unchanged form',
        validationErrors: [],
        elements: [{
          handle: {
            documentId: 'binding-d', observationId: `binding-o${revision}`,
            pageRevision: revision, elementId: 'continue',
          },
          tagName: 'button', accessibleName: 'Continue', availableActions: ['click'],
        }],
      })
      core.resolveRuntimeToolResult(task, {
        protocolVersion: 1, sessionId: 'binding-stall', requestId: event.message.requestId,
        type: 'page.observe.result', payload: { result: { status: 'succeeded', observation } },
      })
    })
  }, { mode: 'jev', model: 'deepseek-v4-flash', thinking: false }, material.request)
  context.journal.recordObservation({ documentId: 'binding-d', observationId: 'binding-o0', pageRevision: 0, elementCount: 1 })
  context.journal.recordObjectBinding({
    materialVersion: 1, goalId: 'g-line', objectRef: 'saved line',
    ownerIdentity: 'missing-owner', ownerContext: 'saved line', anchors: ['480'],
  })
  task = { taskId: 'binding-stall-task', context }

  await core.run(context)

  expect(observations).toBe(2)
  expect(context.waitingForUser).toBe(true)
  expect(context.executionSnapshot?.llmRecoverCalls).toBe(0)
  expect(events.some(event => event.type === 'task.failed')).toBe(false)
  expect(evaluate).not.toHaveBeenCalled()
})

it('reports missing JEV configuration before any page action or main model inference', async () => {
  vi.stubEnv('TYPESAFE_API_KEY', '')
  const model = new FakeToolCallingModel({ toolCalls: [[]] })
  const inference = vi.spyOn(model, 'invoke')
  const events: AgentEvent[] = []
  const core = new AgentCore({ model, toolTimeoutMs: 20 })
  const run = core.createRun('run', e => events.push(e), { mode: 'jev', model: 'deepseek-v4-flash', thinking: false }, '填写说明')
  await core.run(run)
  expect(events).toContainEqual(expect.objectContaining({ type: 'task.failed', message: expect.stringContaining('TYPESAFE_API_KEY') }))
  expect(events.some(e => e.type === 'tool.request')).toBe(false)
  expect(inference).not.toHaveBeenCalled()
})

it('reports separate JEV calls, accepted decisions and confirmed atomic actions', async () => {
  const recorded = vi.spyOn(ModelObserver.prototype, 'recordEvent')
  const form = startForm('jev', async request => answerFor(request))
  await form.core.run(form.context)
  expect(form.snapshots.at(-1)).toMatchObject({
    engine: 'llm_verify', jevCalls: 2, jevAccepted: 3, jevActions: 3,
    jevDispatched: 3, jevReadbacks: 3, jevFallbacks: 0,
    llmPlanCalls: 1, llmRecoverCalls: 0, llmVerifyCalls: 1,
  })
  expect(recorded.mock.calls.map(([event]) => event)).toContainEqual(expect.objectContaining({
    event: 'execution.result',
    details: expect.objectContaining({ source: 'jev', decisionOrigin: 'jev_binding', sent: 1, confirmed: 1 }),
  }))
  expect(form.snapshots.every((s, i, all) => i === 0 || s.sequence > all[i - 1]!.sequence)).toBe(true)
})


it('reobserves an oversized page and continues JEV without ReAct', async () => {
  const form = startForm('jev', async request => answerFor(request), false, { largeFirst: true })
  await form.core.run(form.context)
  expect(form.values).toEqual(['Alice', '001.2300', 'Paris'])
  expect(form.activities.some(s => s.includes('重新观察'))).toBe(true)
  expect(form.snapshots.at(-1)).toMatchObject({ jevCalls: 2, jevActions: 3, llmPlanCalls: 1, llmRecoverCalls: 0, llmVerifyCalls: 1 })
})

it('does not count dispatched actions without observed effects as confirmed JEV actions', async () => {
  const form = startForm('jev', async request => answerFor(request), true, { noEffect: true })
  await form.core.run(form.context)
  expect(form.snapshots.at(-1)).toMatchObject({
    jevCalls: 1, jevAccepted: 2, jevActions: 0,
    jevDispatched: 1, jevReadbacks: 0, jevFallbacks: 0,
  })
  expect(form.values).toEqual(['', '', ''])
  expect(form.context.outcome).not.toBe('ready_for_submit')
})

it('confirms exact native field readbacks even when the SDK only reports dispatch', async () => {
  const form = startForm('jev', async request => answerFor(request), false, { resultEffect: 'not-applicable' })
  await form.core.run(form.context)
  expect(form.values).toEqual(['Alice', '001.2300', 'Paris'])
  expect(form.snapshots.at(-1)).toMatchObject({ jevActions: 3 })
})

it('rejects incorrect field readbacks even when the SDK reports a satisfied effect', async () => {
  const form = startForm('jev', async request => answerFor(request), false, { wrongValue: true, pauseOnResult: true })
  await form.core.run(form.context)
  expect(form.values).toEqual(['Wrong', '', ''])
  expect(form.snapshots.at(-1)).toMatchObject({ jevActions: 0 })
})

it('reconciles a delayed readback once and attributes it to the original JEV decision', async () => {
  const recorded = vi.spyOn(ModelObserver.prototype, 'recordEvent')
  const form = startForm('jev', jevEvaluatorFor({ kind: 'answers', select: materialOracle, selectedProbability: .94 }), false, { materialPlan: true, delayedReadback: true, resultEffect: 'not-applicable' })
  await form.core.run(form.context)
  expect(form.values).toEqual(['Alice', '001.2300', 'Paris'])
  expect(form.snapshots.at(-1)).toMatchObject({ jevActions: 3, jevDispatched: 3, jevReadbacks: 3 })
  expect(recorded.mock.calls.map(([event]) => event)).toContainEqual(expect.objectContaining({
    event: 'execution.readback',
    details: expect.objectContaining({
      source: 'jev', operationId: 'name', targetAlias: 'e1', confirmed: 1, businessReadback: 'satisfied',
    }),
  }))
})

it('records a readable safe JEV input and per-question decision evidence without prompt capture', async () => {
  vi.stubEnv('LANGFUSE_PUBLIC_KEY', 'test-public')
  vi.stubEnv('LANGFUSE_SECRET_KEY', 'test-secret')
  const spans: any[] = []
  vi.stubGlobal('fetch', vi.fn(async (_url, init) => {
    const body = JSON.parse(String(init?.body))
    spans.push(...body.resourceSpans.flatMap((resource: any) => resource.scopeSpans.flatMap((scope: any) => scope.spans)))
    return new Response('{}', { status: 200 })
  }))
  const recorded = vi.spyOn(ModelObserver.prototype, 'record')
  const form = startForm('jev', async request => answerFor(request))
  await form.core.run(form.context)
  const sample = recorded.mock.calls.find(([entry]) => entry.purpose === 'jev')?.[0]
  expect(sample?.input).toMatchObject({
    captureMode: 'summary',
    questions: expect.arrayContaining([expect.objectContaining({
      questionId: 'slot_name', operation: 'fill_field', target: 'Name', candidateCount: 3,
      candidates: expect.arrayContaining([expect.objectContaining({ choice: 'c0', id: 'e0', role: 'textbox' })]),
    })]),
  })
  const safeCandidate = (sample?.input as { questions: Array<{ candidates: Array<Record<string, unknown>> }> }).questions[0]!.candidates[0]!
  expect(safeCandidate).not.toHaveProperty('label')
  expect(safeCandidate).not.toHaveProperty('ownerLabel')
  expect(JSON.stringify(sample?.input)).not.toContain('Alice')
  const decision = spans.find(span => span.name === 'jev.decide')
  const wireInput = JSON.parse(decision.attributes.find((attribute: any) => attribute.key === 'langfuse.observation.input').value.stringValue)
  expect(wireInput.questions.flatMap((question: any) => question.candidates)
    .every((candidate: any) => !('label' in candidate) && !('ownerLabel' in candidate))).toBe(true)
  expect(sample?.output).toMatchObject({
    selections: expect.arrayContaining([expect.objectContaining({
      questionId: 'slot_name', candidateCount: 3, decisionClass: 'field_target', projectionStage: 'current_state',
      probability: .94, probabilities: expect.any(Object),
    })]),
  })
  const selection = (sample?.output as { selections: Array<{ runnerUpProbability: number; margin: number }> }).selections[0]!
  expect(selection.runnerUpProbability).toBeGreaterThan(0)
  expect(selection.margin).toBeCloseTo(.92)
})

it('does not hand an unsuccessful page action to execution ReAct or dispatch its queued recovery actions', async () => {
  const form = startForm('jev', async request => answerFor(request), false, { failFirstEffect: true, recoverName: true, extraRecoveryAction: true, maxSteps: 12 })
  await form.core.run(form.context)
  expect(form.values).toEqual(['', '', ''])
  expect(form.context.waitingForUser).toBe(true)
  expect(form.executeRequests).toHaveLength(1)
  expect(form.snapshots.at(-1)).toMatchObject({ llmPlanCalls: 1, llmRecoverCalls: 0, jevActions: 0 })
})

it.each([true, 'batch', 'effect'] as const)('does not dispatch targets or effects outside local recovery (%s)', async recoverOutside => {
  const form = startForm('jev', async request => answerFor(request), true, { recoverOutside, failFirstEffect: true })
  await form.core.run(form.context)
  const actions = form.events.flatMap(e => e.type === 'tool.request' && e.message.type === 'page.execute.request' ? [e.message.payload.action] : [])
  expect(actions[0]).toMatchObject({ type: 'input', target: { elementId: 'field-0' } })
  expect(actions.some(action => action.target?.elementId === 'outside' || action.expectedEffect?.target?.elementId === 'outside')).toBe(false)
  expect(form.context.outcome).not.toBe('ready_for_submit')
})

it('preserves the plan and counters across pause/resume while acquiring fresh handles', async () => {
  let release!: () => void
  let calls = 0
  const form = startForm('jev', async request => {
    calls++
    if (calls === 2) await new Promise<void>(resolve => { release = resolve })
    return answerFor(request)
  })
  const running = form.core.run(form.context)
  await vi.waitFor(() => expect(release).toBeDefined())
  form.core.suspendRuntimeTask(form.task)
  const channel = { sendStatus: () => true, resume: () => {}, pause: () => {}, sendActivity: () => {} } as unknown as RuntimeTaskChannel
  try { await form.core.resumeRuntimeTask(form.task, channel) } finally { release(); await running }
  expect(form.values).toEqual(['Alice', '001.2300', 'Paris'])
  expect(form.task.context.outcome).toBe('ready_for_submit')
  expect(form.snapshots.at(-1)).toMatchObject({ llmPlanCalls: 1, jevActions: 3, llmRecoverCalls: 0, llmVerifyCalls: 1 })
  expect(form.task.context.decisionAbort).not.toBe(form.context.decisionAbort)
})


it('counts confirmed in-flight execution even when pause arrives before the promise continuation', async () => {
  const form = startForm('jev', async request => answerFor(request), false, { pauseOnResult: true })
  await form.core.run(form.context)
  expect(form.values).toEqual(['Alice', '', ''])
  expect(form.snapshots.at(-1)).toMatchObject({ jevActions: 1, jevAccepted: 2 })
  expect(form.context.waitingForUser).toBe(true)
})


it('exports one episode root with task and terminal execution summary plus readable JEV choices', async () => {
  vi.stubEnv('LANGFUSE_PUBLIC_KEY', 'test-public')
  vi.stubEnv('LANGFUSE_SECRET_KEY', 'test-secret')
  vi.stubEnv('LANGFUSE_CAPTURE_PROMPTS', '1')
  const spans: any[] = []
  vi.stubGlobal('fetch', vi.fn(async (_url, init) => {
    const body = JSON.parse(String(init?.body))
    spans.push(...body.resourceSpans.flatMap((r: any) => r.scopeSpans.flatMap((s: any) => s.spans)))
    return new Response('{}', { status: 200 })
  }))
  const form = startForm('jev', async request => answerFor(request))
  await form.core.run(form.context)
  const roots = spans.filter(s => s.name === 'maycur-agent-run')
  expect(roots).toHaveLength(1)
  const attribute = (span: any, key: string) => JSON.parse(span.attributes.find((a: any) => a.key === key).value.stringValue)
  expect(attribute(roots[0], 'langfuse.observation.input')).toMatchObject({ mode: 'jev', task: expect.stringContaining('Alice') })
  expect(attribute(roots[0], 'langfuse.observation.output')).toMatchObject({ outcome: 'ready_for_submit', execution: { jevActions: 3 } })
  const decision = spans.find(s => s.name === 'jev.decide')
  expect(attribute(decision, 'langfuse.observation.output')).toMatchObject({
    answers: expect.any(Object), selections: expect.arrayContaining([expect.objectContaining({ label: 'Name', probability: .94 })]),
  })
  const selection = attribute(decision, 'langfuse.observation.output').selections[0]
  expect(selection.margin).toBeCloseTo(.92)
})


it.each([false, true])('finishes the root after final required-field guard (required=%s)', async required => {
  const finish = vi.spyOn(ModelObserver.prototype, 'finish')
  const form = startForm('agent', async request => answerFor(request), required, { plainCompletion: true })
  await form.core.run(form.context)
  expect(finish.mock.calls[0]?.[0]?.output).toMatchObject({ outcome: required ? 'waiting_user' : 'ready_for_submit' })
})

it.each(['click', 'pressKey'] as const)('keeps rewritten %s recovery actions inside the active owner scope', async actionType => {
  const handle = (elementId: string) => ({ documentId: 'owner-document', observationId: 'owner-observation', pageRevision: 0, elementId })
  const observation = pageObservationSchema.parse({
    page: { runtimeId: 'owner-runtime', documentId: 'owner-document', observationId: 'owner-observation', pageRevision: 0, url: 'https://example.test/owners', title: 'Owners' },
    state: 'ready', content: 'Department and unrelated project options', validationErrors: [],
    elements: [
      { handle: handle('department'), tagName: 'input', role: 'combobox', accessibleName: 'Department', value: '', control: { id: 'department-control', label: 'Department', value: '' }, state: { expanded: true, readOnly: true }, availableActions: ['click', 'pressKey'] },
      { handle: handle('department-option'), tagName: 'div', role: 'option', accessibleName: 'Finance', optionFor: 'department-control', availableActions: ['click'] },
      { handle: handle('foreign-owner'), tagName: 'input', role: 'combobox', accessibleName: 'Unrelated project', value: '', control: { id: 'foreign-control', label: 'Unrelated project', value: '' }, state: { expanded: false, readOnly: true }, availableActions: ['click'] },
      { handle: handle('foreign-finance'), tagName: 'div', role: 'option', accessibleName: 'Finance', optionFor: 'foreign-control', availableActions: ['click'] },
    ],
  })
  const model = new FakeToolCallingModel({ toolCalls: [
    [{ id: 'owner-plan', name: 'fill_plan', args: { goal: 'Choose Finance department', slots: [{ id: 'department', semanticName: 'Department', scope: '', value: 'Finance', dependsOn: [] }], unresolved: [] } }],
    [{ id: 'owner-recovery', name: 'execute_page_action', args: { action: { type: actionType, target: handle('department'), ...(actionType === 'pressKey' ? { key: 'Enter' } : {}) }, reason: 'Resolve only the current Department owner' } }],
    [{ id: 'owner-stop', name: 'finish_task', args: { kind: 'waiting_user', message: 'Department has no matching owned option' } }],
  ] })
  const evaluate = materialEvaluator()
  const core = new AgentCore({ model, jevEvaluate: evaluate, toolTimeoutMs: 500, pageWaitMs: 0, maxSteps: 5 })
  const dispatchedTargets: string[] = []
  let task: RuntimeTask
  const context = core.createRun('owner-run', event => {
    if (event.type !== 'tool.request') return
    const message = event.message
    queueMicrotask(() => {
      if (message.type === 'page.observe.request') {
        core.resolveRuntimeToolResult(task, { protocolVersion: 1, sessionId: 'owner-run', requestId: message.requestId, type: 'page.observe.result', payload: { result: { status: 'succeeded', observation } } })
      } else if (message.type === 'page.execute.request') {
        if (message.payload.action.target) dispatchedTargets.push(message.payload.action.target.elementId)
        core.resolveRuntimeToolResult(task, { protocolVersion: 1, sessionId: 'owner-run', requestId: message.requestId, type: 'page.execute.result', payload: { result: { status: 'succeeded', message: 'Dispatched', observation, dispatch: 'sent', effect: 'not-observed', evidence: [{ kind: 'event-dispatched' }] } } })
      }
    })
  }, { mode: 'jev', model: 'deepseek-v4-flash', thinking: false }, 'Choose Finance for Department')
  task = { taskId: 'owner-task', context }
  await core.run(context)
  expect(dispatchedTargets).not.toContain('foreign-finance')
  expect(dispatchedTargets.every(target => ['department', 'department-option'].includes(target))).toBe(true)
  expect(context.executionSnapshot?.llmRecoverCalls).toBe(0)
})

it('reobserves an opened dropdown with missing owned options without entering local ReAct recovery', async () => {
  const model = new FakeToolCallingModel({ toolCalls: [
    [{ id: 'plan', name: 'fill_plan', args: { goal: 'Choose Department', slots: [{ id: 'Department', semanticName: 'Department', scope: '', value: 'Finance', dependsOn: [] }], unresolved: [] } }],
    [{ id: 'must-not-run', name: 'finish_task', args: { kind: 'waiting_user', message: 'unexpected recovery' } }],
  ] })
  const evaluate = materialEvaluator()
  const core = new AgentCore({ model, jevEvaluate: evaluate, toolTimeoutMs: 500, pageWaitMs: 0, maxSteps: 5 })
  let revision = 0
  let expanded = false
  const observation = () => pageObservationSchema.parse({
    page: { runtimeId: 'r', documentId: 'd', observationId: `o${revision}`, pageRevision: revision, url: 'https://example.test/form', title: 'Form' },
    state: 'ready', content: 'Department', validationErrors: [], elements: [{
      handle: { documentId: 'd', observationId: `o${revision}`, pageRevision: revision, elementId: 'department' },
      tagName: 'input', role: 'combobox', accessibleName: 'Department', value: '',
      control: { id: 'department-control', label: 'Department', value: '' },
      state: { readOnly: true, expanded }, availableActions: ['click', 'input'],
    }],
  })
  let task!: RuntimeTask
  const events: AgentEvent[] = []
  const context = core.createRun('missing-owner-run', event => {
    events.push(event)
    if (event.type !== 'tool.request') return
    queueMicrotask(() => {
      if (event.message.type === 'page.observe.request') {
        core.resolveRuntimeToolResult(task, { protocolVersion: 1, sessionId: 'missing-owner-run', requestId: event.message.requestId,
          type: 'page.observe.result', payload: { result: { status: 'succeeded', observation: observation() } } })
      } else if (event.message.type === 'page.execute.request') {
        expanded = true
        revision++
        core.resolveRuntimeToolResult(task, { protocolVersion: 1, sessionId: 'missing-owner-run', requestId: event.message.requestId,
          type: 'page.execute.result', payload: { result: { status: 'succeeded', message: 'Opened', observation: observation(), dispatch: 'sent', effect: 'not-observed', evidence: [{ kind: 'event-dispatched' }] } } })
      }
    })
  }, { mode: 'jev', model: 'deepseek-v4-flash', thinking: false }, 'Choose Finance for Department')
  task = { taskId: 'missing-owner-task', context }

  await core.run(context)

  expect(context.executionSnapshot?.llmRecoverCalls).toBe(0)
  expect(events.filter(event => event.type === 'tool.request' && event.message.type === 'page.observe.request').length).toBeGreaterThanOrEqual(2)
})

it('reobserves a classified missing surface without entering local ReAct recovery', async () => {
  const generate = vi.spyOn(FakeToolCallingModel.prototype, '_generate')
  const form = startForm('jev', async request => ({ model: 'jev-1.13.0', usage: { input_tokens: 20, output_tokens: 1 }, answers: Object.fromEntries(Object.entries(request.questions).map(([key, question]) => [key, {
    type: 'choice', choice: 'no_match', confidence: 1, probabilities: Object.fromEntries(Object.keys(question.criteria ?? {}).map(choice => [choice, choice === 'no_match' ? 1 : 0])),
  }])) }), false, { plainCompletion: true })
  await form.core.run(form.context)
  const lastHumanPayloads = generate.mock.calls.map(([messages]) => {
    const human = messages.filter(message => message.getType() === 'human').at(-1)
    try { return JSON.parse(String(human?.content)) } catch { return {} }
  })
  expect(form.context.executionSnapshot?.llmRecoverCalls).toBe(0)
  expect(lastHumanPayloads.every(payload => payload.localRecovery === undefined)).toBe(true)
  expect(form.events.filter(event => event.type === 'tool.request' && event.message.type === 'page.observe.request').length).toBeGreaterThanOrEqual(2)
})


it('interprets three resumed free-text answers in PLAN patches without replanning or writing instructions into fields', async () => {
  const initial = structuredClone(materialPlan)
  initial.values = []
  initial.goals.forEach(goal => { goal.valueRefs = []; goal.fieldIntents = []; goal.dependsOn = [] })
  const gaps = ['name', 'amount', 'city'].map(id => ({
    id: `gap-${id}`, goalIds: [id], kind: 'user_fact' as const, detail: `Missing ${id}`,
    question: { text: `What is ${id}?`, options: [] },
  }))
  const planned = { ...initial, gaps }
  const patches = materialPlan.goals.map((goal, index) => ({
    baseVersion: index + 1,
    values: [{ ...materialPlan.values[index]!, source: index === 1 ? 'agent-estimate' : 'user-answer' }],
    goals: [{ ...goal, dependsOn: [] }], gaps: [], resolvedGapIds: [`gap-${goal.id}`],
  }))
  const model = new FakeToolCallingModel({ toolCalls: [
    [{ id: 'initial', name: 'fill_plan', args: planned }],
    ...patches.map((args, i) => [{ id: `patch-${i}`, name: 'fill_plan_patch', args }]),
  ] })
  const calls = vi.spyOn(ModelObserver.prototype, 'record')
  const form = startForm('jev', jevEvaluatorFor({ kind: 'answers', select: materialOracle, selectedProbability: .94 }), false, { model })
  const channel = { sendStatus: () => true, resume: () => {}, pause: () => {}, sendActivity: () => {} } as unknown as RuntimeTaskChannel
  form.context.askUser = () => true
  await form.core.run(form.context)
  expect(form.context.waitingForUser).toBe(true)
  for (const [index, value] of ['Alice', 'Please estimate the amount for me', 'Paris'].entries()) {
    await form.core.resumeRuntimeTask(form.task, channel, undefined, { questionId: gaps[index]!.id, source: 'free_text', value })
    expect(form.values.slice(0, index + 1)).toEqual(['Alice', '001.2300', 'Paris'].slice(0, index + 1))
  }
  expect(form.task.context.outcome).toBe('ready_for_submit')
  expect(form.task.context.jevState?.material?.version).toBe(4)
  expect(form.task.context.jevState?.material?.gaps).toEqual([])
  expect(calls.mock.calls.map(([entry]) => entry.purpose).filter(p => p.startsWith('jev_plan')))
    .toEqual(['jev_plan', 'jev_plan_patch', 'jev_plan_patch', 'jev_plan_patch'])
  expect(form.task.context.executionSnapshot?.llmRecoverCalls).toBe(0)
})


it.each(['reference', 'schema'])('repairs an invalid %s PLAN before executing the page and never enters ReAct', async kind => {
  const invalid = structuredClone(materialPlan)
  if (kind === 'reference') invalid.goals[0]!.valueRefs = ['missing-value']
  else (invalid as any).version = 'invalid'
  const model = new FakeToolCallingModel({ toolCalls: [
    [{ id: 'bad', name: 'fill_plan', args: invalid }],
    [{ id: 'repaired', name: 'fill_plan', args: materialPlan }],
  ] })
  const calls = vi.spyOn(ModelObserver.prototype, 'record')
  const events = vi.spyOn(ModelObserver.prototype, 'recordEvent')
  const form = startForm('jev', jevEvaluatorFor({ kind: 'answers', select: materialOracle, selectedProbability: .94 }), false, { model })
  await form.core.run(form.context)
  expect(form.values).toEqual(['Alice', '001.2300', 'Paris'])
  expect(form.context.outcome).toBe('ready_for_submit')
  expect(form.context.executionSnapshot?.llmRecoverCalls).toBe(0)
  expect(calls.mock.calls.map(([entry]) => entry.purpose).filter(p => p !== 'jev'))
    .toEqual(['jev_plan', 'jev_plan'])
  const issues = events.mock.calls.find(([event]) => event.event === 'jev.plan.invalid')?.[0].details?.issues
  expect(issues).toEqual(expect.arrayContaining([expect.objectContaining({ path: expect.any(String) })]))
})

it('parks persistently invalid PLAN without a ReAct loop or page side effects', async () => {
  const invalid = structuredClone(materialPlan)
  invalid.goals[0]!.valueRefs = ['missing-value']
  const model = new FakeToolCallingModel({ toolCalls: [[{ id: 'bad', name: 'fill_plan', args: invalid }]] })
  const form = startForm('jev', jevEvaluatorFor({ kind: 'answers', select: materialOracle, selectedProbability: .94 }), false, { model })
  await form.core.run(form.context)
  expect(form.context.waitingForUser).toBe(true)
  expect(form.context.outcome).not.toBe('failed')
  expect(form.executeRequests).toEqual([])
  expect(form.context.jevState?.plannerCalls).toBe(2)
  expect(form.context.executionSnapshot?.llmRecoverCalls).toBe(0)
})

it.each(['cancel', 'expired'] as const)('does not replan or execute a %s user answer', async reason => {
  const material = structuredClone(materialPlan)
  material.values = material.values.filter(value => value.id !== 'v-name')
  material.goals[0]!.valueRefs = []; material.goals[0]!.fieldIntents = []
  const model = new FakeToolCallingModel({ toolCalls: [[{ id: 'plan', name: 'fill_plan', args: { ...material,
    gaps: [{ id: 'gap-name', kind: 'user_fact', goalIds: ['name'], detail: 'Name missing', question: { text: 'Name?', options: [] } }],
  } }]] })
  const form = startForm('jev', jevEvaluatorFor({ kind: 'answers', select: materialOracle, selectedProbability: .94 }), false, { model })
  form.context.askUser = () => true
  await form.core.run(form.context)
  const before = form.executeRequests.length
  const calls = form.task.context.jevState!.plannerCalls
  const channel = { sendStatus: () => true, resume: () => {}, pause: () => {}, sendActivity: () => {} } as unknown as RuntimeTaskChannel
  await form.core.resumeRuntimeTask(form.task, channel, undefined, { questionId: reason === 'cancel' ? 'gap-name' : 'obsolete-question', value: 'overwrite', source: reason === 'cancel' ? 'cancel' : 'free_text' })
  expect(form.task.context.jevState!.plannerCalls).toBe(calls)
  expect(form.executeRequests).toHaveLength(before)
})


it('retries invalid PLAN once on explicit continue without inventing facts or entering ReAct', async () => {
  const invalid = structuredClone(materialPlan)
  invalid.goals[0]!.valueRefs = ['missing-value']
  const model = new FakeToolCallingModel({ toolCalls: [
    [{ id: 'bad1', name: 'fill_plan', args: invalid }],
    [{ id: 'bad2', name: 'fill_plan', args: invalid }],
    [{ id: 'fixed', name: 'fill_plan', args: materialPlan }],
  ] })
  const form = startForm('jev', jevEvaluatorFor({ kind: 'answers', select: materialOracle, selectedProbability: .94 }), false, { model })
  await form.core.run(form.context)
  expect(form.context.waitingForUser).toBe(true)
  const facts = form.context.jevState!.factsVersion
  const channel = { sendStatus: () => true, resume: () => {}, pause: () => {}, sendActivity: () => {} } as unknown as RuntimeTaskChannel
  await form.core.resumeRuntimeTask(form.task, channel)
  expect(form.task.context.outcome).toBe('ready_for_submit')
  expect(form.values).toEqual(['Alice', '001.2300', 'Paris'])
  expect(form.task.context.jevState!.factsVersion).toBe(facts)
  expect(form.task.context.jevState!.plannerCalls).toBe(3)
  expect(form.task.context.executionSnapshot?.llmRecoverCalls).toBe(0)
})


it('finishes after low confidence when fresh observation exposes the requested fields', async () => {
  const formOptions = { materialPlan: true, initialNavigation: true }
  const evaluate = vi.fn(async (request: JevRequest): Promise<JevResponse> => {
    formOptions.initialNavigation = false
    return { model: 'jev-test', usage: { input_tokens: 20, output_tokens: 1 },
      answers: Object.fromEntries(Object.entries(request.questions).map(([id, question]) => {
        const choices = Object.keys(question.criteria ?? {})
        return [id, { type: 'choice', choice: choices[0]!, confidence: .55,
          probabilities: gradedProbabilities(choices, choices[0]!, .55) }]
      })),
    }
  })
  const form = startForm('jev', evaluate, false, formOptions)
  await form.core.run(form.context)
  expect(form.context.outcome, JSON.stringify(form.activities)).toBe('ready_for_submit')
  expect(form.values).toEqual(['Alice', '001.2300', 'Paris'])
  expect(evaluate.mock.calls.length).toBeGreaterThan(0)
  expect(form.activities.some(text => text.includes('LOW_CONFIDENCE'))).toBe(true)
  expect(form.context.executionSnapshot?.llmRecoverCalls).toBe(0)
  expect(form.events.filter(event => event.type === 'tool.request' && event.message.type === 'page.observe.request').length).toBeGreaterThan(1)
})


it('does not count the same unresolved answer from another source as new facts or another PLAN attempt', async () => {
  const initial = structuredClone(materialPlan)
  initial.values = []; initial.goals.forEach(goal => { goal.valueRefs = []; goal.fieldIntents = [] })
  const planned = { ...initial, gaps: [{ id: 'q', kind: 'user_fact', goalIds: initial.goals.map(goal => goal.id), detail: 'Missing values', question: { text: 'Name?', options: [] } }] }
  const model = new FakeToolCallingModel({ toolCalls: [
    [{ id: 'plan', name: 'fill_plan', args: planned }],
    [{ id: 'bad', name: 'fill_plan_patch', args: { baseVersion: 1, values: [], goals: [{ ...initial.goals[0], valueRefs: ['missing'] }], gaps: [], resolvedGapIds: [] } }],
  ] })
  const form = startForm('jev', vi.fn(), false, { model })
  form.context.askUser = () => true
  const channel = { sendStatus: () => true, resume: () => {}, pause: () => {}, sendActivity: () => {} } as unknown as RuntimeTaskChannel
  await form.core.run(form.context)
  await form.core.resumeRuntimeTask(form.task, channel, undefined, { questionId: 'q', source: 'free_text', value: 'Hello' })
  const state = form.task.context.jevState!
  const facts = state.factsVersion; const calls = state.plannerCalls
  await form.core.resumeRuntimeTask(form.task, channel, undefined, { questionId: 'q', source: 'option', optionId: 'hello', value: 'Hello' })
  expect(state.plannerCalls).toBe(calls)
  expect(state.factsVersion).toBe(facts)
  expect(form.executeRequests).toEqual([])
})


it('preserves host decision identity in observations after removing it from provider state', async () => {
  const recorded = vi.spyOn(ModelObserver.prototype, 'record')
  const requests: JevRequest[] = []
  const evaluate = jevEvaluatorFor({ kind: 'answers', selectedProbability: .94,
    select: ({ criteria }) => Object.entries(criteria).find(([, raw]) => raw.includes('Open editor'))?.[0]
      ?? Object.keys(criteria).find(key => key !== 'none')! })
  const form = startForm('jev', async request => {
    requests.push(structuredClone(request))
    return evaluate(request)
  }, false, { materialPlan: true, initialNavigation: true, maxSteps: 2 })
  await form.core.run(form.context)
  const call = recorded.mock.calls.find(([entry]) => entry.purpose === 'jev_dispatch_action')?.[0]
  expect(requests[0]!.state).not.toHaveProperty('materialVersion')
  expect(call).toMatchObject({ taskRevision: 1, goalId: 'name', valueRevisions: { 'v-name': 1 },
    projectionSummary: { questionKind: 'dispatch', observationId: 'o0' } })
  expect(call?.input).toMatchObject({ state: { taskRevision: 1, goalId: 'name' } })
})

it.each([
  { probability: .94, reasonCode: 'NOT_APPLICABLE' },
  { probability: .6, reasonCode: 'LOW_CONFIDENCE' },
])('distinguishes a confident feasibility refusal from low confidence in JEV observations ($probability)', async ({ probability, reasonCode }) => {
  const recorded = vi.spyOn(ModelObserver.prototype, 'record')
  const evaluate: JevEvaluator = async request => ({
    model: 'jev-test', usage: { input_tokens: 10, output_tokens: 1 },
    answers: Object.fromEntries(Object.entries(request.questions).map(([id, question]) => {
      const choices = Object.keys(question.criteria ?? {})
      const choice = id.startsWith('feasible_') ? 'no' : choices.find(key => key !== 'none')!
      return [id, { type: 'choice', choice, confidence: probability,
        probabilities: gradedProbabilities(choices, choice, id.startsWith('feasible_') ? probability : .94) }]
    })),
  })
  const form = startForm('jev', evaluate, false, { materialPlan: true, initialNavigation: true })
  await form.core.run(form.context)
  const call = recorded.mock.calls.find(([entry]) => entry.purpose === 'jev_dispatch_action')?.[0]
  expect(call?.output).toMatchObject({ selections: expect.arrayContaining([
    expect.objectContaining({ questionId: 'feasible_c0', status: 'rejected', reasonCode }),
  ]) })
  expect(form.executeRequests).toEqual([])
  expect(form.context.waitingForUser).toBe(true)
  expect(form.context.executionSnapshot?.llmRecoverCalls).toBe(0)
})


it.each([false, true])('passes the selected thinking configuration to the JEV planner (%s)', async thinking => {
  const bind = vi.spyOn(FakeToolCallingModel.prototype, 'bindTools')
  const form = startForm('jev', materialEvaluator(), false, { materialPlan: true, thinking })
  await form.core.run(form.context)
  const planBindings = bind.mock.calls.filter(([tools]) => tools.some(tool => (tool as { name?: string }).name === 'fill_plan'))
  expect(planBindings).toHaveLength(1)
  expect((planBindings[0] as unknown[])[1]).toMatchObject({ tool_choice: thinking ? 'auto' : 'fill_plan' })
  expect(form.values).toEqual(['Alice', '001.2300', 'Paris'])
  expect(form.context.outcome).toBe('ready_for_submit')
})


it.each([false, true])('reconciles the last lost receipt while preserving required-field guards (required=%s)', async required => {
  const material = { ...materialPlan, request: 'Fill Name Alice', values: [materialPlan.values[0]!],
    goals: [materialPlan.goals[0]!], coverage: [{ requirement: 'Fill Name Alice', goalIds: ['name'], gapIds: [] }] }
  const model = new FakeToolCallingModel({ toolCalls: [[{ id: 'plan', name: 'fill_plan', args: material }]] })
  const form = startForm('jev', materialEvaluator(), required, {
    materialPlan: true, dropFirstResultAfterEffect: true, model, taskInput: material.request,
  })
  await form.core.run(form.context)
  expect(form.values).toEqual(['Alice', '', ''])
  expect(form.executeRequests).toHaveLength(1)
  expect(form.context.lastActionStatus).toBe('uncertain')
  expect(form.context.jevState?.unresolvedActions.size).toBe(0)
  if (required) {
    expect(form.context.waitingForUser).toBe(true)
    expect(form.events.some(event => event.type === 'task.ready_for_submit')).toBe(false)
  } else expect(form.context.outcome).toBe('ready_for_submit')
})

it('does not let an ordinary Agent finish claim bypass an unknown action receipt', async () => {
  const model = new FakeToolCallingModel({ toolCalls: [[{ id: 'finish', name: 'finish_task',
    args: { kind: 'ready_for_submit', message: 'Claimed done' } }]] })
  const form = startForm('agent', materialEvaluator(), false, { model })
  form.context.lastActionStatus = 'uncertain'
  await form.core.run(form.context)
  expect(form.context.waitingForUser).toBe(true)
  expect(form.events.some(event => event.type === 'task.ready_for_submit')).toBe(false)
  expect(form.context.lastActionStatus).toBe('uncertain')
})

it.each([false, true])('routes conflicting field intents to PLAN patch without sending the conflicting value (empty patch=%s)', async emptyPatch => {
  const goal = { ...materialPlan.goals[1]!, dependsOn: [], valueRefs: ['v-amount', 'v-unit'],
    fieldIntents: [{ id: 'i-amount', meaning: 'Amount', valueRef: 'v-amount' }, { id: 'i-unit', meaning: 'Amount unit', valueRef: 'v-unit' }] }
  const initial = { version: 1, request: 'Set amount to 001.2300 USD',
    values: [materialPlan.values[1]!, { id: 'v-unit', revision: 1, value: 'USD', source: 'user-request' }],
    goals: [goal], gaps: [], coverage: [{ requirement: 'Set amount to 001.2300 USD', goalIds: ['amount'], gapIds: [] }] }
  const model = new FakeToolCallingModel({ toolCalls: [
    [{ id: 'plan', name: 'fill_plan', args: initial }],
    [{ id: 'patch', name: 'fill_plan_patch', args: { baseVersion: 1, values: [], goals: emptyPatch ? [] : [{ ...goal,
      valueRefs: ['v-amount'], fieldIntents: [goal.fieldIntents[0]!] }], gaps: [], resolvedGapIds: [] } }],
  ] })
  const calls = vi.spyOn(ModelObserver.prototype, 'record')
  const evaluate: JevEvaluator = async request => ({ model: 'injected-wrong-high', usage: { input_tokens: 1, output_tokens: 1 },
    answers: Object.fromEntries(Object.entries(request.questions).map(([id,q]) => {
      const choice = id.startsWith('feasible_') || id === 'readback_matches_goal' ? 'yes' : 'c0'
      return [id, { type: 'choice', choice, confidence: .95, probabilities: gradedProbabilities(Object.keys(q.criteria!), choice, .95) }]
    })) })
  const form = startForm('jev', evaluate, false, { model, taskInput: initial.request, formOwner: true })
  await form.core.run(form.context)
  expect(form.values).toEqual(['', '001.2300', ''])
  expect(form.executeRequests).toHaveLength(1)
  expect(calls.mock.calls.map(([entry]) => entry.purpose).filter(p => p.startsWith('jev_plan'))).toEqual(['jev_plan', 'jev_plan_patch'])
  expect(form.context.executionSnapshot?.llmRecoverCalls).toBe(0)
  if (emptyPatch) {
    expect(form.context.waitingForUser).toBe(true)
    expect(form.context.jevState?.material?.version).toBe(1)
  } else {
    expect(form.context.outcome).toBe('ready_for_submit')
    expect(form.context.jevState?.material?.version).toBe(2)
  }
})
