import { afterEach, expect, it, vi } from 'vitest'
import { FakeToolCallingModel } from 'langchain'
import { AgentCore, type RuntimeTask, type RuntimeTaskChannel, type RuntimeUserQuestion } from '../src/server/agent.js'
import { pageObservationSchema, type RuntimePageAction } from '../src/shared/page-protocol.js'
import { JevProviderError, type JevRequest, type JevResponse, type JevPrimitiveEvaluator } from '../src/server/jev-client.js'
import { ModelObserver } from '../src/server/model-observer.js'

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs() })
const finish = { name: 'finish_task', args: { kind: 'ready_for_submit', message: 'Requested endpoint satisfied' }, id: 'finish' }
const makeBatch = (actionOnly = false) => ({
  name: 'fill_plan', id: 'plan',
  args: { tasks: [{ target: 'field-name-1', intent: actionOnly ? 'Open the records module' : 'Set name', ...(actionOnly ? {} : { value: 'Alice' }), constraints: [] }] },
})
const batch = (value = 'Alice') => ({ name: 'fill_plan', args: { tasks: [{ target: 'field-name-1', intent: 'Set name', value, constraints: [] }] }, id: 'plan' })
const selectBatch = (value = 'Blue') => ({ name: 'fill_plan', args: { tasks: [{ target: 'field-name-1', intent: 'Set name', value, constraints: [] }] }, id: 'plan' })
const evaluator = async (request: JevRequest): Promise<JevResponse> => ({ model: 'bocha-jev-v1', usage: { input_tokens: 3, output_tokens: 2 },
  answers: Object.fromEntries(Object.entries(request.questions).map(([id, q]) => {
    if (q.type === 'noul') return [id, { type: 'noul', noul: id.endsWith('unsatisfied') ? .01 : .99 }]
    if (id === 'arguments' && q.criteria && 'true' in q.criteria) return [id, { type: 'noul', noul: .99 }]
    const choice = id === 'tool' ? 'execute_action' : id === 'arguments' ? Object.keys(q.criteria!)[0]! : id === 'repeat_judgment' ? 'needed' : 'ordinary'
    return [id, { type: 'choice', choice, confidence: .55, probabilities: Object.fromEntries(Object.keys(q.criteria!).map(k => [k, k === choice ? .55 : .45 / (Object.keys(q.criteria!).length - 1)])) }]
  })) })
function harness(calls: Array<Array<any>>, options: { jevModel?: 'jev-1.13.0' | 'bocha-jev-v1'; evaluate?: typeof evaluator; evaluateScore?: JevPrimitiveEvaluator; gateEnabled?: boolean; uncertain?: boolean; hostAuthorization?: boolean; delayedObservation?: boolean; failObserveAt?: number; holdReceipt?: boolean; save?: boolean; taskInput?: string; rebindOnObserve?: boolean; holdObserveAt?: number; sdkAuthorizationOnExecute?: boolean; churnObservation?: boolean; noProgressClick?: boolean; saveFailure?: boolean; immediateSave?: boolean; noSaveStateChange?: boolean; select?: { current: string; target: string } } = {}) {
  let value = '', revision = 0, observes = 0, pendingSave = false, pendingSaveFailure = false, saved = false, saveObservations = 0, manualObject = false
  let noopNotSent = false
  const heldReceipts: Array<{ sessionId: string; requestId: string }> = []
  const actions: RuntimePageAction[] = [], questions: RuntimeUserQuestion[] = [], activity: string[] = []
  const model = new FakeToolCallingModel({ toolCalls: calls })
  const core = new AgentCore({ model, jevEvaluate: options.evaluate ?? evaluator, jevEvaluateScore: options.evaluateScore, maxSteps: 30, toolTimeoutMs: 100 })
  let task: RuntimeTask
  const snapshot = () => pageObservationSchema.parse({ page: { runtimeId: 'r', documentId: 'd', observationId: `o${revision}`, pageRevision: revision, url: 'https://test/form', title: 'Form' }, state: 'ready', content: options.rebindOnObserve && observes >= 2 ? 'Fresh page after Gate observation' : saved ? 'Saved' : pendingSaveFailure ? 'Save failed: retry now' : pendingSave ? 'Saving' : '', validationErrors: [], elements: [
    { handle: { documentId: 'd', observationId: `o${revision}`, pageRevision: revision, elementId: options.rebindOnObserve && observes >= 2 ? 'field-name-2' : 'field-name-1' }, instanceId: 'name-instance', tagName: options.select ? 'select' : 'input', accessibleName: 'Name', rowContext: options.rebindOnObserve && observes >= 2 ? 'Refreshed project row' : 'Project row', value: options.select?.current ?? value, requiresUserAuthorization: options.hostAuthorization, availableActions: options.select ? ['select' as const, 'click' as const, 'focus' as const] : options.noProgressClick ? ['click' as const, 'input' as const] : ['input' as const], ...(options.select ? { choices: [{ text: options.select.current, value: options.select.current, disabled: false }, { text: options.select.target, value: options.select.target, disabled: false }] } : {}) },
    { handle: { documentId: 'd', observationId: `o${revision}`, pageRevision: revision, elementId: 'other' }, tagName: 'input', accessibleName: 'Unrequested required field', value: '', state: { required: true }, availableActions: ['input'] },
    ...(manualObject ? [{ handle: { documentId: 'd', observationId: `o${revision}`, pageRevision: revision, elementId: 'manual-object-1' }, tagName: 'input', accessibleName: 'Manual extra object', value: 'Keep this user-created object', availableActions: ['input'] }] : []),
    ...(options.save ? [{ handle: { documentId: 'd', observationId: `o${revision}`, pageRevision: revision, elementId: 'save-button-1' }, tagName: 'button', accessibleName: 'Save', availableActions: ['click'] }] : []),
  ] })
  const context = core.createRun('local', event => {
    if (event.type !== 'tool.request') return
    const m = event.message
    queueMicrotask(() => {
      let result: unknown
      if (m.type === 'page.observe.request') { observes++; if (options.churnObservation) revision++; if (observes === options.holdObserveAt) return; if (pendingSave && ++saveObservations >= (options.immediateSave ? 1 : 2)) { saved = true; pendingSave = false; revision++ } if (options.delayedObservation && observes >= 2) { value = 'Alice'; revision++ } result = observes === options.failObserveAt ? { status: 'failed', message: 'Observer disconnected', observation: null } : { status: 'succeeded', observation: snapshot() } }
      else if (m.type === 'page.authorization.prepare.request' || options.sdkAuthorizationOnExecute && m.type === 'page.execute.request') { result = { status: 'authorization_required', failure: { code: 'TRUSTED_ACTIVATION_REQUIRED' }, message: 'Authorize once', dispatch: 'not-sent', effect: 'not-applicable', evidence: [], observation: snapshot(), authorization: { authorizationId: 'sdk-consent', target: { elementId: 'field-name-1', accessibleName: 'Name', role: 'textbox' }, actionType: 'input', pageRevision: revision } } }
      else if (m.type === 'page.execute.request' || m.type === 'page.execute.authorized.request') {
        actions.push(m.payload.action)
        if (m.payload.action.type === 'input') value = m.payload.action.value
        if (m.payload.action.type === 'select' && options.select && m.payload.action.value === options.select.target) value = m.payload.action.value
        if (m.payload.action.type === 'select' && noopNotSent) {
          result = { status: 'succeeded', message: 'Already selected', dispatch: 'not-sent', effect: 'satisfied', evidence: [], observation: snapshot() }
          core.resolveRuntimeToolResult(task, { protocolVersion: 1, sessionId: m.sessionId, requestId: m.requestId, type: 'page.execute.result', payload: { result } })
          return
        }
        if (m.payload.action.type === 'click' && !options.noProgressClick && !options.noSaveStateChange) {
          pendingSave = !options.saveFailure || actions.filter(action => action.type === 'click').length > 1
          pendingSaveFailure = !pendingSave
        }
        if (!options.noSaveStateChange) revision++
        if (options.holdReceipt) { heldReceipts.push(m); return }
        result = options.uncertain ? { status: 'uncertain', message: 'Lost receipt', observation: null } : { status: 'succeeded', dispatch: 'sent', effect: 'satisfied', evidence: [], message: 'done', observation: snapshot() }
      } else return
      core.resolveRuntimeToolResult(task, { protocolVersion: 1, sessionId: m.sessionId, requestId: m.requestId, type: m.type === 'page.observe.request' ? 'page.observe.result' : 'page.execute.result', payload: { result } })
    })
  }, { mode: 'jev', model: 'deepseek-v4-flash', thinking: false, jevModel: options.jevModel ?? 'bocha-jev-v1', gateEnabled: options.gateEnabled }, options.taskInput ?? 'Set Name to Alice; stop without saving', text => activity.push(text), undefined, 'workspace', 'task', q => { questions.push(q); return true })
  task = { taskId: 'task', context }
  const channel: RuntimeTaskChannel = { offer: () => true, sendTool: () => true, sendStatus: () => true, sendActivity: () => true, pause: () => {}, resume: () => {}, sendQuestion: () => true }
  return { core, task, model, actions, questions, activity, channel, manualEdit: (next: string, addObject: boolean) => { value = next; manualObject = addObject; revision++ }, releaseReceipt: () => {
    const held = heldReceipts.shift()!
    return core.resolveRuntimeToolResult(task, { protocolVersion: 1, sessionId: held.sessionId, requestId: held.requestId, type: 'page.execute.result', payload: { result: { status: 'succeeded', message: 'Late success', dispatch: 'sent', effect: 'satisfied', evidence: [], observation: snapshot() } } })
  }, run: () => core.run(task.context), get observes() { return observes }, get value() { return value }, get saved() { return saved }, enableNoopNotSent: () => { noopNotSent = true } }
}
it('daily JEV uses local PLAN, route, arguments and result check, then fresh global endpoint review', async () => {
  const records = vi.spyOn(ModelObserver.prototype, 'record')
  const h = harness([[batch()], [finish]])
  await h.run()
  expect(h.value, h.activity.join('\n')).toBe('Alice')
  expect(h.actions).toHaveLength(1)
  expect(h.observes).toBeGreaterThanOrEqual(2)
  expect(h.task.context.outcome).toBe('ready_for_submit')
  expect(records.mock.calls.map(([r]) => r.details?.decisionStage)).toEqual(expect.arrayContaining(['tool_route', 'tool_arguments', 'result_check']))
  expect(records.mock.calls.filter(([r]) => r.purpose === 'jev_plan')).toHaveLength(2)
})
it('unknown execution receipts are freshly observed and retained before final review', async () => {
  const h = harness([[batch()], [finish]], { uncertain: true })
  await h.run()
  expect(h.actions).toHaveLength(1)
  expect(h.task.context.outcome).toBe('ready_for_submit')
  expect((h.task.context as any).localJevState.execution[0]).toMatchObject({ result: { status: 'uncertain' }, before: { elements: [{ value: '' }, expect.anything()] }, after: { elements: [{ value: 'Alice' }, expect.anything()] } })
  expect(h.task.context.localJevState!.execution[0]!.afterEvidence).toEqual({ source: 'followup_observation', factsVersion: 1, interrupted: false })
})
it('PLAN question answers invalidate the old batch and resume through local PLAN', async () => {
  const h = harness([[{ name: 'ask_user', id: 'ask', args: { question: 'Which name?', options: [], allowFreeText: true } }], [batch()], [finish]])
  await h.run()
  expect(h.questions).toHaveLength(1)
  await h.core.resumeRuntimeTask(h.task, h.channel, undefined, { questionId: h.questions[0]!.questionId, source: 'free_text', value: 'Alice' })
  expect(h.value, h.activity.join('\n')).toBe('Alice')
  expect(h.task.context.outcome).toBe('ready_for_submit')
  expect((h.task.context as any).localJevState.factsVersion).toBe(2)
})
it('native provider errors park progress without ordinary Agent fallback or another PLAN', async () => {
  const h = harness([[batch()], [finish]], { evaluate: async () => { throw new Error('network down') } })
  await h.run()
  expect(h.task.context.waitingForUser).toBe(true)
  expect(h.actions).toHaveLength(0)
  expect(h.task.context.outcome).toBeUndefined()
})
it('observer names local route, arguments and outcome generations distinctly', async () => {
  const { jevObservationPurpose, jevObservationQuestionKind } = await import('../src/server/model-observer.js')
  expect(jevObservationPurpose({ tool: {} })).toBe('jev_tool_route')
  expect(jevObservationPurpose({ arguments: {} })).toBe('jev_tool_arguments')
  expect(jevObservationPurpose({ satisfied: {}, unsatisfied: {} })).toBe('jev_result_check')
  expect(jevObservationPurpose({ n0: { type: 'score' } })).toBe('jev_candidate_score')
  expect(jevObservationQuestionKind({ satisfied: {} })).toBe('completion')
})
it('an amended task cancels an in-flight route and only the replacement batch can execute', async () => {
  let release!: () => void
  let routeStarted!: () => void
  const started = new Promise<void>(r => { routeStarted = r })
  let first = true
  const h = harness([[batch()], [batch('Bob')], [finish]], { evaluate: async req => {
    if (first && req.questions.tool) { first = false; routeStarted(); await new Promise<void>(r => { release = r }) }
    return evaluator(req)
  } })
  const original = h.run()
  await started
  h.core.takeoverRuntimeTask(h.task, 1, h.channel)
  const resume = h.core.resumeRuntimeTask(h.task, h.channel, undefined, undefined, 'Use Bob instead')
  release()
  await Promise.all([original, resume])
  expect(h.actions).toHaveLength(1)
  expect(h.value).toBe('Bob')
  expect(h.task.context.outcome).toBe('ready_for_submit')
})
it('a stale answer cannot revive an answered local question', async () => {
  const h = harness([[{ name: 'ask_user', id: 'ask', args: { question: 'Which name?', options: [], allowFreeText: true } }], [finish]])
  await h.run()
  const answer = { questionId: h.questions[0]!.questionId, source: 'free_text' as const, value: 'Alice' }
  await h.core.resumeRuntimeTask(h.task, h.channel, undefined, answer)
  const observes = h.observes
  await h.core.resumeRuntimeTask(h.task, h.channel, undefined, answer)
  expect(h.observes).toBe(observes)
  expect(h.actions).toHaveLength(0)
})
it.each([false, true])('the real local entry honors the independent Gate switch (%s)', async gateEnabled => {
  const evaluate = vi.fn(async (req: JevRequest) => {
    const response = await evaluator(req)
    if (req.questions.risk_judgment) for (const [id, answer] of Object.entries(response.answers)) {
      answer.confidence = 1
      answer.probabilities = Object.fromEntries(Object.keys(req.questions[id]!.criteria!).map(k => [k, k === answer.choice ? 1 : 0]))
    }
    return response
  })
  const h = harness([[batch()], [finish]], { evaluate, gateEnabled })
  await h.run()
  expect(h.actions).toHaveLength(1)
  expect(evaluate.mock.calls.some(([r]) => r.questions.risk_judgment)).toBe(gateEnabled)
})
const riskyEvaluator = async (request: JevRequest) => {
  const response = await evaluator(request)
  if (request.questions.risk_judgment) for (const [id, answer] of Object.entries(response.answers)) {
    answer.choice = id === 'risk_judgment' ? 'authorization_needed' : 'needed'
    answer.confidence = 1
    answer.probabilities = Object.fromEntries(Object.keys(request.questions[id]!.criteria!).map(k => [k, k === answer.choice ? 1 : 0]))
  }
  return response
}
it.each([false, true])('one-action approval retains the actual authorized execution before the loop resumes (SDK=%s)', async hostAuthorization => {
  const h = harness([[batch()], [finish]], { evaluate: riskyEvaluator, gateEnabled: true, hostAuthorization })
  await h.run()
  expect(h.actions).toHaveLength(0)
  expect(h.questions).toHaveLength(1)
  expect(h.questions[0]!.purpose).toBe('action_authorization')
  await h.core.resumeRuntimeTask(h.task, h.channel, undefined, { questionId: h.questions[0]!.questionId, source: 'option', optionId: 'authorize', value: '确认执行一次' })
  expect(h.actions).toHaveLength(1)
  expect(h.value).toBe('Alice')
  expect(h.task.context.outcome, h.activity.join('\n')).toBe('ready_for_submit')
  const sent = h.task.context.localJevState!.execution.filter(e => 'dispatch' in e.result && e.result.dispatch === 'sent')
  expect(sent).toHaveLength(1)
  expect(sent[0]!.before.elements[0]!.value).toBe('')
  expect(sent[0]!.after!.elements[0]!.value).toBe('Alice')
})
it('rejecting an authorization returns to PLAN with rejection facts and sends no action', async () => {
  const h = harness([[batch()], [{ ...finish, args: { kind: 'waiting_user', message: 'The requested action was declined' } }]], { evaluate: riskyEvaluator, gateEnabled: true })
  await h.run()
  await h.core.resumeRuntimeTask(h.task, h.channel, undefined, { questionId: h.questions[0]!.questionId, source: 'option', optionId: 'cancel', value: '暂不执行' })
  expect(h.actions).toHaveLength(0)
  expect(h.task.context.localJevState!.userFacts).toMatchObject({ authorizationRejected: { action: { type: 'input' } } })
  expect(h.task.context.waitingForUser).toBe(true)
})
it('PLAN can await pending page evidence without executing again or asking the user', async () => {
  const h = harness([[{ name: 'observe_page', id: 'wait', args: { reason: 'The requested save is still pending' } }], [finish]], { delayedObservation: true })
  await h.run()
  expect(h.observes).toBe(2)
  expect(h.actions).toHaveLength(0)
  expect(h.questions).toHaveLength(0)
  expect(h.task.context.outcome).toBe('ready_for_submit')
})
it('a cancelled route cannot send a late decision to the SDK', async () => {
  let release!: () => void, started!: () => void
  const start = new Promise<void>(r => { started = r })
  const h = harness([[batch()]], { evaluate: async req => { started(); await new Promise<void>(r => { release = r }); return evaluator(req) } })
  const run = h.run()
  await start
  h.core.suspendRuntimeTask(h.task)
  release()
  await run
  expect(h.actions).toHaveLength(0)
  expect(h.task.context.waitingForUser).toBe(true)
  expect(h.task.context.outcome).toBeUndefined()
})
it('a late Gate response after suspension cannot even display an obsolete approval', async () => {
  let release!: () => void, started!: () => void
  const start = new Promise<void>(r => { started = r })
  const h = harness([[batch()]], { gateEnabled: true, evaluate: async req => {
    if (req.questions.risk_judgment) { started(); await new Promise<void>(r => { release = r }) }
    return riskyEvaluator(req)
  } })
  const run = h.run()
  await start
  h.core.suspendRuntimeTask(h.task)
  release()
  await run
  expect(h.actions).toHaveLength(0)
  expect(h.questions).toHaveLength(0)
  expect(h.task.context.pendingAuthorization).toBeUndefined()
})
it('an answer for another question cannot consume a pending local authorization', async () => {
  const h = harness([[batch()], [finish]], { evaluate: riskyEvaluator, gateEnabled: true })
  await h.run()
  const pending = h.task.context.pendingAuthorization
  await h.core.resumeRuntimeTask(h.task, h.channel, undefined, { questionId: 'obsolete', source: 'option', optionId: 'authorize', value: 'yes' })
  expect(h.task.context.pendingAuthorization).toEqual(pending)
  expect(h.actions).toHaveLength(0)
  expect(h.task.context.waitingForUser).toBe(true)
})
it.each([false, true])('an authorized action with unknown receipt is observed without replay (SDK=%s)', async hostAuthorization => {
  const h = harness([[batch()], [finish]], { evaluate: riskyEvaluator, gateEnabled: true, hostAuthorization, uncertain: true })
  await h.run()
  await h.core.resumeRuntimeTask(h.task, h.channel, undefined, { questionId: h.questions[0]!.questionId, source: 'option', optionId: 'authorize', value: 'yes' })
  expect(h.actions).toHaveLength(1)
  expect(h.task.context.outcome).toBe('ready_for_submit')
  expect(h.task.context.localJevState!.execution.at(-1)).toMatchObject({ result: { status: 'uncertain' }, after: { elements: [{ value: 'Alice' }, expect.anything()] } })
})
it('a provider failure after a dispatched action keeps history for a fresh PLAN on explicit retry', async () => {
  let failed = false
  const h = harness([[batch()], [finish]], { evaluate: async req => {
    if (req.questions.satisfied && !failed) { failed = true; throw new Error('Result service unavailable') }
    return evaluator(req)
  } })
  await h.run()
  expect(h.value).toBe('Alice')
  expect(h.task.context.waitingForUser).toBe(true)
  expect(h.task.context.localJevState!.execution).toHaveLength(1)
  await h.core.resumeRuntimeTask(h.task, h.channel)
  expect(h.actions).toHaveLength(1)
  expect(h.task.context.outcome).toBe('ready_for_submit')
  expect(h.task.context.localJevState!.previousBatch?.tasks[0]!.intent).toBe('Set name')
  expect(h.task.context.localJevState!.execution[0]!.after!.elements[0]!.value).toBe('Alice')
})
it('an unknown result returns to the same PLAN with fresh observation instead of assuming completion', async () => {
  const recordEvent = vi.spyOn(ModelObserver.prototype, 'recordEvent')
  recordEvent.mockImplementation(() => {})
  const h = harness([[batch()], [{ ...finish, args: { kind: 'waiting_user', message: 'The result cannot be verified' } }]], { evaluate: async req => {
    const response = await evaluator(req)
    if (req.questions.satisfied) for (const answer of Object.values(response.answers)) answer.noul = .5
    return response
  } })
  await h.run()
  expect(h.actions).toHaveLength(1)
  expect(h.observes).toBe(2)
  expect(h.task.context.waitingForUser).toBe(true)
  expect(h.task.context.outcome).toBeUndefined()
  expect(recordEvent.mock.calls.some(([r]) => r.event === 'jev.local.decision_applied' && r.details?.reason === 'RESULT_UNKNOWN')).toBe(true)
})

it('blocks a no-progress repeat after RESULT_UNKNOWN and lets PLAN wait instead of resending', async () => {
  const recordEvent = vi.spyOn(ModelObserver.prototype, 'recordEvent')
  recordEvent.mockImplementation(() => {})
  const h = harness([[makeBatch(true)], [makeBatch(true)], [{ ...finish, args: { kind: 'waiting_user', message: 'The entry is unavailable' } }]], { noProgressClick: true, uncertain: true, noSaveStateChange: true,
    evaluate: async req => {
      const response = await evaluator(req)
      if (req.questions.satisfied) for (const answer of Object.values(response.answers)) answer.noul = .5
      return response
    } })
  await h.run()
  expect(h.actions).toHaveLength(1)
  expect(h.task.context.waitingForUser).toBe(true)
  expect(recordEvent).toHaveBeenCalledWith(expect.objectContaining({ event: 'jev.local.no_progress_repeat_blocked' }))
  expect(h.activity).toContain('JEV 执行局部任务：Open the records module')
  expect(h.activity).toContain('PLAN 正在准备当前局部任务并核对用户要求')
})

it('blocks a repeated not-sent no-op after result proves the target unchanged', async () => {
  const recordEvent = vi.spyOn(ModelObserver.prototype, 'recordEvent')
  recordEvent.mockImplementation(() => {})
  const h = harness([[selectBatch('Blue')], [selectBatch('Blue')], [{ ...finish, args: { kind: 'waiting_user', message: 'The target option is unavailable' } }]], { select: { current: 'Current', target: 'Blue' }, taskInput: 'Set name to Blue' })
  h.enableNoopNotSent()
  await h.run()
  expect(h.actions).toHaveLength(1)
  expect(h.actions[0]).toMatchObject({ type: 'select', value: 'Blue' })
  expect(recordEvent).toHaveBeenCalledWith(expect.objectContaining({ event: 'jev.local.no_progress_repeat_blocked' }))
  expect(h.task.context.waitingForUser).toBe(true)
})

it('allows a different logical target after no-progress feedback', async () => {
  const h = harness([[makeBatch(true)], [batch('Bob')], [finish]], { noProgressClick: true, uncertain: true,
    evaluate: async req => {
      const response = await evaluator(req)
      if (req.questions.satisfied) for (const answer of Object.values(response.answers)) answer.noul = .5
      return response
    } })
  await h.run()
  expect(h.actions.map(action => action.type), h.activity.join('\n')).toEqual(['click', 'input'])
  expect(h.task.context.outcome).toBe('ready_for_submit')
})

it('routes an undispatched action-only task to action arguments instead of treating an unknown result as a dispatch', async () => {
  const recordEvent = vi.spyOn(ModelObserver.prototype, 'recordEvent')
  recordEvent.mockImplementation(() => {})
  const save = { name: 'fill_plan', id: 'save-plan', args: { tasks: [{ target: 'save-button-1', intent: 'Save changes', constraints: [] }] } }
  const h = harness([[save], [finish]], { save: true, immediateSave: true, taskInput: 'Save changes', evaluate: async req => {
    const response = await evaluator(req)
    if (req.questions.arguments?.criteria) {
      const criteria = req.questions.arguments.criteria
      const choice = Object.entries(criteria).find(([, value]) => String(value).includes('"type":"click"'))![0]
      response.answers.arguments = { type: 'choice', choice, confidence: .55,
        probabilities: Object.fromEntries(Object.keys(criteria).map(key => [key, key === choice ? .55 : .45 / (Object.keys(criteria).length - 1)])) }
    }
    return response
  } })
  await h.run()
  expect(h.actions.map(action => action.type), h.activity.join('\n')).toEqual(['click'])
  expect(h.saved, h.activity.join('\n')).toBe(true)
  expect(recordEvent.mock.calls.some(([event]) => event.event === 'jev.local.decision_applied' && event.details?.reason === 'RESULT_UNKNOWN')).toBe(false)
})

it('allows an evidenced retry after the prior action changed page facts', async () => {
  const recordEvent = vi.spyOn(ModelObserver.prototype, 'recordEvent')
  recordEvent.mockImplementation(() => {})
  const save = { name: 'fill_plan', id: 'save-plan', args: { tasks: [{ target: 'save-button-1', intent: 'Save changes', constraints: [] }] } }
  const h = harness([[save], [save], [finish]], { save: true, saveFailure: true, immediateSave: true, taskInput: 'Save changes', evaluate: async req => {
    const response = await evaluator(req)
    if (req.questions.arguments?.criteria) {
      const criteria = req.questions.arguments.criteria
      const choice = Object.entries(criteria).find(([, value]) => String(value).includes('"type":"click"'))![0]
      response.answers.arguments = { type: 'choice', choice, confidence: .55,
        probabilities: Object.fromEntries(Object.keys(criteria).map(key => [key, key === choice ? .55 : .45 / (Object.keys(criteria).length - 1)])) }
    }
    return response
  } })
  await h.run()
  expect(h.actions.map(action => action.type), h.activity.join('\n')).toEqual(['click', 'click'])
  expect(h.saved, h.activity.join('\n')).toBe(true)
  expect(recordEvent.mock.calls.some(([event]) => event.event === 'jev.local.no_progress_repeat_blocked')).toBe(false)
})
it('pausing a pending PLAN observation stops polling and never marks completion', async () => {
  const h = harness([[{ name: 'observe_page', id: 'wait', args: { reason: 'Pending response' } }], [finish]])
  const run = h.run()
  await vi.waitFor(() => expect(h.observes).toBeGreaterThanOrEqual(2))
  h.core.suspendRuntimeTask(h.task)
  await run
  expect(h.task.context.outcome).toBeUndefined()
  expect(h.actions).toHaveLength(0)
  expect(h.task.context.waitingForUser).toBe(true)
})
it('technical observation failure parks and retains an unknown execution until resume readback', async () => {
  const h = harness([[batch()], [finish]], { uncertain: true, failObserveAt: 2 })
  await h.run()
  expect(h.task.context.waitingForUser).toBe(true)
  expect(h.task.context.outcome).toBeUndefined()
  await h.core.resumeRuntimeTask(h.task, h.channel)
  expect(h.task.context.outcome).toBe('ready_for_submit')
  expect(h.actions).toHaveLength(1)
  expect(h.task.context.localJevState!.execution[0]!.after!.elements[0]!.value).toBe('Alice')
})
it('takeover during a dispatched action preserves an unknown receipt under its original facts version', async () => {
  const h = harness([[batch()], [finish]], { holdReceipt: true })
  const run = h.run()
  await vi.waitFor(() => expect(h.actions).toHaveLength(1))
  h.core.takeoverRuntimeTask(h.task, 1, h.channel)
  const resume = h.core.resumeRuntimeTask(h.task, h.channel, undefined, undefined, 'The displayed name is correct; stop here')
  await Promise.all([run, resume])
  expect(h.actions).toHaveLength(1)
  expect(h.task.context.outcome).toBe('ready_for_submit')
  expect(h.task.context.localJevState!.execution[0]).toMatchObject({ factsVersion: 1, result: { status: 'uncertain' } })
  expect(h.task.context.localJevState!.execution[0]!.after).toBeUndefined()
})
it('multiple local batches reach an explicitly requested save endpoint only after asynchronous save readback', async () => {
  const save = { name: 'fill_plan', id: 'save-plan', args: { tasks: [{ target: 'save-button-1', intent: 'Save changes', constraints: [] }] } }
  const h = harness([[batch()], [save], [{ name: 'observe_page', id: 'wait', args: { reason: 'Save is pending' } }], [finish]], {
    save: true, taskInput: 'Set Name to Alice and save', evaluate: async req => {
      const response = await evaluator(req)
      const state = req.state as { task?: { intent: string }; page?: { content: string } }
      if (req.questions.arguments && state.task?.intent === 'Save changes') {
        const argumentCriteria = req.questions.arguments.criteria!
        const choice = Object.entries(argumentCriteria).find(([, v]) => String(v).includes('"type":"click"'))![0]
        response.answers.arguments = { type: 'choice', choice, confidence: .55, probabilities: Object.fromEntries(Object.keys(argumentCriteria).map(k => [k, k === choice ? .55 : .45 / (Object.keys(argumentCriteria).length - 1)])) }
      }
      if (req.questions.satisfied && state.page?.content === 'Saving') for (const answer of Object.values(response.answers)) answer.noul = .5
      return response
    },
  })
  await h.run()
  expect(h.actions.map(a => a.type), h.activity.join('\n')).toEqual(['input', 'click'])
  expect(h.saved).toBe(true)
  expect(h.task.context.outcome, h.activity.join('\n')).toBe('ready_for_submit')
  expect(h.task.context.localJevState!.execution).toHaveLength(2)
})
it('candidate scores have their own generation and inform a later route without executing directly', async () => {
  let first = true
  const records = vi.spyOn(ModelObserver.prototype, 'record')
  const h = harness([[batch()], [finish]], { evaluate: async req => {
    const response = await evaluator(req)
    if (req.questions.tool && first) {
      first = false
      const choice = 'compare_candidates'
      response.answers.tool = { type: 'choice', choice, confidence: 1, probabilities: Object.fromEntries(Object.keys(req.questions.tool.criteria!).map(k => [k, k === choice ? 1 : 0])) }
    }
    return response
  }, evaluateScore: async req => {
    expect(h.actions).toHaveLength(0)
    return { model: 'bocha-jev-v1', usage: { input_tokens: 7, output_tokens: 2 }, answers: Object.fromEntries(Object.entries(req.questions).map(([id, question]) => [id, {
      type: 'score', score: 3, confidence: 1, probabilities: { 0: 0, 1: 0, 2: 0, 3: 1 }, legend: Object.fromEntries((question.criteria as string[]).map((text, i) => [i, text])),
    }])) }
  } })
  await h.run()
  expect(h.actions).toHaveLength(1)
  expect(h.task.context.outcome).toBe('ready_for_submit')
  const score = records.mock.calls.find(([r]) => r.purpose === 'jev_candidate_score')?.[0]
  expect(score).toMatchObject({ inputTokens: 7, outputTokens: 2, details: { decisionStage: 'candidate_score' } })
})
it('the result wire describes the actual Gate-rebound action and its fresh pre-execution facts', async () => {
  const requests: JevRequest[] = []
  let gateCalls = 0
  const h = harness([[batch()], [finish]], { rebindOnObserve: true, gateEnabled: true, evaluate: async req => {
    requests.push(structuredClone(req))
    const response = await evaluator(req)
    if (req.questions.risk_judgment && ++gateCalls > 1) for (const [id, answer] of Object.entries(response.answers)) {
      answer.confidence = 1
      answer.probabilities = Object.fromEntries(Object.keys(req.questions[id]!.criteria!).map(k => [k, k === answer.choice ? 1 : 0]))
    }
    return response
  } })
  await h.run()
  expect(h.task.context.outcome, h.activity.join('\n')).toBe('ready_for_submit')
  expect(h.actions[0]!.target!.elementId).toBe('field-name-2')
  const resultState = requests.find(r => r.questions.satisfied)!.state as Record<string, unknown>
  expect(resultState.recentResult).toEqual({ tool: 'execute_action', outcome: {
    action: 'input', target: { name: 'Name', row: 'Refreshed project row' }, requestedValue: 'Alice',
    beforeContent: 'Fresh page after Gate observation', status: 'succeeded', dispatch: 'sent', effect: 'satisfied',
  } })
})
it('observe_local supplies its no-mutation receipt to the next route', async () => {
  const requests: JevRequest[] = []
  let routed = false
  const h = harness([[batch()], [finish]], { evaluate: async req => {
    requests.push(structuredClone(req))
    const response = await evaluator(req)
    if (req.questions.tool && !routed) {
      routed = true
      response.answers.tool = { type: 'choice', choice: 'observe_local', confidence: 1, probabilities: Object.fromEntries(Object.keys(req.questions.tool.criteria!).map(k => [k, k === 'observe_local' ? 1 : 0])) }
    }
    return response
  } })
  await h.run()
  const next = requests.filter(r => r.questions.tool)[1]!.state as Record<string, unknown>
  expect(next.recentResult).toEqual({ tool: 'observe_local', outcome: 'Fresh SDK observation requested; no page mutation' })
  expect(h.actions).toHaveLength(1)
})
it.each(['next_task', 'new_batch'] as const)('a %s starts with current before facts and a reset observation scope', async transition => {
  const first = batch()
  const nextTask = { target: 'field-name-1', intent: 'Check name is present', constraints: [] }
  const plan = transition === 'next_task' ? { ...first, args: { tasks: [...first.args.tasks, nextTask] } } : first
  const nextPlan = { ...first, args: { tasks: [nextTask] } }
  let expanded = false
  const requests: JevRequest[] = []
  let h: ReturnType<typeof harness>
  h = harness(transition === 'next_task' ? [[plan], [finish]] : [[plan], [nextPlan], [finish]], { evaluate: async req => {
    requests.push(structuredClone(req))
    const response = await evaluator(req)
    const state = req.state as { task?: { intent: string } }
    if (req.questions.tool && !expanded) {
      expanded = true
      response.answers.tool = { type: 'choice', choice: 'observe_local', confidence: 1, probabilities: Object.fromEntries(Object.keys(req.questions.tool.criteria!).map(k => [k, k === 'observe_local' ? 1 : 0])) }
    } else if (req.questions.tool && state.task?.intent === nextTask.intent) {
      expect(h.task.context.localJevState!.expanded).toBe(false)
      response.answers.tool = { type: 'choice', choice: 'verify_result', confidence: 1, probabilities: Object.fromEntries(Object.keys(req.questions.tool.criteria!).map(k => [k, k === 'verify_result' ? 1 : 0])) }
    }
    return response
  } })
  await h.run()
  expect(h.task.context.outcome, h.activity.join('\n')).toBe('ready_for_submit')
  const result = requests.filter(r => r.questions.satisfied).at(-1)!.state as { observationsByInstance: Array<{ before: { valueReadback: { value: string } } }> }
  expect(result.observationsByInstance[0]!.before.valueReadback.value).toBe('Alice')
})
it('an SDK authorization interrupted by an amendment retains the authorization dispatch facts version', async () => {
  const h = harness([[batch()], [finish]], { gateEnabled: true, hostAuthorization: true, holdReceipt: true })
  await h.run()
  const authorization = h.core.resumeRuntimeTask(h.task, h.channel, undefined, { questionId: h.questions[0]!.questionId, source: 'option', optionId: 'authorize', value: 'yes' })
  await vi.waitFor(() => expect(h.actions).toHaveLength(1))
  h.core.takeoverRuntimeTask(h.task, 1, h.channel)
  const resume = h.core.resumeRuntimeTask(h.task, h.channel, undefined, undefined, 'The displayed name is correct; stop here')
  await Promise.all([authorization, resume])
  expect(h.task.context.localJevState!.execution.find(e => e.result.status === 'uncertain')).toMatchObject({ factsVersion: 1, result: { status: 'uncertain' } })
  const updatedContext = h.task.context
  expect(h.releaseReceipt()).toBe(false)
  await Promise.resolve()
  expect(h.task.context).toBe(updatedContext)
  expect(h.task.context.taskInput).toContain('The displayed name is correct; stop here')
  expect(h.actions).toHaveLength(1)
  expect(h.task.context.outcome).toBe('ready_for_submit')
})
it.each(['fresh_observation', 'execution_receipt'] as const)('Gate-only approval interrupted during %s cannot overwrite an amended run', async phase => {
  const h = harness([[batch()], [finish]], { gateEnabled: true, evaluate: riskyEvaluator,
    ...(phase === 'fresh_observation' ? { holdObserveAt: 2 } : { holdReceipt: true }),
  })
  await h.run()
  expect(h.task.context.pendingAuthorization?.gateOnly).toBe(true)
  const authorization = h.core.resumeRuntimeTask(h.task, h.channel, undefined, { questionId: h.questions[0]!.questionId, source: 'option', optionId: 'authorize', value: 'yes' })
  await vi.waitFor(() => phase === 'fresh_observation' ? expect(h.observes).toBe(2) : expect(h.actions).toHaveLength(1))
  h.core.takeoverRuntimeTask(h.task, 1, h.channel)
  const resume = h.core.resumeRuntimeTask(h.task, h.channel, undefined, undefined, 'Stop now and preserve the current page')
  await Promise.all([authorization, resume])
  expect(h.task.context.taskInput).toContain('Stop now and preserve the current page')
  expect(h.task.context.outcome).toBe('ready_for_submit')
  expect(h.actions).toHaveLength(phase === 'fresh_observation' ? 0 : 1)
  if (phase === 'execution_receipt') {
    expect(h.task.context.localJevState!.execution.find(e => e.result.status === 'uncertain')!.factsVersion).toBe(1)
    expect(h.releaseReceipt()).toBe(false)
  }
})
it('a valid SDK authorization question raised after Gate approval remains attached to the active recovery', async () => {
  const h = harness([[batch()], [finish]], { gateEnabled: true, evaluate: riskyEvaluator, sdkAuthorizationOnExecute: true })
  await h.run()
  await h.core.resumeRuntimeTask(h.task, h.channel, undefined, { questionId: h.questions[0]!.questionId, source: 'option', optionId: 'authorize', value: 'yes' })
  expect(h.questions).toHaveLength(2)
  expect(h.task.context.pendingAuthorization?.questionId).toBe(h.questions[1]!.questionId)
  expect(h.task.context.waitingForUser).toBe(true)
  expect(h.actions).toHaveLength(0)
  await h.core.resumeRuntimeTask(h.task, h.channel, undefined, { questionId: h.questions[1]!.questionId, source: 'option', optionId: 'authorize', value: 'yes' })
  expect(h.actions).toHaveLength(1)
  expect(h.task.context.outcome).toBe('ready_for_submit')
})
it('manual handoff reaches resumed PLAN as distinct user facts alongside fresh page and historical execution', async () => {
  vi.stubEnv('LANGFUSE_CAPTURE_PROMPTS', '1')
  const records = vi.spyOn(ModelObserver.prototype, 'record')
  let release!: () => void, started!: () => void
  const start = new Promise<void>(r => { started = r })
  const h = harness([[batch()], [finish]], { evaluate: async req => {
    if (req.questions.satisfied) { started(); await new Promise<void>(r => { release = r }) }
    return evaluator(req)
  } })
  const run = h.run()
  await start
  h.core.takeoverRuntimeTask(h.task, 1, h.channel)
  h.manualEdit('Manually chosen name', true)
  const handoff = { entries: [
    { eventType: 'input' as const, target: { name: 'Name' }, finalState: 'Manually chosen name' },
    { eventType: 'pointerdown' as const, target: { name: 'Add editor' }, finalState: 'Created one additional object intentionally' },
  ] }
  const resumed = h.core.resumeRuntimeTask(h.task, h.channel, handoff)
  release()
  await Promise.all([run, resumed])
  const planInput = records.mock.calls.filter(([r]) => r.purpose === 'jev_plan').at(-1)![0].input as Array<{ content: string }>
  const wire = JSON.parse(planInput.at(-1)!.content)
  expect(wire.userFacts.humanHandoff).toMatchObject({ source: 'user_manual_actions', entries: handoff.entries })
  expect(wire.userFacts.humanHandoff.interpretation).toContain('not SDK execution evidence')
  expect(wire.page.elements).toEqual(expect.arrayContaining([
    expect.objectContaining({ name: 'Name', value: 'Manually chosen name' }),
    expect.objectContaining({ name: 'Manual extra object', value: 'Keep this user-created object' }),
  ]))
  expect(wire.execution[0]).toMatchObject({ factsVersion: 1, currentUserFacts: false })
  expect(wire.execution[0].afterEvidence).toEqual({ source: 'sdk_receipt', factsVersion: 1, interrupted: false })
  expect(wire.execution[0].elements.changed).toEqual(expect.arrayContaining([expect.objectContaining({ after: expect.objectContaining({ name: 'Name', value: 'Alice' }) })]))
  expect(JSON.stringify(wire.execution[0].elements)).not.toContain('Manual extra object')
  expect(h.task.context.localJevState!.factsVersion).toBe(2)
  expect(h.actions).toHaveLength(1)
})
it('an empty handoff does not manufacture a new user facts version', async () => {
  const h = harness([[{ name: 'ask_user', id: 'ask', args: { question: 'Continue?', options: [], allowFreeText: true } }], [finish]])
  await h.run()
  await h.core.resumeRuntimeTask(h.task, h.channel, { entries: [] })
  expect(h.task.context.localJevState!.factsVersion).toBe(1)
  expect(h.task.context.localJevState!.userFacts).toBeUndefined()
})

it.each(['in_flight_takeover', 'unknown_then_takeover', 'amendment'] as const)('a %s cannot attribute later user changes to an earlier unknown action', async boundary => {
  vi.stubEnv('LANGFUSE_CAPTURE_PROMPTS', '1')
  const records = vi.spyOn(ModelObserver.prototype, 'record')
  const h = harness([[batch()], [finish]], boundary === 'in_flight_takeover'
    ? { holdReceipt: true } : { uncertain: true, failObserveAt: 2 })
  const run = h.run()
  if (boundary === 'in_flight_takeover') await vi.waitFor(() => expect(h.actions).toHaveLength(1))
  else await run
  if (boundary !== 'amendment') h.core.takeoverRuntimeTask(h.task, 1, h.channel)
  h.manualEdit('User changed name', true)
  await h.core.resumeRuntimeTask(h.task, h.channel,
    boundary === 'amendment' ? undefined : { entries: [{ eventType: 'pointerdown', target: { name: 'Add editor' } }] },
    undefined, boundary === 'amendment' ? 'Keep my current values and additional object' : undefined)
  await run
  const plan = records.mock.calls.filter(([r]) => r.purpose === 'jev_plan').at(-1)![0].input as Array<{ content: string }>
  const wire = JSON.parse(plan.at(-1)!.content)
  expect(wire.execution).toHaveLength(1)
  expect(wire.execution[0]).toMatchObject({ factsVersion: 1, currentUserFacts: false, receipt: { status: 'uncertain' } })
  expect(wire.execution[0].after).toBeUndefined()
  expect(wire.execution[0].afterObservation).toBeUndefined()
  expect(wire.page.elements).toEqual(expect.arrayContaining([
    expect.objectContaining({ name: 'Name', value: 'User changed name' }),
    expect.objectContaining({ name: 'Manual extra object' }),
  ]))
  expect(h.task.context.localJevState!.execution[0]!.after).toBeUndefined()
  expect(h.actions).toHaveLength(1)
  expect(h.task.context.outcome).toBe('ready_for_submit')
})

it('routes a result-provider failure through fresh PLAN without replaying the executed action', async () => {
  vi.stubEnv('LANGFUSE_CAPTURE_PROMPTS', '1')
  const records = vi.spyOn(ModelObserver.prototype, 'record')
  const h = harness([[batch()], [finish]], { evaluate: async req => {
    if (req.questions.satisfied) throw new JevProviderError('PROVIDER_INPUT_TOO_LARGE')
    return evaluator(req)
  } })
  await h.run()
  expect(h.actions).toHaveLength(1)
  expect(h.task.context.outcome).toBe('ready_for_submit')
  expect(h.observes).toBe(2)
  const calls = records.mock.calls.filter(([r]) => r.purpose === 'jev_plan')
  expect(calls).toHaveLength(2)
  const wire = JSON.parse((calls[1]![0].input as Array<{ content: string }>).at(-1)!.content)
  expect(wire.dispatchFeedback).toMatchObject({ reason: 'PROVIDER_INPUT_TOO_LARGE', stage: 'result_check', executed: true, task: 'Set name' })
  expect(wire.execution[0].elements.changed[0].after.value).toBe('Alice')
  expect(wire.page.elements[0].value).toBe('Alice')
  expect(calls.every(([r]) => r.details?.localPlanPhase === 'plan')).toBe(true)
})
it.each(['PROVIDER_UNAVAILABLE', 'PROVIDER_TIMEOUT', 'PROVIDER_RATE_LIMITED'] as const)('recovers one transient %s through PLAN and a bounded retry', async code => {
  let failures = 0
  const h = harness([[batch()], [batch()], [finish]], { evaluate: async req => {
    if (req.questions.tool && failures++ === 0) throw new JevProviderError(code)
    return evaluator(req)
  } })
  await h.run()
  expect(h.actions).toHaveLength(1)
  expect(h.task.context.outcome).toBe('ready_for_submit')
  expect(h.observes).toBeGreaterThanOrEqual(3)
})
it.each(['PROVIDER_UNAVAILABLE', 'PROVIDER_INPUT_TOO_LARGE', 'PROVIDER_CONFIGURATION'] as const)('bounds persistent %s after one PLAN recovery', async code => {
  let attempts = 0
  const records = vi.spyOn(ModelObserver.prototype, 'record')
  const h = harness([[batch()], [batch()]], { churnObservation: true, evaluate: async () => { attempts++; throw new JevProviderError(code) } })
  await h.run()
  expect(attempts).toBe(code === 'PROVIDER_UNAVAILABLE' ? 2 : 1)
  expect(records.mock.calls.filter(([r]) => r.purpose === 'jev_plan')).toHaveLength(2)
  expect(h.actions).toHaveLength(0)
  expect(h.task.context.waitingForUser).toBe(true)
  expect(h.task.context.outcome).toBeUndefined()
})
it.each(['PROVIDER_UNAVAILABLE', 'PROVIDER_TIMEOUT', 'PROVIDER_RATE_LIMITED'] as const)('does not renew %s recovery merely because PLAN paraphrases the same work', async code => {
  let attempts = 0
  const records = vi.spyOn(ModelObserver.prototype, 'record')
  const paraphrases = ['Set name to Alice', 'Populate the name with Alice', 'Make the name field contain Alice'].map(intent => {
    const plan = batch(); plan.args.tasks[0]!.intent = intent; return [plan]
  })
  const h = harness([...paraphrases, [finish]], { churnObservation: true,
    evaluate: async () => { attempts++; throw new JevProviderError(code) } })
  await h.run()
  expect(attempts).toBe(2)
  expect(records.mock.calls.filter(([r]) => r.purpose === 'jev_plan')).toHaveLength(2)
  expect(h.task.context.waitingForUser).toBe(true)
  expect(h.task.context.outcome).toBeUndefined()
  expect(h.actions).toHaveLength(0)
})
it('new page facts renew the opportunity to reconcile a service failure', async () => {
  let routes = 0
  const h = harness([[batch()], [batch()], [batch()], [finish]], { delayedObservation: true, evaluate: async req => {
    if (req.questions.tool && ++routes <= 2) throw new JevProviderError('PROVIDER_UNAVAILABLE')
    const response = await evaluator(req)
    if (req.questions.tool) response.answers.tool = { type: 'choice', choice: 'verify_result', confidence: 1,
      probabilities: Object.fromEntries(Object.keys(req.questions.tool.criteria!).map(k => [k, k === 'verify_result' ? 1 : 0])) }
    return response
  } })
  await h.run()
  expect(routes).toBe(3)
  expect(h.value).toBe('Alice')
  expect(h.actions).toHaveLength(0)
  expect(h.task.context.outcome).toBe('ready_for_submit')
})
it('a different successful SDK action renews result-provider recovery', async () => {
  let failures = 0
  const h = harness([[batch()], [batch('Bob')], [finish]], { taskInput: 'Set Name to Bob', evaluate: async req => {
    if (req.questions.satisfied && failures < 2) { failures++; throw new JevProviderError('PROVIDER_UNAVAILABLE') }
    return evaluator(req)
  } })
  await h.run()
  expect(failures).toBe(2)
  expect(h.actions, h.activity.join('\n')).toHaveLength(2)
  expect(h.value).toBe('Bob')
  expect(h.task.context.outcome).toBe('ready_for_submit')
})
it('a successful service response clears its earlier fault before a later failure with unchanged page facts', async () => {
  let routes = 0
  const h = harness([[batch()], [batch()], [batch()], [batch()], [finish]], { churnObservation: true, evaluate: async req => {
    if (req.questions.tool) {
      routes++
      if (routes === 1 || routes === 3) throw new JevProviderError('PROVIDER_UNAVAILABLE')
      if (routes === 2) return { model: 'bocha-jev-v1', usage: { input_tokens: 1, output_tokens: 1 },
        answers: { tool: { type: 'choice', choice: 'return_plan', confidence: 1,
          probabilities: Object.fromEntries(Object.keys(req.questions.tool.criteria!).map(k => [k, k === 'return_plan' ? 1 : 0])) } } }
    }
    return evaluator(req)
  } })
  await h.run()
  expect(h.actions).toHaveLength(1)
  expect(h.value).toBe('Alice')
  expect(h.task.context.outcome).toBe('ready_for_submit')
})
it('successful routing does not clear a persistent argument-stage service failure', async () => {
  let argumentFailures = 0
  const records = vi.spyOn(ModelObserver.prototype, 'record')
  const h = harness([[batch()], [batch()]], { churnObservation: true, evaluate: async req => {
    if (req.questions.arguments) { argumentFailures++; throw new JevProviderError('PROVIDER_UNAVAILABLE') }
    return evaluator(req)
  } })
  await h.run()
  expect(argumentFailures).toBe(2)
  expect(records.mock.calls.filter(([r]) => r.purpose === 'jev_plan')).toHaveLength(2)
  expect(h.task.context.waitingForUser).toBe(true)
  expect(h.actions).toHaveLength(0)
})
it('a successful capacity child cannot clear a persistent failure in the same result stage', async () => {
  let resultFailures = 0, successfulChildren = 0
  const records = vi.spyOn(ModelObserver.prototype, 'record')
  const h = harness([[batch()], [batch()], [batch()], [finish]], { jevModel: 'jev-1.13.0', churnObservation: true, evaluate: async req => {
    if (req.questions.satisfied && req.questions.unsatisfied) throw new JevProviderError('PROVIDER_INPUT_TOO_LARGE')
    if (req.questions.unsatisfied) { resultFailures++; throw new JevProviderError('PROVIDER_UNAVAILABLE') }
    if (req.questions.satisfied) successfulChildren++
    const response = await evaluator(req); response.model = 'jev-1.13.0'
    if (req.questions.tool) response.answers.tool = { type: 'choice', choice: 'verify_result', confidence: 1,
      probabilities: Object.fromEntries(Object.keys(req.questions.tool.criteria!).map(k => [k, k === 'verify_result' ? 1 : 0])) }
    return response
  } })
  await h.run()
  expect(resultFailures).toBe(2)
  expect(successfulChildren).toBe(2)
  expect(records.mock.calls.filter(([r]) => r.purpose === 'jev_plan')).toHaveLength(2)
  expect(h.task.context.waitingForUser).toBe(true)
  expect(h.task.context.outcome).toBeUndefined()
  expect(h.actions).toHaveLength(0)
})
it('all capacity children succeeding clears a service fault even when the result is unknown', async () => {
  let resultAttempts = 0, resultFailures = 0, successfulChildren = 0
  const h = harness([[batch()], [batch()], [batch()], [batch()], [finish]], { jevModel: 'jev-1.13.0', churnObservation: true, evaluate: async req => {
    if (req.questions.satisfied && req.questions.unsatisfied) { resultAttempts++; throw new JevProviderError('PROVIDER_INPUT_TOO_LARGE') }
    if (req.questions.unsatisfied && [1, 3].includes(resultAttempts)) { resultFailures++; throw new JevProviderError('PROVIDER_UNAVAILABLE') }
    const response = await evaluator(req); response.model = 'jev-1.13.0'
    if (req.questions.tool) response.answers.tool = { type: 'choice', choice: 'verify_result', confidence: 1,
      probabilities: Object.fromEntries(Object.keys(req.questions.tool.criteria!).map(k => [k, k === 'verify_result' ? 1 : 0])) }
    else {
      successfulChildren++
      if (resultAttempts === 2) for (const answer of Object.values(response.answers)) answer.noul = .5
    }
    return response
  } })
  await h.run()
  expect(resultAttempts).toBe(4)
  expect(resultFailures).toBe(2)
  expect(successfulChildren).toBe(6)
  expect(h.task.context.outcome).toBe('ready_for_submit')
  expect(h.actions).toHaveLength(0)
})
it('distinct service failure categories each retain their existing recovery opportunity', async () => {
  const reasons = ['PROVIDER_UNAVAILABLE', 'PROVIDER_TIMEOUT', 'PROVIDER_RATE_LIMITED', 'PROVIDER_RATE_LIMITED'] as const
  let attempts = 0
  const h = harness([[batch()], [batch()], [batch()], [batch()]], { churnObservation: true,
    evaluate: async () => { throw new JevProviderError(reasons[attempts++]!) } })
  await h.run()
  expect(attempts).toBe(4)
  expect(h.task.context.waitingForUser).toBe(true)
  expect(h.task.context.outcome).toBeUndefined()
  expect(h.actions).toHaveLength(0)
})
it('changed PLAN input can retry an oversized request without page progress', async () => {
  let routes = 0
  const revised = batch(); revised.args.tasks[0]!.intent = 'Populate the name with the supplied value'
  const h = harness([[batch()], [revised], [finish]], { churnObservation: true, evaluate: async req => {
    if (req.questions.tool && ++routes === 1) throw new JevProviderError('PROVIDER_INPUT_TOO_LARGE')
    return evaluator(req)
  } })
  await h.run()
  expect(routes).toBe(2)
  expect(h.actions).toHaveLength(1)
  expect(h.task.context.outcome).toBe('ready_for_submit')
})
it('bounds repeated semantic return_plan under unchanged facts after one replanning round', async () => {
  let calls = 0
  const records = vi.spyOn(ModelObserver.prototype, 'record')
  const h = harness([[batch()], [batch()]], { churnObservation: true, evaluate: async req => {
    calls++
    return { model: 'bocha-jev-v1', usage: { input_tokens: 1, output_tokens: 1 }, answers: { tool: { type: 'choice', choice: 'return_plan', confidence: 1, probabilities: Object.fromEntries(Object.keys(req.questions.tool!.criteria!).map(k => [k, k === 'return_plan' ? 1 : 0])) } } }
  } })
  await h.run()
  expect(calls).toBe(2)
  expect(records.mock.calls.filter(([r]) => r.purpose === 'jev_plan')).toHaveLength(2)
  expect(h.task.context.waitingForUser).toBe(true)
  expect(h.actions).toHaveLength(0)
})
it('a provider error arriving after takeover cannot start recovery PLAN', async () => {
  let release!: () => void, started!: () => void
  const startedPromise = new Promise<void>(r => { started = r })
  const records = vi.spyOn(ModelObserver.prototype, 'record')
  const h = harness([[batch()]], { evaluate: async () => { started(); await new Promise<void>(r => { release = r }); throw new JevProviderError('PROVIDER_UNAVAILABLE') } })
  const run = h.run(); await startedPromise
  h.core.takeoverRuntimeTask(h.task, 1, h.channel); release(); await run
  expect(h.observes).toBe(1)
  expect(records.mock.calls.filter(([r]) => r.purpose === 'jev_plan')).toHaveLength(1)
  expect(h.actions).toHaveLength(0)
})

it('new page facts allow another provider request after the earlier request was too large', async () => {
  let failed = false
  const h = harness([[batch()], [batch()], [finish]], { delayedObservation: true, evaluate: async req => {
    if (req.questions.tool && !failed) { failed = true; throw new JevProviderError('PROVIDER_INPUT_TOO_LARGE') }
    const response = await evaluator(req)
    if (req.questions.tool) response.answers.tool = { type: 'choice', choice: 'verify_result', confidence: 1,
      probabilities: Object.fromEntries(Object.keys(req.questions.tool.criteria!).map(k => [k, k === 'verify_result' ? 1 : 0])) }
    return response
  } })
  await h.run()
  expect(h.task.context.outcome).toBe('ready_for_submit')
  expect(h.actions).toHaveLength(0)
  expect(h.value).toBe('Alice')
})
it('PLAN structural repair is visible as repair instead of a second ordinary plan', async () => {
  const records = vi.spyOn(ModelObserver.prototype, 'record')
  const invalid = { name: 'fill_plan', id: 'bad', args: { tasks: [{ target: 'missing', intent: 'Set name', value: 'Alice' }] } }
  const h = harness([[invalid], [batch()], [finish]])
  await h.run()
  expect(records.mock.calls.filter(([r]) => r.purpose === 'jev_plan').map(([r]) => r.details?.localPlanPhase)).toEqual(['plan', 'repair', 'plan'])
  expect(h.activity.some(text => text.includes('修复当前计划的结构问题'))).toBe(true)
  expect(h.actions).toHaveLength(1)
})
it('a date-only answer stays distinct from an unselected estimate option when PLAN asks for remaining values', async () => {
  vi.stubEnv('LANGFUSE_CAPTURE_PROMPTS', '1')
  const records = vi.spyOn(ModelObserver.prototype, 'record')
  const question = { name: 'ask_user', id: 'date', args: { question: 'Which date and amounts?',
    options: [{ id: 'today_only', label: 'Use today for the date' }, { id: 'estimate', label: 'Use today and estimate amounts' }], allowFreeText: true } }
  const missing = { name: 'ask_user', id: 'amount', args: { question: 'Please provide the two required amounts', options: [], allowFreeText: true } }
  const h = harness([[question], [missing]], { taskInput: 'Fill the required date and amounts' })
  await h.run()
  await h.core.resumeRuntimeTask(h.task, h.channel, undefined, { questionId: h.questions[0]!.questionId, source: 'option', optionId: 'today_only', value: 'Use today for the date' })
  const input = records.mock.calls.filter(([r]) => r.purpose === 'jev_plan').at(-1)![0].input as Array<{ content: string }>
  const wire = JSON.parse(input.at(-1)!.content)
  expect(wire.userFacts.answerToQuestion.answer).toMatchObject({ optionId: 'today_only', value: 'Use today for the date' })
  expect(wire.userFacts.answerToQuestion.question.options).toHaveLength(2)
  expect(h.questions.at(-1)!.question).toBe('Please provide the two required amounts')
  expect(h.task.context.waitingForUser).toBe(true)
  expect(h.task.context.outcome).toBeUndefined()
  expect(h.actions).toHaveLength(0)
})
it('Gate provider errors remain outside the local Dispatch recovery path', async () => {
  const records = vi.spyOn(ModelObserver.prototype, 'record')
  const h = harness([[batch()]], { gateEnabled: true, evaluate: async req => {
    if (req.questions.risk_judgment) throw new JevProviderError('PROVIDER_UNAVAILABLE')
    return evaluator(req)
  } })
  await h.run()
  expect(records.mock.calls.filter(([r]) => r.purpose === 'jev_plan')).toHaveLength(1)
  expect(h.task.context.waitingForUser).toBe(true)
  expect(h.actions).toHaveLength(0)
})


it.each(['PARAMETERS_DECLINED', 'RETURN_PLAN'] as const)('bounds %s after a single PLAN recovery despite rephrased intents and constraints', async reason => {
  vi.stubEnv('LANGFUSE_CAPTURE_PROMPTS', '1')
  const records = vi.spyOn(ModelObserver.prototype, 'record')
  const plans = ['Set the supplied name', 'Apply the name to this record', 'Populate this record name', 'Update the local name'].map((intent, index) => {
    const p = batch()
    return [{ ...p, args: { tasks: [{ ...p.args.tasks[0]!, intent, constraints: [`Preserve unrelated records (${index})`] }] } }]
  })
  let refusals = 0
  const h = harness(plans, { churnObservation: true, evaluate: async request => {
    const response = await evaluator(request)
    const id = reason === 'PARAMETERS_DECLINED' ? 'arguments' : 'tool'
    if (request.questions[id]) {
      refusals++
      if (id === 'arguments') response.answers.arguments = { type: 'noul', noul: 0 }
      else response.answers.tool = { type: 'choice', choice: 'return_plan', confidence: 1,
        probabilities: Object.fromEntries(Object.keys(request.questions.tool!.criteria!).map(k => [k, k === 'return_plan' ? 1 : 0])) }
    }
    return response
  } })
  await h.run()
  expect(refusals).toBe(2)
  expect(records.mock.calls.filter(([r]) => r.purpose === 'jev_plan')).toHaveLength(2)
  expect(h.actions).toHaveLength(0)
  expect(h.task.context.waitingForUser).toBe(true)
  expect(h.activity.at(-1)).toContain('同一障碍')
  const recovery = records.mock.calls.filter(([r]) => r.purpose === 'jev_plan')[1]![0].input as Array<{ content: string }>
  expect(JSON.parse(recovery.at(-1)!.content).dispatchFeedback).toMatchObject({ reason,
    stage: reason === 'PARAMETERS_DECLINED' ? 'tool_arguments' : 'tool_route' })
})
it.each(['value', 'anchor'] as const)('a refused task can retry after a substantive %s adjustment', async adjustment => {
  let refusals = 0
  const changed = batch('Bob')
  if (adjustment === 'anchor') { changed.args.tasks[0]!.target = 'other'; changed.args.tasks[0]!.value = 'Alice' }
  const h = harness([[batch()], [changed], [changed], [finish]], { evaluate: async request => {
    const response = await evaluator(request)
    if (request.questions.arguments && refusals++ < 2) response.answers.arguments = { type: 'noul', noul: 0 }
    return response
  } })
  await h.run()
  expect(h.task.context.outcome).toBe('ready_for_submit')
  expect(h.actions).toHaveLength(1)
  expect(h.actions[0]).toMatchObject({ type: 'input', value: adjustment === 'value' ? 'Bob' : 'Alice' })
})
it('a local answer reaches PLAN only with its original question, including prior answer history', async () => {
  vi.stubEnv('LANGFUSE_CAPTURE_PROMPTS', '1')
  const records = vi.spyOn(ModelObserver.prototype, 'record')
  const originalTask = 'Fill the requested fields; generate no missing facts'
  const ask = (question: string) => ({ name: 'ask_user', id: question, args: { question, options: [], allowFreeText: true } })
  const h = harness([[ask('Which date?')], [ask('Which identifier?')], [ask('Which note?')]], { taskInput: originalTask })
  await h.run()
  await h.core.resumeRuntimeTask(h.task, h.channel, undefined, { questionId: h.questions[0]!.questionId, source: 'free_text', value: '2026-10-13' })
  await h.core.resumeRuntimeTask(h.task, h.channel, undefined, { questionId: h.questions[1]!.questionId, source: 'free_text', value: '2026-10-13' })
  expect(h.task.context.taskInput).toBe(originalTask)
  const latest = records.mock.calls.filter(([r]) => r.purpose === 'jev_plan').at(-1)![0].input as Array<{ content: string }>
  const wire = JSON.parse(latest.at(-1)!.content)
  expect(wire.task).toBe(originalTask)
  expect(wire.userFacts).toMatchObject({ answerToQuestion: { question: { question: 'Which identifier?' }, answer: { value: '2026-10-13' } },
    prior: { answerToQuestion: { question: { question: 'Which date?' }, answer: { value: '2026-10-13' } } } })
  expect(h.actions).toHaveLength(0)
  expect(h.task.context.waitingForUser).toBe(true)
})
