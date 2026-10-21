import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { randomUUID, timingSafeEqual } from 'node:crypto'
import { pathToFileURL } from 'node:url'
import { WebSocket, WebSocketServer } from 'ws'
import {
  toolResultMessageSchema,
  type AgentEvent,
  type RunOptions,
} from '../shared/protocol.js'
import { createMaycurExpenseScript } from '../demo/maycur-expense-script.js'
import { formSessionSchema, runRequestSchema, type FormSession } from '../demo/maycur-form-session.js'
import { travelExpenseSessionSchema, type TravelExpenseSession } from '../demo/travel-expense-session.js'
import { runtimeMessageSchema, type RuntimeMessage } from '../shared/runtime-protocol.js'
import { AgentCore, type AgentCoreOptions, type RunContext, type RuntimeTask, type RuntimeTaskChannel, type RuntimeUserAnswer, type ScriptedRunner } from './agent.js'
import { ExecutionChannel } from './execution-channel.js'
import { createServerLogger } from './server-logger.js'
import { modelObserverRegistry, type ModelObserverRegistry } from './model-observer.js'

const allowedOrigin = process.env.MAYCUR_ALLOWED_ORIGIN ?? 'http://127.0.0.1:5173'

const demoAllowsAnyOrigin = () =>
  process.env.DEMO_RUNTIME_AUTH === 'disabled'
  && process.env.DEMO_ALLOW_ANY_ORIGIN === '1'

const originAllowed = (origin: string | undefined) =>
  demoAllowsAnyOrigin() || origin === allowedOrigin

export type AgentServerOptions = AgentCoreOptions & {
  validateBootstrapToken?: (token: string) => boolean
}

const m1DefaultRunOptions: RunOptions = {
  mode: 'scripted', model: 'deepseek-v4-pro', thinking: false,
}

const validateEnvironmentBootstrapToken = (token: string): boolean => {
  const configured = process.env.MAYCUR_RUNTIME_BOOTSTRAP_TOKEN
  if (!configured || Buffer.byteLength(configured) < 32) return false
  const expected = Buffer.from(configured)
  const supplied = Buffer.from(token)
  return supplied.length === expected.length && timingSafeEqual(supplied, expected)
}

const withCors = (request: IncomingMessage, response: ServerResponse) => {
  if (!originAllowed(request.headers.origin)) return
  response.setHeader('Access-Control-Allow-Origin', demoAllowsAnyOrigin() ? '*' : allowedOrigin)
  response.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
  response.setHeader('Access-Control-Allow-Headers', 'Content-Type')
}

const readJson = async (request: IncomingMessage): Promise<unknown> => {
  let body = ''
  for await (const chunk of request) body += chunk
  return JSON.parse(body)
}

const writeJson = (response: ServerResponse, status: number, body: unknown) => {
  response.statusCode = status
  response.setHeader('Content-Type', 'application/json')
  response.end(JSON.stringify(body))
}

const writeEvent = (response: ServerResponse, event: AgentEvent) => {
  if (!response.writableEnded) response.write(`data: ${JSON.stringify(event)}\n\n`)
}

const routeFor = (request: IncomingMessage) => {
  const pathname = new URL(request.url ?? '/', 'http://127.0.0.1').pathname
  const match = /^\/api\/sessions\/([^/]+)\/(runs|tool-results)$/.exec(pathname)
  return match ? { sessionId: decodeURIComponent(match[1]!), operation: match[2]! } : null
}

export function createAgentServer(options: AgentServerOptions = {}): Server {
  const logger = createServerLogger()
  const core = new AgentCore({ ...options, structuredDecisions: options.structuredDecisions ?? true })
  const runs = new Map<string, RunContext>()
  const channel = new ExecutionChannel()
  const runtimeServer = new WebSocketServer({ noServer: true })
  const runtimeTasks = new Map<string, {
    task: RuntimeTask
    socketId: string
    runner?: ScriptedRunner
  }>()
  const activeRuntimeTasks = new Map<string, {
    task: RuntimeTask
    socketId: string
    pageId: string
    state: 'running' | 'pausing' | 'waiting_user' | 'paused' | 'resuming' | 'cancelling'
    runGeneration: number
    markWaiting: () => void
  }>()
  const runtimeSockets = new Map<string, WebSocket>()
  const executionSnapshotSockets = new Set<string>()
  const runtimeSocketBySession = new Map<string, string>()
  const inFlightToolRequestIds = new Map<string, string>()
  const staleToolRequestIds = new Map<string, Set<string>>()
  const scriptedRunRefs = new Map<string, { sessionId: string, runner: ScriptedRunner }>()

  const markStaleToolRequest = (sessionId: string, requestId: string | undefined) => {
    if (!requestId) return
    const stale = staleToolRequestIds.get(sessionId) ?? new Set<string>()
    stale.add(requestId)
    staleToolRequestIds.set(sessionId, stale)
  }

  const isStaleToolRequest = (sessionId: string, requestId: string) =>
    staleToolRequestIds.get(sessionId)?.has(requestId) ?? false

  const consumeStaleToolRequest = (sessionId: string, requestId: string): boolean => {
    const stale = staleToolRequestIds.get(sessionId)
    if (!stale?.delete(requestId)) return false
    if (stale.size === 0) staleToolRequestIds.delete(sessionId)
    return true
  }

  const send = (socket: WebSocket, message: RuntimeMessage) => {
    if (socket.readyState !== WebSocket.OPEN) throw new Error('Runtime socket is closed')
    socket.send(JSON.stringify(message))
  }

  const runtimeChannel: RuntimeTaskChannel = {
    offer: channel.offer.bind(channel),
    sendTool: (sessionId, tool) => {
      const active = activeRuntimeTasks.get(sessionId)
      if (!active) return false
      const message = runtimeMessageSchema.safeParse({
        protocolVersion: 3,
        messageId: randomUUID(),
        type: 'tool.request',
        sessionId,
        pageId: active.pageId,
        requestId: tool.requestId,
        pageRevision: 0,
        payload: { command: { type: tool.type, payload: tool.payload } },
      })
      if (!message.success || message.data.type !== 'tool.request') return false
      const sent = channel.sendTool(sessionId, message.data)
      if (sent) {
        inFlightToolRequestIds.set(sessionId, message.data.requestId)
        logger.info('tool.dispatched', {
          taskId: active.task.taskId,
          sessionId,
          pageId: active.pageId,
          requestId: message.data.requestId,
          toolType: tool.type,
        })
      }
      return sent
    },
    sendStatus: (sessionId, status) => {
      const socketId = runtimeSocketBySession.get(sessionId)
      const socket = socketId ? runtimeSockets.get(socketId) : undefined
      if (!socket) return false
      try {
        // A visible answer entry must be routable before the run finishes flushing telemetry.
        const active = activeRuntimeTasks.get(sessionId)
        if (status === 'waiting_user' && active && (active.state === 'running' || active.state === 'resuming')) {
          active.state = 'waiting_user'
          active.markWaiting()
        }
        send(socket, runtimeMessageSchema.parse({
          protocolVersion: 3,
          messageId: randomUUID(),
          type: 'task.status',
          sessionId,
          status,
        }))
        return true
      } catch {
        return false
      }
    },
    sendActivity: (sessionId, text, execution) => {
      const socketId = runtimeSocketBySession.get(sessionId)
      const socket = socketId ? runtimeSockets.get(socketId) : undefined
      if (!socket) return false
      try {
        send(socket, runtimeMessageSchema.parse({
          protocolVersion: 3,
          messageId: randomUUID(),
          type: 'activity.append',
          sessionId,
          activity: { id: randomUUID(), kind: 'progress', text, at: new Date().toISOString(),
            ...(execution && socketId && executionSnapshotSockets.has(socketId) ? { execution } : {}),
          },
        }))
        return true
      } catch {
        return false
      }
    },
    sendQuestion: (sessionId, question) => {
      const socketId = runtimeSocketBySession.get(sessionId)
      const socket = socketId ? runtimeSockets.get(socketId) : undefined
      if (!socket) return false
      try {
        send(socket, runtimeMessageSchema.parse({
          protocolVersion: 3,
          messageId: randomUUID(),
          type: 'user.question',
          sessionId,
          ...question,
        }))
        return true
      } catch {
        return false
      }
    },
    pause: (sessionId) => {
      const socketId = runtimeSocketBySession.get(sessionId)
      const socket = socketId ? runtimeSockets.get(socketId) : undefined
      if (!socket) return
      try {
        send(socket, runtimeMessageSchema.parse({
          protocolVersion: 3, messageId: randomUUID(), type: 'task.paused',
        }))
      } catch {
        // The close handler releases the execution channel and aborts the gateway.
      }
    },
    resume: (sessionId) => {
      const socketId = runtimeSocketBySession.get(sessionId)
      const socket = socketId ? runtimeSockets.get(socketId) : undefined
      if (!socket) return
      try {
        send(socket, runtimeMessageSchema.parse({
          protocolVersion: 3, messageId: randomUUID(), type: 'task.resumed',
        }))
      } catch {
        // The close handler releases the execution channel and aborts the gateway.
      }
    },
  }

  const offerRuntimeTask = (
    socketId: string,
    execution: Extract<RuntimeMessage, { type: 'run.start' }>,
  ) => {
    const script = execution.mode === 'scripted' ? scriptedRunRefs.get(execution.runRef) : undefined
    if (execution.mode === 'scripted' && !script) {
      logger.error('run.offer.failed', { workspaceId: execution.workspaceId }, { socketId, failureCode: 'INVALID_SCRIPT_RUN', messageId: execution.messageId })
      return false
    }
    const runOptions: RunOptions = execution.mode === 'scripted'
      ? { ...m1DefaultRunOptions, gateEnabled: execution.gateEnabled ?? false, jevModel: execution.jevModel }
      : { mode: execution.mode, model: execution.model, thinking: execution.thinking, gateEnabled: execution.gateEnabled ?? false, jevModel: execution.jevModel }
    const task = core.offerRuntimeTask(socketId, script?.sessionId ?? randomUUID(), runOptions, runtimeChannel,
      execution.mode !== 'scripted' ? execution.taskInput : undefined, execution.workspaceId)
    if (!task) {
      logger.error('run.offer.failed', { workspaceId: execution.workspaceId }, { socketId, failureCode: 'OFFER_FAILED', messageId: execution.messageId })
      return false
    }
    if (execution.mode === 'scripted') scriptedRunRefs.delete(execution.runRef)
    runtimeTasks.set(task.taskId, { task, socketId, runner: script?.runner })
    runtimeSocketBySession.set(task.context.session.sessionId, socketId)
    logger.info('run.offered', { taskId: task.taskId, sessionId: task.context.session.sessionId, workspaceId: execution.workspaceId }, { socketId, messageId: execution.messageId })
    return true
  }

  const releaseRuntimeSocket = (socketId: string) => {
    const releasedSessions = channel.close(socketId)
    for (const [taskId, entry] of runtimeTasks) {
      if (entry.socketId !== socketId) continue
      runtimeTasks.delete(taskId)
      runtimeSocketBySession.delete(entry.task.context.session.sessionId)
      inFlightToolRequestIds.delete(entry.task.context.session.sessionId)
      staleToolRequestIds.delete(entry.task.context.session.sessionId)
      core.pauseRuntimeTask(entry.task, runtimeChannel)
    }
    for (const sessionId of releasedSessions) {
      const active = activeRuntimeTasks.get(sessionId)
      if (!active) continue
      activeRuntimeTasks.delete(sessionId)
      runtimeSocketBySession.delete(sessionId)
      inFlightToolRequestIds.delete(sessionId)
      staleToolRequestIds.delete(sessionId)
      core.pauseRuntimeTask(active.task, runtimeChannel)
    }
    runtimeSockets.delete(socketId)
    executionSnapshotSockets.delete(socketId)
  }

  runtimeServer.on('connection', (socket) => {
    const socketId = randomUUID()
    let registeredPageId: string | undefined
    let phase: 'hello' | 'register' | 'run' | 'task' | 'tools' | 'pausing' | 'waiting_user' | 'ready' | 'paused' | 'resuming' | 'cancelling' = 'hello'
    runtimeSockets.set(socketId, socket)
    logger.info('runtime.socket.open', {}, { socketId })
    const reject = (reason = `unexpected message ${phase}`) => {
      logger.error('runtime.protocol.rejected', { pageId: registeredPageId }, { socketId, phase, closeCode: 1008, closeReason: reason })
      socket.close(1008, reason)
    }
    const sendToSocket = (message: RuntimeMessage) => send(socket, message)
    const failRuntimeTask = (sessionId: string, error: unknown) => {
      const active = activeRuntimeTasks.get(sessionId)
      if (!active || active.socketId !== socketId) return
      console.error('[MaycurAgentRuntime][run.failed]', error)
      logger.error('run.terminal', { taskId: active.task.taskId, sessionId, pageId: active.pageId }, {
        status: 'failed', failureCode: 'AGENT_EXECUTION_FAILED',
      })
      core.pauseRuntimeTask(active.task, runtimeChannel)
      runtimeChannel.sendActivity(sessionId, '本次任务执行失败，请重新开始')
      runtimeChannel.sendStatus(sessionId, 'failed')
      channel.complete(sessionId)
      activeRuntimeTasks.delete(sessionId)
      runtimeSocketBySession.delete(sessionId)
      inFlightToolRequestIds.delete(sessionId)
      staleToolRequestIds.delete(sessionId)
      if (socket.readyState === WebSocket.OPEN) phase = 'ready'
    }

    socket.on('message', (raw) => {
      let payload: unknown
      try {
        payload = JSON.parse(raw.toString())
      } catch (error) {
        console.error('[MaycurAgentRuntime][protocol.invalid]', {
          phase, issues: [{ path: '', message: error instanceof Error ? error.message : 'Invalid JSON' }],
        })
        reject('invalid runtime message')
        return
      }
      const parsed = runtimeMessageSchema.safeParse(payload)
      if (!parsed.success) {
        console.error('[MaycurAgentRuntime][protocol.invalid]', { phase, issues: parsed.error.issues })
        reject('invalid runtime message')
        return
      }
      const message = parsed.data
      const finishCancellation = (sessionId: string, active: NonNullable<typeof activeRuntimeTasks extends Map<string, infer Entry> ? Entry : never>) => {
        markStaleToolRequest(sessionId, inFlightToolRequestIds.get(sessionId))
        inFlightToolRequestIds.delete(sessionId)
        core.pauseRuntimeTask(active.task, runtimeChannel)
        channel.complete(sessionId)
        runtimeChannel.sendStatus(sessionId, 'cancelled')
        activeRuntimeTasks.delete(sessionId)
        runtimeSocketBySession.delete(sessionId)
        phase = 'run'
      }

      if (phase === 'run' && message.type === 'tool.result'
        && isStaleToolRequest(message.sessionId, message.requestId)) {
        consumeStaleToolRequest(message.sessionId, message.requestId)
        return
      }

      if (phase === 'hello' && message.type === 'sdk.hello') {
        if (message.sdkVersion === 'm2a-jev-metrics-v1') executionSnapshotSockets.add(socketId)
        phase = 'register'
        return
      }
      if (phase === 'register' && message.type === 'page.register') {
        registeredPageId = message.pageId
        channel.register(socketId, message.pageId, sendToSocket)
        sendToSocket(runtimeMessageSchema.parse({
          protocolVersion: 3,
          messageId: randomUUID(),
          type: 'page.registered',
          pageId: message.pageId,
        }))
        phase = 'run'
        return
      }
      if ((phase === 'run' || phase === 'ready') && message.type === 'run.start') {
        logger.info('run.start.received', { pageId: registeredPageId, workspaceId: message.workspaceId }, { socketId, messageId: message.messageId, phase, mode: message.mode })
        if (!offerRuntimeTask(socketId, message)) {
          sendToSocket(runtimeMessageSchema.parse({
            protocolVersion: 3,
            messageId: randomUUID(),
            type: 'page.rejected',
            message: message.mode === 'scripted' ? '脚本任务无效或当前页面无法接受任务' : '当前页面无法接受任务，请重新开始',
          }))
          reject('task offer failed')
          return
        }
        phase = 'task'
        return
      }
      if (phase === 'task' && message.type === 'task.accepted') {
        const entry = runtimeTasks.get(message.taskId)
        if (!entry || entry.socketId !== socketId
          || !channel.acceptMessage(socketId, message)) {
          reject('invalid task acceptance')
          return
        }
        runtimeTasks.delete(message.taskId)
        activeRuntimeTasks.set(entry.task.context.session.sessionId, {
          task: entry.task, socketId, pageId: message.pageId, state: 'running',
          runGeneration: 0,
          markWaiting: () => { if (phase === 'tools' || phase === 'resuming') phase = 'waiting_user' },
        })
        logger.info('run.accepted', {
          taskId: entry.task.taskId,
          sessionId: entry.task.context.session.sessionId,
          pageId: message.pageId,
        }, { socketId })
        phase = 'tools'
        const finishRuntimeTask = () => {
          const active = activeRuntimeTasks.get(entry.task.context.session.sessionId)
          if (!active || active.task !== entry.task || active.socketId !== socketId || active.runGeneration !== 0) return
          if (active.state !== 'running') return
          if (active.task.context.waitingForUser) {
            active.state = 'waiting_user'
            if (phase === 'tools') phase = 'waiting_user'
            return
          }
          channel.complete(entry.task.context.session.sessionId)
          activeRuntimeTasks.delete(entry.task.context.session.sessionId)
          runtimeSocketBySession.delete(entry.task.context.session.sessionId)
          if (phase !== 'tools' || socket.readyState !== WebSocket.OPEN) return
          phase = 'ready'
        }
        void (entry.runner
          ? core.runScripted(entry.task.context, entry.runner)
          : core.run(entry.task.context)).catch(error => {
            if (activeRuntimeTasks.get(entry.task.context.session.sessionId)?.runGeneration === 0) failRuntimeTask(entry.task.context.session.sessionId, error)
          }).finally(finishRuntimeTask)
        return
      }
      if (phase === 'task' && message.type === 'task.declined') {
        const entry = runtimeTasks.get(message.taskId)
        if (!entry || entry.socketId !== socketId || !channel.declineMessage(socketId, message)) {
          reject('invalid task decline')
          return
        }
        runtimeTasks.delete(message.taskId)
        core.pauseRuntimeTask(entry.task, runtimeChannel)
        runtimeSocketBySession.delete(entry.task.context.session.sessionId)
        return
      }
      if (phase === 'tools' && message.type === 'task.pause') {
        const active = activeRuntimeTasks.get(message.sessionId)
        if (!active || active.socketId !== socketId || active.state !== 'running') {
          reject()
          return
        }
        if (!inFlightToolRequestIds.has(message.sessionId)) {
          core.suspendRuntimeTask(active.task)
          active.state = 'paused'
          runtimeChannel.sendStatus(message.sessionId, 'paused')
          phase = 'paused'
          return
        }
        active.state = 'pausing'
        runtimeChannel.sendStatus(message.sessionId, 'pausing')
        phase = 'pausing'
        return
      }
      if ((phase === 'tools' || phase === 'paused' || phase === 'waiting_user' || phase === 'resuming')
        && message.type === 'task.cancel') {
        const active = activeRuntimeTasks.get(message.sessionId)
        if (!active || active.socketId !== socketId) {
          reject()
          return
        }
        active.state = 'cancelling'
        runtimeChannel.sendStatus(message.sessionId, 'cancelling')
        if (!inFlightToolRequestIds.has(message.sessionId)) {
          finishCancellation(message.sessionId, active)
          return
        }
        phase = 'cancelling'
        setTimeout(() => {
          const current = activeRuntimeTasks.get(message.sessionId)
          if (current === active && current.state === 'cancelling') finishCancellation(message.sessionId, current)
        }, 5_000)
        return
      }
      if ((phase === 'tools' || phase === 'pausing' || phase === 'cancelling') && message.type === 'tool.result') {
        const active = activeRuntimeTasks.get(message.sessionId)
        const received = channel.receiveResult(socketId, message)
        const result = toolResultMessageSchema.safeParse({
          protocolVersion: 1,
          sessionId: message.sessionId,
          requestId: message.requestId,
          type: message.payload.result.type,
          payload: message.payload.result.payload,
        })
        if (!active || active.socketId !== socketId || (active.state !== 'running' && active.state !== 'pausing' && active.state !== 'cancelling')) {
          reject('tool result has no active running task')
          return
        }
        if (!received) {
          reject('tool result does not match the registered page session')
          return
        }
        if (!result.success) {
          reject('tool result failed protocol validation')
          return
        }
        if (!core.resolveRuntimeToolResult(active.task, result.data)) {
          reject('tool result does not match the active tool request')
          return
        }
        inFlightToolRequestIds.delete(message.sessionId)
        if (active.state === 'pausing') {
          core.suspendRuntimeTask(active.task)
          active.state = 'paused'
          runtimeChannel.sendStatus(message.sessionId, 'paused')
          phase = 'paused'
        }
        if (active.state === 'cancelling') finishCancellation(message.sessionId, active)
        return
      }
      if (phase === 'resuming' && message.type === 'tool.result') {
        const active = activeRuntimeTasks.get(message.sessionId)
        const received = channel.receiveResult(socketId, message)
        if (isStaleToolRequest(message.sessionId, message.requestId)) {
          if (!active || active.socketId !== socketId || active.state !== 'resuming' || !received
            || !consumeStaleToolRequest(message.sessionId, message.requestId)) reject()
          return
        }
        const result = toolResultMessageSchema.safeParse({
          protocolVersion: 1,
          sessionId: message.sessionId,
          requestId: message.requestId,
          type: message.payload.result.type,
          payload: message.payload.result.payload,
        })
        if (!active || active.socketId !== socketId || active.state !== 'resuming' || !received || !result.success
          || !core.resolveRuntimeToolResult(active.task, result.data)) {
          reject()
        } else {
          inFlightToolRequestIds.delete(message.sessionId)
        }
        return
      }
      if (phase === 'tools' && message.type === 'user.takeover') {
        const active = activeRuntimeTasks.get(message.sessionId)
        if (!active || active.socketId !== socketId || active.pageId !== message.pageId || active.state !== 'running') {
          reject()
          return
        }
        const takenOver = core.takeoverRuntimeTask(active.task, message.pageRevision, runtimeChannel, message)
        if (!takenOver) return
        markStaleToolRequest(message.sessionId, inFlightToolRequestIds.get(message.sessionId))
        inFlightToolRequestIds.delete(message.sessionId)
        active.state = 'paused'
        phase = 'paused'
        return
      }
      if (phase === 'paused' && message.type === 'tool.result') {
        const active = activeRuntimeTasks.get(message.sessionId)
        const received = channel.receiveResult(socketId, message)
        if (!active || active.socketId !== socketId || active.state !== 'paused' || !received
          || !consumeStaleToolRequest(message.sessionId, message.requestId)) {
          reject()
        }
        // A pre-takeover page action can arrive after the pause. It belongs to
        // neither the aborted run nor a future resume observation, so drop it.
        return
      }
      if ((phase === 'paused' || phase === 'waiting_user') && message.type === 'task.resume') {
        const active = activeRuntimeTasks.get(message.sessionId)
        if (!active || active.socketId !== socketId || (active.state !== 'paused' && active.state !== 'waiting_user')) {
          reject()
          return
        }
        active.state = 'resuming'
        phase = 'resuming'
        const runGeneration = ++active.runGeneration
        void core.resumeRuntimeTask(active.task, runtimeChannel, message.handoff, undefined, message.amendment).catch(error => {
          if (activeRuntimeTasks.get(message.sessionId)?.runGeneration === runGeneration) failRuntimeTask(message.sessionId, error)
        }).finally(() => {
          const current = activeRuntimeTasks.get(message.sessionId)
          if (!current || current !== active || current.state !== 'resuming' || current.runGeneration !== runGeneration) return
          if (current.task.context.waitingForUser) {
            current.state = 'waiting_user'
            if (phase === 'resuming') phase = 'waiting_user'
            return
          }
          channel.complete(message.sessionId)
          activeRuntimeTasks.delete(message.sessionId)
          runtimeSocketBySession.delete(message.sessionId)
          if (phase === 'resuming' && socket.readyState === WebSocket.OPEN) phase = 'ready'
        })
        return
      }
      if (phase === 'waiting_user' && message.type === 'user.answer') {
        const active = activeRuntimeTasks.get(message.sessionId)
        if (!active || active.socketId !== socketId || active.state !== 'waiting_user') {
          reject('user answer has no active waiting task')
          return
        }
        if (active.task.context.pendingAuthorization && message.questionId !== active.task.context.pendingAuthorization.questionId) {
          runtimeChannel.sendActivity(message.sessionId, '授权问题已失效，请使用当前授权选项')
          return
        }
        active.state = 'resuming'
        phase = 'resuming'
        const runGeneration = ++active.runGeneration
        void core.resumeRuntimeTask(active.task, runtimeChannel, undefined, {
          questionId: message.questionId,
          value: message.value,
          source: message.source,
          ...(message.optionId ? { optionId: message.optionId } : {}),
        } satisfies RuntimeUserAnswer).catch(error => {
          if (activeRuntimeTasks.get(message.sessionId)?.runGeneration === runGeneration) failRuntimeTask(message.sessionId, error)
        }).finally(() => {
          const current = activeRuntimeTasks.get(message.sessionId)
          if (!current || current !== active || current.state !== 'resuming' || current.runGeneration !== runGeneration) return
          if (current.task.context.waitingForUser) {
            current.state = 'waiting_user'
            phase = 'waiting_user'
            return
          }
          channel.complete(message.sessionId)
          activeRuntimeTasks.delete(message.sessionId)
          runtimeSocketBySession.delete(message.sessionId)
          if (phase === 'resuming' && socket.readyState === WebSocket.OPEN) phase = 'ready'
        })
        return
      }
      if (phase === 'waiting_user' && message.type === 'user.takeover') {
        const active = activeRuntimeTasks.get(message.sessionId)
        if (!active || active.socketId !== socketId || active.state !== 'waiting_user' || !active.task.context.pendingAuthorization) {
          reject('user takeover has no active authorization task')
          return
        }
        if (!core.takeoverRuntimeTask(active.task, message.pageRevision, runtimeChannel, message)) return
        active.state = 'paused'
        phase = 'paused'
        return
      }
      reject(`unexpected message ${message.type} during ${phase}`)
    })
    socket.once('close', (closeCode) => {
      logger.info('runtime.socket.closed', {}, { socketId, closeCode, closeReason: 'transport-closed' })
      releaseRuntimeSocket(socketId)
    })
  })

  const server = createServer(async (request, response) => {
    if (request.method === 'GET' && request.url === '/health') {
      withCors(request, response)
      writeJson(response, 200, { agentAvailable: core.agentAvailable(), jevAvailable: core.jevAvailable() })
      return
    }
    if (request.url === '/demo/scripted-runs' && request.method === 'OPTIONS') {
      withCors(request, response)
      response.statusCode = 204
      response.end()
      return
    }
    if (request.method === 'POST' && request.url === '/demo/scripted-runs') {
      if (process.env.NODE_ENV === 'production') {
        response.statusCode = 404
        response.end()
        return
      }
      withCors(request, response)
      let payload: unknown
      try {
        payload = await readJson(request)
      } catch {
        writeJson(response, 400, { message: 'Invalid JSON' })
        return
      }
      const formSession = payload && typeof payload === 'object' && !Array.isArray(payload)
        && 'formSession' in payload && typeof payload.formSession === 'string'
        ? payload.formSession : undefined
      if (!formSession) {
        writeJson(response, 400, { message: 'Invalid scripted run' })
        return
      }
      let session: TravelExpenseSession
      try {
        session = travelExpenseSessionSchema.parse(JSON.parse(formSession))
      } catch {
        writeJson(response, 400, { message: 'Invalid FormSession JSON' })
        return
      }
      const runRef = randomUUID()
      scriptedRunRefs.set(runRef, { sessionId: session.sessionId, runner: createMaycurExpenseScript(session) })
      writeJson(response, 201, { runRef })
      return
    }
    const route = routeFor(request)
    if (!route) {
      response.statusCode = 404
      response.end()
      return
    }
    withCors(request, response)
    if (request.method === 'OPTIONS') {
      response.statusCode = 204
      response.end()
      return
    }
    if (request.method !== 'POST') {
      response.statusCode = 405
      response.end()
      return
    }

    let payload: unknown
    try {
      payload = await readJson(request)
    } catch {
      writeJson(response, 400, { message: 'Invalid JSON' })
      return
    }

    if (route.operation === 'runs') {
      const runRequest = runRequestSchema.safeParse(payload)
      const m1Session = payload && typeof payload === 'object' && !Array.isArray(payload)
        && !Object.hasOwn(payload, 'options')
        ? formSessionSchema.safeParse(payload)
        : { success: false } as const
      const run = runRequest.success
        ? runRequest.data
        : m1Session.success
          ? { session: m1Session.data, options: m1DefaultRunOptions }
          : null
      if (!run || run.session.sessionId !== route.sessionId) {
        writeJson(response, 400, { message: 'Invalid run request' })
        return
      }
      if (runs.has(route.sessionId)) {
        writeJson(response, 409, { message: 'Session already has an active run' })
        return
      }
      if (run.options.mode !== 'scripted'
        && !core.agentAvailable()) {
        writeJson(response, 409, { message: 'Agent inference is unavailable' })
        return
      }
      if (run.options.mode === 'jev' && !core.jevAvailable(run.options.jevModel ?? 'jev-1.13.0')) {
        writeJson(response, 409, { message: 'JEV inference is unavailable: configure the selected provider API key' })
        return
      }

      response.statusCode = 200
      response.setHeader('Content-Type', 'text/event-stream')
      response.setHeader('Cache-Control', 'no-cache')
      response.flushHeaders()
      const context = core.createRun(
        run.session.sessionId,
        (event) => writeEvent(response, event),
        run.options,
      )
      runs.set(route.sessionId, context)
      void (run.options.mode === 'scripted'
        ? core.runScripted(context, createMaycurExpenseScript(run.session))
        : core.run(context)).finally(() => {
        runs.delete(route.sessionId)
        if (!response.writableEnded) response.end()
      })
      return
    }

    const message = toolResultMessageSchema.safeParse(payload)
    if (!message.success || message.data.sessionId !== route.sessionId) {
      writeJson(response, 400, { message: 'Invalid tool result' })
      return
    }
    const context = runs.get(route.sessionId)
    if (!context || !context.gateway.resolve(message.data)) {
      writeJson(response, 409, { message: 'No matching active request' })
      return
    }
    context.emit({ type: 'tool.result', message: message.data })
    response.statusCode = 204
    response.end()
  })

  server.on('upgrade', (request, socket, head) => {
    const url = new URL(request.url ?? '/', 'http://127.0.0.1')
    const token = url.searchParams.get('token')
    if (!originAllowed(request.headers.origin)) {
      socket.write('HTTP/1.1 403 Forbidden\r\n\r\n')
      socket.destroy()
      return
    }
    if (url.pathname !== '/runtime') {
      socket.write('HTTP/1.1 404 Not Found\r\n\r\n')
      socket.destroy()
      return
    }
    const demoRuntimeAuthDisabled = process.env.DEMO_RUNTIME_AUTH === 'disabled'
    const authorized = demoRuntimeAuthDisabled
      || (token !== null && (options.validateBootstrapToken ?? validateEnvironmentBootstrapToken)(token))
    if (!authorized) {
      socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n')
      socket.destroy()
      return
    }
    runtimeServer.handleUpgrade(request, socket, head, (websocket) => {
      runtimeServer.emit('connection', websocket, request)
    })
  })

  return server
}

const isMainModule = process.argv[1]
  && import.meta.url === pathToFileURL(process.argv[1]).href

export type AgentServerShutdownLifecycle = {
  once: (signal: 'SIGTERM' | 'SIGINT', listener: () => void) => unknown
  exit: (code: number) => unknown
}

export type AgentServerShutdownOptions = {
  observerRegistry?: ModelObserverRegistry
  shutdownTimeoutMs?: number
}

const DEFAULT_SHUTDOWN_TIMEOUT_MS = 2_000

const shutdownTimeout = (configured: number | undefined): number =>
  Number.isFinite(configured) && configured! > 0 ? configured! : DEFAULT_SHUTDOWN_TIMEOUT_MS

const drainWithin = async (pending: Promise<void>[], timeoutMs: number): Promise<void> => {
  let timeout: ReturnType<typeof setTimeout> | undefined
  try {
    await Promise.race([
      Promise.all(pending).then(() => undefined),
      new Promise<void>((resolve) => { timeout = setTimeout(resolve, timeoutMs) }),
    ])
  } finally {
    if (timeout) clearTimeout(timeout)
  }
}

export function installAgentServerShutdown(
  server: Server,
  lifecycle: AgentServerShutdownLifecycle = process,
  options: AgentServerShutdownOptions = {},
): void {
  let shuttingDown = false
  const shutdown = () => {
    if (shuttingDown) return
    shuttingDown = true
    const pendingAtCutoff = (options.observerRegistry ?? modelObserverRegistry).cutoff()
    server.close()
    void drainWithin(pendingAtCutoff, shutdownTimeout(options.shutdownTimeoutMs))
      .finally(() => lifecycle.exit(0))
  }
  lifecycle.once('SIGTERM', shutdown)
  lifecycle.once('SIGINT', shutdown)
}

if (isMainModule) {
  const server = createAgentServer()
  server.listen(Number(process.env.MAYCUR_AGENT_CORE_PORT ?? 8000), '127.0.0.1')
  installAgentServerShutdown(server)
}
