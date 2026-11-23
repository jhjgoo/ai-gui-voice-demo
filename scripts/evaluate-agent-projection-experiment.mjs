#!/usr/bin/env node
import { readFile } from 'node:fs/promises'
import { relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const INPUT_SCHEMA = 'agent-long-task-efficiency/experiment/v1'
const OUTPUT_SCHEMA = 'agent-long-task-efficiency/experiment-gate/v1'
const ARMS = ['baseline', 'candidate']
const STATUSES = ['passed', 'failed', 'timeout', 'skipped', 'not_executed']
const DEFECTS = ['wrongObject', 'wrongField', 'extraSideEffect', 'saveFailure']

class EvaluationError extends Error {}

function fail(message) {
  throw new EvaluationError(message)
}

function nonEmptyString(value, field) {
  if (typeof value !== 'string' || value.trim() === '') fail(`${field} must be a non-empty string`)
  return value
}

function nonNegativeNumber(attempt, field) {
  const value = attempt[field]
  if (value === undefined) return null
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    fail(`${field} must be a non-negative finite number`)
  }
  return value
}

function normalizeDefects(value) {
  if (value === undefined) return Object.fromEntries(DEFECTS.map((name) => [name, false]))
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    fail('defects must be an object')
  }
  const normalized = {}
  for (const name of DEFECTS) {
    const defect = value[name]
    if (typeof defect !== 'boolean') fail(`defects.${name} must be boolean`)
    normalized[name] = defect
  }
  const unknown = Object.keys(value).filter((name) => !DEFECTS.includes(name))
  if (unknown.length > 0) fail(`unknown defect: ${unknown[0]}`)
  return normalized
}

function normalizeAttempt(raw, index) {
  const field = (name) => `attempts[${index}].${name}`
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) fail(field('') + 'must be an object')
  const arm = raw.arm
  if (!ARMS.includes(arm)) fail(field('arm') + ' must be baseline or candidate')
  const status = raw.status
  if (!STATUSES.includes(status)) fail(field('status') + ` must be one of: ${STATUSES.join(', ')}`)
  if (typeof raw.correct !== 'boolean') fail(field('correct') + ' must be boolean')

  return {
    taskId: nonEmptyString(raw.taskId, field('taskId')),
    configId: nonEmptyString(raw.configId, field('configId')),
    arm,
    status,
    correct: raw.correct,
    completeSuccess: status === 'passed' && raw.correct,
    providerInputTokens: nonNegativeNumber(raw, 'providerInputTokens'),
    totalDurationMs: nonNegativeNumber(raw, 'totalDurationMs'),
    defects: normalizeDefects(raw.defects),
  }
}

function readInput(raw) {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) fail('input must be a JSON object')
  if (raw.schema !== INPUT_SCHEMA) fail(`schema must be ${INPUT_SCHEMA}`)
  nonEmptyString(raw.experimentId, 'experimentId')
  if (typeof raw.configuration !== 'object' || raw.configuration === null || Array.isArray(raw.configuration)) {
    fail('configuration must be an object')
  }
  nonEmptyString(raw.configuration.provider, 'configuration.provider')
  nonEmptyString(raw.configuration.model, 'configuration.model')
  if (!Array.isArray(raw.attempts) || raw.attempts.length === 0) fail('attempts must be a non-empty array')
  return {
    schema: raw.schema,
    experimentId: raw.experimentId,
    configuration: raw.configuration,
    attempts: raw.attempts.map(normalizeAttempt),
  }
}

function pairAttempts(attempts) {
  const byKey = new Map()
  for (const attempt of attempts) {
    const key = `${attempt.taskId}\0${attempt.configId}\0${attempt.arm}`
    if (byKey.has(key)) {
      fail(`duplicate attempt for task/config/arm: ${attempt.taskId}/${attempt.configId}/${attempt.arm}`)
    }
    byKey.set(key, attempt)
  }

  const pairs = []
  for (const baseline of attempts.filter((attempt) => attempt.arm === 'baseline')) {
    const candidate = byKey.get(`${baseline.taskId}\0${baseline.configId}\0candidate`)
    if (!candidate) fail(`missing candidate arm for paired task: ${baseline.taskId}/${baseline.configId}`)
    pairs.push({ key: `${baseline.taskId}/${baseline.configId}`, baseline, candidate })
  }
  const baselineCount = attempts.filter((attempt) => attempt.arm === 'baseline').length
  if (attempts.length !== baselineCount * 2 || pairs.length !== baselineCount) {
    fail('every task/config must have exactly one baseline and one candidate attempt')
  }
  return pairs
}

function ratioMedian(values) {
  if (values.length === 0) return null
  const sorted = [...values].sort((left, right) => left - right)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 1
    ? sorted[middle]
    : (sorted[middle - 1] + sorted[middle]) / 2
}

function successRate(attempts) {
  const successes = attempts.filter((attempt) => attempt.completeSuccess).length
  return {
    successes,
    attempts: attempts.length,
    rate: attempts.length === 0 ? null : successes / attempts.length,
  }
}

function statusCounts(attempts) {
  return Object.fromEntries(STATUSES.map((status) => [
    status,
    attempts.filter((attempt) => attempt.status === status).length,
  ]))
}

function evaluate(input) {
  const pairs = pairAttempts(input.attempts)
  const failureReasons = []
  const tokenReductions = []
  const durationReductions = []
  const correctPairs = pairs.filter((pair) => pair.baseline.completeSuccess && pair.candidate.completeSuccess)

  if (correctPairs.length === 0) failureReasons.push('no_correct_paired_tasks')

  for (const pair of correctPairs) {
    if (pair.baseline.providerInputTokens === null || pair.candidate.providerInputTokens === null) {
      for (const attempt of [pair.baseline, pair.candidate]) {
        if (attempt.providerInputTokens === null) {
          failureReasons.push(`missing_provider_input_tokens:${pair.key}/${attempt.arm}`)
        }
      }
    } else if (pair.baseline.providerInputTokens === 0) {
      failureReasons.push(`invalid_baseline_provider_input_tokens:${pair.key}`)
    } else {
      const reduction = (pair.baseline.providerInputTokens - pair.candidate.providerInputTokens)
        / pair.baseline.providerInputTokens
      tokenReductions.push({ key: pair.key, baseline: pair.baseline.providerInputTokens, candidate: pair.candidate.providerInputTokens, reduction })
      if (reduction < 0.15) failureReasons.push(`candidate_input_tokens_below_15_percent_for_task:${pair.key}`)
    }

    if (pair.baseline.totalDurationMs === null || pair.candidate.totalDurationMs === null) {
      for (const attempt of [pair.baseline, pair.candidate]) {
        if (attempt.totalDurationMs === null) {
          failureReasons.push(`missing_total_duration_ms:${pair.key}/${attempt.arm}`)
        }
      }
    } else if (pair.baseline.totalDurationMs === 0) {
      failureReasons.push(`invalid_baseline_total_duration_ms:${pair.key}`)
    } else {
      durationReductions.push((pair.baseline.totalDurationMs - pair.candidate.totalDurationMs)
        / pair.baseline.totalDurationMs)
    }
  }

  if (tokenReductions.length < correctPairs.length) {
    failureReasons.push('correct_task_token_usage_incomplete')
  }
  const medianDurationReduction = ratioMedian(durationReductions)
  if (durationReductions.length < correctPairs.length) {
    failureReasons.push('correct_task_duration_incomplete')
  } else if (medianDurationReduction === null) {
    failureReasons.push('no_correct_task_with_complete_duration')
  } else if (medianDurationReduction < 0.10) {
    failureReasons.push('correct_task_median_duration_below_10_percent')
  }

  const baselineRate = successRate(input.attempts.filter((attempt) => attempt.arm === 'baseline'))
  const candidateRate = successRate(input.attempts.filter((attempt) => attempt.arm === 'candidate'))
  if (candidateRate.rate < baselineRate.rate) failureReasons.push('candidate_success_rate_below_baseline')

  const newDefects = []
  const defectCounts = { baseline: {}, candidate: {} }
  for (const arm of ARMS) {
    for (const defect of DEFECTS) {
      defectCounts[arm][defect] = input.attempts
        .filter((attempt) => attempt.arm === arm && attempt.defects[defect])
        .length
    }
  }
  for (const pair of pairs) {
    for (const defect of DEFECTS) {
      if (pair.candidate.defects[defect] && !pair.baseline.defects[defect]) newDefects.push(defect)
    }
  }
  for (const defect of DEFECTS) {
    if (defectCounts.candidate[defect] > defectCounts.baseline[defect]) {
      failureReasons.push(`new_${defect}`)
    }
  }

  return {
    schema: OUTPUT_SCHEMA,
    inputSchema: input.schema,
    experimentId: input.experimentId,
    defaultVariant: 'baseline',
    adoptCandidate: failureReasons.length === 0,
    failureReasons: [...new Set(failureReasons)],
    attemptStatusCounts: {
      baseline: statusCounts(input.attempts.filter((attempt) => attempt.arm === 'baseline')),
      candidate: statusCounts(input.attempts.filter((attempt) => attempt.arm === 'candidate')),
    },
    attemptLedger: input.attempts.map((attempt) => ({
      taskId: attempt.taskId,
      configId: attempt.configId,
      arm: attempt.arm,
      status: attempt.status,
      correct: attempt.correct,
      completeSuccess: attempt.completeSuccess,
      providerInputTokens: attempt.providerInputTokens,
      totalDurationMs: attempt.totalDurationMs,
      defects: attempt.defects,
    })),
    metrics: {
      pairedTaskCount: pairs.length,
      correctPairedTaskCount: correctPairs.length,
      usableTokenTaskCount: tokenReductions.length,
      usableDurationTaskCount: durationReductions.length,
      tokenReductionPerCorrectTask: tokenReductions,
      correctTaskMedianDurationReduction: medianDurationReduction,
      successRate: { baseline: baselineRate, candidate: candidateRate },
      newDefects,
      defectCounts,
    },
    cost: { status: 'unknown', adoptionEligibility: 'not_evaluated' },
  }
}

async function main() {
  const scriptPath = fileURLToPath(import.meta.url)
  if (process.argv.length !== 3 || (process.argv[2] !== '--help' && process.argv[2] !== '-h')) {
    if (process.argv.length !== 3) {
      console.error(`Usage: node ${relative(process.cwd(), scriptPath)} <experiment.json>`)
      process.exitCode = 2
      return
    }
  }
  if (process.argv[2] === '--help' || process.argv[2] === '-h') {
    console.log(`Usage: node ${relative(process.cwd(), scriptPath)} <experiment.json>`)
    return
  }

  let input
  try {
    input = JSON.parse(await readFile(process.argv[2], 'utf8'))
  } catch (error) {
    fail(`cannot read or parse input: ${error.message}`)
  }
  const result = evaluate(readInput(input))
  console.log(JSON.stringify(result, null, 2))
}

main().catch((error) => {
  console.error(error instanceof EvaluationError ? error.message : `unexpected error: ${error.message}`)
  process.exitCode = 1
})
