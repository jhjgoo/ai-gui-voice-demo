import type { FixtureKind } from './host-form/expense-form-state.js'

export type FixtureOptions = {
  fixture: FixtureKind
  adapter: 'off' | 'demo'
  logLevel?: 'debug'
}

export const readFixtureOptions = (search: string): FixtureOptions => {
  const parameters = new URLSearchParams(search)
  return {
    fixture: parameters.get('fixture') === 'adversarial' ? 'adversarial' : 'baseline',
    adapter: parameters.get('adapter') === 'demo' ? 'demo' : 'off',
    ...(parameters.get('logLevel') === 'debug' ? { logLevel: 'debug' as const } : {}),
  }
}
