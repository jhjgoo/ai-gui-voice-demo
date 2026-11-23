import { afterEach, describe, expect, it, vi } from 'vitest'
import type { BaseMessage } from '@langchain/core/messages'
import { AgentCore } from '../src/server/agent.js'
import { modelAliasesFor } from '../src/server/model-projection.js'
import type { AgentEvent, PageObservation } from '../src/shared/protocol.js'

const observation = (
  observationId = 'observation-1',
  pageRevision = 1,
  documentId = 'document-1',
  selectedValue = '',
): PageObservation => {
  const handle = (elementId: string) => ({ documentId, observationId, pageRevision, elementId })
  const scopes = ['alpha', 'beta'].map((name) => ({
    handle: handle(`${name}-fieldset`), tagName: 'fieldset', accessibleName: `${name} section`,
    instanceId: `${name}-scope`, availableActions: [],
  }))
  const fields = scopes.flatMap((scope, scopeIndex) => Array.from({ length: 60 }, (_, index) => ({
    handle: handle(`field-${scopeIndex}-${index}`), parentHandle: scope.handle, relation: 'contains' as const,
    tagName: 'input', accessibleName: `Field ${scopeIndex}-${index}`,
    value: scopeIndex === 0 && index === 0 ? selectedValue : '',
    availableActions: ['input' as const],
    affordances: [{ action: 'input' as const, source: 'native' as const, evidence: [{ kind: 'native-editable' as const }] }],
  })))
  return {
    page: { runtimeId: 'runtime-1', ...handle('page'), url: 'https://example.test/form', title: 'Generic form' },
    state: 'ready', content: 'Generic form', validationErrors: [], elements: [...scopes, ...fields],
  }
}

const prime = (context: ReturnType<AgentCore['createRun']>, current: PageObservation): void => {
  context.latestObservation = current
  context.modelAliases = modelAliasesFor(current)
  context.observationConsumed = true
  context.journal.recordObservation({
    documentId: current.page.documentId,
    observationId: current.page.observationId,
    pageRevision: current.page.pageRevision,
    elementCount: current.elements.length,
  })
}

const browserState = (messages: BaseMessage[]): Record<string, any> =>
  JSON.parse(String(messages.at(-1)!.content)).browserState

const modelToolCall = (name: string, id: string, args: Record<string, unknown> = {}) => ({
  tool_calls: [{ name, id, args }],
})

const runProjectionSequence = async (updated: PageObservation): Promise<Record<string, any>[]> => {
  vi.stubEnv('AGENT_CONTEXT_PROJECTION_VARIANT', 'candidate')
  const initial = observation()
  const inputs: BaseMessage[][] = []
  const responses = [
    modelToolCall('observe_page', 'cached-observation'),
    modelToolCall('wait_page', 'refresh-observation'),
    modelToolCall('finish_task', 'finish', { kind: 'ready_for_submit', message: 'Ready' }),
  ]
  const core = new AgentCore({
    model: { bindTools: () => ({ invoke: async (messages: BaseMessage[]) => {
      inputs.push(messages)
      return responses.shift()!
    } }) } as never,
    pageWaitMs: 0,
    toolTimeoutMs: 1_000,
  })
  let context: ReturnType<AgentCore['createRun']>
  context = core.createRun('candidate-page-projection', (event: AgentEvent) => {
    if (event.type !== 'tool.request' || event.message.type !== 'page.observe.request') return
    queueMicrotask(() => context.gateway.resolve({
      protocolVersion: 1,
      sessionId: event.message.sessionId,
      requestId: event.message.requestId,
      type: 'page.observe.result',
      payload: { result: { status: 'succeeded', observation: updated } },
    }))
  }, { mode: 'agent', model: 'deepseek-v4-flash', thinking: false }, 'Inspect the current form')
  prime(context, initial)

  await core.run(context)

  expect(inputs).toHaveLength(3)
  return inputs.map(browserState)
}

afterEach(() => {
  vi.unstubAllEnvs()
})

describe.sequential('Agent candidate page projection', () => {
  it('uses a full first view, a bounded stable follow-up, and a full view after revision changes', async () => {
    const states = await runProjectionSequence(observation('observation-2', 2))

    expect(states[0]!.elements).toHaveLength(120)
    expect(states[0]).not.toHaveProperty('actionSpace')
    expect(states[1]).toMatchObject({ elements: [], actionSpace: { partial: true, omittedCount: 120 } })
    expect(states[2]!.elements).toHaveLength(120)
    expect(states[2]).not.toHaveProperty('actionSpace')
  })

  it('returns to a full view when structural facts change without a revision change', async () => {
    const states = await runProjectionSequence(observation('observation-2', 1, 'document-1', 'changed'))

    expect(states[0]!.elements).toHaveLength(120)
    expect(states[1]).toMatchObject({ elements: [], actionSpace: { partial: true } })
    expect(states[2]!.elements).toHaveLength(120)
    expect(states[2]!.elements[0]).toMatchObject({ value: 'changed' })
    expect(states[2]).not.toHaveProperty('actionSpace')
  })

  it('returns to a full view when the current document changes', async () => {
    const states = await runProjectionSequence(observation('observation-2', 1, 'document-2'))

    expect(states[0]!.elements).toHaveLength(120)
    expect(states[1]).toMatchObject({ elements: [], actionSpace: { partial: true } })
    expect(states[2]!.page.documentId).toBe('document-2')
    expect(states[2]!.elements).toHaveLength(120)
    expect(states[2]).not.toHaveProperty('actionSpace')
  })
})

it('keeps the baseline first page view on the existing bounded projection', async () => {
  vi.stubEnv('AGENT_CONTEXT_PROJECTION_VARIANT', 'baseline')
  const inputs: BaseMessage[][] = []
  const core = new AgentCore({
    model: { bindTools: () => ({ invoke: async (messages: BaseMessage[]) => {
      inputs.push(messages)
      return {}
    } }) } as never,
  })
  const context = core.createRun('baseline-page-projection', () => {}, {
    mode: 'agent', model: 'deepseek-v4-flash', thinking: false,
  }, 'Inspect the current form')
  prime(context, observation())

  await core.run(context)

  expect(browserState(inputs[0]!)).toMatchObject({
    elements: [],
    actionSpace: { mode: 'scoped', partial: true, originalCount: 120, omittedCount: 120 },
  })
})

it('starts a resumed candidate run with a full latest page view', async () => {
  vi.stubEnv('AGENT_CONTEXT_PROJECTION_VARIANT', 'candidate')
  const fresh = observation('observation-resumed', 2)
  const inputs: BaseMessage[][] = []
  const core = new AgentCore({
    model: { bindTools: () => ({ invoke: async (messages: BaseMessage[]) => {
      inputs.push(messages)
      return {}
    } }) } as never,
    toolTimeoutMs: 1_000,
  })
  let task: ReturnType<AgentCore['offerRuntimeTask']>
  const channel = {
    offer: vi.fn(() => true),
    sendTool: vi.fn((_sessionId: string, message: Extract<AgentEvent, { type: 'tool.request' }>['message']) => {
      queueMicrotask(() => core.resolveRuntimeToolResult(task!, {
        protocolVersion: 1,
        sessionId: message.sessionId,
        requestId: message.requestId,
        type: 'page.observe.result',
        payload: { result: { status: 'succeeded', observation: fresh } },
      }))
      return true
    }),
    sendStatus: vi.fn(() => true),
    sendActivity: vi.fn(() => true),
    pause: vi.fn(),
    resume: vi.fn(),
  }
  task = core.offerRuntimeTask('socket-resume-projection', 'resume-page-projection', {
    mode: 'agent', model: 'deepseek-v4-flash', thinking: false,
  }, channel, 'Inspect the resumed form')
  expect(task).not.toBeNull()
  prime(task!.context, observation('observation-before-resume'))
  core.takeoverRuntimeTask(task!, 2, channel)

  await core.resumeRuntimeTask(task!, channel)

  expect(inputs).toHaveLength(1)
  expect(browserState(inputs[0]!).elements).toHaveLength(120)
  expect(browserState(inputs[0]!)).not.toHaveProperty('actionSpace')
})
