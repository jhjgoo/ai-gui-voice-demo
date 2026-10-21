import { readFileSync, appendFileSync, existsSync } from 'node:fs'
import { createJevEvaluator } from '../../../src/server/jev-client.js'
import { localResultRequest, consumeLocalResult } from '../../../src/server/jev-local-primitives.js'
const [input, output] = process.argv.slice(2)
if (!input || !output || existsSync(output)) throw new Error('Provide frozen input and new output')
const cases = JSON.parse(readFileSync(input, 'utf8'))
const evaluate = createJevEvaluator({ model: 'bocha-jev-v1' })
for (let repeat = 1; repeat <= 3; repeat++) for (const c of cases) {
  const request = localResultRequest(structuredClone(c.request.state))
  const row: any = { id: c.id, repeat, request, expected: c.expected, startedAt: new Date().toISOString() }
  const start = performance.now()
  try {
    row.response = await evaluate(request)
    row.result = consumeLocalResult(request, row.response, { model: 'bocha-jev-v1', positiveMin: .8, negativeMax: .2, evidence: 'local-primitives/dev-v4-grid-candidate; not default enabled' })
    row.pass = row.result.status === c.expected
  } catch (e) { row.error = e instanceof Error ? e.name : 'Unknown'; row.pass = false }
  row.durationMs = performance.now() - start
  appendFileSync(output, JSON.stringify(row) + '\n')
  console.log(JSON.stringify({ id: row.id, repeat, result: row.result, pass: row.pass, error: row.error }))
}
