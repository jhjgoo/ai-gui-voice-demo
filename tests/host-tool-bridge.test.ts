import { expect, it } from 'vitest'
import { createHostToolBridge } from '../src/web/m1-harness/toolBridge.js'

const executeRequest = {
  protocolVersion: 1 as const,
  sessionId: 'demo-expense-001',
  requestId: 'request-1',
  type: 'page.execute.request' as const,
  payload: {
    action: {
      type: 'scroll' as const,
      direction: 'down' as const,
      amount: 1,
    },
  },
}

it('returns an uncertain execute result when the host runtime rejects', async () => {
  const sent: unknown[] = []
  const target = { postMessage: (message: unknown) => sent.push(message) }
  const onMessage = createHostToolBridge({
    activeSessionId: 'demo-expense-001',
    targetOrigin: 'http://127.0.0.1:5173',
    getTarget: () => target as unknown as WindowProxy,
    createRuntime: async () => {
      throw new Error('runtime disconnected')
    },
  })

  await onMessage({
    origin: 'http://127.0.0.1:5173',
    source: target as unknown as MessageEventSource,
    data: executeRequest,
  } as MessageEvent<unknown>)

  expect(sent).toEqual([{
    protocolVersion: 1,
    sessionId: 'demo-expense-001',
    requestId: 'request-1',
    type: 'page.execute.result',
    payload: {
      result: {
        status: 'uncertain',
        message: 'runtime disconnected',
        observation: null,
      },
    },
  }])
})

it('returns a failed observe result when the host runtime rejects', async () => {
  const sent: unknown[] = []
  const target = { postMessage: (message: unknown) => sent.push(message) }
  const onMessage = createHostToolBridge({
    activeSessionId: 'demo-expense-001',
    targetOrigin: 'http://127.0.0.1:5173',
    getTarget: () => target as unknown as WindowProxy,
    createRuntime: async () => {
      throw new Error('runtime disconnected')
    },
  })

  await onMessage({
    origin: 'http://127.0.0.1:5173',
    source: target as unknown as MessageEventSource,
    data: {
      protocolVersion: 1,
      sessionId: 'demo-expense-001',
      requestId: 'request-2',
      type: 'page.observe.request',
      payload: {},
    },
  } as MessageEvent<unknown>)

  expect(sent).toEqual([{
    protocolVersion: 1,
    sessionId: 'demo-expense-001',
    requestId: 'request-2',
    type: 'page.observe.result',
    payload: {
      result: {
        status: 'failed',
        message: 'runtime disconnected',
        observation: null,
      },
    },
  }])
})
