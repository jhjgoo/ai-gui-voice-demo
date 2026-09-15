import { EventEmitter } from 'node:events'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it, vi } from 'vitest'
import { ModelObserver, ModelObserverRegistry } from '../src/server/model-observer.js'
import { installAgentServerShutdown } from '../src/server/server.js'

const record = (callIndex: number) => ({
  callIndex, model: 'deepseek-v4-flash', purpose: 'agent' as const,
  startedAt: new Date(0).toISOString(), endedAt: new Date(1).toISOString(), durationMs: 1,
  inputBytes: 1, outputBytes: 1, toolCalls: [],
})

it.each(['SIGTERM', 'SIGINT'] as const)('cuts off remote ingestion on %s and drains only requests pending at the signal', async (shutdownSignal) => {
  vi.stubEnv('LANGFUSE_SECRET_KEY', 'secret')
  vi.stubEnv('LANGFUSE_PUBLIC_KEY', 'public')
  const directory = mkdtempSync(join(tmpdir(), 'maycur-shutdown-'))
  const registry = new ModelObserverRegistry()
  let release!: () => void
  const coveredFetch = vi.fn(() => new Promise<Response>((resolve) => {
    release = () => resolve(new Response('{}', { status: 200 }))
  }))
  const first = new ModelObserver({
    traceId: 'shutdown-covered', model: 'deepseek-v4-flash', filePath: join(directory, 'first.jsonl'),
    ingestionTimeoutMs: 1_000, fetch: coveredFetch, registry,
  })
  first.record(record(1))
  const server = createServer()
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const signals = new EventEmitter()
  const exit = vi.fn()
  installAgentServerShutdown(server, { once: signals.once.bind(signals), exit }, {
    observerRegistry: registry,
    shutdownTimeoutMs: 100,
  })

  signals.emit(shutdownSignal)
  first.record(record(2))
  const lateFetch = vi.fn(async () => new Response('{}', { status: 200 }))
  const second = new ModelObserver({
    traceId: 'shutdown-late', model: 'deepseek-v4-flash', filePath: join(directory, 'second.jsonl'),
    fetch: lateFetch, registry,
  })
  second.record(record(1))
  await new Promise((resolve) => setTimeout(resolve, 5))

  expect(server.listening).toBe(false)
  expect(exit).not.toHaveBeenCalled()
  expect(coveredFetch).toHaveBeenCalledTimes(1)
  expect(lateFetch).not.toHaveBeenCalled()
  expect(readFileSync(join(directory, 'first.jsonl'), 'utf8').trim().split('\n')).toHaveLength(2)
  expect(readFileSync(join(directory, 'second.jsonl'), 'utf8').trim().split('\n')).toHaveLength(1)

  release()
  await vi.waitFor(() => expect(exit).toHaveBeenCalledWith(0))
  rmSync(directory, { recursive: true, force: true })
  vi.unstubAllEnvs()
})

it('exits within the whole-shutdown budget while existing runs keep recording', async () => {
  vi.stubEnv('LANGFUSE_SECRET_KEY', 'secret')
  vi.stubEnv('LANGFUSE_PUBLIC_KEY', 'public')
  const registry = new ModelObserverRegistry()
  const fetch = vi.fn(() => new Promise<Response>(() => {}))
  const observer = new ModelObserver({
    traceId: 'shutdown-budget', model: 'deepseek-v4-flash', filePath: false,
    ingestionTimeoutMs: 1_000, fetch, registry,
  })
  observer.record(record(1))
  const server = createServer()
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const signals = new EventEmitter()
  const exit = vi.fn()
  installAgentServerShutdown(server, { once: signals.once.bind(signals), exit }, {
    observerRegistry: registry,
    shutdownTimeoutMs: 20,
  })

  signals.emit('SIGTERM')
  const lateRecords = setInterval(() => observer.record(record(2)), 2)
  await vi.waitFor(() => expect(exit).toHaveBeenCalledWith(0), { timeout: 200 })
  clearInterval(lateRecords)

  expect(fetch).toHaveBeenCalledTimes(1)
  vi.unstubAllEnvs()
})
