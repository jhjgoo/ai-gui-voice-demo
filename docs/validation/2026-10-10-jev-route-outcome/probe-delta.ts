import { readFileSync, appendFileSync, existsSync } from 'node:fs'
import { createJevEvaluator, type JevRequest } from '../../../src/server/jev-client.js'
import { localChoice } from '../../../src/server/jev-local-dispatch.js'

const [input, output] = process.argv.slice(2)
if (!input || !output || existsSync(output)) throw new Error('Provide frozen input and new output')
const cases = JSON.parse(readFileSync(input, 'utf8'))
const evaluate = createJevEvaluator({ model: 'bocha-jev-v1' })
for (const arm of ['text-delta', 'receipt-no-effect']) for (const c of cases) {
  const request: JevRequest = structuredClone(c.request)
  const state = request.state as any
  if (arm === 'no-examples') request.questions.tool!.criteria!.execute_action =
    'Perform a remaining interaction to change the page toward the requested outcome. The intended target and any required content are available. If the requested state is already visible, its fulfillment needs verification instead of another interaction.'
  if (arm === 'no-anchor') delete state.page.anchor
  if (arm === 'no-receipt') delete state.recentResult
  if (arm === 'receipt-no-effect' && state.recentResult?.outcome) delete state.recentResult.outcome.effect
  if (arm === 'text-delta' && typeof state.recentResult?.outcome?.beforeContent === 'string') {
    const before = state.recentResult.outcome.beforeContent.split('\n')
    const after = state.page.content.split('\n')
    state.page.textChanges = { added: after.filter((line: string) => !before.includes(line)), removed: before.filter((line: string) => !after.includes(line)) }
  }
  const row: any = { id: c.id, arm, request, expected: c.expected, startedAt: new Date().toISOString() }
  const start = performance.now()
  try {
    row.response = await evaluate(request)
    row.choice = localChoice(row.response.answers.tool)
    row.pass = row.choice === c.expected
  } catch (e) { row.error = e instanceof Error ? e.name : 'Unknown'; row.pass = false }
  row.durationMs = performance.now() - start
  appendFileSync(output, JSON.stringify(row) + '\n')
  console.log(JSON.stringify({ id: row.id, arm, choice: row.choice, pass: row.pass, error: row.error }))
}
