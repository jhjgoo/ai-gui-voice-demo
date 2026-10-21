import { readFileSync, appendFileSync, existsSync, writeFileSync } from 'node:fs'
import { consumeLocalResult } from '../../../src/server/jev-local-primitives.js'
import { models, providerCapture } from './provider.js'

const dir = 'docs/validation/2026-10-12-jev-local-tools'
const out = `${dir}/fact-results.jsonl`
if (existsSync(out)) throw new Error('Refuse to overwrite evidence')
const cases = JSON.parse(readFileSync(`${dir}/baseline-inputs.json`, 'utf8')).filter((c: any) => c.stage === 'result_check')
writeFileSync(`${dir}/fact-manifest.json`, JSON.stringify({ models, startedAt: new Date().toISOString(), repeats: 3, maxCalls: 54,
  scope: 'Diagnostic upper bound: named observed fact, NOT original task completion. All original state retained; only question changed. No product hardcoding.',
  expected: Object.fromEntries(cases.map((c: any) => [c.id, c.id === 'entry-form-after' ? 'satisfied' : 'unsatisfied'])),
  policy: { positiveMin: .8, negativeMax: .2, calibrated: false } }, null, 2) + '\n')
const capture = providerCapture()
try {
  for (let repeat = 1; repeat <= 3; repeat++) for (let i = 0; i < cases.length; i++) for (let m = 0; m < models.length; m++) {
    const c = cases[i], model = models[(repeat + i + m - 1) % models.length]!
    const request = { state: structuredClone(c.request.state), questions: {
      satisfied: { type: 'noul' as const, instructions: 'Do the current observed page elements include a form named "New record"? Read the element role and name. Only inspect the supplied current elements, not past actions or future possibilities.' },
      unsatisfied: { type: 'noul' as const, instructions: 'Is there no form named "New record" among the current observed page elements? Read the element role and name. Only inspect the supplied current elements, not past actions or future possibilities.' },
    } }
    const expected = c.id === 'entry-form-after' ? 'satisfied' : 'unsatisfied'
    const run = await capture.run(model, request)
    const row: any = { id: c.id, repeat, expected, request, ...run }
    if (run.response) {
      row.result = consumeLocalResult(request, run.response, { model, positiveMin: .8, negativeMax: .2, evidence: 'Diagnostic fact only; does not establish original task completion' })
      row.exactMatch = row.result.status === expected
    }
    appendFileSync(out, JSON.stringify(row) + '\n')
    console.log(JSON.stringify({ id: c.id, repeat, model, result: row.result?.status, error: row.error }))
  }
} finally { capture.restore() }
