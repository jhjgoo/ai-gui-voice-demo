import { readFileSync, appendFileSync, existsSync } from 'node:fs'
import { createJevEvaluator } from '../../../src/server/jev-client.js'
import { localResultRequest, consumeLocalResult } from '../../../src/server/jev-local-primitives.js'
const [input, output] = process.argv.slice(2)
if (!input || !output || existsSync(output)) throw new Error('Provide frozen input/new output')
const evaluate = createJevEvaluator({ model: 'bocha-jev-v1' })
for (const c of JSON.parse(readFileSync(input, 'utf8'))) {
  const original = structuredClone(c.request.state)
  if (original.task.constraints?.length) throw new Error('This diagnostic cannot prune comparative task evidence')
  const { anchor, ...page } = original.page
  page.nodes = page.nodes.map(({ actions, choices, ...fact }: any) => fact)
  // Diagnostic projection for these non-comparative cases; never filters by case labels.
  // Keeps every observed node, state, ownership and coverage. Removes action history,
  // capabilities and duplicated readback content together; not a single-field ablation.
  const request = localResultRequest({ task: original.task, page })
  const row: any = { id: c.id, arm: 'current-evidence', request, expected: c.expected, startedAt: new Date().toISOString() }
  const start = performance.now()
  try {
    row.response = await evaluate(request)
    row.result = consumeLocalResult(request, row.response, { model: 'bocha-jev-v1', positiveMin: .8, negativeMax: .2, evidence: 'frozen experimental policy; not enabled by default' })
    row.pass = row.result.status === row.expected
  } catch (e) { row.error = e instanceof Error ? e.name : 'Unknown'; row.pass = false }
  row.durationMs = performance.now() - start
  appendFileSync(output, JSON.stringify(row) + '\n')
  console.log(JSON.stringify({ id: c.id, result: row.result, pass: row.pass, error: row.error }))
}
