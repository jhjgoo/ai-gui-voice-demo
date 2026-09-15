import { mkdirSync, writeFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import { calculateMetrics, evaluateThresholds, percentile } from '../benchmark/metrics.js'
import { applyDiscoveryRegressionInMemory, runDiscoveryMechanicalBenchmark } from '../benchmark/p0-browser-benchmark.js'
import { p0BenchmarkEnabled } from '../benchmark/p0-run-policy.js'
import { runRuntimeMatrix } from '../benchmark/p0-runtime-matrix.js'

test.use({ channel: process.env.PLAYWRIGHT_CHANNEL })
test.skip(!p0BenchmarkEnabled(process.env), 'P0 benchmark requires P0_MODEL_STUB=1 or RUN_REAL_LLM=1')

test('P0 full black-box DOM benchmark', async ({ page }) => {
  test.setTimeout(360_000)
  const discovery = await runDiscoveryMechanicalBenchmark(page)
  const regression = applyDiscoveryRegressionInMemory(discovery)
  const regressionEvaluation = evaluateThresholds(regression.metrics)
  const matrix = await runRuntimeMatrix(page)
  const counts = {
    ...discovery.counts,
    taskAttempts: matrix.runs.length,
    completedTasks: matrix.runs.filter(({ completed }) => completed).length,
  }
  const metrics = calculateMetrics(counts)
  const thresholds = evaluateThresholds(metrics)
  const durationSamples = matrix.runs.map(({ durationMs }) => durationMs)
  const adapterComparisons = (['Scripted', 'Agent'] as const).flatMap((runner) => {
    const generic = matrix.runs.find((run) => run.fixture === 'adversarial' && run.adapter === 'off' && run.runner === runner)!
    const assisted = matrix.runs.find((run) => run.fixture === 'adversarial' && run.adapter === 'demo' && run.runner === runner)!
    if (!generic || !assisted) return []
    return [{
      runner,
      genericTechnicalFailures: generic.technicalFailures,
      assistedTechnicalFailures: assisted.technicalFailures,
      passed: assisted.technicalFailures <= generic.technicalFailures,
    }]
  })
  const report = {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    modelMode: process.env.RUN_REAL_LLM === '1' ? 'real-model-opt-in' : 'deterministic-model-stub',
    counts,
    metrics,
    thresholds,
    latencyMs: {
      operationP50: percentile(discovery.latenciesMs, 0.5),
      operationP95: percentile(discovery.latenciesMs, 0.95),
      taskDurationP50: percentile(durationSamples, 0.5),
      taskDurationP95: percentile(durationSamples, 0.95),
    },
    discovery: {
      coveredFamilies: discovery.coveredFamilies,
      observations: discovery.observations,
      candidatePairs: discovery.candidatePairs,
      mechanicalFailures: discovery.mechanical.failures,
    },
    negativeFilterProof: {
      originalRecall: discovery.metrics.discoveryRecall,
      filteredRecall: regression.metrics.discoveryRecall,
      failedAsExpected: !regressionEvaluation.passed
        && regressionEvaluation.failures.some((failure) => failure.startsWith('discoveryRecall ')),
      originalRestored: discovery.metrics.discoveryRecall === metrics.discoveryRecall,
    },
    matrix: matrix.runs,
    adapterComparisons,
    failureSamples: [
      ...discovery.mechanical.failures,
      ...matrix.runs.flatMap((run) => run.completed ? [] : run.failureSamples.map((sample) => `${run.fixture}/${run.adapter}/${run.runner}: ${sample}`)),
      ...thresholds.failures,
    ],
  }
  mkdirSync('test-results', { recursive: true })
  writeFileSync('test-results/p0-dom-benchmark.json', `${JSON.stringify(report, null, 2)}\n`)

  const diagnostics = JSON.stringify(report, null, 2)
  expect(discovery.coveredFamilies, diagnostics).toEqual([
    'native', 'aria', 'semantic-free-repeated-card', 'unique-tile', 'portal',
    'custom-modal', 'virtual-list', 'contenteditable', 'open-shadow-dom', 'same-origin-iframe',
  ])
  expect(discovery.mechanical.actionTypes).toEqual(expect.arrayContaining([
    'click', 'input', 'select', 'scroll', 'pressKey', 'focus',
  ]))
  expect(report.negativeFilterProof, diagnostics).toEqual(expect.objectContaining({ failedAsExpected: true, originalRestored: true }))
  expect(matrix.runs.map(({ fixture, adapter, runner }) => `${fixture}/${adapter}/${runner}`), diagnostics).toEqual([
    'baseline/off/Scripted', 'baseline/off/Agent',
    'adversarial/off/Scripted', 'adversarial/off/Agent',
    'adversarial/demo/Scripted', 'adversarial/demo/Agent',
  ])
  expect(adapterComparisons.every(({ passed }) => passed), diagnostics).toBe(true)
  expect(matrix.runs.every(({ technicalFailures, socketClosed }) => technicalFailures === 0 && !socketClosed), diagnostics).toBe(true)
  expect(thresholds.failures, diagnostics).toEqual([])
})
