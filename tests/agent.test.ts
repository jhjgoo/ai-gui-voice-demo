import { afterEach, expect, it, vi } from 'vitest'
import type { AddressInfo } from 'node:net'
import { createServer, type Server } from 'node:http'
import { WebSocket } from 'ws'
import { FakeToolCallingModel } from 'langchain'
import { createAgentServer, type AgentServerOptions } from '../src/server/server.js'
import { AgentCore, agentTaskMessage, summarizeAgentProgress, systemPrompt } from '../src/server/agent.js'
import { ExecutionChannel } from '../src/server/execution-channel.js'
import { ClientToolGateway } from '../src/server/tool-gateway.js'
import type { AgentEvent, PageAction, PageObservation, ToolMessage } from '../src/shared/protocol.js'
import type { FormSession } from '../src/demo/maycur-form-session.js'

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

const observation = (observationId = 'observation-1'): PageObservation => ({
  page: {
    runtimeId: 'runtime-1', documentId: 'document-1', observationId,
    pageRevision: 1, url: 'http://127.0.0.1:5173/', title: '费用报销单',
  },
  state: 'ready', content: '费用报销单', validationErrors: [],
  elements: [
    '报销标题', '法人实体', '费用承担部门', '项目', '币种', '添加费用明细',
    '类型', '日期', '金额', '说明', '保存明细', '提交报销单',
  ].map((name, index) => ({
    handle: {
      documentId: 'document-1', observationId, pageRevision: 1,
      elementId: `element-${index}`,
    },
    tagName: 'unknown',
    affordances: [
      'click', 'input', 'select', 'scroll', 'pressKey', 'focus',
    ].map((action) => ({ action, source: 'declared', evidence: [{ kind: 'aria-widget-role' }] })) as PageObservation['elements'][number]['affordances'],
    availableActions: ['click', 'input', 'select', 'scroll', 'pressKey', 'focus'],
    accessibleName: name,
  })),
})

const selectObservation = (observationId = 'observation-1'): PageObservation => {
  const result = observation(observationId)
  result.elements[1] = {
    ...result.elements[1]!,
    choices: [{ text: '每刻科技', value: 'maycur', disabled: false }],
  }
  return result
}

const duplicateNameObservation = (observationId = 'observation-1'): PageObservation => {
  const result = observation(observationId)
  for (const index of [0, 1]) {
    result.elements[index] = {
      ...result.elements[index]!,
      role: 'combobox',
      accessibleName: '项目',
      choices: [{ text: '每刻科技', value: 'maycur', disabled: false }],
    }
  }
  return result
}

const nestedDuplicateActionObservation = (observationId = 'observation-1'): PageObservation => {
  const result = observation(observationId)
  const parent = {
    ...result.elements[9]!,
    tagName: 'div', role: 'div', accessibleName: '说明',
    affordances: [{ action: 'click', source: 'inferred', evidence: [
      { kind: 'active-surface' }, { kind: 'hit-test-contained' }, { kind: 'repeated-sibling-group' },
    ] }],
    availableActions: ['click'],
  } satisfies PageObservation['elements'][number]
  const child = {
    ...parent,
    handle: { ...parent.handle, elementId: 'description-editor' },
    parentHandle: parent.handle,
    relation: 'contains' as const,
    value: '',
    affordances: [
      { action: 'input' as const, source: 'native' as const, evidence: [{ kind: 'native-editable' as const }] },
      { action: 'focus' as const, source: 'native' as const, evidence: [{ kind: 'native-element' as const }] },
      { action: 'click' as const, source: 'inferred' as const, evidence: [
        { kind: 'active-surface' as const }, { kind: 'hit-test-contained' as const }, { kind: 'named-local-boundary' as const },
      ] },
    ],
    availableActions: ['input', 'focus', 'click'] as const,
  } satisfies PageObservation['elements'][number]
  result.elements.splice(9, 1, parent, child)
  return result
}

const cityPickerObservation = (observationId = 'observation-2'): PageObservation => {
  const result = observation(observationId)
  result.elements.push({
    handle: {
      documentId: 'document-1', observationId, pageRevision: 1, elementId: 'city-beijing',
    },
    tagName: 'div', role: 'option', accessibleName: '北京市',
    affordances: [{ action: 'click', source: 'declared', evidence: [{ kind: 'aria-widget-role' }] }],
    availableActions: ['click'],
  })
  return result
}

const servers: Server[] = []
const defaultRuntimeExecution = { mode: 'scripted', formSession: session } as const
type RuntimeRunExecution = typeof defaultRuntimeExecution | {
  mode: 'agent'
  model: 'deepseek-v4-pro' | 'deepseek-v4-flash'
  thinking: boolean
  taskInput: string
}

it('instructs the model to finish immediately after completing the user task', () => {
  expect(systemPrompt).toContain('完成用户任务要求的最后一个非提交操作后，立即返回最终答复')
  expect(systemPrompt).toContain('不得为额外验证再次调用页面工具')
  expect(systemPrompt).toContain('select.value 必须与当前观察 choices 中的 text 完全一致')
  expect(systemPrompt).toContain('rejected 或 stale 后必须重新观察并重新规划')
  expect(systemPrompt).toContain('每次只能发起一个下一步页面工具调用')
  expect(systemPrompt).toContain('expectedEffect 是可选的 DOM 审计提示')
})

it('gives Agent inference only the user task, never the seeded FormSession', () => {
  const prompt = agentTaskMessage('把报销标题改成客户 A 会议差旅')

  expect(prompt).toBe('用户任务：把报销标题改成客户 A 会议差旅')
  expect(prompt).not.toContain('FormSession')
  expect(prompt).not.toContain(session.fields[0]!.value as string)
})

it('creates an Agent run from only a generic runtime session id', () => {
  const core = new AgentCore()
  const context = core.createRun(
    'runtime-session-1' as never,
    () => undefined,
    { mode: 'agent', model: 'deepseek-v4-pro', thinking: false },
    '观察当前页面并填写用户明确给出的信息',
  )

  expect(context.session).toEqual({
    sessionId: 'runtime-session-1', revision: 0, status: 'executing',
  })
  expect(context.taskInput).toBe('观察当前页面并填写用户明确给出的信息')
})

it('summarizes Agent page work as stages instead of one line per tool call', () => {
  expect(summarizeAgentProgress({ executedActions: 7 })).toEqual([
    '已完成页面协作\n已完成 7 项页面操作；请在原页面检查后自行提交',
  ])
})

it('reports Agent page observation and action progress as each tool call runs', async () => {
  const core = new AgentCore({
    model: new FakeToolCallingModel({ toolCalls: [
      [{ name: 'observe_page', args: {}, id: 'observe-1' }],
      [{ name: 'execute_page_action', args: {
        action: { type: 'click', target: observation().elements[0]!.handle },
        reason: '当前页面中已找到报销标题，点击后可继续填写。',
      }, id: 'click-1' }],
      [],
    ] }),
  })
  const requests: ToolMessage[] = []
  const activities: string[] = []
  const context = core.createRun(
    session.sessionId,
    (event) => {
      if (event.type === 'tool.request') requests.push(event.message)
    },
    { mode: 'agent', model: 'deepseek-v4-pro', thinking: false },
    '点击报销标题',
    (text) => activities.push(text),
  )

  const running = core.run(context)
  await waitFor(() => requests.length === 1)
  expect(activities).toEqual([
    '已理解任务\n点击报销标题',
    '正在观察页面',
  ])

  expect(context.gateway.resolve(resultFor(requests[0]!))).toBe(true)
  await waitFor(() => requests.length === 2)
  expect(activities).toContain('已观察页面\n发现 12 个可操作元素')
  expect(activities).toContain('正在点击：报销标题\n证据：declared / aria-widget-role')
  expect(activities.join('\n')).not.toContain('点击后可继续填写')

  expect(context.gateway.resolve(resultFor(requests[1]!))).toBe(true)
  await running
  expect(activities).toContain('已完成：点击 报销标题')
})

it('reports an unconfirmed effect as an executed action with its latest observation', async () => {
  const first = observation('observation-1')
  const picker = cityPickerObservation()
  const core = new AgentCore({
    model: new FakeToolCallingModel({ toolCalls: [
      [{ name: 'observe_page', args: {}, id: 'observe-effect' }],
      [{ name: 'execute_page_action', args: {
        action: {
          type: 'click', target: first.elements[0]!.handle,
          expectedEffect: { kind: 'state', target: first.elements[0]!.handle, key: 'expanded', equals: true },
        }, reason: '点击后查看最新页面的可操作元素。',
      }, id: 'open-picker' }],
      [],
    ] }),
  })
  const requests: ToolMessage[] = []
  const activities: string[] = []
  const context = core.createRun(
    session.sessionId,
    (event) => { if (event.type === 'tool.request') requests.push(event.message) },
    { mode: 'agent', model: 'deepseek-v4-pro', thinking: false },
    '打开城市选择器',
    (text) => activities.push(text),
  )
  const running = core.run(context)

  await waitFor(() => requests.length === 1)
  expect(context.gateway.resolve({
    protocolVersion: 1, sessionId: session.sessionId, requestId: requests[0]!.requestId,
    type: 'page.observe.result', payload: { result: { status: 'succeeded', observation: first } },
  })).toBe(true)
  await waitFor(() => requests.length === 2)
  expect(context.gateway.resolve({
    protocolVersion: 1, sessionId: session.sessionId, requestId: requests[1]!.requestId,
    type: 'page.execute.result',
    payload: { result: {
      status: 'succeeded', message: 'Action completed', dispatch: 'sent', effect: 'not-observed',
      evidence: [{ kind: 'event-dispatched' }], observation: picker,
    } },
  })).toBe(true)
  await running

  expect(context.latestObservation).toStrictEqual(picker)
  expect(activities).toContain('已执行：点击 报销标题\n预期变化尚未从 DOM 确认，正基于最新页面继续判断')
  expect(activities).not.toContain('未完成：点击 报销标题')
})

it('does not send an action that is absent from the target affordances', async () => {
  const observed = observation()
  observed.elements[0] = {
    ...observed.elements[0]!,
    affordances: [{ action: 'click', source: 'native', evidence: [{ kind: 'native-element' }] }],
    availableActions: ['click'],
  }
  const core = new AgentCore({
    model: new FakeToolCallingModel({ toolCalls: [
      [{ name: 'observe_page', args: {}, id: 'observe-affordance' }],
      [{ name: 'execute_page_action', args: {
        action: { type: 'input', target: observed.elements[0]!.handle, value: 'x' }, reason: '尝试不支持的动作。',
      }, id: 'invalid-affordance' }],
      [],
    ] }),
  })
  const requests: ToolMessage[] = []
  const context = core.createRun(
    session.sessionId,
    (event) => { if (event.type === 'tool.request') requests.push(event.message) },
    { mode: 'agent', model: 'deepseek-v4-pro', thinking: false },
  )
  const running = core.run(context)
  await waitFor(() => requests.length === 1)
  expect(context.gateway.resolve({
    protocolVersion: 1, sessionId: session.sessionId, requestId: requests[0]!.requestId,
    type: 'page.observe.result', payload: { result: { status: 'succeeded', observation: observed } },
  })).toBe(true)
  await running

  expect(requests).toHaveLength(1)
})

it('allows an untargeted page scroll to reach the runtime', async () => {
  const current = observation('observation-scroll')
  const baseUrl = await start({
    model: new FakeToolCallingModel({ toolCalls: [
      [{ name: 'observe_page', args: {}, id: 'observe-scroll' }],
      [{ name: 'execute_page_action', args: {
        action: { type: 'scroll', direction: 'down', amount: 480 },
        reason: '当前内容未完全展示，向下滚动页面继续查看。',
      }, id: 'scroll-page' }],
      [],
    ] }),
    toolTimeoutMs: 1_000,
  })
  const response = await fetch(`${baseUrl}/api/sessions/${session.sessionId}/runs`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ session, options: { mode: 'agent', model: 'deepseek-v4-pro', thinking: false } }),
  })
  const { events, done } = streamEvents(response)

  await waitFor(() => events.filter((event) => event.type === 'tool.request').length === 1)
  expect(await postToolResult(baseUrl, events[1]!.message!, { status: 'succeeded', observation: current })).toMatchObject({ status: 204 })
  await waitFor(() => events.filter((event) => event.type === 'tool.request').length === 2)
  const execute = events.filter((event) => event.type === 'tool.request')[1]!.message!
  expect(execute).toMatchObject({ payload: { action: { type: 'scroll', direction: 'down', amount: 480 } } })
  expect(await postToolResult(baseUrl, execute, {
    status: 'succeeded', message: '页面已滚动', observation: current,
  })).toMatchObject({ status: 204 })

  await done
  expect(events).not.toContainEqual(expect.objectContaining({ type: 'task.failed' }))
})

it('rejects an untargeted key press before it reaches the runtime', async () => {
  const current = observation('observation-key')
  const baseUrl = await start({
    model: new FakeToolCallingModel({ toolCalls: [
      [{ name: 'observe_page', args: {}, id: 'observe-key' }],
      [{ name: 'execute_page_action', args: {
        action: { type: 'pressKey', key: 'Enter' },
        reason: '尝试发送无目标按键。',
      }, id: 'press-key-page' }],
      [],
    ] }),
    toolTimeoutMs: 1_000,
  })
  const response = await fetch(`${baseUrl}/api/sessions/${session.sessionId}/runs`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ session, options: { mode: 'agent', model: 'deepseek-v4-pro', thinking: false } }),
  })
  const { events, done } = streamEvents(response)

  await waitFor(() => events.filter((event) => event.type === 'tool.request').length === 1)
  expect(await postToolResult(baseUrl, events[1]!.message!, { status: 'succeeded', observation: current })).toMatchObject({ status: 204 })
  await done

  expect(events.filter((event) => event.type === 'tool.request')).toHaveLength(1)
  expect(events).not.toContainEqual(expect.objectContaining({ type: 'task.failed' }))
})

it('hands unsupported execution back to the user', async () => {
  const core = new AgentCore({
    model: new FakeToolCallingModel({ toolCalls: [
      [{ name: 'observe_page', args: {}, id: 'observe-unsupported' }],
      [{ name: 'execute_page_action', args: {
        action: { type: 'click', target: observation().elements[0]!.handle }, reason: '测试能力边界。',
      }, id: 'execute-unsupported' }],
      [],
    ] }),
  })
  const requests: ToolMessage[] = []
  const statuses: string[] = []
  const context = core.createRun(
    session.sessionId,
    (event) => { if (event.type === 'tool.request') requests.push(event.message) },
    { mode: 'agent', model: 'deepseek-v4-pro', thinking: false },
    undefined,
    undefined,
    (status) => statuses.push(status),
  )
  const running = core.run(context)
  await waitFor(() => requests.length === 1)
  expect(context.gateway.resolve(resultFor(requests[0]!))).toBe(true)
  await waitFor(() => requests.length === 2)
  expect(context.gateway.resolve({
    protocolVersion: 1, sessionId: session.sessionId, requestId: requests[1]!.requestId,
    type: 'page.execute.result', payload: { result: {
      status: 'unsupported', message: 'closed boundary', failure: { code: 'CLOSED_SHADOW_ROOT' },
      dispatch: 'not-sent', effect: 'not-applicable', evidence: [{ kind: 'unsupported-boundary' }], observation: observation('observation-2'),
    } },
  })).toBe(true)
  await running

  expect(context.waitingForUser).toBe(true)
  expect(statuses).toContain('waiting_user')
})

it('hands an observed unsupported DOM boundary back without requesting execution', async () => {
  const current = observation()
  current.elements = [{
    ...current.elements[0]!,
    tagName: 'iframe',
    affordances: [],
    availableActions: [],
    unsupportedBoundary: { code: 'CROSS_ORIGIN_FRAME' },
  }]
  const core = new AgentCore({
    model: new FakeToolCallingModel({ toolCalls: [
      [{ name: 'observe_page', args: {}, id: 'observe-boundary' }],
      [{ name: 'execute_page_action', args: {
        action: { type: 'click', target: current.elements[0]!.handle }, reason: '尝试进入外部内容。',
      }, id: 'execute-boundary' }],
      [],
    ] }),
  })
  const requests: ToolMessage[] = []
  const statuses: string[] = []
  const context = core.createRun(
    session.sessionId,
    (event) => { if (event.type === 'tool.request') requests.push(event.message) },
    { mode: 'agent', model: 'deepseek-v4-pro', thinking: false },
    undefined,
    undefined,
    (status) => statuses.push(status),
  )

  const running = core.run(context)
  await waitFor(() => requests.length === 1)
  expect(context.gateway.resolve({
    protocolVersion: 1, sessionId: session.sessionId, requestId: requests[0]!.requestId,
    type: 'page.observe.result', payload: { result: { status: 'succeeded', observation: current } },
  })).toBe(true)
  await running

  expect(requests).toHaveLength(1)
  expect(context.waitingForUser).toBe(true)
  expect(statuses).toContain('waiting_user')
})

it('does not expose business confirmation behavior from AgentCore', () => {
  const core = new AgentCore()
  expect('registerRuntimeConfirmation' in core).toBe(false)
  expect('confirmRuntimeTask' in core).toBe(false)
})

it('labels an Agent runtime offer with the user task instead of the seeded form', () => {
  const channel = {
    offer: vi.fn(() => true),
    sendTool: vi.fn(() => true),
    sendStatus: vi.fn(() => true),
    sendActivity: vi.fn(() => true),
    pause: vi.fn(),
    resume: vi.fn(),
  }
  const core = new AgentCore()

  core.offerRuntimeTask(session.sessionId, { mode: 'agent', model: 'deepseek-v4-pro', thinking: false }, channel, '把报销标题改为客户 A 会议差旅')

  expect(channel.offer).toHaveBeenCalledWith(
    session.sessionId,
    expect.any(String),
    '协作任务：把报销标题改为客户 A 会议差旅',
  )
})

afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => new Promise<void>((resolve) => server.close(() => resolve()))))
})

const start = async (options: AgentServerOptions = { toolTimeoutMs: 1_000 }) => {
  const server = createAgentServer(options)
  servers.push(server)
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address() as AddressInfo
  return `http://127.0.0.1:${port}`
}

it('creates one opaque scripted run reference from raw JSON and rejects invalid input', async () => {
  const baseUrl = await start()
  const valid = await fetch(`${baseUrl}/demo/scripted-runs`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ formSession: JSON.stringify(session) }),
  })
  const payload = await valid.json() as { runRef: string }
  expect(valid.status).toBe(201)
  expect(payload.runRef).toMatch(/^[0-9a-f-]{36}$/)

  const invalid = await fetch(`${baseUrl}/demo/scripted-runs`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ formSession: '{bad json' }),
  })
  expect(invalid.status).toBe(400)
})

const runtimeClient = async (
  baseUrl: string,
  token: string | null = 'accepted',
  origin = 'http://127.0.0.1:5173',
) => {
  const tokenQuery = token === null ? '' : `?token=${encodeURIComponent(token)}`
  const socket = new WebSocket(
    `${baseUrl.replace('http', 'ws')}/runtime${tokenQuery}`,
    { origin },
  )
  const messages: Array<Record<string, unknown>> = []
  socket.on('message', (data) => messages.push(JSON.parse(data.toString()) as Record<string, unknown>))
  await new Promise<void>((resolve, reject) => {
    socket.once('open', resolve)
    socket.once('error', reject)
    socket.once('unexpected-response', (_request, response) => reject(new Error(`Unexpected response: ${response.statusCode}`)))
  })
  return { socket, messages }
}

const rejectedRuntimeClient = async (...args: Parameters<typeof runtimeClient>) => {
  const client = await runtimeClient(...args)
  const closed = new Promise<void>((resolve) => client.socket.once('close', () => resolve()))
  client.socket.close()
  await closed
  throw new Error('Runtime upgrade unexpectedly succeeded')
}

const waitForRuntime = async (
  messages: Array<Record<string, unknown>>,
  predicate: (message: Record<string, unknown>) => boolean,
  timeoutMs = 1_000,
) => {
  const deadline = Date.now() + timeoutMs
  while (!messages.some(predicate)) {
    if (Date.now() > deadline) throw new Error('Timed out waiting for Runtime message')
    await new Promise((resolve) => setTimeout(resolve, 5))
  }
  return messages.find(predicate)!
}

const startRuntimeRun = async (
  baseUrl: string,
  socket: WebSocket,
  messages: Array<Record<string, unknown>>,
  pageId: string,
  execution: RuntimeRunExecution = defaultRuntimeExecution,
) => {
  socket.send(JSON.stringify({
    protocolVersion: 3, messageId: `${pageId}-hello`, type: 'sdk.hello', sdkVersion: 'test',
    page: { url: 'http://127.0.0.1:5173/', title: '费用报销单', viewport: { width: 1280, height: 720 } },
  }))
  socket.send(JSON.stringify({ protocolVersion: 3, messageId: `${pageId}-register`, type: 'page.register', pageId }))
  await waitForRuntime(messages, (message) => message.type === 'page.registered' && message.pageId === pageId)
  if (execution.mode === 'agent') {
    socket.send(JSON.stringify({ protocolVersion: 3, messageId: `${pageId}-start`, type: 'run.start', ...execution }))
  } else {
    const response = await fetch(`${baseUrl}/demo/scripted-runs`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ formSession: JSON.stringify(execution.formSession) }),
    })
    const { runRef } = await response.json() as { runRef: string }
    socket.send(JSON.stringify({ protocolVersion: 3, messageId: `${pageId}-start`, type: 'run.start', mode: 'scripted', runRef }))
  }
  return waitForRuntime(messages, (message) => message.type === 'task.offered')
}

it('offers the seeded Runtime task before tools, then resolves its first observe result', async () => {
  const baseUrl = await start({
    toolTimeoutMs: 1_000,
    validateBootstrapToken: (token) => token === 'accepted',
  })
  const { socket, messages } = await runtimeClient(baseUrl)
  try {
    const offered = await startRuntimeRun(baseUrl, socket, messages, 'page-1')
    expect(messages).toEqual([
      expect.objectContaining({ type: 'page.registered', pageId: 'page-1' }),
      offered,
    ])
    expect(messages).not.toContainEqual(expect.objectContaining({ type: 'tool.request' }))

    socket.send(JSON.stringify({
      protocolVersion: 3, messageId: 'accept-1', type: 'task.accepted', taskId: offered.taskId, pageId: 'page-1',
    }))
    const firstTool = await waitForRuntime(messages, (message) => message.type === 'tool.request')
    expect(firstTool).toMatchObject({
      type: 'tool.request', sessionId: session.sessionId, pageId: 'page-1',
      payload: { command: { type: 'page.observe.request', payload: {} } },
    })

    socket.send(JSON.stringify({
      protocolVersion: 3, messageId: 'result-1', type: 'tool.result',
      sessionId: firstTool.sessionId, pageId: firstTool.pageId, requestId: firstTool.requestId, pageRevision: firstTool.pageRevision,
      payload: { result: { type: 'page.observe.result', payload: { result: { status: 'succeeded', observation: observation() } } } },
    }))
    const nextTool = await waitForRuntime(messages, (message) => message.type === 'tool.request' && message.requestId !== firstTool.requestId)
    expect(nextTool).toMatchObject({ type: 'tool.request', payload: { command: { type: 'page.execute.request' } } })
  } finally {
    socket.close()
  }
})

it('relays a Runtime task failure reason to the SDK', async () => {
  const baseUrl = await start({
    toolTimeoutMs: 1_000,
    validateBootstrapToken: (token) => token === 'accepted',
  })
  const { socket, messages } = await runtimeClient(baseUrl)
  try {
    const offered = await startRuntimeRun(baseUrl, socket, messages, 'page-failure')
    socket.send(JSON.stringify({
      protocolVersion: 3, messageId: 'failure-accept', type: 'task.accepted', taskId: offered.taskId, pageId: 'page-failure',
    }))
    const firstTool = await waitForRuntime(messages, (message) => message.type === 'tool.request')
    socket.send(JSON.stringify({
      protocolVersion: 3, messageId: 'failure-result', type: 'tool.result',
      sessionId: firstTool.sessionId, pageId: firstTool.pageId, requestId: firstTool.requestId, pageRevision: firstTool.pageRevision,
      payload: { result: { type: 'page.observe.result', payload: { result: {
        status: 'failed', message: '页面观察失败', observation: null,
      } } } },
    }))

    await expect.poll(() => messages.find((message) => message.type === 'task.status' && message.status === 'failed')).toMatchObject({
      type: 'task.status', status: 'failed',
    })
  } finally {
    socket.close()
  }
})

it('uses execution settings from run.start for the offered Runtime task', async () => {
  const offerRuntimeTask = vi.spyOn(AgentCore.prototype, 'offerRuntimeTask')
  const baseUrl = await start({
    toolTimeoutMs: 1_000,
    validateBootstrapToken: (token) => token === 'accepted',
  })
  const { socket, messages } = await runtimeClient(baseUrl)
  const execution = {
    mode: 'agent', model: 'deepseek-v4-flash', thinking: true, taskInput: '填写客户拜访费用报销单',
  } as const

  try {
    const offered = await startRuntimeRun(baseUrl, socket, messages, 'page-execution', execution)
    socket.send(JSON.stringify({
      protocolVersion: 3, messageId: 'execution-accept', type: 'task.accepted', taskId: offered.taskId, pageId: 'page-execution',
    }))
    await new Promise((resolve) => setTimeout(resolve, 0))

    const task = offerRuntimeTask.mock.results[0]?.value
    expect(task).not.toBeNull()
    expect(task?.context.runOptions).toEqual({ mode: 'agent', model: 'deepseek-v4-flash', thinking: true })
    expect(task?.context.taskInput).toBe('填写客户拜访费用报销单')
  } finally {
    socket.close()
    offerRuntimeTask.mockRestore()
  }
})

it('rejects invalid bootstrap tokens and Runtime protocol order', async () => {
  const baseUrl = await start({
    toolTimeoutMs: 1_000,
    validateBootstrapToken: (token) => token === 'accepted',
  })
  await expect(runtimeClient(baseUrl, 'rejected')).rejects.toThrow('Unexpected response: 401')

  const { socket } = await runtimeClient(baseUrl)
  try {
    const closed = new Promise<{ code: number, reason: string }>((resolve) => socket.once('close', (code, reason) => resolve({
      code,
      reason: reason.toString(),
    })))
    socket.send(JSON.stringify({ protocolVersion: 3, messageId: 'out-of-order', type: 'page.register', pageId: 'page-1' }))
    await expect(closed).resolves.toEqual({ code: 1008, reason: 'unexpected message page.register during hello' })
  } finally {
    socket.close()
  }
})

it('rejects cross-origin Runtime upgrades and fails closed without a token validator', async () => {
  const securedBaseUrl = await start({
    toolTimeoutMs: 1_000,
    validateBootstrapToken: (token) => token === 'accepted',
  })
  await expect(rejectedRuntimeClient(securedBaseUrl, 'accepted', 'https://untrusted.example'))
    .rejects.toThrow('Unexpected response: 403')

  const previousToken = process.env.MAYCUR_RUNTIME_BOOTSTRAP_TOKEN
  delete process.env.MAYCUR_RUNTIME_BOOTSTRAP_TOKEN
  try {
    const defaultBaseUrl = await start({ toolTimeoutMs: 1_000 })
    await expect(rejectedRuntimeClient(defaultBaseUrl, 'demo-bootstrap-token'))
      .rejects.toThrow('Unexpected response: 401')
  } finally {
    if (previousToken === undefined) delete process.env.MAYCUR_RUNTIME_BOOTSTRAP_TOKEN
    else process.env.MAYCUR_RUNTIME_BOOTSTRAP_TOKEN = previousToken
  }
})

it('requires a token unless the explicit Demo switch is disabled', async () => {
  vi.stubEnv('DEMO_RUNTIME_AUTH', '')
  try {
    const securedBaseUrl = await start({
      toolTimeoutMs: 1_000,
      validateBootstrapToken: (token) => token === 'accepted',
    })

    await expect(rejectedRuntimeClient(securedBaseUrl, null)).rejects.toThrow('Unexpected response: 401')
  } finally {
    vi.unstubAllEnvs()
  }
})

it('allows empty Runtime tokens only for the allowed origin when Demo auth is explicitly disabled', async () => {
  vi.stubEnv('DEMO_RUNTIME_AUTH', 'disabled')
  let socket: WebSocket | undefined
  try {
    const baseUrl = await start({ toolTimeoutMs: 1_000 })
    ;({ socket } = await runtimeClient(baseUrl, null))

    await expect(rejectedRuntimeClient(baseUrl, null, 'https://untrusted.example'))
      .rejects.toThrow('Unexpected response: 403')
  } finally {
    socket?.close()
    vi.unstubAllEnvs()
  }
})

it('allows any Runtime origin only when both Demo switches are explicit', async () => {
  vi.stubEnv('DEMO_RUNTIME_AUTH', 'disabled')
  vi.stubEnv('DEMO_ALLOW_ANY_ORIGIN', '1')
  let socket: WebSocket | undefined
  try {
    const baseUrl = await start({ toolTimeoutMs: 1_000 })
    ;({ socket } = await runtimeClient(baseUrl, null, 'https://external.example'))
  } finally {
    socket?.close()
    vi.unstubAllEnvs()
  }
})

it('returns wildcard CORS only when both Demo switches are explicit', async () => {
  vi.stubEnv('DEMO_RUNTIME_AUTH', 'disabled')
  vi.stubEnv('DEMO_ALLOW_ANY_ORIGIN', '1')
  try {
    const baseUrl = await start({ toolTimeoutMs: 1_000 })
    const response = await fetch(`${baseUrl}/demo/scripted-runs`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://external.example',
      },
      body: JSON.stringify({ formSession: JSON.stringify(session) }),
    })

    expect(response.status).toBe(201)
    expect(response.headers.get('access-control-allow-origin')).toBe('*')
  } finally {
    vi.unstubAllEnvs()
  }
})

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
        ? {
          status: 'blocked', message: '提交必须由用户完成', dispatch: 'not-sent', effect: 'not-applicable',
          evidence: [{ kind: 'preflight-rejected' }], observation: observation(),
        }
        : {
          status: 'succeeded', message: '已完成', dispatch: 'sent', effect: 'not-applicable',
          evidence: [{ kind: 'event-dispatched' }], observation: observation(),
        } },
    }
  }
  throw new Error('Only tool requests are expected from AgentCore')
}

type ToolResultResponder = (request: ToolMessage) => ToolMessage

const createScriptedResultResponder = (formSession: FormSession = session): ToolResultResponder => {
  let observationSequence = 0
  let modalOpen = false
  let savedRows = 0
  let latestObservation: PageObservation | undefined
  const modalElementNames = new Set(['类型', '日期', '金额', '说明', '保存明细'])
  const rowLabels = formSession.subforms[0]!.rows.map((row) => {
    const value = (fieldCode: string) => String(row.fields.find((field) => field.fieldCode === fieldCode)?.value ?? '')
    return `${value('expense_type')} · ${value('expense_date')} · ${value('amount')} · ${value('description')}`
  })
  const freshObservation = (): PageObservation => {
    observationSequence += 1
    const next = observation(`observation-${observationSequence}`)
    next.page.pageRevision = observationSequence
    next.elements = next.elements
      .filter((element) => modalOpen || !modalElementNames.has(element.accessibleName ?? ''))
      .map((element) => ({
        ...element,
        handle: { ...element.handle, pageRevision: observationSequence },
      }))
    const visibleRows = rowLabels.slice(0, savedRows)
    next.elements.push(...visibleRows.map((label, index) => ({
      handle: {
        documentId: next.page.documentId,
        observationId: next.page.observationId,
        pageRevision: next.page.pageRevision,
        elementId: `saved-row-${index}`,
      },
      tagName: 'div', role: 'row', accessibleName: label,
      affordances: [], availableActions: [],
    })))
    next.content = ['费用报销单', ...visibleRows].join('\n')
    latestObservation = next
    return next
  }
  return (request) => {
    if (request.type === 'page.observe.request') {
      return {
        protocolVersion: 1, sessionId: request.sessionId, requestId: request.requestId,
        type: 'page.observe.result', payload: { result: { status: 'succeeded', observation: freshObservation() } },
      }
    }
    if (request.type === 'page.execute.request') {
      const { action } = request.payload
      const targetName = action.target
        ? latestObservation?.elements.find((element) => (
          element.handle.elementId === action.target!.elementId
          && element.handle.observationId === action.target!.observationId
        ))?.accessibleName
        : undefined
      const submit = action.type === 'click' && targetName === '提交报销单'
      if (!submit && action.type === 'click' && targetName === '添加费用明细') modalOpen = true
      if (!submit && action.type === 'click' && targetName === '保存明细') {
        savedRows = Math.min(savedRows + 1, rowLabels.length)
        modalOpen = false
      }
      return {
        protocolVersion: 1, sessionId: request.sessionId, requestId: request.requestId,
        type: 'page.execute.result',
        payload: { result: submit
          ? {
            status: 'blocked', message: '提交必须由用户完成', dispatch: 'not-sent', effect: 'not-applicable',
            evidence: [{ kind: 'preflight-rejected' }], observation: freshObservation(),
          }
          : {
            status: 'succeeded', message: '已完成', dispatch: 'sent', effect: 'not-applicable',
            evidence: [{ kind: 'event-dispatched' }], observation: freshObservation(),
          } },
      }
    }
    throw new Error('Only tool requests are expected from AgentCore')
  }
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

const postResult = (baseUrl: string, message: ToolMessage, respond: ToolResultResponder = resultFor) => fetch(
  `${baseUrl}/api/sessions/${session.sessionId}/tool-results`,
  {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(respond(message)),
  },
)

const postToolResult = (baseUrl: string, request: ToolMessage, result: unknown) => {
  if (request.type !== 'page.observe.request' && request.type !== 'page.execute.request') {
    throw new Error('Only tool requests can receive a tool result')
  }
  const normalized = request.type === 'page.execute.request' && result && typeof result === 'object'
    ? (() => {
      const value = result as Record<string, unknown>
      if (value.status === 'uncertain' || 'dispatch' in value) return value
      return value.status === 'succeeded'
        ? { ...value, dispatch: 'sent', effect: value.effect ?? 'not-applicable', evidence: [{ kind: 'event-dispatched' }] }
        : { ...value, dispatch: 'not-sent', effect: 'not-applicable', evidence: [{ kind: value.status === 'unsupported' ? 'unsupported-boundary' : 'preflight-rejected' }] }
    })()
    : result
  return fetch(`${baseUrl}/api/sessions/${session.sessionId}/tool-results`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      protocolVersion: 1,
      sessionId: request.sessionId,
      requestId: request.requestId,
      type: request.type === 'page.observe.request' ? 'page.observe.result' : 'page.execute.result',
      payload: { result: normalized },
    }),
  })
}

const runtimeResultFor = (request: Record<string, unknown>, respond: ToolResultResponder = resultFor) => {
  const command = (request.payload as { command: { type: string, payload: unknown } }).command
  const result = respond({
    protocolVersion: 1,
    sessionId: request.sessionId as string,
    requestId: request.requestId as string,
    type: command.type,
    payload: command.payload,
  } as ToolMessage)
  return {
    protocolVersion: 3,
    messageId: `result-${request.requestId as string}`,
    type: 'tool.result',
    sessionId: request.sessionId,
    pageId: request.pageId,
    requestId: request.requestId,
    pageRevision: request.pageRevision,
    payload: { result: { type: result.type, payload: result.payload } },
  }
}

it('keeps the M1 SSE harness compatible with a bare FormSession', async () => {
  const baseUrl = await start({ toolTimeoutMs: 1_000 })
  const response = await fetch(`${baseUrl}/api/sessions/${session.sessionId}/runs`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(session),
  })
  expect(response.status).toBe(200)
  expect(response.headers.get('content-type')).toContain('text/event-stream')

  const { events, done } = streamEvents(response)
  const respond = createScriptedResultResponder()
  for (let completed = 0; completed < 18; completed += 1) {
    await waitFor(() => events.filter((event) => event.type === 'tool.request').length > completed)
    const request = events.filter((event) => event.type === 'tool.request')[completed]!.message!
    expect((await postResult(baseUrl, request, respond)).status).toBe(204)
  }
  await done

  expect(events[0]?.type).toBe('task.started')
  expect(events.at(-1)?.type).toBe('task.ready_for_submit')
})

it('pauses Runtime tasks on decline and socket close, aborting their gateways', async () => {
  const pause = vi.spyOn(AgentCore.prototype, 'pauseRuntimeTask')
  const abort = vi.spyOn(ClientToolGateway.prototype, 'abort')
  try {
    const declinedBaseUrl = await start({
      toolTimeoutMs: 1_000,
      validateBootstrapToken: (token) => token === 'accepted',
    })
    const declined = await runtimeClient(declinedBaseUrl)
    const offered = await startRuntimeRun(declinedBaseUrl, declined.socket, declined.messages, 'page-decline')
    declined.socket.send(JSON.stringify({
      protocolVersion: 3, messageId: 'decline-task', type: 'task.declined', taskId: offered.taskId, pageId: 'page-decline',
    }))
    await waitForRuntime(declined.messages, (message) => message.type === 'task.paused')
    expect(abort).toHaveBeenCalledWith(session.sessionId, expect.objectContaining({ message: 'Execution channel unavailable' }))
    declined.socket.close()

    const connectedBaseUrl = await start({
      toolTimeoutMs: 1_000,
      validateBootstrapToken: (token) => token === 'accepted',
    })
    const connected = await runtimeClient(connectedBaseUrl)
    const closeOffer = await startRuntimeRun(connectedBaseUrl, connected.socket, connected.messages, 'page-close')
    connected.socket.send(JSON.stringify({
      protocolVersion: 3, messageId: 'close-accept', type: 'task.accepted', taskId: closeOffer.taskId, pageId: 'page-close',
    }))
    await waitForRuntime(connected.messages, (message) => message.type === 'tool.request')
    const closed = new Promise<void>((resolve) => connected.socket.once('close', () => resolve()))
    connected.socket.close()
    await closed
    await waitFor(() => pause.mock.calls.length >= 2 && abort.mock.calls.length >= 2)
    expect(abort.mock.calls.filter(([sessionId]) => sessionId === session.sessionId)).toHaveLength(2)
  } finally {
    pause.mockRestore()
    abort.mockRestore()
  }
})

it('releases the Runtime channel binding after a normal task completion', async () => {
  const complete = vi.spyOn(
    ExecutionChannel.prototype as unknown as { complete: (sessionId: string) => boolean },
    'complete',
  )
  const baseUrl = await start({
    toolTimeoutMs: 1_000,
    validateBootstrapToken: (token) => token === 'accepted',
  })
  const { socket, messages } = await runtimeClient(baseUrl)
  try {
    const respond = createScriptedResultResponder()
    const offered = await startRuntimeRun(baseUrl, socket, messages, 'page-complete')
    socket.send(JSON.stringify({
      protocolVersion: 3, messageId: 'complete-accept', type: 'task.accepted', taskId: offered.taskId, pageId: 'page-complete',
    }))
    for (let completed = 0; completed < 18; completed += 1) {
      await waitForRuntime(messages, (message) => message.type === 'tool.request'
        && messages.filter((item) => item.type === 'tool.request').indexOf(message) === completed)
      const request = messages.filter((message) => message.type === 'tool.request')[completed]!
      socket.send(JSON.stringify(runtimeResultFor(request, respond)))
    }
    await waitFor(() => complete.mock.calls.some(([sessionId]) => sessionId === session.sessionId))
  } finally {
    socket.close()
    complete.mockRestore()
  }
})

it('keeps the Runtime in its result state after normal completion until the user starts a new task', async () => {
  const complete = vi.spyOn(
    ExecutionChannel.prototype as unknown as { complete: (sessionId: string) => boolean },
    'complete',
  )
  const baseUrl = await start({
    toolTimeoutMs: 1_000,
    validateBootstrapToken: (token) => token === 'accepted',
  })
  const { socket, messages } = await runtimeClient(baseUrl)
  try {
    const respond = createScriptedResultResponder()
    const firstOffer = await startRuntimeRun(baseUrl, socket, messages, 'page-second')
    socket.send(JSON.stringify({
      protocolVersion: 3, messageId: 'second-first-accept', type: 'task.accepted', taskId: firstOffer.taskId, pageId: 'page-second',
    }))
    for (let completed = 0; completed < 18; completed += 1) {
      await waitForRuntime(messages, (message) => message.type === 'tool.request'
        && messages.filter((item) => item.type === 'tool.request').indexOf(message) === completed)
      socket.send(JSON.stringify(runtimeResultFor(
        messages.filter((message) => message.type === 'tool.request')[completed]!,
        respond,
      )))
    }
    await waitFor(() => complete.mock.calls.some(([sessionId]) => sessionId === session.sessionId))
    await new Promise((resolve) => setTimeout(resolve, 25))
    expect(messages.filter((message) => message.type === 'task.offered')).toHaveLength(1)
  } finally {
    socket.close()
    complete.mockRestore()
  }
})

it('pauses on user takeover and resumes with one observe without replaying the old execution loop', async () => {
  const baseUrl = await start({
    toolTimeoutMs: 1_000,
    validateBootstrapToken: (token) => token === 'accepted',
  })
  const { socket, messages } = await runtimeClient(baseUrl)
  try {
    const offered = await startRuntimeRun(baseUrl, socket, messages, 'page-takeover')
    socket.send(JSON.stringify({
      protocolVersion: 3, messageId: 'takeover-accept', type: 'task.accepted', taskId: offered.taskId, pageId: 'page-takeover',
    }))
    const oldObserve = await waitForRuntime(messages, (message) => message.type === 'tool.request')

    socket.send(JSON.stringify({
      protocolVersion: 3, messageId: 'takeover-1', type: 'user.takeover',
      sessionId: oldObserve.sessionId, pageId: 'page-takeover', pageRevision: 2,
      eventType: 'input', isTrusted: false, target: { elementId: 'project-field', name: '项目' },
    }))
    await waitForRuntime(messages, (message) => message.type === 'task.paused')
    expect(await waitForRuntime(messages, (message) => message.type === 'task.status' && message.status === 'waiting_user'))
      .toMatchObject({ sessionId: oldObserve.sessionId })
    expect(await waitForRuntime(messages, (message) => message.type === 'activity.append'))
      .toMatchObject({ sessionId: oldObserve.sessionId })
    expect(messages.filter((message) => message.type === 'tool.request')).toHaveLength(1)

    socket.send(JSON.stringify({
      protocolVersion: 3, messageId: 'resume-1', type: 'task.resume', sessionId: oldObserve.sessionId,
    }))
    const resumedObserve = await waitForRuntime(messages, (message) => message.type === 'tool.request'
      && message.requestId !== oldObserve.requestId)
    expect(resumedObserve).toMatchObject({
      sessionId: oldObserve.sessionId,
      payload: { command: { type: 'page.observe.request', payload: {} } },
    })
    socket.send(JSON.stringify(runtimeResultFor(resumedObserve)))
    expect(await waitForRuntime(messages, (message) => message.type === 'task.status' && message.status === 'waiting_user'))
      .toMatchObject({ sessionId: oldObserve.sessionId })
    expect(await waitForRuntime(messages, (message) => message.type === 'activity.append'
      && (message.activity as { text: string }).text === '已重新观察，请继续填写或发起新任务'))
      .toMatchObject({ sessionId: oldObserve.sessionId })
    await new Promise((resolve) => setTimeout(resolve, 25))
    expect(messages.filter((message) => message.type === 'tool.request')).toHaveLength(2)
  } finally {
    socket.close()
  }
})

it('drops a late execute result while paused without closing the Runtime socket', async () => {
  const baseUrl = await start({
    toolTimeoutMs: 1_000,
    validateBootstrapToken: (token) => token === 'accepted',
  })
  const { socket, messages } = await runtimeClient(baseUrl)
  let closed = false
  socket.once('close', () => { closed = true })
  try {
    const offered = await startRuntimeRun(baseUrl, socket, messages, 'page-late')
    socket.send(JSON.stringify({
      protocolVersion: 3, messageId: 'late-accept', type: 'task.accepted', taskId: offered.taskId, pageId: 'page-late',
    }))
    const observe = await waitForRuntime(messages, (message) => message.type === 'tool.request')
    socket.send(JSON.stringify(runtimeResultFor(observe)))
    const oldExecute = await waitForRuntime(messages, (message) => message.type === 'tool.request'
      && message.requestId !== observe.requestId
      && (message.payload as { command: { type: string } }).command.type === 'page.execute.request')

    socket.send(JSON.stringify({
      protocolVersion: 3, messageId: 'late-takeover', type: 'user.takeover',
      sessionId: oldExecute.sessionId, pageId: 'page-late', pageRevision: 2,
      eventType: 'input', isTrusted: false, target: { elementId: 'title-field', name: '报销标题' },
    }))
    await waitForRuntime(messages, (message) => message.type === 'task.paused')
    socket.send(JSON.stringify(runtimeResultFor(oldExecute)))
    await new Promise((resolve) => setTimeout(resolve, 25))
    expect(closed).toBe(false)

    socket.send(JSON.stringify({ protocolVersion: 3, messageId: 'late-resume', type: 'task.resume', sessionId: oldExecute.sessionId }))
    const resumedObserve = await waitForRuntime(messages, (message) => message.type === 'tool.request'
      && message.requestId !== observe.requestId && message.requestId !== oldExecute.requestId)
    expect(resumedObserve).toMatchObject({ payload: { command: { type: 'page.observe.request' } } })
    socket.send(JSON.stringify(runtimeResultFor(resumedObserve)))
    await waitForRuntime(messages, (message) => message.type === 'task.status' && message.status === 'waiting_user')
    expect(closed).toBe(false)
    const close = new Promise<void>((resolve) => socket.once('close', () => resolve()))
    socket.send(JSON.stringify({ ...runtimeResultFor(oldExecute), messageId: 'late-duplicate-result' }))
    await close
    expect(closed).toBe(true)
  } finally {
    socket.close()
  }
})

it('returns to waiting after a failed resume observation so the user can resume again', async () => {
  const baseUrl = await start({
    toolTimeoutMs: 1_000,
    validateBootstrapToken: (token) => token === 'accepted',
  })
  const { socket, messages } = await runtimeClient(baseUrl)
  try {
    const offered = await startRuntimeRun(baseUrl, socket, messages, 'page-failed-resume')
    socket.send(JSON.stringify({
      protocolVersion: 3, messageId: 'failed-resume-accept', type: 'task.accepted', taskId: offered.taskId, pageId: 'page-failed-resume',
    }))
    const oldObserve = await waitForRuntime(messages, (message) => message.type === 'tool.request')
    socket.send(JSON.stringify({
      protocolVersion: 3, messageId: 'failed-resume-takeover', type: 'user.takeover',
      sessionId: oldObserve.sessionId, pageId: 'page-failed-resume', pageRevision: 2,
      eventType: 'input', isTrusted: true, target: { elementId: 'project-field' },
    }))
    await waitForRuntime(messages, (message) => message.type === 'task.paused')
    socket.send(JSON.stringify({
      protocolVersion: 3, messageId: 'failed-resume-1', type: 'task.resume', sessionId: oldObserve.sessionId,
    }))
    const failedObserve = await waitForRuntime(messages, (message) => message.type === 'tool.request'
      && message.requestId !== oldObserve.requestId)
    socket.send(JSON.stringify({
      protocolVersion: 3, messageId: 'failed-resume-result', type: 'tool.result',
      sessionId: failedObserve.sessionId, pageId: failedObserve.pageId, requestId: failedObserve.requestId,
      pageRevision: failedObserve.pageRevision,
      payload: { result: { type: 'page.observe.result', payload: { result: {
        status: 'failed', message: '页面暂不可观察', observation: null,
      } } } },
    }))
    expect(await waitForRuntime(messages, (message) => message.type === 'task.status' && message.status === 'waiting_user'))
      .toMatchObject({ sessionId: oldObserve.sessionId })
    expect(await waitForRuntime(messages, (message) => message.type === 'activity.append'
      && (message.activity as { text: string }).text === '重新观察未完成，请继续填写或发起新任务'))
      .toMatchObject({ sessionId: oldObserve.sessionId })

    socket.send(JSON.stringify({
      protocolVersion: 3, messageId: 'failed-resume-2', type: 'task.resume', sessionId: oldObserve.sessionId,
    }))
    const secondObserve = await waitForRuntime(messages, (message) => message.type === 'tool.request'
      && message.requestId !== oldObserve.requestId && message.requestId !== failedObserve.requestId)
    expect(secondObserve).toMatchObject({ payload: { command: { type: 'page.observe.request' } } })
  } finally {
    socket.close()
  }
})

it('aborts the in-flight resume observation immediately when its Runtime socket closes', async () => {
  const abort = vi.spyOn(ClientToolGateway.prototype, 'abort')
  const baseUrl = await start({
    toolTimeoutMs: 30_000,
    validateBootstrapToken: (token) => token === 'accepted',
  })
  const { socket, messages } = await runtimeClient(baseUrl)
  try {
    const offered = await startRuntimeRun(baseUrl, socket, messages, 'page-resume-close')
    socket.send(JSON.stringify({
      protocolVersion: 3, messageId: 'resume-close-accept', taskId: offered.taskId, type: 'task.accepted', pageId: 'page-resume-close',
    }))
    const oldObserve = await waitForRuntime(messages, (message) => message.type === 'tool.request')
    socket.send(JSON.stringify({
      protocolVersion: 3, messageId: 'resume-close-takeover', type: 'user.takeover', sessionId: oldObserve.sessionId,
      pageId: 'page-resume-close', pageRevision: 2, eventType: 'input', isTrusted: true, target: { elementId: 'project-field' },
    }))
    await waitForRuntime(messages, (message) => message.type === 'task.paused')
    socket.send(JSON.stringify({
      protocolVersion: 3, messageId: 'resume-close-resume', type: 'task.resume', sessionId: oldObserve.sessionId,
    }))
    await waitForRuntime(messages, (message) => message.type === 'tool.request'
      && message.requestId !== oldObserve.requestId)
    const abortsBeforeClose = abort.mock.calls.length
    const closed = new Promise<void>((resolve) => socket.once('close', () => resolve()))
    socket.close()
    await closed
    await waitFor(() => abort.mock.calls.length > abortsBeforeClose, 150)
    expect(abort.mock.calls.at(-1)).toEqual([oldObserve.sessionId, expect.any(Error)])
  } finally {
    socket.close()
    abort.mockRestore()
  }
})

it('rejects an SDK attempt to mutate a Runtime session directly', async () => {
  const baseUrl = await start({
    toolTimeoutMs: 1_000,
    validateBootstrapToken: (token) => token === 'accepted',
  })
  const { socket, messages } = await runtimeClient(baseUrl)
  try {
    const offered = await startRuntimeRun(baseUrl, socket, messages, 'page-patch')
    socket.send(JSON.stringify({
      protocolVersion: 3, messageId: 'patch-accept', type: 'task.accepted', taskId: offered.taskId, pageId: 'page-patch',
    }))
    const firstTool = await waitForRuntime(messages, (message) => message.type === 'tool.request')
    const closed = new Promise<number>((resolve) => socket.once('close', (code) => resolve(code)))
    socket.send(JSON.stringify({
      protocolVersion: 3, messageId: 'sdk-patch', type: 'session.patch', sessionId: firstTool.sessionId,
      baseRevision: 1, revision: 2, payload: { ops: [{ type: 'set-field', fieldCode: 'project', value: 'tampered' }] },
    }))
    expect(await closed).toBe(1008)
  } finally {
    socket.close()
  }
})

it('rejects an unmodeled user confirmation from the generic Runtime channel', async () => {
  const baseUrl = await start({
    toolTimeoutMs: 1_000,
    validateBootstrapToken: (token) => token === 'accepted',
  })
  const { socket, messages } = await runtimeClient(baseUrl)
  try {
    const offered = await startRuntimeRun(baseUrl, socket, messages, 'page-confirmation')
    socket.send(JSON.stringify({
      protocolVersion: 3, messageId: 'confirmation-accept', type: 'task.accepted', taskId: offered.taskId, pageId: 'page-confirmation',
    }))
    const firstTool = await waitForRuntime(messages, (message) => message.type === 'tool.request')
    const closed = new Promise<number>((resolve) => socket.once('close', (code) => resolve(code)))
    socket.send(JSON.stringify({
      protocolVersion: 3, messageId: 'confirmation-1', type: 'user.confirmation', sessionId: firstTool.sessionId,
      confirmationId: 'unknown-confirmation', value: 'untrusted client value',
    }))
    expect(await closed).toBe(1008)
  } finally {
    socket.close()
  }
})

it('streams exactly one pending page request at a time and stops after blocked submission', async () => {
  const baseUrl = await start({ toolTimeoutMs: 1_000 })
  const response = await fetch(`${baseUrl}/api/sessions/${session.sessionId}/runs`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: 'http://127.0.0.1:5173' },
    body: JSON.stringify({
      session,
      options: { mode: 'scripted', model: 'deepseek-v4-pro', thinking: false },
    }),
  })
  expect(response.status).toBe(200)
  expect(response.headers.get('access-control-allow-origin')).toBe('http://127.0.0.1:5173')
  expect(response.body).not.toBeNull()

  const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader()
  const events: Array<{ type: string; message?: ToolMessage }> = []
  let buffer = ''
  let inFlight = false
  let submitRequests = 0
  const respond = createScriptedResultResponder()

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
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(respond(event.message!)),
      })
      expect(posted.status).toBe(204)
      inFlight = false
    }
  }

  expect(events[0]?.type).toBe('task.started')
  expect(events.at(-1)?.type).toBe('task.ready_for_submit')
  expect(events.filter((event) => event.type === 'tool.request')).toHaveLength(18)
  expect(events.filter((event) => event.type === 'tool.result')).toHaveLength(18)
  expect(submitRequests).toBe(0)
})

it('advertises unavailable Agent inference without exposing provider configuration', async () => {
  const previousApiKey = process.env.OPENAI_API_KEY
  const previousBaseUrl = process.env.OPENAI_BASE_URL
  delete process.env.OPENAI_API_KEY
  delete process.env.OPENAI_BASE_URL
  try {
    const baseUrl = await start({ toolTimeoutMs: 1_000 })
    const health = await fetch(`${baseUrl}/health`, {
      headers: { origin: 'http://127.0.0.1:5173' },
    })

    expect(health.status).toBe(200)
    expect(health.headers.get('access-control-allow-methods')).toContain('GET')
    expect(await health.json()).toEqual({ agentAvailable: false })
  } finally {
    if (previousApiKey === undefined) delete process.env.OPENAI_API_KEY
    else process.env.OPENAI_API_KEY = previousApiKey
    if (previousBaseUrl === undefined) delete process.env.OPENAI_BASE_URL
    else process.env.OPENAI_BASE_URL = previousBaseUrl
  }
})

it('rejects shaped Agent inference before opening SSE when no provider is available', async () => {
  const previousApiKey = process.env.OPENAI_API_KEY
  const previousBaseUrl = process.env.OPENAI_BASE_URL
  delete process.env.OPENAI_API_KEY
  delete process.env.OPENAI_BASE_URL
  try {
    const baseUrl = await start({ toolTimeoutMs: 1_000 })
    const response = await fetch(`${baseUrl}/api/sessions/${session.sessionId}/runs`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        session,
        options: { mode: 'agent', model: 'deepseek-v4-pro', thinking: false },
      }),
    })

    expect(response.status).toBe(409)
    expect(response.headers.get('content-type')).toContain('application/json')
    expect(await response.json()).toEqual({ message: 'Agent inference is unavailable' })
  } finally {
    if (previousApiKey === undefined) delete process.env.OPENAI_API_KEY
    else process.env.OPENAI_API_KEY = previousApiKey
    if (previousBaseUrl === undefined) delete process.env.OPENAI_BASE_URL
    else process.env.OPENAI_BASE_URL = previousBaseUrl
  }
})

it('rejects invalid run bodies and unmatched tool results', async () => {
  const baseUrl = await start()
  const invalid = await fetch(`${baseUrl}/api/sessions/${session.sessionId}/runs`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}',
  })
  expect(invalid.status).toBe(400)

  const unallowlisted = await fetch(`${baseUrl}/api/sessions/${session.sessionId}/runs`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ ...session, options: { mode: 'agent', model: 'arbitrary-model', thinking: false } }),
  })
  expect(unallowlisted.status).toBe(400)

  const malformedRunRequest = await fetch(`${baseUrl}/api/sessions/${session.sessionId}/runs`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      session,
      options: { mode: 'agent', model: 'arbitrary-model', thinking: false },
    }),
  })
  expect(malformedRunRequest.status).toBe(400)

  const unknown = await fetch(`${baseUrl}/api/sessions/${session.sessionId}/tool-results`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      protocolVersion: 1, sessionId: session.sessionId, requestId: 'not-active',
      type: 'page.observe.result', payload: { result: { status: 'succeeded', observation: observation() } },
    }),
  })
  expect(unknown.status).toBe(409)
})

it('waits for the user after an uncertain action instead of issuing another page request', async () => {
  const baseUrl = await start({
    model: new FakeToolCallingModel({ toolCalls: [
      [{ name: 'observe_page', args: {}, id: 'observe-1' }],
      [{ name: 'execute_page_action', args: {
        action: { type: 'click', target: observation().elements[0]!.handle },
        reason: '测试页面操作。',
      }, id: 'execute-1' }],
      [],
    ] }),
    toolTimeoutMs: 1_000,
  })
  const response = await fetch(`${baseUrl}/api/sessions/${session.sessionId}/runs`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      session,
      options: { mode: 'agent', model: 'deepseek-v4-pro', thinking: false },
    }),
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
  expect(events).not.toContainEqual(expect.objectContaining({ type: 'task.failed' }))
  expect(events).not.toContainEqual(expect.objectContaining({ type: 'task.ready_for_submit' }))
})

it('does not send a parallel sibling action after the first action refreshes page handles', async () => {
  const first = observation('observation-1')
  const refreshed = observation('observation-2')
  const baseUrl = await start({
    model: new FakeToolCallingModel({ toolCalls: [
      [{ name: 'observe_page', args: {}, id: 'observe-1' }],
      [
        { name: 'execute_page_action', args: {
          action: { type: 'click', target: first.elements[0]!.handle },
          reason: '测试第一个并行动作。',
        }, id: 'parallel-1' },
        { name: 'execute_page_action', args: {
          action: { type: 'click', target: first.elements[1]!.handle },
          reason: '测试第二个并行动作。',
        }, id: 'parallel-2' },
      ],
      [],
    ] }),
    toolTimeoutMs: 1_000,
  })
  const response = await fetch(`${baseUrl}/api/sessions/${session.sessionId}/runs`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      session,
      options: { mode: 'agent', model: 'deepseek-v4-pro', thinking: false },
    }),
  })
  const { events, done } = streamEvents(response)

  await waitFor(() => events.filter((event) => event.type === 'tool.request').length === 1)
  const observe = events.find((event) => event.type === 'tool.request')!.message!
  expect((await postToolResult(baseUrl, observe, { status: 'succeeded', observation: first })).status).toBe(204)

  await waitFor(() => events.filter((event) => event.type === 'tool.request').length === 2)
  const execute = events.filter((event) => event.type === 'tool.request')[1]!.message!
  expect((await postToolResult(baseUrl, execute, { status: 'succeeded', message: '已点击', observation: refreshed })).status).toBe(204)

  await done
  expect(events.filter((event) => event.type === 'tool.request')).toHaveLength(2)
  expect(events.at(-1)?.type).toBe('task.ready_for_submit')
})

it('re-observes after a stale LangChain action before completing the run', async () => {
  const baseUrl = await start({
    model: new FakeToolCallingModel({ toolCalls: [
      [{ name: 'observe_page', args: {}, id: 'observe-1' }],
      [{ name: 'execute_page_action', args: {
        action: { type: 'click', target: observation().elements[0]!.handle },
        reason: '测试过期句柄。',
      }, id: 'stale-1' }],
      [{ name: 'observe_page', args: {}, id: 'reobserve-1' }],
      [],
    ] }),
    toolTimeoutMs: 1_000,
  })
  const response = await fetch(`${baseUrl}/api/sessions/${session.sessionId}/runs`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      session,
      options: { mode: 'agent', model: 'deepseek-v4-pro', thinking: false },
    }),
  })
  const { events, done } = streamEvents(response)

  await waitFor(() => events.some((event) => event.type === 'tool.request'))
  const initialObserve = events.find((event) => event.type === 'tool.request')!.message!
  expect(initialObserve.type).toBe('page.observe.request')
  expect((await postResult(baseUrl, initialObserve)).status).toBe(204)

  await waitFor(() => events.filter((event) => event.type === 'tool.request').length === 2)
  const action = events.filter((event) => event.type === 'tool.request')[1]!.message!
  expect(action.type).toBe('page.execute.request')
  const stale = {
    protocolVersion: 1,
    sessionId: action.sessionId,
    requestId: action.requestId,
    type: 'page.execute.result' as const,
    payload: { result: {
      status: 'stale' as const, message: '页面已变化', dispatch: 'not-sent', effect: 'not-applicable',
      evidence: [{ kind: 'preflight-rejected' as const }], observation: observation(),
    } },
  }
  const posted = await fetch(`${baseUrl}/api/sessions/${session.sessionId}/tool-results`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(stale),
  })
  expect(posted.status).toBe(204)

  await waitFor(() => events.filter((event) => event.type === 'tool.request').length === 3)
  const reobserve = events.filter((event) => event.type === 'tool.request')[2]!.message!
  expect(reobserve.type).toBe('page.observe.request')
  expect((await postResult(baseUrl, reobserve)).status).toBe(204)
  await done
  expect(events.at(-1)?.type).toBe('task.ready_for_submit')
})

it('allows a newly observed handle to retry an action that previously went stale', async () => {
  const first = selectObservation('observation-1')
  const refreshed = selectObservation('observation-2')
  const baseUrl = await start({
    model: new FakeToolCallingModel({ toolCalls: [
      [{ name: 'observe_page', args: {}, id: 'observe-first' }],
      [{ name: 'execute_page_action', args: {
        action: { type: 'select', target: first.elements[1]!.handle, value: '每刻科技' }, reason: '首次选择。',
      }, id: 'select-stale' }],
      [{ name: 'observe_page', args: {}, id: 'observe-refreshed' }],
      [{ name: 'execute_page_action', args: {
        action: { type: 'select', target: refreshed.elements[1]!.handle, value: '每刻科技' }, reason: '使用新句柄重试。',
      }, id: 'select-refreshed' }],
      [],
    ] }),
    toolTimeoutMs: 1_000,
  })
  const response = await fetch(`${baseUrl}/api/sessions/${session.sessionId}/runs`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ session, options: { mode: 'agent', model: 'deepseek-v4-pro', thinking: false } }),
  })
  const { events, done } = streamEvents(response)

  await waitFor(() => events.filter((event) => event.type === 'tool.request').length === 1)
  expect(await postToolResult(baseUrl, events[1]!.message!, { status: 'succeeded', observation: first })).toMatchObject({ status: 204 })
  await waitFor(() => events.filter((event) => event.type === 'tool.request').length === 2)
  expect(await postToolResult(baseUrl, events.filter((event) => event.type === 'tool.request')[1]!.message!, {
    status: 'stale', message: '页面已变化', observation: refreshed,
  })).toMatchObject({ status: 204 })
  await waitFor(() => events.filter((event) => event.type === 'tool.request').length === 3)
  expect(await postToolResult(baseUrl, events.filter((event) => event.type === 'tool.request')[2]!.message!, { status: 'succeeded', observation: refreshed })).toMatchObject({ status: 204 })
  await waitFor(() => events.filter((event) => event.type === 'tool.request').length === 4)
  expect(await postToolResult(baseUrl, events.filter((event) => event.type === 'tool.request')[3]!.message!, {
    status: 'succeeded', message: '已选择', observation: refreshed,
  })).toMatchObject({ status: 204 })
  await done

  expect(events.filter((event) => event.type === 'tool.request')).toHaveLength(4)
})

it('does not send an Agent action to the runtime before the first observation', async () => {
  const baseUrl = await start({
    model: new FakeToolCallingModel({ toolCalls: [
      [{ name: 'execute_page_action', args: {
        action: { type: 'click', target: observation().elements[0]!.handle }, reason: '未经观察直接点击。',
      }, id: 'unobserved-click' }],
      [{ name: 'observe_page', args: {}, id: 'observe-after-rejection' }],
      [],
    ] }),
    toolTimeoutMs: 1_000,
  })
  const response = await fetch(`${baseUrl}/api/sessions/${session.sessionId}/runs`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ session, options: { mode: 'agent', model: 'deepseek-v4-pro', thinking: false } }),
  })
  const { events, done } = streamEvents(response)

  await waitFor(() => events.filter((event) => event.type === 'tool.request').length === 1)
  const observe = events.find((event) => event.type === 'tool.request')!.message!
  expect(observe.type).toBe('page.observe.request')
  expect(await postToolResult(baseUrl, observe, { status: 'succeeded', observation: observation() })).toMatchObject({ status: 204 })
  await done

  expect(events.filter((event) => event.type === 'tool.request')).toHaveLength(1)
})

it('returns a rejected select observation to the Agent so a different valid choice can continue', async () => {
  const first = selectObservation('observation-1')
  const refreshed = selectObservation('observation-2')
  const model = new FakeToolCallingModel({ toolCalls: [
    [{ name: 'observe_page', args: {}, id: 'observe-select' }],
    [{ name: 'execute_page_action', args: {
      action: { type: 'select', target: first.elements[1]!.handle, value: 'not-available' },
      reason: '测试不可用选项。',
    }, id: 'reject-select' }],
    [{ name: 'execute_page_action', args: {
        action: { type: 'select', target: refreshed.elements[1]!.handle, value: '每刻科技' },
        reason: '测试可用选项。',
    }, id: 'valid-select' }],
    [],
  ] })
  const generate = vi.spyOn(
    FakeToolCallingModel.prototype as unknown as { _generate: (...args: unknown[]) => unknown },
    '_generate',
  )
  const baseUrl = await start({
    model,
    toolTimeoutMs: 1_000,
  })
  const response = await fetch(`${baseUrl}/api/sessions/${session.sessionId}/runs`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ session, options: { mode: 'agent', model: 'deepseek-v4-pro', thinking: false } }),
  })
  const { events, done } = streamEvents(response)

  await waitFor(() => events.filter((event) => event.type === 'tool.request').length === 1)
  const observe = events[1]!.message!
  expect(await postToolResult(baseUrl, observe, { status: 'succeeded', observation: first })).toMatchObject({ status: 204 })

  await waitFor(() => events.filter((event) => event.type === 'tool.request').length === 2)
  const rejected = events.filter((event) => event.type === 'tool.request')[1]!.message!
  expect(rejected).toMatchObject({ payload: { action: { type: 'select', value: 'not-available' } } })
  expect(await postToolResult(baseUrl, rejected, {
    status: 'rejected',
    message: '当前选项不可用',
    failure: { code: 'OPTION_NOT_AVAILABLE' },
    observation: refreshed,
  })).toMatchObject({ status: 204 })

  await waitFor(() => events.filter((event) => event.type === 'tool.request').length === 3)
  const valid = events.filter((event) => event.type === 'tool.request')[2]!.message!
  expect(valid).toMatchObject({ payload: { action: { type: 'select', value: '每刻科技' } } })
  expect(await postToolResult(baseUrl, valid, {
    status: 'succeeded', message: '已选择', observation: refreshed,
  })).toMatchObject({ status: 204 })

  await done
  expect(events.at(-1)?.type).toBe('task.ready_for_submit')
  expect(events).not.toContainEqual(expect.objectContaining({ type: 'task.failed' }))
  expect(generate.mock.calls.some(([messages]) => {
    const history = JSON.stringify(messages)
    return history.includes('rejected')
      && history.includes('choices')
      && history.includes('每刻科技')
  })).toBe(true)
  generate.mockRestore()
})

it('does not replay a dispatched action when only its expected effect changes', async () => {
  const first = observation('observation-1')
  const refreshed = observation('observation-2')
  const baseUrl = await start({
    model: new FakeToolCallingModel({ toolCalls: [
      [{ name: 'observe_page', args: {}, id: 'observe-effect' }],
      [{ name: 'execute_page_action', args: {
        action: {
          type: 'click', target: first.elements[0]!.handle,
          expectedEffect: { kind: 'state', target: first.elements[0]!.handle, key: 'expanded', equals: true },
        }, reason: '先验证展开状态。',
      }, id: 'reject-effect' }],
      [{ name: 'execute_page_action', args: {
        action: {
          type: 'click', target: refreshed.elements[0]!.handle,
          expectedEffect: { kind: 'state', target: refreshed.elements[0]!.handle, key: 'expanded', equals: false },
        }, reason: '根据当前状态调整操作。',
      }, id: 'accept-effect' }],
      [],
    ] }),
    toolTimeoutMs: 1_000,
  })
  const response = await fetch(`${baseUrl}/api/sessions/${session.sessionId}/runs`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ session, options: { mode: 'agent', model: 'deepseek-v4-pro', thinking: false } }),
  })
  const { events, done } = streamEvents(response)

  await waitFor(() => events.filter((event) => event.type === 'tool.request').length === 1)
  expect(await postToolResult(baseUrl, events[1]!.message!, { status: 'succeeded', observation: first })).toMatchObject({ status: 204 })
  await waitFor(() => events.filter((event) => event.type === 'tool.request').length === 2)
  expect(await postToolResult(baseUrl, events.filter((event) => event.type === 'tool.request')[1]!.message!, {
    status: 'succeeded', message: '展开状态尚未确认', observation: refreshed, effect: 'not-observed',
  })).toMatchObject({ status: 204 })
  await done

  expect(events.filter((event) => event.type === 'tool.request')).toHaveLength(2)
  expect(events).not.toContainEqual(expect.objectContaining({ type: 'task.failed' }))
})

it('does not replay the same atomic action after an unconfirmed dispatched result', async () => {
  const first = observation('observation-1')
  const refreshed = observation('observation-2')
  const baseUrl = await start({
    model: new FakeToolCallingModel({ toolCalls: [
      [{ name: 'observe_page', args: {}, id: 'observe-effect-retry' }],
      [{ name: 'execute_page_action', args: {
        action: {
          type: 'click', target: first.elements[0]!.handle,
          expectedEffect: { kind: 'state', target: first.elements[0]!.handle, key: 'expanded', equals: true },
        }, reason: '首次打开选择器。',
      }, id: 'effect-not-observed' }],
      [{ name: 'execute_page_action', args: {
        action: {
          type: 'click', target: refreshed.elements[0]!.handle,
          expectedEffect: { kind: 'state', target: refreshed.elements[0]!.handle, key: 'expanded', equals: true },
        }, reason: '根据刷新后的页面重新尝试。',
      }, id: 'retry-after-effect-not-observed' }],
      [],
    ] }),
    toolTimeoutMs: 1_000,
  })
  const response = await fetch(`${baseUrl}/api/sessions/${session.sessionId}/runs`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ session, options: { mode: 'agent', model: 'deepseek-v4-pro', thinking: false } }),
  })
  const { events, done } = streamEvents(response)

  await waitFor(() => events.filter((event) => event.type === 'tool.request').length === 1)
  expect(await postToolResult(baseUrl, events[1]!.message!, { status: 'succeeded', observation: first })).toMatchObject({ status: 204 })
  await waitFor(() => events.filter((event) => event.type === 'tool.request').length === 2)
  expect(await postToolResult(baseUrl, events.filter((event) => event.type === 'tool.request')[1]!.message!, {
    status: 'succeeded', message: '页面变化尚未确认', observation: refreshed, effect: 'not-observed',
  })).toMatchObject({ status: 204 })

  await done

  expect(events.filter((event) => event.type === 'tool.request')).toHaveLength(2)
  expect(events).not.toContainEqual(expect.objectContaining({ type: 'task.failed' }))
})

it('allows the same logical atomic action after a different successful action advances the page task', async () => {
  const first = observation('observation-1')
  const afterFirstClick = observation('observation-2')
  const afterDifferentInput = observation('observation-3')
  const afterRepeatedClick = observation('observation-4')
  const generate = vi.spyOn(
    FakeToolCallingModel.prototype as unknown as { _generate: (...args: unknown[]) => unknown },
    '_generate',
  )
  const baseUrl = await start({
    model: new FakeToolCallingModel({ toolCalls: [
      [{ name: 'observe_page', args: {}, id: 'observe-reusable-atomic' }],
      [{ name: 'execute_page_action', args: {
        action: { type: 'click', target: first.elements[5]!.handle },
        reason: '首次添加费用明细。',
      }, id: 'first-add-detail' }],
      [{ name: 'execute_page_action', args: {
        action: { type: 'input', target: afterFirstClick.elements[7]!.handle, value: '2026-08-12' },
        reason: '填写当前明细日期。',
      }, id: 'fill-detail-date' }],
      [{ name: 'execute_page_action', args: {
        action: { type: 'click', target: afterDifferentInput.elements[5]!.handle },
        reason: '继续添加下一条费用明细。',
      }, id: 'second-add-detail' }],
      [],
    ] }),
    toolTimeoutMs: 1_000,
  })
  const response = await fetch(`${baseUrl}/api/sessions/${session.sessionId}/runs`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ session, options: { mode: 'agent', model: 'deepseek-v4-pro', thinking: false } }),
  })
  const { events, done } = streamEvents(response)
  const requests = () => events.filter((event) => event.type === 'tool.request')

  await waitFor(() => requests().length === 1)
  expect(await postToolResult(baseUrl, requests()[0]!.message!, { status: 'succeeded', observation: first })).toMatchObject({ status: 204 })
  await waitFor(() => requests().length === 2)
  expect(await postToolResult(baseUrl, requests()[1]!.message!, {
    status: 'succeeded', message: '已打开第一条明细', observation: afterFirstClick,
    dispatch: 'sent', effect: 'not-applicable', evidence: [{ kind: 'event-dispatched' }],
  })).toMatchObject({ status: 204 })
  await waitFor(() => requests().length === 3)
  expect(await postToolResult(baseUrl, requests()[2]!.message!, {
    status: 'succeeded', message: '已填写日期', observation: afterDifferentInput,
    dispatch: 'sent', effect: 'not-applicable', evidence: [{ kind: 'event-dispatched' }],
  })).toMatchObject({ status: 204 })

  await waitFor(() => requests().length === 4 || generate.mock.calls.length >= 5)
  expect(requests()).toHaveLength(4)
  expect(requests()[3]!.message).toMatchObject({
    type: 'page.execute.request',
    payload: { action: { type: 'click', target: afterDifferentInput.elements[5]!.handle } },
  })
  expect(await postToolResult(baseUrl, requests()[3]!.message!, {
    status: 'succeeded', message: '已打开第二条明细', observation: afterRepeatedClick,
    dispatch: 'sent', effect: 'not-applicable', evidence: [{ kind: 'event-dispatched' }],
  })).toMatchObject({ status: 204 })
  await done

  expect(events).not.toContainEqual(expect.objectContaining({ type: 'task.failed' }))
  generate.mockRestore()
})

it('does not replay a dispatched action when only its expected-effect target changes', async () => {
  const first = duplicateNameObservation('observation-1')
  const refreshed = duplicateNameObservation('observation-2')
  const baseUrl = await start({
    model: new FakeToolCallingModel({ toolCalls: [
      [{ name: 'observe_page', args: {}, id: 'observe-effect-target' }],
      [{ name: 'execute_page_action', args: {
        action: {
          type: 'click', target: first.elements[0]!.handle,
          expectedEffect: { kind: 'state', target: first.elements[0]!.handle, key: 'expanded', equals: true },
        }, reason: '先验证第一个项目。',
      }, id: 'reject-first-effect-target' }],
      [{ name: 'execute_page_action', args: {
        action: {
          type: 'click', target: refreshed.elements[0]!.handle,
          expectedEffect: { kind: 'state', target: refreshed.elements[1]!.handle, key: 'expanded', equals: true },
        }, reason: '改为验证第二个项目。',
      }, id: 'accept-second-effect-target' }],
      [],
    ] }),
    toolTimeoutMs: 1_000,
  })
  const response = await fetch(`${baseUrl}/api/sessions/${session.sessionId}/runs`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ session, options: { mode: 'agent', model: 'deepseek-v4-pro', thinking: false } }),
  })
  const { events, done } = streamEvents(response)

  await waitFor(() => events.filter((event) => event.type === 'tool.request').length === 1)
  expect(await postToolResult(baseUrl, events[1]!.message!, { status: 'succeeded', observation: first })).toMatchObject({ status: 204 })
  await waitFor(() => events.filter((event) => event.type === 'tool.request').length === 2)
  expect(await postToolResult(baseUrl, events.filter((event) => event.type === 'tool.request')[1]!.message!, {
    status: 'succeeded', message: '第一个后置条件尚未确认', observation: refreshed, effect: 'not-observed',
  })).toMatchObject({ status: 204 })
  await done

  expect(events.filter((event) => event.type === 'tool.request')).toHaveLength(2)
})

it('rejects the exact same recovery action locally without a second gateway execution', async () => {
  const first = selectObservation('observation-1')
  const refreshed = selectObservation('observation-2')
  const baseUrl = await start({
    model: new FakeToolCallingModel({ toolCalls: [
      [{ name: 'observe_page', args: {}, id: 'observe-duplicate' }],
      [{ name: 'execute_page_action', args: {
        action: { type: 'select', target: first.elements[1]!.handle, value: '每刻科技' },
        reason: '测试首次恢复。',
      }, id: 'reject-duplicate' }],
      [{ name: 'execute_page_action', args: {
        action: { type: 'select', target: refreshed.elements[1]!.handle, value: '每刻科技' },
        reason: '测试重复恢复。',
      }, id: 'duplicate-action' }],
      [],
    ] }),
    toolTimeoutMs: 50,
  })
  const response = await fetch(`${baseUrl}/api/sessions/${session.sessionId}/runs`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ session, options: { mode: 'agent', model: 'deepseek-v4-pro', thinking: false } }),
  })
  const { events, done } = streamEvents(response)

  await waitFor(() => events.filter((event) => event.type === 'tool.request').length === 1)
  expect(await postToolResult(baseUrl, events[1]!.message!, { status: 'succeeded', observation: first })).toMatchObject({ status: 204 })
  await waitFor(() => events.filter((event) => event.type === 'tool.request').length === 2)
  expect(await postToolResult(baseUrl, events.filter((event) => event.type === 'tool.request')[1]!.message!, {
    status: 'rejected',
    message: '页面拒绝重复选择',
    failure: { code: 'OPTION_NOT_AVAILABLE' },
    observation: refreshed,
  })).toMatchObject({ status: 204 })
  await done
  expect(events.filter((event) => event.type === 'tool.request')).toHaveLength(2)
  expect(events).not.toContainEqual(expect.objectContaining({ type: 'task.failed' }))
})

it('does not send a stale old-handle recovery action to the page gateway twice', async () => {
  const first = selectObservation('observation-1')
  const refreshed = selectObservation('observation-2')
  const baseUrl = await start({
    model: new FakeToolCallingModel({ toolCalls: [
      [{ name: 'observe_page', args: {}, id: 'observe-old-handle' }],
      [{ name: 'execute_page_action', args: {
        action: { type: 'select', target: first.elements[1]!.handle, value: '每刻科技' },
        reason: '测试旧句柄首次恢复。',
      }, id: 'reject-old-handle' }],
      [{ name: 'execute_page_action', args: {
        action: { type: 'select', target: first.elements[1]!.handle, value: '每刻科技' },
        reason: '测试旧句柄重复恢复。',
      }, id: 'repeat-old-handle' }],
      [],
    ] }),
    toolTimeoutMs: 1_000,
  })
  const response = await fetch(`${baseUrl}/api/sessions/${session.sessionId}/runs`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ session, options: { mode: 'agent', model: 'deepseek-v4-pro', thinking: false } }),
  })
  const { events, done } = streamEvents(response)

  await waitFor(() => events.filter((event) => event.type === 'tool.request').length === 1)
  expect(await postToolResult(baseUrl, events[1]!.message!, { status: 'succeeded', observation: first })).toMatchObject({ status: 204 })
  await waitFor(() => events.filter((event) => event.type === 'tool.request').length === 2)
  expect(await postToolResult(baseUrl, events.filter((event) => event.type === 'tool.request')[1]!.message!, {
    status: 'stale', message: '页面已变化', observation: refreshed,
  })).toMatchObject({ status: 204 })

  await done
  expect(events.filter((event) => event.type === 'tool.request')).toHaveLength(2)
})

it('keeps same-name controls distinct when tracking recovered Agent actions', async () => {
  const first = duplicateNameObservation('observation-1')
  const refreshed = duplicateNameObservation('observation-2')
  const baseUrl = await start({
    model: new FakeToolCallingModel({ toolCalls: [
      [{ name: 'observe_page', args: {}, id: 'observe-duplicate-names' }],
      [{ name: 'execute_page_action', args: {
        action: { type: 'select', target: first.elements[0]!.handle, value: '每刻科技' },
        reason: '测试同名控件的首次选择。',
      }, id: 'reject-first-project' }],
      [{ name: 'execute_page_action', args: {
        action: { type: 'select', target: refreshed.elements[1]!.handle, value: '每刻科技' },
        reason: '测试同名控件的第二次选择。',
      }, id: 'execute-second-project' }],
      [],
    ] }),
    toolTimeoutMs: 1_000,
  })
  const response = await fetch(`${baseUrl}/api/sessions/${session.sessionId}/runs`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ session, options: { mode: 'agent', model: 'deepseek-v4-pro', thinking: false } }),
  })
  const { events, done } = streamEvents(response)

  await waitFor(() => events.filter((event) => event.type === 'tool.request').length === 1)
  expect(await postToolResult(baseUrl, events[1]!.message!, { status: 'succeeded', observation: first })).toMatchObject({ status: 204 })
  await waitFor(() => events.filter((event) => event.type === 'tool.request').length === 2)
  expect(await postToolResult(baseUrl, events.filter((event) => event.type === 'tool.request')[1]!.message!, {
    status: 'rejected', message: '第一个项目不可用', failure: { code: 'OPTION_NOT_AVAILABLE' }, observation: refreshed,
  })).toMatchObject({ status: 204 })
  await waitFor(() => events.filter((event) => event.type === 'tool.request').length === 3)
  expect(await postToolResult(baseUrl, events.filter((event) => event.type === 'tool.request')[2]!.message!, {
    status: 'succeeded', message: '第二个项目已选择', observation: refreshed,
  })).toMatchObject({ status: 204 })

  await done
  expect(events.filter((event) => event.type === 'tool.request')).toHaveLength(3)
})

it('routes a same-name action to its unique compatible descendant', async () => {
  const current = nestedDuplicateActionObservation()
  const generate = vi.spyOn(
    FakeToolCallingModel.prototype as unknown as { _generate: (...args: unknown[]) => unknown },
    '_generate',
  )
  const baseUrl = await start({
    model: new FakeToolCallingModel({ toolCalls: [
      [{ name: 'observe_page', args: {}, id: 'observe-nested-duplicate' }],
      [{ name: 'execute_page_action', args: {
        action: { type: 'input', target: current.elements[9]!.handle, value: '客户工作餐' },
        reason: '填写当前明细说明。',
      }, id: 'input-nested-duplicate' }],
      [],
    ] }),
    toolTimeoutMs: 1_000,
  })
  const response = await fetch(`${baseUrl}/api/sessions/${session.sessionId}/runs`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ session, options: { mode: 'agent', model: 'deepseek-v4-pro', thinking: false } }),
  })
  const { events, done } = streamEvents(response)
  const requests = () => events.filter((event) => event.type === 'tool.request')

  await waitFor(() => requests().length === 1)
  expect(await postToolResult(baseUrl, requests()[0]!.message!, { status: 'succeeded', observation: current })).toMatchObject({ status: 204 })
  await waitFor(() => requests().length === 2 || generate.mock.calls.length >= 3)

  expect(requests()).toHaveLength(2)
  expect(requests()[1]!.message).toMatchObject({
    type: 'page.execute.request',
    payload: { action: {
      type: 'input', target: current.elements[10]!.handle, value: '客户工作餐',
    } },
  })
  expect(await postToolResult(baseUrl, requests()[1]!.message!, {
    status: 'succeeded', message: '说明已填写', observation: current,
    dispatch: 'sent', effect: 'not-applicable', evidence: [{ kind: 'event-dispatched' }],
  })).toMatchObject({ status: 204 })
  await done

  expect(events).not.toContainEqual(expect.objectContaining({ type: 'task.failed' }))
})

it.each([
  ['the source exposes actions beyond click', (current: PageObservation) => {
    current.elements[9]!.affordances!.push({
      action: 'focus', source: 'native', evidence: [{ kind: 'native-element' }],
    })
    current.elements[9]!.availableActions!.push('focus')
  }],
  ['the compatible target is related by controls instead of contains', (current: PageObservation) => {
    current.elements[10]!.relation = 'controls'
  }],
  ['the source is an unsupported DOM boundary', (current: PageObservation) => {
    current.elements[9]!.unsupportedBoundary = { code: 'CROSS_ORIGIN_FRAME' }
  }],
  ['more than one compatible contained descendant exists', (current: PageObservation) => {
    current.elements.push({
      ...current.elements[10]!,
      handle: { ...current.elements[10]!.handle, elementId: 'second-description-editor' },
    })
  }],
] as const)('does not retarget a same-name action when %s', async (_case, arrange) => {
  const current = nestedDuplicateActionObservation()
  arrange(current)
  const generate = vi.spyOn(
    FakeToolCallingModel.prototype as unknown as { _generate: (...args: unknown[]) => unknown },
    '_generate',
  )
  const callsBeforeRun = generate.mock.calls.length
  const baseUrl = await start({
    model: new FakeToolCallingModel({ toolCalls: [
      [{ name: 'observe_page', args: {}, id: 'observe-unsafe-retarget' }],
      [{ name: 'execute_page_action', args: {
        action: { type: 'input', target: current.elements[9]!.handle, value: '客户工作餐' },
        reason: '填写当前明细说明。',
      }, id: 'input-unsafe-retarget' }],
      [],
    ] }),
    toolTimeoutMs: 1_000,
  })
  const response = await fetch(`${baseUrl}/api/sessions/${session.sessionId}/runs`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ session, options: { mode: 'agent', model: 'deepseek-v4-pro', thinking: false } }),
  })
  const { events, done } = streamEvents(response)
  const requests = () => events.filter((event) => event.type === 'tool.request')

  await waitFor(() => requests().length === 1)
  expect(await postToolResult(baseUrl, requests()[0]!.message!, { status: 'succeeded', observation: current })).toMatchObject({ status: 204 })
  await waitFor(() => requests().length === 2 || generate.mock.calls.length >= callsBeforeRun + 3)
  if (requests()[1]) {
    expect(await postToolResult(baseUrl, requests()[1]!.message!, {
      status: 'succeeded', message: '不应派发的动作', observation: current,
      dispatch: 'sent', effect: 'not-applicable', evidence: [{ kind: 'event-dispatched' }],
    })).toMatchObject({ status: 204 })
  }
  await done

  expect(requests()).toHaveLength(1)
})

it('does not accumulate recoverable failures across action types for one target', async () => {
  const first = observation('observation-1')
  const second = observation('observation-2')
  const baseUrl = await start({
    model: new FakeToolCallingModel({ toolCalls: [
      [{ name: 'observe_page', args: {}, id: 'observe-cross-action-recovery' }],
      [{ name: 'execute_page_action', args: {
        action: { type: 'click', target: first.elements[0]!.handle },
        reason: '测试点击恢复失败。',
      }, id: 'recover-click' }],
      [{ name: 'execute_page_action', args: {
        action: { type: 'input', target: second.elements[0]!.handle, value: '新的报销标题' },
        reason: '测试输入恢复失败。',
      }, id: 'recover-input' }],
      [],
    ] }),
    toolTimeoutMs: 1_000,
  })
  const response = await fetch(`${baseUrl}/api/sessions/${session.sessionId}/runs`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ session, options: { mode: 'agent', model: 'deepseek-v4-pro', thinking: false } }),
  })
  const { events, done } = streamEvents(response)

  await waitFor(() => events.filter((event) => event.type === 'tool.request').length === 1)
  expect(await postToolResult(baseUrl, events[1]!.message!, { status: 'succeeded', observation: first })).toMatchObject({ status: 204 })
  for (const [index, current] of [second, observation('observation-3')].entries()) {
    await waitFor(() => events.filter((event) => event.type === 'tool.request').length === index + 2)
    const request = events.filter((event) => event.type === 'tool.request')[index + 1]!.message!
    expect(await postToolResult(baseUrl, request, {
      status: 'rejected',
      message: '当前策略不可用',
      failure: { code: 'ELEMENT_NOT_INTERACTABLE' },
      observation: current,
    })).toMatchObject({ status: 204 })
  }

  await done
  expect(events.filter((event) => event.type === 'tool.request')).toHaveLength(3)
  expect(events).toContainEqual(expect.objectContaining({ type: 'task.ready_for_submit' }))
  expect(events).not.toContainEqual(expect.objectContaining({ type: 'task.failed' }))
})

it('waits for the user after two different same-action recovery strategies fail with one cause', async () => {
  const first = observation('observation-1')
  const second = observation('observation-2')
  const baseUrl = await start({
    model: new FakeToolCallingModel({ toolCalls: [
      [{ name: 'observe_page', args: {}, id: 'observe-recovery-limit' }],
      [{ name: 'execute_page_action', args: {
        action: { type: 'input', target: first.elements[0]!.handle, value: 'bad-one' },
        reason: '测试第一次输入恢复失败。',
      }, id: 'recover-one' }],
      [{ name: 'execute_page_action', args: {
        action: { type: 'input', target: second.elements[0]!.handle, value: 'bad-two' },
        reason: '测试第二次输入恢复失败。',
      }, id: 'recover-two' }],
      [],
    ] }),
    toolTimeoutMs: 1_000,
  })
  const response = await fetch(`${baseUrl}/api/sessions/${session.sessionId}/runs`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ session, options: { mode: 'agent', model: 'deepseek-v4-pro', thinking: false } }),
  })
  const { events, done } = streamEvents(response)

  await waitFor(() => events.filter((event) => event.type === 'tool.request').length === 1)
  expect(await postToolResult(baseUrl, events[1]!.message!, { status: 'succeeded', observation: first })).toMatchObject({ status: 204 })
  for (const [index, current] of [second, observation('observation-3')].entries()) {
    await waitFor(() => events.filter((event) => event.type === 'tool.request').length === index + 2)
    const request = events.filter((event) => event.type === 'tool.request')[index + 1]!.message!
    expect(await postToolResult(baseUrl, request, {
      status: 'rejected',
      message: '仍不能填写',
      failure: { code: 'ELEMENT_NOT_INTERACTABLE' },
      observation: current,
    })).toMatchObject({ status: 204 })
  }

  await done
  expect(events.filter((event) => event.type === 'tool.request')).toHaveLength(3)
  expect(events).not.toContainEqual(expect.objectContaining({ type: 'task.ready_for_submit' }))
  expect(events).not.toContainEqual(expect.objectContaining({ type: 'task.failed' }))
})

it('reports a resolved failed resume observation as incomplete', async () => {
  const core = new AgentCore()
  let task: ReturnType<AgentCore['offerRuntimeTask']>
  const channel = {
    offer: vi.fn(() => true),
    sendTool: vi.fn((_sessionId: string, message: ToolMessage) => {
      queueMicrotask(() => core.resolveRuntimeToolResult(task!, {
        protocolVersion: 1,
        sessionId: message.sessionId,
        requestId: message.requestId,
        type: 'page.observe.result',
        payload: { result: { status: 'failed', message: '页面暂不可观察', observation: null } },
      }))
      return true
    }),
    sendStatus: vi.fn(() => true),
    sendActivity: vi.fn(() => true),
    pause: vi.fn(),
    resume: vi.fn(),
  }
  task = core.offerRuntimeTask(session.sessionId, {
    mode: 'scripted', model: 'deepseek-v4-pro', thinking: false,
  }, channel)
  expect(task).not.toBeNull()
  core.takeoverRuntimeTask(task!, 2, channel)

  await core.resumeRuntimeTask(task!, channel)

  expect(channel.sendActivity).toHaveBeenLastCalledWith(
    session.sessionId,
    '重新观察未完成，请继续填写或发起新任务',
  )
})

it('emits a terminal failure when a page tool times out', async () => {
  const baseUrl = await start({
    model: new FakeToolCallingModel({ toolCalls: [[{ name: 'observe_page', args: {}, id: 'timeout-1' }]] }),
    toolTimeoutMs: 10,
  })
  const response = await fetch(`${baseUrl}/api/sessions/${session.sessionId}/runs`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      session,
      options: { mode: 'agent', model: 'deepseek-v4-pro', thinking: false },
    }),
  })
  const { events, done } = streamEvents(response)

  await done
  expect(events.at(-1)).toMatchObject({ type: 'task.failed', message: 'Tool request timed out' })
})

it('emits a terminal failure before issuing page tool request beyond the step limit', async () => {
  const maxSteps = 2
  const baseUrl = await start({
    model: new FakeToolCallingModel({ toolCalls: Array.from({ length: maxSteps + 1 }, (_, index) => [{
      name: 'observe_page', args: {}, id: `step-${index}`,
    }]) }),
    toolTimeoutMs: 1_000,
    maxSteps,
  })
  const response = await fetch(`${baseUrl}/api/sessions/${session.sessionId}/runs`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      session,
      options: { mode: 'agent', model: 'deepseek-v4-pro', thinking: false },
    }),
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

it('uses the request execution mode with an injected Agent model', async () => {
  const baseUrl = await start({
    model: new FakeToolCallingModel({ toolCalls: [[]] }),
    toolTimeoutMs: 1_000,
  })
  const response = await fetch(`${baseUrl}/api/sessions/${session.sessionId}/runs`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      session,
      options: { mode: 'agent', model: 'deepseek-v4-pro', thinking: false },
    }),
  })
  const { events, done } = streamEvents(response)
  await done
  expect(events).toEqual([
    { type: 'task.started', sessionId: session.sessionId },
    { type: 'task.ready_for_submit', sessionId: session.sessionId },
  ])
})

it('sends disabled thinking to an OpenAI-compatible provider', async () => {
  const previousApiKey = process.env.OPENAI_API_KEY
  const previousBaseUrl = process.env.OPENAI_BASE_URL
  let requestUrl = ''
  let requestBody: unknown
  const provider = createServer(async (request, response) => {
    requestUrl = request.url ?? ''
    let body = ''
    for await (const chunk of request) body += chunk
    requestBody = JSON.parse(body)
    response.setHeader('Content-Type', 'application/json')
    response.end(JSON.stringify({
      id: 'chatcmpl-demo', object: 'chat.completion', created: 0, model: 'deepseek-v4-pro',
      choices: [{ index: 0, message: { role: 'assistant', content: '已完成' }, finish_reason: 'stop' }],
    }))
  })
  servers.push(provider)
  await new Promise<void>((resolve) => provider.listen(0, '127.0.0.1', resolve))
  const providerPort = (provider.address() as AddressInfo).port
  process.env.OPENAI_API_KEY = 'test-key'
  process.env.OPENAI_BASE_URL = `http://127.0.0.1:${providerPort}`
  try {
    const baseUrl = await start({ toolTimeoutMs: 1_000 })
    const response = await fetch(`${baseUrl}/api/sessions/${session.sessionId}/runs`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        session,
        options: { mode: 'agent', model: 'deepseek-v4-pro', thinking: false },
      }),
    })
    const { events, done } = streamEvents(response)
    await done
    expect(requestUrl).toContain('/chat/completions')
    expect(requestBody).toMatchObject({ thinking: { type: 'disabled' } })
    expect(events.at(-1)?.type).toBe('task.ready_for_submit')
  } finally {
    if (previousApiKey === undefined) delete process.env.OPENAI_API_KEY
    else process.env.OPENAI_API_KEY = previousApiKey
    if (previousBaseUrl === undefined) delete process.env.OPENAI_BASE_URL
    else process.env.OPENAI_BASE_URL = previousBaseUrl
  }
})

it('uses the allowlisted per-run DeepSeek model', async () => {
  const previousApiKey = process.env.OPENAI_API_KEY
  const previousBaseUrl = process.env.OPENAI_BASE_URL
  let requestBody: unknown
  const provider = createServer(async (request, response) => {
    let body = ''
    for await (const chunk of request) body += chunk
    requestBody = JSON.parse(body)
    response.setHeader('Content-Type', 'application/json')
    response.end(JSON.stringify({
      id: 'chatcmpl-demo', object: 'chat.completion', created: 0, model: 'deepseek-v4-flash',
      choices: [{ index: 0, message: { role: 'assistant', content: '已完成' }, finish_reason: 'stop' }],
    }))
  })
  servers.push(provider)
  await new Promise<void>((resolve) => provider.listen(0, '127.0.0.1', resolve))
  const providerPort = (provider.address() as AddressInfo).port
  process.env.OPENAI_API_KEY = 'test-key'
  process.env.OPENAI_BASE_URL = `http://127.0.0.1:${providerPort}`
  try {
    const baseUrl = await start({ toolTimeoutMs: 1_000 })
    const response = await fetch(`${baseUrl}/api/sessions/${session.sessionId}/runs`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        session,
        options: { mode: 'agent', model: 'deepseek-v4-flash', thinking: false },
      }),
    })
    expect(response.status).toBe(200)
    const { events, done } = streamEvents(response)
    await done
    expect(requestBody).toMatchObject({
      model: 'deepseek-v4-flash',
      thinking: { type: 'disabled' },
    })
    expect(events.at(-1)?.type).toBe('task.ready_for_submit')
  } finally {
    if (previousApiKey === undefined) delete process.env.OPENAI_API_KEY
    else process.env.OPENAI_API_KEY = previousApiKey
    if (previousBaseUrl === undefined) delete process.env.OPENAI_BASE_URL
    else process.env.OPENAI_BASE_URL = previousBaseUrl
  }
})

it('explicitly enables DeepSeek thinking for an Agent run', async () => {
  const previousApiKey = process.env.OPENAI_API_KEY
  const previousBaseUrl = process.env.OPENAI_BASE_URL
  let requestBody: unknown
  const provider = createServer(async (request, response) => {
    let body = ''
    for await (const chunk of request) body += chunk
    requestBody = JSON.parse(body)
    response.setHeader('Content-Type', 'application/json')
    response.end(JSON.stringify({
      id: 'chatcmpl-demo', object: 'chat.completion', created: 0, model: 'deepseek-v4-pro',
      choices: [{ index: 0, message: { role: 'assistant', content: '已完成' }, finish_reason: 'stop' }],
    }))
  })
  servers.push(provider)
  await new Promise<void>((resolve) => provider.listen(0, '127.0.0.1', resolve))
  const providerPort = (provider.address() as AddressInfo).port
  process.env.OPENAI_API_KEY = 'test-key'
  process.env.OPENAI_BASE_URL = `http://127.0.0.1:${providerPort}`
  try {
    const baseUrl = await start({ toolTimeoutMs: 1_000 })
    const response = await fetch(`${baseUrl}/api/sessions/${session.sessionId}/runs`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        session,
        options: { mode: 'agent', model: 'deepseek-v4-pro', thinking: true },
      }),
    })
    const { events, done } = streamEvents(response)
    await done
    expect(requestBody).toMatchObject({ thinking: { type: 'enabled' } })
    expect(events.at(-1)?.type).toBe('task.ready_for_submit')
  } finally {
    if (previousApiKey === undefined) delete process.env.OPENAI_API_KEY
    else process.env.OPENAI_API_KEY = previousApiKey
    if (previousBaseUrl === undefined) delete process.env.OPENAI_BASE_URL
    else process.env.OPENAI_BASE_URL = previousBaseUrl
  }
})
