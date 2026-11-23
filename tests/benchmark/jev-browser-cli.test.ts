import { expect, it, vi } from 'vitest'
import { parseCli, flushBenchmarkTelemetry, readBehaviorSourceEntries } from '../../scripts/benchmark-jev-browser.js'
import { ModelObserver } from '../../src/server/model-observer.js'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

it('fingerprints current sources when a tracked file was deleted without suppressing other read errors', () => {
  const directory = mkdtempSync(join(tmpdir(), 'benchmark-manifest-'))
  try {
    writeFileSync(join(directory, 'kept.ts'), 'current')
    writeFileSync(join(directory, 'removed.ts'), 'retired')
    rmSync(join(directory, 'removed.ts'))
    expect(readBehaviorSourceEntries(['kept.ts', 'removed.ts'], directory)).toEqual([
      { path: 'kept.ts', content: Buffer.from('current') },
    ])
    expect(() => readBehaviorSourceEntries(['.'], directory)).toThrow()
  } finally {
    rmSync(directory, { recursive: true, force: true })
  }
})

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
