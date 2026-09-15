export type RuntimeLogLevel = 'silent' | 'error' | 'debug'

export type RuntimeLogger = {
  debugEnabled?(): boolean
  debug(event: string, details: unknown): void
  error(event: string, details: unknown): void
}

export const createRuntimeLogger = (level: RuntimeLogLevel = 'silent'): RuntimeLogger => ({
  debugEnabled: () => level === 'debug',
  debug(event, details) {
    if (level === 'debug') console.debug(`[MaycurAiRuntime][${event}]`, details)
  },
  error(event, details) {
    if (level !== 'silent') console.error(`[MaycurAiRuntime][${event}]`, details)
  },
})
