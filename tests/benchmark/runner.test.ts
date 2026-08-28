import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

describe('P0 benchmark command', () => {
  it('exposes the threshold-enforcing JSON benchmark runner', () => {
    const packageJson = JSON.parse(readFileSync('package.json', 'utf8')) as { scripts?: Record<string, string> }
    expect(packageJson.scripts?.['benchmark:p0']).toBe('node scripts/p0-dom-benchmark.mjs')
    expect(existsSync('scripts/p0-dom-benchmark.mjs')).toBe(true)
  })
})
