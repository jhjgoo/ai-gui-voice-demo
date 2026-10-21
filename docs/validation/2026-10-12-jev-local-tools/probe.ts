import { readFileSync, writeFileSync, appendFileSync, existsSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { localChoice } from '../../../src/server/jev-local-dispatch.js'
import { localResultRequest, consumeLocalResult } from '../../../src/server/jev-local-primitives.js'
import { models, nativeProxy, providerCapture } from './provider.js'

const dir = 'docs/validation/2026-10-12-jev-local-tools'
const routeFile = 'docs/validation/2026-10-10-jev-action-changes/development.json'
const resultFile = 'docs/validation/2026-10-10-jev-result-observables/development.json'
const hash = (s: string | Buffer) => createHash('sha256').update(s).digest('hex')
const routes = JSON.parse(readFileSync(routeFile, 'utf8')).map((c: any) => ({ ...c, stage: 'tool_route' }))
const results = JSON.parse(readFileSync(resultFile, 'utf8')).map((c: any) => {
  const state = structuredClone(c.request.state)
  return { id: c.id, stage: 'result_check', expected: c.expected,
    request: localResultRequest({ ...state, readback: { content: state.page.content, validationErrors: [] } }) }
})
const cases = [...routes, ...results]
assert.equal(routes.length, 10); assert.equal(results.length, 6)
assert.equal(new Set(cases.map(c => `${c.stage}:${c.id}`)).size, 16)
for (const c of results) assert.deepEqual(Object.keys(c.request.questions), ['satisfied', 'unsatisfied'])
assert.equal(localChoice({ type: 'choice', choice: 'a', probabilities: { a: .7, b: .3 } }, .7), 'a')
assert.equal(localChoice({ type: 'choice', choice: 'a', probabilities: { a: .69, b: .31 } }, .7), undefined)
if (process.argv.includes('--dry-run')) {
  console.log(JSON.stringify({ cases: cases.length, providers: models, repeats: 3, logicalCalls: cases.length * models.length * 3, selfCheck: 'passed' }))
} else {
  const output = `${dir}/baseline.jsonl`
  if (existsSync(output)) throw new Error('Refuse to overwrite evidence')
  const files = [routeFile, resultFile, 'src/server/jev-client.ts', 'src/server/jev-local-dispatch.ts', 'src/server/jev-local-primitives.ts', 'src/server/jev-local-plan.ts', `${dir}/provider.ts`, `${dir}/probe.ts`]
  writeFileSync(`${dir}/baseline-manifest.json`, JSON.stringify({ startedAt: new Date().toISOString(), models, nativeProxy,
    sourceHead: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
    sources: Object.fromEntries(files.map(p => [p, hash(readFileSync(p))])),
    scope: 'Historical development input replay; no real PLAN, SDK mutation or business acceptance',
    routeMin: .7, margin: .2, resultPolicy: { positiveMin: .8, negativeMax: .2, calibrated: false },
    repeats: 3, maxLogicalCalls: 144, timeoutMs: 15000, retries: 'only existing Bocha 429 retry; every HTTP captured',
    cases: cases.map(c => ({ id: c.id, stage: c.stage, expected: c.expected, hash: hash(JSON.stringify(c.request)) })),
  }, null, 2) + '\n')
  writeFileSync(`${dir}/baseline-inputs.json`, JSON.stringify(cases, null, 2) + '\n')
  const capture = providerCapture()
  const unavailable = new Set<string>()
  try {
    for (let repeat = 1; repeat <= 3; repeat++) for (let i = 0; i < cases.length; i++) {
      const c = cases[i]
      for (let m = 0; m < models.length; m++) {
        const model = models[(i + repeat + m - 1) % models.length]!
        if (unavailable.has(model)) continue
        const run = await capture.run(model, c.request)
        const row: any = { id: c.id, stage: c.stage, repeat, expected: c.expected, request: c.request, ...run }
        if (run.response) {
          if (c.stage === 'tool_route') {
            row.selected = run.response.answers.tool?.choice
            row.adopted = localChoice(run.response.answers.tool!, .7) ?? null
            row.historicalExpectedMatch = c.expected.includes(row.adopted)
          } else {
            row.result = consumeLocalResult(c.request, run.response, { model, positiveMin: .8, negativeMax: .2, evidence: 'Fixed diagnostic policy, not calibrated/default' })
            row.exactMatch = row.result.status === c.expected
          }
          for (const call of run.calls as any[]) if (call.request) {
            const { model: sentModel, ...sent } = call.request
            assert.equal(sentModel, model); assert.deepEqual(sent, c.request)
          }
        } else if ((run.calls as any[]).some(x => [401, 402, 403, 451].includes(x.status))) unavailable.add(model)
        appendFileSync(output, JSON.stringify(row) + '\n')
        console.log(JSON.stringify({ model, id: c.id, stage: c.stage, repeat, adopted: row.adopted, result: row.result?.status, error: row.error }))
      }
    }
  } finally { capture.restore() }
}
