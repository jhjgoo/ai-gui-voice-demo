export type RuntimeLogLevel = 'silent' | 'error' | 'debug'

export type RuntimeLogger = {
  debugEnabled?(): boolean
  debug(event: string, details: unknown): void
  error(event: string, details: unknown): void
}

const safeKeys = new Set([
  'type', 'kind', 'code', 'status', 'state', 'action', 'strategy', 'dispatch', 'effect', 'execution', 'evidence',
  'target', 'handle', 'elementId', 'documentId', 'observationId', 'pageRevision', 'pageId', 'generation', 'sessionId',
  'requestId', 'messageId', 'rect', 'top', 'left', 'offsetX', 'offsetY', 'tagName', 'role',
  'disabled', 'readOnly', 'checked', 'selected', 'expanded', 'required', 'visible', 'attached', 'enabled', 'editable',
  'interactive', 'x', 'y', 'attempt', 'attempts',
  'result', 'failure', 'verification',
  'timing',
  'dispatchMs', 'settleMs', 'observeMs', 'effectCheckMs', 'totalMs', 'width', 'height',
])
const technicalKeys = new Set(['type', 'kind', 'code', 'status', 'state', 'action', 'strategy', 'dispatch', 'effect'])
const safeLowercaseString = /^[a-z][a-z0-9_-]*(?:\.[a-z][a-z0-9_-]*)?$/
const safeTechnicalString = /^[A-Z][A-Z0-9_-]*$/

const redact = (value: unknown, key?: string, depth = 0): unknown => {
  if (typeof value === 'string') {
    const safe = key !== undefined && (safeLowercaseString.test(value) || (technicalKeys.has(key) && safeTechnicalString.test(value)))
    return safe ? value : '[redacted]'
  }
  if (!value || typeof value !== 'object') return value
  if (depth >= 8) return '[redacted]'
  if (Array.isArray(value)) return value.map((item) => typeof item === 'object' ? redact(item, key, depth + 1) : '[redacted]')
  return Object.fromEntries(Object.entries(value).filter(([key]) => safeKeys.has(key)).map(([key, item]) => [
    key,
    redact(item, key, depth + 1),
  ]))
}

export const createRuntimeLogger = (level: RuntimeLogLevel = 'silent'): RuntimeLogger => ({
  debugEnabled: () => level === 'debug',
  debug(event, details) {
    if (level === 'debug') console.debug(`[MaycurAiRuntime][${event}]`, redact(details))
  },
  error(event, details) {
    if (level !== 'silent') console.error(`[MaycurAiRuntime][${event}]`, redact(details))
  },
})

export const sanitizeRuntimeLogger = (logger: RuntimeLogger): RuntimeLogger => ({
  debugEnabled: logger.debugEnabled?.bind(logger),
  debug: (event, details) => logger.debug(event, redact(details)),
  error: (event, details) => logger.error(event, redact(details)),
})
