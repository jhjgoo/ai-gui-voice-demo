export type BenchmarkCounts = {
  expectedDiscoveries: number
  discoveredExpected: number
  outputCandidates: number
  executableCandidates: number
  mechanicalAttempts: number
  mechanicalSuccesses: number
  clickAttempts: number
  falseClicks: number
  taskAttempts: number
  completedTasks: number
}

export type BenchmarkMetrics = {
  discoveryRecall: number
  candidatePrecision: number
  mechanicalSuccess: number
  falseClickRate: number
  taskCompletion: number
}

export const P0_THRESHOLDS: BenchmarkMetrics = {
  discoveryRecall: 0.9,
  candidatePrecision: 0.92,
  mechanicalSuccess: 0.95,
  falseClickRate: 0.05,
  taskCompletion: 0.75,
}

const ratio = (numerator: number, denominator: number, denominatorName: keyof BenchmarkCounts) => {
  if (denominator === 0) {
    throw new Error(`Benchmark denominator ${denominatorName} must be greater than zero`)
  }
  return numerator / denominator
}

export const calculateMetrics = (counts: BenchmarkCounts): BenchmarkMetrics => ({
  discoveryRecall: ratio(counts.discoveredExpected, counts.expectedDiscoveries, 'expectedDiscoveries'),
  candidatePrecision: ratio(counts.executableCandidates, counts.outputCandidates, 'outputCandidates'),
  mechanicalSuccess: ratio(counts.mechanicalSuccesses, counts.mechanicalAttempts, 'mechanicalAttempts'),
  falseClickRate: ratio(counts.falseClicks, counts.clickAttempts, 'clickAttempts'),
  taskCompletion: ratio(counts.completedTasks, counts.taskAttempts, 'taskAttempts'),
})

export type ThresholdEvaluation = {
  passed: boolean
  failures: string[]
  checks: Record<keyof BenchmarkMetrics, boolean>
}

export const evaluateThresholds = (metrics: BenchmarkMetrics): ThresholdEvaluation => {
  const checks = {
    discoveryRecall: metrics.discoveryRecall >= P0_THRESHOLDS.discoveryRecall,
    candidatePrecision: metrics.candidatePrecision >= P0_THRESHOLDS.candidatePrecision,
    mechanicalSuccess: metrics.mechanicalSuccess >= P0_THRESHOLDS.mechanicalSuccess,
    falseClickRate: metrics.falseClickRate <= P0_THRESHOLDS.falseClickRate,
    taskCompletion: metrics.taskCompletion >= P0_THRESHOLDS.taskCompletion,
  }
  const failures: string[] = []
  if (!checks.discoveryRecall) failures.push(`discoveryRecall ${metrics.discoveryRecall.toFixed(4)} is below required ${P0_THRESHOLDS.discoveryRecall.toFixed(4)}`)
  if (!checks.candidatePrecision) failures.push(`candidatePrecision ${metrics.candidatePrecision.toFixed(4)} is below required ${P0_THRESHOLDS.candidatePrecision.toFixed(4)}`)
  if (!checks.mechanicalSuccess) failures.push(`mechanicalSuccess ${metrics.mechanicalSuccess.toFixed(4)} is below required ${P0_THRESHOLDS.mechanicalSuccess.toFixed(4)}`)
  if (!checks.falseClickRate) failures.push(`falseClickRate ${metrics.falseClickRate.toFixed(4)} exceeds maximum ${P0_THRESHOLDS.falseClickRate.toFixed(4)}`)
  if (!checks.taskCompletion) failures.push(`taskCompletion ${metrics.taskCompletion.toFixed(4)} is below required ${P0_THRESHOLDS.taskCompletion.toFixed(4)}`)
  return { passed: failures.length === 0, failures, checks }
}

export const percentile = (samples: number[], quantile: number): number => {
  if (samples.length === 0) throw new Error('Latency samples must not be empty')
  const ordered = [...samples].sort((left, right) => left - right)
  return ordered[Math.ceil(quantile * ordered.length) - 1]!
}
