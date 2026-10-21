import { readFileSync, writeFileSync, appendFileSync, existsSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { createJevEvaluator } from '../../../src/server/jev-client.js'
import { localResultRequest, consumeLocalResult, localComparisonRequest, consumeLocalComparison } from '../../../src/server/jev-local-primitives.js'

const [datasetPath, split, output] = process.argv.slice(2)
if (!datasetPath || !output || existsSync(output) || !['dev', 'heldout'].includes(split!)) throw new Error('Specify dataset, dev/heldout and a new output path')
const source = readFileSync(datasetPath, 'utf8')
const dataset = JSON.parse(source)
const cases = dataset.cases.filter((c: any) => c.split === split)
if (!cases.length) throw new Error('No cases')
writeFileSync(output + '.manifest.json', JSON.stringify({ datasetPath, sha256: createHash('sha256').update(source).digest('hex'), split, repeats: 3, policy: dataset.policyCandidate, model: 'bocha-jev-v1' }, null, 2))
const evaluate = createJevEvaluator({ model: 'bocha-jev-v1' })
const rows: any[] = []
for (let repetition = 0; repetition < 3; repetition++) for (const c of cases) {
  const request = c.primitive === 'noul' ? localResultRequest(c.state) : localComparisonRequest(c.state, c.candidates)
  const row: any = { id: c.id, split, primitive: c.primitive, repetition, request, expected: c.expected, startedAt: new Date().toISOString() }
  const start = performance.now()
  try {
    row.response = await evaluate(request)
    if (c.primitive === 'noul') {
      row.consumed = consumeLocalResult(request, row.response, dataset.policyCandidate)
      row.pass = row.consumed.status === c.expected
    } else {
      row.consumed = consumeLocalComparison(request as any, row.response)
      const scores = Object.fromEntries(row.consumed.map((r: any) => [r.candidate, r.score]))
      row.pass = c.expected.higher ? scores[c.expected.higher]! > scores[c.expected.lower]!
        : c.expected.maxAtMost !== undefined ? Object.values(scores).every((v: any) => v <= c.expected.maxAtMost)
          : Object.values(scores).every((v: any) => v >= c.expected.allAtLeast)
    }
  } catch (error) { row.error = error instanceof Error ? error.name : 'Unknown'; row.pass = false }
  row.durationMs = performance.now() - start
  rows.push(row); appendFileSync(output, JSON.stringify(row) + '\n')
}
const summary = { calls: rows.length, passed: rows.filter(r => r.pass).length,
  failures: rows.filter(r => !r.pass).map(r => ({ id: r.id, repetition: r.repetition, expected: r.expected, actual: r.consumed, error: r.error })),
  scope: 'Frozen primitive input; no PLAN, SDK execution or business acceptance' }
writeFileSync(output + '.summary.json', JSON.stringify(summary, null, 2)); console.log(JSON.stringify(summary))
