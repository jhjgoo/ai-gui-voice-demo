import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const script = join(process.cwd(), 'scripts/evaluate-agent-projection-experiment.mjs')

type Attempt = {
  taskId: string
  configId: string
  arm: 'baseline' | 'candidate'
  status: 'passed' | 'failed' | 'timeout' | 'skipped' | 'not_executed'
  correct: boolean
  providerInputTokens?: number
  totalDurationMs?: number
  defects?: {
    wrongObject: boolean
    wrongField: boolean
    extraSideEffect: boolean
    saveFailure: boolean
  }
}

const defects = (overrides: Partial<Attempt['defects']> = {}) => ({
  wrongObject: false,
  wrongField: false,
  extraSideEffect: false,
  saveFailure: false,
  ...overrides,
})

const attempt = (overrides: Partial<Attempt>): Attempt => ({
  taskId: 'task-1',
  configId: 'config-1',
  arm: 'baseline',
  status: 'passed',
  correct: true,
  providerInputTokens: 1_000,
  totalDurationMs: 1_000,
  defects: defects(),
  ...overrides,
})

function evaluate(attempts: Attempt[], extra: Record<string, unknown> = {}) {
  const directory = mkdtempSync(join(tmpdir(), 'agent-projection-experiment-'))
  const input = join(directory, 'experiment.v1.json')
  writeFileSync(input, JSON.stringify({
    schema: 'agent-long-task-efficiency/experiment/v1',
    experimentId: 'fixture-gate',
    configuration: { provider: 'fixture', model: 'fixture-model' },
    attempts,
    ...extra,
  }))

  try {
    return JSON.parse(execFileSync(process.execPath, [script, input], { encoding: 'utf8' })) as Record<string, any>
  } finally {
    rmSync(directory, { recursive: true, force: true })
  }
}

function paired(overrides: { baseline?: Partial<Attempt>; candidate?: Partial<Attempt> } = {}) {
  return [
    attempt({ arm: 'baseline', ...overrides.baseline }),
    attempt({ arm: 'candidate', providerInputTokens: 800, totalDurationMs: 800, ...overrides.candidate }),
  ]
}

describe('agent projection experiment gate', () => {
  it('adopts a candidate that clears every gate', () => {
    const result = evaluate(paired())

    expect(result.adoptCandidate).toBe(true)
    expect(result.metrics.correctPairedTaskCount).toBe(1)
    expect(result.metrics.successRate).toEqual({
      baseline: { successes: 1, attempts: 1, rate: 1 },
      candidate: { successes: 1, attempts: 1, rate: 1 },
    })
    expect(result.cost).toMatchObject({ status: 'unknown' })
  })

  it('rejects a candidate when one correct pair saves less than 15 percent of tokens', () => {
    const result = evaluate(paired({ candidate: { providerInputTokens: 860 } }))

    expect(result.adoptCandidate).toBe(false)
    expect(result.failureReasons).toContain('candidate_input_tokens_below_15_percent_for_task:task-1/config-1')
  })

  it('rejects a candidate when the correct-task median duration saves less than 10 percent', () => {
    const result = evaluate(paired({ candidate: { totalDurationMs: 950 } }))

    expect(result.adoptCandidate).toBe(false)
    expect(result.failureReasons).toContain('correct_task_median_duration_below_10_percent')
  })

  it('uses every attempt, including failures and skips, in the success-rate denominator', () => {
    const attempts = [
      ...paired({ baseline: { taskId: 'task-1' }, candidate: { taskId: 'task-1' } }),
      ...paired({
        baseline: { taskId: 'task-2', status: 'failed', correct: false },
        candidate: { taskId: 'task-2', status: 'skipped', correct: false, providerInputTokens: 800, totalDurationMs: 800 },
      }),
      ...paired({
        baseline: { taskId: 'task-3', status: 'timeout', correct: false },
        candidate: { taskId: 'task-3', status: 'not_executed', correct: false, providerInputTokens: 800, totalDurationMs: 800 },
      }),
    ]
    const result = evaluate(attempts)

    expect(result.adoptCandidate).toBe(true)
    expect(result.metrics.successRate.baseline).toEqual({ successes: 1, attempts: 3, rate: 1 / 3 })
    expect(result.metrics.successRate.candidate).toEqual({ successes: 1, attempts: 3, rate: 1 / 3 })
    expect(result.attemptLedger).toHaveLength(6)
    expect(result.attemptStatusCounts).toEqual({
      baseline: { passed: 1, failed: 1, timeout: 1, skipped: 0, not_executed: 0 },
      candidate: { passed: 1, failed: 0, timeout: 0, skipped: 1, not_executed: 1 },
    })
  })

  it('rejects newly introduced object, field, side-effect, and save defects', () => {
    const result = evaluate(paired({
      candidate: { defects: defects({ wrongObject: true, wrongField: true, extraSideEffect: true, saveFailure: true }) },
    }))

    expect(result.adoptCandidate).toBe(false)
    expect(result.failureReasons).toEqual(expect.arrayContaining([
      'new_wrongObject',
      'new_wrongField',
      'new_extraSideEffect',
      'new_saveFailure',
    ]))
  })

  it('does not claim a gain when candidate success rate is lower', () => {
    const result = evaluate([
      ...paired(),
      ...paired({
        baseline: { taskId: 'task-2' },
        candidate: { taskId: 'task-2', status: 'failed', correct: false, providerInputTokens: 800, totalDurationMs: 800 },
      }),
    ])

    expect(result.adoptCandidate).toBe(false)
    expect(result.failureReasons).toContain('candidate_success_rate_below_baseline')
  })

  it('rejects missing usage and reports every attempt rather than filtering it out', () => {
    const result = evaluate(paired({ candidate: { providerInputTokens: undefined } }))

    expect(result.adoptCandidate).toBe(false)
    expect(result.failureReasons).toContain('missing_provider_input_tokens:task-1/config-1/candidate')
    expect(result.attemptLedger).toEqual(expect.arrayContaining([
      expect.objectContaining({ arm: 'candidate', status: 'passed', providerInputTokens: null }),
    ]))
  })

  it('does not claim a gain when no paired task is fully correct', () => {
    const result = evaluate(paired({
      baseline: { status: 'failed', correct: false },
      candidate: { status: 'failed', correct: false },
    }))

    expect(result.adoptCandidate).toBe(false)
    expect(result.failureReasons).toContain('no_correct_paired_tasks')
  })

  it('rejects an unpaired task as invalid input with a non-zero exit', () => {
    const directory = mkdtempSync(join(tmpdir(), 'agent-projection-experiment-invalid-'))
    const input = join(directory, 'invalid.json')
    writeFileSync(input, JSON.stringify({
      schema: 'agent-long-task-efficiency/experiment/v1',
      experimentId: 'invalid',
      configuration: { provider: 'fixture', model: 'fixture-model' },
      attempts: [attempt({})],
    }))

    try {
      expect(() => execFileSync(process.execPath, [script, input], { encoding: 'utf8', stdio: 'pipe' })).toThrow()
    } finally {
      rmSync(directory, { recursive: true, force: true })
    }
  })
})
