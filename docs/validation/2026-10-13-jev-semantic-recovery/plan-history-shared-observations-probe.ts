import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'

const dir = 'docs/validation/2026-10-13-jev-semantic-recovery'
const out = `${dir}/plan-history-shared-observations-prefailed.json`
assert(!existsSync(out), 'Keep all prior attempts')

// Frozen diagnostic: the planned "identical business state" assumption was false.
// Keep this failed preflight and its source; do not call a model or overwrite the wire.
const http = readFileSync(`${dir}/runtime-candidate-v3-r1-http.jsonl`, 'utf8').split('\n').filter(Boolean).map(line => JSON.parse(line))
const wire = http.find((item: any) => item.kind === 'large-unsaved' && item.sequence === 30)
assert(wire?.status === 200 && wire.request.model === 'deepseek-v4-flash')
const baseline = JSON.parse(wire.request.messages.find((message: any) => message.role === 'user').content)
assert.equal(baseline.execution.length, 3)

const elementKeys = ['name', 'role', 'inputType', 'row', 'value', 'state', 'actions', 'choices', 'optionFor']
const projectedElement = (element: any) => Object.fromEntries(elementKeys.filter(key => Object.hasOwn(element, key)).map(key => [key, element[key]]))
const pageSignature = (page: any) => JSON.stringify([page.title, page.temporalContext, page.state, page.content, page.validationErrors, page.elements.map(projectedElement)])
const observations: Array<{ id: string, signature: string, page: any, roles: string[] }> = []
const registerObservation = (page: any, role: string) => {
  const signature = pageSignature(page)
  let item = observations.find(existing => existing.signature === signature)
  if (!item) { item = { id: `o${observations.length}`, signature, page: structuredClone(page), roles: [] }; observations.push(item) }
  item.roles.push(role)
  return item.id
}
const identityMap = (page: any) => page.elements.map((element: any, index: number) => ({ identity: `e${index}`, target: element.target, parent: element.parent }))
const compactPage = (page: any, role: string) => ({ observationRef: registerObservation(page, role), identities: identityMap(page) })
const candidate = structuredClone(baseline)
candidate.page = compactPage(baseline.page, 'current')
for (const [index, execution] of baseline.execution.entries()) {
  candidate.execution[index].before = compactPage(execution.before, `execution.${index}.before`)
  candidate.execution[index].after = compactPage(execution.after, `execution.${index}.after`)
}
candidate.observationStates = observations.map(({ id, page }) => ({
  observationId: id, title: page.title, temporalContext: page.temporalContext, state: page.state,
  content: page.content, validationErrors: page.validationErrors,
  elements: page.elements.map(projectedElement),
}))
candidate.representation = 'Expand observationStates[observationRef] and merge each occurrence identities entry by element index. identities.target and identities.parent preserve the exact target and parent strings for that observation. Repeated observationRef means identical business facts only; occurrence identities remain local. Every omitted property is absent, not unknown; empty and null values are retained.'

assert.equal(observations.length, 4)
assert.equal(observations.filter(item => item.roles.length > 1).length, 3)
const candidateBytes = Buffer.byteLength(JSON.stringify(candidate))
const baselineBytes = Buffer.byteLength(JSON.stringify(baseline))
assert(candidateBytes < baselineBytes)
assert(JSON.stringify(candidate).includes('Save failed: changes were not persisted.'))
assert(JSON.stringify(candidate).includes('KEEP-001'))
assert(JSON.stringify(candidate).includes('Saved Travel claim 48: Reference AX-09'))
for (const [page, occurrence] of [
  [baseline.page, candidate.page],
  ...baseline.execution.flatMap((execution: any, index: number) => [
    [execution.before, candidate.execution[index].before],
    [execution.after, candidate.execution[index].after],
  ]),
] as Array<[any, any]>) {
  assert.equal(occurrence.observationRef, observations.find(item => pageSignature(item.page) === pageSignature(page))!.id)
  assert.deepEqual(occurrence.identities, page.elements.map((element: any, index: number) => ({ identity: `e${index}`, target: element.target, parent: element.parent })))
}

const files = ['src/server/jev-local-plan.ts', 'src/server/jev-plan-prompts.ts', `${dir}/plan-history-shared-observations-probe.ts`, `${dir}/runtime-candidate-v3-r1-http.jsonl`]
const hashes = Object.fromEntries(files.map(file => [file, createHash('sha256').update(readFileSync(file)).digest('hex')]))
writeFileSync(out, JSON.stringify({
  at: new Date().toISOString(), hashes,
  source: 'runtime-candidate-v3-r1-http.jsonl large-unsaved sequence 30',
  modelCalls: 0, baselineBytes, candidateBytes,
  sourcePages: 7, uniqueBusinessStates: observations.length, sharedOccurrences: 0,
  result: 'preflight_failed',
  reason: 'The seven source observations form four distinct business states; three adjacent states repeat. Observation-level sharing is therefore insufficient for a lossless history representation and would hide occurrence-local identities.',
  nextCandidate: 'Keep the current page plus per-element structural deltas against each preceding observation, with per-occurrence identity mappings and exact reconstruction.',
  scope: 'Frozen PLAN diagnostic; no SDK execution, no model call, and no product adoption.',
}, null, 2))
console.log(JSON.stringify({ result: 'preflight_failed', sourcePages: 7, uniqueBusinessStates: observations.length, sharedOccurrences: 0 }))
