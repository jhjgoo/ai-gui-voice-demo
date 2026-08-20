import { afterEach, expect, it } from 'vitest'
import type { AddressInfo } from 'node:net'
import type { Server } from 'node:http'
import { FakeToolCallingModel } from 'langchain'
import { createAgentServer, type AgentServerOptions } from '../src/server/server.js'
import type { FormSession, PageObservation, ToolMessage } from '../src/shared/protocol.js'

const session: FormSession = {
  sessionId: 'demo-expense-001',
  revision: 1,
  form: { platform: 'maycur-demo', formType: 'expense', schemaVersion: '1.0' },
  fields: [
    { fieldCode: 'expense_title', value: '上海客户交流差旅报销', assurance: 'verified' },
    { fieldCode: 'legal_entity', value: '每刻科技', assurance: 'verified' },
    { fieldCode: 'expense_department', value: '华东销售部', assurance: 'verified' },
    { fieldCode: 'project', value: '客户 A 交付项目', assurance: 'verified' },
    { fieldCode: 'currency', value: '人民币', assurance: 'verified' },
  ],
  subforms: [{
    subformCode: 'expense_details',
    rows: [
      { rowId: 'traffic-001', fields: [
        { fieldCode: 'expense_type', value: '交通费', assurance: 'verified' },
        { fieldCode: 'expense_date', value: '2026-08-12', assurance: 'verified' },
        { fieldCode: 'amount', value: 268, assurance: 'verified' },
        { fieldCode: 'description', value: '高铁票', assurance: 'verified' },
      ] },
      { rowId: 'meal-001', fields: [
        { fieldCode: 'expense_type', value: '餐饮费', assurance: 'verified' },
        { fieldCode: 'expense_date', value: '2026-08-13', assurance: 'verified' },
        { fieldCode: 'amount', value: 186, assurance: 'verified' },
        { fieldCode: 'description', value: '客户工作餐', assurance: 'verified' },
      ] },
    ],
  }],
  status: 'confirmed',
}

const observation = (): PageObservation => ({
  page: {
    runtimeId: 'runtime-1', documentId: 'document-1', observationId: 'observation-1',
    pageRevision: 1, url: 'http://127.0.0.1:5173/', title: '费用报销单',
  },
  state: 'ready', content: '费用报销单', validationErrors: [],
  elements: [
    '报销标题', '法人实体', '费用承担部门', '项目', '币种', '添加费用明细',
    '类型', '日期', '金额', '说明', '保存明细', '提交报销单',
  ].map((name, index) => ({
    handle: {
      documentId: 'document-1', observationId: 'observation-1', pageRevision: 1,
      elementId: `element-${index}`,
    },
    name,
  })),
})

const servers: Server[] = []

afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => new Promise<void>((resolve) => server.close(() => resolve()))))
})

const start = async (options: AgentServerOptions = { mode: 'scripted', toolTimeoutMs: 1_000 }) => {
  const server = createAgentServer(options)
  servers.push(server)
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address() as AddressInfo
  return `http://127.0.0.1:${port}`
}

const resultFor = (request: ToolMessage): ToolMessage => {
  if (request.type === 'page.observe.request') {
    return {
      protocolVersion: 1, sessionId: request.sessionId, requestId: request.requestId,
      type: 'page.observe.result', payload: { result: { status: 'succeeded', observation: observation() } },
    }
  }
  if (request.type === 'page.execute.request') {
    const submit = request.payload.action.type === 'click'
      && request.payload.action.target.elementId === 'element-11'
    return {
      protocolVersion: 1, sessionId: request.sessionId, requestId: request.requestId,
      type: 'page.execute.result',
      payload: { result: submit
        ? { status: 'blocked', message: '提交必须由用户完成', observation: observation() }
        : { status: 'succeeded', message: '已完成', observation: observation() } },
    }
  }
  throw new Error('Only tool requests are expected from AgentCore')
}

const waitFor = async (predicate: () => boolean, timeoutMs = 1_000) => {
  const deadline = Date.now() + timeoutMs
  while (!predicate()) {
    if (Date.now() > deadline) throw new Error('Timed out waiting for SSE event')
    await new Promise((resolve) => setTimeout(resolve, 5))
  }
}

const streamEvents = (response: Response) => {
  const events: Array<{ type: string; message?: ToolMessage; [key: string]: unknown }> = []
  const done = (async () => {
    const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader()
    let buffer = ''
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      buffer += value
      const chunks = buffer.split('\n\n')
      buffer = chunks.pop() ?? ''
      for (const chunk of chunks) {
        events.push(JSON.parse(chunk.slice('data: '.length)))
      }
    }
  })()
  return { events, done }
}

const postResult = (baseUrl: string, message: ToolMessage) => fetch(
  `${baseUrl}/api/sessions/${session.sessionId}/tool-results`,
  {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(resultFor(message)),
  },
)

it('streams exactly one pending page request at a time and stops after blocked submission', async () => {
  const baseUrl = await start()
  const response = await fetch(`${baseUrl}/api/sessions/${session.sessionId}/runs`, {
    method: 'POST', headers: { 'content-type': 'application/json', origin: 'http://127.0.0.1:5173' }, body: JSON.stringify(session),
  })
  expect(response.status).toBe(200)
  expect(response.headers.get('access-control-allow-origin')).toBe('http://127.0.0.1:5173')
  expect(response.body).not.toBeNull()

  const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader()
  const events: Array<{ type: string; message?: ToolMessage }> = []
  let buffer = ''
  let inFlight = false
  let submitRequests = 0

  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += value
    const chunks = buffer.split('\n\n')
    buffer = chunks.pop() ?? ''
    for (const chunk of chunks) {
      const event = JSON.parse(chunk.slice('data: '.length)) as { type: string; message?: ToolMessage }
      events.push(event)
      if (event.type !== 'tool.request') continue

      expect(inFlight).toBe(false)
      inFlight = true
      expect(event.message).toBeDefined()
      if (event.message!.type === 'page.execute.request' && event.message!.payload.action.type === 'click'
        && event.message!.payload.action.target.elementId === 'element-11') submitRequests += 1

      const posted = await fetch(`${baseUrl}/api/sessions/${session.sessionId}/tool-results`, {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(resultFor(event.message!)),
      })
      expect(posted.status).toBe(204)
      inFlight = false
    }
  }

  expect(events[0]?.type).toBe('task.started')
  expect(events.at(-1)?.type).toBe('task.ready_for_submit')
  expect(events.filter((event) => event.type === 'tool.request')).toHaveLength(19)
  expect(events.filter((event) => event.type === 'tool.result')).toHaveLength(19)
  expect(submitRequests).toBe(1)
})

it('rejects invalid run bodies and unmatched tool results', async () => {
  const baseUrl = await start()
  const invalid = await fetch(`${baseUrl}/api/sessions/${session.sessionId}/runs`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}',
  })
  expect(invalid.status).toBe(400)

  const unknown = await fetch(`${baseUrl}/api/sessions/${session.sessionId}/tool-results`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      protocolVersion: 1, sessionId: session.sessionId, requestId: 'not-active',
      type: 'page.observe.result', payload: { result: { status: 'succeeded', observation: observation() } },
    }),
  })
  expect(unknown.status).toBe(409)
})

it('ends the LangChain run after an uncertain action instead of issuing another page request', async () => {
  const baseUrl = await start({
    mode: 'model',
    model: new FakeToolCallingModel({ toolCalls: [
      [{ name: 'observe_page', args: {}, id: 'observe-1' }],
      [{ name: 'execute_page_action', args: {
        action: { type: 'click', target: observation().elements[0]!.handle },
      }, id: 'execute-1' }],
      [],
    ] }),
    toolTimeoutMs: 1_000,
  })
  const response = await fetch(`${baseUrl}/api/sessions/${session.sessionId}/runs`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(session),
  })
  const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader()
  const events: Array<{ type: string; message?: ToolMessage }> = []
  let buffer = ''

  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += value
    const chunks = buffer.split('\n\n')
    buffer = chunks.pop() ?? ''
    for (const chunk of chunks) {
      const event = JSON.parse(chunk.slice('data: '.length)) as { type: string; message?: ToolMessage }
      events.push(event)
      if (event.type !== 'tool.request') continue
      const message = event.message!
      const uncertain = message.type === 'page.execute.request'
      const result = uncertain
        ? {
          protocolVersion: 1, sessionId: message.sessionId, requestId: message.requestId,
          type: 'page.execute.result' as const,
          payload: { result: { status: 'uncertain' as const, message: '页面状态不确定', observation: null } },
        }
        : resultFor(message)
      const posted = await fetch(`${baseUrl}/api/sessions/${session.sessionId}/tool-results`, {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(result),
      })
      expect(posted.status).toBe(204)
    }
  }

  expect(events.filter((event) => event.type === 'tool.request')).toHaveLength(2)
  expect(events.at(-1)).toMatchObject({ type: 'task.failed', message: '页面状态不确定' })
})

it('serializes parallel LangChain page tools until the preceding tool result arrives', async () => {
  const baseUrl = await start({
    mode: 'model',
    model: new FakeToolCallingModel({ toolCalls: [
      [
        { name: 'execute_page_action', args: {
          action: { type: 'click', target: observation().elements[0]!.handle },
        }, id: 'parallel-1' },
        { name: 'execute_page_action', args: {
          action: { type: 'click', target: observation().elements[1]!.handle },
        }, id: 'parallel-2' },
      ],
      [],
    ] }),
    toolTimeoutMs: 1_000,
  })
  const response = await fetch(`${baseUrl}/api/sessions/${session.sessionId}/runs`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(session),
  })
  const { events, done } = streamEvents(response)

  await waitFor(() => events.filter((event) => event.type === 'tool.request').length === 1)
  expect(events.filter((event) => event.type === 'tool.request')).toHaveLength(1)
  const first = events.find((event) => event.type === 'tool.request')!.message!
  expect((await postResult(baseUrl, first)).status).toBe(204)

  await waitFor(() => events.filter((event) => event.type === 'tool.request').length === 2)
  const requests = events.filter((event) => event.type === 'tool.request')
  expect(requests).toHaveLength(2)
  expect((await postResult(baseUrl, requests[1]!.message!)).status).toBe(204)

  await done
  expect(events.at(-1)?.type).toBe('task.ready_for_submit')
})

it('re-observes after a stale LangChain action before completing the run', async () => {
  const baseUrl = await start({
    mode: 'model',
    model: new FakeToolCallingModel({ toolCalls: [
      [{ name: 'execute_page_action', args: {
        action: { type: 'click', target: observation().elements[0]!.handle },
      }, id: 'stale-1' }],
      [],
    ] }),
    toolTimeoutMs: 1_000,
  })
  const response = await fetch(`${baseUrl}/api/sessions/${session.sessionId}/runs`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(session),
  })
  const { events, done } = streamEvents(response)

  await waitFor(() => events.some((event) => event.type === 'tool.request'))
  const action = events.find((event) => event.type === 'tool.request')!.message!
  expect(action.type).toBe('page.execute.request')
  const stale = {
    protocolVersion: 1,
    sessionId: action.sessionId,
    requestId: action.requestId,
    type: 'page.execute.result' as const,
    payload: { result: { status: 'stale' as const, message: '页面已变化', observation: observation() } },
  }
  const posted = await fetch(`${baseUrl}/api/sessions/${session.sessionId}/tool-results`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(stale),
  })
  expect(posted.status).toBe(204)

  await waitFor(() => events.filter((event) => event.type === 'tool.request').length === 2)
  const reobserve = events.filter((event) => event.type === 'tool.request')[1]!.message!
  expect(reobserve.type).toBe('page.observe.request')
  expect((await postResult(baseUrl, reobserve)).status).toBe(204)
  await done
  expect(events.at(-1)?.type).toBe('task.ready_for_submit')
})

it('emits a terminal failure when a page tool times out', async () => {
  const baseUrl = await start({
    mode: 'model',
    model: new FakeToolCallingModel({ toolCalls: [[{ name: 'observe_page', args: {}, id: 'timeout-1' }]] }),
    toolTimeoutMs: 10,
  })
  const response = await fetch(`${baseUrl}/api/sessions/${session.sessionId}/runs`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(session),
  })
  const { events, done } = streamEvents(response)

  await done
  expect(events.at(-1)).toMatchObject({ type: 'task.failed', message: 'Tool request timed out' })
})

it('emits a terminal failure before issuing page tool request beyond the step limit', async () => {
  const maxSteps = 2
  const baseUrl = await start({
    mode: 'model',
    model: new FakeToolCallingModel({ toolCalls: Array.from({ length: maxSteps + 1 }, (_, index) => [{
      name: 'observe_page', args: {}, id: `step-${index}`,
    }]) }),
    toolTimeoutMs: 1_000,
    maxSteps,
  })
  const response = await fetch(`${baseUrl}/api/sessions/${session.sessionId}/runs`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(session),
  })
  const { events, done } = streamEvents(response)

  for (let completed = 0; completed < maxSteps; completed += 1) {
    await waitFor(() => events.filter((event) => event.type === 'tool.request').length > completed)
    const request = events.filter((event) => event.type === 'tool.request')[completed]!.message!
    expect((await postResult(baseUrl, request)).status).toBe(204)
  }
  await done

  expect(events.filter((event) => event.type === 'tool.request')).toHaveLength(maxSteps)
  expect(events.at(-1)).toMatchObject({
    type: 'task.failed', message: `超过最大执行步数 ${maxSteps}`,
  })
})

it('restricts CORS to the demo origin and returns 405 for unsupported methods', async () => {
  const baseUrl = await start()
  const route = `${baseUrl}/api/sessions/${session.sessionId}/runs`
  const allowed = await fetch(route, {
    method: 'OPTIONS', headers: { origin: 'http://127.0.0.1:5173' },
  })
  expect(allowed.status).toBe(204)
  expect(allowed.headers.get('access-control-allow-origin')).toBe('http://127.0.0.1:5173')

  const denied = await fetch(route, {
    method: 'OPTIONS', headers: { origin: 'https://untrusted.example' },
  })
  expect(denied.status).toBe(204)
  expect(denied.headers.get('access-control-allow-origin')).toBeNull()

  const unsupported = await fetch(route, { method: 'GET' })
  expect(unsupported.status).toBe(405)
})

it('refuses DEMO_MODEL=scripted outside test mode', async () => {
  const previousMode = process.env.DEMO_MODEL
  const previousNodeEnv = process.env.NODE_ENV
  process.env.DEMO_MODEL = 'scripted'
  process.env.NODE_ENV = 'production'
  try {
    const baseUrl = await start({ toolTimeoutMs: 1_000 })
    const response = await fetch(`${baseUrl}/api/sessions/${session.sessionId}/runs`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(session),
    })
    const { events, done } = streamEvents(response)
    await done
    expect(events.at(-1)).toMatchObject({ type: 'task.failed', message: expect.stringContaining('DEMO_MODEL=scripted') })
  } finally {
    if (previousMode === undefined) delete process.env.DEMO_MODEL
    else process.env.DEMO_MODEL = previousMode
    if (previousNodeEnv === undefined) delete process.env.NODE_ENV
    else process.env.NODE_ENV = previousNodeEnv
  }
})

it('requires OpenAI configuration for the default runtime mode', async () => {
  const previousScripted = process.env.DEMO_MODEL
  const previousNodeEnv = process.env.NODE_ENV
  const previousApiKey = process.env.OPENAI_API_KEY
  const previousModel = process.env.OPENAI_MODEL
  delete process.env.DEMO_MODEL
  delete process.env.OPENAI_API_KEY
  delete process.env.OPENAI_MODEL
  process.env.NODE_ENV = 'production'
  try {
    const baseUrl = await start({ toolTimeoutMs: 1_000 })
    const response = await fetch(`${baseUrl}/api/sessions/${session.sessionId}/runs`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(session),
    })
    const { events, done } = streamEvents(response)
    await done
    expect(events.at(-1)).toMatchObject({
      type: 'task.failed', message: '需要同时设置 OPENAI_API_KEY 和 OPENAI_MODEL',
    })
  } finally {
    if (previousScripted === undefined) delete process.env.DEMO_MODEL
    else process.env.DEMO_MODEL = previousScripted
    if (previousNodeEnv === undefined) delete process.env.NODE_ENV
    else process.env.NODE_ENV = previousNodeEnv
    if (previousApiKey === undefined) delete process.env.OPENAI_API_KEY
    else process.env.OPENAI_API_KEY = previousApiKey
    if (previousModel === undefined) delete process.env.OPENAI_MODEL
    else process.env.OPENAI_MODEL = previousModel
  }
})
