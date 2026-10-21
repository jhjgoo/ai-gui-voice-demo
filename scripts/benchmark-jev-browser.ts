/** Isolated real-Chrome/real-SDK probe. No application server or business adapter. */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createHash, randomUUID } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
import { chromium, type Browser, type Page } from '@playwright/test'
import { ChatOpenAI } from '@langchain/openai'
import { BaseCallbackHandler } from '@langchain/core/callbacks/base'
import type { BaseChatModel } from '@langchain/core/language_models/chat_models'
import type { LLMResult } from '@langchain/core/outputs'
import { AgentCore, MAX_AGENT_STEPS, agentTaskMessage, type RuntimeTask, type RuntimeTaskChannel, type RuntimeUserAnswer, type RuntimeUserQuestion } from '../src/server/agent.js'
import { JevFillController, createJevControllerState } from '../src/server/jev-fill-controller.js'
import { jevProviderAvailable, type JevEvaluator, type JevRequest, type JevResponse } from '../src/server/jev-client.js'
import { ModelObserver, type ModelCallObservation } from '../src/server/model-observer.js'
import { validateTaskMaterial, type TaskMaterial } from '../src/server/task-material.js'
import { pageActionSchema, toolResultMessageSchema, type PageObservation, type RuntimePageAction, type ToolRequestMessage, type ToolResultMessage } from '../src/shared/page-protocol.js'
import type { AgentEvent, RunOptions } from '../src/shared/protocol.js'
import type { ExecutionSnapshot } from '../src/shared/runtime-protocol.js'
import { assessSchemeC, buildContentManifestHash, buildEvidenceIdentity, combineUsageCosts, compareDispatchShapeRuns, comparePairedRuns, correlateExecution, isJevProviderCall, priceUsage, summarizeCallPurposes, summarizeRuns, type BenchmarkPricing, type MeasuredRun, type UsageCall } from '../tests/benchmark/jev-autonomy-metrics.js'
import { pairedArmOrder, pairedComparisonOrder } from '../tests/benchmark/jev-benchmark-schedule.js'
import {
  ScenarioDispatchResultDroppedError,
  autonomyScenarios,
  createScenarioFaultState,
  dispatchWithScenarioFaults,
  evaluateScenarioState,
  expandScenarioRuns,
  hasCorrectionTurn,
  pollutionMarker,
  scenarioRunContent,
  type JevScenarioRun,
  type ScenarioFaultEffect,
} from '../tests/fixtures/jev-autonomy-scenarios.js'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')

type BenchmarkArm = 'shared-agent' | 'plan-deterministic' | 'plan-jev'
type BenchmarkComparison = 'bd' | 'cd' | 'ab'
type DispatchShape = 'A' | 'B'
type ScenarioCohort = 'debug' | 'heldout' | 'all'
type Cli = { gateEnabled: boolean; langfuse: boolean; live: boolean; dryRun: boolean; help: boolean; pairs: number; repeats: number; suite?: 'autonomy'; arm?: BenchmarkArm; comparison: BenchmarkComparison; dispatchShape?: DispatchShape; caseId?: string; cohort?: ScenarioCohort; seed?: string; out: string; model: RunOptions['model']; thinking: boolean; timeoutMs: number; channel: string }
const usage = `Usage:
  node --env-file-if-exists=.env --import tsx scripts/benchmark-jev-browser.ts --live --pairs 5 --out /tmp/jev-browser.json
  node --env-file-if-exists=.env --import tsx scripts/benchmark-jev-browser.ts --live --suite autonomy --arm plan-jev --repeats 3 --out /tmp/jev-autonomy-plan-jev.json
  node --env-file-if-exists=.env --import tsx scripts/benchmark-jev-browser.ts --live --suite autonomy --arm plan-jev --case two-object-create --repeats 3 --out /tmp/jev-two-object.json
  node --env-file-if-exists=.env --import tsx scripts/benchmark-jev-browser.ts --live --suite autonomy --case two-object-create --repeats 3 --out /tmp/jev-two-object-paired.json
  node --env-file-if-exists=.env --import tsx scripts/benchmark-jev-browser.ts --live --suite autonomy --case all --cohort heldout --seed release-42 --repeats 3 --out /tmp/jev-heldout.json
  node --env-file-if-exists=.env --import tsx scripts/benchmark-jev-browser.ts --live --suite autonomy --comparison cd --case all --cohort all --seed release-42 --repeats 3 --out /tmp/jev-cd.json
  node --env-file-if-exists=.env --import tsx scripts/benchmark-jev-browser.ts --live --suite autonomy --comparison ab --case all --cohort debug --seed dispatch-42 --repeats 3 --out /tmp/jev-dispatch-ab.json
  node --import tsx scripts/benchmark-jev-browser.ts --dry-run --out /tmp/jev-browser-smoke.json

Options: --pairs N (default 1), --timeout-ms N (default 120000 per run),
  --suite autonomy --arm shared-agent|plan-deterministic|plan-jev --comparison bd|cd|ab --dispatch-shape A|B --case SCENARIO_ID|all --cohort debug|heldout|all --seed TEXT --repeats N,
  --model deepseek-v4-flash|deepseek-v4-pro, --thinking, --channel chrome|chromium.
--live calls configured main and JEV providers; OPENAI_API_KEY and the selected JEV provider key are required.
--gate enables the independent action Gate for AgentCore runs (default off); unavailable for direct SDK deterministic comparisons.
--langfuse additionally uploads the isolated fixture traces using configured Langfuse credentials.
--dry-run calls no model: it checks the real SDK bridge and independent DOM oracle only.
The browser is isolated with all page network requests blocked. Reports retain raw model logs,
runtime results, failures and unknown usage. Synthetic fixtures are not UAT or a savings claim.`

const optionalUsdPerMillion = (name: string): number | undefined => {
  const raw = process.env[name]?.trim()
  if (!raw) return undefined
  const value = Number(raw)
  if (!Number.isFinite(value) || value < 0) throw new Error(`${name} must be a non-negative number`)
  return value
}

export const benchmarkPricing = (model = process.env.JEV_MODEL ?? 'jev-1.13'): { rates: BenchmarkPricing; source: Record<string, unknown> } => ({
  rates: {
    jevInputUsdPerMillion: (model === 'bocha-jev-v1' || model === 'decision-model-preview') ? undefined : 0.042,
    jevOutputUsdPerMillion: (model === 'bocha-jev-v1' || model === 'decision-model-preview') ? undefined : 0,
    mainInputUsdPerMillion: optionalUsdPerMillion('BENCHMARK_MAIN_INPUT_USD_PER_MTOK'),
    mainOutputUsdPerMillion: optionalUsdPerMillion('BENCHMARK_MAIN_OUTPUT_USD_PER_MTOK'),
  },
  source: {
    jev: (model === 'bocha-jev-v1' || model === 'decision-model-preview') ? {
      inputUsdPerMillionTokens: null,
      outputUsdPerMillionTokens: null,
      source: `${model} pricing unverified; do not use Typesafe rates`,
    } : {
      inputUsdPerMillionTokens: 0.042,
      outputUsdPerMillionTokens: 0,
      url: 'https://typesafe.ai/blog/introducing-system-one-models-and-jev',
      publishedAt: '2026-09-15',
    },
    main: {
      inputUsdPerMillionTokens: optionalUsdPerMillion('BENCHMARK_MAIN_INPUT_USD_PER_MTOK') ?? null,
      outputUsdPerMillionTokens: optionalUsdPerMillion('BENCHMARK_MAIN_OUTPUT_USD_PER_MTOK') ?? null,
      source: 'explicit benchmark environment; unset rates remain unknown',
    },
  },
})

export function parseCli(argv: string[]): Cli {
  const cli: Cli = { gateEnabled: false, langfuse: false, live: false, dryRun: false, help: false, pairs: 1, repeats: 1, comparison: 'bd', out: '', model: 'deepseek-v4-flash', thinking: false, timeoutMs: 120_000, channel: 'chrome' }
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === '--live') cli.live = true
    else if (arg === '--langfuse') cli.langfuse = true
    else if (arg === '--gate') cli.gateEnabled = true
    else if (arg === '--dry-run') cli.dryRun = true
    else if (arg === '--help' || arg === '-h') cli.help = true
    else if (arg === '--thinking') cli.thinking = true
    else if (arg === '--pairs') cli.pairs = Number(argv[++i])
    else if (arg === '--repeats') cli.repeats = Number(argv[++i])
    else if (arg === '--suite') cli.suite = argv[++i] as Cli['suite']
    else if (arg === '--arm') cli.arm = argv[++i] as Cli['arm']
    else if (arg === '--comparison') cli.comparison = argv[++i] as Cli['comparison']
    else if (arg === '--dispatch-shape') cli.dispatchShape = argv[++i] as Cli['dispatchShape']
    else if (arg === '--case') cli.caseId = argv[++i]
    else if (arg === '--cohort') cli.cohort = argv[++i] as Cli['cohort']
    else if (arg === '--seed') cli.seed = argv[++i]
    else if (arg === '--timeout-ms') cli.timeoutMs = Number(argv[++i])
    else if (arg === '--out') cli.out = argv[++i] ?? ''
    else if (arg === '--model') cli.model = argv[++i] as Cli['model']
    else if (arg === '--channel') cli.channel = argv[++i] ?? ''
    else throw new Error(`Unknown option: ${arg}`)
  }
  if (!Number.isInteger(cli.pairs) || cli.pairs < 1 || cli.pairs > 100) throw new Error('--pairs must be 1..100')
  if (!Number.isInteger(cli.repeats) || cli.repeats < 1 || cli.repeats > 100) throw new Error('--repeats must be 1..100')
  if (cli.suite && cli.suite !== 'autonomy') throw new Error('--suite must be autonomy')
  if (cli.arm && !['shared-agent', 'plan-deterministic', 'plan-jev'].includes(cli.arm)) throw new Error('Unsupported --arm')
  if (!['bd', 'cd', 'ab'].includes(cli.comparison)) throw new Error('--comparison must be bd, cd or ab')
  if (cli.dispatchShape && !['A', 'B'].includes(cli.dispatchShape)) throw new Error('--dispatch-shape must be A or B')
  if (cli.arm && !cli.suite) throw new Error('--arm requires --suite autonomy')
  if (cli.arm && cli.comparison !== 'bd') throw new Error('--comparison cd/ab cannot be combined with --arm')
  if (cli.dispatchShape && cli.arm !== 'plan-jev') throw new Error('--dispatch-shape requires --arm plan-jev')
  if (cli.gateEnabled && (cli.arm === 'plan-deterministic' || cli.comparison === 'cd'))
    throw new Error('Gate requires AgentCore execution; direct SDK deterministic comparisons do not apply it')
  if (cli.caseId && !cli.suite) throw new Error('--case requires --suite autonomy')
  if (cli.cohort && !['debug', 'heldout', 'all'].includes(cli.cohort)) throw new Error('--cohort must be debug, heldout or all')
  if (cli.cohort && !cli.suite) throw new Error('--cohort requires --suite autonomy')
  if (cli.seed !== undefined && !cli.seed.trim()) throw new Error('--seed must not be empty')
  if (!Number.isInteger(cli.timeoutMs) || cli.timeoutMs < 1000 || cli.timeoutMs > 600_000) throw new Error('--timeout-ms must be 1000..600000')
  if (!['deepseek-v4-flash', 'deepseek-v4-pro'].includes(cli.model)) throw new Error('Unsupported --model')
  if (!['chrome', 'chromium'].includes(cli.channel)) throw new Error('--channel must be chrome or chromium')
  return cli
}

export async function flushBenchmarkTelemetry(): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    await Promise.race([
      ModelObserver.flushAll(),
      new Promise<void>(resolve => {
        timer = setTimeout(() => {
          console.warn('Telemetry drain exceeded 2000ms; remote trace may be incomplete')
          resolve()
        }, 2000)
      }),
    ])
  } finally {
    clearTimeout(timer)
  }
}

export async function browserBundle(): Promise<string> {
  const result = await build({
    stdin: { contents: `
      import { createPageRuntime } from './src/web/sdk-runtime/PageRuntime.ts';
      import { toolRequestMessageSchema, toolResultMessageSchema } from './src/shared/page-protocol.ts';
      const runtime = createPageRuntime(document);
      window.__jevBenchmark = async (raw) => {
        const request=toolRequestMessageSchema.parse(raw), sdk=await runtime;
        let result, type;
        if(request.type==='page.observe.request') { result={status:'succeeded',observation:await sdk.observe()}; type='page.observe.result'; }
        else if(request.type==='page.execute.batch.request') { result=await sdk.executeBatch(request.payload.actions); type='page.execute.batch.result'; }
        else if(request.type==='page.execute.authorized.request') { result=await sdk.executeAuthorized(request.payload.action,request.payload.authorizationId); type='page.execute.result'; }
        else { result=await sdk.execute(request.payload.action); type='page.execute.result'; }
        return toolResultMessageSchema.parse({protocolVersion:1,sessionId:request.sessionId,requestId:request.requestId,type,payload:{result}});
      };`, resolveDir: root, sourcefile: 'jev-browser-entry.ts', loader: 'ts' },
    bundle: true, write: false, platform: 'browser', format: 'iife', target: 'chrome120', logLevel: 'silent',
  })
  return result.outputFiles[0]!.text
}

export async function dispatch(page: Page, request: ToolRequestMessage): Promise<ToolResultMessage> {
  const result = await page.evaluate(async message => {
    const bridge = (window as unknown as { __jevBenchmark: (message: ToolRequestMessage) => Promise<ToolResultMessage> }).__jevBenchmark
    return bridge(message)
  }, request)
  return toolResultMessageSchema.parse(result)
}

type ScenarioDispatch = (page: Page, request: ToolRequestMessage) => Promise<ToolResultMessage>

async function applyScenarioFaultEffect(page: Page, effect: ScenarioFaultEffect): Promise<void> {
  if (!effect.reorderRepeatedObjects && !effect.remountSurface) return
  await page.evaluate(({ reorderRepeatedObjects, remountSurface }) => {
    const faultEvidence = ((window as unknown as { fixtureFaultEvidence?: unknown[] }).fixtureFaultEvidence ??= [])
    if (reorderRepeatedObjects) {
      const container = document.querySelector('[data-repeat-container]')
      const objects = container ? [...container.children].filter(child => child.matches('[data-object-id]')) : []
      const before = objects.map(object => object.getAttribute('data-object-id'))
      for (const object of objects.reverse()) container!.append(object)
      faultEvidence.push({ kind: 'reorder_repeated_objects', before, after: objects.map(object => object.getAttribute('data-object-id')) })
    }
    if (remountSurface) {
      const surface = document.querySelector('[data-remount-surface], [role="dialog"], form, main')
      if (surface) {
        surface.replaceWith(surface.cloneNode(true))
        faultEvidence.push({ kind: 'remount_surface', tagName: surface.tagName.toLowerCase() })
      }
    }
  }, effect)
}

const createScenarioDispatch = (scenario: JevScenarioRun): ScenarioDispatch => {
  const state = createScenarioFaultState(scenario.faults)
  return (page, request) => dispatchWithScenarioFaults(
    state,
    request.type,
    () => dispatch(page, request),
    effect => applyScenarioFaultEffect(page, effect),
    result => result.payload.result.status === 'succeeded' && Boolean(result.payload.result.observation),
  )
}

async function readOracle(page: Page, scenario: JevScenarioRun) {
  // Independent DOM/application state; never reuse SDK values or the model's completion decision.
  const expectedValues = { ...(scenario.expectedState.fields ?? {}), ...(scenario.expectedState.selections ?? {}) }
  const values = await page.evaluate(ids => Object.fromEntries(ids.map(id => [id, (document.getElementById(id) as HTMLInputElement | HTMLSelectElement | null)?.value ?? null])), Object.keys(expectedValues))
  const domEvents = await page.evaluate(() => (window as unknown as { fixtureEvents: unknown[] }).fixtureEvents)
  const applicationState = await page.evaluate(() => structuredClone((window as unknown as { fixtureState?: unknown }).fixtureState ?? null))
  const checks = evaluateScenarioState(scenario.expectedState, values, applicationState)
  return { values, applicationState, domEvents, checks }
}

type RuntimeRecord = { request: ToolRequestMessage; result?: ToolResultMessage; durationMs: number; failure?: string }
const errorText = (error: unknown): string => error instanceof Error ? `${error.name}: ${error.message}` : String(error)

async function smoke(page: Page, scenario: JevScenarioRun, send: ScenarioDispatch = dispatch) {
  if (!scenario.smokeProbe) throw new Error(`Scenario has no SDK smoke probe: ${scenario.runId}`)
  const sessionId = `sdk-smoke-${randomUUID()}`
  const records: RuntimeRecord[] = []
  let suppressedResults = 0
  const call = async (action?: RuntimePageAction, expectResult: 'received' | 'dropped' = 'received'): Promise<PageObservation> => {
    const request: ToolRequestMessage = action
      ? { protocolVersion: 1, sessionId, requestId: randomUUID(), type: 'page.execute.request', payload: { action } }
      : { protocolVersion: 1, sessionId, requestId: randomUUID(), type: 'page.observe.request', payload: {} }
    const started = performance.now()
    try {
      const result = await send(page, request)
      records.push({ request, result, durationMs: performance.now() - started })
      if (expectResult === 'dropped') throw new Error('SDK smoke expected the dispatch result to be dropped')
      if (result.payload.result.status !== 'succeeded' || !result.payload.result.observation) throw new Error(`SDK smoke action failed: ${JSON.stringify(result)}`)
      return result.payload.result.observation
    } catch (error) {
      records.push({ request, durationMs: performance.now() - started, failure: errorText(error) })
      if (expectResult !== 'dropped' || !(error instanceof ScenarioDispatchResultDroppedError)) throw error
      suppressedResults += 1
      return call()
    }
  }
  const started = performance.now()
  const initialOracle = await readOracle(page, scenario)
  let observation = await call()
  const initialObservation = observation
  let failure: string | undefined
  try {
    for (const [index, step] of scenario.smokeProbe.steps.entries()) {
      if (index > 0) observation = await call()
      const deadline = performance.now() + (step.timeoutMs ?? 250)
      let target = observation.elements.find(element =>
        element.availableActions?.includes(step.operation)
        && (!step.target.accessibleName || element.accessibleName === step.target.accessibleName)
        && (!step.target.role || element.role === step.target.role)
        && (!step.target.tagName || element.tagName === step.target.tagName)
        && (!step.target.rowContextIncludes || element.rowContext?.includes(step.target.rowContextIncludes)))
      while (!target && performance.now() < deadline) {
        await new Promise(resolve => setTimeout(resolve, 20))
        observation = await call()
        target = observation.elements.find(element =>
          element.availableActions?.includes(step.operation)
        && (!step.target.accessibleName || element.accessibleName === step.target.accessibleName)
          && (!step.target.role || element.role === step.target.role)
          && (!step.target.tagName || element.tagName === step.target.tagName)
          && (!step.target.rowContextIncludes || element.rowContext?.includes(step.target.rowContextIncludes)))
      }
      if (!target) throw new Error(`SDK smoke target not found: ${JSON.stringify(step.target)}`)
      const action: RuntimePageAction = step.operation === 'input' || step.operation === 'select'
        ? { type: step.operation, target: target.handle, value: step.value ?? '' }
        : { type: 'click', target: target.handle }
      observation = await call(action, step.expectResult)
    }
  } catch (error) { failure = errorText(error) }
  const oracle = await readOracle(page, scenario)
  const initialChecks = scenario.smokeProbe.initialState
    ? evaluateScenarioState(scenario.smokeProbe.initialState, initialOracle.values, initialOracle.applicationState)
    : []
  const expectedDrops = scenario.smokeProbe.steps.filter(step => step.expectResult === 'dropped').length
  const faultEvidence = await page.evaluate(() =>
    structuredClone((window as unknown as { fixtureFaultEvidence?: unknown[] }).fixtureFaultEvidence ?? []))
  const observedFaultKinds = new Set(faultEvidence.flatMap(evidence =>
    evidence && typeof evidence === 'object' && 'kind' in evidence && typeof evidence.kind === 'string' ? [evidence.kind] : []))
  const expectedDomFaults = scenario.faults.flatMap(fault =>
    fault.kind === 'reorder_repeated_objects' || fault.kind === 'remount_surface' ? [fault.kind] : [])
  const pollutedNames = initialObservation.elements.filter(element => element.accessibleName?.includes(pollutionMarker))
  return { mode: 'sdk-smoke', modelsCalled: false, agentCoreExercised: false, wallTimeMs: performance.now() - started,
    correct: !failure && initialChecks.every(check => check.matched) && oracle.checks.every(check => check.matched)
      && suppressedResults === expectedDrops && expectedDomFaults.every(kind => observedFaultKinds.has(kind)) && pollutedNames.length === 0,
    failure, suppressedResults, initialOracle: { ...initialOracle, checks: initialChecks },
    faultEvidence,
    pollution: { marker: pollutionMarker, pollutedNameCount: pollutedNames.length }, initialObservation, oracle, runtime: records }
}

const localNoMatch: JevEvaluator = async (request: JevRequest): Promise<JevResponse> => ({
  model: 'deterministic-ablation',
  usage: { input_tokens: 0, output_tokens: 0 },
  answers: Object.fromEntries(Object.entries(request.questions).map(([questionId, question]) => {
    const choices = Object.keys(question.criteria ?? {})
    const choice = choices.includes('no_match') ? 'no_match' : choices[0]!
    return [questionId, {
      type: 'choice', choice, confidence: 1,
      probabilities: Object.fromEntries(choices.map(candidate => [candidate, candidate === choice ? 1 : 0])),
    }]
  })),
})

const plannerModel = (cli: Cli) => new ChatOpenAI({
  apiKey: process.env.OPENAI_API_KEY,
  model: cli.model,
  modelKwargs: { thinking: { type: cli.thinking ? 'enabled' : 'disabled' } },
})

const unavailablePlanner = {
  bindTools: () => { throw new Error('Preset material must not invoke the planner') },
} as unknown as BaseChatModel

async function observe(page: Page, sessionId: string, records: RuntimeRecord[], send: ScenarioDispatch = dispatch): Promise<PageObservation> {
  const request: ToolRequestMessage = { protocolVersion: 1, sessionId, requestId: randomUUID(), type: 'page.observe.request', payload: {} }
  const started = performance.now()
  const result = await send(page, request)
  records.push({ request, result, durationMs: performance.now() - started })
  if (result.payload.result.status !== 'succeeded' || !result.payload.result.observation) {
    throw new Error(`Page observation failed: ${JSON.stringify(result.payload.result)}`)
  }
  return result.payload.result.observation
}

type SharedPlanning = {
  calls: number
  durationMs: number
  materialHash: string
  material: TaskMaterial
  input: { task: string; observation: PageObservation }
  diagnostics: unknown[]
  costUsd: number | null
  knownCostUsd: number
  usage: UsageCall[]
}

const planningUsage = (result: LLMResult): Omit<UsageCall, 'purpose'> => {
  const generation = Array.isArray(result.generations[0]) ? result.generations[0][0] : result.generations[0]
  const messageUsage = generation && typeof generation === 'object' && 'message' in generation
    ? (generation as { message?: { usage_metadata?: Record<string, unknown> } }).message?.usage_metadata : undefined
  const tokenUsage = result.llmOutput?.tokenUsage as Record<string, unknown> | undefined
  const usage = tokenUsage ?? messageUsage
  const token = (value: unknown) => typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined
  const inputTokens = token(usage?.promptTokens ?? usage?.prompt_tokens ?? usage?.input_tokens)
  const outputTokens = token(usage?.completionTokens ?? usage?.completion_tokens ?? usage?.output_tokens)
  return { ...(inputTokens === undefined ? {} : { inputTokens }), ...(outputTokens === undefined ? {} : { outputTokens }) }
}

async function prepareSharedMaterial(page: Page, scenario: JevScenarioRun, cli: Cli, pricing: BenchmarkPricing): Promise<SharedPlanning> {
  const records: RuntimeRecord[] = []
  const observation = await observe(page, `material-${scenario.runId}-${randomUUID()}`, records)
  const state = createJevControllerState()
  const diagnostics: unknown[] = []
  const usage: UsageCall[] = []
  const usageCallback = BaseCallbackHandler.fromMethods({
    handleLLMEnd: result => usage.push({ purpose: 'jev_plan', ...planningUsage(result) }),
    handleLLMError: () => usage.push({ purpose: 'jev_plan' }),
  })
  const started = performance.now()
  const taskInput = agentTaskMessage(scenario.task)
  const controller = new JevFillController({
    model: plannerModel(cli), thinking: cli.thinking, evaluate: localNoMatch, taskInput, state,
    invokeOptions: { callbacks: [usageCallback] },
    onDiagnostic: diagnostic => diagnostics.push(diagnostic),
  })
  for (let attempt = 0; attempt < 2 && !state.material; attempt++) await controller.next(observation)
  let material: TaskMaterial
  try {
    material = validateTaskMaterial(state.material)
  } catch (error) {
    const planningError = new Error(`Shared planning failed after ${state.plannerCalls} call(s): ${errorText(error)}`)
    Object.assign(planningError, { plannerCalls: state.plannerCalls })
    throw planningError
  }
  const durationMs = performance.now() - started
  while (usage.length < state.plannerCalls) usage.push({ purpose: 'jev_plan' })
  const usageCost = priceUsage(usage, pricing)
  return {
    calls: state.plannerCalls,
    durationMs,
    material,
    materialHash: createHash('sha256').update(JSON.stringify(material)).digest('hex'),
    input: { task: taskInput, observation },
    diagnostics,
    costUsd: usageCost.totalCostUsd,
    knownCostUsd: usageCost.knownCostUsd,
    usage,
  }
}

async function deterministicRun(
  page: Page,
  scenario: JevScenarioRun,
  repeat: number,
  seed: string,
  material?: TaskMaterial,
  send: ScenarioDispatch = dispatch,
) {
  if (!material) {
    const result = await smoke(page, scenario, send)
    return {
      ...result,
      id: `${scenario.runId}:plan-deterministic:${repeat}`,
      caseId: scenario.runId,
      baseCaseId: scenario.baseScenarioId,
      variantId: scenario.variantId,
      repeat,
      seed,
      arm: 'plan-deterministic' as const,
      outcome: result.correct ? 'correct' as const : 'incorrect' as const,
      supported: true,
      materialHash: createHash('sha256').update(JSON.stringify({ task: scenario.task, smokeProbe: scenario.smokeProbe })).digest('hex'),
    }
  }

  const sessionId = `deterministic-${scenario.runId}-${repeat}-${randomUUID()}`
  const runtime: RuntimeRecord[] = []
  const diagnostics: unknown[] = []
  const state = createJevControllerState()
  state.material = structuredClone(material)
  const taskInput = agentTaskMessage(scenario.task)
  state.taskInput = taskInput
  state.planVersion = material.version
  state.planFactsVersion = state.factsVersion
  let semanticJudgments = 0
  const evaluate: JevEvaluator = async request => {
    semanticJudgments++
    return localNoMatch(request)
  }
  const controller = new JevFillController({
    model: unavailablePlanner,
    evaluate,
    taskInput,
    state,
    onDiagnostic: diagnostic => diagnostics.push(diagnostic),
  })
  const started = performance.now()
  let observation = await observe(page, sessionId, runtime, send)
  let outcome: 'correct' | 'incorrect' | 'unsupported' | 'failed' = 'failed'
  let failure: string | undefined
  let unsupportedReason: string | undefined
  let waitCount = 0
  try {
    for (let step = 0; step < 35; step++) {
      const judgmentsBefore = semanticJudgments
      const decision = await controller.next(observation)
      if (semanticJudgments > judgmentsBefore) {
        outcome = 'unsupported'
        unsupportedReason = 'SEMANTIC_DECISION_REQUIRED'
        break
      }
      if (decision.kind === 'complete') {
        outcome = 'correct'
        break
      }
      if (decision.kind === 'wait_page') {
        if (++waitCount > 2) {
          outcome = 'unsupported'
          unsupportedReason = 'PAGE_WAIT_UNRESOLVED'
          break
        }
        observation = await observe(page, sessionId, runtime, send)
        continue
      }
      if (decision.kind !== 'actions' || decision.actions.length !== 1) {
        outcome = 'unsupported'
        unsupportedReason = decision.kind === 'need_patch' || decision.kind === 'fallback'
          ? decision.reasonCode : decision.kind.toUpperCase()
        break
      }
      waitCount = 0
      const request: ToolRequestMessage = {
        protocolVersion: 1,
        sessionId,
        requestId: randomUUID(),
        type: 'page.execute.request',
        payload: { action: pageActionSchema.parse(decision.actions[0]!.action) },
      }
      const actionStarted = performance.now()
      const result = await send(page, request)
      runtime.push({ request, result, durationMs: performance.now() - actionStarted })
      const actionResult = result.payload.result
      if (actionResult.status !== 'succeeded' || !actionResult.observation) {
        controller.noteActionResult({ status: actionResult.status })
        throw new Error(`Deterministic action failed: ${JSON.stringify(actionResult)}`)
      }
      controller.noteActionResult({
        status: actionResult.status,
        ...('effect' in actionResult && actionResult.effect ? { effect: actionResult.effect } : {}),
      })
      observation = actionResult.observation
    }
  } catch (error) {
    failure = errorText(error)
    outcome = 'failed'
  }
  const oracle = await readOracle(page, scenario)
  const correct = outcome === 'correct' && oracle.checks.every(check => check.matched)
  if (outcome === 'correct' && !correct) outcome = 'incorrect'
  return {
    id: `${scenario.runId}:plan-deterministic:${repeat}`,
    caseId: scenario.runId,
    baseCaseId: scenario.baseScenarioId,
    variantId: scenario.variantId,
    repeat,
    seed,
    arm: 'plan-deterministic' as const,
    wallTimeMs: performance.now() - started,
    outcome,
    correct,
    supported: outcome !== 'unsupported',
    unsupportedReason,
    failure,
    materialHash: createHash('sha256').update(JSON.stringify(material)).digest('hex'),
    semanticJudgments,
    diagnostics,
    runtime,
    oracle,
    userWaitMs: 0,
    correctedByUser: false,
  }
}

// Runtime acceptance is separate from delivery and from a successful PLAN/page update.
export function resumeBenchmarkInput(core: AgentCore, task: RuntimeTask, channel: RuntimeTaskChannel, answer?: RuntimeUserAnswer, amendment?: string) {
  const evidence = { answer, amendment, runtimeAccepted: false }
  const running = core.resumeRuntimeTask(task, { ...channel, resume: sessionId => {
    evidence.runtimeAccepted = true
    channel.resume(sessionId)
  } }, undefined, answer, amendment)
  return { evidence, running }
}

async function liveRun(page: Page, scenario: JevScenarioRun, mode: 'agent' | 'jev', pair: number, cli: Cli, benchmarkId: string, presetMaterial?: TaskMaterial, send: ScenarioDispatch = dispatch, dispatchShape?: DispatchShape) {
  const sessionId = `${benchmarkId}-${scenario.runId}-${pair}-${mode}${dispatchShape ? `-${dispatchShape}` : ''}`
  const events: AgentEvent[] = []
  const runtime: RuntimeRecord[] = []
  const snapshots: Array<{ elapsedMs: number; text: string; execution?: ExecutionSnapshot }> = []
  const started = performance.now()
  const core = new AgentCore({ toolTimeoutMs: 15_000, structuredDecisions: true })
  let context: ReturnType<AgentCore['createRun']>
  let task: RuntimeTask
  let stopped = false
  let queue = Promise.resolve()
  const remainingTurns = [...scenario.userTurns]
  const remainingAnswers = [...(scenario.userAnswers ?? [])]
  type PendingInput = { kind: 'turn'; turn: (typeof remainingTurns)[number] }
    | { kind: 'answer'; question: RuntimeUserQuestion; answer: (typeof remainingAnswers)[number] }
  const pendingInputs: PendingInput[] = []
  const deliveredTurns: typeof remainingTurns = []
  const inputReceipts: Array<{ kind: PendingInput['kind']; turn?: (typeof remainingTurns)[number];
    evidence: ReturnType<typeof resumeBenchmarkInput>['evidence'] }> = []
  const answeredQuestions: Array<{ question: RuntimeUserQuestion; answer: RuntimeUserAnswer }> = []
  let wakeTurn: (() => void) | undefined
  const waitForTurn = () => pendingInputs.length
    ? Promise.resolve()
    : new Promise<void>(resolve => { wakeTurn = resolve })
  const channelAskUser = (question: RuntimeUserQuestion): boolean => {
    const answerIndex = remainingAnswers.findIndex(answer => {
      if (answer.purpose === (question.purpose ?? 'input')) return true
      // Structured Agent decisions historically omitted `purpose` from the
      // ask_user tool schema. Keep the fixture adapter tolerant of equivalent
      // authorization labels so a real answer can still resume the run while
      // the runtime question retains its generated questionId.
      if (answer.purpose !== 'action_authorization' || question.purpose || question.options.length < 2) return false
      const ids = new Set(question.options.map(option => option.id.toLowerCase()))
      const hasApproval = ['authorize', 'agree', 'confirm', 'approve', 'allow'].some(id => ids.has(id))
      const hasDecline = ['cancel', 'decline', 'deny', 'reject', 'disallow'].some(id => ids.has(id))
      return hasApproval && hasDecline
    })
    if (answerIndex < 0) return true
    const [answer] = remainingAnswers.splice(answerIndex, 1)
    if (!answer) return true
    pendingInputs.push({ kind: 'answer', question, answer })
    wakeTurn?.()
    wakeTurn = undefined
    return true
  }
  context = core.createRun(sessionId, event => {
    events.push(event)
    if (event.type !== 'tool.request' || stopped) return
    const request = event.message
    queue = queue.then(async () => {
      if (stopped) return
      const began = performance.now()
      try {
        const result = await send(page, request)
        runtime.push({ request, result, durationMs: performance.now() - began })
        const marker = remainingTurns.length ? await page.evaluate(() => {
          const state = (window as unknown as { fixtureState?: { marker?: unknown } }).fixtureState
          return typeof state?.marker === 'string' ? state.marker : undefined
        }) : undefined
        const turnIndex = marker ? remainingTurns.findIndex(turn => turn.after === marker) : -1
        const resolved = !stopped && core.resolveRuntimeToolResult(task, result)
        if (!resolved && !stopped) throw new Error(`Active runtime rejected tool result ${request.requestId}`)
        if (resolved && turnIndex >= 0) {
          const [turn] = remainingTurns.splice(turnIndex, 1)
          if (turn) pendingInputs.push({ kind: 'turn', turn })
          core.suspendRuntimeTask(task)
          wakeTurn?.()
          wakeTurn = undefined
        }
      } catch (error) {
        runtime.push({ request, durationMs: performance.now() - began, failure: errorText(error) })
        if (!(error instanceof ScenarioDispatchResultDroppedError)) {
          ;(task.recovery ?? task.context).gateway.abort(sessionId, error instanceof Error ? error : new Error(String(error)))
        }
      }
    })
  }, { mode, model: cli.model, thinking: cli.thinking, gateEnabled: cli.gateEnabled }, scenario.task, (text, execution) => {
    snapshots.push({ elapsedMs: performance.now() - started, text, execution: execution ? structuredClone(execution) : undefined })
  }, undefined, undefined, undefined, channelAskUser)
  if (presetMaterial && context.jevState) {
    context.jevState.material = structuredClone(presetMaterial)
    context.jevState.taskInput = context.taskInput ?? ''
    context.jevState.plan = undefined
    context.jevState.planVersion = presetMaterial.version
    context.jevState.planFactsVersion = context.jevState.factsVersion
  }
  context.askUser = question => channelAskUser(question)
  task = { taskId: context.taskId!, context }
  const resumeChannel = {
    offer: () => true,
    sendTool: () => true,
    sendStatus: () => true,
    sendActivity: () => true,
    pause: () => {},
    resume: () => {},
  } as RuntimeTaskChannel
  let timer: ReturnType<typeof setTimeout> | undefined
  let failure: string | undefined
  let running: Promise<void> = core.run(context)
  const timeout = new Promise<'timeout'>(done => { timer = setTimeout(() => done('timeout'), cli.timeoutMs) })
  let result: 'completed' | 'failed' | 'timeout' = 'failed'
  let userWaitMs = 0
  for (;;) {
    const phase = running.then(() => ({ kind: 'completed' as const }), error => ({ kind: 'failed' as const, error }))
    const next = await Promise.race([
      phase,
      waitForTurn().then(() => ({ kind: 'amendment' as const })),
      timeout.then(() => ({ kind: 'timeout' as const })),
    ])
    if (next.kind === 'timeout') { result = 'timeout'; break }
    if (next.kind === 'amendment' || pendingInputs.length > 0 && (next.kind === 'completed' || next.kind === 'failed')) {
      await phase
      const input = pendingInputs.shift()
      if (!input) continue
      const waitStarted = performance.now()
      let answer: RuntimeUserAnswer | undefined
      if (input.kind === 'turn') {
        deliveredTurns.push(input.turn)
      } else {
        answer = {
          questionId: input.question.questionId,
          value: input.answer.value,
          source: input.answer.optionId ? 'option' : 'free_text',
          ...(input.answer.optionId ? { optionId: input.answer.optionId } : {}),
        }
        answeredQuestions.push({ question: input.question, answer })
      }
      const receipt = resumeBenchmarkInput(core, task, resumeChannel, answer, input.kind === 'turn' ? input.turn.text : undefined)
      inputReceipts.push({ kind: input.kind, ...(input.kind === 'turn' ? { turn: input.turn } : {}), evidence: receipt.evidence })
      running = receipt.running
      userWaitMs += performance.now() - waitStarted
      continue
    }
    result = next.kind
    if (next.kind === 'failed') failure = errorText(next.error)
    break
  }
  clearTimeout(timer)
  stopped = true
  if (result === 'timeout') {
    const active = task.recovery ?? task.context
    active.terminal = true
    active.decisionAbort?.abort()
    active.gateway.abort(sessionId, new Error('Browser benchmark deadline exceeded'))
  }
  context = task.context
  const oracle = await readOracle(page, scenario)
  const outcome = context.outcome ?? (context.waitingForUser ? 'waiting_user' : result === 'timeout' ? 'timed_out' : 'incomplete')
  const initialObservation = runtime.find(record => record.result?.type === 'page.observe.result')?.result?.payload.result.observation
  const observedNames = initialObservation?.elements.map(element => element.accessibleName ?? '') ?? []
  const acceptedTurns = inputReceipts.flatMap(receipt => receipt.turn && receipt.evidence.runtimeAccepted ? [receipt.turn] : [])
  const inputCoverage = { expected: scenario.userTurns.length + (scenario.userAnswers?.length ?? 0),
    delivered: inputReceipts.length, accepted: inputReceipts.filter(receipt => receipt.evidence.runtimeAccepted).length }
  return { sessionId, mode, pair, wallTimeMs: performance.now() - started, outcome, timedOut: result === 'timeout', failure,
    correct: result === 'completed' && outcome === 'ready_for_submit' && oracle.checks.every(check => check.matched)
      && inputCoverage.accepted === inputCoverage.expected,
    pollution: { marker: pollutionMarker, pollutedNameCount: observedNames.filter(name => name.includes(pollutionMarker)).length,
      maxNameBytes: Math.max(0, ...observedNames.map(name => Buffer.byteLength(name, 'utf8'))) },
    execution: snapshots.at(-1)?.execution,
    userTurnsDelivered: deliveredTurns,
    userTurnsAccepted: acceptedTurns,
    inputReceipts, inputCoverage,
    answeredQuestions,
    userWaitMs,
    correctedByUser: hasCorrectionTurn(acceptedTurns),
    objectBindings: context.journal.objectBindingHistory(),
    oracle, snapshots, events, runtime }
}

function modelSummary(file: string, sessionId: string, pricing: BenchmarkPricing) {
  const rows: Array<Record<string, unknown>> = readFileSync(file, 'utf8').split('\n').filter(Boolean).map(line => JSON.parse(line)).filter(row => row.sessionId === sessionId)
  const calls = rows.filter(row => typeof row.purpose === 'string') as unknown as ModelCallObservation[]
  const tokens = (key: 'inputTokens' | 'outputTokens' | 'totalTokens') => {
    const known = calls.filter(call => typeof call[key] === 'number')
    return { knownSubtotal: known.length ? known.reduce((sum, call) => sum + call[key]!, 0) : null, unknownCalls: calls.length - known.length }
  }
  const routeAndConfirmationEvents = rows.filter(row => !row.purpose)
  const usageCost = priceUsage(calls.map(call => ({
    purpose: call.purpose,
    inputTokens: call.inputTokens,
    outputTokens: call.outputTokens,
  })), pricing)
  return { calls: calls.length, byPurpose: Object.fromEntries([...new Set(calls.map(call => call.purpose))].map(purpose => [purpose, calls.filter(call => call.purpose === purpose).length])),
    inputTokens: tokens('inputTokens'), outputTokens: tokens('outputTokens'), totalTokens: tokens('totalTokens'),
    usageCost,
    rawCalls: calls, routeAndConfirmationEvents,
    correlationEvidence: routeAndConfirmationEvents.map(row => ({ event: String(row.event ?? ''),
      requestId: typeof row.details === 'object' && row.details && 'requestId' in row.details ? String((row.details as Record<string, unknown>).requestId ?? '') || undefined : undefined,
      decisionId: typeof row.decisionId === 'string' ? row.decisionId : undefined })),
    usageNote: 'JEV uses the published input-token rate and free output. Main-model cost requires explicit benchmark rates; missing usage or rates stay unknown.' }
}

function measuredReport(rows: Array<Record<string, unknown>>) {
  const measured: MeasuredRun[] = rows.flatMap((row) => {
    const arm = typeof row.arm === 'string' ? row.arm : undefined
    if (!arm || arm === 'sdk-smoke') return []
    const model = row.model && typeof row.model === 'object' ? row.model as {
      byPurpose?: Record<string, number>
      usageCost?: { knownCostUsd?: number; totalCostUsd?: number | null }
      rawCalls?: ModelCallObservation[]
    } : undefined
    const purposes = model?.byPurpose ?? {}
    const sharedPlanning = row.sharedPlanning && typeof row.sharedPlanning === 'object'
      ? row.sharedPlanning as { calls?: number; durationMs?: number; costUsd?: number | null; knownCostUsd?: number } : undefined
    const execution = row.execution && typeof row.execution === 'object' ? row.execution as { jevActions?: number; jevAccepted?: number } : undefined
    const purposeSummary = summarizeCallPurposes(purposes, Number(sharedPlanning?.calls ?? 0))
    const runtimeActions = Array.isArray(row.runtime) ? row.runtime.filter((record) => {
      if (!record || typeof record !== 'object' || !('request' in record)) return false
      const request = (record as { request?: { type?: unknown } }).request
      return typeof request?.type === 'string' && request.type.startsWith('page.execute.')
    }).length : 0
    const deterministicActions = arm === 'plan-deterministic'
      ? runtimeActions
      : Math.max(0, (execution?.jevActions ?? 0) - (execution?.jevAccepted ?? 0))
    const rawOutcome = typeof row.outcome === 'string' ? row.outcome : ''
    const outcome: MeasuredRun['outcome'] = row.correct === true ? 'correct'
      : rawOutcome === 'waiting_user' ? 'waiting_user'
        : row.supported === false ? 'unsupported'
          : row.failure || row.harnessFailure || row.timedOut ? 'failed' : 'incorrect'
    const cost = combineUsageCosts(
      { totalCostUsd: model ? model.usageCost?.totalCostUsd ?? null : 0, knownCostUsd: Number(model?.usageCost?.knownCostUsd ?? 0) },
      { totalCostUsd: sharedPlanning ? sharedPlanning.costUsd ?? null : 0, knownCostUsd: Number(sharedPlanning?.knownCostUsd ?? 0) },
    )
    const jevCalls = (model?.rawCalls ?? []).filter(call => isJevProviderCall(call.purpose))
    const jevQuestions = jevCalls.reduce((sum, call) => {
      const input = call.input && typeof call.input === 'object' ? call.input as { questions?: unknown } : undefined
      return sum + (input?.questions && typeof input.questions === 'object' ? Object.keys(input.questions).length : 0)
    }, 0)
    const jevInputTokens = jevCalls.reduce((sum, call) => sum + (call.inputTokens ?? 0), 0)
    return [{
      id: String(row.id), caseId: String(row.caseId), repeat: Number(row.repeat), seed: String(row.seed ?? ''), outcome,
      ...purposeSummary,
      jevActions: execution?.jevActions ?? 0,
      jevAccepted: execution?.jevAccepted ?? 0,
      deterministicActions,
      durationMs: Number(row.wallTimeMs ?? 0) + Number(sharedPlanning?.durationMs ?? 0),
      costUsd: cost.totalCostUsd,
      knownCostUsd: cost.knownCostUsd,
      userWaitMs: Number(row.userWaitMs ?? 0), correctedByUser: row.correctedByUser === true,
      dispatchShape: row.dispatchShape === 'A' || row.dispatchShape === 'B' ? row.dispatchShape : undefined,
      comparisonIdentity: typeof row.comparisonIdentity === 'string' ? row.comparisonIdentity : undefined,
      jevQuestions,
      jevInputTokens,
      incorrectBindings: outcome === 'correct' ? 0 : execution?.jevAccepted ?? 0,
    }]
  })
  const byArm = Object.fromEntries([...new Set(rows.map(row => row.arm).filter((arm): arm is string => typeof arm === 'string'))]
    .map(arm => [arm, summarizeRuns(measured.filter(run => rows.some(row => row.id === run.id && row.arm === arm)))]))
  const baselineIds = new Set(rows.filter(row => row.arm === 'shared-agent').map(row => row.id))
  const deterministicIds = new Set(rows.filter(row => row.arm === 'plan-deterministic').map(row => row.id))
  const candidateIds = new Set(rows.filter(row => row.arm === 'plan-jev').map(row => row.id))
  const baseline = measured.filter(run => baselineIds.has(run.id))
  const deterministic = measured.filter(run => deterministicIds.has(run.id))
  const candidate = measured.filter(run => candidateIds.has(run.id))
  const comparisons = {
    bd: baseline.length && candidate.length ? comparePairedRuns(baseline, candidate) : null,
    cd: deterministic.length && candidate.length ? comparePairedRuns(deterministic, candidate) : null,
  }
  const dispatch = measured.some(run => run.dispatchShape)
    ? compareDispatchShapeRuns(measured.filter(run => run.dispatchShape)) : null
  const schemeC = assessSchemeC(measured.filter(run => run.dispatchShape))
  return { measured, byArm, comparisons, dispatch, schemeC, comparison: dispatch ?? comparisons.cd ?? comparisons.bd }
}

async function main() {
  const cli = parseCli(process.argv.slice(2))
  const pricing = benchmarkPricing()
  if (cli.help) { console.log(usage); return }
  if (cli.live === cli.dryRun) throw new Error('Choose exactly one of --live or --dry-run')
  if (!cli.out) throw new Error('--out is required')
  if (cli.comparison === 'ab' && !cli.seed?.trim()) throw new Error('--comparison ab requires a fixed --seed')
  const cohort = cli.cohort ?? (cli.comparison === 'ab' ? 'debug' : 'all')
  const cohortScenarios = autonomyScenarios.filter(scenario => cohort === 'all' || scenario.cohort === cohort)
  const selectedScenarios = cli.caseId === 'all' || (!cli.caseId && cli.cohort)
    ? cohortScenarios
    : cli.caseId ? cohortScenarios.filter(candidate => candidate.id === cli.caseId) : [autonomyScenarios[0]!]
  const scenarios = expandScenarioRuns(selectedScenarios)
  if (!scenarios.length) throw new Error(`Unknown scenario or empty cohort: ${cli.caseId ?? cohort}`)
  if (cli.dryRun && scenarios.some(scenario => !scenario.smokeProbe)) throw new Error('Every dry-run scenario must declare smokeProbe steps')
  if (cli.live && cli.arm !== 'plan-deterministic' && (!process.env.OPENAI_API_KEY?.trim() || !jevProviderAvailable(process.env.JEV_MODEL || 'jev-1.13.0'))) throw new Error('--live requires OPENAI_API_KEY and the selected JEV provider key')
  const out = resolve(cli.out)
  mkdirSync(dirname(out), { recursive: true })
  const benchmarkId = `jev-browser-${randomUUID()}`
  const benchmarkSeed = cli.seed?.trim() || benchmarkId
  const codeRevision = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim()
  const workspaceStatus = execFileSync('git', ['status', '--porcelain=v1'], { cwd: root, encoding: 'utf8' })
  const buildConfigFiles = new Set([
    'package.json', 'package-lock.json', 'tsconfig.json', 'vite.config.ts', 'vitest.config.ts', 'playwright.config.ts',
  ])
  const behaviorSourcePaths = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '-z'], {
    cwd: root, encoding: 'utf8',
  }).split('\0').filter(Boolean).filter(path => path.startsWith('src/')
    || path === 'scripts/benchmark-jev-browser.ts'
    || path.startsWith('tests/benchmark/')
    || path === 'tests/fixtures/jev-autonomy-scenarios.ts'
    || buildConfigFiles.has(path))
  const behaviorSourceEntries = behaviorSourcePaths.map(path => ({ path, content: readFileSync(resolve(root, path)) }))
  const sourceManifestHash = buildContentManifestHash(behaviorSourceEntries)
  const serverBuild = buildContentManifestHash(behaviorSourceEntries.filter(entry => entry.path.startsWith('src/server/')))
  const harnessHash = buildContentManifestHash(behaviorSourceEntries.filter(entry => entry.path === 'scripts/benchmark-jev-browser.ts'
    || entry.path.startsWith('tests/benchmark/') || entry.path === 'tests/fixtures/jev-autonomy-scenarios.ts'))
  const jevModel = process.env.JEV_MODEL?.trim() || 'jev-1.13.0'
  const providers = { main: 'openai-compatible', jev: jevModel === 'decision-model-preview' ? 'aliyun' : jevModel === 'bocha-jev-v1' ? 'bocha' : 'typesafe' }
  const models = { main: cli.model, jev: jevModel }
  const modelLog = `${out}.${benchmarkId}.models.jsonl`
  writeFileSync(modelLog, '')
  process.env.MODEL_LOG_FILE = modelLog
  process.env.LANGFUSE_CAPTURE_PROMPTS = '1' // Only the isolated public synthetic fixture enters these retained local traces.
  process.env.SERVER_LOG_LEVEL = 'off'
  // Do not upload synthetic benchmark telemetry to a configured production Langfuse project.
  if (!cli.langfuse) {
    delete process.env.LANGFUSE_SECRET_KEY
    delete process.env.LANGFUSE_PUBLIC_KEY
  }
  const runs: Array<Record<string, unknown>> = []
  const sharedPlans: Array<{ caseId: string; repeat: number; seed: string } & SharedPlanning> = []
  const sharedPlanFailures: Array<{ caseId: string; repeat: number; seed: string; calls: number; durationMs: number; failure: string }> = []
  const began = performance.now()
  let browserVersion: string | undefined
  let harnessFailure: string | undefined
  let sdkBundle = ''
  const repeats = cli.suite ? cli.repeats : cli.pairs
  const expectedRuns = cli.dryRun ? scenarios.length : scenarios.length * (cli.arm ? repeats : repeats * 2)
  const fixtures = scenarios.map(scenario => ({
    id: scenario.runId,
    baseScenarioId: scenario.baseScenarioId,
    variantId: scenario.variantId,
    cohort: scenario.cohort,
    task: scenario.task,
    scenarioSourceHash: createHash('sha256').update(JSON.stringify(scenarioRunContent(scenario))).digest('hex'),
    materialHash: createHash('sha256').update(JSON.stringify({
      task: scenario.task,
      initialHtml: scenario.initialHtml,
      userTurns: scenario.userTurns,
      userAnswers: scenario.userAnswers,
      expectedState: scenario.expectedState,
    })).digest('hex'),
  }))
  const materialHashes = new Map(fixtures.map(fixture => [fixture.id, fixture.materialHash]))
  const identityFor = (scenario: JevScenarioRun | typeof scenarios, arm?: string) => buildEvidenceIdentity({
    scenario,
    arm,
    providers,
    models,
    parameters: {
      comparison: cli.comparison, cohort, seed: benchmarkSeed, repeats, thinking: cli.thinking,
      timeoutMs: cli.timeoutMs, channel: cli.channel, gateEnabled: cli.gateEnabled,
    },
    codeRevision,
    sdkBundle,
    serverBuild,
    workspaceStatus,
    sourceManifestHash,
  })
  const writeReport = () => {
    const reportIdentity = identityFor(scenarios, cli.arm ?? `paired-${cli.comparison}`)
    writeFileSync(out, `${JSON.stringify({ benchmarkId, generatedAt: new Date().toISOString(), live: cli.live,
    suite: cli.suite, arm: cli.arm, comparison: cli.comparison, seed: benchmarkSeed, cohort, fixture: fixtures.length === 1 ? fixtures[0] : undefined, fixtures,
    scenarioCatalog: autonomyScenarios.map(({ id }) => id),
    scenarioRuns: scenarios.map(({ runId, baseScenarioId, variantId }) => ({ runId, baseScenarioId, variantId })),
    scenarioCohorts: Object.fromEntries(autonomyScenarios.map(({ id, cohort: scenarioCohort }) => [id, scenarioCohort])),
    pairs: cli.pairs, repeats, model: cli.model, thinking: cli.thinking, gateEnabled: cli.gateEnabled,
    evidenceIdentity: { ...reportIdentity, harnessHash, sourceManifestFileCount: behaviorSourceEntries.length },
    versions: { code: reportIdentity.codeRevision, workspaceDirty: reportIdentity.workspaceDirty,
      workspaceStateHash: reportIdentity.workspaceStateHash, sdkBundleHash: reportIdentity.sdkBundleHash,
      serverBuildHash: reportIdentity.serverBuildHash, harnessHash, sourceManifestHash,
      sourceManifestFileCount: behaviorSourceEntries.length,
      model: cli.arm === 'plan-deterministic' ? 'none' : cli.model },
    browser: { channel: cli.channel, version: browserVersion }, timeoutMs: cli.timeoutMs, maxAgentSteps: MAX_AGENT_STEPS, totalWallTimeMs: performance.now() - began,
    completedRuns: runs.length, expectedRuns, modelLog, harnessFailure, pricing: pricing.source, sharedPlans, sharedPlanFailures,
    limitations: ['Synthetic HTML in real Chrome exercises real DOM observation/events/execution, not Maycur UAT or production networking.',
      'The synthetic catalog covers declared behaviors only; it does not establish support for unlisted production components.',
      'Agent/JEV order uses a recorded seeded cross-over schedule; this controls first-arm bias but is not randomized statistical proof.',
      'Dry-run exercises the SDK and wire bridge only, not AgentCore planning or real provider quality.',
      'JEV token cost uses the published rate. Missing usage, main-model rates and cache billing categories remain unknown and are never treated as zero.',
      'Runs stop on timeout; incomplete pairs and failures remain in the report. No retries are added by the harness.'],
    metrics: measuredReport(runs), runs }, null, 2)}\n`)
  }
  const watchdog = setTimeout(async () => {
    harnessFailure = 'Harness hard deadline exceeded'
    writeReport()
    await flushBenchmarkTelemetry()
    process.exit(2)
  }, cli.dryRun ? 30_000 : cli.timeoutMs * expectedRuns + 60_000)
  writeReport()
  let browser: Browser | undefined
  let timedOut = false
  try {
    browser = await chromium.launch({ ...(cli.channel === 'chrome' ? { channel: 'chrome' } : {}), headless: true, timeout: 20_000 })
    browserVersion = browser.version()
    sdkBundle = await browserBundle()
    outer: for (const scenario of scenarios) {
      for (let pair = 1; pair <= (cli.dryRun ? 1 : repeats); pair++) {
        const runSeed = `${benchmarkSeed}:${scenario.runId}:${pair}`
        let sharedPlanning: ({ caseId: string; repeat: number; seed: string } & SharedPlanning) | undefined
        if (!cli.dryRun && !cli.arm && (cli.comparison === 'cd' || cli.comparison === 'ab')) {
          const planningStarted = performance.now()
          const planningContext = await browser.newContext({ locale: 'zh-CN', timezoneId: 'Asia/Shanghai', viewport: { width: 1100, height: 1000 } })
          await planningContext.route('**/*', route => route.abort())
          const planningPage = await planningContext.newPage()
          planningPage.setDefaultTimeout(10_000)
          try {
            await planningPage.setContent(scenario.initialHtml)
            await planningPage.addScriptTag({ content: sdkBundle })
            sharedPlanning = { caseId: scenario.runId, repeat: pair, seed: runSeed, ...(await prepareSharedMaterial(planningPage, scenario, cli, pricing.rates)) }
            sharedPlans.push(sharedPlanning)
            writeReport()
          } catch (error) {
            const failure = errorText(error)
            const calls = error && typeof error === 'object' && 'plannerCalls' in error && typeof error.plannerCalls === 'number'
              ? error.plannerCalls : 0
            const durationMs = performance.now() - planningStarted
            sharedPlanFailures.push({ caseId: scenario.runId, repeat: pair, seed: runSeed, calls, durationMs, failure })
            const failedModes = cli.comparison === 'ab'
              ? pairedComparisonOrder(benchmarkSeed, scenario.runId, pair, ['dispatch-A', 'dispatch-B'] as const)
              : pairedComparisonOrder(benchmarkSeed, scenario.runId, pair, ['plan-deterministic', 'plan-jev'] as const)
            for (const failedMode of failedModes) {
              const dispatchShape = failedMode === 'dispatch-A' ? 'A' : failedMode === 'dispatch-B' ? 'B' : undefined
              const arm = dispatchShape ? 'plan-jev' : failedMode
              runs.push({
                id: `${scenario.runId}:${failedMode}:${pair}`,
                caseId: scenario.runId,
                baseCaseId: scenario.baseScenarioId,
                variantId: scenario.variantId,
                repeat: pair,
                seed: runSeed,
                arm,
                dispatchShape,
                outcome: 'failed',
                correct: false,
                materialHash: null,
                evidenceIdentity: identityFor(scenario, arm),
                sharedPlanning: { calls, durationMs, costUsd: null, knownCostUsd: 0, failure },
                harnessFailure: `SHARED_PLAN_FAILED: ${failure}`,
              })
            }
            writeReport()
          } finally {
            await planningContext.close()
          }
          if (!sharedPlanning) continue
        }
        const modes = cli.dryRun ? ['sdk-smoke'] as const
          : cli.arm ? [cli.arm] as const
            : cli.comparison === 'ab'
              ? pairedComparisonOrder(benchmarkSeed, scenario.runId, pair, ['dispatch-A', 'dispatch-B'] as const)
              : cli.comparison === 'cd'
              ? pairedComparisonOrder(benchmarkSeed, scenario.runId, pair, ['plan-deterministic', 'plan-jev'])
              : pairedArmOrder(benchmarkSeed, scenario.runId, pair)
        for (const mode of modes) {
          const dispatchShape: DispatchShape | undefined = mode === 'dispatch-A' ? 'A'
            : mode === 'dispatch-B' ? 'B'
              : mode === 'plan-jev' ? cli.dispatchShape ?? 'A' : undefined
          const benchmarkArm = dispatchShape ? 'plan-jev' : mode
          const previousDispatchShape = process.env.JEV_DISPATCH_SHAPE
          if (dispatchShape) process.env.JEV_DISPATCH_SHAPE = dispatchShape
          const browserContext = await browser.newContext({ locale: 'zh-CN', timezoneId: 'Asia/Shanghai', viewport: { width: 1100, height: 1000 } })
          await browserContext.route('**/*', route => route.abort())
          const page = await browserContext.newPage()
          page.setDefaultTimeout(10_000)
          const send = createScenarioDispatch(scenario)
          try {
            await page.setContent(scenario.initialHtml)
            await page.addScriptTag({ content: sdkBundle })
            const run = mode === 'sdk-smoke' ? { ...(await smoke(page, scenario, send)), armValidated: cli.arm ?? 'legacy-sdk' }
              : mode === 'plan-deterministic' ? await deterministicRun(page, scenario, pair, runSeed, sharedPlanning?.material, send)
                : await liveRun(page, scenario, mode === 'shared-agent' ? 'agent' : 'jev', pair, cli, benchmarkId, sharedPlanning?.material, send, dispatchShape)
            const entry: Record<string, unknown> = run
            entry.id ??= `${scenario.runId}:${mode}:${pair}`
            entry.caseId ??= scenario.runId
            entry.baseCaseId ??= scenario.baseScenarioId
            entry.variantId ??= scenario.variantId
            entry.repeat ??= pair
            entry.seed ??= runSeed
            entry.arm ??= benchmarkArm
            if (dispatchShape) entry.dispatchShape = dispatchShape
            entry.materialHash = sharedPlanning?.materialHash ?? materialHashes.get(scenario.runId)
            entry.evidenceIdentity = identityFor(scenario, String(benchmarkArm))
            if (dispatchShape) entry.comparisonIdentity = createHash('sha256').update(JSON.stringify({
              materialHash: entry.materialHash,
              scenario: scenarioRunContent(scenario),
              expectedState: scenario.expectedState,
              seed: runSeed,
              providers,
              models,
              sdkBundleHash: createHash('sha256').update(sdkBundle).digest('hex'),
              serverBuild,
              recoveryPolicy: 'jev-r4-classified-local-recovery',
              confidence: { threshold: .8, margin: .2 },
            })).digest('hex')
            if (sharedPlanning) entry.sharedPlanning = {
              calls: sharedPlanning.calls,
              durationMs: sharedPlanning.durationMs,
              materialHash: sharedPlanning.materialHash,
              costUsd: sharedPlanning.costUsd,
              knownCostUsd: sharedPlanning.knownCostUsd,
              usage: sharedPlanning.usage,
            }
            if ('sessionId' in run) {
              const model = modelSummary(modelLog, run.sessionId, pricing.rates)
              entry.model = model
              entry.correlation = correlateExecution(run.runtime.filter(({ request }) => request.type !== 'page.observe.request').map(({ request, result }) => ({
                requestId: request.requestId, commandType: request.type,
                resultStatus: result?.payload.result.status,
                hasReadback: Boolean(result?.payload.result.observation),
              })), model.correlationEvidence)
            }
            runs.push(entry)
            writeReport()
            console.log(`repeat=${pair} arm=${mode} correct=${run.correct} wallMs=${Math.round(run.wallTimeMs)}`)
            if ('timedOut' in run && run.timedOut) { timedOut = true; break outer }
          } catch (error) {
            runs.push({ id: `${scenario.runId}:${mode}:${pair}`, caseId: scenario.runId, baseCaseId: scenario.baseScenarioId,
              variantId: scenario.variantId, repeat: pair, seed: runSeed,
              arm: benchmarkArm, dispatchShape, materialHash: materialHashes.get(scenario.runId), correct: false, harnessFailure: errorText(error),
              evidenceIdentity: identityFor(scenario, String(benchmarkArm)), oracle: await readOracle(page, scenario).catch(() => null) })
            writeReport()
            process.exitCode = 1
          } finally {
            if (previousDispatchShape === undefined) delete process.env.JEV_DISPATCH_SHAPE
            else process.env.JEV_DISPATCH_SHAPE = previousDispatchShape
            await browserContext.close()
          }
        }
      }
    }
  } catch (error) {
    harnessFailure = errorText(error)
    process.exitCode = 1
  } finally {
    await browser?.close()
    await flushBenchmarkTelemetry()
    writeReport()
    clearTimeout(watchdog)
  }
  console.log(`Report: ${out}\nRaw model log: ${modelLog}`)
  if (timedOut) process.exit(2) // Abort any provider retry still holding sockets after the bounded trial.
  if (runs.some(run => !run.correct)) process.exitCode = 1
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  main().catch(error => { console.error(errorText(error)); process.exitCode = 1 })
