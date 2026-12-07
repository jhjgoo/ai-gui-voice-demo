import { afterEach, expect, it, vi } from 'vitest'
import { createHash } from 'node:crypto'
import { FakeToolCallingModel } from 'langchain'
import { AgentCore, systemPrompt, type RuntimeTask, type RuntimeTaskChannel, type RuntimeUserQuestion } from '../src/server/agent.js'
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

it.each(['agent', 'jev', 'scripted'] as const)('initializes only the relevant formal state for %s', mode => {
  const context = new AgentCore().createRun(`isolated-${mode}`, () => {}, { mode, model: 'deepseek-v4-flash', thinking: false })
  expect(context).not.toHaveProperty('jevState')
  expect(Boolean(context.localJevState)).toBe(mode === 'jev')
  expect(Boolean(context.executionSnapshot)).toBe(mode === 'jev')
  expect(context.gate).toBeUndefined()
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

it('freezes the pre-JEV Agent prompt as an exact regression prerequisite', () => {
  expect(createHash('sha256').update(systemPrompt).digest('hex'))
    .toBe('a9c68d90a2787c80aab436c90f29aea827d9a14a27721c0cef08c849d244b751')
})

// TCON-JEV-01/02/03/05/06/08/09/10/12: daily runtime contract.
// Legacy three-table PLAN/patch/threshold assertions are mapped in runtime-test-migration.md.
const fields = ['Name', 'Amount', 'City']
const expected = ['Alice', '001.2300', 'Paris']
const finish = { id: 'finish', name: 'finish_task', args: { kind: 'ready_for_submit', message: 'All requested fields observed' } }
const waiting = { id: 'waiting', name: 'finish_task', args: { kind: 'waiting_user', message: 'The requested effect is not yet established' } }
const question = (label: string) => ({ id: 'ask', name: 'ask_user', args: { question: `What is ${label}?`, options: [], allowFreeText: true } })
const batch = (indices = [0, 1, 2], values = expected) => ({ id: 'plan', name: 'fill_plan', args: {
  tasks: indices.map(i => ({ target: `field-${i}`, intent: `Set ${fields[i]}`, value: values[i], constraints: [] })),
} })
type Call = { id: string; name: string; args: Record<string, unknown> }
const callsFor = (indices = [0, 1, 2], values = expected): Call[][] => [[batch(indices, values)], [finish]]
const channel = (): RuntimeTaskChannel => ({ offer: () => true, sendTool: () => true, sendStatus: () => true,
  sendActivity: () => true, pause: () => {}, resume: () => {}, sendQuestion: () => true })
const probabilities = (criteria: Record<string, string>, choice: string, probability: number) =>
  Object.fromEntries(Object.keys(criteria).map(key => [key, key === choice ? probability : (1 - probability) / (Object.keys(criteria).length - 1)]))

// Fixture oracle: three explicitly requested label/value pairs, independent of controller state.
const answerFor = async (request: JevRequest, probability = .55): Promise<JevResponse> => {
  const state = request.state as any
  const index = fields.findIndex(label => state.task?.intent === `Set ${label}`)
  const targetName = fields[index]
  const currentNodes = [...(state.observationsByInstance ?? []).map((p: any) => p.current), ...(state.unpairedCurrent ?? []).map((p: any) => p.node)]
  const readback = currentNodes.find((n: any) => n.name === targetName)?.valueReadback
  const fulfilled = readback?.status === 'observed' && readback.value === state.task?.value
  console.log('JEVDBG', JSON.stringify({questions:Object.fromEntries(Object.entries(request.questions).map(([id,q])=>[id,{type:q.type,keys:Object.keys(q.criteria??{}),criteria:q.criteria}])),state:{task:state.task,targetName,index,readback,fulfilled,recentResult:state.recentResult,page:state.page}}))
  return { model: 'jev-1.13.0', usage: { input_tokens: 10, output_tokens: 1 },
    answers: Object.fromEntries(Object.entries(request.questions).map(([id, q]) => {
      if (q.type === 'noul') {
        if (id === 'arguments') return [id, { type: 'noul', noul: .99 }]
        return [id, { type: 'noul', noul: fulfilled ? (id.endsWith('unsatisfied') ? .01 : .99) : .5 }]
      }
      const criteria = q.criteria ?? {}
      let choice = 'execute_action'
      if (id === 'arguments') {
        const node = state.page.nodes.find((n: any) => n.name === targetName)
        if ('action' in criteria) {
          const action = JSON.parse(criteria.action!)
          choice = action.type === 'input' && action.target === node?.id && action.value === state.task.value ? 'action' : 'decline'
        } else
        choice = Object.entries(criteria).find(([key, text]) => {
          if (key === 'decline') return false
          const action = JSON.parse(text)
          return action.type === 'input' && action.target === node?.id && action.value === state.task.value
        })?.[0] ?? 'decline'
      }
      return [id, { type: 'choice', choice, confidence: probability, probabilities: probabilities(criteria, choice, probability) }]
    })),
  }
}
type FormOptions = {
  mode?: 'agent' | 'jev'; taskInput?: string; calls?: Call[][]; evaluate?: JevEvaluator; required?: boolean; maxSteps?: number;
  thinking?: boolean; large?: boolean; staleReadback?: boolean; noEffect?: boolean; wrongValue?: boolean; effect?: 'satisfied' | 'not-applicable';
  firstReceipt?: 'lost' | 'unknown-applied' | 'unknown-absent'; pauseOnResult?: boolean;
}
function startForm(options: FormOptions = {}) {
  const values = ['', '', ''], events: AgentEvent[] = [], activities: string[] = [], snapshots: ExecutionSnapshot[] = [], questions: RuntimeUserQuestion[] = []
  const actions: Array<{ requestId: string; action: RuntimePageAction }> = []
  let revision = 0, observations = 0, task: RuntimeTask
  const model = new FakeToolCallingModel({ toolCalls: options.calls ?? callsFor() })
  const evaluate = options.evaluate ?? vi.fn((request: JevRequest) => answerFor(request))
  const core = new AgentCore({ model, jevEvaluate: evaluate, maxSteps: options.maxSteps ?? 30, toolTimeoutMs: options.firstReceipt === 'lost' ? 20 : 500, pageWaitMs: 0 })
  const snapshot = () => pageObservationSchema.parse({
    page: { runtimeId: 'r', documentId: 'd', observationId: `o${revision}`, pageRevision: revision, url: 'https://example.test/form', title: 'Form' },
    state: 'ready', content: 'Form', validationErrors: [], elements: [
      ...fields.map((name, i) => ({ handle: { documentId: 'd', observationId: `o${revision}`, pageRevision: revision, elementId: `field-${i}` }, instanceId: `instance-${i}`,
        tagName: 'input', role: 'textbox', accessibleName: name, value: values[i], state: { required: options.required ?? false }, availableActions: ['input'] })),
      ...(options.large ? Array.from({ length: 513 }, (_, i) => ({ handle: { documentId: 'd', observationId: `o${revision}`, pageRevision: revision, elementId: `unrelated-${i}` }, tagName: 'input', accessibleName: `Unrelated ${i}`, value: '', availableActions: ['input'] })) : []),
    ],
  })
  const context = core.createRun('form-run', event => {
    events.push(event)
    if (event.type !== 'tool.request') return
    const m = event.message
    queueMicrotask(() => {
      if (m.type === 'page.observe.request') {
        observations++
        core.resolveRuntimeToolResult(task, { protocolVersion: 1, sessionId: m.sessionId, requestId: m.requestId, type: 'page.observe.result', payload: { result: { status: 'succeeded', observation: snapshot() } } })
      } else if (m.type === 'page.execute.request') {
        const action = m.payload.action
        const before = snapshot()
        actions.push({ requestId: m.requestId, action })
        const absent = options.firstReceipt === 'unknown-absent' && actions.length === 1
        if (!options.noEffect && action.type === 'input') values[Number(action.target.elementId.slice(6))] = options.wrongValue ? 'Wrong' : action.value
        revision++
        if (actions.length === 1 && options.firstReceipt === 'lost') return
        const result = actions.length === 1 && options.firstReceipt?.startsWith('unknown')
          ? { status: 'uncertain', message: 'Transport acknowledgement lost', observation: null }
          : { status: 'succeeded', dispatch: 'sent', effect: options.effect ?? 'satisfied', message: 'Applied', evidence: [], observation: options.staleReadback && actions.length === 1 ? before : snapshot() }
        core.resolveRuntimeToolResult(task, { protocolVersion: 1, sessionId: m.sessionId, requestId: m.requestId, type: 'page.execute.result', payload: { result } })
        if (options.pauseOnResult) core.suspendRuntimeTask(task)
      }
    })
  }, { mode: options.mode ?? 'jev', model: 'deepseek-v4-flash', jevModel: 'jev-1.13.0', thinking: options.thinking ?? false },
  options.taskInput ?? 'Fill Name Alice, Amount 001.2300 and City Paris; stop without saving', (text, execution) => { activities.push(text); if (execution) snapshots.push(execution) }, undefined, 'workspace', 'task', q => { questions.push(q); return true })
  task = { taskId: 'task', context }
  return { core, context, task, values, events, activities, snapshots, actions, model, evaluate, questions, snapshot,
    run: () => core.run(task.context), get observations() { return observations } }
}

it('fills exact requested values with fresh handles and returns to PLAN for global review', async () => {
  const recorded = vi.spyOn(ModelObserver.prototype, 'record')
  const generate = vi.spyOn(FakeToolCallingModel.prototype, '_generate')
  const form = startForm()
  await form.run()
  expect(form.values, form.activities.join('\n')).toEqual(expected)
  expect(form.context.outcome).toBe('ready_for_submit')
  expect(form.actions.map(({ action }) => action.target?.pageRevision)).toEqual([0, 1, 2])
  expect(form.actions.map(({ action }) => action.target?.elementId)).toEqual(['field-0', 'field-1', 'field-2'])
  expect(form.observations).toBeGreaterThanOrEqual(2)
  expect(recorded.mock.calls.filter(([r]) => r.purpose === 'jev_plan')).toHaveLength(2)
  const lastInput = JSON.parse(String(generate.mock.calls.at(-1)![0].find(m => m.getType() === 'human')!.content))
  expect(lastInput.page.elements.slice(0, 3).map((e: any) => e.value)).toEqual(expected)
  expect(lastInput.execution).toHaveLength(3)
  expect(form.context.executionSnapshot?.llmRecoverCalls).toBe(0)
})

it.each([.26, .51])('legal Choice decisions execute despite probability %s; result checks remain independent', async probability => {
  const form = startForm({ evaluate: request => answerFor(request, request.questions.tool ? probability : .51) })
  await form.run()
  expect(form.values).toEqual(expected)
  expect(form.actions).toHaveLength(3)
  expect(form.context.outcome).toBe('ready_for_submit')
})

it('keeps the original Agent mode independent of JEV', async () => {
  const evaluate = vi.fn()
  const form = startForm({ mode: 'agent', evaluate, calls: [[finish]] })
  await form.run()
  expect(evaluate).not.toHaveBeenCalled()
  expect(form.activities.some(t => t.includes('JEV'))).toBe(false)
  expect(form.context.outcome).toBe('ready_for_submit')
})
it.each([false, true])('ordinary Agent retains final required-field guard (required=%s)', async required => {
  const finishObserver = vi.spyOn(ModelObserver.prototype, 'finish')
  const form = startForm({ mode: 'agent', required, calls: [[finish]] })
  await form.run()
  expect(finishObserver.mock.calls[0]?.[0]?.output).toMatchObject({ outcome: required ? 'waiting_user' : 'ready_for_submit' })
})
it('does not let an ordinary Agent finish claim bypass an unknown action receipt', async () => {
  const form = startForm({ mode: 'agent', calls: [[finish]] })
  form.context.lastActionStatus = 'uncertain'
  await form.run()
  expect(form.context.waitingForUser).toBe(true)
  expect(form.events.some(e => e.type === 'task.ready_for_submit')).toBe(false)
  expect(form.context.lastActionStatus).toBe('uncertain')
})

it.each(['lost', 'unknown-applied'] as const)('reconciles a %s receipt with fresh evidence and never repeats the completed action', async firstReceipt => {
  const recorded = vi.spyOn(ModelObserver.prototype, 'recordEvent')
  const form = startForm({ firstReceipt })
  await form.run()
  expect(form.values).toEqual(expected)
  expect(form.actions.filter(({ action }) => action.target?.elementId === 'field-0')).toHaveLength(1)
  expect(form.context.outcome).toBe('ready_for_submit')
  expect(form.observations).toBeGreaterThanOrEqual(3)
  expect(recorded.mock.calls.map(([event]) => event)).toContainEqual(expect.objectContaining({ event: 'execution.result', details: expect.objectContaining({ status: 'uncertain', businessReadback: 'unknown' }) }))
  expect(form.context.localJevState?.execution[0]?.after!.elements[0]?.value).toBe('Alice')
})
it('absent unknown effect is handed to PLAN before a fresh action with a new request identity', async () => {
  const form = startForm({ firstReceipt: 'unknown-absent', calls: [[batch()], ...callsFor()] })
  await form.run()
  expect(form.values).toEqual(expected)
  const name = form.actions.filter(({ action }) => action.target?.elementId === 'field-0')
  expect(name).toHaveLength(2)
  expect(name[0]!.requestId).not.toBe(name[1]!.requestId)
  expect(name[1]!.action.target?.pageRevision).toBeGreaterThan(name[0]!.action.target!.pageRevision)
  expect(form.context.executionSnapshot?.llmPlanCalls).toBe(3)
})

it.each(['timeout', 'malformed'] as const)('parks %s provider responses without a ReAct fallback or page side effect', async failure => {
  const evaluate = vi.fn(async (): Promise<JevResponse> => {
    if (failure === 'timeout') throw new Error('mock provider timeout')
    return { model: 'jev-1.13.0', usage: { input_tokens: 1, output_tokens: 1 }, answers: {} }
  })
  const form = startForm({ evaluate })
  await form.run()
  expect(evaluate).toHaveBeenCalledTimes(1)
  expect(form.actions).toEqual([])
  expect(form.context.waitingForUser).toBe(true)
  expect(form.context.executionSnapshot).toMatchObject({ llmPlanCalls: 1, llmRecoverCalls: 0 })
})
it('reports missing selected-provider configuration before any page action or PLAN inference', async () => {
  vi.stubEnv('TYPESAFE_API_KEY', '')
  const model = new FakeToolCallingModel({ toolCalls: [[]] })
  const inference = vi.spyOn(model, 'invoke'), events: AgentEvent[] = []
  const core = new AgentCore({ model, toolTimeoutMs: 20 })
  const context = core.createRun('no-provider', e => events.push(e), { mode: 'jev', model: 'deepseek-v4-flash', thinking: false, jevModel: 'jev-1.13.0' }, 'Set Name')
  await core.run(context)
  expect(events.some(e => e.type === 'tool.request')).toBe(false)
  expect(inference).not.toHaveBeenCalled()
  expect(context.waitingForUser).toBe(true)
})
it('handles an oversized observation without omitting requested fields or using ReAct', async () => {
  const form = startForm({ large: true })
  await form.run()
  expect(form.values).toEqual(expected)
  expect(form.actions).toHaveLength(3)
  expect(form.context.executionSnapshot?.llmRecoverCalls).toBe(0)
})
it.each([{ noEffect: true }, { wrongValue: true }])('does not complete from a satisfied SDK receipt when field evidence contradicts the request (%j)', async fault => {
  const form = startForm({ ...fault, calls: [[batch()], [waiting]] })
  await form.run()
  expect(form.actions).toHaveLength(1)
  expect(form.values).not.toEqual(expected)
  expect(form.context.waitingForUser).toBe(true)
  expect(form.events.some(e => e.type === 'task.ready_for_submit')).toBe(false)
  expect(form.context.localJevState?.execution[0]?.result.status).toBe('succeeded')
})
it('checks actual field readback when the SDK only acknowledges dispatch', async () => {
  const form = startForm({ effect: 'not-applicable' })
  await form.run()
  expect(form.values).toEqual(expected)
  expect(form.context.outcome).toBe('ready_for_submit')
  expect(form.context.executionSnapshot?.jevReadbacks).toBe(3)
})

it('does not dispatch a late JEV route after the user pauses', async () => {
  let release!: () => void, signal: AbortSignal | undefined
  const evaluate: JevEvaluator = async (request, abort) => { signal = abort; await new Promise<void>(r => { release = r }); return answerFor(request) }
  const form = startForm({ evaluate })
  const running = form.run()
  await vi.waitFor(() => expect(release).toBeDefined())
  form.core.suspendRuntimeTask(form.task)
  expect(signal?.aborted).toBe(true)
  release(); await running
  expect(form.actions).toEqual([])
  expect(form.context.waitingForUser).toBe(true)
})
it('retains an in-flight applied action when pause precedes the promise continuation', async () => {
  const form = startForm({ pauseOnResult: true })
  await form.run()
  expect(form.values).toEqual(['Alice', '', ''])
  expect(form.context.waitingForUser).toBe(true)
  expect(form.context.localJevState?.execution).toHaveLength(1)
  expect(form.context.localJevState?.execution[0]?.after!.elements[0]?.value).toBe('Alice')
})
it('pause and resume preserve execution history and use replacement PLAN with fresh handles', async () => {
  let release!: () => void, paused = false
  const evaluate: JevEvaluator = async (request) => {
    if (request.questions.satisfied && !paused) { paused = true; await new Promise<void>(r => { release = r }) }
    return answerFor(request)
  }
  const form = startForm({ evaluate, calls: [[batch()], ...callsFor([1, 2])] })
  const original = form.run()
  await vi.waitFor(() => expect(release).toBeDefined())
  form.core.suspendRuntimeTask(form.task)
  const resume = form.core.resumeRuntimeTask(form.task, channel())
  release(); await Promise.all([original, resume])
  expect(form.values).toEqual(expected)
  expect(form.actions.map(({ action }) => action.target?.elementId)).toEqual(['field-0', 'field-1', 'field-2'])
  expect(form.task.context.localJevState?.execution).toHaveLength(3)
  expect(form.task.context.localJevState?.factsVersion).toBe(1)
  expect(form.task.context.outcome).toBe('ready_for_submit')
  expect(form.task.context.decisionAbort).not.toBe(form.context.decisionAbort)
})

it('three user answers are interpreted by PLAN without writing the estimate instruction into a field', async () => {
  const calls: Call[][] = []
  fields.forEach((label, i) => calls.push([question(label)], [batch([i])]))
  calls.push([finish])
  const form = startForm({ calls, taskInput: 'Fill Name, Amount and City; ask for missing values' })
  await form.run()
  for (const [i, value] of ['Alice', 'Please estimate the amount for me', 'Paris'].entries()) {
    const q = form.questions.at(-1)!
    await form.core.resumeRuntimeTask(form.task, channel(), undefined, { questionId: q.questionId, source: 'free_text', value })
    expect(form.values.slice(0, i + 1)).toEqual(expected.slice(0, i + 1))
  }
  expect(form.task.context.localJevState?.factsVersion).toBe(4)
  expect(form.task.context.outcome).toBe('ready_for_submit')
  expect(form.task.context.executionSnapshot?.llmRecoverCalls).toBe(0)
})
it.each(['cancel', 'expired', 'invalid-option'] as const)('a %s answer cannot mutate facts, infer again or execute', async reason => {
  const form = startForm({ calls: [[question('Name')]] })
  await form.run()
  const before = form.context.executionSnapshot!.llmPlanCalls
  await form.core.resumeRuntimeTask(form.task, channel(), undefined, { questionId: reason === 'expired' ? 'obsolete' : form.questions[0]!.questionId,
    source: reason === 'cancel' ? 'cancel' : reason === 'invalid-option' ? 'option' : 'free_text', optionId: 'invented', value: 'overwrite' })
  expect(form.task.context.localJevState?.factsVersion).toBe(1)
  expect(form.task.context.executionSnapshot?.llmPlanCalls).toBe(before)
  expect(form.actions).toEqual([])
})
it('the same answer from another source cannot revive an answered question', async () => {
  const form = startForm({ calls: [[question('Name')], [waiting]] })
  await form.run()
  const questionId = form.questions[0]!.questionId
  await form.core.resumeRuntimeTask(form.task, channel(), undefined, { questionId, source: 'free_text', value: 'Hello' })
  const facts = form.task.context.localJevState?.factsVersion, plans = form.task.context.executionSnapshot?.llmPlanCalls
  await form.core.resumeRuntimeTask(form.task, channel(), undefined, { questionId, source: 'option', optionId: 'hello', value: 'Hello' })
  expect(form.task.context.localJevState?.factsVersion).toBe(facts)
  expect(form.task.context.executionSnapshot?.llmPlanCalls).toBe(plans)
  expect(form.actions).toEqual([])
})

it.each(['target', 'schema'] as const)('repairs invalid PLAN %s before executing and never enters ReAct', async kind => {
  const invalid: Call = kind === 'target' ? { ...batch(), args: { tasks: [{ target: 'missing', intent: 'Set Name', value: 'Alice', constraints: [] }] } } : { ...batch(), args: { tasks: 'invalid' } }
  const form = startForm({ calls: [[invalid], ...callsFor()] })
  await form.run()
  expect(form.values).toEqual(expected)
  expect(form.context.outcome).toBe('ready_for_submit')
  expect(form.context.executionSnapshot).toMatchObject({ llmPlanCalls: 3, llmRecoverCalls: 0 })
})
it('persistently invalid PLAN parks without side effects and explicit continue retries without inventing user facts', async () => {
  const invalid = { ...batch(), args: { tasks: 'invalid' } }
  const form = startForm({ calls: [[invalid], [invalid], ...callsFor()] })
  await form.run()
  expect(form.context.waitingForUser).toBe(true)
  expect(form.actions).toEqual([])
  expect(form.context.executionSnapshot?.llmPlanCalls).toBe(2)
  await form.core.resumeRuntimeTask(form.task, channel())
  expect(form.values).toEqual(expected)
  expect(form.task.context.outcome).toBe('ready_for_submit')
  expect(form.task.context.localJevState?.factsVersion).toBe(1)
})
it.each([false, true])('amendment facts survive a failed PLAN and replace values only after valid planning (invalid=%s)', async invalid => {
  const amended = ['Alice', '25', 'Paris'], bad = { ...batch(), args: { tasks: 'invalid' } }
  const calls: Call[][] = [[question('Amount')], ...(invalid ? [[bad], [bad]] : []), ...callsFor([1], amended)]
  const form = startForm({ calls, taskInput: 'Set Amount to 001.2300' })
  await form.run()
  await form.core.resumeRuntimeTask(form.task, channel(), undefined, undefined, 'Change Amount to 25')
  if (invalid) {
    expect(form.values).toEqual(['', '', ''])
    expect(form.task.context.waitingForUser).toBe(true)
    expect(form.task.context.localJevState?.userFacts).toMatchObject({ amendment: 'Change Amount to 25' })
    await form.core.resumeRuntimeTask(form.task, channel())
  }
  expect(form.values).toEqual(['', '25', ''])
  expect(form.actions).toHaveLength(1)
  expect(form.task.context.localJevState?.factsVersion).toBe(2)
})
it('step exhaustion parks progress without dispatching more actions or claiming completion', async () => {
  const form = startForm({ maxSteps: 2 })
  await form.run()
  expect(form.actions).toHaveLength(1)
  expect(form.values).toEqual(['Alice', '', ''])
  expect(form.context.waitingForUser).toBe(true)
  expect(form.events.some(e => e.type === 'task.ready_for_submit')).toBe(false)
})
it.each([false, true])('passes the selected thinking configuration to every local PLAN binding (%s)', async thinking => {
  const bind = vi.spyOn(FakeToolCallingModel.prototype, 'bindTools')
  const form = startForm({ thinking })
  await form.run()
  expect(bind.mock.calls).toHaveLength(2)
  for (const call of bind.mock.calls) expect((call as unknown[])[1]).toMatchObject({ tool_choice: thinking ? 'auto' : 'required' })
  expect(form.values).toEqual(expected)
})
it('retains decision identity in observer metadata without sending host revisions to the provider', async () => {
  const recorded = vi.spyOn(ModelObserver.prototype, 'record'), requests: JevRequest[] = []
  const form = startForm({ evaluate: request => { requests.push(request); return answerFor(request) } })
  await form.run()
  expect(requests[0]!.state).not.toHaveProperty('taskRevision')
  expect(requests[0]!.state).not.toHaveProperty('goalId')
  expect(recorded.mock.calls.find(([r]) => r.details?.decisionStage === 'tool_route')?.[0]).toMatchObject({ taskRevision: 1, goalId: '1:0' })
  expect(recorded.mock.calls.map(([r]) => r.purpose)).toContain('jev_result_check')
})

it('does not use task amendment text to generate scripted actions', async () => {
  const core = new AgentCore()
  const events: AgentEvent[] = []
  const context = core.createRun('scripted-amendment', e => events.push(e), { mode: 'scripted', model: 'deepseek-v4-flash', thinking: false }, 'Original script')
  const task = { taskId: context.taskId!, context }
  const channel = { sendStatus: () => true, sendActivity: () => true, resume: vi.fn(), pause: () => {} } as unknown as RuntimeTaskChannel
  await core.resumeRuntimeTask(task, channel, undefined, undefined, 'Replace this script with new actions')
  expect(context.taskInput).toBe('Original script')
  expect(channel.resume).not.toHaveBeenCalled()
  expect(events.filter(e => e.type === 'tool.request')).toEqual([])
})

it('recognizes an Aliyun-only decision provider without requiring Typesafe or Bocha credentials', () => {
  vi.stubEnv('TYPESAFE_API_KEY', '')
  vi.stubEnv('BOCHA_JEV_API_KEY', '')
  vi.stubEnv('DASHSCOPE_API_KEY', 'aliyun-test-key')
  const core = new AgentCore({ model: new FakeToolCallingModel({ toolCalls: [[]] }) })
  expect(core.jevAvailable()).toBe(true)
  expect(core.jevAvailable('decision-model-preview')).toBe(true)
  expect(core.jevAvailable('jev-1.13.0')).toBe(false)
  expect(core.jevAvailable('bocha-jev-v1')).toBe(false)
})

it('reports separate provider calls, applied decisions, dispatched actions and independent result checks', async () => {
  const form = startForm()
  await form.run()
  expect(form.context.executionSnapshot).toMatchObject({ jevCalls: 9, jevAccepted: 6, jevActions: 3,
    jevDispatched: 3, jevReadbacks: 3, jevFallbacks: 0, llmPlanCalls: 2, llmRecoverCalls: 0 })
  expect(form.snapshots.every((s, i, all) => i === 0 || s.sequence > all[i - 1]!.sequence)).toBe(true)
})
it.each([false, true])('exports one episode and all decision stages while respecting prompt capture (%s)', async capture => {
  vi.stubEnv('LANGFUSE_PUBLIC_KEY', 'test-public')
  vi.stubEnv('LANGFUSE_SECRET_KEY', 'test-secret')
  vi.stubEnv('LANGFUSE_CAPTURE_PROMPTS', capture ? '1' : '0')
  const spans: any[] = []
  vi.stubGlobal('fetch', vi.fn(async (_url, init) => {
    const body = JSON.parse(String(init?.body))
    spans.push(...body.resourceSpans.flatMap((r: any) => r.scopeSpans.flatMap((s: any) => s.spans)))
    return new Response('{}', { status: 200 })
  }))
  const form = startForm()
  await form.run()
  const roots = spans.filter(s => s.name === 'maycur-agent-run')
  expect(roots).toHaveLength(1)
  const read = (span: any, name: string) => JSON.parse(span.attributes.find((a: any) => a.key === name).value.stringValue)
  expect(read(roots[0], 'langfuse.observation.output')).toMatchObject({ outcome: 'ready_for_submit' })
  for (const name of ['jev.plan', 'jev.tool_route', 'jev.tool_arguments', 'jev.result_check']) {
    const generations = spans.filter(s => s.name === name)
    expect(generations, name).toHaveLength(name === 'jev.plan' ? 2 : 3)
    expect(generations.every(s => s.parentSpanId === roots[0].spanId)).toBe(true)
  }
  const route = spans.find(s => s.name === 'jev.tool_route')
  const input = read(route, 'langfuse.observation.input')
  const output = read(route, 'langfuse.observation.output')
  if (capture) {
    expect(input).toMatchObject({ state: { task: { intent: 'Set Name', value: 'Alice' } } })
    expect(output).toMatchObject({ answers: { tool: { choice: 'execute_action', confidence: .55 } } })
  } else {
    expect(input).toMatchObject({ captureMode: 'summary' })
    expect(JSON.stringify(input)).not.toContain('Alice')
    expect(JSON.stringify(output)).not.toContain('Alice')
  }
})

it('delayed field readback reaches fresh PLAN review without repeating a dispatched action', async () => {
  const generate = vi.spyOn(FakeToolCallingModel.prototype, '_generate')
  const form = startForm({ staleReadback: true, calls: callsFor([0]), taskInput: 'Fill Name Alice; stop without saving' })
  await form.run()
  expect(form.values).toEqual(['Alice', '', ''])
  expect(form.actions).toHaveLength(1)
  expect(form.context.outcome).toBe('ready_for_submit')
  const lastInput = JSON.parse(String(generate.mock.calls.at(-1)![0].find(m => m.getType() === 'human')!.content))
  expect(lastInput.dispatchFeedback).toMatchObject({ reason: 'RESULT_UNKNOWN' })
  expect(lastInput.page.elements[0].value).toBe('Alice')
})
it('a stale argument decision cannot execute after the current observation changes', async () => {
  let form: ReturnType<typeof startForm>
  form = startForm({ evaluate: async request => {
    if (request.questions.arguments) {
      const next = form.snapshot()
      next.page.observationId = 'replaced-observation'
      next.page.pageRevision = 99
      form.context.latestObservation = next
    }
    return answerFor(request)
  } })
  await form.run()
  expect(form.actions).toEqual([])
  expect(form.context.waitingForUser).toBe(true)
  expect(form.activities.some(text => text.includes('STALE_DECISION'))).toBe(true)
})
