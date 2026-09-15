import { afterEach, expect, it, vi } from 'vitest'
import { createRuntimeLogger } from '../src/web/sdk-runtime/RuntimeLogger.js'

afterEach(() => vi.restoreAllMocks())

it('is silent by default', () => {
  const debug = vi.spyOn(console, 'debug').mockImplementation(() => undefined)

  createRuntimeLogger().debug('page.observe', { title: 'Private form' })

  expect(debug).not.toHaveBeenCalled()
})

it('prints evidence only at debug level', () => {
  const debug = vi.spyOn(console, 'debug').mockImplementation(() => undefined)

  createRuntimeLogger('debug').debug('page.execute', { reason: 'Element is not interactable' })

  expect(debug).toHaveBeenCalledWith('[MaycurAiRuntime][page.execute]', { reason: 'Element is not interactable' })
})

it('prints failures at error and debug levels', () => {
  const error = vi.spyOn(console, 'error').mockImplementation(() => undefined)

  createRuntimeLogger('error').error('transport', { reason: 'closed' })
  createRuntimeLogger('debug').error('transport', { reason: 'closed' })

  expect(error).toHaveBeenCalledTimes(2)
  expect(error).toHaveBeenCalledWith('[MaycurAiRuntime][transport]', { reason: 'closed' })
})
