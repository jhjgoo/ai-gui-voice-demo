import { afterEach, expect, it, vi } from 'vitest'
import type { BaseMessage } from '@langchain/core/messages'
import { AgentCore } from '../src/server/agent.js'
import { modelAliasesFor } from '../src/server/model-projection.js'
import type { AgentEvent, PageObservation, ToolMessage } from '../src/shared/protocol.js'

const observation = (observationId = 'observation-1', pageRevision = 1, selectedValue = ''): PageObservation => {
  const handle = (elementId: string) => ({ documentId: 'document-1', observationId, pageRevision, elementId })
  const scopes = ['alpha', 'beta'].map((name) => ({
    handle: handle(`${name}-fieldset`), tagName: 'fieldset', accessibleName: `${name} section`,
    instanceId: `${name}-scope`, availableActions: [],
  }))
  const fields = scopes.flatMap((scope, scopeIndex) => Array.from({ length: 60 }, (_, index) => ({
    handle: handle(`field-${scopeIndex}-${index}`), parentHandle: scope.handle, relation: 'contains' as const,
    tagName: 'input', accessibleName: `Field ${scopeIndex}-${index}`,
    value: scopeIndex === 1 && index === 0 ? selectedValue : '',
    availableActions: ['input' as const],
    affordances: [{ action: 'input' as const, source: 'native' as const, evidence: [{ kind: 'native-editable' as const }] }],
  })))
  return {
    page: { runtimeId: 'runtime-1', ...handle('page'), url: 'https://example.test/form', title: 'Generic form' },
    state: 'ready', content: 'Generic form', validationErrors: [], elements: [...scopes, ...fields],
  }
}

const wireDecision = (overrides: Record<string, unknown>) => ({
  evaluationPreviousGoal: 'success', memory: 'Checked the current action space', nextGoal: 'Continue the task',
  kind: 'ready_for_submit', message: 'Ready for review', actions: [], scopeIds: [], target: '',
  questionId: '', question: '', options: [], allowFreeText: false,
  ...overrides,
})

const prime = (context: ReturnType<AgentCore['createRun']>, current: PageObservation): void => {
  context.latestObservation = current
  context.modelAliases = modelAliasesFor(current)
  context.observationConsumed = true
  context.journal.recordObservation({
    documentId: current.page.documentId, observationId: current.page.observationId,
    pageRevision: current.page.pageRevision, elementCount: current.elements.length,
  })
}

const runtimeChannelFor = (
  core: AgentCore,
  task: () => { context: ReturnType<AgentCore['createRun']> },
  current: PageObservation,
) => {
  const requests: ToolMessage[] = []
  const activities: string[] = []
  return {
    requests,
    channel: {
      offer: vi.fn(() => true),
      sendTool: vi.fn((_sessionId: string, message: ToolMessage) => {
        requests.push(message)
        const runtimeTask = task()
        queueMicrotask(() => core.resolveRuntimeToolResult(runtimeTask as never, {
          protocolVersion: 1,
          sessionId: message.sessionId,
          requestId: message.requestId,
          type: message.type === 'page.observe.request' ? 'page.observe.result' : 'page.execute.result',
          payload: {
            result: message.type === 'page.observe.request'
              ? { status: 'succeeded', observation: current }
              : {
                status: 'succeeded', message: 'value applied', dispatch: 'sent',
                effect: 'satisfied', evidence: [{ kind: 'event-dispatched' }],
                observation: current,
              },
          },
        }))
        return true
      }),
      sendStatus: vi.fn(() => true),
      sendActivity: vi.fn((_sessionId: string, text: string) => {
        activities.push(text)
        return true
      }),
      pause: vi.fn(),
      resume: vi.fn(),
    },
    activities,
  }
}

afterEach(() => {
  vi.unstubAllEnvs()
})

it('inspects a compact Agent scope locally before executing a target from that scope', async () => {
  const initial = observation()
  const updated = observation('observation-2', 2, 'chosen value')
  const responses = [
    wireDecision({ kind: 'inspect_scope', message: '', scopeIds: ['s2'] }),
    wireDecision({
      kind: 'actions', message: '', scopeIds: [],
      actions: [{ type: 'input', target: 'e61', value: 'chosen value', direction: '', amount: 0, key: '', reason: 'Fill the selected field.' }],
    }),
    wireDecision({ nextGoal: '' }),
  ]
  const modelInputs: BaseMessage[][] = []
  const bindTools = vi.fn(() => ({ invoke: async (messages: BaseMessage[]) => {
    modelInputs.push(messages)
    return { tool_calls: [{ name: 'agent_decision', id: `decision-${modelInputs.length}`, args: JSON.stringify(responses.shift()) }] }
  } }))
  const core = new AgentCore({ structuredDecisions: true, model: { bindTools } as never, toolTimeoutMs: 1_000 })
  const events: AgentEvent[] = []
  const requests: ToolMessage[] = []
  let context: ReturnType<AgentCore['createRun']>
  context = core.createRun('compact-agent', (event) => {
    events.push(event)
    if (event.type !== 'tool.request') return
    requests.push(event.message)
    queueMicrotask(() => context.gateway.resolve({
      protocolVersion: 1, sessionId: event.message.sessionId, requestId: event.message.requestId,
      type: 'page.execute.result', payload: { result: {
        status: 'succeeded', message: 'value applied', observation: updated,
        dispatch: 'sent', effect: 'satisfied', evidence: [{ kind: 'event-dispatched' }],
      } },
    }))
  }, { mode: 'agent', model: 'deepseek-v4-flash', thinking: false }, 'Fill the requested field')
  prime(context, initial)

  await core.run(context)

  expect(requests).toHaveLength(1)
  expect(requests[0]).toMatchObject({
    type: 'page.execute.request', payload: { action: { type: 'input', target: initial.elements[62]!.handle, value: 'chosen value' } },
  })
  const firstState = JSON.parse(String(modelInputs[0]!.at(-1)!.content)).browserState
  const secondState = JSON.parse(String(modelInputs[1]!.at(-1)!.content)).browserState
  expect(modelInputs[0]!.every((message, index) => modelInputs[1]![index]?.constructor !== message.constructor
    || !('tool_calls' in message))).toBe(true)
  expect(JSON.parse(String(modelInputs[1]!.at(-1)!.content)).agentHistory).toBeInstanceOf(Array)
  expect(firstState).toMatchObject({ elements: [], actionSpace: { partial: true, selectedScopeIds: [] } })
  expect(secondState).toMatchObject({ actionSpace: { selectedScopeIds: ['s2'], shownCount: 60 } })
  expect(secondState.elements[0]).toMatchObject({ id: 'e61', name: 'Field 1-0' })
  expect(events).toContainEqual(expect.objectContaining({ type: 'task.ready_for_submit' }))
})

it('repairs a remembered target alias omitted from the current compact view before dispatch', async () => {
  const current = observation()
  const updated = observation('observation-2', 2, 'chosen value')
  const responses = [
    wireDecision({ kind: 'inspect_scope', message: '', scopeIds: ['s2'] }),
    wireDecision({
      kind: 'actions', message: '', scopeIds: [],
      actions: [{ type: 'input', target: 'e0', value: 'old-view value', direction: '', amount: 0, key: '', reason: 'Use the old view.' }],
    }),
    wireDecision({
      kind: 'actions', message: '', scopeIds: [],
      actions: [{ type: 'input', target: 'e61', value: 'chosen value', direction: '', amount: 0, key: '', reason: 'Use the selected current field.' }],
    }),
    wireDecision({ nextGoal: '' }),
  ]
  const repairFeedback: string[] = []
  const bindTools = vi.fn(() => ({ invoke: async (messages: BaseMessage[]) => {
    if (messages.length > 2) repairFeedback.push(String(messages.at(-1)!.content))
    return { tool_calls: [{ name: 'agent_decision', id: `decision-${responses.length}`, args: JSON.stringify(responses.shift()) }] }
  } }))
  const core = new AgentCore({ structuredDecisions: true, model: { bindTools } as never, toolTimeoutMs: 1_000 })
  const events: AgentEvent[] = []
  const requests: ToolMessage[] = []
  let context: ReturnType<AgentCore['createRun']>
  context = core.createRun('compact-recover-hidden-target', event => {
    events.push(event)
    if (event.type !== 'tool.request') return
    requests.push(event.message)
    queueMicrotask(() => context.gateway.resolve({
      protocolVersion: 1, sessionId: event.message.sessionId, requestId: event.message.requestId,
      type: 'page.execute.result', payload: { result: {
        status: 'succeeded', message: 'value applied', observation: updated,
        dispatch: 'sent', effect: 'satisfied', evidence: [{ kind: 'event-dispatched' }],
      } },
    }))
  }, { mode: 'agent', model: 'deepseek-v4-flash', thinking: false }, 'Fill the requested field')
  prime(context, current)

  await core.run(context)

  expect(requests).toHaveLength(1)
  expect(requests[0]).toMatchObject({ payload: { action: { value: 'chosen value' } } })
  expect(repairFeedback.join('\n')).toContain('invalid_target')
  expect(events).not.toContainEqual(expect.objectContaining({ type: 'task.failed' }))
  expect(context.outcome).toBe('ready_for_submit')
})

it('still fails without dispatch when target repair repeats the omitted alias', async () => {
  const current = observation()
  const responses = [
    wireDecision({ kind: 'inspect_scope', message: '', scopeIds: ['s2'] }),
    wireDecision({
      kind: 'actions', message: '', scopeIds: [],
      actions: [{ type: 'input', target: 'e0', value: 'wrong', direction: '', amount: 0, key: '', reason: 'Use a hidden target.' }],
    }),
    wireDecision({
      kind: 'actions', message: '', scopeIds: [],
      actions: [{ type: 'input', target: 'e0', value: 'wrong again', direction: '', amount: 0, key: '', reason: 'Repeat the hidden target.' }],
    }),
  ]
  const invoke = vi.fn(async () => ({ tool_calls: [{ name: 'agent_decision', id: `decision-${responses.length}`, args: JSON.stringify(responses.shift()) }] }))
  const bindTools = vi.fn(() => ({ invoke }))
  const core = new AgentCore({ structuredDecisions: true, model: { bindTools } as never, toolTimeoutMs: 1_000 })
  const events: AgentEvent[] = []
  const requests: ToolMessage[] = []
  const context = core.createRun('compact-hidden-target-repeated', event => {
    events.push(event)
    if (event.type === 'tool.request') requests.push(event.message)
  }, { mode: 'agent', model: 'deepseek-v4-flash', thinking: false }, 'Fill a field')
  prime(context, current)

  await core.run(context)

  expect(requests).toEqual([])
  expect(context.outcome).toBe('failed')
  expect(events).toContainEqual(expect.objectContaining({ type: 'task.failed' }))
})

it('relocates instead of repairing an old alias after a user answer changed the page', async () => {
  vi.stubEnv('AGENT_CONTEXT_PROJECTION_VARIANT', 'candidate')
  const before = observation()
  const after = structuredClone(observation())
  after.page.observationId = 'observation-after-answer'
  after.page.pageRevision = 2
  for (const element of after.elements) {
    element.handle.observationId = after.page.observationId
    element.handle.pageRevision = after.page.pageRevision
  }
  // The old alias pointed at the first beta field. Removing that entire scope
  // prevents alias regeneration from making e61 point at a different field.
  after.elements = [after.elements[0]!, after.elements[2]!]
  const responses = [
    // Old behavior: the first response is an empty target, then its repair
    // reuses the stale e61 alias from history.
    wireDecision({
      kind: 'actions', message: '', scopeIds: [],
      actions: [{ type: 'input', target: '', value: 'answer value', direction: '', amount: 0, key: '', reason: 'Use the stale remembered alias.' }],
    }),
    wireDecision({
      kind: 'actions', message: '', scopeIds: [],
      actions: [{ type: 'input', target: 'e61', value: 'answer value', direction: '', amount: 0, key: '', reason: 'Repeat the stale alias.' }],
    }),
    // New behavior: after invalid-target recovery falls back to fresh evidence,
    // the model selects a target from the current complete observation.
    wireDecision({
      kind: 'actions', message: '', scopeIds: [],
      actions: [{ type: 'input', target: 'e1', value: 'answer value', direction: '', amount: 0, key: '', reason: 'Use the current supported field.' }],
    }),
    wireDecision({ nextGoal: '' }),
  ]
  const inputs: BaseMessage[][] = []
  const bindTools = vi.fn(() => ({ invoke: async (messages: BaseMessage[]) => {
    inputs.push(messages)
    return { tool_calls: [{ name: 'agent_decision', id: `decision-${inputs.length}`, args: JSON.stringify(responses.shift()) }] }
  } }))
  const core = new AgentCore({ structuredDecisions: true, model: { bindTools } as never, toolTimeoutMs: 1_000 })
  let task: ReturnType<AgentCore['offerRuntimeTask']>
  const { requests, activities, channel } = runtimeChannelFor(core, () => task as never, after)
  task = core.offerRuntimeTask('socket-resume-stale-answer', 'resume-stale-answer', {
    mode: 'agent', model: 'deepseek-v4-flash', thinking: false,
  }, channel, 'Fill the current field')
  expect(task).not.toBeNull()
  prime(task!.context, before)
  task!.context.waitingForUser = true
  core.takeoverRuntimeTask(task!, 2, channel)

  await core.resumeRuntimeTask(task!, channel, undefined, {
    questionId: 'field-value', source: 'option', optionId: 'current', value: 'answer value',
  })

  expect(requests[0]).toMatchObject({ type: 'page.observe.request' })
  expect(requests.map(({ type }) => type)).toEqual([
    'page.observe.request', 'page.observe.request', 'page.execute.request',
  ])
  expect(requests).not.toContainEqual(expect.objectContaining({
    type: 'page.execute.request',
    payload: { action: { target: before.elements[62]!.handle } },
  }))
  expect(requests.at(-1)).toMatchObject({
    type: 'page.execute.request',
    payload: { action: { target: after.elements[1]!.handle, value: 'answer value' } },
  })
  expect(inputs).toHaveLength(4)
  expect(JSON.parse(String(inputs[2]!.at(-1)!.content)).browserState.actionSpace).toBeUndefined()
  expect(activities.join('\n')).not.toContain('协作未完成')
  expect(task!.context.outcome).toBe('ready_for_submit')
})

it('returns an invalid scope request to the model as a recoverable tool result', async () => {
  const current = observation()
  const responses = [
    wireDecision({ kind: 'inspect_scope', message: '', scopeIds: ['e0'] }),
    wireDecision({ kind: 'inspect_scope', message: '', scopeIds: ['s2'] }),
    wireDecision({ nextGoal: '' }),
  ]
  const invoke = vi.fn(async () => ({
    tool_calls: [{ name: 'agent_decision', id: `decision-${responses.length}`, args: JSON.stringify(responses.shift()) }],
  }))
  const bindTools = vi.fn(() => ({ invoke }))
  const core = new AgentCore({ structuredDecisions: true, model: { bindTools } as never, toolTimeoutMs: 1_000 })
  const events: AgentEvent[] = []
  const context = core.createRun('compact-invalid-scope', event => events.push(event), { mode: 'agent', model: 'deepseek-v4-flash', thinking: false }, 'Inspect the requested section')
  prime(context, current)

  await core.run(context)

  expect(context.outcome).toBe('ready_for_submit')
  expect(events).not.toContainEqual(expect.objectContaining({ type: 'task.failed' }))
  expect(invoke).toHaveBeenCalledTimes(3)
})

it('rejects a remembered target alias that is omitted from the current compact view', async () => {
  const current = observation()
  const bindTools = vi.fn(() => ({ invoke: async () => ({
    tool_calls: [{ name: 'agent_decision', id: 'hidden-target', args: JSON.stringify(wireDecision({
      kind: 'actions', message: '',
      actions: [{ type: 'input', target: 'e61', value: 'wrong', direction: '', amount: 0, key: '', reason: 'Use a hidden target.' }],
    })) }],
  }) }))
  const core = new AgentCore({ structuredDecisions: true, model: { bindTools } as never, toolTimeoutMs: 1_000 })
  const events: AgentEvent[] = []
  const requests: ToolMessage[] = []
  const context = core.createRun('compact-hidden-target', (event) => {
    events.push(event)
    if (event.type === 'tool.request') requests.push(event.message)
  }, { mode: 'agent', model: 'deepseek-v4-flash', thinking: false }, 'Fill a field')
  prime(context, current)

  await core.run(context)

  expect(requests).toEqual([])
  expect(events).toContainEqual(expect.objectContaining({ type: 'task.failed' }))
})

it('lets the non-structured Agent inspect a scope and execute its short target alias', async () => {
  const initial = observation()
  const updated = observation('observation-2', 2, 'chosen value')
  const responses = [
    { tool_calls: [{ name: 'inspect_scope', id: 'inspect-s2', args: { scopeIds: ['s2'] } }] },
    { tool_calls: [{ name: 'execute_page_action', id: 'fill-e61', args: {
      action: { type: 'input', target: 'e61', value: 'chosen value' }, reason: 'Fill the selected field.',
    } }] },
    { tool_calls: [{ name: 'finish_task', id: 'done', args: { kind: 'ready_for_submit', message: 'Ready for review' } }] },
  ]
  const bindTools = vi.fn(() => ({ invoke: async () => responses.shift() }))
  const core = new AgentCore({ structuredDecisions: false, model: { bindTools } as never, toolTimeoutMs: 1_000 })
  const requests: ToolMessage[] = []
  let context: ReturnType<AgentCore['createRun']>
  context = core.createRun('compact-agent-unstructured', (event) => {
    if (event.type !== 'tool.request') return
    requests.push(event.message)
    queueMicrotask(() => context.gateway.resolve({
      protocolVersion: 1, sessionId: event.message.sessionId, requestId: event.message.requestId,
      type: 'page.execute.result', payload: { result: {
        status: 'succeeded', message: 'value applied', observation: updated,
        dispatch: 'sent', effect: 'satisfied', evidence: [{ kind: 'event-dispatched' }],
      } },
    }))
  }, { mode: 'agent', model: 'deepseek-v4-flash', thinking: false }, 'Fill the requested field')
  prime(context, initial)

  await core.run(context)

  expect(requests).toHaveLength(1)
  expect(requests[0]).toMatchObject({
    type: 'page.execute.request', payload: { action: { type: 'input', target: initial.elements[62]!.handle, value: 'chosen value' } },
  })
})

it('does not let the non-structured Agent bypass a compact view with a full hidden handle', async () => {
  const current = observation()
  const responses = [
    { tool_calls: [{ name: 'execute_page_action', id: 'hidden-handle', args: {
      action: { type: 'input', target: current.elements[62]!.handle, value: 'wrong' }, reason: 'Use a hidden target.',
    } }] },
    { tool_calls: [{ name: 'finish_task', id: 'done', args: { kind: 'waiting_user', message: 'Cannot continue' } }] },
  ]
  const bindTools = vi.fn(() => ({ invoke: async () => responses.shift() }))
  const core = new AgentCore({ structuredDecisions: false, model: { bindTools } as never, toolTimeoutMs: 1_000 })
  const requests: ToolMessage[] = []
  const context = core.createRun('compact-hidden-handle', (event) => {
    if (event.type === 'tool.request') requests.push(event.message)
  }, { mode: 'agent', model: 'deepseek-v4-flash', thinking: false }, 'Fill a field')
  prime(context, current)

  await core.run(context)

  expect(requests).toEqual([])
  expect(context.outcome).toBe('failed')
})

it('rejects a full handle that was never exposed even when the Agent view is complete', async () => {
  const current = observation()
  current.elements = [
    current.elements[2]!,
    {
      handle: { ...current.elements[2]!.handle, elementId: 'non-actionable' },
      tagName: 'div', accessibleName: 'Non-actionable content', availableActions: [], affordances: [],
    },
  ]
  const hiddenHandle = current.elements[1]!.handle
  const bindTools = vi.fn(() => ({ invoke: async () => ({ tool_calls: [{
    name: 'execute_page_action', id: 'hidden-complete-handle', args: {
      action: { type: 'click', target: hiddenHandle }, reason: 'Use an unexposed target.',
    },
  }] }) }))
  const core = new AgentCore({ structuredDecisions: false, model: { bindTools } as never, toolTimeoutMs: 1_000 })
  const requests: ToolMessage[] = []
  const context = core.createRun('complete-hidden-handle', (event) => {
    if (event.type === 'tool.request') requests.push(event.message)
  }, { mode: 'agent', model: 'deepseek-v4-flash', thinking: false }, 'Click a field')
  prime(context, current)

  await core.run(context)

  expect(requests).toEqual([])
  expect(context.outcome).toBe('failed')
})
