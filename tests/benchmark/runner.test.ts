import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { p0BenchmarkEnabled } from './p0-run-policy.js'
import { countTechnicalFailures } from './p0-runtime-matrix.js'

describe('P0 benchmark command', () => {
  it('exposes the threshold-enforcing JSON benchmark runner', () => {
    const packageJson = JSON.parse(readFileSync('package.json', 'utf8')) as { scripts?: Record<string, string> }
    const runner = readFileSync('scripts/p0-dom-benchmark.mjs', 'utf8')
    expect(packageJson.scripts?.['benchmark:p0']).toBe('node scripts/p0-dom-benchmark.mjs')
    expect(existsSync('scripts/p0-dom-benchmark.mjs')).toBe(true)
    expect(runner).toContain("P0_MODEL_STUB: '1'")
  })

  it('disables the P0 spec for an ordinary full E2E run', () => {
    expect(p0BenchmarkEnabled({})).toBe(false)
  })

  it('enables the P0 spec only for the benchmark stub or real-model opt-in', () => {
    expect(p0BenchmarkEnabled({ P0_MODEL_STUB: '1' })).toBe(true)
    expect(p0BenchmarkEnabled({ RUN_REAL_LLM: '1' })).toBe(true)
    expect(p0BenchmarkEnabled({ P0_MODEL_STUB: '0', RUN_REAL_LLM: '0' })).toBe(false)
  })

  it('counts a Runtime socket closure as a technical failure', () => {
    expect(countTechnicalFailures({ rejected: 0, stale: 0, waitingUser: 0, socketClosed: true })).toBe(1)
    expect(countTechnicalFailures({ rejected: 1, stale: 2, waitingUser: 3, socketClosed: false })).toBe(6)
  })
})
