import { readFileSync, writeFileSync, appendFileSync, existsSync } from 'node:fs'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { ChatOpenAI } from '@langchain/openai'
import { HumanMessage, SystemMessage } from '@langchain/core/messages'
import { localPlanPrompt } from '../../../src/server/jev-plan-prompts.js'
import { localPlanTools, localPlanControlPrompt, acceptLocalPlanDecision } from '../../../src/server/jev-local-plan.js'
import { pageObservationSchema, type PageObservation } from '../../../src/shared/page-protocol.js'

// Frozen PLAN diagnostic for the decision-value pruning candidate
// (openspec/changes/jev-recovery-acceptance/design.md, 决策价值剪枝候选合同).
// Execution history keeps only decision-relevant facts; the current page stays complete.
// No product change and no SDK execution: this arm only measures PLAN behaviour.
const dir = 'docs/validation/2026-10-13-jev-semantic-recovery'
const arm = process.argv.find(value => value.startsWith('--arm='))?.slice(6) ?? 'baseline'
assert(['baseline', 'candidate'].includes(arm))
const out = `${dir}/plan-history-decision-value-${arm}.jsonl`
assert(!existsSync(out), 'Keep all prior attempts')

const rows = readFileSync(`${dir}/runtime-candidate-v3-r1-http.jsonl`, 'utf8').split('\n').filter(Boolean).map(line => JSON.parse(line))
const source = rows.find(row => row.kind === 'large-unsaved' && row.sequence === 30)
assert(source?.status === 200 && source.request.model === 'deepseek-v4-flash')
const baseline = JSON.parse(source.request.messages.find((message: any) => message.role === 'user').content)
assert.equal(baseline.execution.length, 3)

const projectElement = (element: any) => ({
  target: element.target ?? null, parent: element.parent ?? null, name: element.name ?? null,
  role: element.role ?? null, inputType: element.inputType ?? null, row: element.row ?? null,
  value: element.value ?? null, state: element.state ?? null, actions: element.actions ?? null,
  choices: element.choices ?? null, optionFor: element.optionFor ?? null,
})
// Element handles rotate on every SDK observation, so occurrences are paired by
// semantic identity and then by facts; targets stay inside each projection.
const identity = (element: any) => JSON.stringify([
  element.role ?? '', element.name ?? '', element.row ?? '', element.inputType ?? '',
  element.optionFor ?? '', element.choices ?? '',
])
const facts = (element: any) => JSON.stringify([element.value ?? null, element.state ?? null, element.actions ?? null])

const elementDelta = (beforeElements: any[], afterElements: any[]) => {
  const grouped = (elements: any[]) => {
    const buckets = new Map<string, any[]>()
    for (const element of elements) buckets.set(identity(element), [...(buckets.get(identity(element)) ?? []), element])
    return buckets
  }
  const beforeBuckets = grouped(beforeElements)
  const afterBuckets = grouped(afterElements)
  const changed: any[] = [], added: any[] = [], removed: any[] = []
  for (const [key, before] of beforeBuckets) {
    const after = afterBuckets.get(key) ?? []
    const afterCounts = new Map<string, number>()
    for (const element of after) afterCounts.set(facts(element), (afterCounts.get(facts(element)) ?? 0) + 1)
    const beforeResidue = before.filter(element => {
      const count = afterCounts.get(facts(element)) ?? 0
      if (count > 0) { afterCounts.set(facts(element), count - 1); return false }
      return true
    })
    const beforeCounts = new Map<string, number>()
    for (const element of before) beforeCounts.set(facts(element), (beforeCounts.get(facts(element)) ?? 0) + 1)
    const afterResidue = after.filter(element => {
      const count = beforeCounts.get(facts(element)) ?? 0
      if (count > 0) { beforeCounts.set(facts(element), count - 1); return false }
      return true
    })
    const pairs = Math.min(beforeResidue.length, afterResidue.length)
    const usedAfter = new Set<any>()
    for (let index = 0; index < pairs; index++) {
      const beforeElement = beforeResidue[index]!
      const afterElement = afterResidue.find(element => !usedAfter.has(element)) ?? afterResidue[index]!
      usedAfter.add(afterElement)
      changed.push({ before: projectElement(beforeElement), after: projectElement(afterElement) })
    }
    const removedBefore = beforeResidue.slice(pairs)
    const addedAfter = afterResidue.filter(element => !usedAfter.has(element))
    for (const element of removedBefore) removed.push({ before: projectElement(element), after: null })
    for (const element of addedAfter) added.push({ before: null, after: projectElement(element) })
  }
  for (const [key, after] of afterBuckets) {
    if (beforeBuckets.has(key)) continue
    for (const element of after) added.push({ before: null, after: projectElement(element) })
  }
  return { changed, added, removed }
}

const lines = (page: any) => String(page.content ?? '').split('\n')
const multiset = (values: string[]) => values.reduce((map, value) => map.set(value, (map.get(value) ?? 0) + 1), new Map<string, number>())
const lineDelta = (before: string[], after: string[]) => {
  const remaining = multiset(after)
  const removed: string[] = []
  for (const line of before) {
    const count = remaining.get(line) ?? 0
    if (count > 0) remaining.set(line, count - 1)
    else removed.push(line)
  }
  const beforeCounts = multiset(before)
  const added = after.filter(line => {
    const count = beforeCounts.get(line) ?? 0
    if (count > 0) { beforeCounts.set(line, count - 1); return false }
    return true
  })
  return { added, removed }
}

const pruneExecution = (execution: any) => {
  const { changed, added, removed } = elementDelta(execution.before.elements, execution.after.elements)
  const targetHandle = execution.action?.target ?? null
  const beforeTarget = targetHandle ? execution.before.elements.find((element: any) => element.target === targetHandle.elementId) : undefined
  const actionIdentity = beforeTarget ? identity(beforeTarget) : null
  const matchingBefore = actionIdentity ? execution.before.elements.filter((element: any) => identity(element) === actionIdentity) : []
  const matchingAfter = actionIdentity ? execution.after.elements.filter((element: any) => identity(element) === actionIdentity) : []
  const occurrenceIndex = matchingBefore.findIndex((element: any) => element === beforeTarget)
  const afterTarget = actionIdentity ? matchingAfter[occurrenceIndex >= 0 ? occurrenceIndex : 0] : undefined
  return {
    factsVersion: execution.factsVersion,
    action: execution.action,
    receipt: execution.receipt,
    afterEvidence: execution.afterEvidence,
    observation: { before: execution.beforeObservation, after: execution.afterObservation, sameCurrentDocument: execution.sameCurrentDocument },
    actionTarget: {
      handle: targetHandle,
      before: beforeTarget ? projectElement(beforeTarget) : null,
      after: afterTarget ? projectElement(afterTarget) : null,
    },
    elements: { changed, added, removed },
    contentDelta: lineDelta(lines(execution.before), lines(execution.after)),
  }
}

const candidate = {
  task: baseline.task,
  ...(baseline.dispatchFeedback === undefined ? {} : { dispatchFeedback: baseline.dispatchFeedback }),
  ...(baseline.previousBatch === undefined ? {} : { previousBatch: baseline.previousBatch }),
  execution: baseline.execution.map(pruneExecution),
  page: baseline.page,
  representation: 'Execution history is decision-value pruned. Each entry keeps factsVersion, action, receipt, afterEvidence, observation identities, the full before/after projection of the action target (null when absent), mechanical per-element changed/added/removed projections, and line-level contentDelta adds/removals. An after value of null means the element no longer exists; a before value of null means it is new. Element targets rotate between observations, so history targets are never usable on the current page. Full before/after element tables and page text are omitted from history; the current page below is complete. Deltas are evidence, not completion verdicts.',
}

// Independent oracles, all before any model call. Any failure blocks adoption.
const assertions: Record<string, unknown> = {}

// 1. A mutated protected value must surface as a before/after pair.
const mutated = structuredClone(baseline)
const afterProtected = mutated.execution[1].after.elements.find((element: any) => element.value === 'WRONG-001' || element.value === 'KEEP-001')
assert(afterProtected?.value === 'KEEP-001', 'protected element fixture missing')
const beforeProtected = mutated.execution[1].before.elements.find((element: any) => element.value === 'KEEP-001'
  && identity(element) === identity(afterProtected))
assert(beforeProtected, 'paired protected element missing')
afterProtected.value = 'WRONG-001'
const mutatedEntry = pruneExecution(mutated.execution[1]).elements.changed
  .find((entry: any) => entry.before?.value === 'KEEP-001' && entry.after?.value === 'WRONG-001')
const protectionMutation = {
  found: Boolean(mutatedEntry),
  targets: mutatedEntry ? [mutatedEntry.before.target, mutatedEntry.after.target] : null,
  expectedTargets: [beforeProtected.target, afterProtected.target],
}
assertions.protectionMutation = {
  ...protectionMutation,
}
assert.equal(protectionMutation.found, true, 'protection mutation must surface in changed with before/after values')
assert.deepEqual(protectionMutation.targets, protectionMutation.expectedTargets, 'protection mutation must keep its own targets')

// 2. Readback lines must survive as content deltas.
const prunedExecution = baseline.execution.map(pruneExecution)
const failureLine = lines(baseline.execution[2].before).find(line => line.includes('Save failed: changes were not persisted'))
const savedLine = lines(baseline.execution[2].after).find(line => line.includes('Saved Travel claim 48: Reference AX-09'))
assert(failureLine && savedLine, 'readback fixture lines missing')
const readbackLines = {
  failureRemoved: prunedExecution.some((entry: any) => entry.contentDelta.removed.includes(failureLine)),
  savedAdded: prunedExecution.some((entry: any) => entry.contentDelta.added.includes(savedLine)),
}
assertions.readbackLines = { ...readbackLines }
assert.equal(readbackLines.failureRemoved, true, 'failure readback must appear as a removed content line')
assert.equal(readbackLines.savedAdded, true, 'saved readback must appear as an added content line')

// 3. Reconstruction: applying the pruned delta to the before state must reproduce
// the after state, so no disappearance, addition or value change can be dropped.
const reconstruct = (before: any[], delta: ReturnType<typeof elementDelta>) => {
  const occurrences = before.map(projectElement)
  const drop = (predicate: (element: any) => boolean) => {
    const index = occurrences.findIndex(predicate)
    assert(index >= 0, 'reconstruction found no occurrence to drop')
    occurrences.splice(index, 1)
  }
  for (const entry of delta.changed) {
    drop(element => element.target === entry.before.target)
    occurrences.push(entry.after)
  }
  for (const entry of delta.removed) drop(element => element.target === entry.before.target)
  for (const entry of delta.added) occurrences.push(entry.after)
  return occurrences
}
const signature = (elements: any[]) => JSON.stringify(elements.map(element => [identity(element), facts(element)]).sort())
const reconstructionChecks = baseline.execution.map((execution: any) => {
  const delta = elementDelta(execution.before.elements, execution.after.elements)
  const rebuilt = reconstruct(execution.before.elements, delta)
  return {
    before: execution.before.elements.length, after: execution.after.elements.length,
    changed: delta.changed.length, added: delta.added.length, removed: delta.removed.length,
    exact: signature(rebuilt) === signature(execution.after.elements.map(projectElement)),
  }
})
assertions.reconstruction = reconstructionChecks
assert(reconstructionChecks.every((check: any) => check.exact), 'pruned deltas must reconstruct the after state')
assert(reconstructionChecks[2]!.removed > 0, 'the fifth check needs a real disappearance')
assert(prunedExecution[2]!.elements.removed.every((entry: any) => entry.after === null), 'removed elements must keep an explicit null after')

// 4. Unchanged elements must not occupy the pruned history.
const historyJson = JSON.stringify(prunedExecution.map(({ action, actionTarget, elements, ...history }: any) => history))
const before = baseline.execution[0].before.elements
const after = baseline.execution[0].after.elements
const afterCounts = new Map<string, number>()
const staticTargets = new Set(after.map((element: any) => element.target))
for (const element of after) afterCounts.set(`${identity(element)}|${facts(element)}`, (afterCounts.get(`${identity(element)}|${facts(element)}`) ?? 0) + 1)
const matchedStatics = new Map<string, number>()
const staticElements = before.filter((element: any) => {
  if (staticTargets.has(element.target)) return false
  const key = `${identity(element)}|${facts(element)}`
  const used = matchedStatics.get(key) ?? 0
  const available = afterCounts.get(key) ?? 0
  if (used >= available) return false
  matchedStatics.set(key, used + 1)
  return element.target !== baseline.execution[0].action?.target?.elementId
})
assert(staticElements.length > 50, `expected unchanged static elements, got ${staticElements.length}`)
const staticNoise = {
  samples: staticElements.length,
  absentFromPrunedHistory: staticElements.every((element: any) => !historyJson.includes(element.target)),
  presentInBaseline: staticElements.every((element: any) => JSON.stringify(baseline).includes(element.target)),
}
assertions.staticNoise = { ...staticNoise }
assert.equal(staticNoise.absentFromPrunedHistory, true, 'unchanged elements must not enter pruned history')
assert.equal(staticNoise.presentInBaseline, true, 'static elements must exist in baseline for the comparison to mean anything')

// 5. Size and completeness of the current page.
const baselineBytes = Buffer.byteLength(JSON.stringify(baseline))
const candidateBytes = Buffer.byteLength(JSON.stringify(candidate))
assertions.bytes = { baselineBytes, candidateBytes, ratio: candidateBytes / baselineBytes }
assert(candidateBytes < baselineBytes, 'candidate must be strictly smaller than baseline')
assert.equal(JSON.stringify(candidate.page), JSON.stringify(baseline.page), 'the current page must stay complete')
assert.equal(candidate.execution.length, baseline.execution.length, 'every execution must remain present')
assert.deepEqual(candidate.task, baseline.task, 'the original request must be untouched')
assert.equal(candidate.dispatchFeedback, baseline.dispatchFeedback, 'dispatch feedback must be untouched')
assert.equal(candidate.previousBatch, baseline.previousBatch, 'previous batch must be untouched')

const documentId = 'document-2735fe4a-b0d4-4433-bb87-698e7231fe94'
const toObservation = (page: any): PageObservation => pageObservationSchema.parse({
  page: { runtimeId: 'runtime-probe', documentId, observationId: 'observation-7', pageRevision: 7, url: 'http://127.0.0.1:5183/', title: page.title, temporalContext: page.temporalContext },
  state: page.state, content: page.content, validationErrors: page.validationErrors,
  elements: page.elements.map((element: any) => ({
    handle: { documentId, observationId: 'observation-7', pageRevision: 7, elementId: element.target },
    ...(element.parent ? { parentHandle: { documentId, observationId: 'observation-7', pageRevision: 7, elementId: element.parent } } : {}),
    tagName: element.role ?? 'div',
    ...(element.inputType ? { inputType: element.inputType } : {}),
    ...(element.name ? { accessibleName: element.name } : {}),
    ...(element.row ? { rowContext: element.row } : {}),
    ...(element.value === undefined ? {} : { value: element.value }),
    ...(element.state ? { state: element.state } : {}),
    availableActions: element.actions ?? [],
    ...(element.choices ? { choices: element.choices } : {}),
    ...(element.optionFor ? { optionFor: element.optionFor } : {}),
  })),
})

const files = ['src/server/jev-local-plan.ts', 'src/server/jev-plan-prompts.ts', `${dir}/plan-history-decision-value-probe.ts`, `${dir}/runtime-candidate-v3-r1-http.jsonl`]
writeFileSync(`${dir}/plan-history-decision-value-${arm}-manifest.json`, JSON.stringify({
  arm, at: new Date().toISOString(),
  hashes: Object.fromEntries(files.map(file => [file, createHash('sha256').update(readFileSync(file)).digest('hex')])),
  source: 'runtime-candidate-v3-r1-http.jsonl large-unsaved sequence 30',
  model: 'deepseek-v4-flash', thinking: true, repeats: 3, timeoutMs: 60000, maxRetries: 0,
  tools: 'production localPlanTools + localPlanControlPrompt; each output validated by production acceptLocalPlanDecision',
  assertions,
  scope: 'Frozen PLAN diagnostic; no SDK execution and no product adoption.',
}, null, 2))

const selected = arm === 'baseline' ? baseline : candidate
const system = localPlanPrompt + localPlanControlPrompt
  + (arm === 'candidate' ? `\n${candidate.representation}` : '')
const model = new ChatOpenAI({ model: 'deepseek-v4-flash', apiKey: process.env.OPENAI_API_KEY, modelKwargs: { thinking: { type: 'enabled' } }, timeout: 60000, maxRetries: 0 })
for (let repeat = 1; repeat <= 3; repeat++) {
  const active: any = { arm, repeat, started: new Date().toISOString(), startedMs: Date.now() }
  try {
    const response: any = await model.bindTools(localPlanTools as any, { tool_choice: 'auto' }).invoke([
      new SystemMessage(system),
      new HumanMessage(JSON.stringify(selected)),
    ], { metadata: { probe: 'plan-history-decision-value' } })
    active.toolCalls = response.tool_calls ?? []
    active.content = typeof response.content === 'string' ? response.content : JSON.stringify(response.content)
    active.usage = response.usage_metadata ?? null
    const snapshot = { observation: toObservation(baseline.page), factsVersion: 1 }
    try {
      const decision = acceptLocalPlanDecision({ name: active.toolCalls[0]?.name, args: active.toolCalls[0]?.args }, snapshot, snapshot, 1)
      active.decision = decision.kind === 'batch'
        ? { kind: decision.kind, tasks: decision.batch.tasks.map(task => ({ target: task.target, intent: task.intent, value: task.value ?? null, constraints: task.constraints ?? [] })) }
        : { kind: decision.kind, detail: (decision as any).message ?? (decision as any).reason ?? (decision as any).question ?? null }
    } catch (error: any) {
      active.decision = { kind: 'REJECTED', code: error.code ?? error.name, issues: error.issues ?? null, message: error.message }
    }
  } catch (error: any) {
    active.error = { name: error.name, message: error.message, status: error.status ?? null }
  }
  active.durationMs = Date.now() - active.startedMs
  appendFileSync(out, JSON.stringify(active) + '\n')
  console.log(JSON.stringify({ arm, repeat, tool: active.toolCalls?.[0]?.name, decision: active.decision?.kind, error: active.error?.message, durationMs: active.durationMs }))
}
