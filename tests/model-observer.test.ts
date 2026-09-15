import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { HumanMessage } from '@langchain/core/messages'
import { expect, it, vi } from 'vitest'
import { ModelObserver } from '../src/server/model-observer.js'
import { malformedDecisionTraceFixture } from './fixtures/agent-malformed-decision-trace.js'

it('persists a model call summary and sends optional Langfuse generation data', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'maycur-model-observer-'))
  const filePath = join(directory, 'model.jsonl')
  const fetch = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => new Response('{}', { status: 200 }))
  const observer = new ModelObserver({
    traceId: 'trace-1', model: 'deepseek-v4-flash', filePath, capturePrompts: true, fetch,
  })
  const messages = [new HumanMessage('observe the page')]
  observer.record({
    callIndex: 1, model: 'deepseek-v4-flash', purpose: 'agent',
    startedAt: new Date(0).toISOString(), endedAt: new Date(100).toISOString(), durationMs: 100,
    inputBytes: 20, outputBytes: 30,
    toolCalls: [{ id: 'call-1', name: 'observe_page', args: {} }],
    decisionParseStatus: 'succeeded', formatRepairAttempt: 0, stepIndex: 1,
    input: observer.input(messages), output: { tool_calls: [{ name: 'observe_page' }] },
  })
  expect(JSON.parse(readFileSync(filePath, 'utf8'))).toMatchObject({
    traceId: 'trace-1', toolCalls: [{ name: 'observe_page' }],
    decisionParseStatus: 'succeeded', formatRepairAttempt: 0, stepIndex: 1,
  })
  await new Promise(resolve => setTimeout(resolve, 0))
  expect(fetch).not.toHaveBeenCalled()
  rmSync(directory, { recursive: true, force: true })
})

it('preserves raw malformed decision evidence needed to record an invalid_json failure', () => {
  const observer = new ModelObserver({
    traceId: 'trace-malformed', model: 'deepseek-v4-flash', filePath: false, capturePrompts: true,
  })

  expect(malformedDecisionTraceFixture.source).toBe('synthetic')
  expect(malformedDecisionTraceFixture.expectedFailure).toEqual({
    stage: 'invalid_json', message: 'Unexpected end of JSON input', issuePaths: [],
  })
  expect(observer.output(malformedDecisionTraceFixture.response)).toMatchObject({
    raw: {
      response_metadata: { finish_reason: 'tool_calls' },
      invalid_tool_calls: [{
        name: 'agent_decision',
        args: malformedDecisionTraceFixture.rawArguments,
        error: 'Unexpected end of JSON input',
      }],
      additional_kwargs: {
        tool_calls: [expect.objectContaining({
          function: expect.objectContaining({ name: 'agent_decision', arguments: malformedDecisionTraceFixture.rawArguments }),
        })],
      },
    },
  })
})

it('records failure diagnostics while capturing raw arguments only when enabled', () => {
  const directory = mkdtempSync(join(tmpdir(), 'maycur-model-observer-failure-'))
  const rawArguments = '{"kind":"actions"'
  const capturedPath = join(directory, 'captured.jsonl')
  const summarizedPath = join(directory, 'summarized.jsonl')
  const baseRecord = {
    callIndex: 1, model: 'deepseek-v4-flash', purpose: 'agent' as const,
    startedAt: new Date(0).toISOString(), endedAt: new Date(1).toISOString(), durationMs: 1,
    inputBytes: 1, outputBytes: rawArguments.length, toolCalls: [],
    failure: 'Unexpected end of JSON input', failureStage: 'invalid_json' as const,
    issuePaths: ['actions.0.target'], rawArguments,
  }

  new ModelObserver({ traceId: 'captured', model: 'deepseek-v4-flash', filePath: capturedPath, capturePrompts: true }).record(baseRecord)
  new ModelObserver({ traceId: 'summarized', model: 'deepseek-v4-flash', filePath: summarizedPath, capturePrompts: false }).record(baseRecord)

  const captured = JSON.parse(readFileSync(capturedPath, 'utf8'))
  const summarized = JSON.parse(readFileSync(summarizedPath, 'utf8'))
  expect(captured).toMatchObject({
    failureStage: 'invalid_json', issuePaths: ['actions.0.target'], rawArgumentBytes: Buffer.byteLength(rawArguments),
    rawArguments,
  })
  expect(captured.rawArgumentHash).toMatch(/^[a-f0-9]{64}$/)
  expect(summarized).not.toHaveProperty('rawArguments')
  expect(summarized).toMatchObject({ rawArgumentBytes: captured.rawArgumentBytes, rawArgumentHash: captured.rawArgumentHash })
  rmSync(directory, { recursive: true, force: true })
})

it('uses a stable generation id for the same trace and call index', async () => {
  vi.stubEnv('LANGFUSE_SECRET_KEY', 'secret')
  vi.stubEnv('LANGFUSE_PUBLIC_KEY', 'public')
  const fetch = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => new Response('{}', { status: 200 }))
  const observer = new ModelObserver({ traceId: 'trace-stable', taskId: 'task-stable', sessionId: 'session-stable', model: 'deepseek-v4-flash', filePath: false, fetch })
  const record = {
    callIndex: 2, model: 'deepseek-v4-flash', purpose: 'agent' as const,
    startedAt: new Date(0).toISOString(), endedAt: new Date(1).toISOString(), durationMs: 1,
    inputBytes: 1, outputBytes: 1, toolCalls: [],
  }

  observer.record({ ...record, pageRevision: 3, lastActionType: 'click', staleRecovery: true })
  observer.record({ ...record, pageRevision: 4, lastActionType: 'input', staleRecovery: false })
  await observer.flush()

  const generationIds = fetch.mock.calls.map(([input, init]) => {
    expect(String(input)).toContain('/api/public/otel/v1/traces')
    expect(new Headers(init?.headers).get('x-langfuse-ingestion-version')).toBe('4')
    const payload = JSON.parse(String(init?.body))
    return payload.resourceSpans[0].scopeSpans[0].spans[0].spanId
  })
  expect(generationIds).toHaveLength(2)
  expect(generationIds[0]).toBe(generationIds[1])
  const spans = fetch.mock.calls.map(([_, init]) => JSON.parse(String(init?.body)).resourceSpans[0].scopeSpans[0].spans)
  expect(spans[0][1]).toMatchObject({ traceId: spans[1][1].traceId, parentSpanId: spans[0][0].spanId })
  expect(spans[0][0]).toMatchObject({ name: 'maycur-agent-run', spanId: spans[1][0].spanId })
  const metadata = spans[0][1].attributes.reduce((result: Record<string, unknown>, item: { key: string, value: { stringValue?: string } }) => ({ ...result, [item.key]: item.value.stringValue }), {})
  expect(metadata).toMatchObject({
    'langfuse.session.id': 'session-stable',
    'langfuse.observation.metadata.pageRevision': '3',
    'langfuse.observation.metadata.lastActionType': 'click',
    'langfuse.observation.metadata.staleRecovery': 'true',
  })
  vi.unstubAllEnvs()
})

it('flush waits for pending Langfuse ingestion and absorbs observability failures', async () => {
  vi.stubEnv('LANGFUSE_SECRET_KEY', 'secret')
  vi.stubEnv('LANGFUSE_PUBLIC_KEY', 'public')
  let release!: () => void
  const fetch = vi.fn(() => new Promise<Response>((resolve) => {
    release = () => resolve(new Response('{}', { status: 200 }))
  }))
  const observer = new ModelObserver({ traceId: 'trace-flush', model: 'deepseek-v4-flash', filePath: false, fetch })
  observer.record({
    callIndex: 1, model: 'deepseek-v4-flash', purpose: 'agent',
    startedAt: new Date(0).toISOString(), endedAt: new Date(1).toISOString(), durationMs: 1,
    inputBytes: 1, outputBytes: 1, toolCalls: [],
  })
  let flushed = false
  const pending = observer.flush().then(() => { flushed = true })
  await Promise.resolve()
  expect(flushed).toBe(false)
  release()
  await pending
  expect(flushed).toBe(true)

  const failing = new ModelObserver({
    traceId: 'trace-failure', model: 'deepseek-v4-flash', filePath: false,
    fetch: vi.fn(async () => { throw new Error('observability unavailable') }),
  })
  failing.record({
    callIndex: 1, model: 'deepseek-v4-flash', purpose: 'agent',
    startedAt: new Date(0).toISOString(), endedAt: new Date(1).toISOString(), durationMs: 1,
    inputBytes: 1, outputBytes: 1, toolCalls: [],
  })
  await expect(failing.flush()).resolves.toBeUndefined()
  vi.unstubAllEnvs()
})

it('aborts stalled ingestion and lets flush finish within its configured deadline', async () => {
  vi.stubEnv('LANGFUSE_SECRET_KEY', 'secret')
  vi.stubEnv('LANGFUSE_PUBLIC_KEY', 'public')
  let signal: AbortSignal | undefined
  const fetch = vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
    signal = init?.signal ?? undefined
    return new Promise<Response>(() => {})
  })
  const observer = new ModelObserver({
    traceId: 'trace-stalled', model: 'deepseek-v4-flash', filePath: false, fetch, ingestionTimeoutMs: 10,
  })
  observer.record({
    callIndex: 1, model: 'deepseek-v4-flash', purpose: 'agent',
    startedAt: new Date(0).toISOString(), endedAt: new Date(1).toISOString(), durationMs: 1,
    inputBytes: 1, outputBytes: 1, toolCalls: [],
  })

  const result = await Promise.race([
    observer.flush().then(() => 'flushed'),
    new Promise<'timed-out'>((resolve) => setTimeout(() => resolve('timed-out'), 200)),
  ])

  expect(result).toBe('flushed')
  expect(signal?.aborted).toBe(true)
  vi.unstubAllEnvs()
})
