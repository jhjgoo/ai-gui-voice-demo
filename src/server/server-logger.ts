export type ServerLogLevel = 'off' | 'error' | 'info' | 'debug'

export type ServerLogScope = {
  workspaceId?: string
  taskId?: string
  sessionId?: string
  pageId?: string
  turnId?: string
  requestId?: string
  toolType?: string
}

export type ServerLogMeta = {
  messageId?: string
  phase?: string
  mode?: string
  status?: string
  failureCode?: string
  socketId?: string
  closeCode?: number
  closeReason?: string
}

type ServerLogEntry = ServerLogScope & ServerLogMeta & {
  at: string
  level: Exclude<ServerLogLevel, 'off'>
  event: string
}

type ServerLoggerOptions = {
  level?: ServerLogLevel
  write?: (line: string) => void
  filePath?: string | false
}

const levelWeight: Record<ServerLogLevel, number> = {
  off: 0,
  error: 1,
  info: 2,
  debug: 3,
}

const configuredLevel = (): ServerLogLevel => {
  const level = process.env.SERVER_LOG_LEVEL
  return level === 'off' || level === 'error' || level === 'info' || level === 'debug'
    ? level
    : 'info'
}

export type ServerLogger = {
  error(event: string, scope: ServerLogScope, meta?: ServerLogMeta): void
  info(event: string, scope: ServerLogScope, meta?: ServerLogMeta): void
  debug(event: string, scope: ServerLogScope, meta?: ServerLogMeta): void
}

export const createServerLogger = (options: ServerLoggerOptions = {}): ServerLogger => {
  const level = options.level ?? configuredLevel()
  const stdout = options.write ?? ((line: string) => process.stdout.write(`${line}\n`))
  const configuredFile = options.filePath === false
    ? undefined
    : options.filePath ?? process.env.SERVER_LOG_FILE ?? resolve(process.cwd(), '.logs/server.log')
  if (configuredFile) mkdirSync(dirname(configuredFile), { recursive: true })
  const write = (line: string): void => {
    stdout(line)
    if (configuredFile) appendFileSync(configuredFile, `${line}\n`, 'utf8')
  }

  const emit = (
    entryLevel: Exclude<ServerLogLevel, 'off'>,
    event: string,
    scope: ServerLogScope,
    meta: ServerLogMeta = {},
  ) => {
    if (levelWeight[entryLevel] > levelWeight[level]) return
    const entry: ServerLogEntry = { at: new Date().toISOString(), level: entryLevel, event }
    if (scope.workspaceId) entry.workspaceId = scope.workspaceId
    if (scope.taskId) entry.taskId = scope.taskId
    if (scope.sessionId) entry.sessionId = scope.sessionId
    if (scope.pageId) entry.pageId = scope.pageId
    if (scope.turnId) entry.turnId = scope.turnId
    if (scope.requestId) entry.requestId = scope.requestId
    if (scope.toolType) entry.toolType = scope.toolType
    if (meta.status) entry.status = meta.status
    if (meta.messageId) entry.messageId = meta.messageId
    if (meta.phase) entry.phase = meta.phase
    if (meta.mode) entry.mode = meta.mode
    if (meta.failureCode) entry.failureCode = meta.failureCode
    if (meta.socketId) entry.socketId = meta.socketId
    if (typeof meta.closeCode === 'number') entry.closeCode = meta.closeCode
    if (meta.closeReason) entry.closeReason = meta.closeReason
    write(JSON.stringify(entry))
  }

  return {
    error: (event, scope, meta) => emit('error', event, scope, meta),
    info: (event, scope, meta) => emit('info', event, scope, meta),
    debug: (event, scope, meta) => emit('debug', event, scope, meta),
  }
}
import { appendFileSync, mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
