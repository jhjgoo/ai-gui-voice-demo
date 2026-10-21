/** Isolated PLAN evaluation: real production tool schemas, no browser or tool execution. */
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
import { acceptLocalTaskBatch, acceptLocalPlanDecision, localPlanInput, localPlanTool, localPlanTools, localPlanControlPrompt, localPlanRepairPrompt } from '../src/server/jev-local-plan.js'
import { pageObservationSchema, type PageObservation } from '../src/shared/page-protocol.js'
import { ChatOpenAI } from '@langchain/openai'
import { HumanMessage, SystemMessage } from '@langchain/core/messages'
import { planTool, planPatchTool } from '../src/server/jev-fill-controller.js'
import { applyTaskPatch, taskPatchSchema, validateTaskMaterial, TaskMaterialValidationError, type TaskMaterialIssue } from '../src/server/task-material.js'

type LocalExpected = { target: string; value?: string }
type EvalCase = { expectedExit?: 'batch' | 'ask_user' | 'complete' | 'waiting_user'; observation?: PageObservation; localExpected?: LocalExpected[]; id: string; stage: string; materialFixture?: string; payload: Record<string, unknown>; expected?: string[]; checks?: { requiredValues?: string[]; counts?: Partial<Record<'goals' | 'values' | 'gaps', number>>; goalValues?: Record<string, string[]>; valueGroups?: string[][]; forbiddenValues?: string[]; absentGapIds?: string[]; allowedCompletions?: string[]; valueBounds?: Array<{ goalId?: string; source?: string; min?: number; max?: number; integer?: boolean; maxLength?: number }> } }
type ToolCall = { name: string; args: unknown }
export function planEvaluationPrompt(prompts: { initial: string; patch: string; repairSuffix?: string }, stage: string): string {
  return (stage === 'patch' ? prompts.patch : prompts.initial)
    + (stage === 'repair' && prompts.repairSuffix ? '\n\n' + prompts.repairSuffix : '')
}
export function checkPlanOutput(row: EvalCase, calls: ToolCall[], fixtures: Record<string, unknown>) {
  try {
    const name = row.stage === 'patch' ? 'fill_plan_patch' : 'fill_plan'
    if (calls.length !== 1 || calls[0]!.name !== name) throw new Error(`Expected exactly one ${name}`)
    const args = calls[0]!.args
    let material
    if (row.stage === 'patch') {
      const previous = validateTaskMaterial(structuredClone(fixtures[row.materialFixture!]))
      const result = applyTaskPatch(previous, taskPatchSchema.parse(args))
      if (result.kind === 'stale') throw new Error('PLAN_PATCH_STALE')
      material = result.material
    } else material = validateTaskMaterial(args)
    // Only explicit independently-authored expectations are checked. Passing these is not a full semantic verdict.
    const semanticFailures: string[] = []
    for (const key of ['goals', 'values', 'gaps'] as const)
      if (row.checks?.counts?.[key] !== undefined && material[key].length !== row.checks.counts[key]) semanticFailures.push(`count:${key}`)
    for (const text of row.checks?.requiredValues ?? [])
      if (!material.values.some(value => value.value === text && material.goals.some(goal =>
        goal.valueRefs.includes(value.id) && goal.fieldIntents?.some(intent => intent.valueRef === value.id))))
        semanticFailures.push(`requiredValue:${text}`)
    const matchedGoals = new Set<string>()
    for (const [index, expected] of (row.checks?.valueGroups ?? []).entries()) {
      const matches = material.goals.filter(goal => expected.every(text => material.values.some(value =>
        value.value === text && goal.valueRefs.includes(value.id)
        && goal.fieldIntents?.some(intent => intent.valueRef === value.id))))
      if (matches.length !== 1 || matchedGoals.has(matches[0]!.id)) semanticFailures.push(`valueGroup:${index}`)
      else matchedGoals.add(matches[0]!.id)
    }
    for (const [goalId, expected] of Object.entries(row.checks?.goalValues ?? {})) {
      const goal = material.goals.find(goal => goal.id === goalId)
      const actual = material.values.filter(value => goal?.valueRefs.includes(value.id)).map(value => value.value)
      if (expected.length !== actual.length || expected.some(value => !actual.includes(value))) semanticFailures.push(`goalValues:${goalId}`)
    }
    for (const value of row.checks?.forbiddenValues ?? [])
      if (material.values.some(actual => actual.value === value)) semanticFailures.push(`forbiddenValue:${value}`)
    for (const gapId of row.checks?.absentGapIds ?? [])
      if (material.gaps.some(gap => gap.id === gapId)) semanticFailures.push(`unresolvedGap:${gapId}`)
    if (row.checks?.allowedCompletions) for (const goal of material.goals)
      if (!row.checks.allowedCompletions.includes(goal.completion ?? '')) semanticFailures.push(`completion:${goal.id}`)
    for (const [index, bound] of (row.checks?.valueBounds ?? []).entries()) {
      const values = material.values.filter(value => (!bound.source || value.source === bound.source)
        && (!bound.goalId || material.goals.some(goal => goal.id === bound.goalId && goal.valueRefs.includes(value.id))))
      const numeric = bound.min !== undefined || bound.max !== undefined || bound.integer
      if (!values.length || values.some(({ value }) => numeric
        && (!/^-?(?:\d+|\d*\.\d+)(?:[eE][+-]?\d+)?$/.test(value) || !Number.isFinite(Number(value))
          || bound.min !== undefined && Number(value) < bound.min
          || bound.max !== undefined && Number(value) > bound.max
          || bound.integer && !Number.isInteger(Number(value)))
        || bound.maxLength !== undefined && [...value].length > bound.maxLength)) semanticFailures.push(`valueBounds:${index}`)
    }
    return { structuralValid: true, semanticVerdict: semanticFailures.length ? 'fail' as const : 'pending' as const, semanticFailures, material }
  } catch (error) {
    const issues: TaskMaterialIssue[] = error instanceof TaskMaterialValidationError ? error.issues
      : [{ code: 'INVALID_OUTPUT', path: 'tool_calls', message: error instanceof Error ? error.message : 'Invalid output' }]
    return { structuralValid: false, semanticVerdict: 'pending' as const, issues }
  }
}

export function checkLocalPlanOutput(observation: PageObservation, calls: ToolCall[], expected: LocalExpected[] = []) {
  try {
    if (calls.length !== 1 || calls[0]!.name !== 'fill_plan') throw new Error('Expected exactly one fill_plan')
    const snapshot = { observation, factsVersion: 1 }
    const batch = acceptLocalTaskBatch(calls[0]!.args, snapshot, snapshot, 1)
    const semanticFailures = expected.flatMap(item => batch.tasks.some(task => task.target === item.target && task.value === item.value)
      ? [] : [`targetValue:${item.target}`])
    return { structuralValid: true, semanticVerdict: semanticFailures.length ? 'fail' as const : 'pending' as const, semanticFailures, batch }
  } catch (error) {
    return { structuralValid: false, semanticVerdict: 'pending' as const,
      issues: [{ code: 'INVALID_LOCAL_PLAN', path: 'tool_calls', message: error instanceof Error ? error.message : 'Invalid output' }] }
  }
}

export function checkLocalPlanDecision(observation: PageObservation, calls: ToolCall[], expectedExit: NonNullable<EvalCase['expectedExit']>, expected: LocalExpected[] = []) {
  try {
    if (calls.length !== 1) throw new Error('Expected exactly one control exit')
    const snapshot = { observation, factsVersion: 1 }
    const decision = acceptLocalPlanDecision(calls[0]!, snapshot, snapshot, 1)
    const semanticFailures = decision.kind !== expectedExit ? [`controlExit:${expectedExit}`] : []
    if (decision.kind === 'batch') semanticFailures.push(...(checkLocalPlanOutput(observation, calls, expected).semanticFailures ?? []))
    return { structuralValid: true, semanticVerdict: semanticFailures.length ? 'fail' as const : 'pending' as const, semanticFailures, decision }
  } catch (error) {
    return { structuralValid: false, semanticVerdict: 'pending' as const,
      issues: [{ code: 'INVALID_LOCAL_DECISION', path: 'tool_calls', message: error instanceof Error ? error.message : 'Invalid output' }] }
  }
}

async function main() {
  const args = process.argv.slice(2)
  const option = (name: string, fallback: string) => args.includes(name) ? args[args.indexOf(name) + 1] ?? fallback : fallback
  const candidateKey = option('--candidate-key', 'candidate')
  const datasetPath = resolve(option('--dataset', 'testing/requirements/2026-09-21-jev-mode/2026-09-28-jev-plan-eval.json'))
  const data = JSON.parse(readFileSync(datasetPath, 'utf8'))
  const localTasks = data.format === 'local-tasks-v1'
  const controlExits = localTasks && data.controlExits === true
  if (!data[candidateKey]) throw new Error('Unknown candidate key')
  const selected = option('--cases', '').split(',').filter(Boolean)
  const cases: EvalCase[] = data.cases.filter((c: EvalCase) => !selected.length || selected.includes(c.id))
  const repeats = Number(option('--repeats', '3'))
  const armFilter = option('--arm', '')
  if (armFilter && !['candidate', 'baseline'].includes(armFilter)) throw new Error('Invalid arm')
  if (!Number.isInteger(repeats) || repeats < 1 || !cases.length) throw new Error('Invalid repeats or cases')
  if (localTasks) for (const row of cases) {
    const observation = pageObservationSchema.safeParse(row.observation)
    if (!observation.success) throw new Error(`${row.id}: invalid local-plan observation`)
    if (typeof row.payload.task !== 'string' || !row.payload.task.trim()) throw new Error(`${row.id}: missing original task`)
    if (row.stage === 'repair' && (!Object.hasOwn(row.payload, 'invalidDraft') || !Array.isArray(row.payload.validationIssues) || !row.payload.validationIssues.length)) throw new Error(`${row.id}: missing repair evidence`)
    row.observation = observation.data
  }
  for (const material of Object.values(data.fixtures)) validateTaskMaterial(material)
  const schedule = Array.from({ length: repeats }, (_, repetition) => cases.flatMap((row, index) =>
      ((repetition + index) % 2 ? ['candidate', 'baseline'] : ['baseline', 'candidate']).filter(arm => !armFilter || arm === armFilter).map(arm => ({ row, arm, repetition })))).flat()
  if (!args.includes('--live')) { console.log(JSON.stringify({ mode: 'dry-run', cases: cases.length, requests: schedule.length, semanticReview: 'required' })); return }
  if (!process.env.OPENAI_API_KEY) throw new Error('OPENAI_API_KEY is required')
  const out = resolve(option('--out', '.logs/jev-plan-evaluation.jsonl'))
  if (existsSync(out)) throw new Error('Output exists; use a new --out path to preserve all attempts')
  mkdirSync(dirname(out), { recursive: true })
  const modelName = option('--model', 'deepseek-v4-flash')
  const thinking = args.includes('--thinking')
  const model = new ChatOpenAI({ apiKey: process.env.OPENAI_API_KEY, model: modelName,
    modelKwargs: { thinking: { type: thinking ? 'enabled' : 'disabled' } }, maxRetries: 0 })
  const hash = (value: string | Buffer) => createHash('sha256').update(value).digest('hex')
  writeFileSync(out + '.manifest.json', JSON.stringify({ datasetSha256: hash(readFileSync(datasetPath)), model: modelName, thinking, toolChoicePolicy: thinking ? 'auto' : controlExits ? 'required' : 'named', controlExits,
    format: localTasks ? 'local-tasks-v1' : 'task-material',
    controllerSha256: hash(readFileSync('src/server/jev-fill-controller.ts')), schemaSha256: hash(readFileSync(localTasks ? 'src/server/jev-local-plan.ts' : 'src/server/task-material.ts')),
    prompts: data.baseline, candidateKey, candidate: data[candidateKey], requests: schedule.length, startedAt: new Date().toISOString(), maxRetries: 0,
    scope: 'offline PLAN only; no browser, Gate, or JEV requests; manual semantic scoring required' }, null, 2))
  const results: Record<string, unknown>[] = []
  let cursor = 0
  let stoppedFor: number | null = null
  // Four independent model requests at a time; all attempts are retained, no hidden provider retries.
  await Promise.all(Array.from({ length: Math.min(4, schedule.length) }, async () => {
    while (cursor < schedule.length && stoppedFor === null) {
      const { row, arm, repetition } = schedule[cursor++]!
      const patch = row.stage === 'patch'
      const selectedTool = localTasks ? localPlanTool : patch ? planPatchTool : planTool
      const prompts = data[arm === 'candidate' ? candidateKey : 'baseline']
      const prompt = localTasks
        ? prompts.initial + (controlExits ? localPlanControlPrompt : '') + (row.stage === 'repair' ? localPlanRepairPrompt : '')
        : planEvaluationPrompt(prompts, row.stage)
      const payload: Record<string, unknown> = localTasks && row.observation
        ? localPlanInput(String(row.payload.task), { observation: row.observation, factsVersion: 1 }, row.payload.context as Parameters<typeof localPlanInput>[2])
        : structuredClone(row.payload)
      if (localTasks && row.stage === 'repair') {
        payload.invalidDraft = structuredClone(row.payload.invalidDraft)
        payload.validationIssues = structuredClone(row.payload.validationIssues)
      }
      if (row.materialFixture) payload.material = structuredClone(data.fixtures[row.materialFixture])
      const startedAt = new Date().toISOString()
      const start = performance.now()
      let result: Record<string, unknown>
      try {
        const response = await model.bindTools(controlExits ? localPlanTools : [selectedTool], { tool_choice: thinking ? 'auto' : controlExits ? 'required' : selectedTool.name }).invoke([
          new SystemMessage(prompt), new HumanMessage(JSON.stringify(payload)),
        ], { signal: AbortSignal.timeout(90_000) })
        result = { caseId: row.id, stage: row.stage, arm, repetition, startedAt,
          durationMs: performance.now() - start, promptSha256: hash(prompt), input: payload,
          output: response.tool_calls ?? [], usage: response.usage_metadata ?? null,
          responseMetadata: response.response_metadata,
          ...(localTasks && row.observation ? controlExits ? checkLocalPlanDecision(row.observation, response.tool_calls ?? [], row.expectedExit ?? 'batch', row.localExpected) : checkLocalPlanOutput(row.observation, response.tool_calls ?? [], row.localExpected) : checkPlanOutput(row, response.tool_calls ?? [], data.fixtures)) }
      } catch (error) {
        const failure = error as { status?: unknown; code?: unknown } | null
        const providerStatus = typeof failure?.status === 'number' ? failure.status : null
        if (providerStatus !== null && [401, 402, 403].includes(providerStatus)) stoppedFor = providerStatus
        result = { caseId: row.id, stage: row.stage, arm, repetition, startedAt, durationMs: performance.now() - start,
          providerFailure: error instanceof Error ? error.name : 'UnknownError', providerStatus,
          providerCode: typeof failure?.code === 'string' ? failure.code : null,
          semanticVerdict: 'pending', structuralValid: null }
      }
      appendFileSync(out, JSON.stringify(result) + '\n')
      results.push(result)
      console.log(JSON.stringify({ completed: results.length, total: schedule.length, case: row.id, arm, structuralValid: result.structuralValid }))
    }
  }))
  writeFileSync(out + '.execution.json', JSON.stringify({ planned: schedule.length, attempted: results.length, stoppedFor,
    notSent: schedule.slice(cursor).map(({ row, arm, repetition }) => ({ caseId: row.id, arm, repetition })),
    finishedAt: new Date().toISOString() }, null, 2))
  if (stoppedFor !== null) process.exitCode = 1
  const summary = ['baseline', 'candidate'].map(arm => {
    const rows = results.filter(row => row.arm === arm)
    return { arm, attempts: rows.length, structuralValid: rows.filter(row => row.structuralValid === true).length,
      providerFailures: rows.filter(row => row.providerFailure).length, semanticVerdict: 'pending',
      inputTokens: rows.reduce((sum, row) => sum + Number((row.usage as { input_tokens?: number } | undefined)?.input_tokens ?? 0), 0),
      outputTokens: rows.reduce((sum, row) => sum + Number((row.usage as { output_tokens?: number } | undefined)?.output_tokens ?? 0), 0),
      missingUsage: rows.filter(row => !row.usage).length }
  })
  writeFileSync(out + '.summary.json', JSON.stringify(summary, null, 2))
  console.log(JSON.stringify(summary))
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => { console.error(error instanceof Error ? error.message : 'Evaluation failed'); process.exitCode = 1 })
}
