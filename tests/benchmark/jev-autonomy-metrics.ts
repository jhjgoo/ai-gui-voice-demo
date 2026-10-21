import { createHash } from 'node:crypto'

export type EvidenceIdentityInput = {
  scenario: unknown
  arm?: string
  providers: Record<string, string>
  models: Record<string, string>
  parameters: Record<string, unknown>
  codeRevision: string
  sdkBundle: string
  serverBuild: string
  workspaceStatus: string
  sourceManifestHash: string
}

const sha256 = (value: string): string => createHash('sha256').update(value).digest('hex')

export type BehaviorSourceEntry = { path: string; content: string | Uint8Array }

export const buildContentManifestHash = (entries: BehaviorSourceEntry[]): string => {
  const hash = createHash('sha256')
  for (const entry of [...entries].sort((left, right) => left.path < right.path ? -1 : left.path > right.path ? 1 : 0)) {
    hash.update(String(Buffer.byteLength(entry.path))).update(':').update(entry.path)
    hash.update(String(Buffer.byteLength(entry.content))).update(':').update(entry.content)
  }
  return hash.digest('hex')
}

export const buildEvidenceIdentity = (input: EvidenceIdentityInput) => ({
  scenarioSourceHash: sha256(JSON.stringify(input.scenario)),
  arm: input.arm,
  providers: input.providers,
  models: input.models,
  parameters: input.parameters,
  codeRevision: input.codeRevision,
  sdkBundleHash: sha256(input.sdkBundle),
  serverBuildHash: sha256(input.serverBuild),
  sourceManifestHash: input.sourceManifestHash,
  workspaceDirty: Boolean(input.workspaceStatus.trim()),
  workspaceStateHash: sha256(JSON.stringify({ status: input.workspaceStatus, sourceManifestHash: input.sourceManifestHash })),
})

export type MeasuredRun = {
  id: string
  caseId?: string
  repeat?: number
  seed?: string
  outcome: 'correct' | 'incorrect' | 'waiting_user' | 'failed' | 'unsupported'
  llmCalls: number
  llmPlanCalls: number
  llmPatchCalls: number
  llmRecoverCalls: number
  llmVerifyCalls: number
  jevRequests: number
  jevActions: number
  jevAccepted: number
  deterministicActions: number
  durationMs: number
  costUsd: number | null
  /** Measured subtotal when one or more pricing components remain unknown. */
  knownCostUsd?: number
  userWaitMs?: number
  correctedByUser?: boolean
  dispatchShape?: 'A' | 'B'
  /** Hash of every controlled input except dispatchShape. */
  comparisonIdentity?: string
  jevQuestions?: number
  jevInputTokens?: number
  incorrectBindings?: number
  dispatchFailure?: 'input_budget' | 'candidate_coverage' | 'other'
  fullIndexHasExpected?: boolean
}

export type UsageCall = {
  purpose: string
  inputTokens?: number
  outputTokens?: number
}

export type BenchmarkPricing = {
  jevInputUsdPerMillion?: number
  jevOutputUsdPerMillion?: number
  mainInputUsdPerMillion?: number
  mainOutputUsdPerMillion?: number
}

export type UsageCost = {
  knownCostUsd: number
  totalCostUsd: number | null
  unknownCalls: number
  byProvider: Record<'jev' | 'main', { calls: number; knownCostUsd: number; unknownCalls: number }>
}

export type RunSummary = {
  total: number
  correct: number
  incorrect: number
  waitingUser: number
  failed: number
  unsupported: number
  autonomousCorrect: number
  deterministicCorrect: number
  llmCalls: number
  llmPlanCalls: number
  llmPatchCalls: number
  llmRecoverCalls: number
  llmVerifyCalls: number
  jevRequests: number
  jevActions: number
  jevAccepted: number
  deterministicActions: number
  durationMs: number
  costUsd: number | null
  knownCostUsd: number
  unknownCostRuns: number
  userWaitMs: number
  userCorrected: number
}

export type PairedComparison = {
  totalPairs: number
  bothCorrectPairs: number
  pairedCoverage: number
  baselineCompletionRate: number
  candidateCompletionRate: number
  durationReductionPct: number | null
  llmCallReductionPct: number | null
  baselineCostPerCorrectUsd: number | null
  candidateCostPerCorrectUsd: number | null
  costReductionPct: number | null
  qualifies: boolean
}

export type RuntimeCorrelationRecord = {
  requestId: string
  commandType: string
  resultStatus?: string
  hasReadback: boolean
}

export type DecisionCorrelationEvidence = {
  event: string
  requestId?: string
  decisionId?: string
}

export const correlateExecution = (
  runtime: RuntimeCorrelationRecord[],
  evidence: DecisionCorrelationEvidence[],
) => {
  const entries = runtime.map((record) => {
    const matching = evidence.find(item => item.requestId === record.requestId && item.event === 'execution.result')
    const complete = Boolean(matching?.decisionId && record.resultStatus && record.hasReadback)
    return { ...record, decisionId: matching?.decisionId, complete }
  })
  const incompleteCount = entries.filter(entry => !entry.complete).length
  return { status: incompleteCount === 0 ? 'complete' as const : 'incomplete' as const, incompleteCount, entries }
}

export const isJevProviderCall = (purpose: string): boolean => purpose === 'jev' || purpose.startsWith('jev_dispatch_') || purpose === 'jev_gate'

export const summarizeCallPurposes = (purposes: Record<string, number>, sharedPlanCalls = 0) => ({
  llmCalls: Object.entries(purposes).filter(([purpose]) => !isJevProviderCall(purpose))
    .reduce((sum, [, count]) => sum + count, 0) + sharedPlanCalls,
  llmPlanCalls: (purposes.jev_plan ?? 0) + sharedPlanCalls,
  llmPatchCalls: purposes.jev_plan_patch ?? 0,
  llmRecoverCalls: purposes.llm_recover ?? 0,
  llmVerifyCalls: purposes.llm_verify ?? 0,
  jevRequests: Object.entries(purposes).filter(([purpose]) => isJevProviderCall(purpose))
    .reduce((sum, [, count]) => sum + count, 0),
})

export const priceUsage = (calls: UsageCall[], pricing: BenchmarkPricing): UsageCost => {
  const byProvider: UsageCost['byProvider'] = {
    jev: { calls: 0, knownCostUsd: 0, unknownCalls: 0 },
    main: { calls: 0, knownCostUsd: 0, unknownCalls: 0 },
  }
  for (const call of calls) {
    const provider = isJevProviderCall(call.purpose) ? 'jev' : 'main'
    const inputRate = provider === 'jev' ? pricing.jevInputUsdPerMillion : pricing.mainInputUsdPerMillion
    const outputRate = provider === 'jev' ? pricing.jevOutputUsdPerMillion : pricing.mainOutputUsdPerMillion
    const summary = byProvider[provider]
    summary.calls += 1
    const inputKnown = inputRate !== undefined && (inputRate === 0 || call.inputTokens !== undefined)
    const outputKnown = outputRate !== undefined && (outputRate === 0 || call.outputTokens !== undefined)
    if (!inputKnown || !outputKnown) {
      summary.unknownCalls += 1
      continue
    }
    summary.knownCostUsd += ((call.inputTokens ?? 0) * inputRate! + (call.outputTokens ?? 0) * outputRate!) / 1_000_000
  }
  byProvider.jev.knownCostUsd = Number(byProvider.jev.knownCostUsd.toFixed(12))
  byProvider.main.knownCostUsd = Number(byProvider.main.knownCostUsd.toFixed(12))
  const knownCostUsd = Number((byProvider.jev.knownCostUsd + byProvider.main.knownCostUsd).toFixed(12))
  const unknownCalls = byProvider.jev.unknownCalls + byProvider.main.unknownCalls
  return { knownCostUsd, totalCostUsd: unknownCalls === 0 ? knownCostUsd : null, unknownCalls, byProvider }
}

export const combineUsageCosts = (...costs: Array<{ totalCostUsd: number | null; knownCostUsd: number }>) => ({
  totalCostUsd: costs.some(cost => cost.totalCostUsd === null)
    ? null
    : Number(costs.reduce((sum, cost) => sum + cost.totalCostUsd!, 0).toFixed(12)),
  knownCostUsd: Number(costs.reduce((sum, cost) => sum + cost.knownCostUsd, 0).toFixed(12)),
})

export const summarizeRuns = (runs: MeasuredRun[]): RunSummary => {
  const summary = runs.reduce<RunSummary>((totals, run) => {
    totals.total += 1
    if (run.outcome === 'waiting_user') totals.waitingUser += 1
    else totals[run.outcome] += 1
    const independentlyCorrect = run.outcome === 'correct' && !run.correctedByUser && run.llmRecoverCalls === 0
    if (independentlyCorrect && run.jevAccepted > 0) totals.autonomousCorrect += 1
    if (independentlyCorrect && run.jevAccepted === 0 && run.deterministicActions > 0) totals.deterministicCorrect += 1
    totals.llmCalls += run.llmCalls
    totals.llmPlanCalls += run.llmPlanCalls
    totals.llmPatchCalls += run.llmPatchCalls
    totals.llmRecoverCalls += run.llmRecoverCalls
    totals.llmVerifyCalls += run.llmVerifyCalls
    totals.jevRequests += run.jevRequests
    totals.jevActions += run.jevActions
    totals.jevAccepted += run.jevAccepted
    totals.deterministicActions += run.deterministicActions
    totals.durationMs += run.durationMs
    if (run.costUsd === null) {
      totals.unknownCostRuns += 1
      totals.knownCostUsd += run.knownCostUsd ?? 0
    } else totals.knownCostUsd += run.costUsd
    totals.userWaitMs += run.userWaitMs ?? 0
    if (run.correctedByUser) totals.userCorrected += 1
    return totals
  }, {
    total: 0,
    correct: 0,
    incorrect: 0,
    waitingUser: 0,
    failed: 0,
    unsupported: 0,
    autonomousCorrect: 0,
    deterministicCorrect: 0,
    llmCalls: 0,
    llmPlanCalls: 0,
    llmPatchCalls: 0,
    llmRecoverCalls: 0,
    llmVerifyCalls: 0,
    jevRequests: 0,
    jevActions: 0,
    jevAccepted: 0,
    deterministicActions: 0,
    durationMs: 0,
    costUsd: 0,
    knownCostUsd: 0,
    unknownCostRuns: 0,
    userWaitMs: 0,
    userCorrected: 0,
  })
  summary.costUsd = summary.unknownCostRuns === 0 ? summary.knownCostUsd : null
  return summary
}

const median = (values: number[]): number | null => {
  if (!values.length) return null
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2
}

const reduction = (baseline: number | null, candidate: number | null): number | null => {
  if (baseline === null || candidate === null || baseline <= 0) return null
  return (baseline - candidate) / baseline * 100
}

const pairKey = (run: MeasuredRun): string => `${run.caseId ?? run.id}:${run.repeat ?? 1}:${run.seed ?? ''}`

const costPerCorrect = (runs: MeasuredRun[]): number | null => {
  const correct = runs.filter(run => run.outcome === 'correct').length
  if (!correct || runs.some(run => run.costUsd === null)) return null
  return runs.reduce((total, run) => total + run.costUsd!, 0) / correct
}

export const comparePairedRuns = (baseline: MeasuredRun[], candidate: MeasuredRun[]): PairedComparison => {
  const baselineByKey = new Map(baseline.map(run => [pairKey(run), run]))
  const candidateByKey = new Map(candidate.map(run => [pairKey(run), run]))
  const keys = new Set([...baselineByKey.keys(), ...candidateByKey.keys()])
  const pairs = [...keys].map(key => ({ base: baselineByKey.get(key), next: candidateByKey.get(key) }))
  const bothCorrect = pairs.filter((pair): pair is { base: MeasuredRun; next: MeasuredRun } =>
    pair.base?.outcome === 'correct' && pair.next?.outcome === 'correct')
  const baselineCompletionRate = pairs.length ? pairs.filter(({ base }) => base?.outcome === 'correct').length / pairs.length : 0
  const candidateCompletionRate = pairs.length ? pairs.filter(({ next }) => next?.outcome === 'correct').length / pairs.length : 0
  const durationReductionPct = reduction(median(bothCorrect.map(({ base }) => base.durationMs)), median(bothCorrect.map(({ next }) => next.durationMs)))
  const llmCallReductionPct = reduction(median(bothCorrect.map(({ base }) => base.llmCalls)), median(bothCorrect.map(({ next }) => next.llmCalls)))
  const baselineCostPerCorrectUsd = costPerCorrect(baseline)
  const candidateCostPerCorrectUsd = costPerCorrect(candidate)
  const costReductionPct = reduction(baselineCostPerCorrectUsd, candidateCostPerCorrectUsd)
  const qualifies = pairs.length > 0 && bothCorrect.length > 0
    && candidateCompletionRate >= baselineCompletionRate
    && durationReductionPct !== null && durationReductionPct >= 20
    && llmCallReductionPct !== null && llmCallReductionPct >= 50
    && costReductionPct !== null && costReductionPct >= 20
  return {
    totalPairs: pairs.length,
    bothCorrectPairs: bothCorrect.length,
    pairedCoverage: pairs.length ? bothCorrect.length / pairs.length : 0,
    baselineCompletionRate,
    candidateCompletionRate,
    durationReductionPct,
    llmCallReductionPct,
    baselineCostPerCorrectUsd,
    candidateCostPerCorrectUsd,
    costReductionPct,
    qualifies,
  }
}

type DispatchTelemetry = {
  questions: number
  inputTokens: number
  acceptedDecisions: number
  incorrectBindings: number
  latencyMs: number
}

const dispatchTelemetry = (runs: MeasuredRun[]): DispatchTelemetry => runs.reduce<DispatchTelemetry>((total, run) => ({
  questions: total.questions + (run.jevQuestions ?? 0),
  inputTokens: total.inputTokens + (run.jevInputTokens ?? 0),
  acceptedDecisions: total.acceptedDecisions + run.jevAccepted,
  incorrectBindings: total.incorrectBindings + (run.incorrectBindings ?? 0),
  latencyMs: total.latencyMs + run.durationMs,
}), { questions: 0, inputTokens: 0, acceptedDecisions: 0, incorrectBindings: 0, latencyMs: 0 })

const controlledDispatchPairs = (runs: MeasuredRun[]) => {
  const shapeA = runs.filter(run => run.dispatchShape === 'A')
  const shapeB = runs.filter(run => run.dispatchShape === 'B')
  const byA = new Map(shapeA.map(run => [pairKey(run), run]))
  const byB = new Map(shapeB.map(run => [pairKey(run), run]))
  const keys = [...new Set([...byA.keys(), ...byB.keys()])]
  const validPairs: Array<{ key: string; A: MeasuredRun; B: MeasuredRun }> = []
  const invalidPairs: string[] = []
  for (const key of keys) {
    const a = byA.get(key)
    const b = byB.get(key)
    if (!a || !b || !a.seed || a.seed !== b.seed || !a.comparisonIdentity
      || a.comparisonIdentity !== b.comparisonIdentity) invalidPairs.push(key)
    else validPairs.push({ key, A: a, B: b })
  }
  return { keys, invalidPairs, validPairs }
}

export const compareDispatchShapeRuns = (runs: MeasuredRun[]) => {
  const { keys, invalidPairs, validPairs } = controlledDispatchPairs(runs)
  const validA = validPairs.map(pair => pair.A)
  const validB = validPairs.map(pair => pair.B)
  const paired = comparePairedRuns(validA, validB)
  return {
    valid: invalidPairs.length === 0 && keys.length > 0,
    invalidPairs,
    totalPairs: validPairs.length,
    latencyEligiblePairs: paired.bothCorrectPairs,
    accuracy: {
      A: validA.length ? validA.filter(run => run.outcome === 'correct').length / validA.length : 0,
      B: validB.length ? validB.filter(run => run.outcome === 'correct').length / validB.length : 0,
    },
    costPerCorrectUsd: { A: costPerCorrect(validA), B: costPerCorrect(validB) },
    latencyReductionPct: paired.durationReductionPct,
    telemetry: { A: dispatchTelemetry(validA), B: dispatchTelemetry(validB) },
  }
}

export const assessSchemeC = (runs: MeasuredRun[]): {
  propose: boolean
  reason: string
  requirements?: string[]
} => {
  const allowedFailure = (run: MeasuredRun | undefined) => Boolean(run
    && run.outcome !== 'correct'
    && (run.dispatchFailure === 'input_budget' || run.dispatchFailure === 'candidate_coverage')
    && run.fullIndexHasExpected === true)
  const evidence = controlledDispatchPairs(runs).validPairs
    .some(pair => allowedFailure(pair.A) && allowedFailure(pair.B))
  return evidence ? {
    propose: true,
    reason: 'Both shapes failed the same indexed case because of input budget or candidate coverage',
    requirements: ['region selection remains expandable', 'unselected regions remain recoverable'],
  } : {
    propose: false,
    reason: 'A/B lack paired budget-or-coverage failures with a verified correct action in the full index',
  }
}
