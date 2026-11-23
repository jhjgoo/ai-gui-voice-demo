import { expect, it, vi } from 'vitest'
import WebSocket from 'ws'
import { createAgentServer } from '../src/server/server.js'
import { AgentCore } from '../src/server/agent.js'
import { readFileSync } from 'node:fs'

type RoutingConnection = Awaited<ReturnType<typeof connectRoutingSocket>>

const connectRoutingSocket = async (server: ReturnType<typeof createAgentServer>, pageId: string, sdkVersion = 'm2a') => {
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('No port')
  const ws = new WebSocket(`ws://127.0.0.1:${address.port}/runtime?token=test`, { origin: 'http://127.0.0.1:5173' })
  const messages: any[] = []
  const closes: { code: number | undefined, reason: string }[] = []
  ws.on('message', (raw) => { console.log('raw-sdk-message', raw.toString()); messages.push(JSON.parse(raw.toString())) })
  ws.on('close', (code, reason) => closes.push({ code, reason: reason.toString() }))
  await new Promise<void>((resolve, reject) => { ws.once('open', resolve); ws.once('error', reject) })
  const send = (message: object) => ws.send(JSON.stringify({ protocolVersion: 3, messageId: crypto.randomUUID(), ...message }))
  send({ type: 'sdk.hello', sdkVersion, page: { url: `https://${pageId}.example/`, title: pageId, viewport: { width: 800, height: 600 } } })
  send({ type: 'page.register', pageId })
  await expect.poll(() => messages.some((m) => m.type === 'page.registered')).toBe(true)
  return { ws, messages, closes, send, pageId }
}

const offerRoutingTask = async (connection: RoutingConnection, taskInput: string, mode = 'agent') => {
  connection.send({ type: 'run.start', workspaceId: connection.pageId, mode, model: 'deepseek-v4-flash', thinking: false, taskInput })
  await expect.poll(() => connection.messages.some((m) => m.type === 'task.offered')).toBe(true)
  return connection.messages.filter((m) => m.type === 'task.offered').at(-1)!
}

const acceptRoutingTask = async (connection: RoutingConnection, offer: { taskId: string }, status = 'ready_for_submit') => {
  connection.send({ type: 'task.accepted', taskId: offer.taskId, pageId: connection.pageId })
  await expect.poll(() => connection.messages.some((m) => m.type === 'task.status' && m.status === status)).toBe(true)
  return connection.messages.filter((m) => m.type === 'task.status' && m.status === status).at(-1)!
}

const waitForRoutingMessage = async (connection: RoutingConnection, type: string) => {
  await expect.poll(() => connection.messages.some((m) => m.type === type)).toBe(true)
  return connection.messages.find((m) => m.type === type)!
}

const waitForLatestRoutingMessage = async (connection: RoutingConnection, type: string, minimum = 1) => {
  await expect.poll(() => connection.messages.filter((m) => m.type === type).length).toBeGreaterThanOrEqual(minimum)
  return connection.messages.filter((m) => m.type === type).at(-1)!
}

const observeResultFor = (request: Record<string, any>, pageId: string, observationId: string) => ({
  type: 'tool.result',
  sessionId: request.sessionId,
  pageId,
  requestId: request.requestId,
  pageRevision: request.pageRevision,
  payload: { result: { type: 'page.observe.result', payload: { result: {
    status: 'succeeded',
    observation: {
      page: {
        runtimeId: `runtime-${pageId}`, documentId: `doc-${pageId}`, observationId,
        pageRevision: request.pageRevision, url: `https://${pageId}.example/`, title: pageId,
      },
      state: 'ready', content: '', elements: [], validationErrors: [],
    },
  } } } },
})

it.each(['task', 'tools', 'ready'])('ignores A cancellation-timeout receipts on the same socket during B %s', async nextPhase => {
  const run = vi.spyOn(AgentCore.prototype, 'run').mockImplementation(async context => {
    context.emit({ type: 'task.started', sessionId: context.session.sessionId })
    try {
      const pending = context.gateway.request(context.session.sessionId, { type: 'page.observe.request', payload: {} })
      const [request] = context.gateway.drain(context.session.sessionId)
      if (request) context.emit({ type: 'tool.request', message: request })
      await pending
      context.emit({ type: 'task.ready_for_submit', sessionId: context.session.sessionId })
    } catch {
      return
    }
  })
  const server = createAgentServer({ validateBootstrapToken: () => true, toolTimeoutMs: 30_000 })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  let connection: RoutingConnection | undefined
  try {
    connection = await connectRoutingSocket(server, 'cancel-reuse')
    const offer = await offerRoutingTask(connection, 'A')
    const started = await acceptRoutingTask(connection, offer, 'executing')
    const oldRequest = await waitForRoutingMessage(connection, 'tool.request')
    connection.send({ type: 'task.cancel', sessionId: started.sessionId })
    await expect.poll(() => connection!.messages.some(message => message.status === 'cancelled'), { timeout: 7_000 }).toBe(true)
    connection.send({ type: 'run.start', workspaceId: connection.pageId, mode: 'agent', model: 'deepseek-v4-flash', thinking: false, taskInput: 'B' })
    const nextOffer = await waitForLatestRoutingMessage(connection, 'task.offered', 2)
    if (nextPhase === 'task') connection.send(observeResultFor(oldRequest, connection.pageId, 'late-a'))
    connection.send({ type: 'task.accepted', taskId: nextOffer.taskId, pageId: connection.pageId })
    const nextRequest = await waitForLatestRoutingMessage(connection, 'tool.request', 2)
    if (nextPhase === 'tools') connection.send(observeResultFor(oldRequest, connection.pageId, 'late-a'))
    connection.send(observeResultFor(nextRequest, connection.pageId, 'current-b'))
    await expect.poll(() => connection!.messages.some(message => message.sessionId === nextRequest.sessionId && message.status === 'ready_for_submit')).toBe(true)
    if (nextPhase === 'ready') {
      connection.send(observeResultFor(oldRequest, connection.pageId, 'late-a'))
      connection.send({ type: 'run.start', workspaceId: connection.pageId, mode: 'agent', model: 'deepseek-v4-flash', thinking: false, taskInput: 'C' })
      await waitForLatestRoutingMessage(connection, 'task.offered', 3)
    }
    expect(connection.closes).toEqual([])
  } finally {
    connection?.ws.terminate()
    await new Promise<void>(resolve => server.close(() => resolve()))
    run.mockRestore()
  }
}, 15_000)

it.each([['agent', 'agent'], ['scripted', 'agent'], ['agent', 'scripted'], ['scripted', 'scripted'], ['jev', 'agent'], ['agent', 'jev'], ['jev', 'jev']])('keeps completed and simultaneous %s / %s tasks on their requesting sockets', async (modeA, modeB) => {
  const run = vi.spyOn(AgentCore.prototype, 'run').mockImplementation(async (context) => {
    context.emit({ type: 'task.ready_for_submit', sessionId: context.session.sessionId })
  })
  const scripted = vi.spyOn(AgentCore.prototype, 'runScripted').mockImplementation(async (context) => {
    context.emit({ type: 'task.ready_for_submit', sessionId: context.session.sessionId })
  })
  const server = createAgentServer({ validateBootstrapToken: () => true })
  const sockets: WebSocket[] = []
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('No port')
  const connect = async (pageId: string) => {
    const ws = new WebSocket(`ws://127.0.0.1:${address.port}/runtime?token=test`, { origin: 'http://127.0.0.1:5173' })
    sockets.push(ws)
    const messages: any[] = []
    ws.on('message', (raw) => messages.push(JSON.parse(raw.toString())))
    await new Promise<void>((resolve, reject) => { ws.once('open', resolve); ws.once('error', reject) })
    const send = (message: object) => ws.send(JSON.stringify({ protocolVersion: 3, messageId: crypto.randomUUID(), ...message }))
    send({ type: 'sdk.hello', sdkVersion: 'm2a', page: { url: `https://${pageId}.example/`, title: pageId, viewport: { width: 800, height: 600 } } })
    send({ type: 'page.register', pageId })
    await expect.poll(() => messages.some((m) => m.type === 'page.registered')).toBe(true)
    return { ws, messages, send, pageId }
  }
  try {
    const a = await connect('runtime')
    const start = async (p: Awaited<ReturnType<typeof connect>>, label: string, mode: string) => {
      if (mode !== 'scripted') { p.send({ type: 'run.start', workspaceId: p.pageId, mode, model: 'deepseek-v4-flash', thinking: false, taskInput: label }); return }
      const form = JSON.parse(readFileSync('fixtures/form-session.json', 'utf8'))
      form.sessionId = crypto.randomUUID()
      const response = await fetch(`http://127.0.0.1:${address.port}/demo/scripted-runs`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ formSession: JSON.stringify(form) }) })
      expect(response.ok).toBe(true)
      const { runRef } = await response.json() as { runRef: string }
      p.send({ type: 'run.start', workspaceId: p.pageId, mode, runRef })
    }
    const finish = async (p: Awaited<ReturnType<typeof connect>>, count: number) => {
      await expect.poll(() => p.messages.filter((m) => m.type === 'task.offered').length).toBe(count)
      const offer = p.messages.filter((m) => m.type === 'task.offered').at(-1)
      p.send({ type: 'task.accepted', taskId: offer.taskId, pageId: p.pageId })
      await expect.poll(() => p.messages.filter((m) => m.type === 'task.status' && m.status === 'ready_for_submit').length).toBe(count)
      return offer
    }
    await start(a, 'A-first', modeA)
    await finish(a, 1)
    const b = await connect('bookmark')
    await start(b, 'B-after-A', modeB)
    const firstB = await finish(b, 1)
    if (modeB !== 'scripted') expect(firstB.summary).toContain('B-after-A')
    expect(a.messages.filter((m) => m.type === 'task.offered')).toHaveLength(1)
    await Promise.all([start(a, 'A-concurrent', modeA), start(b, 'B-concurrent', modeB)])
    const [oa, ob] = await Promise.all([finish(a, 2), finish(b, 2)])
    if (modeA !== 'scripted') expect(oa.summary).toContain('A-concurrent')
    if (modeB !== 'scripted') expect(ob.summary).toContain('B-concurrent')
    expect(oa.taskId).not.toBe(ob.taskId)
    expect(run.mock.calls.length + scripted.mock.calls.length).toBe(4)
    for (const [context] of run.mock.calls) {
      expect(context.runOptions.mode).toBe(context.taskInput?.startsWith('A-') ? modeA : modeB)
    }
  } finally {
    for (const socket of sockets) socket.terminate()
    await new Promise<void>((resolve) => server.close(() => resolve()))
    run.mockRestore()
    scripted.mockRestore()
  }
})

it('resumes a paused socket without crossing another socket that starts while A waits', async () => {
  let pausedCallSeen = false
  const run = vi.spyOn(AgentCore.prototype, 'run').mockImplementation(async (context) => {
    if (!pausedCallSeen) {
      pausedCallSeen = true
      context.emit({ type: 'task.started', sessionId: context.session.sessionId })
      try {
        const pending = context.gateway.request(context.session.sessionId, { type: 'page.observe.request', payload: {} })
        const [request] = context.gateway.drain(context.session.sessionId)
        if (request) context.emit({ type: 'tool.request', message: request })
        await pending
      } catch {
        context.terminal = true
        context.waitingForUser = true
      }
      return
    }
    context.emit({ type: 'task.ready_for_submit', sessionId: context.session.sessionId })
    console.log('resume-run-ready', context.taskInput, context.terminal, context.waitingForUser)
  })
  const server = createAgentServer({ validateBootstrapToken: () => true })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  let a!: RoutingConnection
  let b!: RoutingConnection
  try {
    a = await connectRoutingSocket(server, 'page-a')
    const offerA = await offerRoutingTask(a, 'A waiting task')
    a.send({ type: 'task.accepted', taskId: offerA.taskId, pageId: a.pageId })
    const pausedObserve = await waitForRoutingMessage(a, 'tool.request')
    a.send({ type: 'user.takeover', sessionId: pausedObserve.sessionId, pageId: a.pageId, pageRevision: 2, eventType: 'input', isTrusted: true, target: { elementId: 'title' } })
    await expect.poll(() => a.messages.some((m) => m.type === 'task.paused')).toBe(true)

    b = await connectRoutingSocket(server, 'page-b')
    const offerB = await offerRoutingTask(b, 'B independent task')
    const statusB = await acceptRoutingTask(b, offerB)
    expect(statusB.sessionId).not.toBe(offerA.taskId)
    expect(a.messages.filter((m) => m.type === 'task.offered')).toHaveLength(1)

    a.send({ type: 'task.resume', sessionId: pausedObserve.sessionId })
    const resumedTool = await waitForLatestRoutingMessage(a, 'tool.request', 2)
    expect(resumedTool).toMatchObject({ sessionId: pausedObserve.sessionId })
    a.send(observeResultFor(resumedTool, a.pageId, 'obs-a-resumed'))
    await expect.poll(() => a.messages.some((m) => m.type === 'task.status' && m.status === 'ready_for_submit')).toBe(true)
    expect(b.messages.filter((m) => m.type === 'task.offered')).toHaveLength(1)
  } finally {
    for (const connection of [a, b]) connection?.ws.terminate()
    await new Promise<void>((resolve) => server.close(() => resolve()))
    run.mockRestore()
  }
})

it('reports a rejected user-answer resume as one failed task and keeps the server available', async () => {
  const run = vi.spyOn(AgentCore.prototype, 'run').mockImplementation(async (context) => {
    context.waitingForUser = true
    context.runtimeStatus?.('waiting_user')
  })
  const resume = vi.spyOn(AgentCore.prototype, 'resumeRuntimeTask').mockRejectedValue(new Error('Invalid task material patch'))
  const server = createAgentServer({ validateBootstrapToken: () => true })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  let connection: RoutingConnection | undefined
  try {
    connection = await connectRoutingSocket(server, 'resume-error')
    const offer = await offerRoutingTask(connection, '回答后继续')
    const waiting = await acceptRoutingTask(connection, offer, 'waiting_user')
    connection.send({ type: 'user.answer', sessionId: waiting.sessionId, questionId: 'gap-title', value: '标题', source: 'free_text' })

    await expect.poll(() => connection!.messages.some((message) => message.type === 'task.status' && message.status === 'failed')).toBe(true)
    expect((await fetch(`http://127.0.0.1:${(server.address() as { port: number }).port}/health`)).ok).toBe(true)
    connection.send({ type: 'run.start', workspaceId: connection.pageId, mode: 'agent', model: 'deepseek-v4-flash', thinking: false, taskInput: '下一任务' })
    await expect.poll(() => connection!.messages.filter((message) => message.type === 'task.offered').length).toBe(2)
  } finally {
    connection?.ws.terminate()
    await new Promise<void>((resolve) => server.close(() => resolve()))
    run.mockRestore()
    resume.mockRestore()
  }
})

it('lets B finish after A cancels its accepted task', async () => {
  const run = vi.spyOn(AgentCore.prototype, 'run').mockImplementation(async (context) => {
    context.emit({ type: 'task.started', sessionId: context.session.sessionId })
    if (context.taskInput?.startsWith('A')) {
      try {
        const pending = context.gateway.request(context.session.sessionId, { type: 'page.observe.request', payload: {} })
        const [request] = context.gateway.drain(context.session.sessionId)
        if (request) context.emit({ type: 'tool.request', message: request })
        await pending
      } catch {
        return
      }
    }
    context.emit({ type: 'task.ready_for_submit', sessionId: context.session.sessionId })
  })
  const server = createAgentServer({ validateBootstrapToken: () => true })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  let a!: RoutingConnection
  let b!: RoutingConnection
  try {
    a = await connectRoutingSocket(server, 'page-a')
    const offerA = await offerRoutingTask(a, 'A cancellable task')
    const statusA = await acceptRoutingTask(a, offerA, 'executing')
    const cancellingObserve = await waitForRoutingMessage(a, 'tool.request')
    a.send({ type: 'task.cancel', sessionId: statusA.sessionId })
    a.send(observeResultFor(cancellingObserve, a.pageId, 'obs-a-cancel'))
    await expect.poll(() => a.messages.some((m) => m.type === 'task.status' && m.status === 'cancelled')).toBe(true)
    expect(cancellingObserve.sessionId).toBe(statusA.sessionId)

    b = await connectRoutingSocket(server, 'page-b')
    const offerB = await offerRoutingTask(b, 'B independent task')
    const statusB = await acceptRoutingTask(b, offerB)
    expect(statusB.sessionId).not.toBe(statusA.sessionId)
    expect(a.messages.filter((m) => m.type === 'task.offered')).toHaveLength(1)
    expect(b.messages.filter((m) => m.type === 'task.offered')).toHaveLength(1)
  } finally {
    for (const connection of [a, b]) connection?.ws.terminate()
    await new Promise<void>((resolve) => server.close(() => resolve()))
    run.mockRestore()
  }
})

it('keeps B independent after A disconnects from its accepted task', async () => {
  const run = vi.spyOn(AgentCore.prototype, 'run').mockImplementation(async (context) => {
    context.emit({ type: 'task.started', sessionId: context.session.sessionId })
    if (context.taskInput?.startsWith('A')) await new Promise(() => {})
    context.emit({ type: 'task.ready_for_submit', sessionId: context.session.sessionId })
  })
  const server = createAgentServer({ validateBootstrapToken: () => true })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  let a!: RoutingConnection
  let b!: RoutingConnection
  try {
    a = await connectRoutingSocket(server, 'page-a')
    const offerA = await offerRoutingTask(a, 'A disconnect task')
    await acceptRoutingTask(a, offerA, 'executing')
    a.ws.terminate()
    await expect.poll(() => a.closes.length).toBeGreaterThan(0)

    b = await connectRoutingSocket(server, 'page-b')
    const offerB = await offerRoutingTask(b, 'B independent task')
    const statusB = await acceptRoutingTask(b, offerB)
    expect(statusB.sessionId).not.toBe(offerA.taskId)
    expect(a.messages.filter((m) => m.type === 'task.offered')).toHaveLength(1)
    expect(b.messages.filter((m) => m.type === 'task.offered')).toHaveLength(1)
  } finally {
    for (const connection of [a, b]) connection?.ws.terminate()
    await new Promise<void>((resolve) => server.close(() => resolve()))
    run.mockRestore()
  }
})

it('rejects cross-socket acceptance and late results without stopping the owning task', async () => {
  const run = vi.spyOn(AgentCore.prototype, 'run').mockImplementation(async (context) => {
    if (context.taskInput?.startsWith('B')) {
      await new Promise((resolve) => setTimeout(resolve, 30))
      context.emit({ type: 'task.ready_for_submit', sessionId: context.session.sessionId })
    }
  })
  const server = createAgentServer({ validateBootstrapToken: () => true })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  let a!: RoutingConnection
  let b!: RoutingConnection
  try {
    a = await connectRoutingSocket(server, 'page-a')
    b = await connectRoutingSocket(server, 'page-b')
    const offerA = await offerRoutingTask(a, 'A task')
    const offerB = await offerRoutingTask(b, 'B task')

    a.send({ type: 'task.accepted', taskId: offerB.taskId, pageId: a.pageId })
    await expect.poll(() => a.closes.some((close) => close.code === 1008)).toBe(true)

    const statusB = await acceptRoutingTask(b, offerB)
    a.send({
      type: 'tool.result',
      sessionId: statusB.sessionId,
      pageId: a.pageId,
      requestId: 'late-request',
      pageRevision: 1,
      payload: { result: { type: 'page.observe.result', payload: { result: {
        status: 'succeeded', observation: null,
      } } } },
    })
    await expect.poll(() => a.closes.length).toBeGreaterThan(0)
    await expect.poll(() => b.messages.some((m) => m.type === 'task.status' && m.status === 'ready_for_submit')).toBe(true)
    expect(statusB.sessionId).not.toBe(offerA.taskId)
  } finally {
    for (const connection of [a, b]) connection?.ws.terminate()
    await new Promise<void>((resolve) => server.close(() => resolve()))
    run.mockRestore()
  }
})


it('only sends execution snapshots to SDKs advertising metrics support', async () => {
  const execution = { sequence: 1, engine: 'jev' as const, jevCalls: 2, jevAccepted: 1, jevActions: 3,
    llmPlanCalls: 1, llmRecoverCalls: 0, llmVerifyCalls: 0 }
  const run = vi.spyOn(AgentCore.prototype, 'run').mockImplementation(async context => {
    context.activity?.('执行统计', execution)
    context.emit({ type: 'task.ready_for_submit', sessionId: context.session.sessionId })
  })
  const server = createAgentServer({ validateBootstrapToken: () => true })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  const connections: RoutingConnection[] = []
  try {
    for (const [pageId, version] of [['old-sdk', 'm2a'], ['new-sdk', 'm2a-jev-metrics-v1']]) {
      const connection = await connectRoutingSocket(server, pageId!, version)
      connections.push(connection)
      const offer = await offerRoutingTask(connection, 'test metrics', 'jev')
      await acceptRoutingTask(connection, offer)
      const activity = connection.messages.find(m => m.type === 'activity.append' && m.activity.text === '执行统计')
      expect(activity).toBeDefined()
      expect(activity.activity.execution).toEqual(version === 'm2a' ? undefined : execution)
    }
  } finally {
    connections.forEach(c => c.ws.terminate())
    await new Promise<void>(resolve => server.close(() => resolve()))
    run.mockRestore()
  }
})

it('routes a waiting task amendment separately from question answers', async () => {
  const run = vi.spyOn(AgentCore.prototype, 'run').mockImplementation(async context => {
    context.waitingForUser = true
    context.runtimeStatus?.('waiting_user')
  })
  const resume = vi.spyOn(AgentCore.prototype, 'resumeRuntimeTask').mockResolvedValue()
  const server = createAgentServer({ validateBootstrapToken: () => true })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  let connection: RoutingConnection | undefined
  try {
    connection = await connectRoutingSocket(server, 'amendment')
    const offer = await offerRoutingTask(connection, 'Fill two records', 'jev')
    const waiting = await acceptRoutingTask(connection, offer, 'waiting_user')
    connection.send({ type: 'task.resume', sessionId: waiting.sessionId, amendment: 'Change the second amount to 25' })
    await expect.poll(() => resume.mock.calls.length).toBe(1)
    expect(resume.mock.calls[0]!.slice(2)).toEqual([undefined, undefined, 'Change the second amount to 25'])
  } finally {
    connection?.ws.terminate()
    await new Promise<void>(resolve => server.close(() => resolve()))
    run.mockRestore(); resume.mockRestore()
  }
})


it.each(['agent', 'jev'])('accepts a prompt %s answer while the previous run is still flushing telemetry', async mode => {
  let finishFlush!: () => void
  const flush = new Promise<void>(resolve => { finishFlush = resolve })
  const run = vi.spyOn(AgentCore.prototype, 'run').mockImplementation(async context => {
    context.waitingForUser = true
    context.runtimeStatus?.('waiting_user')
    await flush
  })
  const resume = vi.spyOn(AgentCore.prototype, 'resumeRuntimeTask').mockImplementation(async (task, channel) => {
    task.context.waitingForUser = true
    channel.sendStatus(task.context.session.sessionId, 'waiting_user')
  })
  const server = createAgentServer({ validateBootstrapToken: () => true })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  let connection: RoutingConnection | undefined
  try {
    connection = await connectRoutingSocket(server, `fast-${mode}`)
    const offer = await offerRoutingTask(connection, 'Reply promptly', mode)
    const waiting = await acceptRoutingTask(connection, offer, 'waiting_user')
    connection.send({ type: 'user.answer', sessionId: waiting.sessionId, questionId: 'valid-question', value: 'supplied', source: 'free_text' })
    await expect.poll(() => resume.mock.calls.length).toBe(1)
    expect(connection.closes).toHaveLength(0)
  } finally {
    finishFlush(); connection?.ws.terminate()
    await new Promise<void>(resolve => server.close(() => resolve()))
    run.mockRestore(); resume.mockRestore()
  }
})
it('an earlier resume finalizer cannot remove the session of a later prompt answer', async () => {
  let endFirst!: () => void, endSecond!: () => void
  const first = new Promise<void>(resolve => { endFirst = resolve })
  const second = new Promise<void>(resolve => { endSecond = resolve })
  const run = vi.spyOn(AgentCore.prototype, 'run').mockImplementation(async context => {
    context.waitingForUser = true; context.runtimeStatus?.('waiting_user')
  })
  let calls = 0
  const resume = vi.spyOn(AgentCore.prototype, 'resumeRuntimeTask').mockImplementation(async (task, channel) => {
    const round = ++calls
    task.context.waitingForUser = round === 1
    channel.sendStatus(task.context.session.sessionId, round === 1 ? 'waiting_user' : 'executing')
    if (round === 1) await first
    else { await second; channel.sendActivity(task.context.session.sessionId, 'Second answer finished'); task.context.waitingForUser = true; channel.sendStatus(task.context.session.sessionId, 'waiting_user') }
  })
  const server = createAgentServer({ validateBootstrapToken: () => true })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  let connection: RoutingConnection | undefined
  try {
    connection = await connectRoutingSocket(server, 'two-prompt-answers')
    const offer = await offerRoutingTask(connection, 'Two answers', 'jev')
    const waiting = await acceptRoutingTask(connection, offer, 'waiting_user')
    connection.send({ type: 'user.answer', sessionId: waiting.sessionId, questionId: 'one', value: 'first', source: 'free_text' })
    await expect.poll(() => connection!.messages.filter(m => m.type === 'task.status' && m.status === 'waiting_user').length).toBe(2)
    connection.send({ type: 'user.answer', sessionId: waiting.sessionId, questionId: 'two', value: 'second', source: 'free_text' })
    await expect.poll(() => calls).toBe(2)
    endFirst(); await new Promise(resolve => setTimeout(resolve, 20)); endSecond()
    await expect.poll(() => connection!.messages.some(m => m.type === 'activity.append' && m.activity.text === 'Second answer finished')).toBe(true)
    expect(connection.closes).toHaveLength(0)
  } finally {
    endFirst(); endSecond(); connection?.ws.terminate()
    await new Promise<void>(resolve => server.close(() => resolve()))
    run.mockRestore(); resume.mockRestore()
  }
})
