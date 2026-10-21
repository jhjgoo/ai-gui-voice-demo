import { expect, it, vi } from 'vitest'
import { ClientToolGateway } from '../src/server/tool-gateway.js'

const observation = {
  page: {
    runtimeId: 'runtime-1',
    documentId: 'doc-1',
    observationId: 'obs-1',
    pageRevision: 1,
    url: 'http://127.0.0.1:5173/',
    title: '费用报销单',
  },
  state: 'ready' as const,
  content: '费用报销单',
  elements: [],
  validationErrors: [],
}

it('resolves a request only when its session and request id match', async () => {
  const gateway = new ClientToolGateway(100)
  const pending = gateway.request('s-1', {
    type: 'page.observe.request',
    payload: {},
  })
  const [request] = gateway.drain('s-1')

  expect(request).toMatchObject({
    protocolVersion: 1,
    sessionId: 's-1',
    type: 'page.observe.request',
  })

  const result = {
    protocolVersion: 1,
    sessionId: 's-1',
    requestId: request!.requestId,
    type: 'page.observe.result' as const,
    payload: { result: { status: 'succeeded' as const, observation } },
  }

  expect(gateway.resolve({ ...result, requestId: 'other-request' })).toBe(false)
  expect(gateway.resolve({ ...result, sessionId: 'other-session' })).toBe(false)
  expect(gateway.resolve(result)).toBe(true)
  await expect(pending).resolves.toEqual(result.payload.result)
  expect(gateway.pendingCount()).toBe(0)
  expect(gateway.resolve(result)).toBe(false)
})

it('keeps an observe request pending when it receives an execute result', async () => {
  const gateway = new ClientToolGateway(100)
  const pending = gateway.request('s-1', {
    type: 'page.observe.request',
    payload: {},
  })
  const [request] = gateway.drain('s-1')

  const wrongResult = {
    protocolVersion: 1,
    sessionId: 's-1',
    requestId: request!.requestId,
    type: 'page.execute.result' as const,
    payload: {
      result: {
        status: 'succeeded' as const,
        message: '输入成功',
        observation,
      },
    },
  }

  expect(gateway.resolve(wrongResult)).toBe(false)
  expect(gateway.pendingCount()).toBe(1)

  const correctResult = {
    ...wrongResult,
    type: 'page.observe.result' as const,
    payload: { result: { status: 'succeeded' as const, observation } },
  }
  expect(gateway.resolve(correctResult)).toBe(true)
  await expect(pending).resolves.toEqual(correctResult.payload.result)
})

it('cleans a timed-out request', async () => {
  vi.useFakeTimers()
  try {
    const gateway = new ClientToolGateway(100)
    const pending = gateway.request('s-1', {
      type: 'page.observe.request',
      payload: {},
    })
    gateway.drain('s-1')
    const rejection = expect(pending).rejects.toThrow('Tool request timed out')

    await vi.advanceTimersByTimeAsync(101)

    await rejection
    expect(gateway.pendingCount()).toBe(0)
    expect(gateway.drain('s-1')).toHaveLength(0)
  } finally {
    vi.useRealTimers()
  }
})

it('expects an execute result for authorization preparation', async () => {
  const gateway = new ClientToolGateway(100)
  const pending = gateway.request('s-1', {
    type: 'page.authorization.prepare.request',
    payload: { action: { type: 'scroll', direction: 'down', amount: 1 } },
  })
  const [request] = gateway.drain('s-1')
  const result = {
    protocolVersion: 1, sessionId: 's-1', requestId: request!.requestId,
    type: 'page.execute.result' as const,
    payload: { result: { status: 'uncertain' as const, message: 'prepared', observation: null } },
  }
  expect(gateway.resolve(result)).toBe(true)
  await expect(pending).resolves.toEqual(result.payload.result)
})
