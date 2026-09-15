import { expect, it, vi } from 'vitest'
import WebSocket from 'ws'
import { createAgentServer } from '../src/server/server.js'
import { AgentCore } from '../src/server/agent.js'
import { readFileSync } from 'node:fs'

type RoutingConnection = Awaited<ReturnType<typeof connectRoutingSocket>>

const connectRoutingSocket = async (server: ReturnType<typeof createAgentServer>, pageId: string) => {
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('No port')
  const ws = new WebSocket(`ws://127.0.0.1:${address.port}/runtime?token=test`, { origin: 'http://127.0.0.1:5173' })
  const messages: any[] = []
  const closes: { code: number | undefined, reason: string }[] = []
  ws.on('message', (raw) => { console.log('raw-sdk-message', raw.toString()); messages.push(JSON.parse(raw.toString())) })
  ws.on('close', (code, reason) => closes.push({ code, reason: reason.toString() }))
  await new Promise<void>((resolve, reject) => { ws.once('open', resolve); ws.once('error', reject) })
  const send = (message: object) => ws.send(JSON.stringify({ protocolVersion: 3, messageId: crypto.randomUUID(), ...message }))
  send({ type: 'sdk.hello', sdkVersion: 'm2a', page: { url: `https://${pageId}.example/`, title: pageId, viewport: { width: 800, height: 600 } } })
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

it.each([['agent', 'agent'], ['scripted', 'agent'], ['agent', 'scripted'], ['scripted', 'scripted']])('keeps completed and simultaneous %s / %s tasks on their requesting sockets', async (modeA, modeB) => {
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
      if (mode === 'agent') { p.send({ type: 'run.start', workspaceId: p.pageId, mode, model: 'deepseek-v4-flash', thinking: false, taskInput: label }); return }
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
    if (modeB === 'agent') expect(firstB.summary).toContain('B-after-A')
    expect(a.messages.filter((m) => m.type === 'task.offered')).toHaveLength(1)
    await Promise.all([start(a, 'A-concurrent', modeA), start(b, 'B-concurrent', modeB)])
    const [oa, ob] = await Promise.all([finish(a, 2), finish(b, 2)])
    if (modeA === 'agent') expect(oa.summary).toContain('A-concurrent')
    if (modeB === 'agent') expect(ob.summary).toContain('B-concurrent')
    expect(oa.taskId).not.toBe(ob.taskId)
    expect(run.mock.calls.length + scripted.mock.calls.length).toBe(4)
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
