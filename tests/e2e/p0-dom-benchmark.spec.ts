import { expect, test } from '@playwright/test'
import { evaluateThresholds } from '../benchmark/metrics.js'
import { applyDiscoveryRegressionInMemory, runDiscoveryMechanicalBenchmark } from '../benchmark/p0-browser-benchmark.js'

test.use({ channel: process.env.PLAYWRIGHT_CHANNEL })

test('P0 black-box discovery and mechanical benchmark meets every fixed gate', async ({ page }) => {
  test.setTimeout(120_000)
  const result = await runDiscoveryMechanicalBenchmark(page)
  const diagnostics = JSON.stringify(result, null, 2)

  expect(result.coveredFamilies, diagnostics).toEqual([
    'native', 'aria', 'semantic-free-repeated-card', 'unique-tile', 'portal',
    'custom-modal', 'virtual-list', 'contenteditable', 'open-shadow-dom', 'same-origin-iframe',
  ])
  expect(result.mechanical.actionTypes).toEqual(expect.arrayContaining([
    'click', 'input', 'select', 'scroll', 'pressKey', 'focus',
  ]))
  expect(result.mechanical.failures, diagnostics).toEqual([])
  expect(evaluateThresholds(result.metrics).failures, diagnostics).toEqual([])

  const regression = applyDiscoveryRegressionInMemory(result)
  const regressionEvaluation = evaluateThresholds(regression.metrics)
  expect(regressionEvaluation.passed).toBe(false)
  expect(regressionEvaluation.failures).toContainEqual(expect.stringMatching(/^discoveryRecall .* is below required 0\.9000$/))
  expect(result.metrics.discoveryRecall).toBe(1)
})
