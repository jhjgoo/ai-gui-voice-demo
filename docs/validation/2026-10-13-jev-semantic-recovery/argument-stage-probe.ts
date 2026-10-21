import { readFileSync, appendFileSync, existsSync } from 'node:fs'
import assert from 'node:assert/strict'
import { createJevEvaluator } from '../../../src/server/jev-client.js'

const dir = 'docs/validation/2026-10-13-jev-semantic-recovery'
const out = `${dir}/argument-stage-probe.jsonl`
assert(!existsSync(out))
const original = JSON.parse(readFileSync(`${dir}/declined-arguments.json`, 'utf8'))
const invalid = structuredClone(original)
// All retained arguments are structurally incapable of applying this prepared text to its input.
invalid.questions.arguments.criteria = { a0: JSON.stringify({ type: 'input', target: 'n1', value: 'AX-09' }), decline: original.questions.arguments.criteria.decline }
const evaluate = createJevEvaluator({ model: 'jev-1.13.0' })
for (let repeat = 1; repeat <= 3; repeat++) for (const negative of [false, true]) for (const candidate of [false, true]) {
  const request = structuredClone(negative ? invalid : original)
  if (candidate) request.state.selectedTool = 'execute_action'
  const row: any = { repeat, negative, candidate, request, started: Date.now() }
  try { row.response = await evaluate(request); row.correct = row.response.answers.arguments.choice === (negative ? 'decline' : 'a3') }
  catch (error: any) { row.error = { name: error.name, message: error.message } }
  row.durationMs = Date.now() - row.started
  appendFileSync(out, JSON.stringify(row) + '\n')
  console.log(JSON.stringify({ repeat, negative, candidate, choice: row.response?.answers.arguments.choice, correct: row.correct, error: row.error }))
}
