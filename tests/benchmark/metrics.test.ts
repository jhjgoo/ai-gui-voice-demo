import { describe, expect, it } from 'vitest'
import {
  P0_THRESHOLDS,
  calculateMetrics,
  evaluateThresholds,
  percentile,
  type BenchmarkCounts,
} from './metrics.js'

const passingCounts: BenchmarkCounts = {
  expectedDiscoveries: 100,
  discoveredExpected: 90,
  outputCandidates: 100,
  executableCandidates: 92,
  mechanicalAttempts: 100,
  mechanicalSuccesses: 95,
  clickAttempts: 100,
  falseClicks: 5,
  taskAttempts: 4,
  completedTasks: 3,
}

describe('P0 benchmark metrics', () => {
  it('computes the five fixed metrics from raw counts', () => {
    expect(calculateMetrics(passingCounts)).toEqual({
      discoveryRecall: 0.9,
      candidatePrecision: 0.92,
      mechanicalSuccess: 0.95,
      falseClickRate: 0.05,
      taskCompletion: 0.75,
    })
    expect(P0_THRESHOLDS).toEqual({
      discoveryRecall: 0.9,
      candidatePrecision: 0.92,
      mechanicalSuccess: 0.95,
      falseClickRate: 0.05,
      taskCompletion: 0.75,
    })
  })

  it.each([
    'expectedDiscoveries',
    'outputCandidates',
    'mechanicalAttempts',
    'clickAttempts',
    'taskAttempts',
  ] as const)('throws when the %s denominator is zero', (denominator) => {
    expect(() => calculateMetrics({ ...passingCounts, [denominator]: 0 })).toThrow(
      `Benchmark denominator ${denominator} must be greater than zero`,
    )
  })

  it('reports every failed threshold with actual and required values', () => {
    const evaluation = evaluateThresholds(calculateMetrics({
      ...passingCounts,
      discoveredExpected: 89,
      executableCandidates: 91,
      mechanicalSuccesses: 94,
      falseClicks: 6,
      completedTasks: 2,
    }))

    expect(evaluation.passed).toBe(false)
    expect(evaluation.failures).toEqual([
      'discoveryRecall 0.8900 is below required 0.9000',
      'candidatePrecision 0.9100 is below required 0.9200',
      'mechanicalSuccess 0.9400 is below required 0.9500',
      'falseClickRate 0.0600 exceeds maximum 0.0500',
      'taskCompletion 0.5000 is below required 0.7500',
    ])
  })

  it('computes nearest-rank latency percentiles and rejects an empty sample', () => {
    expect(percentile([40, 10, 30, 20], 0.5)).toBe(20)
    expect(percentile([40, 10, 30, 20], 0.95)).toBe(40)
    expect(() => percentile([], 0.5)).toThrow('Latency samples must not be empty')
  })
})
