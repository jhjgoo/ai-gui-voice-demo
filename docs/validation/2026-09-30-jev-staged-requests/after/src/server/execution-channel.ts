import type { RuntimeMessage } from '../shared/runtime-protocol.js'

type ToolRequestMessage = Extract<RuntimeMessage, { type: 'tool.request' }>
type ToolResultMessage = Extract<RuntimeMessage, { type: 'tool.result' }>
type TaskAcceptedMessage = Extract<RuntimeMessage, { type: 'task.accepted' }>
type TaskDeclinedMessage = Extract<RuntimeMessage, { type: 'task.declined' }>
type Send = (message: RuntimeMessage) => void

type Connection = {
  pageId: string
  send: Send
}

type OfferedTask = {
  sessionId: string
  socketId: string
}

/** Routes confirmed agent work to one registered Active page. */
export class ExecutionChannel {
  private readonly connections = new Map<string, Connection>()
  private readonly offers = new Map<string, OfferedTask>()
  private readonly activeSessions = new Map<string, string>()
  private messageSequence = 0

  register(socketId: string, pageId: string, send: Send): void {
    this.close(socketId)
    this.connections.set(socketId, { pageId, send })
  }

  offer(socketId: string, sessionId: string, taskId: string, summary: string): boolean {
    if (this.activeSessions.has(sessionId)) return false

    const offeredSocketIds = new Set([...this.offers.values()].map((offer) => offer.socketId))

    const connection = this.connections.get(socketId)
    if (!connection || this.offers.has(taskId) || [...this.offers.values()].some((offer) => offer.sessionId === sessionId)) return false
    if ([...this.activeSessions.values()].includes(socketId) || offeredSocketIds.has(socketId)) return false
    try {
      connection.send({
        protocolVersion: 3,
        messageId: this.nextMessageId(),
        type: 'task.offered',
        taskId,
        summary,
      })
    } catch {
      this.close(socketId)
      return false
    }
    this.offers.set(taskId, { sessionId, socketId })
    return true
  }

  private accept(socketId: string, taskId: string): boolean {
    const connection = this.connections.get(socketId)
    const offer = this.offers.get(taskId)
    if (!connection || !offer || offer.socketId !== socketId) return false
    if (this.activeSessions.has(offer.sessionId)) return false
    if ([...this.activeSessions.values()].includes(socketId)) return false

    this.activeSessions.set(offer.sessionId, socketId)
    this.offers.delete(taskId)
    return true
  }

  acceptMessage(socketId: string, message: TaskAcceptedMessage): boolean {
    const connection = this.connections.get(socketId)
    if (!connection || message.pageId !== connection.pageId) return false
    return this.accept(socketId, message.taskId)
  }

  declineMessage(socketId: string, message: TaskDeclinedMessage): boolean {
    const connection = this.connections.get(socketId)
    const offer = this.offers.get(message.taskId)
    if (!connection || message.pageId !== connection.pageId || !offer || offer.socketId !== socketId) return false
    this.offers.delete(message.taskId)
    return true
  }

  sendTool(sessionId: string, message: ToolRequestMessage): boolean {
    const socketId = this.activeSessions.get(sessionId)
    const connection = socketId ? this.connections.get(socketId) : undefined
    if (!socketId || !connection || message.sessionId !== sessionId || message.pageId !== connection.pageId) return false
    try {
      connection.send(message)
    } catch {
      this.close(socketId)
      return false
    }
    return true
  }

  receiveResult(socketId: string, message: ToolResultMessage): ToolResultMessage | null {
    const connection = this.connections.get(socketId)
    if (!connection || message.pageId !== connection.pageId || this.activeSessions.get(message.sessionId) !== socketId) {
      return null
    }
    return message
  }

  complete(sessionId: string): boolean {
    return this.activeSessions.delete(sessionId)
  }

  close(socketId: string): string[] {
    this.connections.delete(socketId)
    const released: string[] = []
    for (const [sessionId, activeSocketId] of this.activeSessions) {
      if (activeSocketId === socketId) {
        this.activeSessions.delete(sessionId)
        released.push(sessionId)
      }
    }
    for (const [taskId, offer] of this.offers) {
      if (offer.socketId === socketId) this.offers.delete(taskId)
    }
    return released
  }

  private nextMessageId(): string {
    this.messageSequence += 1
    return `execution-channel-${this.messageSequence}`
  }
}
