import { randomUUID } from 'node:crypto'
import {
  type ToolMessage,
  toolRequestMessageSchema,
  toolMessageSchema,
  type ToolRequestMessage,
} from '../shared/protocol.js'

type ObserveRequest = Extract<
  ToolMessage,
  { type: 'page.observe.request' }
>
type ExecuteRequest = Extract<
  ToolMessage,
  { type: 'page.execute.request' }
>
type AuthorizationPrepareRequest = Extract<
  ToolMessage,
  { type: 'page.authorization.prepare.request' }
>
type ExecuteAuthorizedRequest = Extract<
  ToolMessage,
  { type: 'page.execute.authorized.request' }
>
type ExecuteBatchRequest = Extract<
  ToolMessage,
  { type: 'page.execute.batch.request' }
>
export type ToolResult = Extract<
  ToolMessage,
  { type: 'page.observe.result' | 'page.execute.result' | 'page.execute.batch.result' }
>['payload']['result']

export type ToolCommand =
  | Omit<ObserveRequest, 'protocolVersion' | 'sessionId' | 'requestId'>
  | Omit<ExecuteRequest, 'protocolVersion' | 'sessionId' | 'requestId'>
  | Omit<AuthorizationPrepareRequest, 'protocolVersion' | 'sessionId' | 'requestId'>
  | Omit<ExecuteAuthorizedRequest, 'protocolVersion' | 'sessionId' | 'requestId'>
  | Omit<ExecuteBatchRequest, 'protocolVersion' | 'sessionId' | 'requestId'>

interface PendingRequest {
  sessionId: string
  message: ToolRequestMessage
  resultType: 'page.observe.result' | 'page.execute.result' | 'page.execute.batch.result'
  resolve: (result: ToolResult) => void
  reject: (error: Error) => void
  timeout?: ReturnType<typeof setTimeout>
}

export class ToolRequestTimeoutError extends Error {
  readonly code = 'TOOL_TIMEOUT'

  constructor() {
    super('Tool request timed out')
    this.name = 'ToolRequestTimeoutError'
  }
}

export class ClientToolGateway {
  private readonly active = new Map<string, PendingRequest>()
  private readonly queues = new Map<string, PendingRequest[]>()

  constructor(private readonly timeoutMs = 10_000) {}

  request(sessionId: string, command: ToolCommand, priority = false): Promise<ToolResult> {
    const requestId = randomUUID()
    const message = toolRequestMessageSchema.parse({
      ...command,
      protocolVersion: 1,
      sessionId,
      requestId,
    })

    return new Promise((resolve, reject) => {
      const pending: PendingRequest = {
        sessionId,
        message,
        resultType:
          message.type === 'page.observe.request'
          ? 'page.observe.result'
            : message.type === 'page.execute.request'
              || message.type === 'page.execute.authorized.request'
              || message.type === 'page.authorization.prepare.request'
            ? 'page.execute.result'
            : 'page.execute.batch.result',
        resolve,
        reject,
      }
      const queue = this.queues.get(sessionId) ?? []
      if (priority) queue.unshift(pending)
      else queue.push(pending)
      this.queues.set(sessionId, queue)
    })
  }

  drain(sessionId: string): ToolRequestMessage[] {
    if (this.active.has(sessionId)) return []

    const queue = this.queues.get(sessionId)
    const pending = queue?.shift()
    if (!pending) return []
    if (queue?.length) this.queues.set(sessionId, queue)
    else this.queues.delete(sessionId)

    pending.timeout = setTimeout(() => {
      if (this.active.get(sessionId)?.message.requestId !== pending.message.requestId) return
      this.active.delete(sessionId)
      pending.reject(new ToolRequestTimeoutError())
    }, this.timeoutMs)
    this.active.set(sessionId, pending)
    return [pending.message]
  }

  resolve(message: unknown): boolean {
    const parsed = toolMessageSchema.safeParse(message)
    if (
      !parsed.success ||
      !['page.observe.result', 'page.execute.result', 'page.execute.batch.result'].includes(parsed.data.type)
    ) {
      return false
    }

    const pending = this.active.get(parsed.data.sessionId)
    if (
      !pending ||
      pending.message.requestId !== parsed.data.requestId ||
      pending.resultType !== parsed.data.type
    ) {
      return false
    }

    this.active.delete(parsed.data.sessionId)
    if (pending.timeout) clearTimeout(pending.timeout)
    pending.resolve(parsed.data.payload.result)
    return true
  }

  pendingCount(): number {
    return this.active.size
  }

  abort(sessionId: string, error: Error): void {
    const active = this.active.get(sessionId)
    if (active) {
      this.active.delete(sessionId)
      if (active.timeout) clearTimeout(active.timeout)
      active.reject(error)
    }
    const queued = this.queues.get(sessionId) ?? []
    this.queues.delete(sessionId)
    for (const pending of queued) pending.reject(error)
  }
}
