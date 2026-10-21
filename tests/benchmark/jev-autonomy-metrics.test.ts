import { describe, expect, it } from 'vitest'
import { assessSchemeC, compareDispatchShapeRuns, comparePairedRuns, correlateExecution, isJevProviderCall, priceUsage, summarizeRuns, type MeasuredRun } from './jev-autonomy-metrics.js'
import * as metricFunctions from './jev-autonomy-metrics.js'
import * as scenarioFixtures from '../fixtures/jev-autonomy-scenarios.js'

const run = (overrides: Partial<MeasuredRun> = {}): MeasuredRun => ({
  id: 'run-1',
  outcome: 'correct',
  llmCalls: 0,
  llmPlanCalls: 0,
  llmPatchCalls: 0,
  llmRecoverCalls: 0,
  llmVerifyCalls: 0,
  jevRequests: 0,
  jevAccepted: 0,
  jevActions: 0,
  deterministicActions: 0,
  durationMs: 100,
  costUsd: 0,
  ...overrides,
})

describe('JEV autonomy benchmark metrics', () => {
  it('hashes behavior source manifests by stable path and file content', () => {
    const manifestHash = ('buildContentManifestHash' in metricFunctions
      ? metricFunctions.buildContentManifestHash
      : () => '') as (entries: Array<{ path: string; content: string }>) => string
    const entries = [
      { path: 'src/z.ts', content: 'export const z = 1' },
      { path: 'src/a.ts', content: 'export const a = 1' },
    ]

    expect(manifestHash(entries)).toMatch(/^[a-f0-9]{64}$/)
    expect(manifestHash(entries)).toBe(manifestHash([...entries].reverse()))
    expect(manifestHash(entries)).not.toBe(manifestHash([
      { path: 'src/z.ts', content: 'export const z = 2' },
      entries[1]!,
    ]))
  })

  it('binds evidence identity to user answers, arm, provider, model and build inputs', () => {
    const buildIdentity = ('buildEvidenceIdentity' in metricFunctions
      ? metricFunctions.buildEvidenceIdentity
      : () => ({})) as (input: Record<string, unknown>) => Record<string, unknown>
    const base = {
      scenario: { task: 'fill', initialHtml: '<form/>', userTurns: [], expectedState: { fields: { a: '1' } } },
      arm: 'plan-jev', providers: { main: 'openai-compatible', jev: 'typesafe' },
      models: { main: 'deepseek-v4-flash', jev: 'jev-1.13.0' },
      parameters: { thinking: false, timeoutMs: 120_000 }, codeRevision: 'abc123',
      sdkBundle: 'sdk-a', serverBuild: 'server-a', workspaceStatus: ' M src/server/agent.ts',
      sourceManifestHash: 'a'.repeat(64),
    }
    const first = buildIdentity({ ...base, scenario: { ...base.scenario, userAnswers: [{ purpose: 'input', value: 'A' }] } })
    const second = buildIdentity({ ...base, scenario: { ...base.scenario, userAnswers: [{ purpose: 'input', value: 'B' }] } })

    expect(first).toMatchObject({
      arm: 'plan-jev', providers: base.providers, models: base.models, parameters: base.parameters,
      codeRevision: 'abc123', workspaceDirty: true,
    })
    for (const key of ['scenarioSourceHash', 'sdkBundleHash', 'serverBuildHash', 'workspaceStateHash']) {
      expect(first[key]).toMatch(/^[a-f0-9]{64}$/)
    }
    expect(first.scenarioSourceHash).not.toBe(second.scenarioSourceHash)

    const changedContent = buildIdentity({ ...base, sourceManifestHash: 'b'.repeat(64) })
    expect(changedContent.workspaceStateHash).not.toBe(first.workspaceStateHash)
  })

  it('treats missing-value supplements separately from corrections', () => {
    const missingValue = scenarioFixtures.autonomyScenarios.find(scenario => scenario.id === 'missing-value-amendment')!
    const modification = scenarioFixtures.autonomyScenarios.find(scenario => scenario.id === 'mid-run-modification')!
    const hasCorrection = ('hasCorrectionTurn' in scenarioFixtures
      ? scenarioFixtures.hasCorrectionTurn
      : () => true) as (turns: unknown[]) => boolean

    expect(missingValue.userTurns).toEqual([])
    expect(missingValue.userAnswers).toMatchObject([{ purpose: 'input' }])
    expect(modification.userTurns).toMatchObject([{ kind: 'correction' }])
    expect(hasCorrection(missingValue.userTurns)).toBe(false)
    expect(hasCorrection(modification.userTurns)).toBe(true)
  })

  it('requires persisted state for async selections and saved dialog objects', () => {
    const asyncSearch = scenarioFixtures.autonomyScenarios.find(scenario => scenario.id === 'async-search')!
    const menuDialog = scenarioFixtures.autonomyScenarios.find(scenario => scenario.id === 'menu-to-dialog')!

    expect(asyncSearch.expectedState).toMatchObject({
      selectedEntities: { supplier: 'supplier-shanghai-example' },
    })
    expect(menuDialog.expectedState).toMatchObject({
      savedObject: { description: '客户拜访' },
    })
  })

  it('rejects typed-but-unselected and filled-but-unsaved page state', () => {
    const evaluate = ('evaluateScenarioState' in scenarioFixtures
      ? scenarioFixtures.evaluateScenarioState
      : () => []) as (expected: unknown, values: Record<string, string | null>, applicationState: unknown) => Array<{ id: string; matched: boolean }>

    const selectionChecks = evaluate(
      { fields: { supplier: '上海示例供应商' }, selectedEntities: { supplier: 'supplier-shanghai-example' } },
      { supplier: '上海示例供应商' },
      { selectedEntities: {} },
    )
    const saveChecks = evaluate(
      { savedObject: { description: '客户拜访' } },
      { description: '客户拜访' },
      { savedObject: null },
    )

    expect(selectionChecks.find(check => check.id === 'selectedEntity:supplier')?.matched).toBe(false)
    expect(saveChecks.find(check => check.id === 'savedObject')?.matched).toBe(false)
  })

  it('classifies split Dispatch and Gate generations as JEV provider calls', () => {
    expect(['jev', 'jev_dispatch_status', 'jev_dispatch_action', 'jev_gate'].map(isJevProviderCall)).toEqual([true, true, true, true])
    expect(['jev_plan', 'jev_plan_patch', 'llm_recover'].map(isJevProviderCall)).toEqual([false, false, false])
    expect(priceUsage([{ purpose: 'jev_dispatch_action', inputTokens: 1_000 }],
      { jevInputUsdPerMillion: 0.042, jevOutputUsdPerMillion: 0 })).toMatchObject({
      byProvider: { jev: { calls: 1 }, main: { calls: 0 } }, totalCostUsd: 0.000042,
    })
  })

  it('separates planning, patch, recovery and verification calls without losing total calls', () => {
    const summarizePurposes = ('summarizeCallPurposes' in metricFunctions
      ? metricFunctions.summarizeCallPurposes
      : () => ({})) as (purposes: Record<string, number>, sharedPlanCalls: number) => Record<string, number>

    expect(summarizePurposes({
      jev_plan: 1,
      jev_plan_patch: 2,
      llm_recover: 3,
      llm_verify: 4,
      agent: 5,
      jev_dispatch_action: 6,
    }, 1)).toEqual({
      llmCalls: 16,
      llmPlanCalls: 2,
      llmPatchCalls: 2,
      llmRecoverCalls: 3,
      llmVerifyCalls: 4,
      jevRequests: 6,
    })
  })
  it('keeps failed runs in totals and preserves unknown cost', () => {
    expect(summarizeRuns([
      run({ id: 'r1', llmCalls: 8, jevRequests: 1, durationMs: 1_000, costUsd: null }),
      run({ id: 'r2', outcome: 'failed', llmCalls: 2, jevRequests: 3,
        jevActions: 2, durationMs: 2_000, costUsd: 0.001 }),
    ])).toMatchObject({
      total: 2,
      correct: 1,
      failed: 1,
      llmCalls: 10,
      jevRequests: 4,
      jevActions: 2,
      durationMs: 3_000,
      costUsd: null,
      knownCostUsd: 0.001,
      unknownCostRuns: 1,
    })
  })

  it('separates JEV-selected actions from deterministic actions in JEV mode', () => {
    expect(summarizeRuns([
      run({ id: 'compiled', jevActions: 3, jevAccepted: 0, deterministicActions: 3 }),
      run({ id: 'chosen', jevActions: 2, jevAccepted: 1 }),
    ])).toMatchObject({ jevActions: 5, jevAccepted: 1, deterministicActions: 3 })
  })

  it('requires an adopted JEV decision and no ReAct recovery for autonomous correctness', () => {
    expect(summarizeRuns([
      run({ id: 'deterministic-only', jevActions: 3, jevAccepted: 0, deterministicActions: 3 }),
      run({ id: 'recovered', jevActions: 2, jevAccepted: 1, llmRecoverCalls: 1 }),
      run({ id: 'jev-autonomous', jevActions: 2, jevAccepted: 1, llmPlanCalls: 1, llmPatchCalls: 1 }),
    ])).toMatchObject({
      correct: 3,
      autonomousCorrect: 1,
      deterministicCorrect: 1,
      llmPlanCalls: 1,
      llmPatchCalls: 1,
      llmRecoverCalls: 1,
    })
  })

  it('counts every terminal outcome without treating a zero-action JEV run as autonomous', () => {
    const summary = summarizeRuns([
      run({ id: 'existing-value', outcome: 'correct', jevRequests: 1, jevActions: 0 }),
      run({ id: 'acted', outcome: 'correct', jevRequests: 1, jevActions: 2, jevAccepted: 1 }),
      run({ id: 'incorrect', outcome: 'incorrect' }),
      run({ id: 'waiting', outcome: 'waiting_user' }),
      run({ id: 'failed', outcome: 'failed' }),
      run({ id: 'unsupported', outcome: 'unsupported' }),
    ])

    expect(summary).toMatchObject({
      total: 6,
      correct: 2,
      incorrect: 1,
      waitingUser: 1,
      failed: 1,
      unsupported: 1,
      autonomousCorrect: 1,
    })
  })

  it('reports an exact total when every run has measured cost', () => {
    expect(summarizeRuns([
      run({ id: 'r1', costUsd: 0.001 }),
      run({ id: 'r2', costUsd: 0.002 }),
    ])).toMatchObject({ costUsd: 0.003, knownCostUsd: 0.003, unknownCostRuns: 0 })
  })

  it('prices JEV input tokens at the published rate while keeping output free', () => {
    expect(priceUsage([
      { purpose: 'jev', inputTokens: 1_000 },
    ], { jevInputUsdPerMillion: 0.042, jevOutputUsdPerMillion: 0 })).toEqual({
      knownCostUsd: 0.000042,
      totalCostUsd: 0.000042,
      unknownCalls: 0,
      byProvider: {
        jev: { calls: 1, knownCostUsd: 0.000042, unknownCalls: 0 },
        main: { calls: 0, knownCostUsd: 0, unknownCalls: 0 },
      },
    })
  })

  it('retains the known JEV subtotal when main-model pricing is unavailable', () => {
    expect(priceUsage([
      { purpose: 'jev', inputTokens: 1_000, outputTokens: 50 },
      { purpose: 'agent', inputTokens: 2_000, outputTokens: 100 },
    ], { jevInputUsdPerMillion: 0.042, jevOutputUsdPerMillion: 0 })).toMatchObject({
      knownCostUsd: 0.000042,
      totalCostUsd: null,
      unknownCalls: 1,
      byProvider: {
        jev: { calls: 1, knownCostUsd: 0.000042, unknownCalls: 0 },
        main: { calls: 1, knownCostUsd: 0, unknownCalls: 1 },
      },
    })
  })

  it('computes total cost only when every call has usage and an applicable rate', () => {
    expect(priceUsage([
      { purpose: 'jev', inputTokens: 1_000 },
      { purpose: 'jev' },
      { purpose: 'agent', inputTokens: 2_000, outputTokens: 100 },
    ], {
      jevInputUsdPerMillion: 0.042,
      jevOutputUsdPerMillion: 0,
      mainInputUsdPerMillion: 1,
      mainOutputUsdPerMillion: 2,
    })).toMatchObject({
      knownCostUsd: 0.002242,
      totalCostUsd: null,
      unknownCalls: 1,
      byProvider: {
        jev: { calls: 2, knownCostUsd: 0.000042, unknownCalls: 1 },
        main: { calls: 1, knownCostUsd: 0.0022, unknownCalls: 0 },
      },
    })
  })

  it('preserves a partial known subtotal in run summaries', () => {
    expect(summarizeRuns([
      run({ id: 'partial', costUsd: null, knownCostUsd: 0.000042 }),
      run({ id: 'exact', costUsd: 0.001 }),
    ])).toMatchObject({ costUsd: null, knownCostUsd: 0.001042, unknownCostRuns: 1 })
  })

  it('marks request-to-decision-to-readback gaps as incomplete', () => {
    expect(correlateExecution([
      { requestId: 'r1', commandType: 'page.execute.request', resultStatus: 'succeeded', hasReadback: true },
      { requestId: 'r2', commandType: 'page.execute.request', resultStatus: 'succeeded', hasReadback: false },
    ], [
      { event: 'execution.result', requestId: 'r1', decisionId: 'd1' },
      { event: 'execution.result', requestId: 'r2' },
    ])).toEqual({
      status: 'incomplete',
      incompleteCount: 1,
      entries: [
        { requestId: 'r1', commandType: 'page.execute.request', decisionId: 'd1', resultStatus: 'succeeded', hasReadback: true, complete: true },
        { requestId: 'r2', commandType: 'page.execute.request', resultStatus: 'succeeded', hasReadback: false, complete: false },
      ],
    })
  })

  it('does not reward a fast failed candidate against a slower correct baseline', () => {
    const comparison = comparePairedRuns(
      [run({ id: 'case-a:b:1', caseId: 'case-a', repeat: 1, durationMs: 10_000, llmCalls: 4 })],
      [run({ id: 'case-a:d:1', caseId: 'case-a', repeat: 1, outcome: 'failed', durationMs: 1_000, llmCalls: 0 })],
    )

    expect(comparison).toMatchObject({
      totalPairs: 1,
      bothCorrectPairs: 0,
      pairedCoverage: 0,
      durationReductionPct: null,
      llmCallReductionPct: null,
      candidateCompletionRate: 0,
      qualifies: false,
    })
  })

  it('compares duration and calls only for pairs independently verified correct', () => {
    const baseline = [
      run({ id: 'a:b:1', caseId: 'a', repeat: 1, durationMs: 1_000, llmCalls: 4 }),
      run({ id: 'b:b:1', caseId: 'b', repeat: 1, durationMs: 4_000, llmCalls: 8 }),
      run({ id: 'c:b:1', caseId: 'c', repeat: 1, outcome: 'failed', durationMs: 9_000, llmCalls: 2 }),
    ]
    const candidate = [
      run({ id: 'a:d:1', caseId: 'a', repeat: 1, durationMs: 700, llmCalls: 2 }),
      run({ id: 'b:d:1', caseId: 'b', repeat: 1, outcome: 'incorrect', durationMs: 100, llmCalls: 0 }),
      run({ id: 'c:d:1', caseId: 'c', repeat: 1, durationMs: 500, llmCalls: 1 }),
    ]

    expect(comparePairedRuns(baseline, candidate)).toMatchObject({
      totalPairs: 3,
      bothCorrectPairs: 1,
      pairedCoverage: 1 / 3,
      durationReductionPct: 30,
      llmCallReductionPct: 50,
      baselineCompletionRate: 2 / 3,
      candidateCompletionRate: 2 / 3,
    })
  })

  it('compares fixed-seed dispatch shapes while keeping an incorrect A run in accuracy and cost only', () => {
    const invariant = 'same-material-observation-candidates-expected-recovery-threshold-provider-sdk'
    const runs: MeasuredRun[] = [
      run({ id: 'a:A:1', caseId: 'a', repeat: 1, seed: 'fixed:a:1', dispatchShape: 'A', comparisonIdentity: invariant,
        durationMs: 1_000, costUsd: 0.01, jevQuestions: 2, jevInputTokens: 100, jevAccepted: 1, incorrectBindings: 0 }),
      run({ id: 'a:B:1', caseId: 'a', repeat: 1, seed: 'fixed:a:1', dispatchShape: 'B', comparisonIdentity: invariant,
        durationMs: 700, costUsd: 0.02, jevQuestions: 4, jevInputTokens: 130, jevAccepted: 1, incorrectBindings: 0 }),
      run({ id: 'b:A:1', caseId: 'b', repeat: 1, seed: 'fixed:b:1', dispatchShape: 'A', comparisonIdentity: invariant,
        outcome: 'incorrect', durationMs: 100, costUsd: 0.03, jevQuestions: 2, jevInputTokens: 90, jevAccepted: 1, incorrectBindings: 1 }),
      run({ id: 'b:B:1', caseId: 'b', repeat: 1, seed: 'fixed:b:1', dispatchShape: 'B', comparisonIdentity: invariant,
        durationMs: 600, costUsd: 0.02, jevQuestions: 4, jevInputTokens: 120, jevAccepted: 1, incorrectBindings: 0 }),
    ]

    expect(compareDispatchShapeRuns(runs)).toMatchObject({
      valid: true,
      totalPairs: 2,
      latencyEligiblePairs: 1,
      accuracy: { A: 0.5, B: 1 },
      costPerCorrectUsd: { A: 0.04, B: 0.02 },
      latencyReductionPct: 30,
      telemetry: {
        A: { questions: 4, inputTokens: 190, acceptedDecisions: 2, incorrectBindings: 1, latencyMs: 1_100 },
        B: { questions: 8, inputTokens: 250, acceptedDecisions: 2, incorrectBindings: 0, latencyMs: 1_300 },
      },
    })
  })

  it('rejects dispatch-shape pairs whose controlled inputs or fixed seed differ', () => {
    expect(compareDispatchShapeRuns([
      run({ caseId: 'a', repeat: 1, seed: 'fixed:a:1', dispatchShape: 'A', comparisonIdentity: 'same',
        costUsd: 0.01, durationMs: 1_000, jevQuestions: 2, jevInputTokens: 100, jevAccepted: 1, incorrectBindings: 1 }),
      run({ caseId: 'a', repeat: 1, seed: 'fixed:a:1', dispatchShape: 'B', comparisonIdentity: 'changed-provider',
        costUsd: 0.02, durationMs: 500, jevQuestions: 4, jevInputTokens: 120, jevAccepted: 1, incorrectBindings: 0 }),
    ])).toMatchObject({
      valid: false,
      invalidPairs: ['a:1:fixed:a:1'],
      totalPairs: 0,
      latencyEligiblePairs: 0,
      accuracy: { A: 0, B: 0 },
      costPerCorrectUsd: { A: null, B: null },
      latencyReductionPct: null,
      telemetry: {
        A: { questions: 0, inputTokens: 0, acceptedDecisions: 0, incorrectBindings: 0, latencyMs: 0 },
        B: { questions: 0, inputTokens: 0, acceptedDecisions: 0, incorrectBindings: 0, latencyMs: 0 },
      },
    })
  })

  it('proposes scheme C only when both shapes fail budget or coverage with the correct action in the full index', () => {
    const pairedFailures = (shapeBHasFullIndex: boolean): MeasuredRun[] => [
      run({ caseId: 'large', repeat: 1, seed: 'fixed', dispatchShape: 'A', comparisonIdentity: 'controlled', outcome: 'failed',
        dispatchFailure: 'input_budget', fullIndexHasExpected: true }),
      run({ caseId: 'large', repeat: 1, seed: 'fixed', dispatchShape: 'B', comparisonIdentity: 'controlled', outcome: 'failed',
        dispatchFailure: 'candidate_coverage', fullIndexHasExpected: shapeBHasFullIndex }),
    ]

    expect(assessSchemeC(pairedFailures(false))).toEqual({
      propose: false,
      reason: 'A/B lack paired budget-or-coverage failures with a verified correct action in the full index',
    })
    expect(assessSchemeC(pairedFailures(true))).toEqual({
      propose: true,
      reason: 'Both shapes failed the same indexed case because of input budget or candidate coverage',
      requirements: ['region selection remains expandable', 'unselected regions remain recoverable'],
    })
  })

  it('does not propose scheme C from failures with different seeds or comparison identities', () => {
    const failure = (dispatchShape: 'A' | 'B', seed: string, comparisonIdentity: string): MeasuredRun => run({
      caseId: 'large', repeat: 1, seed, dispatchShape, comparisonIdentity, outcome: 'failed',
      dispatchFailure: 'input_budget', fullIndexHasExpected: true,
    })

    expect(assessSchemeC([
      failure('A', 'seed-a', 'controlled'),
      failure('B', 'seed-b', 'controlled'),
    ])).toMatchObject({ propose: false })
    expect(assessSchemeC([
      failure('A', 'fixed', 'provider-a'),
      failure('B', 'fixed', 'provider-b'),
    ])).toMatchObject({ propose: false })
  })

  it('keeps cost per correct unknown when any attempt has unknown cost or there are zero successes', () => {
    expect(comparePairedRuns(
      [run({ caseId: 'a', repeat: 1, costUsd: 0.01 })],
      [run({ caseId: 'a', repeat: 1, costUsd: null })],
    ).candidateCostPerCorrectUsd).toBeNull()
    expect(comparePairedRuns(
      [run({ caseId: 'a', repeat: 1 })],
      [run({ caseId: 'a', repeat: 1, outcome: 'failed', costUsd: 0.001 })],
    ).candidateCostPerCorrectUsd).toBeNull()
  })

  it('preserves unknown shared PLAN cost while retaining known subtotals', () => {
    const combineCosts = ('combineUsageCosts' in metricFunctions
      ? metricFunctions.combineUsageCosts
      : () => ({})) as (...costs: Array<{ totalCostUsd: number | null; knownCostUsd: number }>) => { totalCostUsd: number | null; knownCostUsd: number }

    expect(combineCosts(
      { totalCostUsd: 0.01, knownCostUsd: 0.01 },
      { totalCostUsd: null, knownCostUsd: 0.002 },
    )).toEqual({ totalCostUsd: null, knownCostUsd: 0.012 })
  })

  it('counts user-corrected runs outside autonomous correctness', () => {
    expect(summarizeRuns([
      run({ id: 'manual', correctedByUser: true, userWaitMs: 3_000, jevActions: 2, jevAccepted: 1 }),
      run({ id: 'auto', correctedByUser: false, userWaitMs: 0, jevActions: 1, jevAccepted: 1 }),
    ])).toMatchObject({ autonomousCorrect: 1, userWaitMs: 3_000, userCorrected: 1 })
  })

  it('keeps unsupported deterministic executions in the C/D denominator', () => {
    const comparison = comparePairedRuns(
      [run({ id: 'dynamic:c:1', caseId: 'dynamic', repeat: 1, outcome: 'unsupported', llmCalls: 1, durationMs: 800 })],
      [run({ id: 'dynamic:d:1', caseId: 'dynamic', repeat: 1, llmCalls: 1, jevActions: 2, durationMs: 1_200 })],
    )

    expect(comparison).toMatchObject({
      totalPairs: 1,
      bothCorrectPairs: 0,
      baselineCompletionRate: 0,
      candidateCompletionRate: 1,
      pairedCoverage: 0,
      qualifies: false,
    })
  })

  it('counts missing arms as non-completions while timing only both-correct pairs', () => {
    const comparison = comparePairedRuns(
      [
        run({ id: 'a:base', caseId: 'a', repeat: 1, durationMs: 1_000, llmCalls: 4 }),
        run({ id: 'b:base', caseId: 'b', repeat: 1, durationMs: 9_000, llmCalls: 8 }),
      ],
      [run({ id: 'a:candidate', caseId: 'a', repeat: 1, durationMs: 500, llmCalls: 1 })],
    )

    expect(comparison).toMatchObject({
      totalPairs: 2,
      bothCorrectPairs: 1,
      pairedCoverage: 0.5,
      baselineCompletionRate: 1,
      candidateCompletionRate: 0.5,
      durationReductionPct: 50,
      qualifies: false,
    })
  })
})


describe('benchmark provider pricing', () => {
  it.each(['bocha-jev-v1', 'decision-model-preview'])('does not bill %s usage at the Typesafe price', async model => {
    const module = await import('../../scripts/benchmark-jev-browser.js')
    const pricing = module.benchmarkPricing
    expect(typeof pricing).toBe('function')
    const bocha = pricing(model)
    expect(priceUsage([{ purpose: 'jev_dispatch_action', inputTokens: 1000, outputTokens: 0 }], bocha.rates)).toMatchObject({
      totalCostUsd: null, unknownCalls: 1,
    })
    expect(bocha.source.jev).toMatchObject({ inputUsdPerMillionTokens: null, outputUsdPerMillionTokens: null })
    expect(pricing('jev-1.13').rates).toMatchObject({ jevInputUsdPerMillion: 0.042, jevOutputUsdPerMillion: 0 })
  })
})
