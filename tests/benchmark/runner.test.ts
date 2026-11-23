import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { spawn } from 'node:child_process'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { p0BenchmarkEnabled } from './p0-run-policy.js'
import { countTechnicalFailures } from './p0-runtime-matrix.js'

const root = process.cwd()

describe('P0 benchmark command', () => {
  it('fails without a benchmark report and does not substitute test exit status for a missing report', async () => {
    const directory = await mkdtemp(resolve(tmpdir(), 'maycur-p0-runner-'))
    await writeFile(resolve(directory, 'exit-zero.mjs'), 'process.exit(0)\n')
    await writeFile(resolve(directory, 'package.json'), JSON.stringify({
      scripts: { 'test:e2e': 'node exit-zero.mjs' },
    }))
    const child = spawn(process.execPath, [resolve(root, 'scripts/p0-dom-benchmark.mjs')], {
      cwd: directory,
      env: { ...process.env, P0_MODEL_STUB: '1', PLAYWRIGHT_CHANNEL: undefined },
      stdio: ['ignore', 'ignore', 'pipe'],
    })
    let stderr = ''
    child.stderr.setEncoding('utf8')
    child.stderr.on('data', chunk => { stderr += chunk })
    const exitCode = await new Promise<number | null>(resolveExit => child.once('exit', resolveExit))

    try {
      expect(exitCode).toBe(1)
      expect(stderr).toContain('P0 benchmark did not produce test-results/p0-dom-benchmark.json')
    } finally {
      await rm(directory, { recursive: true, force: true })
    }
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
