import { afterEach, expect, it, vi } from 'vitest'
import { AgentCore, type RunContext, type RuntimeTask } from '../src/server/agent.js'
import { pageObservationSchema, type RuntimePageAction } from '../src/shared/page-protocol.js'
import type { JevRequest, JevResponse } from '../src/server/jev-client.js'
import type { ToolMessage } from '../src/shared/protocol.js'
import { ModelObserver } from '../src/server/model-observer.js'

afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks() })

it.each([false, true])('Gate IO respects capturePrompts on success and failure (capture=%s)', async capture => {
  vi.stubEnv('LANGFUSE_CAPTURE_PROMPTS', capture ? '1' : '0')
  const record = vi.spyOn(ModelObserver.prototype, 'record')
  for (const fails of [false, true]) {
    const core = new AgentCore({ jevEvaluate: async request => {
      if (fails) throw new Error('provider unavailable: private-error-marker')
      return answer(request)
    } })
    let context!: RunContext
    context = core.createRun(`gate-private-${fails}`, event => {
      if (event.type !== 'tool.request') return
      queueMicrotask(() => context.gateway.resolve({
        protocolVersion: 1, sessionId: event.message.sessionId, requestId: event.message.requestId,
        type: 'page.execute.result', payload: { result: { status: 'succeeded', message: 'done', dispatch: 'sent',
          effect: 'satisfied', evidence: [], observation } },
      }))
    }, { mode: 'scripted', model: 'deepseek-v4-pro', thinking: false, gateEnabled: true },
    'private-task-marker', undefined, undefined, undefined, undefined, () => true)
    context.latestObservation = observation
    await core.runScripted(context, async port => { await port.execute({ type: 'input', target: observation.elements[0]!.handle, value: 'private-value-marker' }) })
  }
  const entries = record.mock.calls.map(([entry]) => entry).filter(entry => entry.purpose === 'jev_gate')
  expect(entries).toHaveLength(2)
  expect(entries[1]!.failure).toBe('JEV_REQUEST_FAILED')
  expect(JSON.stringify(entries)).not.toContain('private-error-marker')
  for (const entry of entries) {
    expect(entry.callIndex).toBe(1)
    expect(JSON.stringify(entry.input).includes('private-task-marker')).toBe(capture)
    expect(JSON.stringify(entry.input).includes('private-value-marker')).toBe(capture)
    if (!capture) expect(entry.input).toMatchObject({ captureMode: 'summary' })
  }
  if (!capture) expect(entries[0]!.output).toMatchObject({ captureMode: 'summary' })
})

const observation = pageObservationSchema.parse({
  page: { runtimeId: 'r', documentId: 'd', observationId: 'o1', pageRevision: 1, url: 'https://example.test', title: 'Form' },
  state: 'ready', content: '', validationErrors: [],
  elements: [{ handle: { documentId: 'd', observationId: 'o1', pageRevision: 1, elementId: 'field' },
    tagName: 'input', accessibleName: 'Reference', value: '', availableActions: ['input'] }],
})
const action: RuntimePageAction = { type: 'input', target: observation.elements[0]!.handle, value: '123' }
const answer = (request: JevRequest): JevResponse => ({
  model: 'jev-test', usage: { input_tokens: 10, output_tokens: 2 },
  answers: Object.fromEntries(Object.entries(request.questions).map(([id, question]) => {
    const choice = id === 'repeat_judgment' ? 'needed' : 'ordinary'
    return [id, { type: 'choice', choice, confidence: 1,
      probabilities: Object.fromEntries(Object.keys(question.criteria ?? {}).map(key => [key, key === choice ? 1 : 0])) }]
  })),
})

it.each(['scripted', 'agent', 'jev'] as const)('guards a %s page action only when the independent Gate switch is on', async mode => {
  const evaluate = vi.fn(async (request: JevRequest) => answer(request))
  const core = new AgentCore({ jevEvaluate: evaluate })
  const requests: ToolMessage[] = []
  let context: ReturnType<AgentCore['createRun']>
  context = core.createRun('gate-session', event => {
    if (event.type !== 'tool.request') return
    requests.push(event.message)
    queueMicrotask(() => context.gateway.resolve({
      protocolVersion: 1, sessionId: event.message.sessionId, requestId: event.message.requestId,
      type: 'page.execute.result', payload: { result: {
        status: 'succeeded', message: 'done', dispatch: 'sent', effect: 'satisfied', evidence: [], observation,
      } },
    }))
  }, { mode, model: 'deepseek-v4-pro', thinking: false, gateEnabled: true }, 'Set reference')
  context.latestObservation = observation
  await core.runScripted(context, async port => { await port.execute(action) })
  expect(evaluate).toHaveBeenCalledOnce()
  expect(Object.keys(evaluate.mock.calls[0]![0].questions)).toEqual(['risk_judgment'])
  expect(requests.map(request => request.type)).toEqual(['page.execute.request'])

  const offEvaluate = vi.fn(async (request: JevRequest) => answer(request))
  const offCore = new AgentCore({ jevEvaluate: offEvaluate })
  let offContext: ReturnType<AgentCore['createRun']>
  offContext = offCore.createRun('gate-off-session', event => {
    if (event.type !== 'tool.request') return
    queueMicrotask(() => offContext.gateway.resolve({
      protocolVersion: 1, sessionId: event.message.sessionId, requestId: event.message.requestId,
      type: 'page.execute.result', payload: { result: {
        status: 'succeeded', message: 'done', dispatch: 'sent', effect: 'satisfied', evidence: [], observation,
      } },
    }))
  }, { mode, model: 'deepseek-v4-pro', thinking: false, gateEnabled: false }, 'Set reference')
  offContext.latestObservation = observation
  await offCore.runScripted(offContext, async port => { await port.execute(action) })
  expect(offEvaluate).not.toHaveBeenCalled()
})

it('does not dispatch a targetless action when Gate evaluation fails', async () => {
  const evaluate = vi.fn().mockRejectedValue(new Error('provider down'))
  const core = new AgentCore({ jevEvaluate: evaluate })
  const requests: ToolMessage[] = []
  const questions: unknown[] = []
  const context = core.createRun('gate-failure', event => {
    if (event.type === 'tool.request') requests.push(event.message)
  }, { mode: 'scripted', model: 'deepseek-v4-pro', thinking: false, gateEnabled: true },
  'Scroll', undefined, undefined, undefined, undefined, question => { questions.push(question); return true })
  context.latestObservation = observation
  await core.runScripted(context, async port => { await port.execute({ type: 'scroll', direction: 'down', amount: 100 }) })
  expect(requests).toHaveLength(0)
  expect(questions).toHaveLength(1)
  expect(context.waitingForUser).toBe(true)
})

it('returns a mechanical already-satisfied action as successful without dispatching it again', async () => {
  const evaluate = vi.fn(async (request: JevRequest) => answer(request))
  const core = new AgentCore({ jevEvaluate: evaluate })
  const requests: ToolMessage[] = []
  let context!: RunContext
  context = core.createRun('gate-already-satisfied', event => {
    if (event.type === 'tool.request') requests.push(event.message)
  }, { mode: 'agent', model: 'deepseek-v4-pro', thinking: false, gateEnabled: true }, 'Set reference')
  context.latestObservation = structuredClone({ ...observation, elements: [{ ...observation.elements[0]!, value: '123' }] })
  const request = (core as unknown as { request: (context: RunContext, command: unknown) => Promise<unknown> }).request.bind(core)
  const first = await request(context, { type: 'page.execute.request', payload: { action } })
  const second = await request(context, { type: 'page.execute.request', payload: { action } })
  expect(first).toMatchObject({ status: 'succeeded', dispatch: 'not-sent', effect: 'satisfied' })
  expect(second).toMatchObject({ status: 'succeeded', dispatch: 'not-sent', effect: 'satisfied' })
  expect(String((first as { message?: string }).message)).toContain('已满足')
  expect(requests).toHaveLength(0)
  expect(evaluate).not.toHaveBeenCalled()
  expect(context.waitingForUser).toBe(false)
})

it.each([false, true])('handles a targetless Gate approval after a fresh observation (changed=%s)', async changed => {
  const evaluate = vi.fn().mockRejectedValue(new Error('provider down'))
  const core = new AgentCore({ jevEvaluate: evaluate, toolTimeoutMs: 1_000 })
  const requests: ToolMessage[] = []
  const fresh = structuredClone(observation)
  fresh.page.observationId = 'o2'
  fresh.page.pageRevision = 2
  fresh.elements[0]!.handle.observationId = 'o2'
  fresh.elements[0]!.handle.pageRevision = 2
  if (changed) fresh.elements[0]!.value = 'Changed by user'
  let task!: RuntimeTask
  const context = core.createRun('gate-targetless-resume', event => {
    if (event.type !== 'tool.request') return
    requests.push(event.message)
    queueMicrotask(() => task.recovery?.gateway.resolve({
      protocolVersion: 1, sessionId: event.message.sessionId, requestId: event.message.requestId,
      type: event.message.type === 'page.observe.request' ? 'page.observe.result' : 'page.execute.result',
      payload: { result: event.message.type === 'page.observe.request'
        ? { status: 'succeeded', observation: fresh }
        : { status: 'succeeded', message: 'Applied', observation: fresh,
          dispatch: 'sent', effect: 'satisfied', evidence: [] } },
    } as Parameters<NonNullable<typeof task.recovery>['gateway']['resolve']>[0]))
  }, { mode: 'scripted', model: 'deepseek-v4-pro', thinking: false, gateEnabled: true },
  'Scroll', undefined, undefined, undefined, undefined, () => true)
  context.latestObservation = observation
  task = { taskId: 'gate-targetless-resume', context }
  await core.runScripted(context, async port => { await port.execute({ type: 'scroll', direction: 'down', amount: 100 }) })
  expect(context.pendingAuthorization?.gateOnly).toBe(true)
  const questionId = context.pendingAuthorization!.questionId
  const channel = { offer: () => true, sendTool: () => true, sendStatus: vi.fn(() => true),
    sendActivity: vi.fn(() => true), pause: vi.fn(), resume: vi.fn() }
  await core.resumeRuntimeTask(task, channel, undefined, {
    questionId, value: '确认执行一次', source: 'option', optionId: 'authorize',
  })
  expect(requests.map(request => request.type)).toEqual(changed
    ? ['page.observe.request'] : ['page.observe.request', 'page.execute.request'])
  expect(evaluate).toHaveBeenCalledOnce()
})

it.each(['satisfied', 'not-observed'] as const)('consumes a Gate-only approval once and checks the next proposal against dispatched evidence (%s)', async effect => {
  const evaluate = vi.fn(async (request: JevRequest) => {
    const response = answer(request)
    if (request.questions.repeat_judgment) {
      response.answers.repeat_judgment = { type: 'choice', choice: 'redundant', confidence: 1, probabilities: { needed: 0, redundant: 1, uncertain: 0 } }
      return response
    }
    for (const [id, value] of Object.entries(response.answers)) {
      value.confidence = .5
      value.probabilities = Object.fromEntries(Object.keys(request.questions[id]!.criteria!).map(key => [key, key === value.choice ? .51 : .245]))
    }
    return response
  })
  const core = new AgentCore({ jevEvaluate: evaluate, toolTimeoutMs: 1_000 })
  const fresh = structuredClone(observation)
  fresh.page.observationId = 'o2'
  fresh.page.pageRevision = 2
  fresh.elements[0]!.instanceId = 'field-instance'
  fresh.elements[0]!.handle.observationId = 'o2'
  fresh.elements[0]!.handle.pageRevision = 2
  fresh.elements[0]!.handle.elementId = 'field-fresh'
  const requests: ToolMessage[] = []
  let task!: RuntimeTask
  const before = structuredClone(observation)
  before.elements[0]!.instanceId = 'field-instance'
  const context = core.createRun('gate-approval-fresh', event => {
    if (event.type !== 'tool.request') return
    requests.push(event.message)
    queueMicrotask(() => (task.recovery ?? context).gateway.resolve({
      protocolVersion: 1, sessionId: event.message.sessionId, requestId: event.message.requestId,
      type: event.message.type === 'page.observe.request' ? 'page.observe.result' : 'page.execute.result',
      payload: { result: event.message.type === 'page.observe.request'
        ? { status: 'succeeded', observation: fresh }
        : { status: 'succeeded', message: 'Applied', observation: fresh, dispatch: 'sent', effect, evidence: [] } },
    } as Parameters<(typeof context.gateway)['resolve']>[0]))
  }, { mode: 'scripted', model: 'deepseek-v4-pro', thinking: false, gateEnabled: true },
  'Set reference', undefined, undefined, undefined, undefined, () => true)
  context.latestObservation = before
  task = { taskId: 'gate-approval-fresh', context }
  await core.runScripted(context, async port => { await port.execute(action) })
  expect(context.pendingAuthorization?.gateOnly).toBe(true)
  const questionId = context.pendingAuthorization!.questionId
  const channel = { offer: () => true, sendTool: () => true, sendStatus: vi.fn(() => true),
    sendActivity: vi.fn(() => true), pause: vi.fn(), resume: vi.fn() }
  const continuation = vi.spyOn(core, 'run').mockImplementation(async resumed => {
    await core.runScripted(resumed, async port => {
      const result = await port.execute({ ...action, target: fresh.elements[0]!.handle })
      expect(result).toMatchObject({ status: effect === 'satisfied' ? 'succeeded' : 'rejected', dispatch: 'not-sent' })
    })
  })
  await core.resumeRuntimeTask(task, channel, undefined, {
    questionId, value: '确认执行一次', source: 'option', optionId: 'authorize',
  })
  expect(requests.map(request => request.type)).toEqual(['page.observe.request', 'page.observe.request', 'page.execute.request'])
  expect(continuation).toHaveBeenCalledOnce()
  expect(evaluate).toHaveBeenCalledTimes(effect === 'satisfied' ? 2 : 3)
  if (effect !== 'satisfied') expect(evaluate.mock.calls[2]![0].state).toMatchObject({ previousExecution: { dispatch: 'sent', effect, hasReadback: true } })
  expect(task.context.outcome).toBe('ready_for_submit')
  expect(task.context.gateApproval).toBeUndefined()
  expect(task.context.lastDispatchedAtomicSignature).toBeDefined()
  expect(task.context.lastDispatchRecord).toMatchObject({
    dispatch: 'sent',
    effect,
    hasReadback: true,
    observation: { documentId: fresh.page.documentId, observationId: fresh.page.observationId, pageRevision: fresh.page.pageRevision },
  })
})

it('sends only the first action of a Gate-on batch and defers the rest until fresh page evidence', async () => {
  const evaluate = vi.fn(async (request: JevRequest) => answer(request))
  const core = new AgentCore({ jevEvaluate: evaluate })
  const requests: ToolMessage[] = []
  let context: ReturnType<AgentCore['createRun']>
  context = core.createRun('gate-batch', event => {
    if (event.type !== 'tool.request') return
    requests.push(event.message)
    queueMicrotask(() => context.gateway.resolve({
      protocolVersion: 1, sessionId: event.message.sessionId, requestId: event.message.requestId,
      type: 'page.execute.result', payload: { result: {
        status: 'succeeded', message: 'done', dispatch: 'sent', effect: 'satisfied', evidence: [], observation,
      } },
    }))
  }, { mode: 'agent', model: 'deepseek-v4-pro', thinking: false, gateEnabled: true }, 'Set references')
  context.latestObservation = observation
  const request = (core as unknown as { request: (context: RunContext, command: unknown) => Promise<unknown> }).request.bind(core)
  const result = await request(context, { type: 'page.execute.batch.request', payload: { actions: [action, { ...action, value: '456' }] } })
  expect(result).toMatchObject({ status: 'partial', results: [{ status: 'succeeded' }], stoppedAt: 1 })
  expect(requests.map(item => item.type)).toEqual(['page.execute.request'])
  expect(evaluate).toHaveBeenCalledOnce()
})

it.each(['rejected', 'uncertain', 'succeeded'] as const)('reports the first Gate batch result as %s without inventing readback or stop position', async status => {
  const core = new AgentCore({ jevEvaluate: async request => answer(request) })
  const requests: ToolMessage[] = []
  let context: ReturnType<AgentCore['createRun']>
  context = core.createRun(`gate-batch-${status}`, event => {
    if (event.type !== 'tool.request') return
    requests.push(event.message)
    queueMicrotask(() => context.gateway.resolve({
      protocolVersion: 1, sessionId: event.message.sessionId, requestId: event.message.requestId,
      type: 'page.execute.result', payload: { result: {
        status, message: 'result',
        ...(status === 'uncertain' ? { observation: null } : {
          dispatch: status === 'rejected' ? 'not-sent' : 'sent',
          effect: status === 'rejected' ? 'not-applicable' : 'satisfied', evidence: [], observation,
          ...(status === 'rejected' ? { failure: { code: 'ACTION_NOT_AVAILABLE' } } : {}),
        }),
      } },
    }))
  }, { mode: 'agent', model: 'deepseek-v4-pro', thinking: false, gateEnabled: true }, 'Set reference')
  context.latestObservation = observation
  const request = (core as unknown as { request: (context: RunContext, command: unknown) => Promise<unknown> }).request.bind(core)
  const result = await request(context, { type: 'page.execute.batch.request', payload: { actions: [action] } })
  expect(result).toMatchObject({
    status: status === 'succeeded' ? 'succeeded' : 'failed', observation: status === 'uncertain' ? null : observation,
    ...(status === 'succeeded' ? {} : { stoppedAt: 0 }),
  })
  if (status === 'succeeded') expect(result).not.toHaveProperty('stoppedAt')
  expect(requests.map(item => item.type)).toEqual(['page.execute.request'])
})

it('does not carry a shared dispatch record into another document', async () => {
  const evaluate = vi.fn(async (request: JevRequest) => answer(request))
  const core = new AgentCore({ jevEvaluate: evaluate })
  const other = structuredClone(observation)
  other.page.documentId = 'other-document'
  other.page.observationId = 'other-observation'
  other.elements[0]!.handle.documentId = 'other-document'
  other.elements[0]!.handle.observationId = 'other-observation'
  const requests: ToolMessage[] = []
  let context!: RunContext
  context = core.createRun('gate-document-boundary', event => {
    if (event.type !== 'tool.request') return
    requests.push(event.message)
    queueMicrotask(() => context.gateway.resolve({
      protocolVersion: 1, sessionId: event.message.sessionId, requestId: event.message.requestId,
      type: 'page.execute.result', payload: { result: { status: 'succeeded', message: 'done', dispatch: 'sent', effect: 'satisfied', evidence: [], observation: other } },
    }))
  }, { mode: 'agent', model: 'deepseek-v4-pro', thinking: false, gateEnabled: true }, 'Set reference')
  context.latestObservation = observation
  await core.runScripted(context, async port => { await port.execute(action) })
  expect(context.lastDispatchRecord?.signature).toContain('d:')
  context.latestObservation = other
  context.terminal = false
  context.outcome = undefined
  await core.runScripted(context, async port => { await port.execute({ ...action, target: other.elements[0]!.handle }) })
  expect(evaluate).toHaveBeenCalledTimes(2)
  expect(evaluate.mock.calls[1]![0].questions).toHaveProperty('risk_judgment')
  expect(requests.filter(request => request.type === 'page.execute.request')).toHaveLength(2)
})

it('preserves unknown dispatch without inventing a readback', async () => {
  const core = new AgentCore({ toolTimeoutMs: 5 })
  const context = core.createRun('gate-unknown-dispatch', () => {},
    { mode: 'agent', model: 'deepseek-v4-pro', thinking: false, gateEnabled: false }, 'Set reference')
  context.latestObservation = observation
  const request = (core as unknown as { request: (context: RunContext, command: unknown) => Promise<unknown> }).request.bind(core)
  const result = await request(context, { type: 'page.execute.request', payload: { action } })
  expect(result).toMatchObject({ status: 'uncertain', observation: null })
  expect(context.lastDispatchRecord).toMatchObject({ dispatch: 'unknown', effect: 'unknown', hasReadback: false })
  expect(context.lastDispatchRecord?.observation).toBeUndefined()
})

it.each(['stable', 'low-again', 'remounted', 'other-document', 'ambiguous', 'moved-owner', 'relabeled'] as const)(
  'rebinds a Gate refresh by observed instance and owner, never by stale handle (%s)', async change => {
    const before = structuredClone(observation)
    before.elements[0]!.instanceId = 'input-instance'
    const owner = { ...before.elements[0]!, handle: { ...before.elements[0]!.handle, elementId: 'owner' },
      instanceId: 'owner-instance', tagName: 'form', role: 'form', accessibleName: 'Record', availableActions: [] }
    before.elements.push(owner)
    before.elements[0]!.parentHandle = owner.handle
    const fresh = structuredClone(before)
    fresh.page.observationId = 'o2'; fresh.page.pageRevision = 2
    fresh.elements.forEach(element => {
      element.handle = { ...element.handle, observationId: 'o2', pageRevision: 2, elementId: `${element.handle.elementId}-fresh` }
    })
    fresh.elements[0]!.parentHandle = fresh.elements[1]!.handle
    if (change === 'remounted') fresh.elements[0]!.instanceId = 'replacement'
    if (change === 'moved-owner') fresh.elements[1]!.instanceId = 'other-owner'
    if (change === 'relabeled') fresh.elements[0]!.accessibleName = 'Different field'
    if (change === 'other-document') {
      fresh.page.documentId = 'other-document'
      fresh.elements.forEach(element => { element.handle.documentId = 'other-document' })
    }
    if (change === 'ambiguous') fresh.elements.push({ ...structuredClone(fresh.elements[0]!), handle: { ...fresh.elements[0]!.handle, elementId: 'duplicate' } })
    const evaluate = vi.fn(async (request: JevRequest) => {
      const response = answer(request)
      if (evaluate.mock.calls.length === 1 || change === 'low-again') for (const [id, value] of Object.entries(response.answers)) {
        value.confidence = .5
        value.probabilities = Object.fromEntries(Object.keys(request.questions[id]!.criteria!).map(key => [key, key === value.choice ? .51 : .245]))
      }
      return response
    })
    const core = new AgentCore({ jevEvaluate: evaluate, toolTimeoutMs: 1_000 })
    const requests: ToolMessage[] = []
    let context!: RunContext
    context = core.createRun(`gate-refresh-${change}`, event => {
      if (event.type !== 'tool.request') return
      requests.push(event.message)
      queueMicrotask(() => context.gateway.resolve({
        protocolVersion: 1, sessionId: event.message.sessionId, requestId: event.message.requestId,
        type: event.message.type === 'page.observe.request' ? 'page.observe.result' : 'page.execute.result',
        payload: { result: event.message.type === 'page.observe.request' ? { status: 'succeeded', observation: fresh }
          : { status: 'succeeded', message: 'Applied', dispatch: 'sent', effect: 'satisfied', evidence: [], observation: fresh } },
      } as Parameters<typeof context.gateway.resolve>[0]))
    }, { mode: 'scripted', model: 'deepseek-v4-pro', thinking: false, gateEnabled: true }, 'Set reference')
    context.latestObservation = before
    const questions: unknown[] = []
    context.askUser = question => { questions.push(question); return true }
    const proposal: RuntimePageAction = { ...action, target: before.elements[0]!.handle,
      expectedEffect: { kind: 'value', target: before.elements[0]!.handle, equals: '123' } }
    const unchangedProposal = structuredClone(proposal)
    const record = vi.spyOn(ModelObserver.prototype, 'record')
    await core.runScripted(context, async port => { await port.execute(proposal) })
    const gateCalls = record.mock.calls.map(([entry]) => entry).filter(entry => entry.purpose === 'jev_gate')
    record.mockRestore()
    expect(gateCalls.map(entry => entry.callIndex)).toEqual(gateCalls.map((_, i) => i + 1))
    expect(proposal).toEqual(unchangedProposal)
    expect(requests.map(request => request.type)).toEqual(change === 'stable'
      ? ['page.observe.request', 'page.execute.request'] : ['page.observe.request'])
    expect(evaluate).toHaveBeenCalledTimes(change === 'stable' || change === 'low-again' ? 2 : 1)
    if (change === 'low-again') {
      expect(questions).toHaveLength(1)
      expect(context.pendingAuthorization?.action).toMatchObject({ target: fresh.elements[0]!.handle,
        expectedEffect: { target: fresh.elements[0]!.handle } })
    }
    if (change === 'stable') {
      const sent = requests[1]!
      expect(sent.type).toBe('page.execute.request')
      if (sent.type === 'page.execute.request') expect(sent.payload.action).toMatchObject({
        target: fresh.elements[0]!.handle, expectedEffect: { target: fresh.elements[0]!.handle },
      })
      expect(evaluate.mock.calls[1]![0].state).toMatchObject({ action: { target: fresh.elements[0]!.handle } })
    }
  },
)

it('preserves host-authorized dispatch evidence for the next repeated proposal', async () => {
  const evaluate = vi.fn(async (request: JevRequest) => {
    const response = answer(request)
    if (request.questions.repeat_judgment) response.answers.repeat_judgment = {
      type: 'choice', choice: 'redundant', confidence: 1,
      probabilities: { needed: 0, redundant: 1, uncertain: 0 },
    }
    return response
  })
  const core = new AgentCore({ jevEvaluate: evaluate, toolTimeoutMs: 1_000 })
  const requests: ToolMessage[] = []
  let task!: RuntimeTask
  const context = core.createRun('host-approved-repeat', event => {
    if (event.type !== 'tool.request') return
    requests.push(event.message)
    queueMicrotask(() => (task.recovery ?? task.context).gateway.resolve({
      protocolVersion: 1, sessionId: event.message.sessionId, requestId: event.message.requestId,
      type: 'page.execute.result', payload: { result: {
        status: 'succeeded', message: 'dispatched', dispatch: 'sent', effect: 'not-observed', evidence: [], observation,
      } },
    }))
  }, { mode: 'agent', model: 'deepseek-v4-pro', thinking: false, gateEnabled: true }, 'Set reference')
  context.latestObservation = observation
  context.coordinator.takeover(1)
  context.session = context.coordinator.snapshot()
  context.pendingAuthorization = { questionId: 'host-approval', authorizationId: 'host-token', action }
  task = { taskId: 'host-approved-repeat', context }
  const continuation = vi.spyOn(core, 'run').mockImplementation(async resumed => {
    await core.runScripted(resumed, async port => { await port.execute(action) })
  })
  await core.resumeRuntimeTask(task, {
    offer: () => true, sendTool: () => true, sendStatus: () => true, sendActivity: () => true,
    pause: () => {}, resume: () => {},
  }, undefined, { questionId: 'host-approval', value: '确认一次', source: 'option', optionId: 'authorize' })
  expect(continuation).toHaveBeenCalledOnce()
  expect(requests.map(request => request.type)).toEqual(['page.execute.authorized.request'])
  expect(evaluate).toHaveBeenCalledOnce()
  expect(Object.keys(evaluate.mock.calls[0]![0].questions)).toEqual(['repeat_judgment'])
  expect(evaluate.mock.calls[0]![0].state).toMatchObject({ previousExecution: {
    dispatch: 'sent', effect: 'not-observed', hasReadback: true,
  } })
  expect(task.context.outcome).toBe('ready_for_submit')
})
