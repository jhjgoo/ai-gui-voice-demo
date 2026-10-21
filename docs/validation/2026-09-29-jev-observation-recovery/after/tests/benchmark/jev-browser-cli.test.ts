import { expect, it, vi } from 'vitest'
import { parseCli, flushBenchmarkTelemetry } from '../../scripts/benchmark-jev-browser.js'
import { ModelObserver } from '../../src/server/model-observer.js'

it('caps telemetry grace independently of a hanging ingestion request', async () => {
  vi.useFakeTimers()
  const flush = vi.spyOn(ModelObserver, 'flushAll').mockImplementation(() => new Promise(() => {}))
  try {
    let finished = false
    const draining = flushBenchmarkTelemetry().then(() => { finished = true })
    await vi.advanceTimersByTimeAsync(1999)
    expect(finished).toBe(false)
    await vi.advanceTimersByTimeAsync(1)
    expect(finished).toBe(true)
    await draining
  } finally {
    flush.mockRestore()
    vi.useRealTimers()
  }
})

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
