export type UserTakeoverEvent = {
  eventType: 'pointerdown' | 'input' | 'change'
  target: EventTarget | null
  isTrusted: boolean
}

/** Captures user edits without treating the SDK's synchronous DOM dispatch as a takeover. */
export class UserTakeoverDetector {
  private aiActionDepth = 0
  private started = false
  private readonly documents = new Set<Document>()

  constructor(
    private readonly rootDocument: Document,
    private readonly onTakeover: (event: UserTakeoverEvent) => void,
    private readonly isRuntimeTarget: (target: EventTarget | null) => boolean = () => false,
  ) {}

  start(): void {
    if (this.started) return
    this.started = true
    this.reconcileDocuments([this.rootDocument])
  }

  stop(): void {
    if (!this.started) return
    this.started = false
    for (const document of this.documents) this.unlisten(document)
    this.documents.clear()
  }

  reconcileDocuments(observed: Iterable<Document>): void {
    if (!this.started) return
    const next = new Set([this.rootDocument, ...observed])
    for (const document of this.documents) {
      if (next.has(document)) continue
      this.unlisten(document)
      this.documents.delete(document)
    }
    for (const document of next) {
      if (this.documents.has(document)) continue
      try {
        document.addEventListener('pointerdown', this.handle, true)
        document.addEventListener('input', this.handle, true)
        document.addEventListener('change', this.handle, true)
        this.documents.add(document)
      } catch { /* Cross-origin or detached documents are not observable. */ }
    }
  }

  withAiAction<T>(fn: () => T): T {
    this.aiActionDepth += 1
    try {
      const result = fn()
      if (result && typeof (result as unknown as PromiseLike<unknown>).then === 'function') {
        return Promise.resolve(result).finally(() => {
          this.aiActionDepth -= 1
        }) as T
      }
      this.aiActionDepth -= 1
      return result
    } catch (error) {
      this.aiActionDepth -= 1
      throw error
    }
  }

  private readonly handle = (event: Event): void => {
    if (this.aiActionDepth > 0 || this.isRuntimeTarget(event.target)) return
    if (!['pointerdown', 'input', 'change'].includes(event.type)) return
    this.onTakeover({ eventType: event.type as UserTakeoverEvent['eventType'], target: event.target, isTrusted: event.isTrusted })
  }

  private unlisten(document: Document): void {
    document.removeEventListener('pointerdown', this.handle, true)
    document.removeEventListener('input', this.handle, true)
    document.removeEventListener('change', this.handle, true)
  }
}
