import { appendFileSync, mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { createHash, randomUUID } from 'node:crypto'
import type { BaseMessage } from '@langchain/core/messages'
import type { DecisionFailureStage } from './agent-decision-invoker.js'
import { createServerLogger } from './server-logger.js'

export type ModelCallObservation = {
  traceId: string
  callIndex: number
  model: string
  purpose: 'agent' | 'compaction'
  startedAt: string
  endedAt: string
  durationMs: number
  inputBytes: number
  outputBytes: number
  toolCalls: Array<{ id: string; name: string; args: unknown }>
  inputTokens?: number
  outputTokens?: number
  totalTokens?: number
  input?: unknown
  output?: unknown
  failure?: string
  failureStage?: DecisionFailureStage
  issuePaths?: string[]
  rawArgumentBytes?: number
  rawArgumentHash?: string
  rawArguments?: string
  decisionParseStatus?: 'succeeded' | 'failed'
  formatRepairAttempt?: number
  stepIndex?: number
  proposedActionCount?: number
  executedActionCount?: number
  attemptedActionCount?: number
  deferredActionCount?: number
  batchBoundary?: string
  pageRevision?: number
  lastActionType?: string
  staleRecovery?: boolean
}

type ModelObserverOptions = {
  traceId: string
  taskId?: string
  sessionId?: string
  model: string
  filePath?: string | false
  capturePrompts?: boolean
  fetch?: typeof fetch
  ingestionTimeoutMs?: number
  registry?: ModelObserverRegistry
}

const DEFAULT_INGESTION_TIMEOUT_MS = 1_500

const ingestionTimeout = (configured: number | undefined): number => {
  const value = configured ?? Number(process.env.LANGFUSE_INGESTION_TIMEOUT_MS)
  return Number.isFinite(value) && value > 0 ? value : DEFAULT_INGESTION_TIMEOUT_MS
}

export class ModelObserverRegistry {
  private acceptingRemoteIngestion = true
  private readonly pending = new Set<Promise<void>>()

  enqueue(operation: () => Promise<void>): Promise<void> | undefined {
    if (!this.acceptingRemoteIngestion) return undefined
    const pending = operation().catch(() => undefined)
    this.pending.add(pending)
    void pending.finally(() => this.pending.delete(pending))
    return pending
  }

  snapshot(): Promise<void>[] {
    return [...this.pending]
  }

  cutoff(): Promise<void>[] {
    this.acceptingRemoteIngestion = false
    return this.snapshot()
  }
}

export const modelObserverRegistry = new ModelObserverRegistry()

const jsonBytes = (value: unknown): number => {
  try { return Buffer.byteLength(JSON.stringify(value), 'utf8') } catch { return 0 }
}

const messageValue = (message: BaseMessage): Record<string, unknown> => ({
  type: message.constructor.name,
  content: message.content,
  ...(message.name ? { name: message.name } : {}),
  ...(message.additional_kwargs && Object.keys(message.additional_kwargs).length ? { additional_kwargs: message.additional_kwargs } : {}),
})

const invalidToolCallsValue = (calls: unknown[]): unknown[] => calls.map((call) => {
  if (!call || typeof call !== 'object' || typeof (call as Record<string, unknown>).args !== 'string') return call
  try {
    JSON.parse((call as { args: string }).args)
    return call
  } catch (error) {
    return { ...call, error: error instanceof Error ? error.message : String(error) }
  }
})

const outputValue = (response: unknown): unknown => {
  if (!response || typeof response !== 'object') return response
  const value = response as Record<string, unknown>
  if ('raw' in value || 'parsed' in value) {
    return {
      ...(value.parsed !== undefined ? { parsed: value.parsed } : {}),
      ...(value.raw !== undefined ? { raw: outputValue(value.raw) } : {}),
    }
  }
  return {
    ...(typeof value.content === 'string' ? { content: value.content } : {}),
    ...(Array.isArray(value.tool_calls) ? { tool_calls: value.tool_calls } : {}),
    ...(Array.isArray(value.invalid_tool_calls) ? { invalid_tool_calls: invalidToolCallsValue(value.invalid_tool_calls) } : {}),
    ...(value.additional_kwargs && Object.keys(value.additional_kwargs as object).length ? { additional_kwargs: value.additional_kwargs } : {}),
    ...(value.response_metadata ? { response_metadata: value.response_metadata } : {}),
  }
}

export class ModelObserver {
  readonly traceId: string
  private readonly options: ModelObserverOptions
  private readonly filePath?: string
  private readonly ingestionTimeoutMs: number
  private readonly registry: ModelObserverRegistry
  private readonly pending = new Set<Promise<void>>()
  private callIndex = 0
  private readonly otelTraceId: string
  private readonly rootSpanId: string
  private readonly logger = createServerLogger({ filePath: false })

  constructor(options: ModelObserverOptions) {
    this.options = options
    this.traceId = options.traceId
    this.otelTraceId = createHash('sha256').update(`trace:${options.traceId}`).digest('hex')
    this.rootSpanId = createHash('sha256').update(`root:${options.traceId}`).digest('hex').slice(0, 16)
    this.ingestionTimeoutMs = ingestionTimeout(options.ingestionTimeoutMs)
    this.registry = options.registry ?? modelObserverRegistry
    this.filePath = options.filePath === false
      ? undefined
      : options.filePath ?? process.env.MODEL_LOG_FILE ?? resolve(process.cwd(), '.logs/model-calls.jsonl')
    if (this.filePath) mkdirSync(dirname(this.filePath), { recursive: true })
  }

  nextCall(): number { return ++this.callIndex }

  record(record: Omit<ModelCallObservation, 'traceId' | 'callIndex'> & { callIndex?: number }): void {
    const { rawArguments, ...rest } = record
    const entry: ModelCallObservation = {
      traceId: this.traceId,
      callIndex: record.callIndex ?? this.callIndex,
      ...rest,
      ...(rawArguments === undefined ? {} : {
        rawArgumentBytes: Buffer.byteLength(rawArguments, 'utf8'),
        rawArgumentHash: createHash('sha256').update(rawArguments).digest('hex'),
        ...(this.options.capturePrompts ? { rawArguments } : {}),
      }),
    }
    if (this.filePath) appendFileSync(this.filePath, `${JSON.stringify(entry)}\n`, 'utf8')
    const pending = this.registry.enqueue(() => this.sendToLangfuse(entry))
    if (!pending) return
    this.pending.add(pending)
    void pending.finally(() => {
      this.pending.delete(pending)
    })
  }

  async flush(): Promise<void> {
    while (this.pending.size) await Promise.all(this.pending)
  }

  static async flushAll(): Promise<void> {
    await Promise.all(modelObserverRegistry.snapshot())
  }

  input(messages: BaseMessage[]): unknown {
    const value = messages.map(messageValue)
    return this.options.capturePrompts ? value : { messageCount: value.length, inputBytes: jsonBytes(value) }
  }

  output(response: unknown): unknown {
    const value = outputValue(response)
    return this.options.capturePrompts ? value : {
      toolCalls: Array.isArray((value as Record<string, unknown>)?.tool_calls)
        ? (value as { tool_calls: unknown[] }).tool_calls.map((call) => typeof call === 'object' && call ? (call as Record<string, unknown>).name : undefined)
        : [],
    }
  }

  private async sendToLangfuse(entry: ModelCallObservation): Promise<void> {
    const secretKey = process.env.LANGFUSE_SECRET_KEY
    const publicKey = process.env.LANGFUSE_PUBLIC_KEY
    if (!secretKey || !publicKey) return
    const fetchImpl = this.options.fetch ?? globalThis.fetch
    if (!fetchImpl) return
    const baseUrl = (process.env.LANGFUSE_BASE_URL ?? 'https://cloud.langfuse.com').replace(/\/$/, '')
    const input = entry.input ?? { messageCount: 0 }
    const output = entry.output ?? { toolCalls: entry.toolCalls.map(({ name }) => name) }
    const traceId = this.otelTraceId
    const spanId = createHash('sha256').update(`${entry.traceId}:${entry.callIndex}`).digest('hex').slice(0, 16)
    const attribute = (key: string, value: unknown) => ({ key, value: { stringValue: typeof value === 'string' ? value : JSON.stringify(value) } })
    const metadata = {
      purpose: entry.purpose,
      toolCallCount: entry.toolCalls.length,
      durationMs: entry.durationMs,
      decisionParseStatus: entry.decisionParseStatus,
      formatRepairAttempt: entry.formatRepairAttempt,
      stepIndex: entry.stepIndex,
      proposedActionCount: entry.proposedActionCount,
      executedActionCount: entry.executedActionCount,
      attemptedActionCount: entry.attemptedActionCount,
      deferredActionCount: entry.deferredActionCount,
      batchBoundary: entry.batchBoundary,
      failureStage: entry.failureStage,
      issuePaths: entry.issuePaths,
      rawArgumentBytes: entry.rawArgumentBytes,
      rawArgumentHash: entry.rawArgumentHash,
      ...(this.options.capturePrompts ? { rawArguments: entry.rawArguments } : {}),
    }
    const attributes = [
      attribute('langfuse.trace.name', 'maycur-agent-run'),
      attribute('langfuse.observation.type', 'generation'),
      attribute('langfuse.observation.input', input),
      attribute('langfuse.observation.output', output),
      attribute('gen_ai.request.model', entry.model),
      attribute('langfuse.observation.metadata', metadata),
      ...(this.options.taskId ? [attribute('langfuse.observation.metadata.taskId', this.options.taskId)] : []),
      ...(this.options.sessionId ? [attribute('langfuse.session.id', this.options.sessionId), attribute('langfuse.observation.metadata.sessionId', this.options.sessionId)] : []),
      ...(entry.stepIndex === undefined ? [] : [attribute('langfuse.observation.metadata.stepIndex', entry.stepIndex)]),
      ...(entry.pageRevision === undefined ? [] : [attribute('langfuse.observation.metadata.pageRevision', entry.pageRevision)]),
      ...(entry.lastActionType ? [attribute('langfuse.observation.metadata.lastActionType', entry.lastActionType)] : []),
      ...(entry.staleRecovery === undefined ? [] : [attribute('langfuse.observation.metadata.staleRecovery', entry.staleRecovery)]),
    ]
    const rootAttributes = [attribute('langfuse.trace.name', 'maycur-agent-run'), attribute('langfuse.observation.type', 'span'), ...(this.options.taskId ? [attribute('langfuse.observation.metadata.taskId', this.options.taskId)] : []), ...(this.options.sessionId ? [attribute('langfuse.session.id', this.options.sessionId), attribute('langfuse.observation.metadata.sessionId', this.options.sessionId)] : [])]
    const child = { traceId, spanId, parentSpanId: this.rootSpanId, name: `model-call-${entry.callIndex}`, startTimeUnixNano: String(Date.parse(entry.startedAt) * 1_000_000), endTimeUnixNano: String(Date.parse(entry.endedAt) * 1_000_000), attributes, status: entry.failure ? { code: 2, message: entry.failure } : { code: 1 } }
    const root = { traceId, spanId: this.rootSpanId, name: 'maycur-agent-run', startTimeUnixNano: String(Date.parse(entry.startedAt) * 1_000_000), endTimeUnixNano: String(Date.parse(entry.endedAt) * 1_000_000), attributes: rootAttributes, status: entry.failure ? { code: 2, message: entry.failure } : { code: 1 } }
    const body = { resourceSpans: [{ resource: { attributes: [attribute('service.name', 'maycur-agent')] }, scopeSpans: [{ spans: [root, child] }] }] }
    const controller = new AbortController()
    let timeout: ReturnType<typeof setTimeout> | undefined
    try {
      const request = Promise.resolve().then(async () => {
        const response = await fetchImpl(`${baseUrl}/api/public/otel/v1/traces`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-langfuse-ingestion-version': '4',
          authorization: `Basic ${Buffer.from(`${publicKey}:${secretKey}`).toString('base64')}`,
        },
        body: JSON.stringify(body),
        signal: controller.signal,
        })
        if (!response.ok) throw new Error(`Langfuse ingestion HTTP ${response.status}`)
        return undefined
      }).then(undefined, (error) => { this.logger.error('langfuse.ingestion.failed', {}, { failureCode: error instanceof Error ? error.message : String(error) }); return undefined })
      const deadline = new Promise<void>((resolve) => {
        timeout = setTimeout(() => {
          controller.abort()
          resolve()
        }, this.ingestionTimeoutMs)
      })
      await Promise.race([request, deadline])
    } catch {
      // Observability must never affect the Agent run.
    } finally {
      if (timeout) clearTimeout(timeout)
    }
  }
}
