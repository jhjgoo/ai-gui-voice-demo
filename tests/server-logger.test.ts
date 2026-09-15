import { expect, it } from 'vitest'
import { createServerLogger } from '../src/server/server-logger.js'

it('records socket lifecycle metadata without accepting arbitrary payload fields', () => {
  const lines: string[] = []
  const logger = createServerLogger({ level: 'info', write: (line) => lines.push(line) })

  logger.info('runtime.socket.closed', { sessionId: 'session-1' }, {
    socketId: 'socket-1', closeCode: 1006, closeReason: 'transport-closed', rawPage: 'UNIQUE_PAGE_SECRET',
  } as never)

  expect(JSON.parse(lines[0]!)).toEqual({
    at: expect.any(String), level: 'info', event: 'runtime.socket.closed', sessionId: 'session-1',
    socketId: 'socket-1', closeCode: 1006, closeReason: 'transport-closed',
  })
})

it('persists JSONL entries when a log file is configured', () => {
  const directory = mkdtempSync(join(tmpdir(), 'maycur-server-log-'))
  const filePath = join(directory, 'server.log')
  try {
    const logger = createServerLogger({ level: 'info', write: () => {}, filePath })
    logger.info('tool.dispatched', { sessionId: 'session-1', toolType: 'page.observe.request' })
    expect(readFileSync(filePath, 'utf8')).toContain('"toolType":"page.observe.request"')
  } finally {
    rmSync(directory, { recursive: true, force: true })
  }
})
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
