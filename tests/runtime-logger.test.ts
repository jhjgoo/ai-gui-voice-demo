import { afterEach, expect, it, vi } from 'vitest'
import { createRuntimeLogger, sanitizeRuntimeLogger } from '../src/web/sdk-runtime/RuntimeLogger.js'

afterEach(() => vi.restoreAllMocks())

it('is silent by default', () => {
  const debug = vi.spyOn(console, 'debug').mockImplementation(() => undefined)

  createRuntimeLogger().debug('page.observe', { title: 'Private form' })

  expect(debug).not.toHaveBeenCalled()
})

it('prints evidence only at debug level', () => {
  const debug = vi.spyOn(console, 'debug').mockImplementation(() => undefined)

  createRuntimeLogger('debug').debug('page.execute', { code: 'ELEMENT_NOT_INTERACTABLE' })

  expect(debug).toHaveBeenCalledWith('[MaycurAiRuntime][page.execute]', { code: 'ELEMENT_NOT_INTERACTABLE' })
})

it('prints failures at error and debug levels', () => {
  const error = vi.spyOn(console, 'error').mockImplementation(() => undefined)

  createRuntimeLogger('error').error('transport', { code: 'CLOSED' })
  createRuntimeLogger('debug').error('transport', { code: 'CLOSED' })

  expect(error).toHaveBeenCalledTimes(2)
  expect(error).toHaveBeenCalledWith('[MaycurAiRuntime][transport]', { code: 'CLOSED' })
})

it('keeps raw DOM, action, and receipt payloads out of every emitted level', () => {
  const debug = vi.spyOn(console, 'debug').mockImplementation(() => undefined)
  const error = vi.spyOn(console, 'error').mockImplementation(() => undefined)
  const payload = {
    action: { type: 'input', value: 'salary-secret', target: { elementId: 'target-1' } },
    observation: { content: 'Private page content', elements: [{ accessibleName: 'Private field' }] },
    message: { type: 'tool.result', payload: 'receipt-secret' },
    pageId: 'page-1',
    pageRevision: 3,
  }

  createRuntimeLogger('debug').debug('page.observe', payload)
  createRuntimeLogger('error').error('runtime.execute.failed', payload)

  const emitted = debug.mock.calls[0]![1]
  const failed = error.mock.calls[0]![1]
  for (const details of [emitted, failed]) {
    expect(JSON.stringify(details)).not.toContain('secret')
    expect(JSON.stringify(details)).not.toContain('Private')
    expect(details).toEqual({
      action: { type: 'input', target: { elementId: 'target-1' } },
      pageId: 'page-1',
      pageRevision: 3,
    })
  }
})

it('keeps unsafe root values and array strings away from injected custom loggers', () => {
  const custom = { debug: vi.fn(), error: vi.fn() }
  const logger = sanitizeRuntimeLogger(custom)
  const payload = {
    raw: 'root page text',
    attributes: ['aria-label=Private field', { outerHTML: '<input value=salary-secret>' }],
    reason: 'Element <button>Private button</button> failed',
    status: 'failed',
  }

  logger.debug('page.execute.debug', payload)
  logger.error('runtime.failed', payload)
  logger.error('runtime.raw', 'failed because Private page text')

  for (const call of [...custom.debug.mock.calls, ...custom.error.mock.calls]) {
    expect(JSON.stringify(call)).not.toContain('Private')
    expect(JSON.stringify(call)).not.toContain('secret')
  }
  expect(custom.debug).toHaveBeenCalledWith('page.execute.debug', { status: 'failed' })
  expect(custom.error).toHaveBeenCalledWith('runtime.raw', '[redacted]')
})

it('redacts token-shaped root input and primitive entries under retained array keys', () => {
  const custom = { debug: vi.fn(), error: vi.fn() }
  const logger = sanitizeRuntimeLogger(custom)
  logger.debug('page.observe', 'password123')
  logger.error('runtime.failed', { result: ['password123', 13800138000, { status: 'failed', value: 'password123' }] })
  expect(custom.debug).toHaveBeenCalledWith('page.observe', '[redacted]')
  expect(custom.error).toHaveBeenCalledWith('runtime.failed', {
    result: ['[redacted]', '[redacted]', { status: 'failed' }],
  })
})
