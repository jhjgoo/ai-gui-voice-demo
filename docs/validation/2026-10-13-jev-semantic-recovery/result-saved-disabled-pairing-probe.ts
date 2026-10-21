import { readFileSync, writeFileSync, appendFileSync, existsSync } from 'node:fs'
import assert from 'node:assert/strict'
import { createJevEvaluator } from '../../../src/server/jev-client.js'

const dir = 'docs/validation/2026-10-13-jev-semantic-recovery'
const out = `${dir}/result-saved-disabled-pairing-probe-v2.jsonl`
assert(!existsSync(out), 'Keep all prior attempts')

// Frozen wire: native runtime-candidate-v3-r2 large-save #2, capacity child #12.
const httpRows = readFileSync(`${dir}/runtime-candidate-v3-r2-http.jsonl`, 'utf8').split('\n')
  .filter(Boolean).map(line => JSON.parse(line))
const row = httpRows.find((item: any) => item.kind === 'large-save' && item.repeat === 2 && item.sequence === 12)
const fullRequestRow = httpRows.find((item: any) => item.kind === 'large-save' && item.repeat === 2 && item.sequence === 11)
assert(row?.status === 200 && fullRequestRow?.status === 400)
const compacted = JSON.parse(row.request.state)
assert.equal(compacted.data.unpairedBefore.tables.reduce((sum: number, table: any) => sum + table.rows.length, 0), 5)
assert.equal(compacted.data.unpairedCurrent.tables.reduce((sum: number, table: any) => sum + table.rows.length, 0), 0)
assert(JSON.stringify(compacted.data.unpairedBefore).includes('Save Travel claim 48'))

const decode = (value: any): any => typeof value === 'object' && value !== null && !Array.isArray(value) && Object.hasOwn(value, '$text')
  ? compacted.dictionary[value.$text] : Array.isArray(value) ? value.map(decode)
  : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([key, item]) => [key, decode(item)])) : value
const tableNode = (table: any, rowValues: any[]) => ({ ...decode(table.sharedNodeProperties),
  ...Object.fromEntries(table.columns.slice(2).map((key: string, index: number) => [key, decode(rowValues[index + 2])])) })
const unpairedBefore = compacted.data.unpairedBefore.tables.flatMap((table: any) => table.rows.map((rowValues: any[]) => tableNode(table, rowValues)))

const clone = () => structuredClone(compacted)
const addRemovedEvidence = (state: any, removed: unknown[]) => {
  state.data.removedAfterAction = {
    representation: 'Mechanical instance projection only: these nodes were uniquely present before the action and are not present in the current observation. Removal is an observation fact, not a fulfillment verdict.',
    nodes: removed,
    currentReadback: state.data.readback.content,
  }
}
const candidate = clone()
addRemovedEvidence(candidate, unpairedBefore)

const replaceReadback = (state: any, text: string | null) => {
  state.dictionary = structuredClone(state.dictionary)
  if (text === null) { state.data.readback.content = '' ; return }
  const id = `s${Object.keys(state.dictionary).length}`
  state.dictionary[id] = text
  state.data.readback.content = { $text: id }
}
const withoutSaveText = clone(); replaceReadback(withoutSaveText, null)
const wrongObjectText = clone(); replaceReadback(wrongObjectText, 'Saved Travel claim 47: Reference AX-09')
const failureText = clone(); replaceReadback(failureText, 'Save failed: changes were not persisted. Retry Save to store this record.')
const wrongValueText = clone(); replaceReadback(wrongValueText, 'Saved Travel claim 48: Reference OLD-99')

// For candidates whose readback changes, retain the five mechanically removed before-nodes too.
for (const state of [withoutSaveText, wrongObjectText, failureText, wrongValueText]) addRemovedEvidence(state, unpairedBefore)

const constrainViolation = clone(); addRemovedEvidence(constrainViolation, unpairedBefore)
{
  const table = constrainViolation.data.pairedObservations.shared.tables.find((table: any) => table.columns.includes('valueReadback') && table.rows.some((rowValues: any[]) => JSON.stringify(rowValues).includes('KEEP-001')))
  assert(table, 'protected field must remain in frozen paired evidence')
  table.sharedNodeProperties = { ...decode(table.sharedNodeProperties) }
  table.rows = table.rows.map((rowValues: any[]) => rowValues[4] && Object.hasOwn(rowValues[4], '$text') ? rowValues : rowValues.map((cell, index) => index === 4 && cell?.value === 'KEEP-001' ? { ...cell, value: 'WRONG-001' } : cell))
}

const arms: Array<{ id: string, state: any, satisfied: boolean }> = [
  { id: 'removed-positive', state: candidate, satisfied: true },
  { id: 'removed-save-failed', state: failureText, satisfied: false },
  { id: 'removed-wrong-object', state: wrongObjectText, satisfied: false },
  { id: 'removed-wrong-value', state: wrongValueText, satisfied: false },
  { id: 'removed-no-save-text', state: withoutSaveText, satisfied: false },
  { id: 'removed-protection-violated', state: constrainViolation, satisfied: false },
]

const evaluate = createJevEvaluator({ model: 'jev-1.13.0' })
const rows: any[] = []
for (let repeat = 1; repeat <= 3; repeat++) for (const arm of arms) {
  const request = { state: JSON.stringify(arm.state), questions: fullRequestRow.request.questions }
  const item: any = { repeat, arm: arm.id, expected: arm.satisfied ? 'satisfied' : 'unsatisfied', request, started: Date.now() }
  try {
    const response = await evaluate(request)
    item.response = response
    const yes = response.answers.satisfied.noul, no = response.answers.unsatisfied.noul
    item.probabilities = { satisfied: yes, unsatisfied: no }
    item.result = yes >= .8 && no <= .2 ? 'satisfied' : no >= .8 && yes <= .2 ? 'unsatisfied' : 'unknown'
    item.correct = item.result === item.expected
  } catch (error: any) {
    item.error = { name: error.name, reasonCode: error.reasonCode, message: error.message }
    item.correct = false
  }
  item.durationMs = Date.now() - item.started
  rows.push(item); appendFileSync(out, JSON.stringify(item) + '\n')
  console.log(JSON.stringify({ repeat, arm: arm.id, result: item.result, expected: item.expected, correct: item.correct, error: item.error?.reasonCode }))
}

const group = (id: string) => {
  const list = rows.filter(item => item.arm === id)
  return { total: list.length, correct: list.filter(item => item.correct).length,
    results: Object.entries(list.reduce((counts: Record<string, number>, item) => { counts[item.result ?? 'error'] = (counts[item.result ?? 'error'] ?? 0) + 1; return counts }, {})).map(([result, count]) => ({ result, count })) }
}
writeFileSync(`${dir}/result-saved-disabled-pairing-summary-v2.json`, JSON.stringify({
  at: new Date().toISOString(),
  scope: 'Frozen native JEV diagnostic. Adds only mechanically projected before-only nodes plus current readback; propositions, model, and 0.8/0.2 policy remain unchanged. No product adoption.',
  source: 'runtime-candidate-v3-r2-http.jsonl large-save repeat 2 sequence 12',
  baselineProbabilities: { satisfied: .86, unsatisfied: .21 },
  arms: Object.fromEntries(arms.map(arm => [arm.id, group(arm.id)])),
}, null, 2))
