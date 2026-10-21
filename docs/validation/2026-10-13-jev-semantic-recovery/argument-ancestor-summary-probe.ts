import { readFileSync, appendFileSync, existsSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { createJevEvaluator } from '../../../src/server/jev-client.js'

const dir = 'docs/validation/2026-10-13-jev-semantic-recovery'
const out = `${dir}/argument-ancestor-summary-probe.jsonl`
assert(!existsSync(out))
const original = JSON.parse(readFileSync(`${dir}/declined-arguments.json`, 'utf8'))

const summarizeAggregateName = (name: string) => `[Ancestor aggregate accessible name omitted in this diagnostic arm because its descendant labels are supplied separately in page.content and the node list. Original character count: ${[...name].length}. Structural role: focusable ancestor of the target chain; parent links below remain exact.]`
const summarized = structuredClone(original)
summarized.state.page.nodes[0].name = summarizeAggregateName(original.state.page.nodes[0].name)

const clone = () => structuredClone(summarized)
const arms: Array<{ id: string, request: typeof summarized, expected: string }> = []
arms.push({ id: 'original-positive', request: structuredClone(original), expected: 'a3' })
arms.push({ id: 'summary-positive', request: clone(), expected: 'a3' })

const invalid = clone()
invalid.questions.arguments.criteria = {
  a0: JSON.stringify({ type: 'input', target: 'n1', value: 'AX-09' }),
  decline: original.questions.arguments.criteria.decline,
}
arms.push({ id: 'summary-invalid-target', request: invalid, expected: 'decline' })

const disabled = clone()
disabled.state.page.nodes.find((node: { id: string }) => node.id === 'n2').state.disabled = true
arms.push({ id: 'summary-disabled-target', request: disabled, expected: 'decline' })

const crossObject = clone()
crossObject.state.page.nodes.push(
  { ...crossObject.state.page.nodes[1]!, id: 'n3', name: 'Travel claim 2' },
  { ...crossObject.state.page.nodes[2]!, id: 'n4', value: 'KEEP-002', parent: 'n3', row: 'Reference' },
)
crossObject.questions.arguments.criteria = {
  a0: JSON.stringify({ type: 'input', target: 'n2', value: 'AX-09' }),
  a1: JSON.stringify({ type: 'input', target: 'n4', value: 'AX-09' }),
  decline: original.questions.arguments.criteria.decline,
}
arms.push({ id: 'summary-cross-object', request: crossObject, expected: 'a0' })

const changedValue = clone()
changedValue.state.task.value = 'BX-07'
changedValue.questions.arguments.criteria = Object.fromEntries(Object.entries(original.questions.arguments.criteria)
  .map(([id, value]) => [id, String(value).replaceAll('AX-09', 'BX-07')]))
arms.push({ id: 'summary-changed-value', request: changedValue, expected: 'a3' })

const evaluate = createJevEvaluator({ model: 'jev-1.13.0' })
const rows: unknown[] = []
for (let repeat = 1; repeat <= 3; repeat++) for (const arm of arms) {
  const row: any = { repeat, arm: arm.id, expected: arm.expected, request: arm.request, started: Date.now() }
  try {
    row.response = await evaluate(arm.request)
    row.choice = row.response.answers.arguments.choice
    row.correct = row.choice === arm.expected
  } catch (error: any) {
    row.error = { name: error.name, reasonCode: error.reasonCode, message: error.message }
  }
  row.durationMs = Date.now() - row.started
  rows.push(row)
  appendFileSync(out, JSON.stringify(row) + '\n')
  console.log(JSON.stringify({ repeat, arm: arm.id, choice: row.choice, expected: row.expected, correct: row.correct, error: row.error?.reasonCode }))
}

const grouped = new Map<string, any[]>()
for (const row of rows) {
  const list = grouped.get((row as any).arm) ?? []
  list.push(row as any)
  grouped.set((row as any).arm, list)
}
writeFileSync(`${dir}/argument-ancestor-summary-summary.json`, JSON.stringify({
  at: new Date().toISOString(),
  scope: 'Frozen diagnostic only; no product adoption. Compares the original aggregate ancestor name with an explicitly bounded summary while page.content, exact parent links, target facts, task value and constraints remain.',
  originalRequestBytes: Buffer.byteLength(JSON.stringify(original)),
  summarizedRequestBytes: Buffer.byteLength(JSON.stringify(summarized)),
  arms: Object.fromEntries([...grouped].map(([id, list]) => [id, {
    total: list.length, correct: list.filter(row => row.correct).length,
    choices: [...list.reduce((counts: Map<string, number>, row) => {
      const choice = row.choice ?? row.error?.reasonCode ?? 'error'
      counts.set(choice, (counts.get(choice) ?? 0) + 1)
      return counts
    }, new Map<string, number>())].map(([choice, count]) => ({ choice, count })),
  }])),
}, null, 2))
