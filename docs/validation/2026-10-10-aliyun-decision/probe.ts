import { readFileSync, appendFileSync, existsSync } from 'node:fs'
import { createJevEvaluator } from '../../../src/server/jev-client.js'
import { localChoice } from '../../../src/server/jev-local-dispatch.js'
const dir = 'docs/validation/2026-10-10-aliyun-decision'
const output = `${dir}/live.jsonl`
if (existsSync(output)) throw new Error('Refuse to overwrite evidence')
const original = globalThis.fetch
let wire: unknown
// Capture response body only, never authentication headers.
globalThis.fetch = async (...args) => { const response = await original(...args); wire = { status: response.status, body: await response.clone().json().catch(() => null) }; return response }
const evaluate = createJevEvaluator({ model: 'decision-model-preview' })
const cases = JSON.parse(readFileSync('docs/validation/2026-10-10-jev-action-changes/development.json', 'utf8'))
for (let repeat = 1; repeat <= 3; repeat++) for (const c of cases) {
  wire = undefined
  const start = performance.now()
  const row: any = { id: c.id, repeat, request: c.request, expected: c.expected, startedAt: new Date().toISOString() }
  try { row.response = await evaluate(c.request); row.adopted = localChoice(row.response.answers.tool!, .7) ?? null; row.expectedRouteMatch = c.expected.includes(row.adopted) }
  catch(e) { row.error = e instanceof Error ? e.message : 'Provider error' }
  row.wire = wire; row.durationMs = performance.now() - start
  appendFileSync(output, JSON.stringify(row) + '\n')
  console.log(JSON.stringify({ id: c.id, repeat, answer: row.response?.answers.tool, adopted: row.adopted, error: row.error }))
  if(row.error) throw new Error('Stop on provider failure; evidence retained')
}
for (const c of [
  { id:'noul', request:{state:'Reference is 007',questions:{matches:{type:'noul' as const,instructions:'Does Reference equal 007?'}}}},
  { id:'score', request:{state:'The Reference and Category fields have both been filled.',questions:{coverage:{type:'score' as const,instructions:'How many of these two fields are filled?',criteria:['Neither field','One field','Both fields']}}}},
]) {
 const start=performance.now(); const row:any={id:c.id,request:c.request,startedAt:new Date().toISOString()}
 try{row.response=await evaluate(c.request)}catch(e){row.error=e instanceof Error?e.message:'Provider error'}
 row.wire=wire;row.durationMs=performance.now()-start;appendFileSync(output,JSON.stringify(row)+'\n');console.log(JSON.stringify(row))
}
