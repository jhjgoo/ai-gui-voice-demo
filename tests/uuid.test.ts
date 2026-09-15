import { afterEach, expect, it, vi } from 'vitest'
import { createUuid } from '../src/web/sdk-runtime/Uuid.js'

afterEach(() => vi.unstubAllGlobals())

it('uses native UUID generation when available', () => {
  vi.stubGlobal('crypto', { randomUUID: () => 'native-id' })
  expect(createUuid()).toBe('native-id')
})

it('generates UUID v4 using secure random bytes without randomUUID', () => {
  const crypto = globalThis.crypto
  vi.stubGlobal('crypto', { getRandomValues: crypto.getRandomValues.bind(crypto) })
  const ids = Array.from({ length: 100 }, () => createUuid())
  expect(new Set(ids).size).toBe(100)
  for (const id of ids) expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
})

it('reports missing secure randomness clearly', () => {
  vi.stubGlobal('crypto', undefined)
  expect(() => createUuid()).toThrow('Secure random generation is unavailable')
})
