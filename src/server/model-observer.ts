import { appendFileSync, mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { createHash, randomUUID } from 'node:crypto'
import type { BaseMessage } from '@langchain/core/messages'
import type { DecisionFailureStage } from './agent-decision-invoker.js'
import { createServerLogger } from './server-logger.js'

export type ModelCallObservation = {
  traceId: string
  taskId?: string
  sessionId?: string
  callIndex: number
  model: string
  purpose: 'agent' | 'compaction' | 'llm_recover' | 'llm_verify'
  startedAt: string
  endedAt: string
  durationMs: number
  inputBytes: number
  outputBytes: number
  toolCalls: Array<{ id: string; name: string; args: unknown }>
  inputTokens?: number
  cachedInputTokens?: number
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
  episodeId?: string
  decisionId?: string
  requestId?: string
  taskRevision?: number
  goalId?: string
  valueRevisions?: Record<string, number>
  evidenceId?: string
  projectionCoverage?: Record<string, number>
  projectionVariant?: string
  projectionEstimatedBytes?: number
  projectionHistoryTransactionCount?: number
  projectionHistoryDigestCount?: number
  projectionOmissionReasons?: string[]
  details?: Record<string, unknown>
}

export type ObserverEvent = {
  traceId: string
  taskId?: string
  sessionId?: string
  event: string
  occurredAt: string
  episodeId?: string
  decisionId?: string
  reasonCode?: string
  details?: Record<string, unknown>
  input?: unknown
  output?: unknown
}

export type ObserverToolSpanInput = {
  toolCallId: string
  name: string
  startedAt: string
  endedAt: string
  input?: unknown
  output?: unknown
  isError?: boolean
  details?: Record<string, unknown>
}

export type ObserverEventInput = Omit<ObserverEvent, 'traceId' | 'taskId' | 'sessionId' | 'occurredAt'>
export type ObserverFinishInput = { input?: unknown; output?: unknown }
export type ObserverDomSnapshotInput = {
  pageRevision: number
  triggerReason: 'initial' | 'structure_change' | 'action_failure'
  route: { pathname: string; hash: string }
  fingerprint: string
  truncated: boolean
  bytes: number
  nodeCount: number
  skeleton: string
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

const credentialKey = /^(?:authorization|proxyAuthorization|api[-_]?key|secret[-_]?key|access[-_]?token|refresh[-_]?token|password|cookie|headers)$/i

const redactCredentials = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(redactCredentials)
  if (!value || typeof value !== 'object') return value
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, credentialKey.test(key) ? '[redacted]' : redactCredentials(item)]))
}

const safeSelection = (value: unknown): Record<string, unknown> | undefined => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined
  const selection = value as Record<string, unknown>
  const result: Record<string, unknown> = {}
  const identifiers = new Set(['questionId', 'operationId', 'choice', 'chosen', 'status', 'reasonCode', 'decisionClass', 'projectionStage', 'decisionOrigin', 'phase'])
  const measurements = new Set(['candidateCount', 'probability', 'runnerUpProbability', 'margin', 'threshold', 'requiredMargin'])
  for (const [key, item] of Object.entries(selection)) {
    if (identifiers.has(key) && typeof item === 'string' && /^[a-zA-Z0-9_.:-]{1,80}$/.test(item)) result[key] = item
    else if (measurements.has(key) && typeof item === 'number' && Number.isFinite(item)) result[key] = item
    else if (key === 'probabilities' && item && typeof item === 'object' && !Array.isArray(item)) {
      const probabilities = Object.fromEntries(Object.entries(item).filter(([choice, probability]) =>
        /^(?:c\d+|no_match)$/.test(choice) && typeof probability === 'number' && Number.isFinite(probability)))
      if (Object.keys(probabilities).length) result[key] = probabilities
    }
  }
  return Object.keys(result).length ? result : undefined
}

// Only diagnostic measurements and controlled states survive summary capture.
// Business labels, task text, values and arbitrary strings are never copied.
const summaryFields = (value: unknown): Record<string, unknown> => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {}
  const fields = value as Record<string, unknown>
  const isBudget = ['projection', 'plan', 'request'].includes(String(fields.stage))
    && ['candidates', 'bytes'].includes(String(fields.limitKind))
  const byteFieldKeys: Record<string, readonly string[]> = {
    fieldBytes: ['elements', 'nodes', 'state', 'questions', 'task', 'temporalContext', 'previousPlan', 'fields'],
    nodeFieldBytes: ['id', 'identity', 'label', 'tagName', 'role', 'parent', 'scope', 'relation', 'control', 'optionFor', 'value', 'state', 'choices', 'authorization', 'actions', 'candidateCount'],
  }
  const result: Record<string, unknown> = {}
  for (const [key, item] of Object.entries(value)) {
    if (credentialKey.test(key)) continue
    if (isBudget && (key === 'fieldBytes' || key === 'nodeFieldBytes') && item && typeof item === 'object' && !Array.isArray(item)) {
      result[key] = Object.fromEntries(Object.entries(item).filter(([field, bytes]) =>
        byteFieldKeys[key]!.includes(field) && typeof bytes === 'number' && Number.isSafeInteger(bytes) && bytes >= 0))
    }
    else if (isBudget && key === 'maxNodeId' && typeof item === 'string' && /^[nes]\d+$/.test(item)) result[key] = item
    else if (key === 'selections' && Array.isArray(item)) result[key] = item.flatMap(selection => {
      const safe = safeSelection(selection)
      return safe ? [safe] : []
    })
    else if (key === 'issues' && Array.isArray(item)) result[key] = item.flatMap(issue =>
      issue && typeof issue.code === 'string' && /^[A-Za-z_]{1,64}$/.test(issue.code)
        && typeof issue.path === 'string' && /^(?:goals|values|gaps|coverage|version|request|tool_calls|plan)(?:\.[A-Za-z_0-9]+)*$/.test(issue.path)
        ? [{ code: issue.code, path: issue.path }] : [])
    else if (key === 'requestId' && typeof item === 'string' && /^[a-f0-9-]{36}$/i.test(item)) result[key] = item
    else if (typeof item === 'number' && Number.isFinite(item) && /(?:count|bytes|tokens|durationMs|probability|confidence|margin|threshold|actual|limit|attempted|executed|sent|confirmed|deferred|adopted|accepted|sequence|calls|actions|steps|failures|successes)$/i.test(key)) result[key] = item
    else if (typeof item === 'boolean' && /^(?:providerCalled|contentAvailable|truncated|partial|success|accepted|rejected|complete|terminal)$/.test(key)) result[key] = item
    else if (typeof item === 'string' && /^(?:captureMode|stage|limitKind|reasonCode|outcome|status|nextEngine|engine|mode|model|statisticsScope|purpose|source|disposition|businessReadback|verdict|decisionOrigin|projectionStage)$/.test(key) && /^[a-zA-Z0-9_.:-]{1,80}$/.test(item)) result[key] = item
    else if (item && typeof item === 'object' && !Array.isArray(item) && /^(?:execution|details|usage|limits|counts|byteBreakdown|budget|input|output)$/.test(key)) {
      const nested = summaryFields(item)
      if (Object.keys(nested).length) result[key] = nested
    }
  }
  return result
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
  private readonly emittedRequestIds = new Set<string>()
  private callIndex = 0
  private readonly otelTraceId: string
  private readonly rootSpanId: string
  private readonly startedAt = new Date().toISOString()
  private finished = false
  private readonly executionRemoteState = new Map<string, {
    startedAt: string
    lastAt: string
    input: unknown
    details: Record<string, unknown>
    emitted: boolean
    taskId?: string
    sessionId?: string
    episodeId?: string
    decisionId?: string
    reasonCode?: string
  }>()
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
      ...(this.options.taskId ? { taskId: this.options.taskId } : {}),
      ...(this.options.sessionId ? { sessionId: this.options.sessionId } : {}),
      callIndex: record.callIndex ?? this.callIndex,
      ...rest,
      ...(rawArguments === undefined ? {} : {
        rawArgumentBytes: Buffer.byteLength(rawArguments, 'utf8'),
        rawArgumentHash: createHash('sha256').update(rawArguments).digest('hex'),
        ...(this.options.capturePrompts ? { rawArguments } : {}),
      }),
    }
    if (this.filePath) appendFileSync(this.filePath, `${JSON.stringify(entry)}\n`, 'utf8')
    if (entry.requestId) {
      if (this.emittedRequestIds.has(entry.requestId)) return
      this.emittedRequestIds.add(entry.requestId)
    }
    const pending = this.registry.enqueue(() => this.sendToLangfuse(entry))
    if (!pending) return
    this.pending.add(pending)
    void pending.finally(() => {
      this.pending.delete(pending)
    })
  }

  recordEvent(event: ObserverEventInput): void {
    const entry: ObserverEvent = {
      traceId: this.traceId,
      ...(this.options.taskId ? { taskId: this.options.taskId } : {}),
      ...(this.options.sessionId ? { sessionId: this.options.sessionId } : {}),
      occurredAt: new Date().toISOString(),
      ...event,
      details: this.options.capturePrompts ? event.details : summaryFields(event.details),
      input: this.observationIO(event.input ?? event.details),
      output: this.observationIO(event.output ?? {
        ...event.details,
        ...(event.reasonCode ? { reasonCode: event.reasonCode } : {}),
      }),
    }
    if (this.filePath) appendFileSync(this.filePath, `${JSON.stringify(entry)}\n`, 'utf8')
    const execution = entry.event.startsWith('execution.')
    const eventId = execution ? `execution:${entry.decisionId ?? entry.episodeId ?? randomUUID()}` : randomUUID()
    if (execution) {
      const state = this.stageExecutionEvent(entry, eventId)
      const finalReadback = entry.event === 'execution.readback'
      const finalResult = entry.event === 'execution.result' && (state.details as Record<string, unknown>).businessReadback !== 'pending'
      if ((!finalReadback && !finalResult) || state.emitted) return
      state.emitted = true
    }
    const pending = this.registry.enqueue(() => this.sendEventToLangfuse(entry, eventId))
    if (!pending) return
    this.pending.add(pending)
    void pending.finally(() => this.pending.delete(pending))
  }

  recordDomSnapshot(snapshot: ObserverDomSnapshotInput): void {
    const entry: ObserverEvent = {
      traceId: this.traceId,
      ...(this.options.taskId ? { taskId: this.options.taskId } : {}),
      ...(this.options.sessionId ? { sessionId: this.options.sessionId } : {}),
      occurredAt: new Date().toISOString(),
      event: 'dom.snapshot',
      details: {
        pageRevision: snapshot.pageRevision,
        triggerReason: snapshot.triggerReason,
        route: snapshot.route,
        truncated: snapshot.truncated,
        bytes: snapshot.bytes,
        nodeCount: snapshot.nodeCount,
      },
      input: {
        pageRevision: snapshot.pageRevision,
        triggerReason: snapshot.triggerReason,
        route: snapshot.route,
        fingerprint: snapshot.fingerprint,
        truncated: snapshot.truncated,
        bytes: snapshot.bytes,
        nodeCount: snapshot.nodeCount,
      },
      output: {
        skeleton: snapshot.skeleton,
      },
    }
    // Intentionally skip local JSONL/stdout logging; DOM snapshots only go to remote Langfuse trace.
    const pending = this.registry.enqueue(() => this.sendEventToLangfuse(entry, randomUUID()))
    if (!pending) return
    this.pending.add(pending)
    void pending.finally(() => this.pending.delete(pending))
  }

  async flush(): Promise<void> {
    this.finish()
    while (this.pending.size) await Promise.all(this.pending)
  }

  recordToolSpan(span: ObserverToolSpanInput): void {
    const input = this.observationIO(span.input)
    const output = this.observationIO(span.output)
    if (this.filePath) appendFileSync(this.filePath, `${JSON.stringify({
      traceId: this.traceId,
      taskId: this.options.taskId,
      sessionId: this.options.sessionId,
      event: `tool.${span.name}`,
      toolCallId: span.toolCallId,
      startedAt: span.startedAt,
      endedAt: span.endedAt,
      isError: span.isError === true,
      input,
      output,
      ...(span.details ? { details: span.details } : {}),
    })}\n`, 'utf8')
    const pending = this.registry.enqueue(() => this.sendSpansToLangfuse([{
      traceId: this.otelTraceId,
      spanId: createHash('sha256').update(`${this.traceId}:tool:${span.toolCallId}`).digest('hex').slice(0, 16),
      parentSpanId: this.rootSpanId,
      name: `tool.${span.name}`,
      startTimeUnixNano: String(Date.parse(span.startedAt) * 1_000_000),
      endTimeUnixNano: String(Date.parse(span.endedAt) * 1_000_000),
      attributes: [
        this.attribute('langfuse.trace.name', 'maycur-agent-run'),
        this.attribute('langfuse.observation.type', 'tool'),
        this.attribute('langfuse.observation.input', input),
        this.attribute('langfuse.observation.output', output),
        this.attribute('langfuse.observation.metadata', {
          toolCallId: span.toolCallId,
          toolName: span.name,
          isError: span.isError === true,
          ...(span.details ? { details: span.details } : {}),
        }),
        ...(this.options.taskId ? [this.attribute('langfuse.observation.metadata.taskId', this.options.taskId)] : []),
        ...(this.options.sessionId ? [this.attribute('langfuse.session.id', this.options.sessionId), this.attribute('langfuse.observation.metadata.sessionId', this.options.sessionId)] : []),
      ],
      status: span.isError ? { code: 2, message: 'Tool execution failed' } : { code: 1 },
    }]))
    if (!pending) return
    this.pending.add(pending)
    void pending.finally(() => this.pending.delete(pending))
  }

  finish(summary: ObserverFinishInput = {}): void {
    if (this.finished) return
    this.finished = true
    const endedAt = new Date().toISOString()
    for (const [eventId, state] of this.executionRemoteState) {
      if (state.emitted) continue
      state.emitted = true
      const entry: ObserverEvent = {
        traceId: this.traceId,
        ...(state.taskId ? { taskId: state.taskId } : {}),
        ...(state.sessionId ? { sessionId: state.sessionId } : {}),
        event: `execution.${String(state.details.stage ?? 'result')}`,
        occurredAt: state.lastAt,
        ...(state.episodeId ? { episodeId: state.episodeId } : {}),
        ...(state.decisionId ? { decisionId: state.decisionId } : {}),
        ...(state.reasonCode ? { reasonCode: state.reasonCode } : {}),
        input: state.input,
        output: state.details,
        details: state.details,
      }
      const executionPending = this.registry.enqueue(() => this.sendEventToLangfuse(entry, eventId))
      if (executionPending) {
        this.pending.add(executionPending)
        void executionPending.finally(() => this.pending.delete(executionPending))
      }
    }
    const input = this.observationIO(summary.input)
    const output = this.observationIO(summary.output)
    const terminal = summary.output && typeof summary.output === 'object' ? summary.output as Record<string, unknown> : undefined
    const failed = terminal?.outcome === 'failed' || terminal?.status === 'failed'
    if (this.filePath) appendFileSync(this.filePath, `${JSON.stringify({
      traceId: this.traceId, taskId: this.options.taskId, sessionId: this.options.sessionId,
      event: 'agent.run.finished', occurredAt: endedAt, startedAt: this.startedAt, endedAt, input, output,
    })}\n`, 'utf8')
    const pending = this.registry.enqueue(() => this.sendSpansToLangfuse([{
      traceId: this.otelTraceId, spanId: this.rootSpanId, name: 'maycur-agent-run',
      startTimeUnixNano: String(Date.parse(this.startedAt) * 1_000_000),
      endTimeUnixNano: String(Date.parse(endedAt) * 1_000_000),
      attributes: [
        this.attribute('langfuse.trace.name', 'maycur-agent-run'),
        this.attribute('langfuse.observation.type', 'agent'),
        this.attribute('langfuse.observation.input', input),
        this.attribute('langfuse.observation.output', output),
        ...(this.options.taskId ? [this.attribute('langfuse.observation.metadata.taskId', this.options.taskId)] : []),
        ...(this.options.sessionId ? [this.attribute('langfuse.session.id', this.options.sessionId), this.attribute('langfuse.observation.metadata.sessionId', this.options.sessionId)] : []),
      ],
      status: failed ? { code: 2, message: 'Agent run failed' } : { code: 1 },
    }]))
    if (!pending) return
    this.pending.add(pending)
    void pending.finally(() => this.pending.delete(pending))
  }

  observationIO(value: unknown): unknown {
    if (this.options.capturePrompts && value !== undefined) return redactCredentials(value)
    return { ...summaryFields(value), captureMode: 'summary', contentAvailable: value !== undefined,
      ...(value === undefined ? {} : { serializedBytes: jsonBytes(value) }) }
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

  private attribute(key: string, value: unknown) {
    return { key, value: { stringValue: typeof value === 'string' ? value : JSON.stringify(value) } }
  }

  private async sendToLangfuse(entry: ModelCallObservation): Promise<void> {
    const input = entry.input ?? { messageCount: 0 }
    const output = entry.output ?? { toolCalls: entry.toolCalls.map(({ name }) => name) }
    const traceId = this.otelTraceId
    const spanId = createHash('sha256').update(`${entry.traceId}:${entry.callIndex}`).digest('hex').slice(0, 16)
    const attribute = (key: string, value: unknown) => ({ key, value: { stringValue: typeof value === 'string' ? value : JSON.stringify(value) } })
    const metadata = {
      localTraceId: entry.traceId,
      callIndex: entry.callIndex,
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
      episodeId: entry.episodeId,
      decisionId: entry.decisionId,
      requestId: entry.requestId,
      taskRevision: entry.taskRevision,
      goalId: entry.goalId,
      valueRevisions: entry.valueRevisions,
      evidenceId: entry.evidenceId,
      projectionCoverage: entry.projectionCoverage,
      projectionVariant: entry.projectionVariant,
      projectionEstimatedBytes: entry.projectionEstimatedBytes,
      projectionHistoryTransactionCount: entry.projectionHistoryTransactionCount,
      projectionHistoryDigestCount: entry.projectionHistoryDigestCount,
      projectionOmissionReasons: entry.projectionOmissionReasons,
      details: entry.details,
    }
    const attributes = [
      attribute('langfuse.trace.name', 'maycur-agent-run'),
      attribute('langfuse.observation.type', 'generation'),
      attribute('langfuse.observation.input', input),
      attribute('langfuse.observation.output', output),
      attribute('gen_ai.request.model', entry.model),
      attribute('langfuse.observation.metadata', metadata),
      ...(entry.inputTokens === undefined && entry.cachedInputTokens === undefined && entry.outputTokens === undefined && entry.totalTokens === undefined ? [] : [attribute('langfuse.observation.usage_details', {
        ...(entry.inputTokens === undefined ? {} : { input: entry.inputTokens }),
        ...(entry.cachedInputTokens === undefined ? {} : { input_cache_read: entry.cachedInputTokens }),
        ...(entry.outputTokens === undefined ? {} : { output: entry.outputTokens }),
        ...(entry.totalTokens === undefined ? {} : { total: entry.totalTokens }),
      })]),
      ...(this.options.taskId ? [attribute('langfuse.observation.metadata.taskId', this.options.taskId)] : []),
      ...(this.options.sessionId ? [attribute('langfuse.session.id', this.options.sessionId), attribute('langfuse.observation.metadata.sessionId', this.options.sessionId)] : []),
      ...(entry.stepIndex === undefined ? [] : [attribute('langfuse.observation.metadata.stepIndex', entry.stepIndex)]),
      ...(entry.pageRevision === undefined ? [] : [attribute('langfuse.observation.metadata.pageRevision', entry.pageRevision)]),
      ...(entry.lastActionType ? [attribute('langfuse.observation.metadata.lastActionType', entry.lastActionType)] : []),
      ...(entry.staleRecovery === undefined ? [] : [attribute('langfuse.observation.metadata.staleRecovery', entry.staleRecovery)]),
    ]
    const generationNames: Record<ModelCallObservation['purpose'], string> = {
      agent: 'llm.agent', compaction: 'llm.compaction',
      llm_recover: 'llm.recover', llm_verify: 'llm.verify',
    }
    const child = { traceId, spanId, parentSpanId: this.rootSpanId, name: generationNames[entry.purpose], startTimeUnixNano: String(Date.parse(entry.startedAt) * 1_000_000), endTimeUnixNano: String(Date.parse(entry.endedAt) * 1_000_000), attributes, status: entry.failure ? { code: 2, message: entry.failure } : { code: 1 } }
    await this.sendSpansToLangfuse([child])
  }

  private async sendEventToLangfuse(entry: ObserverEvent, eventId: string): Promise<void> {
    const execution = entry.event.startsWith('execution.')
    const executionKey = execution ? eventId : undefined
    const mergedExecution = executionKey ? this.executionRemoteState.get(executionKey)! : undefined
    const warningMessages: Record<string, string> = {
      LOW_CONFIDENCE: 'Candidate confidence did not meet the decision threshold',
      SCOPE_TOO_LARGE: 'Candidate scope exceeded the configured count or byte budget',
      PLAN_INVALID: 'Task material validation failed; see issue paths and recovery direction',
      PLAN_PATCH_INVALID: 'Task patch validation failed; previous material was preserved',
      PLAN_PATCH_NO_PROGRESS: 'The patch did not resolve the current blocker; progress was preserved',
      PLAN_BUDGET_EXHAUSTED: 'Automatic PLAN correction attempts for the same facts were exhausted; waiting for user retry or new information',
    }
    const warning = entry.reasonCode && /invalid|limit|large|confidence|exhausted|no_progress|timeout|failed|error|ambiguous|stale|rejected/i.test(entry.reasonCode)
    const attributes = [
      this.attribute('langfuse.trace.name', 'maycur-agent-run'),
      this.attribute('langfuse.observation.type', execution ? 'tool' : 'event'),
      this.attribute('langfuse.observation.input', execution ? mergedExecution!.input : entry.input),
      this.attribute('langfuse.observation.output', execution ? mergedExecution!.details : entry.output),
      ...(warning ? [
        this.attribute('langfuse.observation.level', 'WARNING'),
        this.attribute('langfuse.observation.status_message', `${warningMessages[entry.reasonCode!] ?? 'Decision could not be applied safely'} (${entry.reasonCode})`),
      ] : []),
      ...(entry.taskId ? [this.attribute('langfuse.observation.metadata.taskId', entry.taskId)] : []),
      ...(entry.sessionId ? [this.attribute('langfuse.session.id', entry.sessionId), this.attribute('langfuse.observation.metadata.sessionId', entry.sessionId)] : []),
      ...(entry.episodeId ? [this.attribute('langfuse.observation.metadata.episodeId', entry.episodeId)] : []),
      ...(entry.decisionId ? [this.attribute('langfuse.observation.metadata.decisionId', entry.decisionId)] : []),
      ...(entry.reasonCode ? [this.attribute('langfuse.observation.metadata.reasonCode', entry.reasonCode)] : []),
      ...(!execution && entry.details ? [this.attribute('langfuse.observation.metadata.details', entry.details)] : []),
    ]
    const child = {
      traceId: this.otelTraceId,
      spanId: createHash('sha256').update(`${entry.traceId}:event:${eventId}`).digest('hex').slice(0, 16),
      parentSpanId: this.rootSpanId,
      name: execution ? 'execution' : entry.event,
      startTimeUnixNano: String(Date.parse(mergedExecution?.startedAt ?? entry.occurredAt) * 1_000_000),
      endTimeUnixNano: String(Date.parse(entry.occurredAt) * 1_000_000),
      attributes,
      status: { code: 1 },
    }
    await this.sendSpansToLangfuse([child])
  }

  private stageExecutionEvent(entry: ObserverEvent, eventId: string) {
    const details: Record<string, unknown> = summaryFields({ ...entry.details, ...(entry.reasonCode ? { reasonCode: entry.reasonCode } : {}) })
    const prior = this.executionRemoteState.get(eventId)
    const state = {
      startedAt: prior?.startedAt ?? entry.occurredAt,
      lastAt: entry.occurredAt,
      input: prior?.input ?? entry.input ?? details,
      details: { ...prior?.details, ...details, stage: entry.event.slice('execution.'.length) },
      emitted: prior?.emitted ?? false,
      ...(entry.taskId ? { taskId: entry.taskId } : prior?.taskId ? { taskId: prior.taskId } : {}),
      ...(entry.sessionId ? { sessionId: entry.sessionId } : prior?.sessionId ? { sessionId: prior.sessionId } : {}),
      ...(entry.episodeId ? { episodeId: entry.episodeId } : prior?.episodeId ? { episodeId: prior.episodeId } : {}),
      ...(entry.decisionId ? { decisionId: entry.decisionId } : prior?.decisionId ? { decisionId: prior.decisionId } : {}),
      ...(entry.reasonCode ? { reasonCode: entry.reasonCode } : prior?.reasonCode ? { reasonCode: prior.reasonCode } : {}),
    }
    this.executionRemoteState.set(eventId, state)
    return state
  }

  private async sendSpansToLangfuse(spans: unknown[]): Promise<void> {
    const secretKey = process.env.LANGFUSE_SECRET_KEY
    const publicKey = process.env.LANGFUSE_PUBLIC_KEY
    if (!secretKey || !publicKey) return
    const fetchImpl = this.options.fetch ?? globalThis.fetch
    if (!fetchImpl) return
    const body = { resourceSpans: [{ resource: { attributes: [this.attribute('service.name', 'maycur-agent')] }, scopeSpans: [{ spans }] }] }
    const controller = new AbortController()
    let timeout: ReturnType<typeof setTimeout> | undefined
    try {
      const request = Promise.resolve().then(async () => {
        const baseUrl = (process.env.LANGFUSE_BASE_URL ?? 'https://cloud.langfuse.com').replace(/\/$/, '')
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
      }).then(undefined, (error) => { this.logger.error('langfuse.ingestion.failed', {}, { failureCode: error instanceof Error ? error.message : String(error) }) })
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
