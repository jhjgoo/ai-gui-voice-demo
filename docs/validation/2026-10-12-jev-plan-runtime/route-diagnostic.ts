import { readFileSync, writeFileSync, appendFileSync, existsSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { decideLocalTool } from '../../../src/server/jev-local-dispatch.js'
import { providerCapture } from '../2026-10-12-jev-local-tools/provider.js'
const dir = 'docs/validation/2026-10-12-jev-plan-runtime'
const sha = (x: string) => createHash('sha256').update(x).digest('hex')
const sourcePaths = [`${dir}/paired.jsonl`, `${dir}/route-diagnostic.ts`, 'src/server/jev-local-dispatch.ts', 'src/server/jev-client.ts', 'docs/validation/2026-10-12-jev-local-tools/provider.ts']
const casesPath = `${dir}/route-diagnostic-cases.json`, manifestPath = `${dir}/route-diagnostic-manifest.json`, output = `${dir}/route-diagnostic.jsonl`
if (process.argv.includes('--prepare')) {
  if (existsSync(casesPath)) throw new Error('Refuse overwriting frozen cases')
  const row = readFileSync(`${dir}/paired.jsonl`, 'utf8').trim().split('\n').map(s => JSON.parse(s)).find(r => r.run === 'candidate:delayed-save#2')
  const cases: any[] = []; let observation: any
  for (const item of row.trace) {
    if (item.observation) observation = item.observation
    if (item.metadata?.decisionStage !== 'tool_route' || item.metadata.taskRevision < 2) continue
    const source = item.metadata.taskRevision, original = structuredClone(item.productionRequest)
    const batch = row.plans.find((p: any) => p.version === source).decision.batch
    let expanded: any
    try {
      await decideLocalTool({ batch, taskId: batch.tasks[0].id, snapshot: { observation, factsVersion: 1 }, current: () => ({ observation, factsVersion: 1, batchVersion: batch.version }), expanded: true,
        evaluate: async request => { expanded = structuredClone(request); throw new Error('CAPTURE_ONLY_NO_REMOTE') } })
    } catch (error) { if (!(error instanceof Error) || error.message !== 'CAPTURE_ONLY_NO_REMOTE') throw error }
    if (!expanded || expanded.state.page.nodes.length !== observation.elements.length) throw new Error('Expanded request not built from full original observation')
    const omit = structuredClone(original); delete omit.state.task.value
    const negative = structuredClone(original)
    negative.state.task.intent = "Set the Second record's Reference field to the user's intended replacement text; that replacement text has not been supplied."
    negative.state.page.anchor = negative.state.page.nodes.find((n: any) => n.role === 'input').id
    for (const [variant, request] of Object.entries({ original, omit_null: omit, full_observation: expanded, missing_value_input: negative })) cases.push({ sourceVersion: source, variant, sourceRequestSha256: sha(JSON.stringify(original)), observationId: observation.page.observationId, request })
  }
  if (cases.length !== 8) throw new Error('Expected two requests x four arms')
  writeFileSync(casesPath, JSON.stringify(cases, null, 2) + '\n')
  writeFileSync(manifestPath, JSON.stringify({ frozenAt: new Date().toISOString(), sourceRun: row.run, repeats: 3, calls: 24, model: 'jev-1.13.0', environment: { node: process.version, platform: process.platform, proxy: 'http://127.0.0.1:10808', concurrent: 'Independent process; daily-runtime evaluation may run concurrently. HTTP times retained.' }, scope: 'Diagnostic route choice only; no page actions, no PLAN, no thresholds or production edits. Replayed source v2/v3 requests are identical, so repeats are not independent scenarios.', oracle: { original: 'reproduce observed return_plan; observe variability, not assumed pass/fail', omit_null: 'Only omit null task.value; same request otherwise', full_observation: 'Production projector expanded=true on exact source observation; keep null and full actual observed nodes including First KEEP', missing_value_input: 'Same local observed page, anchor input, explicit unprovided replacement content; return_plan expected, execute_action unsupported' }, sources: Object.fromEntries([...sourcePaths, casesPath].map(f => [f, sha(readFileSync(f, 'utf8'))])) }, null, 2) + '\n')
  console.log('Frozen 8 diagnostic cases; no remote calls')
} else {
  if (!process.argv.includes('--run-frozen')) throw new Error('Use --prepare or --run-frozen')
  if (existsSync(output)) throw new Error('Refuse overwriting raw diagnostic results')
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')), cases = JSON.parse(readFileSync(casesPath, 'utf8'))
  const capture = providerCapture()
  try {
    for (let repeat = 1; repeat <= 3; repeat++) for (const c of repeat % 2 ? cases : [...cases].reverse()) {
      for (const [f, expected] of Object.entries(manifest.sources)) if (sha(readFileSync(f, 'utf8')) !== expected) throw new Error(`Source changed: ${f}`)
      const result = await capture.run('jev-1.13.0', c.request)
      const row = { sourceVersion: c.sourceVersion, variant: c.variant, repeat, requestSha256: sha(JSON.stringify(c.request)), request: c.request, ...result }
      appendFileSync(output, JSON.stringify(row) + '\n')
      console.log(JSON.stringify({ sourceVersion: c.sourceVersion, variant: c.variant, repeat, choice: result.response?.answers.tool?.choice, error: result.error, durationMs: result.durationMs }))
    }
  } finally { capture.restore() }
}
