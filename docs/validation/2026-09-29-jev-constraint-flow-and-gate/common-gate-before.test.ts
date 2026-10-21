import { expect, it, vi } from 'vitest'
import { AgentCore, type RunContext, type RuntimeTask } from '../src/server/agent.js'
import { pageObservationSchema, type RuntimePageAction } from '../src/shared/page-protocol.js'
import type { JevRequest, JevResponse } from '../src/server/jev-client.js'
import type { ToolMessage } from '../src/shared/protocol.js'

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
  expect(Object.keys(evaluate.mock.calls[0]![0].questions)).toEqual(['repeat_judgment', 'risk_judgment'])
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
