import { expect, it } from 'vitest'
import { parseCli } from '../../scripts/benchmark-jev-browser.js'

it('keeps Gate opt-in and supports both AgentCore execution modes and A/B comparisons', () => {
  expect(parseCli([])).toMatchObject({ gateEnabled: false })
  for (const arm of ['shared-agent', 'plan-jev'])
    expect(parseCli(['--gate', '--suite', 'autonomy', '--arm', arm])).toMatchObject({ gateEnabled: true, arm })
  expect(parseCli(['--gate', '--suite', 'autonomy', '--comparison', 'ab'])).toMatchObject({ gateEnabled: true })
})

it('refuses to label direct SDK deterministic comparisons as Gate-enabled', () => {
  for (const options of [['--arm', 'plan-deterministic'], ['--comparison', 'cd']])
    expect(() => parseCli(['--gate', '--suite', 'autonomy', ...options])).toThrow('Gate requires AgentCore execution')
})
