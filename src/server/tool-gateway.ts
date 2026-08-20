import { randomUUID } from 'node:crypto'
import {
  toolMessageSchema,
  type ToolMessage,
} from '../shared/protocol.js'

type ObserveRequest = Extract<
  ToolMessage,
  { type: 'page.observe.request' }
>
type ExecuteRequest = Extract<
  ToolMessage,
  { type: 'page.execute.request' }
>
type ToolResult = Extract<
  ToolMessage,
  { type: 'page.observe.result' | 'page.execute.result' }
>['payload']['result']

export type ToolCommand =
  | Omit<ObserveRequest, 'protocolVersion' | 'sessionId' | 'requestId'>
  | Omit<ExecuteRequest, 'protocolVersion' | 'sessionId' | 'requestId'>

interface PendingRequest {
  sessionId: string
  resultType: 'page.observe.result' | 'page.execute.result'
  resolve: (result: ToolResult) => void
  timeout: ReturnType<typeof setTimeout>
}

export class ClientToolGateway {
  private readonly pending = new Map<string, PendingRequest>()
  private readonly queues = new Map<string, ToolMessage[]>()

  constructor(private readonly timeoutMs = 10_000) {}

  request(sessionId: string, command: ToolCommand): Promise<ToolResult> {
    const requestId = randomUUID()
    const message = toolMessageSchema.parse({
      ...command,
      protocolVersion: 1,
      sessionId,
      requestId,
    })

    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        this.pending.delete(requestId)
        this.removeQueuedRequest(sessionId, requestId)
        reject(new Error('Tool request timed out'))
      }, this.timeoutMs)

      this.pending.set(requestId, {
        sessionId,
        resultType:
          message.type === 'page.observe.request'
            ? 'page.observe.result'
            : 'page.execute.result',
        resolve,
        timeout,
      })
      this.queues.set(sessionId, [...(this.queues.get(sessionId) ?? []), message])
    })
  }

  drain(sessionId: string): ToolMessage[] {
    const messages = this.queues.get(sessionId) ?? []
    this.queues.delete(sessionId)
    return messages
  }

  resolve(message: unknown): boolean {
    const parsed = toolMessageSchema.safeParse(message)
    if (
      !parsed.success ||
      (parsed.data.type !== 'page.observe.result' &&
        parsed.data.type !== 'page.execute.result')
    ) {
      return false
    }

    const pending = this.pending.get(parsed.data.requestId)
    if (
      !pending ||
      pending.sessionId !== parsed.data.sessionId ||
      pending.resultType !== parsed.data.type
    ) {
      return false
    }

    this.pending.delete(parsed.data.requestId)
    clearTimeout(pending.timeout)
    pending.resolve(parsed.data.payload.result)
    return true
  }

  pendingCount(): number {
    return this.pending.size
  }

  private removeQueuedRequest(sessionId: string, requestId: string): void {
    const queue = this.queues.get(sessionId)
    if (!queue) return

    const remaining = queue.filter((message) => message.requestId !== requestId)
    if (remaining.length) this.queues.set(sessionId, remaining)
    else this.queues.delete(sessionId)
  }
}
