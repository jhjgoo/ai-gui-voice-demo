import { readFileSync, writeFileSync, appendFileSync, existsSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { providerCapture } from '../2026-10-12-jev-local-tools/provider.js'
const dir = 'docs/validation/2026-10-12-jev-plan-runtime', output = `${dir}/route-diagnostic-negative-omit.jsonl`
const sha = (s: string) => createHash('sha256').update(s).digest('hex')
if (existsSync(output)) throw new Error('Refuse overwrite')
const sources = [`${dir}/route-diagnostic-cases.json`, `${dir}/route-diagnostic-negative-omit.ts`, 'src/server/jev-client.ts', 'docs/validation/2026-10-12-jev-local-tools/provider.ts']
const cases = JSON.parse(readFileSync(sources[0]!, 'utf8')).filter((c: any) => c.variant === 'missing_value_input').map((c: any) => { const copy = structuredClone(c); delete copy.request.state.task.value; copy.variant = 'missing_value_input_omit_null'; return copy })
const frozen = { startedAt: new Date().toISOString(), purpose: 'Post-primary diagnostic negative control: only omit null from already frozen explicit missing-content input. Original 24 cases unchanged. No actions.', cases, sources: Object.fromEntries(sources.map(f => [f, sha(readFileSync(f, 'utf8'))])), repeats: 3 }
writeFileSync(`${dir}/route-diagnostic-negative-omit-manifest.json`, JSON.stringify(frozen, null, 2) + '\n')
const capture = providerCapture()
try {
  for (let repeat = 1; repeat <= 3; repeat++) for (const c of cases) {
    for (const [f, expected] of Object.entries(frozen.sources)) if (sha(readFileSync(f, 'utf8')) !== expected) throw new Error(`Changed: ${f}`)
    const result = await capture.run('jev-1.13.0', c.request)
    appendFileSync(output, JSON.stringify({ sourceVersion: c.sourceVersion, variant: c.variant, repeat, request: c.request, ...result }) + '\n')
    console.log(JSON.stringify({ sourceVersion: c.sourceVersion, repeat, choice: result.response?.answers.tool?.choice, error: result.error }))
  }
} finally { capture.restore() }
