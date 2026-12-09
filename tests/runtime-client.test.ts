import { expect, it, vi } from 'vitest'
import { RuntimeClient } from '../src/web/sdk-runtime/RuntimeClient.js'
import { init, type RuntimeInit } from '../src/web/sdk-runtime/iife-entry.js'
import { createPageRuntime, PageRuntime } from '../src/web/sdk-runtime/PageRuntime.js'
import type { RuntimeLogger } from '../src/web/sdk-runtime/RuntimeLogger.js'
import type { PageObservation } from '../src/shared/protocol.js'
import type { RuntimeExecutionOptions } from '../src/web/sdk-runtime/RuntimeClient.js'
import { sdkToCoreMessageSchema } from '../src/shared/runtime-protocol.js'

class FakeSocket {
  readonly sent: string[] = []
  closed = false
  onopen: (() => void) | null = null
  onmessage: ((event: MessageEvent<string>) => void) | null = null
  onclose: ((event: CloseEvent) => void) | null = null
  onerror: ((event: Event) => void) | null = null

  send(message: string) {
    this.sent.push(message)
  }

  close() {
    this.closed = true
  }

  open() {
    this.onopen?.()
  }

  emitClose(code = 1000, reason = '') {
    this.onclose?.({ code, reason, wasClean: code === 1000 } as CloseEvent)
  }

  emitError() {
    this.onerror?.({} as Event)
  }

  receive(message: unknown) {
    this.onmessage?.({ data: JSON.stringify(message) } as MessageEvent<string>)
  }
}

const observation: PageObservation = {
  page: {
    runtimeId: 'runtime-1', documentId: 'document-1', observationId: 'observation-1',
    pageRevision: 1, url: 'https://example.test/expense', title: 'Expense',
  },
  state: 'ready', content: '', elements: [], validationErrors: [],
}

const toolRequest = (pageId = 'page-1') => ({
  protocolVersion: 3,
  messageId: 'message-1',
  type: 'tool.request',
  sessionId: 'session-1',
  pageId,
  requestId: 'request-1',
  pageRevision: 3,
  payload: { command: { type: 'page.observe.request', payload: {} } },
})

const defaultExecution: RuntimeExecutionOptions = {
  mode: 'scripted',
  formSession: JSON.stringify({
    sessionId: 'scripted-session', revision: 0,
    form: { platform: 'maycur-demo', formType: 'expense', schemaVersion: '1' },
    fields: [], subforms: [], status: 'confirmed',
  }),
}

it.each(['offer', 'status', 'running', 'destroy'] as const)('bounds startup waiting at %s without timing out an executing model', async (stage) => {
  vi.useFakeTimers()
  const socket = new FakeSocket(), onMessage = vi.fn(), onDisconnected = vi.fn()
  const client = new RuntimeClient({
    gatewayUrl: 'ws://gateway.test/runtime', pageId: 'page-1',
    execution: { mode: 'agent', model: 'deepseek-v4-flash', thinking: false, taskInput: 'test' },
    runtime: { observe: vi.fn(), execute: vi.fn() },
    page: { url: observation.page.url, title: 'test', viewport: { width: 800, height: 600 } },
    socketFactory: () => socket, onMessage, onDisconnected,
  })
  try {
    client.start(); socket.open()
    socket.receive({ protocolVersion: 3, messageId: 'registered', type: 'page.registered', pageId: 'page-1' })
    if (stage !== 'offer') {
      socket.receive({ protocolVersion: 3, messageId: 'offer', type: 'task.offered', taskId: 'task', summary: 'test' })
      client.accept('task')
    }
    if (stage === 'running') socket.receive({ protocolVersion: 3, messageId: 'status', type: 'task.status', sessionId: 'session', status: 'executing' })
    if (stage === 'destroy') client.destroy()
    await vi.advanceTimersByTimeAsync(10_001)
    if (stage === 'offer' || stage === 'status') {
      expect(onDisconnected).toHaveBeenCalledTimes(1)
      expect(onMessage).toHaveBeenLastCalledWith(expect.objectContaining({ type: 'page.rejected', message: '任务启动未得到服务响应，请重新开始' }))
      expect(socket.closed).toBe(true)
    } else expect(onDisconnected).not.toHaveBeenCalled()
    expect(socket.sent.map((s) => JSON.parse(s)).filter((m) => m.type === 'run.start')).toHaveLength(1)
  } finally { client.destroy(); vi.useRealTimers() }
})

it('validates every serialized SDK message against the Core protocol before transport', () => {
  const socket = new FakeSocket()
  const error = vi.fn()
  const client = new RuntimeClient({
    gatewayUrl: 'ws://gateway.test/runtime', pageId: 'page-1', execution: defaultExecution,
    runtime: { observe: vi.fn(), execute: vi.fn() },
    page: { url: observation.page.url, title: observation.page.title, viewport: { width: 1280.5, height: 720 } },
    socketFactory: () => socket,
    logger: { debug: vi.fn(), error },
  })

  client.start()
  socket.open()

  expect(socket.sent).toEqual([])
  expect(error).toHaveBeenCalledWith('runtime.transport.invalid-outbound-message', { type: 'sdk.hello' })
  for (const raw of socket.sent) expect(() => sdkToCoreMessageSchema.parse(JSON.parse(raw))).not.toThrow()
})

const installLayoutFixture = (document: Document, element: HTMLElement): void => {
  const rect = {
    x: 20, y: 20, left: 20, top: 20, right: 140, bottom: 60,
    width: 120, height: 40, toJSON: () => ({}),
  } as DOMRect
  const root = {
    tagName: 'HTML', nodeType: 1, textContent: '', children: [element], childNodes: [element], parentElement: null,
    assignedSlot: null, shadowRoot: null, isConnected: true, ownerDocument: document,
    hasAttribute: () => false, getAttribute: () => null, closest: () => null,
    matches: () => false, querySelectorAll: () => [], getRootNode: () => document,
    contains: (candidate: unknown) => candidate === root || candidate === element,
    getBoundingClientRect: () => ({ ...rect, width: 1280, height: 720, right: 1280, bottom: 720 }),
  } as unknown as HTMLElement
  const existingDispatch = element.dispatchEvent?.bind(element) ?? (() => true)
  const existingScrollIntoView = element.scrollIntoView?.bind(element) ?? (() => undefined)
  Object.assign(element, {
    nodeType: 1, parentElement: root, children: [], assignedSlot: null, shadowRoot: null,
    isConnected: true, ownerDocument: document, tabIndex: -1,
    getRootNode: () => document,
    hasAttribute: (name: string) => element.getAttribute(name) !== null,
    matches: () => false,
    querySelector: () => null,
    querySelectorAll: () => [],
    getBoundingClientRect: () => rect,
    scrollIntoView: existingScrollIntoView,
    dispatchEvent: existingDispatch,
    focus: () => { (document as unknown as { activeElement: Element | null }).activeElement = element },
  })
  Object.defineProperty(element, 'childNodes', { configurable: true, get: () => element.textContent ? [{ nodeType: 3, textContent: element.textContent }] : [] })
  const view = document.defaultView as unknown as Record<string, unknown>
  Object.assign(view, {
    innerWidth: 1280,
    innerHeight: 720,
    performance,
    MouseEvent: Event,
    requestAnimationFrame: (callback: FrameRequestCallback) => {
      queueMicrotask(() => callback(performance.now()))
      return 1
    },
    getComputedStyle: () => ({
      display: 'block', visibility: 'visible', opacity: '1',
      overflowX: 'visible', overflowY: 'visible', cursor: 'auto',
      borderTopWidth: '0px', borderRightWidth: '0px', borderBottomWidth: '0px', borderLeftWidth: '0px',
      backgroundImage: 'none', backgroundColor: 'transparent', borderRadius: '0px',
    }),
  })
  Object.assign(document, {
    documentElement: root,
    activeElement: null,
    elementFromPoint: () => element,
  })
}

it('connects without a token query when no bootstrap token was supplied', () => {
  let url = ''
  const client = new RuntimeClient({
    gatewayUrl: 'ws://gateway.test/runtime?source=demo',
    pageId: 'page-1',
    execution: defaultExecution,
    runtime: { observe: vi.fn(), execute: vi.fn() },
    page: { url: observation.page.url, title: observation.page.title, viewport: { width: 1280, height: 720 } },
    socketFactory: (value) => {
      url = value
      return new FakeSocket()
    },
  })

  client.start()

  const gateway = new URL(url)
  expect(gateway.searchParams.get('token')).toBeNull()
  expect(gateway.searchParams.get('source')).toBe('demo')
})

it('preserves and encodes a supplied bootstrap token with existing gateway query parameters', () => {
  let url = ''
  const client = new RuntimeClient({
    gatewayUrl: 'ws://gateway.test/runtime?source=demo',
    bootstrapToken: 'a b&c=中',
    pageId: 'page-1',
    execution: defaultExecution,
    runtime: { observe: vi.fn(), execute: vi.fn() },
    page: { url: observation.page.url, title: observation.page.title, viewport: { width: 1280, height: 720 } },
    socketFactory: (value) => {
      url = value
      return new FakeSocket()
    },
  })

  client.start()

  const gateway = new URL(url)
  expect(gateway.searchParams.get('source')).toBe('demo')
  expect(gateway.searchParams.get('token')).toBe('a b&c=中')
})

it('registers without execution and starts an Agent run only after page.registered', () => {
  const socket = new FakeSocket()
  const client = new RuntimeClient({
    gatewayUrl: 'ws://gateway.test/runtime',
    pageId: 'page-v3',
    execution: { mode: 'agent', model: 'deepseek-v4-flash', thinking: true, taskInput: '填写费用报销单' },
    runtime: { observe: vi.fn(), execute: vi.fn() },
    socketFactory: () => socket,
    page: { url: observation.page.url, title: observation.page.title, viewport: { width: 1280, height: 720 } },
  })

  client.start()
  socket.open()
  expect(JSON.parse(socket.sent[0]!)).toMatchObject({ type: 'sdk.hello', sdkVersion: 'm2a-runtime-v1' })
  expect(socket.sent.map((message) => JSON.parse(message).type)).toEqual(['sdk.hello', 'page.register'])
  expect(JSON.parse(socket.sent[1]!)).toEqual(expect.objectContaining({
    protocolVersion: 3, type: 'page.register', pageId: 'page-v3',
  }))
  expect(JSON.parse(socket.sent[1]!)).not.toHaveProperty('execution')

  socket.receive({ protocolVersion: 3, messageId: 'registered-1', type: 'page.registered', pageId: 'page-v3' })
  expect(JSON.parse(socket.sent[2]!)).toEqual(expect.objectContaining({
    protocolVersion: 3, type: 'run.start', mode: 'agent', taskInput: '填写费用报销单', model: 'deepseek-v4-flash', thinking: true,
  }))
})

it('keeps one workspace across sequential terminal runs without sending a stale user takeover', async () => {
  const socket = new FakeSocket()
  const client = new RuntimeClient({
    gatewayUrl: 'ws://gateway.test/runtime',
    pageId: 'page-v3',
    execution: { mode: 'agent', model: 'deepseek-v4-flash', thinking: true, taskInput: '填写费用报销单' },
    runtime: {
      observe: vi.fn(), execute: vi.fn(),
      invalidateForUserTakeover: () => ({ pageRevision: 1, target: { elementId: 'field-1' } }),
    },
    socketFactory: () => socket,
    page: { url: observation.page.url, title: observation.page.title, viewport: { width: 1280, height: 720 } },
  })

  client.start()
  socket.open()
  socket.receive({ protocolVersion: 3, messageId: 'registered-1', type: 'page.registered', pageId: 'page-v3' })
  socket.receive({ protocolVersion: 3, messageId: 'executing-1', type: 'task.status', sessionId: 'session-1', status: 'executing' })
  socket.receive({ protocolVersion: 3, messageId: 'ready-1', type: 'task.status', sessionId: 'session-1', status: 'ready_for_submit' })

  expect(client.reportUserTakeover({ eventType: 'pointerdown', target: {} as EventTarget, isTrusted: true })).toBe(false)
  await client.startRun({ mode: 'agent', model: 'deepseek-v4-flash', thinking: false, taskInput: '补充填写备注' })

  const first = JSON.parse(socket.sent[2]!)
  const second = JSON.parse(socket.sent[3]!)
  expect(first.workspaceId).toEqual(expect.any(String))
  expect(second).toMatchObject({ type: 'run.start', taskInput: '补充填写备注', workspaceId: first.workspaceId })
})

it('posts scripted JSON unchanged and sends only the returned runRef', async () => {
  const socket = new FakeSocket()
  const raw = '{\n  "not parsed by sdk": true\n}'
  const fetch = vi.fn(async () => ({ ok: true, json: async () => ({ runRef: 'opaque-run-ref' }) }))
  const client = new RuntimeClient({
    gatewayUrl: 'ws://gateway.test/runtime', httpBase: 'http://gateway.test', pageId: 'page-v3',
    execution: { mode: 'scripted', formSession: raw }, runtime: { observe: vi.fn(), execute: vi.fn() },
    socketFactory: () => socket, fetch: fetch as unknown as typeof globalThis.fetch,
    page: { url: observation.page.url, title: observation.page.title, viewport: { width: 1280, height: 720 } },
  })
  client.start()
  socket.open()
  socket.receive({ protocolVersion: 3, messageId: 'registered-1', type: 'page.registered', pageId: 'page-v3' })
  await vi.waitFor(() => expect(socket.sent).toHaveLength(3))

  expect(fetch).toHaveBeenCalledWith('http://gateway.test/demo/scripted-runs', expect.objectContaining({
    body: JSON.stringify({ formSession: raw }),
  }))
  expect(JSON.parse(socket.sent[2]!)).toMatchObject({ protocolVersion: 3, type: 'run.start', mode: 'scripted', runRef: 'opaque-run-ref' })
})

it('registers only the page and returns observations with the request identity', async () => {
  const socket = new FakeSocket()
  const observe = vi.fn(async () => observation)
  const client = new RuntimeClient({
    gatewayUrl: 'ws://gateway.test/runtime',
    bootstrapToken: 'token-1',
    pageId: 'page-1',
    execution: { mode: 'agent', model: 'deepseek-v4-flash', thinking: true, taskInput: '填写费用报销单' },
    runtime: { observe, execute: vi.fn() },
    socketFactory: () => socket,
    page: { url: observation.page.url, title: observation.page.title, viewport: { width: 1280, height: 720 } },
  })

  client.start()
  socket.open()
  socket.receive(toolRequest())
  await vi.waitFor(() => expect(observe).toHaveBeenCalledOnce())

  expect(socket.sent.map((message) => JSON.parse(message).type)).toEqual(['sdk.hello', 'page.register', 'tool.result'])
  expect(JSON.parse(socket.sent[1]!)).toMatchObject({
    protocolVersion: 3, type: 'page.register', pageId: 'page-1',
  })
  expect(JSON.parse(socket.sent[1]!)).not.toHaveProperty('execution')
  expect(JSON.parse(socket.sent[2]!)).toMatchObject({
    protocolVersion: 3,
    type: 'tool.result',
    sessionId: 'session-1',
    pageId: 'page-1',
    requestId: 'request-1',
    pageRevision: 3,
    payload: { result: { type: 'page.observe.result', payload: { result: { status: 'succeeded', observation } } } },
  })
})

it('logs Runtime transport without exposing the bootstrap token', async () => {
  const socket = new FakeSocket()
  const debug = vi.fn()
  const error = vi.fn()
  const logger: RuntimeLogger = { debug, error }
  const client = new RuntimeClient({
    gatewayUrl: 'ws://gateway.test/runtime',
    bootstrapToken: 'never-log-this',
    pageId: 'page-1',
    execution: defaultExecution,
    runtime: { observe: vi.fn(async () => observation), execute: vi.fn() },
    socketFactory: () => socket,
    page: { url: observation.page.url, title: observation.page.title, viewport: { width: 1280, height: 720 } },
    logger,
  })

  client.start()
  socket.open()
  socket.receive(toolRequest())
  await vi.waitFor(() => expect(socket.sent).toHaveLength(3))
  socket.emitClose()

  expect(debug).toHaveBeenCalledWith('runtime.transport.open', expect.objectContaining({ pageId: 'page-1' }))
  expect(debug).toHaveBeenCalledWith('runtime.transport.received', expect.objectContaining({ type: 'tool.request' }))
  expect(debug).toHaveBeenCalledWith('runtime.transport.sent', expect.objectContaining({ type: 'tool.result' }))
  expect(debug).toHaveBeenCalledWith('runtime.transport.closed', expect.objectContaining({ pageId: 'page-1' }))
  expect(JSON.stringify([...debug.mock.calls, ...error.mock.calls])).not.toContain('never-log-this')
})

it('records safe WebSocket close diagnostics without free-text reason', () => {
  const socket = new FakeSocket()
  const debug = vi.fn()
  const client = new RuntimeClient({
    gatewayUrl: 'ws://gateway.test/runtime',
    pageId: 'page-1',
    execution: defaultExecution,
    runtime: { observe: vi.fn(), execute: vi.fn() },
    socketFactory: () => socket,
    page: { url: observation.page.url, title: observation.page.title, viewport: { width: 1280, height: 720 } },
    logger: { debug, error: vi.fn() },
  })

  client.start()
  socket.emitClose(1008, 'tool result did not match the active request')

  expect(debug).toHaveBeenCalledWith('runtime.transport.closed', {
    pageId: 'page-1',
    generation: 1,
    code: 1008,
  })
  expect(JSON.stringify(debug.mock.calls)).not.toContain('tool result did not match')
})

it('does not invoke the page runtime for a request addressed to another page', async () => {
  const socket = new FakeSocket()
  const observe = vi.fn(async () => observation)
  const client = new RuntimeClient({
    gatewayUrl: 'ws://gateway.test/runtime',
    bootstrapToken: 'token-1',
    pageId: 'page-1',
    execution: defaultExecution,
    runtime: { observe, execute: vi.fn() },
    socketFactory: () => socket,
    page: { url: observation.page.url, title: observation.page.title, viewport: { width: 1280, height: 720 } },
  })

  client.start()
  socket.open()
  socket.receive(toolRequest('page-2'))
  await Promise.resolve()

  expect(observe).not.toHaveBeenCalled()
})

it('forwards only AgentCore-authored runtime messages to the UI callback', () => {
  const socket = new FakeSocket()
  const onMessage = vi.fn()
  const client = new RuntimeClient({
    gatewayUrl: 'ws://gateway.test/runtime',
    bootstrapToken: 'token-1',
    pageId: 'page-1',
    execution: defaultExecution,
    runtime: { observe: vi.fn(), execute: vi.fn() },
    socketFactory: () => socket,
    page: { url: observation.page.url, title: observation.page.title, viewport: { width: 1280, height: 720 } },
    onMessage,
  })

  client.start()
  socket.receive({ protocolVersion: 3, messageId: 'core-1', type: 'activity.append', sessionId: 'session-1', activity: {
    id: 'activity-1', kind: 'filled', text: '已填写报销标题', at: '2026-08-24T00:00:00.000Z',
  } })
  socket.receive({ protocolVersion: 3, messageId: 'sdk-1', type: 'user.confirmation', sessionId: 'session-1', confirmationId: 'project', value: '客户 A' })

  expect(onMessage).toHaveBeenCalledTimes(1)
  expect(onMessage).toHaveBeenCalledWith(expect.objectContaining({ type: 'activity.append' }))
})

it('notifies the UI when its active connection closes', () => {
  const socket = new FakeSocket()
  const onDisconnected = vi.fn()
  const client = new RuntimeClient({
    gatewayUrl: 'ws://gateway.test/runtime',
    bootstrapToken: 'token-1',
    pageId: 'page-1',
    execution: defaultExecution,
    runtime: { observe: vi.fn(), execute: vi.fn() },
    socketFactory: () => socket,
    page: { url: observation.page.url, title: observation.page.title, viewport: { width: 1280, height: 720 } },
    onDisconnected,
  })

  client.start()
  socket.emitClose()

  expect(onDisconnected).toHaveBeenCalledOnce()
})

it('reports an acceptance send failure to its caller', () => {
  const client = new RuntimeClient({
    gatewayUrl: 'ws://gateway.test/runtime',
    bootstrapToken: 'token-1',
    pageId: 'page-1',
    execution: defaultExecution,
    runtime: { observe: vi.fn(), execute: vi.fn() },
    socketFactory: () => new FakeSocket(),
    page: { url: observation.page.url, title: observation.page.title, viewport: { width: 1280, height: 720 } },
  })

  expect(client.accept('task-1')).toBe(false)
})

it('sends pause and cancel only for the active run session', () => {
  const socket = new FakeSocket()
  const client = new RuntimeClient({
    gatewayUrl: 'ws://gateway.test/runtime', pageId: 'page-1', execution: defaultExecution,
    runtime: { observe: vi.fn(), execute: vi.fn() }, socketFactory: () => socket,
    page: { url: observation.page.url, title: observation.page.title, viewport: { width: 1280, height: 720 } },
  })
  client.start()
  socket.receive({ protocolVersion: 3, messageId: 'status-1', type: 'task.status', sessionId: 'session-1', status: 'executing' })

  expect(client.pause()).toBe(true)
  expect(client.cancel()).toBe(true)
  expect(socket.sent.slice(-2).map((raw) => JSON.parse(raw))).toEqual([
    expect.objectContaining({ type: 'task.pause', sessionId: 'session-1' }),
    expect.objectContaining({ type: 'task.cancel', sessionId: 'session-1' }),
  ])
})

it('executes a page action and returns its existing result semantics', async () => {
  const socket = new FakeSocket()
  const execute = vi.fn(async () => ({
    status: 'uncertain' as const,
    message: 'write interrupted',
    observation: null,
  }))
  const client = new RuntimeClient({
    gatewayUrl: 'ws://gateway.test/runtime',
    bootstrapToken: 'token-1',
    pageId: 'page-1',
    execution: defaultExecution,
    runtime: { observe: vi.fn(async () => observation), execute },
    socketFactory: () => socket,
    page: { url: observation.page.url, title: observation.page.title, viewport: { width: 1280, height: 720 } },
  })

  client.start()
  socket.open()
  socket.receive({
    ...toolRequest(),
    payload: { command: { type: 'page.execute.request', payload: { action: { type: 'scroll', direction: 'down', amount: 1 } } } },
  })
  await vi.waitFor(() => expect(execute).toHaveBeenCalledWith({ type: 'scroll', direction: 'down', amount: 1 }))

  expect(JSON.parse(socket.sent[2]!)).toMatchObject({
    type: 'tool.result', sessionId: 'session-1', pageId: 'page-1', requestId: 'request-1', pageRevision: 3,
    payload: { result: { type: 'page.execute.result', payload: { result: { status: 'uncertain', observation: null } } } },
  })
})

it('executes an authorized page action through the one-shot runtime capability', async () => {
  const socket = new FakeSocket()
  const executeAuthorized = vi.fn(async () => ({
    status: 'succeeded' as const,
    message: 'authorized click',
    dispatch: 'sent' as const,
    effect: 'not-applicable' as const,
    evidence: [{ kind: 'event-dispatched' as const }],
    observation,
  }))
  const client = new RuntimeClient({
    gatewayUrl: 'ws://gateway.test/runtime', pageId: 'page-1', execution: defaultExecution,
    runtime: { observe: vi.fn(), execute: vi.fn(), executeAuthorized }, socketFactory: () => socket,
    page: { url: observation.page.url, title: observation.page.title, viewport: { width: 1280, height: 720 } },
  })

  client.start()
  socket.open()
  socket.receive({
    ...toolRequest(),
    payload: {
      command: {
        type: 'page.execute.authorized.request',
        payload: { action: { type: 'click', target: { documentId: 'document-1', observationId: 'observation-1', pageRevision: 1, elementId: 'handle-1' } }, authorizationId: 'auth-1' },
      },
    },
  })
  await vi.waitFor(() => expect(executeAuthorized).toHaveBeenCalledWith(expect.objectContaining({ type: 'click' }), 'auth-1'))
  expect(JSON.parse(socket.sent.at(-1)!)).toMatchObject({
    type: 'tool.result', payload: { result: { type: 'page.execute.result', payload: { result: { status: 'succeeded' } } } },
  })
})

it('prepares authorization through the runtime without executing the action', async () => {
  const socket = new FakeSocket()
  const prepareAuthorization = vi.fn(async () => ({
    status: 'authorization_required' as const,
    message: 'authorization prepared', dispatch: 'not-sent' as const, effect: 'not-applicable' as const,
    failure: { code: 'TRUSTED_ACTIVATION_REQUIRED' as const },
    authorization: { authorizationId: 'auth-prepare', target: { elementId: 'handle-1' }, actionType: 'click' as const, pageRevision: 1 },
    evidence: [{ kind: 'user-takeover' as const }], observation,
  }))
  const execute = vi.fn()
  const client = new RuntimeClient({
    gatewayUrl: 'ws://gateway.test/runtime', pageId: 'page-1', execution: defaultExecution,
    runtime: { observe: vi.fn(), execute, prepareAuthorization }, socketFactory: () => socket,
    page: { url: observation.page.url, title: observation.page.title, viewport: { width: 1280, height: 720 } },
  })
  client.start(); socket.open()
  socket.receive({
    ...toolRequest(),
    payload: { command: { type: 'page.authorization.prepare.request', payload: { action: { type: 'click', target: { documentId: 'document-1', observationId: 'observation-1', pageRevision: 1, elementId: 'handle-1' } } } } },
  })
  await vi.waitFor(() => expect(prepareAuthorization).toHaveBeenCalledOnce())
  expect(execute).not.toHaveBeenCalled()
  expect(JSON.parse(socket.sent.at(-1)!)).toMatchObject({
    payload: { result: { type: 'page.execute.result', payload: { result: { status: 'authorization_required' } } } },
  })
})

it('serializes page tool requests so a refreshed observation cannot stale a sibling action', async () => {
  const socket = new FakeSocket()
  const deferred: Array<(result: { status: 'succeeded', message: string, observation: PageObservation }) => void> = []
  const execute = vi.fn(() => new Promise<{ status: 'succeeded', message: string, observation: PageObservation }>((resolve) => deferred.push(resolve)))
  const client = new RuntimeClient({
    gatewayUrl: 'ws://gateway.test/runtime',
    bootstrapToken: 'token-1',
    pageId: 'page-1',
    execution: defaultExecution,
    runtime: { observe: vi.fn(async () => observation), execute },
    socketFactory: () => socket,
    page: { url: observation.page.url, title: observation.page.title, viewport: { width: 1280, height: 720 } },
  })

  const action = { type: 'scroll', direction: 'down', amount: 1 } as const
  client.start()
  socket.open()
  socket.receive({ ...toolRequest(), requestId: 'request-1', payload: { command: { type: 'page.execute.request', payload: { action } } } })
  socket.receive({ ...toolRequest(), messageId: 'message-2', requestId: 'request-2', payload: { command: { type: 'page.execute.request', payload: { action } } } })

  await vi.waitFor(() => expect(execute).toHaveBeenCalledTimes(1))
  deferred[0]!({ status: 'succeeded', message: 'Action completed', observation })
  await vi.waitFor(() => expect(execute).toHaveBeenCalledTimes(2))
  deferred[1]!({ status: 'succeeded', message: 'Action completed', observation })
  await vi.waitFor(() => expect(socket.sent.filter((message) => JSON.parse(message).type === 'tool.result')).toHaveLength(2))
})

it('executes an ordered action batch through the runtime and sends one batch result', async () => {
  const socket = new FakeSocket()
  const executeBatch = vi.fn(async () => ({
    status: 'succeeded' as const,
    results: [
      { status: 'succeeded' as const, message: 'Action completed', observation, dispatch: 'sent' as const, effect: 'satisfied' as const, evidence: [{ kind: 'event-dispatched' as const }] },
      { status: 'succeeded' as const, message: 'Action completed', observation, dispatch: 'sent' as const, effect: 'satisfied' as const, evidence: [{ kind: 'event-dispatched' as const }] },
    ],
    observation,
  }))
  const client = new RuntimeClient({
    gatewayUrl: 'ws://gateway.test/runtime', pageId: 'page-1', execution: defaultExecution,
    runtime: { observe: vi.fn(async () => observation), execute: vi.fn(), executeBatch },
    socketFactory: () => socket,
    page: { url: observation.page.url, title: observation.page.title, viewport: { width: 1280, height: 720 } },
  })
  const action = { type: 'scroll', direction: 'down', amount: 1 } as const
  client.start(); socket.open()
  socket.receive({
    ...toolRequest(),
    payload: { command: { type: 'page.execute.batch.request', payload: { actions: [action, action] } } },
  })
  await vi.waitFor(() => expect(executeBatch).toHaveBeenCalledWith([action, action]))
  expect(JSON.parse(socket.sent.at(-1)!)).toMatchObject({
    type: 'tool.result', payload: { result: { type: 'page.execute.batch.result', payload: { result: { status: 'succeeded', results: [{ status: 'succeeded' }, { status: 'succeeded' }] } } } },
  })
})

it('sends exactly one uncertain batch result with null observation when execution and recovery observation fail', async () => {
  const socket = new FakeSocket()
  const executeBatch = vi.fn(async () => { throw new Error('batch interrupted after secret-value') })
  const observe = vi.fn(async () => { throw new Error('observation failed') })
  const debug = vi.fn()
  const error = vi.fn()
  const client = new RuntimeClient({
    gatewayUrl: 'ws://gateway.test/runtime', pageId: 'page-1', execution: defaultExecution,
    runtime: { observe, execute: vi.fn(), executeBatch },
    socketFactory: () => socket,
    page: { url: observation.page.url, title: observation.page.title, viewport: { width: 1280, height: 720 } },
    logger: { debug, error },
  })
  const action = { type: 'scroll', direction: 'down', amount: 1 } as const
  client.start(); socket.open()
  socket.receive({
    ...toolRequest(),
    payload: { command: { type: 'page.execute.batch.request', payload: { actions: [action, action] } } },
  })
  await vi.waitFor(() => expect(socket.sent.filter((message) => JSON.parse(message).type === 'tool.result')).toHaveLength(1))

  expect(JSON.parse(socket.sent.at(-1)!)).toMatchObject({
    type: 'tool.result',
    requestId: 'request-1',
    payload: { result: { type: 'page.execute.batch.result', payload: { result: {
      status: 'failed',
      results: [{ status: 'uncertain', observation: null }],
      observation: null,
    } } } },
  })
  expect(observe).toHaveBeenCalledOnce()
  expect(JSON.stringify([...debug.mock.calls, ...error.mock.calls])).not.toContain('secret-value')
})

it.each([true, false])('preserves the real PageRuntime batch prefix when the second preflight throws (readback available=%p)', async (readbackAvailable) => {
  const socket = new FakeSocket()
  let dispatched = 0
  let faulted = false
  const runtime = new PageRuntime({
    getBrowserState: async () => {
      if (faulted && !readbackAvailable) throw new Error('readback unavailable')
      return { url: observation.page.url, title: observation.page.title, header: '', content: 'Form', footer: '' }
    },
    getInteractiveElements: async () => [1, 2, 3].map(index => ({
      index, tagName: 'input', accessibleName: `Field ${index}`, value: '',
    })),
    getPageMarker: async () => {
      if (dispatched === 1 && !faulted) {
        faulted = true
        throw new Error('second preflight unavailable')
      }
      return 'stable'
    },
    inputText: async () => { dispatched += 1; return { success: true, message: 'updated' } },
    clickElement: async () => ({ success: true, message: 'clicked' }),
    selectOption: async () => ({ success: true, message: 'selected' }),
    scroll: async () => ({ success: true, message: 'scrolled' }),
  })
  const initial = await runtime.observe()
  const actions = initial.elements.map(element => ({ type: 'input' as const, target: element.handle, value: 'new value' }))
  const client = new RuntimeClient({
    gatewayUrl: 'ws://gateway.test/runtime', pageId: 'page-1', execution: defaultExecution,
    runtime,
    socketFactory: () => socket,
    page: { url: observation.page.url, title: observation.page.title, viewport: { width: 1280, height: 720 } },
  })
  try {
    client.start(); socket.open()
    socket.receive({
      ...toolRequest(),
      payload: { command: { type: 'page.execute.batch.request', payload: { actions } } },
    })
    await vi.waitFor(() => expect(socket.sent.filter((message) => JSON.parse(message).type === 'tool.result')).toHaveLength(1))
    expect(JSON.parse(socket.sent.at(-1)!)).toMatchObject({
      payload: { result: { type: 'page.execute.batch.result', payload: { result: {
        status: 'partial',
        results: [{ status: 'succeeded', dispatch: 'sent' }, { status: 'uncertain', observation: null }],
        observation: readbackAvailable ? { page: { observationId: 'observation-2' } } : null,
        stoppedAt: 1,
      } } } },
    })
    expect(dispatched).toBe(1)
    expect(faulted).toBe(true)
  } finally {
    client.destroy()
  }
})

it.each([true, false])(
  'returns exactly one matching blocked batch result after user takeover (observe succeeds=%p)',
  async (observeSucceeds) => {
    const socket = new FakeSocket()
    const observe = vi.fn(() => observeSucceeds
      ? Promise.resolve(observation)
      : Promise.reject(new Error('takeover observation failed')))
    const client = new RuntimeClient({
      gatewayUrl: 'ws://gateway.test/runtime', pageId: 'page-1', execution: defaultExecution,
      runtime: {
        observe,
        execute: vi.fn(),
        invalidateForUserTakeover: () => ({ pageRevision: 2, target: { elementId: 'input-1' } }),
      },
      socketFactory: () => socket,
      page: { url: observation.page.url, title: observation.page.title, viewport: { width: 1280, height: 720 } },
    })
    client.start(); socket.open()
    socket.receive({ protocolVersion: 3, messageId: 'status-1', type: 'task.status', sessionId: 'session-1', status: 'executing' })
    expect(client.reportUserTakeover({ eventType: 'input', target: {} as EventTarget, isTrusted: true })).toBe(true)
    socket.receive({
      ...toolRequest(),
      requestId: 'batch-after-takeover',
      payload: { command: { type: 'page.execute.batch.request', payload: { actions: [
        { type: 'scroll', direction: 'down', amount: 1 },
        { type: 'scroll', direction: 'down', amount: 1 },
      ] } } },
    })
    await vi.waitFor(() => expect(socket.sent.filter((message) => JSON.parse(message).type === 'tool.result')).toHaveLength(1))

    expect(JSON.parse(socket.sent.at(-1)!)).toMatchObject({
      type: 'tool.result',
      requestId: 'batch-after-takeover',
      payload: { result: { type: 'page.execute.batch.result', payload: { result: {
        status: 'failed',
        results: observeSucceeds
          ? [{ status: 'blocked', dispatch: 'not-sent', failure: { code: 'USER_TAKEOVER' }, observation }]
          : [{ status: 'uncertain', observation: null }],
        observation: observeSucceeds ? observation : null,
        stoppedAt: 0,
      } } } },
    })
  },
)

it('reports only page facts on user takeover and never writes a session patch', () => {
  const socket = new FakeSocket()
  const invalidateForUserTakeover = vi.fn(() => ({
    pageRevision: 4,
    target: { elementId: 'opaque-input-1', name: '报销标题' },
  }))
  const client = new RuntimeClient({
    gatewayUrl: 'ws://gateway.test/runtime',
    bootstrapToken: 'token-1',
    pageId: 'page-1',
    execution: defaultExecution,
    runtime: { observe: vi.fn(), execute: vi.fn(), invalidateForUserTakeover },
    socketFactory: () => socket,
    page: { url: observation.page.url, title: observation.page.title, viewport: { width: 1280, height: 720 } },
  })

  client.start()
  socket.receive({ protocolVersion: 3, messageId: 'status-1', type: 'task.status', sessionId: 'session-1', status: 'executing' })

  expect(client.reportUserTakeover({ eventType: 'input', target: {} as EventTarget, isTrusted: false })).toBe(true)
  expect(invalidateForUserTakeover).toHaveBeenCalledOnce()
  expect(JSON.parse(socket.sent.at(-1)!)).toMatchObject({
    protocolVersion: 3,
    type: 'user.takeover',
    sessionId: 'session-1',
    pageId: 'page-1',
    pageRevision: 4,
    eventType: 'input',
    isTrusted: false,
    target: { elementId: 'opaque-input-1', name: '报销标题' },
  })
  expect(JSON.stringify(socket.sent)).not.toContain('session.patch')
  expect(JSON.stringify(socket.sent)).not.toContain('fieldCode')
})

it('keeps a paused collaboration connected when the user interacts with the host page', () => {
  const socket = new FakeSocket()
  const invalidateForUserTakeover = vi.fn(() => ({
    pageRevision: 4,
    target: { elementId: 'opaque-input-1', name: '出发地' },
  }))
  const client = new RuntimeClient({
    gatewayUrl: 'ws://gateway.test/runtime', pageId: 'page-1', execution: defaultExecution,
    runtime: { observe: vi.fn(), execute: vi.fn(), invalidateForUserTakeover },
    socketFactory: () => socket,
    page: { url: observation.page.url, title: observation.page.title, viewport: { width: 1280, height: 720 } },
  })

  client.start()
  socket.receive({ protocolVersion: 3, messageId: 'status-1', type: 'task.status', sessionId: 'session-1', status: 'paused' })

  expect(client.reportUserTakeover({ eventType: 'pointerdown', target: {} as EventTarget, isTrusted: true })).toBe(true)
  expect(invalidateForUserTakeover).not.toHaveBeenCalled()
  expect(socket.sent.map((message) => JSON.parse(message).type)).not.toContain('user.takeover')
})

it('invalidates an authorization when the user takes over while the authorization card is open', () => {
  const socket = new FakeSocket()
  const invalidateForUserTakeover = vi.fn(() => ({ pageRevision: 5, target: { elementId: 'submit-1', name: '提交' } }))
  const client = new RuntimeClient({
    gatewayUrl: 'ws://gateway.test/runtime', pageId: 'page-1', execution: defaultExecution,
    runtime: { observe: vi.fn(), execute: vi.fn(), invalidateForUserTakeover },
    socketFactory: () => socket,
    page: { url: observation.page.url, title: observation.page.title, viewport: { width: 1280, height: 720 } },
  })
  client.start()
  socket.receive({ protocolVersion: 3, messageId: 'question-1', type: 'user.question', sessionId: 'session-1', questionId: 'authorize-1', question: '是否允许执行？', options: [{ id: 'authorize', label: '允许执行一次' }, { id: 'cancel', label: '不执行' }], allowFreeText: false, purpose: 'action_authorization' })
  socket.receive({ protocolVersion: 3, messageId: 'status-1', type: 'task.status', sessionId: 'session-1', status: 'waiting_user' })

  expect(client.reportUserTakeover({ eventType: 'pointerdown', target: {} as EventTarget, isTrusted: true })).toBe(true)
  expect(invalidateForUserTakeover).toHaveBeenCalledOnce()
  expect(JSON.parse(socket.sent.at(-1)!).type).toBe('user.takeover')
})

it('pauses once but carries the merged human handoff when collaboration resumes', () => {
  const socket = new FakeSocket()
  const departure = {} as EventTarget
  const amount = {} as EventTarget
  const client = new RuntimeClient({
    gatewayUrl: 'ws://gateway.test/runtime',
    bootstrapToken: 'token-1',
    pageId: 'page-1',
    execution: defaultExecution,
    runtime: {
      observe: vi.fn(), execute: vi.fn(),
      invalidateForUserTakeover: vi.fn(() => ({ pageRevision: 4, target: { elementId: 'opaque-input-1', name: '出发地' } })),
      describeUserInteraction: (target) => target === departure
        ? { target: { name: '出发地', role: 'combobox' }, finalState: '已选择 北京' }
        : { target: { name: '金额', role: 'textbox' }, finalState: '已填写' },
    },
    socketFactory: () => socket,
    page: { url: observation.page.url, title: observation.page.title, viewport: { width: 1280, height: 720 } },
  })

  client.start()
  socket.receive({ protocolVersion: 3, messageId: 'status-1', type: 'task.status', sessionId: 'session-1', status: 'executing' })
  expect(client.reportUserTakeover({ eventType: 'pointerdown', target: departure, isTrusted: true })).toBe(true)
  expect(client.reportUserTakeover({ eventType: 'change', target: departure, isTrusted: true })).toBe(true)
  expect(client.reportUserTakeover({ eventType: 'input', target: amount, isTrusted: true })).toBe(true)

  expect(socket.sent.map((message) => JSON.parse(message).type).filter((type) => type === 'user.takeover')).toHaveLength(1)
  expect(client.resume()).toBe(true)
  expect(JSON.parse(socket.sent.at(-1)!)).toMatchObject({
    type: 'task.resume',
    sessionId: 'session-1',
    handoff: {
      entries: [
        { eventType: 'change', target: { name: '出发地', role: 'combobox' }, finalState: '已选择 北京' },
        { eventType: 'input', target: { name: '金额', role: 'textbox' }, finalState: '已填写' },
      ],
    },
  })
})

it('resumes an AgentCore waiting-user task without requiring a user takeover', () => {
  const socket = new FakeSocket()
  const client = new RuntimeClient({
    gatewayUrl: 'ws://gateway.test/runtime',
    pageId: 'page-1',
    execution: defaultExecution,
    runtime: { observe: vi.fn(), execute: vi.fn() },
    socketFactory: () => socket,
    page: { url: observation.page.url, title: observation.page.title, viewport: { width: 1280, height: 720 } },
  })

  client.start()
  socket.open()
  socket.receive({ protocolVersion: 3, messageId: 'waiting-1', type: 'task.status', sessionId: 'session-1', status: 'waiting_user' })

  expect(client.resume('Change Amount to 25')).toBe(true)
  expect(JSON.parse(socket.sent.at(-1)!)).toMatchObject({
    protocolVersion: 3,
    type: 'task.resume',
    amendment: 'Change Amount to 25',
    sessionId: 'session-1',
  })
})

it('re-enables page execution after the Core resumes a user-taken-over task', async () => {
  const socket = new FakeSocket()
  const execute = vi.fn(async () => ({
    status: 'succeeded' as const, message: 'Action completed', dispatch: 'sent' as const,
    effect: 'not-applicable' as const, evidence: [{ kind: 'event-dispatched' as const }], observation,
  }))
  const client = new RuntimeClient({
    gatewayUrl: 'ws://gateway.test/runtime', pageId: 'page-1', execution: defaultExecution,
    runtime: {
      observe: vi.fn(async () => observation), execute,
      invalidateForUserTakeover: () => ({ pageRevision: 4, target: { elementId: 'opaque-input-1' } }),
    },
    socketFactory: () => socket,
    page: { url: observation.page.url, title: observation.page.title, viewport: { width: 1280, height: 720 } },
  })

  client.start()
  socket.open()
  socket.receive({ protocolVersion: 3, messageId: 'status-1', type: 'task.status', sessionId: 'session-1', status: 'executing' })
  client.reportUserTakeover({ eventType: 'input', target: {} as EventTarget, isTrusted: true })
  socket.receive({ protocolVersion: 3, messageId: 'resumed-1', type: 'task.resumed' })
  socket.receive({
    ...toolRequest(), requestId: 'execute-after-resume',
    payload: { command: { type: 'page.execute.request', payload: { action: { type: 'scroll', direction: 'down', amount: 1 } } } },
  })

  await vi.waitFor(() => expect(execute).toHaveBeenCalledOnce())
})

it('does not execute old actions before or after the required recovery observation', async () => {
  const socket = new FakeSocket()
  const observe = vi.fn(async () => observation)
  const execute = vi.fn(async () => ({ status: 'uncertain' as const, message: 'must not execute', observation: null }))
  const client = new RuntimeClient({
    gatewayUrl: 'ws://gateway.test/runtime',
    bootstrapToken: 'token-1',
    pageId: 'page-1',
    execution: defaultExecution,
    runtime: {
      observe,
      execute,
      invalidateForUserTakeover: () => ({ pageRevision: 4, target: { elementId: 'opaque-input-1' } }),
    },
    socketFactory: () => socket,
    page: { url: observation.page.url, title: observation.page.title, viewport: { width: 1280, height: 720 } },
  })

  client.start()
  socket.open()
  socket.receive({ protocolVersion: 3, messageId: 'status-1', type: 'task.status', sessionId: 'session-1', status: 'executing' })
  client.reportUserTakeover({ eventType: 'input', target: {} as EventTarget, isTrusted: true })
  expect(client.resume()).toBe(true)

  const executeRequest = {
    ...toolRequest(),
    payload: { command: { type: 'page.execute.request', payload: { action: { type: 'scroll', direction: 'down', amount: 1 } } } },
  }
  socket.receive(executeRequest)
  socket.receive({ ...toolRequest(), requestId: 'recovery-observe' })
  await vi.waitFor(() => expect(observe).toHaveBeenCalledTimes(2))
  socket.receive({ ...executeRequest, requestId: 'old-execute-after-observe' })
  await vi.waitFor(() => expect(observe).toHaveBeenCalledTimes(3))

  expect(execute).not.toHaveBeenCalled()
  expect(socket.sent.map((message) => JSON.parse(message).type)).toContain('task.resume')
})

it('returns a blocked USER_TAKEOVER fact for execution requested after takeover', async () => {
  const socket = new FakeSocket()
  const observe = vi.fn(async () => observation)
  const execute = vi.fn()
  const client = new RuntimeClient({
    gatewayUrl: 'ws://gateway.test/runtime',
    bootstrapToken: 'token-1',
    pageId: 'page-1',
    execution: defaultExecution,
    runtime: {
      observe,
      execute,
      invalidateForUserTakeover: () => ({ pageRevision: 4, target: { elementId: 'opaque-input-1' } }),
    },
    socketFactory: () => socket,
    page: { url: observation.page.url, title: observation.page.title, viewport: { width: 1280, height: 720 } },
  })

  client.start()
  socket.open()
  socket.receive({ protocolVersion: 3, messageId: 'status-1', type: 'task.status', sessionId: 'session-1', status: 'executing' })
  client.reportUserTakeover({ eventType: 'input', target: {} as EventTarget, isTrusted: true })
  socket.receive({
    ...toolRequest(),
    requestId: 'execute-after-takeover',
    payload: { command: { type: 'page.execute.request', payload: { action: { type: 'scroll', direction: 'down', amount: 1 } } } },
  })

  await vi.waitFor(() => expect(socket.sent.map((message) => JSON.parse(message)).find((message) =>
    message.type === 'tool.result' && message.requestId === 'execute-after-takeover')).toMatchObject({
    payload: { result: { payload: { result: {
      status: 'blocked', dispatch: 'not-sent', effect: 'not-applicable',
      failure: { code: 'USER_TAKEOVER' }, evidence: [{ kind: 'user-takeover' }], observation,
    } } } },
  }))
  expect(execute).not.toHaveBeenCalled()
  expect(observe).toHaveBeenCalledOnce()
})

it('closes the socket when destroyed', () => {
  const socket = new FakeSocket()
  const client = new RuntimeClient({
    gatewayUrl: 'ws://gateway.test/runtime',
    bootstrapToken: 'token-1',
    pageId: 'page-1',
    execution: defaultExecution,
    runtime: { observe: vi.fn(), execute: vi.fn() },
    socketFactory: () => socket,
    page: { url: observation.page.url, title: observation.page.title, viewport: { width: 1280, height: 720 } },
  })

  client.start()
  client.destroy()

  expect(socket.closed).toBe(true)
})

it('requires a deliberate start to register again after close, error, or send failure', () => {
  const closed = new FakeSocket()
  const errored = new FakeSocket()
  const recovered = new FakeSocket()
  const failedSend = new FakeSocket()
  failedSend.send = () => { throw new Error('socket closed') }
  const afterSendFailure = new FakeSocket()
  const sockets = [closed, errored, recovered, failedSend, afterSendFailure]
  const socketFactory = vi.fn(() => sockets.shift()!)
  const client = new RuntimeClient({
    gatewayUrl: 'ws://gateway.test/runtime',
    bootstrapToken: 'token-1',
    pageId: 'page-1',
    execution: defaultExecution,
    runtime: { observe: vi.fn(), execute: vi.fn() },
    socketFactory,
    page: { url: observation.page.url, title: observation.page.title, viewport: { width: 1280, height: 720 } },
  })

  client.start()
  closed.open()
  closed.emitClose()
  client.start()
  errored.open()
  errored.emitError()
  client.start()
  recovered.open()
  client.destroy()

  const sendFailureClient = new RuntimeClient({
    gatewayUrl: 'ws://gateway.test/runtime',
    bootstrapToken: 'token-1',
    pageId: 'page-1',
    execution: defaultExecution,
    runtime: { observe: vi.fn(), execute: vi.fn() },
    socketFactory,
    page: { url: observation.page.url, title: observation.page.title, viewport: { width: 1280, height: 720 } },
  })
  sendFailureClient.start()
  expect(() => failedSend.open()).not.toThrow()
  sendFailureClient.start()
  afterSendFailure.open()

  expect(socketFactory).toHaveBeenCalledTimes(5)
  expect(recovered.sent.map((message) => JSON.parse(message).type)).toEqual(['sdk.hello', 'page.register'])
  expect(afterSendFailure.sent.map((message) => JSON.parse(message).type)).toEqual(['sdk.hello', 'page.register'])
})

it('removes its own start entry when the IIFE runtime is destroyed', () => {
  const shadowRoot = { append: vi.fn() }
  const root = {
    remove: vi.fn(),
    dataset: {},
    attachShadow: vi.fn(() => shadowRoot),
  }
  const document = {
    body: { append: vi.fn() },
    defaultView: { matchMedia: vi.fn(() => ({ matches: true })) },
    createElement: vi.fn((tagName: string) => tagName === 'div' ? root : ({
      dataset: {}, style: {}, setAttribute: vi.fn(), append: vi.fn(), replaceChildren: vi.fn(), remove: vi.fn(), addEventListener: vi.fn(), textContent: '', type: '', value: '', checked: false,
    })),
  } as unknown as Document
  Object.assign(shadowRoot, { ownerDocument: document })

  const runtime = init({
    gatewayUrl: 'ws://gateway.test/runtime',
    bootstrapToken: 'token-1',
  }, document)
  runtime.destroy()

  expect(document.body.append).toHaveBeenCalledWith(root)
  expect(root.remove).toHaveBeenCalledOnce()
})

it('mounts the collaboration entry inside the existing SDK ShadowRoot', () => {
  const shadowRoot = { append: vi.fn() }
  const root = { remove: vi.fn(), dataset: {}, attachShadow: vi.fn(() => shadowRoot) }
  const document = {
    body: { append: vi.fn() },
    defaultView: { matchMedia: vi.fn(() => ({ matches: true })) },
    createElement: vi.fn((tagName: string) => tagName === 'div'
      ? root
      : { dataset: {}, style: {}, setAttribute: vi.fn(), append: vi.fn(), replaceChildren: vi.fn(), remove: vi.fn(), addEventListener: vi.fn(), textContent: '', type: '', value: '', checked: false }),
  } as unknown as Document
  Object.assign(shadowRoot, { ownerDocument: document })

  init({ gatewayUrl: 'ws://gateway.test/runtime', bootstrapToken: 'token-1' }, document)

  expect(root.attachShadow).toHaveBeenCalledWith({ mode: 'open' })
  expect(shadowRoot.append).toHaveBeenCalledWith(expect.objectContaining({
    dataset: expect.objectContaining({ maycurAiLauncher: 'true' }),
  }))
  expect(document.body.append).toHaveBeenCalledWith(root)
})

it('reuses the active runtime for repeated bookmark initialization and releases it on destroy', () => {
  const shadowRoot = { append: vi.fn() }
  const roots = [
    { remove: vi.fn(), dataset: {}, attachShadow: vi.fn(() => shadowRoot) },
    { remove: vi.fn(), dataset: {}, attachShadow: vi.fn(() => shadowRoot) },
  ]
  const document = {
    body: { append: vi.fn() },
    defaultView: { matchMedia: vi.fn(() => ({ matches: true })) },
    createElement: vi.fn((tagName: string) => tagName === 'div'
      ? roots.shift()!
      : { dataset: {}, style: {}, setAttribute: vi.fn(), append: vi.fn(), replaceChildren: vi.fn(), remove: vi.fn(), addEventListener: vi.fn(), textContent: '', type: '', value: '', checked: false }),
  } as unknown as Document
  Object.assign(shadowRoot, { ownerDocument: document })

  const first = init({ gatewayUrl: 'ws://gateway.test/runtime' }, document)
  const repeated = init({ gatewayUrl: 'ws://gateway.test/runtime' }, document)

  expect(repeated).toBe(first)
  expect(document.body.append).toHaveBeenCalledTimes(1)
  first.destroy()
  const later = init({ gatewayUrl: 'ws://gateway.test/runtime' }, document)
  expect(later).not.toBe(first)
  expect(document.body.append).toHaveBeenCalledTimes(2)
  later.destroy()
})

it('accepts but does not load a platform adapter in M2a', () => {
  const adapter = { load: vi.fn(async () => ({ platform: 'maycur' })) }
  const config: RuntimeInit = {
    gatewayUrl: 'ws://gateway.test/runtime',
    bootstrapToken: 'token-1',
    platformAdapter: adapter,
  }

  const document = {
    body: { append: vi.fn() },
    defaultView: { matchMedia: vi.fn(() => ({ matches: true })) },
    createElement: vi.fn(),
  } as unknown as Document
  const shadowRoot = { append: vi.fn(), ownerDocument: document }
  ;(document.createElement as unknown as ReturnType<typeof vi.fn>).mockImplementation((tagName: string) => tagName === 'div' ? ({
    remove: vi.fn(), dataset: {}, attachShadow: vi.fn(() => shadowRoot),
  }) : ({ dataset: {}, style: {}, setAttribute: vi.fn(), append: vi.fn(), replaceChildren: vi.fn(), remove: vi.fn(), textContent: '', type: '', value: '', checked: false, addEventListener: vi.fn() }))
  init(config, document).destroy()

  expect(adapter.load).not.toHaveBeenCalled()
})

it('uses the injected document for IIFE observation and actions', async () => {
  class BrowserSocket {
    static current: BrowserSocket | undefined
    readonly sent: string[] = []
    onopen: ((event: Event) => unknown) | null = null
    onmessage: ((event: MessageEvent<string>) => unknown) | null = null

    constructor() {
      BrowserSocket.current = this
      queueMicrotask(() => this.onopen?.({} as Event))
    }

    send(message: string) {
      this.sent.push(message)
    }

    close() {}

    receive(message: unknown) {
      this.onmessage?.({ data: JSON.stringify(message) } as MessageEvent<string>)
    }
  }

  const targetAction = {
    tagName: 'BUTTON',
    textContent: '目标操作',
    isConnected: true,
    scrollIntoView: vi.fn(),
    dispatchEvent: vi.fn(() => true),
    getAttribute: (name: string) => name === 'aria-label' ? '目标操作' : null,
    closest: () => null,
    click: vi.fn(),
  }
  const startHandlers: Array<() => void> = []
  const sdkShadowRoot = { append: vi.fn() }
  const sdkRoot = { remove: vi.fn(), dataset: {}, attachShadow: vi.fn(() => sdkShadowRoot) }
  const queryableElements: Array<Record<string, unknown>> = []
  const targetDocument = {
    title: '目标页面',
    location: { href: 'https://target.test/' },
    defaultView: { location: { href: 'https://target.test/' }, innerWidth: 1280, innerHeight: 720, matchMedia: vi.fn(() => ({ matches: true })), setTimeout, MouseEvent: Event },
    body: { append: vi.fn() },
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    createElement: vi.fn((tagName: string) => tagName === 'div' ? sdkRoot : ({
      dataset: {}, style: {}, setAttribute: vi.fn(), append: vi.fn(), replaceChildren: vi.fn(), remove: vi.fn(), textContent: '', type: '', value: tagName === 'textarea' ? defaultExecution.formSession : '', checked: false,
      querySelector: vi.fn(() => null),
      addEventListener: vi.fn((type: string, handler: () => void) => {
        if (tagName === 'button' && type === 'click') startHandlers.push(handler)
      }),
    })),
    querySelectorAll: vi.fn(() => [targetAction]),
  } as unknown as Document
  Object.assign(targetAction, { ownerDocument: targetDocument })
  installLayoutFixture(targetDocument, targetAction as unknown as HTMLElement)
  Object.assign(sdkShadowRoot, { ownerDocument: targetDocument })
  const globalDocument = { querySelectorAll: vi.fn(() => []) } as unknown as Document
  vi.stubGlobal('window', { document: globalDocument })
  vi.stubGlobal('document', globalDocument)
  vi.stubGlobal('WebSocket', BrowserSocket)

  try {
    const runtime = init({
      gatewayUrl: 'ws://gateway.test/runtime',
      bootstrapToken: 'token-1',
      defaults: { formSession: defaultExecution.formSession },
    }, targetDocument)
    startHandlers[0]!()
    startHandlers.at(-1)!()
    await vi.waitFor(() => expect(BrowserSocket.current?.sent).toHaveLength(2))
    const socket = BrowserSocket.current!
    const pageId = JSON.parse(socket.sent[1]!).pageId
    socket.receive({ protocolVersion: 3, messageId: 'registered-1', type: 'page.registered', pageId })
    socket.receive(toolRequest(pageId))
    await vi.waitFor(() => expect(socket.sent).toHaveLength(3))
    const observed = JSON.parse(socket.sent[2]!)
    const handle = observed.payload.result.payload.result.observation.elements[0].handle

    socket.receive({
      ...toolRequest(pageId),
      requestId: 'request-2',
      payload: { command: { type: 'page.execute.request', payload: { action: { type: 'click', target: handle } } } },
    })
    await vi.waitFor(() => expect(socket.sent).toHaveLength(4))
    expect(JSON.parse(socket.sent[3]!)).toMatchObject({ payload: { result: { payload: { result: { status: 'succeeded' } } } } })
    expect(targetAction.click).toHaveBeenCalledOnce()

    expect(observed.payload.result.payload.result.observation.elements).toEqual([
      expect.objectContaining({ accessibleName: '目标操作' }),
    ])
    expect(sdkRoot.attachShadow).toHaveBeenCalledWith({ mode: 'open' })
    expect(sdkShadowRoot.append).toHaveBeenCalledWith(expect.objectContaining({
      dataset: expect.objectContaining({ maycurAiLauncher: 'true' }),
    }))
    expect(globalDocument.querySelectorAll).not.toHaveBeenCalled()
    runtime.destroy()
    expect(targetDocument.removeEventListener).toHaveBeenCalledWith('input', expect.any(Function), true)
    expect(targetDocument.removeEventListener).toHaveBeenCalledWith('change', expect.any(Function), true)
  } finally {
    vi.unstubAllGlobals()
  }
})

it('does not infer authorization from a form button default submit type', async () => {
  const form = {}
  const button = {
    tagName: 'BUTTON',
    textContent: '',
    isConnected: true,
    type: 'submit',
    getAttribute: () => null,
    closest: (selector: string) => selector === 'form' ? form : null,
    click: vi.fn(),
  }
  const document = {
    title: 'Target',
    location: { href: 'https://target.test/' },
    defaultView: { location: { href: 'https://target.test/' }, innerHeight: 720 },
    querySelectorAll: vi.fn(() => [button]),
  } as unknown as Document
  Object.assign(button, { ownerDocument: document })
  installLayoutFixture(document, button as unknown as HTMLElement)
  vi.stubGlobal('window', { document })

  try {
    const runtime = await createPageRuntime(document)
    const observation = await runtime.observe()
    await expect(runtime.execute({ type: 'click', target: observation.elements[0]!.handle }))
      .resolves.toMatchObject({ status: 'succeeded', dispatch: 'sent' })
    expect(button.click).toHaveBeenCalledOnce()
  } finally {
    vi.unstubAllGlobals()
  }
})

it('does not infer authorization from a typeless button associated with an external form', async () => {
  const form = {}
  const button = {
    tagName: 'BUTTON',
    textContent: '',
    isConnected: true,
    form,
    type: 'submit',
    getAttribute: () => null,
    closest: () => null,
    click: vi.fn(),
  }
  const document = {
    title: 'Target',
    location: { href: 'https://target.test/' },
    defaultView: { location: { href: 'https://target.test/' }, innerHeight: 720 },
    querySelectorAll: vi.fn(() => [button]),
  } as unknown as Document
  Object.assign(button, { ownerDocument: document })
  installLayoutFixture(document, button as unknown as HTMLElement)
  vi.stubGlobal('window', { document })

  try {
    const runtime = await createPageRuntime(document)
    const observation = await runtime.observe()
    await expect(runtime.execute({ type: 'click', target: observation.elements[0]!.handle }))
      .resolves.toMatchObject({ status: 'succeeded', dispatch: 'sent' })
    expect(button.click).toHaveBeenCalledOnce()
  } finally {
    vi.unstubAllGlobals()
  }
})

it('keeps resolved form-button types as observation facts without turning them into authorization policy', async () => {
  for (const rawType of ['', 'not-a-button-type']) {
    const form = {}
    const button = {
      tagName: 'BUTTON',
      textContent: '',
      isConnected: true,
      form,
      type: 'submit',
      getAttribute: (name: string) => name === 'type' ? rawType : null,
      closest: () => null,
      click: vi.fn(),
    }
    const document = {
      title: 'Target',
      location: { href: 'https://target.test/' },
      defaultView: { location: { href: 'https://target.test/' }, innerHeight: 720 },
      querySelectorAll: vi.fn(() => [button]),
    } as unknown as Document
    Object.assign(button, { ownerDocument: document })
    installLayoutFixture(document, button as unknown as HTMLElement)
    vi.stubGlobal('window', { document })

    try {
      const runtime = await createPageRuntime(document)
      const observation = await runtime.observe()
      await expect(runtime.execute({ type: 'click', target: observation.elements[0]!.handle }))
        .resolves.toMatchObject({ status: 'succeeded', dispatch: 'sent' })
      expect(button.click).toHaveBeenCalledOnce()
    } finally {
      vi.unstubAllGlobals()
    }
  }
})

it('emits diagnostic.dom_snapshot only when captureDomSnapshot is explicitly enabled and deduplicates unchanged frames', async () => {
  const makeFakeEl = (tag: string, attrs: Record<string, string> = {}, children: unknown[] = []) => ({
    nodeType: 1,
    tagName: tag.toUpperCase(),
    id: attrs.id ?? '',
    className: attrs.class ?? '',
    attributes: Object.entries(attrs).map(([name, value]) => ({ name, value })),
    children,
    childNodes: children,
    firstElementChild: children[0] ?? null,
    hasAttribute: (name: string) => Object.keys(attrs).some((key) => key.toLowerCase() === name.toLowerCase()),
    getAttribute: (name: string) => Object.entries(attrs).find(([key]) => key.toLowerCase() === name.toLowerCase())?.[1] ?? null,
  })
  const inputEl = makeFakeEl('input', { id: 'city', type: 'text', placeholder: '出发城市' })
  const body = makeFakeEl('body', {}, [makeFakeEl('div', { id: 'ng-app' }, [inputEl])])
  const fakeDoc = {
    body,
    documentElement: body,
    location: { pathname: '/ng/travel', hash: '#/create' },
    defaultView: {
      location: { pathname: '/ng/travel', hash: '#/create' },
      getComputedStyle: () => ({ display: 'block', visibility: 'visible' }),
    },
  } as unknown as Document

  const runWithCapture = async (captureDomSnapshot: boolean) => {
    const socket = new FakeSocket()
    const client = new RuntimeClient({
      gatewayUrl: 'ws://gateway.test/runtime',
      pageId: 'page-1',
      execution: defaultExecution,
      runtime: {
        observe: vi.fn(async () => observation),
        execute: vi.fn(),
        getObservedElementIds: () => new Map([[inputEl as unknown as Element, 'el-3']]),
      },
      socketFactory: () => socket,
      page: { url: observation.page.url, title: observation.page.title, viewport: { width: 1280, height: 720 } },
      captureDomSnapshot,
      document: fakeDoc,
    })
    client.start()
    socket.open()
    socket.receive(toolRequest())
    socket.receive({ ...toolRequest(), messageId: 'msg-obs-2', requestId: 'request-2' })
    await vi.waitFor(() => expect(socket.sent.filter((m) => JSON.parse(m).type === 'tool.result')).toHaveLength(2))
    return socket.sent.map((m) => JSON.parse(m)).filter((m) => m.type === 'diagnostic.dom_snapshot')
  }

  expect(await runWithCapture(false)).toHaveLength(0)

  const snapshots = await runWithCapture(true)
  expect(snapshots).toHaveLength(1)
  expect(snapshots[0]).toMatchObject({
    type: 'diagnostic.dom_snapshot',
    sessionId: 'session-1',
    pageId: 'page-1',
    pageRevision: observation.page.pageRevision,
    triggerReason: 'initial',
    route: { pathname: '/ng/travel', hash: '#/create' },
  })
  expect(snapshots[0].skeleton).toContain('obs="el-3"')
  expect(snapshots[0].skeleton).toContain('id="ng-app"')
})
