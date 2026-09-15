import { afterEach, expect, it, vi } from 'vitest'
import { FakeToolCallingModel } from 'langchain'
import { AgentCore } from '../src/server/agent.js'

afterEach(() => vi.restoreAllMocks())

it('writes a correlated, content-minimized terminal JSONL chain for an Agent run', async () => {
  const write = vi.spyOn(process.stdout, 'write').mockImplementation(() => true)
  const core = new AgentCore({ model: new FakeToolCallingModel({ toolCalls: [[]] }) })
  const context = core.createRun(
    'session-1' as never,
    () => undefined,
    { mode: 'agent', model: 'deepseek-v4-pro', thinking: false },
    'UNIQUE_TASK_SECRET',
  )
  context.latestObservation = {
    page: {
      runtimeId: 'runtime-1', documentId: 'document-1', observationId: 'observation-1', pageRevision: 1,
      url: 'http://example.test', title: 'Example',
    },
    state: 'ready', content: '', elements: [], validationErrors: [],
  }
  context.observationConsumed = true

  await core.run(context)

  const lines = write.mock.calls.map(([line]) => String(line).trim()).filter(Boolean)
  const events = lines.map((line) => JSON.parse(line) as Record<string, unknown>)

  expect(events).toEqual(expect.arrayContaining([
    expect.objectContaining({ event: 'run.started', sessionId: 'session-1' }),
    expect.objectContaining({ event: 'run.terminal', sessionId: 'session-1', status: 'ready_for_submit' }),
  ]))
  expect(lines.join('\n')).not.toContain('UNIQUE_TASK_SECRET')
})

it('records a tool timeout as a distinct terminal failure', async () => {
  const write = vi.spyOn(process.stdout, 'write').mockImplementation(() => true)
  const core = new AgentCore({
    model: new FakeToolCallingModel({ toolCalls: [[{ name: 'observe_page', args: {}, id: 'observe-1' }]] }),
    toolTimeoutMs: 1,
  })
  const context = core.createRun(
    'session-timeout' as never,
    () => undefined,
    { mode: 'agent', model: 'deepseek-v4-pro', thinking: false },
  )

  await core.run(context)

  const events = write.mock.calls.map(([line]) => JSON.parse(String(line)) as Record<string, unknown>)
  expect(events).toContainEqual(expect.objectContaining({
    event: 'run.terminal', sessionId: 'session-timeout', status: 'failed', failureCode: 'TOOL_TIMEOUT',
  }))
})

it('records a content-minimized tool result after an observed page response', async () => {
  const write = vi.spyOn(process.stdout, 'write').mockImplementation(() => true)
  const requests: Array<{ requestId: string }> = []
  const core = new AgentCore()
  const context = core.createRun(
    'session-result' as never,
    (event) => { if (event.type === 'tool.request') requests.push(event.message) },
    { mode: 'scripted', model: 'deepseek-v4-pro', thinking: false },
  )

  const running = core.runScripted(context, async ({ observe }) => { await observe() })
  await vi.waitFor(() => expect(requests).toHaveLength(1))
  context.gateway.resolve({
    protocolVersion: 1,
    sessionId: 'session-result',
    requestId: requests[0]!.requestId,
    type: 'page.observe.result',
    payload: { result: {
      status: 'succeeded',
      observation: {
        page: { runtimeId: 'runtime-1', documentId: 'document-1', observationId: 'observation-1', pageRevision: 1, url: 'http://example.test', title: 'UNIQUE_PAGE_SECRET' },
        state: 'ready', content: 'UNIQUE_PAGE_SECRET', elements: [], validationErrors: [],
      },
    } },
  })
  await running

  const lines = write.mock.calls.map(([line]) => String(line))
  expect(lines.map((line) => JSON.parse(line))).toContainEqual(expect.objectContaining({
    event: 'tool.result', sessionId: 'session-result', status: 'succeeded',
  }))
  expect(lines.join('\n')).not.toContain('UNIQUE_PAGE_SECRET')
})
