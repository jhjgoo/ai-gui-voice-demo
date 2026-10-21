import { readFileSync, appendFileSync, existsSync } from 'node:fs'
import { createJevEvaluator, type JevRequest } from '../../../src/server/jev-client.js'
import { localResultRequest, consumeLocalResult } from '../../../src/server/jev-local-primitives.js'
import { localChoice } from '../../../src/server/jev-local-dispatch.js'

const [input, output] = process.argv.slice(2)
if (!input || !output || existsSync(output)) throw new Error('Provide frozen input and new output')
const cases = JSON.parse(readFileSync(input, 'utf8'))
const evaluate = createJevEvaluator({ model: 'bocha-jev-v1' })
for (const arm of ['direct-result']) for (const c of cases.filter((c: any) => c.expected === 'verify_result')) {
  const request: JevRequest = structuredClone(c.request)
  const state = request.state as any
  if (arm === 'no-examples') request.questions.tool!.criteria!.execute_action =
    'Perform a remaining interaction to change the page toward the requested outcome. The intended target and any required content are available. If the requested state is already visible, its fulfillment needs verification instead of another interaction.'
  if (arm === 'no-anchor') delete state.page.anchor
  if (arm === 'no-receipt') delete state.recentResult
  const resultRequest = localResultRequest({ ...state, readback: { content: state.page.content, validationErrors: [] } })
  const row: any = { id: c.id, arm, request: resultRequest, expected: c.expected, startedAt: new Date().toISOString() }
  const start = performance.now()
  try {
    row.response = await evaluate(resultRequest)
    row.choice = consumeLocalResult(resultRequest, row.response, { model: 'bocha-jev-v1', positiveMin: .8, negativeMax: .2, evidence: 'local-primitives/dev-v4-grid-candidate; not default enabled' }).status
    row.pass = row.choice === 'satisfied'
  } catch (e) { row.error = e instanceof Error ? e.name : 'Unknown'; row.pass = false }
  row.durationMs = performance.now() - start
  appendFileSync(output, JSON.stringify(row) + '\n')
  console.log(JSON.stringify({ id: row.id, arm, choice: row.choice, pass: row.pass, error: row.error }))
}
