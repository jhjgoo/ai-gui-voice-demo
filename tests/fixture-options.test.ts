import { describe, expect, test } from 'vitest'
import { readFixtureOptions } from '../src/web/fixture-options.js'

describe('readFixtureOptions', () => {
  test('uses adversarial fixture and demo adapter when both URL parameters are selected', () => {
    expect(readFixtureOptions('?fixture=adversarial&adapter=demo')).toEqual({ fixture: 'adversarial', adapter: 'demo' })
  })

  test('enables SDK debug logging only for the explicit debug URL value', () => {
    expect(readFixtureOptions('?logLevel=debug')).toEqual({ fixture: 'baseline', adapter: 'off', logLevel: 'debug' })
    expect(readFixtureOptions('?logLevel=verbose')).toEqual({ fixture: 'baseline', adapter: 'off' })
  })

  test('falls back to the safe baseline fixture for omitted or invalid parameters', () => {
    expect(readFixtureOptions('')).toEqual({ fixture: 'baseline', adapter: 'off' })
    expect(readFixtureOptions('?fixture=unknown&adapter=unknown')).toEqual({ fixture: 'baseline', adapter: 'off' })
  })
})
