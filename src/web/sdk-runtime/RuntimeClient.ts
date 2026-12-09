import type { AgentModel } from '../../shared/protocol.js'
import { createUuid } from './Uuid.js'
import { pageActionBatchResultSchema, pageActionResultSchema, type PageObservation, type RuntimePageAction } from '../../shared/page-protocol.js'
import {
  coreToSdkMessageSchema,
  sdkToCoreMessageSchema,
  type RuntimeMessage,
} from '../../shared/runtime-protocol.js'
import { createRuntimeLogger, sanitizeRuntimeLogger, type RuntimeLogger } from './RuntimeLogger.js'
import type { UserTakeoverEvent } from './UserTakeoverDetector.js'
import { HumanHandoffJournal } from './HumanHandoffJournal.js'
import type { HumanHandoffEntry } from '../../shared/runtime-protocol.js'
import { collectSanitizedDomSnapshot, DomSnapshotSessionTracker } from './DomSnapshotCollector.js'

type UserTakeoverFact = {
  pageRevision: number
  target: { elementId: string, name?: string }
}

type RuntimePort = {
  observe(): Promise<PageObservation>
  execute(action: RuntimePageAction): Promise<unknown>
  prepareAuthorization?(action: RuntimePageAction): Promise<unknown>
  executeAuthorized?(action: RuntimePageAction, authorizationId: string): Promise<unknown>
  executeBatch?(actions: RuntimePageAction[]): Promise<unknown>
  invalidateForUserTakeover?(target: EventTarget | null): UserTakeoverFact
  describeUserInteraction?(target: EventTarget | null): Omit<HumanHandoffEntry, 'eventType'>
  getObservedElementIds?(): ReadonlyMap<Element, string>
}

type RuntimeSocket = {
  onopen: ((event: Event) => unknown) | null
  onmessage: ((event: MessageEvent<string>) => unknown) | null
  onclose: ((event: CloseEvent) => unknown) | null
  onerror: ((event: Event) => unknown) | null
  send(message: string): void
  close(): void
}

type PageMetadata = {
  url: string
  title: string
  viewport: { width: number, height: number }
}

export type RuntimeExecutionOptions =
  | { mode: 'scripted', formSession: string }
  | { mode: 'agent', model: AgentModel, thinking: boolean, taskInput: string }

export type RuntimeClientOptions = {
  gatewayUrl: string
  bootstrapToken?: string
  httpBase?: string
  pageId: string
  execution: RuntimeExecutionOptions
  runtime: RuntimePort
  page: PageMetadata
  socketFactory?: (url: string) => RuntimeSocket
  fetch?: typeof fetch
  onMessage?: (message: RuntimeMessage) => void
  onDisconnected?: () => void
  logger?: RuntimeLogger
  captureDomSnapshot?: boolean
  document?: Document
}

type ToolRequest = Extract<RuntimeMessage, { type: 'tool.request' }>
type RuntimeTaskStatus = Extract<RuntimeMessage, { type: 'task.status' }>['status']

export class RuntimeClient {
  private socket: RuntimeSocket | undefined
  private destroyed = false
  private readonly workspaceId = createUuid()
  private sessionId: string | undefined
  private taskStatus: RuntimeTaskStatus | undefined
  private userTookOver = false
  private authorizationPending = false
  private runStarted = false
  private registered = false
  private connectionGeneration = 0
  private startupTimer: ReturnType<typeof setTimeout> | undefined
  private toolQueue = Promise.resolve()
  private readonly journal: HumanHandoffJournal
  private readonly domSnapshotTracker = new DomSnapshotSessionTracker()

  private readonly logger: RuntimeLogger

  constructor(private readonly options: RuntimeClientOptions) {
    this.logger = sanitizeRuntimeLogger(options.logger ?? createRuntimeLogger())
    this.journal = new HumanHandoffJournal((target) => options.runtime.describeUserInteraction?.(target) ?? { target: {} })
  }

  start(): void {
    if (this.destroyed || this.socket) return
    const generation = ++this.connectionGeneration
    const gateway = new URL(this.options.gatewayUrl)
    if (this.options.bootstrapToken) gateway.searchParams.set('token', this.options.bootstrapToken)
    this.logger.debug('runtime.transport.connecting', {
      pageId: this.options.pageId,
      gateway: { origin: gateway.origin, pathname: gateway.pathname },
    })
    const socket = (this.options.socketFactory ?? ((url) => new WebSocket(url)))(gateway.toString())
    this.socket = socket
    socket.onopen = () => {
      this.logger.debug('runtime.transport.open', { pageId: this.options.pageId, generation })
      this.register()
    }
    socket.onmessage = (event: MessageEvent<string>) => this.receive(event.data, generation)
    socket.onclose = (event) => {
      this.logger.debug('runtime.transport.closed', {
        pageId: this.options.pageId,
        generation,
        code: event.code,
        reason: event.reason,
        wasClean: event.wasClean,
      })
      this.reset(socket, true)
    }
    socket.onerror = () => {
      this.logger.error('runtime.transport.error', { pageId: this.options.pageId, generation })
      this.reset(socket, true)
      try {
        socket.close()
      } catch {
        // The socket has already failed; a later explicit start may reconnect.
      }
    }
  }

  destroy(): void {
    this.clearStartupTimer()
    this.destroyed = true
    const socket = this.socket
    this.socket = undefined
    socket?.close()
  }

  accept(taskId: string): boolean {
    const sent = this.send({
      protocolVersion: 3,
      messageId: this.messageId(),
      type: 'task.accepted',
      taskId,
      pageId: this.options.pageId,
    })
    if (sent) this.waitForStartup('task.status')
    return sent
  }

  answerUserQuestion(sessionId: string, questionId: string, value: string, source: 'option' | 'free_text' | 'skip' | 'cancel', optionId?: string): boolean {
    this.authorizationPending = false
    return this.send({
      protocolVersion: 3,
      messageId: this.messageId(),
      type: 'user.answer',
      sessionId,
      questionId,
      value,
      source,
      ...(optionId ? { optionId } : {}),
    })
  }

  reportUserTakeover(event: UserTakeoverEvent): boolean {
    if (this.destroyed || !this.sessionId) return false
    if (this.taskStatus && !['executing', 'confirmed'].includes(this.taskStatus) && !this.authorizationPending) {
      this.journal.record(event)
      return true
    }
    if (this.userTookOver) {
      this.journal.record(event)
      return true
    }
    const takeover = this.options.runtime.invalidateForUserTakeover?.(event.target)
    if (!takeover) return false
    this.userTookOver = true
    this.journal.clear()
    this.journal.record(event)
    return this.send({
      protocolVersion: 3,
      messageId: this.messageId(),
      type: 'user.takeover',
      sessionId: this.sessionId,
      pageId: this.options.pageId,
      pageRevision: takeover.pageRevision,
      eventType: event.eventType,
      isTrusted: event.isTrusted,
      target: takeover.target,
    })
  }

  resume(amendment?: string): boolean {
    if (!this.sessionId) return false
    const handoff = this.journal.freeze()
    this.logger.debug('user.takeover.handoff.frozen', { sessionId: this.sessionId, handoff })
    return this.send({
      protocolVersion: 3,
      messageId: this.messageId(),
      type: 'task.resume',
      sessionId: this.sessionId,
      ...(amendment?.trim() ? { amendment: amendment.trim() } : {}),
      ...(handoff.entries.length ? { handoff } : {}),
    })
  }

  pause(): boolean {
    return this.sessionId !== undefined && this.send({
      protocolVersion: 3,
      messageId: this.messageId(),
      type: 'task.pause',
      sessionId: this.sessionId,
    })
  }

  cancel(): boolean {
    return this.sessionId !== undefined && this.send({
      protocolVersion: 3,
      messageId: this.messageId(),
      type: 'task.cancel',
      sessionId: this.sessionId,
    })
  }

  private register(): void {
    if (!this.send({
      protocolVersion: 3,
      messageId: this.messageId(),
      type: 'sdk.hello',
      sdkVersion: 'm2a-runtime-v1',
      page: this.options.page,
    })) return
    this.send({
      protocolVersion: 3,
      messageId: this.messageId(),
      type: 'page.register',
      pageId: this.options.pageId,
    })
  }

  private receive(raw: string, generation: number): void {
    if (generation !== this.connectionGeneration) return
    let value: unknown
    try {
      value = JSON.parse(raw)
    } catch {
      this.logger.error('runtime.transport.invalid_message', { reason: 'Invalid JSON' })
      return
    }
    const message = coreToSdkMessageSchema.safeParse(value)
    if (!message.success) {
      this.logger.error('runtime.transport.invalid_message', { reason: 'Protocol validation failed' })
      return
    }
    this.logger.debug('runtime.transport.received', { type: message.data.type, message: message.data })
    if (['task.offered', 'task.status', 'page.rejected'].includes(message.data.type)) this.clearStartupTimer()
    if (message.data.type === 'page.registered') {
      if (message.data.pageId === this.options.pageId) {
        this.registered = true
        void this.startRun()
      }
      this.options.onMessage?.(message.data)
      return
    }
    if (message.data.type === 'task.resumed') {
      this.userTookOver = false
      this.authorizationPending = false
      this.journal.clear()
    }
    if (message.data.type === 'task.status') {
      this.sessionId = message.data.sessionId
      this.taskStatus = message.data.status
      if (message.data.status !== 'waiting_user') this.authorizationPending = false
      if (['ready_for_submit', 'failed', 'cancelled'].includes(message.data.status)) {
        this.runStarted = false
        this.sessionId = undefined
        this.taskStatus = undefined
        this.userTookOver = false
        this.journal.clear()
      }
    }
    if (message.data.type === 'task.ready_for_submit' || message.data.type === 'task.failed') {
      this.runStarted = false
      this.sessionId = undefined
      this.taskStatus = undefined
      this.userTookOver = false
      this.authorizationPending = false
      this.journal.clear()
    }
    if (message.data.type === 'user.question') this.authorizationPending = message.data.purpose === 'action_authorization'
    if (message.data.type !== 'tool.request') {
      this.options.onMessage?.(message.data)
      return
    }
    if (message.data.pageId !== this.options.pageId) return
    this.sessionId = message.data.sessionId
    const request = message.data
    const run = () => this.handleTool(request, generation)
    this.toolQueue = this.toolQueue.then(run, run)
  }

  private async handleTool(request: ToolRequest, generation: number): Promise<void> {
    if (this.destroyed || !this.socket || generation !== this.connectionGeneration) return
    if (request.payload.command.type === 'page.execute.request' || request.payload.command.type === 'page.authorization.prepare.request' || request.payload.command.type === 'page.execute.authorized.request' || request.payload.command.type === 'page.execute.batch.request') {
      if (this.userTookOver) {
        const observation = await this.options.runtime.observe().catch(() => null)
        if (request.payload.command.type === 'page.execute.batch.request') {
          const batchResult: unknown = {
            status: 'failed',
            results: [observation ? {
              status: 'blocked',
              message: 'Page execution is paused after user takeover',
              dispatch: 'not-sent',
              effect: 'not-applicable',
              failure: { code: 'USER_TAKEOVER' },
              evidence: [{ kind: 'user-takeover' }],
              observation,
            } : {
              status: 'uncertain',
              message: 'Page takeover recovery observation did not complete',
              observation: null,
            }],
            observation,
            stoppedAt: 0,
          }
          this.sendToolResult(request, {
            type: 'page.execute.batch.result',
            payload: { result: pageActionBatchResultSchema.parse(batchResult) },
          })
        } else {
          this.sendToolResult(request, {
            type: 'page.execute.result',
            payload: {
              result: observation ? {
                status: 'blocked',
                message: 'Page execution is paused after user takeover',
                dispatch: 'not-sent',
                effect: 'not-applicable',
                failure: { code: 'USER_TAKEOVER' },
                evidence: [{ kind: 'user-takeover' }],
                observation,
              } : {
                status: 'uncertain',
                message: 'Page takeover recovery observation did not complete',
                observation: null,
              },
            },
          })
        }
        return
      }
      if (request.payload.command.type === 'page.execute.batch.request') await this.executeBatch(request)
      else if (request.payload.command.type === 'page.authorization.prepare.request') await this.prepareAuthorization(request)
      else if (request.payload.command.type === 'page.execute.authorized.request') await this.executeAuthorized(request)
      else await this.execute(request)
      return
    }
    await this.observe(request)
  }

  private async prepareAuthorization(request: ToolRequest): Promise<void> {
    if (request.payload.command.type !== 'page.authorization.prepare.request') return
    try {
      if (!this.options.runtime.prepareAuthorization) throw new Error('Runtime does not support authorization preparation')
      const result = pageActionResultSchema.parse(
        await this.options.runtime.prepareAuthorization(request.payload.command.payload.action),
      )
      this.sendToolResult(request, { type: 'page.execute.result', payload: { result } })
    } catch (error) {
      this.logger.error('runtime.authorization.prepare.failed', { message: error instanceof Error ? error.message : 'Authorization preparation did not complete' })
      this.sendToolResult(request, {
        type: 'page.execute.result',
        payload: { result: { status: 'uncertain', message: error instanceof Error ? error.message : 'Authorization preparation did not complete', observation: null } },
      })
    }
  }

  private async observe(request: ToolRequest): Promise<void> {
    try {
      const observation = await this.options.runtime.observe()
      this.sendToolResult(request, {
        type: 'page.observe.result',
        payload: { result: { status: 'succeeded', observation } },
      })
      this.maybeSendDomSnapshot(request, observation.page.pageRevision, false)
    } catch (error) {
      this.logger.error('runtime.observe.failed', { message: error instanceof Error ? error.message : 'Page observation did not complete' })
      this.sendToolResult(request, {
        type: 'page.observe.result',
        payload: {
          result: {
            status: 'failed',
            message: error instanceof Error ? error.message : 'Page observation did not complete',
            observation: null,
          },
        },
      })
    }
  }

  private async execute(request: ToolRequest): Promise<void> {
    if (request.payload.command.type !== 'page.execute.request') return
    try {
      const result = pageActionResultSchema.parse(
        await this.options.runtime.execute(request.payload.command.payload.action),
      )
      this.sendToolResult(request, {
        type: 'page.execute.result',
        payload: { result },
      })
      this.maybeSendDomSnapshot(
        request,
        result.observation?.page.pageRevision ?? request.pageRevision,
        result.status !== 'succeeded',
      )
    } catch (error) {
      this.logger.error('runtime.execute.failed', { message: error instanceof Error ? error.message : 'Page action did not complete' })
      this.sendToolResult(request, {
        type: 'page.execute.result',
        payload: {
          result: {
            status: 'uncertain',
            message: error instanceof Error ? error.message : 'Page action did not complete',
            observation: null,
          },
        },
      })
    }
  }

  private async executeAuthorized(request: ToolRequest): Promise<void> {
    if (request.payload.command.type !== 'page.execute.authorized.request') return
    try {
      if (!this.options.runtime.executeAuthorized) throw new Error('Runtime does not support authorized actions')
      const result = pageActionResultSchema.parse(
        await this.options.runtime.executeAuthorized(request.payload.command.payload.action, request.payload.command.payload.authorizationId),
      )
      this.sendToolResult(request, { type: 'page.execute.result', payload: { result } })
      this.maybeSendDomSnapshot(
        request,
        result.observation?.page.pageRevision ?? request.pageRevision,
        result.status !== 'succeeded',
      )
    } catch (error) {
      this.logger.error('runtime.execute.authorized.failed', { message: error instanceof Error ? error.message : 'Authorized page action did not complete' })
      this.sendToolResult(request, {
        type: 'page.execute.result',
        payload: { result: { status: 'uncertain', message: error instanceof Error ? error.message : 'Authorized page action did not complete', observation: null } },
      })
    }
  }

  private async executeBatch(request: ToolRequest): Promise<void> {
    if (request.payload.command.type !== 'page.execute.batch.request') return
    const actions = request.payload.command.payload.actions
    try {
      if (!this.options.runtime.executeBatch) throw new Error('Runtime does not support action batches')
      const result = pageActionBatchResultSchema.parse(
        await this.options.runtime.executeBatch(actions),
      )
      this.sendToolResult(request, {
        type: 'page.execute.batch.result',
        payload: { result },
      })
      this.maybeSendDomSnapshot(
        request,
        result.observation?.page.pageRevision ?? request.pageRevision,
        result.status !== 'succeeded',
      )
    } catch (error) {
      this.logger.error('runtime.execute.batch.failed', { message: error instanceof Error ? error.message : 'Page action batch did not complete' })
      const observation = await this.options.runtime.observe().catch(() => null)
      this.sendToolResult(request, {
        type: 'page.execute.batch.result',
        payload: {
          result: {
            status: 'failed',
            results: [{
              status: 'uncertain', message: error instanceof Error ? error.message : 'Page action batch did not complete', observation: null,
            }],
            observation,
          },
        },
      })
    }
  }

  private maybeSendDomSnapshot(request: ToolRequest, pageRevision: number, actionFailed: boolean): void {
    if (!this.options.captureDomSnapshot) return
    const targetDocument = this.options.document ?? (typeof document !== 'undefined' ? document : undefined)
    if (!targetDocument) return
    try {
      const triggerReason = this.domSnapshotTracker.decideTrigger(targetDocument, { actionFailed })
      if (!triggerReason) return
      const snapshot = collectSanitizedDomSnapshot(targetDocument, {
        elementIds: this.options.runtime.getObservedElementIds?.(),
      })
      this.send({
        protocolVersion: 3,
        messageId: this.messageId(),
        type: 'diagnostic.dom_snapshot',
        sessionId: request.sessionId,
        pageId: request.pageId,
        pageRevision,
        triggerReason,
        route: snapshot.route,
        fingerprint: snapshot.fingerprint,
        truncated: snapshot.truncated,
        bytes: snapshot.bytes,
        nodeCount: snapshot.nodeCount,
        skeleton: snapshot.skeleton,
      })
    } catch (error) {
      this.logger.error('runtime.dom_snapshot.failed', {
        message: error instanceof Error ? error.message : 'DOM snapshot collection failed',
      })
    }
  }

  private sendToolResult(request: ToolRequest, result: Extract<RuntimeMessage, { type: 'tool.result' }>['payload']['result']): void {
    this.send({
      protocolVersion: 3,
      messageId: this.messageId(),
      type: 'tool.result',
      sessionId: request.sessionId,
      pageId: request.pageId,
      requestId: request.requestId,
      pageRevision: request.pageRevision,
      payload: { result },
    })
  }

  private send(message: RuntimeMessage): boolean {
    const socket = this.socket
    if (this.destroyed || !socket) return false
    try {
      const serialized = JSON.stringify(message)
      const outbound = sdkToCoreMessageSchema.safeParse(JSON.parse(serialized))
      if (!outbound.success) {
        this.logger.error('runtime.transport.invalid-outbound-message', {
          type: message.type,
          issues: outbound.error.issues,
        })
        return false
      }
      socket.send(serialized)
      if (outbound.data.type === 'diagnostic.dom_snapshot') {
        this.logger.debug('runtime.transport.sent', {
          type: outbound.data.type,
          pageRevision: outbound.data.pageRevision,
          triggerReason: outbound.data.triggerReason,
          bytes: outbound.data.bytes,
          truncated: outbound.data.truncated,
        })
      } else {
        this.logger.debug('runtime.transport.sent', { type: outbound.data.type, message: outbound.data })
      }
      return true
    } catch (error) {
      this.logger.error('runtime.transport.send_failed', {
        type: message.type,
        message: error instanceof Error ? error.message : 'Socket send failed',
      })
      this.reset(socket, true)
      try {
        socket.close()
      } catch {
        // The socket is already unavailable.
      }
      return false
    }
  }

  private reset(socket: RuntimeSocket, disconnected = false): void {
    if (this.socket !== socket) return
    this.clearStartupTimer()
    this.socket = undefined
    this.runStarted = false
    this.registered = false
    this.authorizationPending = false
    if (disconnected && !this.destroyed) this.options.onDisconnected?.()
  }

  private messageId(): string {
    return createUuid()
  }

  private clearStartupTimer(): void {
    if (this.startupTimer !== undefined) clearTimeout(this.startupTimer)
    this.startupTimer = undefined
  }

  private waitForStartup(stage: string): void {
    this.clearStartupTimer()
    const socket = this.socket
    const generation = this.connectionGeneration
    this.startupTimer = setTimeout(() => {
      if (!socket || this.socket !== socket || this.destroyed || generation !== this.connectionGeneration) return
      this.logger.error('runtime.startup.timeout', { pageId: this.options.pageId, generation, stage })
      this.reset(socket, true)
      socket.close()
      this.options.onMessage?.({ protocolVersion: 3, messageId: this.messageId(), type: 'page.rejected', message: '任务启动未得到服务响应，请重新开始' })
    }, 10_000)
    this.startupTimer.unref?.()
  }

  async startRun(execution = this.options.execution): Promise<void> {
    if (this.destroyed || this.runStarted || !this.registered) return
    this.runStarted = true
    if (execution.mode !== 'scripted') {
      if (this.send({ protocolVersion: 3, messageId: this.messageId(), type: 'run.start', workspaceId: this.workspaceId, ...execution })) this.waitForStartup('task.offered')
      return
    }
    try {
      const response = await (this.options.fetch ?? fetch)(`${this.httpBase()}/demo/scripted-runs`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ formSession: execution.formSession }),
      })
      const payload: unknown = await response.json()
      const runRef = payload && typeof payload === 'object' && 'runRef' in payload
        && typeof payload.runRef === 'string' ? payload.runRef : undefined
      if (!response.ok || !runRef) throw new Error('脚本任务无效')
      if (this.send({ protocolVersion: 3, messageId: this.messageId(), type: 'run.start', workspaceId: this.workspaceId, mode: 'scripted', runRef })) this.waitForStartup('task.offered')
    } catch (error) {
      this.runStarted = false
      this.logger.error('runtime.scripted_run.failed', { message: error instanceof Error ? error.message : '脚本任务无效' })
      this.options.onMessage?.({
        protocolVersion: 3,
        messageId: this.messageId(),
        type: 'page.rejected',
        message: error instanceof Error ? error.message : '脚本任务无效',
      })
    }
  }

  private httpBase(): string {
    if (this.options.httpBase) return this.options.httpBase.replace(/\/$/, '')
    const gateway = new URL(this.options.gatewayUrl)
    gateway.protocol = gateway.protocol === 'wss:' ? 'https:' : 'http:'
    gateway.pathname = ''
    gateway.search = ''
    return gateway.toString().replace(/\/$/, '')
  }
}
