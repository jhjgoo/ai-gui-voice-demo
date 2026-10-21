import { readFileSync, writeFileSync, appendFileSync, existsSync } from 'node:fs'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { ChatOpenAI } from '@langchain/openai'
import { HumanMessage, SystemMessage } from '@langchain/core/messages'
import { localPlanPrompt } from '../../../src/server/jev-plan-prompts.js'

const dir = 'docs/validation/2026-10-13-jev-semantic-recovery'
const arm = process.argv.find(value => value.startsWith('--arm='))?.slice(6) ?? 'baseline'
assert(['baseline', 'candidate'].includes(arm))
const out = `${dir}/plan-history-element-delta-${arm}.jsonl`
assert(!existsSync(out), 'Keep all prior attempts')

const rows = readFileSync(`${dir}/runtime-candidate-v3-r1-http.jsonl`, 'utf8').split('\n').filter(Boolean).map(line => JSON.parse(line))
const source = rows.find(row => row.kind === 'large-unsaved' && row.sequence === 30)
assert(source?.status === 200 && source.request.model === 'deepseek-v4-flash')
const baseline = JSON.parse(source.request.messages.find((message: any) => message.role === 'user').content)
assert.equal(baseline.execution.length, 3)

const identity = (element: any) => JSON.stringify([
  element.role ?? element.tagName ?? '', element.name ?? '', element.row ?? '', element.inputType ?? '',
  element.parent ?? '', element.optionFor ?? '', element.choices ?? '',
])
const facts = (element: any) => JSON.stringify([
  element.value ?? null, element.state ?? null, element.actions ?? null,
])
const projectElement = (element: any) => ({
  target: element.target, parent: element.parent, name: element.name, role: element.role, inputType: element.inputType,
  row: element.row, value: element.value, state: element.state, actions: element.actions, choices: element.choices, optionFor: element.optionFor,
})
const compactState = (page: any) => ({
  title: page.title, temporalContext: page.temporalContext, state: page.state, content: page.content,
  validationErrors: page.validationErrors, elements: page.elements.map(projectElement),
})
const deltaFrom = (page: any, previous: any) => {
  type Bucket = { elements: any[] }
  const before = new Map<string, Bucket>()
  for (const element of previous.elements) {
    const key = identity(element)
    const bucket = before.get(key) ?? { elements: [] }
    bucket.elements.push(element)
    before.set(key, bucket)
  }
  const current = new Map<string, Bucket>()
  for (const element of page.elements) {
    const key = identity(element)
    const bucket = current.get(key) ?? { elements: [] }
    bucket.elements.push(element)
    current.set(key, bucket)
  }
  const added: any[] = [], removed: any[] = [], changed: any[] = []
  for (const [key, bucket] of current) {
    if (!before.has(key)) { added.push(...bucket.elements.map(projectElement)); continue }
    if (bucket.elements.length === before.get(key)!.elements.length) {
      const ordered = [...bucket.elements].sort((a, b) => facts(a).localeCompare(facts(b)))
      const old = [...before.get(key)!.elements].sort((a, b) => facts(a).localeCompare(facts(b)))
      if (ordered.some((element, index) => facts(element) !== facts(old[index]))) changed.push(projectElement(ordered[index]!))
    } else {
      // A cardinality change is explicit; do not guess which occurrence is missing.
      changed.push(...bucket.elements.map(projectElement), ...before.get(key)!.elements.map(projectElement))
    }
  }
  for (const [key, bucket] of before) if (!current.has(key)) removed.push(...bucket.elements.map(projectElement))
  return { observationId: page.observationId ?? `o${page.elements.length}`, delta: { added, removed, changed } }
}

const occurrencePages = [
  baseline.execution[0].before,
  baseline.execution[0].after,
  baseline.execution[1].before,
  baseline.execution[1].after,
  baseline.execution[2].before,
  baseline.execution[2].after,
  baseline.page,
]
const states = new Map<string, any>()
for (const page of occurrencePages) states.set(JSON.stringify(compactState(page)), structuredClone(page))
const stateId = (page: any) => {
  const id = `s${[...states.keys()].findIndex(key => key === JSON.stringify(compactState(page)))}`
  assert(id !== 's-1', 'state registration mismatch')
  return id
}
for (const page of occurrencePages) stateId(page)

const candidate = structuredClone(baseline)
candidate.observationStates = [...states.values()].map((page, index) => ({ observationId: `s${index}`, ...compactState(page) }))
candidate.representation = 'observationStates contains exact business-state projections. Each occurrence references one state and retains every element target/parent in occurrence order. beforeDelta/afterDelta are mechanical element deltas against the preceding observation in the same chain; added/removed/changed preserve all projected fields. They are facts, not completion verdicts.'
candidate.page = { observationRef: stateId(baseline.page), identities: baseline.page.elements.map(projectElement) }
const preceding = [baseline.execution[0].before, baseline.execution[0].after, baseline.execution[1].before, baseline.execution[1].after, baseline.execution[2].before]
for (const [index, execution] of baseline.execution.entries()) {
  candidate.execution[index].before = {
    observationRef: stateId(execution.before), identities: execution.before.elements.map(projectElement),
    ...(index === 0 ? {} : { deltaFrom: stateId(preceding[index - 1]!) }),
  }
  candidate.execution[index].after = {
    observationRef: stateId(execution.after), identities: execution.after.elements.map(projectElement),
    ...deltaFrom(execution.after, execution.before),
  }
}

// Exact reconstruction oracle: every occurrence, action, receipt and failure remains recoverable.
const reconstruct = (occurrence: any) => {
  const state = candidate.observationStates.find((item: any) => item.observationId === occurrence.observationRef)
  assert(state)
  assert.deepEqual(occurrence.identities, state.elements)
  return state
}
for (const page of [baseline.page, ...baseline.execution.flatMap(execution => [execution.before, execution.after])]) {
  assert(stateId(page))
}
for (const execution of candidate.execution) { reconstruct(execution.before); reconstruct(execution.after) }
assert(JSON.stringify(candidate).includes('Save failed: changes were not persisted.'))
assert(JSON.stringify(candidate).includes('KEEP-001'))
assert(JSON.stringify(candidate).includes('Saved Travel claim 48: Reference AX-09'))
assert(candidate.execution.some((execution: any) => execution.action.type === 'input' && execution.action.value === 'AX-09'))

const selected = arm === 'baseline' ? baseline : candidate
const baselineBytes = Buffer.byteLength(JSON.stringify(baseline))
const candidateBytes = Buffer.byteLength(JSON.stringify(candidate))
const byteRatio = candidateBytes / baselineBytes
const files = ['src/server/jev-local-plan.ts', 'src/server/jev-plan-prompts.ts', `${dir}/plan-history-element-delta-probe.ts`, `${dir}/runtime-candidate-v3-r1-http.jsonl`]
writeFileSync(`${dir}/plan-history-element-delta-${arm}-manifest.json`, JSON.stringify({
  arm, at: new Date().toISOString(),
  hashes: Object.fromEntries(files.map(file => [file, createHash('sha256').update(readFileSync(file)).digest('hex')])),
  source: 'runtime-candidate-v3-r1-http.jsonl large-unsaved sequence 30',
  model: 'deepseek-v4-flash', thinking: true, repeats: 3, timeoutMs: 60000, maxRetries: 0,
  baselineBytes, candidateBytes, byteRatio,
  sourcePages: 7, distinctBusinessStates: candidate.observationStates.length,
  scope: 'Frozen PLAN diagnostic; no SDK execution and no product adoption.',
}, null, 2))

let active: any
const model = new ChatOpenAI({ model: 'deepseek-v4-flash', apiKey: process.env.OPENAI_API_KEY, modelKwargs: { thinking: { type: 'enabled' } }, timeout: 60000, maxRetries: 0 })
for (let repeat = 1; repeat <= 3; repeat++) {
  active = { arm, repeat, started: Date.now(), http: [] }
  try {
    const response: any = await model.bindTools([
      { type: 'function', function: { name: 'fill_plan', description: 'Return the next local PLAN tasks.', parameters: { type: 'object', properties: { tasks: { type: 'array', items: { type: 'object', properties: { target: { type: 'string' }, intent: { type: 'string' }, value: { type: 'string' }, constraints: { type: 'array', items: { type: 'string' } } }, required: ['target', 'intent'] } } }, required: ['tasks'] } } },
      { type: 'function', function: { name: 'finish_task', description: 'End when evidenced.', parameters: { type: 'object', properties: { kind: { type: 'string' }, message: { type: 'string' } }, required: ['kind', 'message'] } } },
    ], { tool_choice: 'auto' }).invoke([
      new SystemMessage(localPlanPrompt + (arm === 'candidate' ? '\nThe user message uses observationStates plus occurrence identities and mechanical beforeDelta/afterDelta. Expand the referenced state before choosing a target; never use a stale target from history. Deltas are evidence, not completion verdicts.' : '')),
      new HumanMessage(JSON.stringify(selected)),
    ], { metadata: { probe: 'plan-history-element-delta' } })
    active.response = { toolCalls: response.tool_calls, content: response.content }
  } catch (error: any) {
    active.error = { name: error.name, message: error.message }
  }
  active.durationMs = Date.now() - active.started
  appendFileSync(out, JSON.stringify(active) + '\n')
  console.log(JSON.stringify({ arm, repeat, tool: active.response?.toolCalls?.[0]?.name, error: active.error?.message, durationMs: active.durationMs }))
}
