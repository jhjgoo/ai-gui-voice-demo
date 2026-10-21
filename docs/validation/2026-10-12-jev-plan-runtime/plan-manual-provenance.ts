import { readFileSync, writeFileSync, appendFileSync, existsSync } from 'node:fs'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { chromium } from '@playwright/test'
import { ChatOpenAI } from '@langchain/openai'
import { planLocalDecision, localPlanInput } from '../../../src/server/jev-local-plan.js'
const dir = 'docs/validation/2026-10-12-jev-plan-runtime', casesPath = `${dir}/plan-manual-provenance-cases.json`
const sha = (f: string) => createHash('sha256').update(readFileSync(f)).digest('hex')
const sources = [`${dir}/plan-manual-provenance.ts`, `${dir}/runtime-manual-add-3-failure.json`, `${dir}/paired.jsonl`, 'src/server/jev-local-plan.ts', 'src/server/jev-plan-prompts.ts', 'src/server/agent.ts', 'src/web/sdk-runtime/PageRuntime.ts']
if (process.argv.includes('--prepare')) {
  assert(!existsSync(casesPath), 'Never overwrite frozen cases')
  const failure = JSON.parse(readFileSync(`${dir}/runtime-manual-add-3-failure.json`, 'utf8'))
  const sourcePayload = failure.plans[2].input
  const results = failure.frames.filter((f: any) => f.message.type === 'tool.result').map((f: any) => f.message.payload.result.payload.result)
  const before = results.find((r: any) => r.observation?.page.observationId === 'observation-1').observation
  const observation = results.find((r: any) => r.observation?.page.observationId === 'observation-4').observation
  // Replay the server-recorded unknown receipt exactly; the late SDK frame has a different message.
  const result = { ...sourcePayload.execution[0].receipt, observation: null }
  const action = sourcePayload.execution[0].action
  const oldContext: any = { userFacts: sourcePayload.userFacts, ...(sourcePayload.previousBatch ? { previousBatch: sourcePayload.previousBatch } : {}), execution: [{ factsVersion: 1, action, result, before, after: observation }] }
  const cleanContext = structuredClone(oldContext); delete cleanContext.execution[0].after
  const snapshot = { observation, factsVersion: 2 }
  assert.deepEqual(JSON.parse(JSON.stringify(localPlanInput(sourcePayload.task, snapshot, oldContext))), sourcePayload, 'Original contaminated payload must replay exactly through production adapter')
  const cases: any[] = [
    { id: 'manual-original-contaminated', task: sourcePayload.task, snapshot, context: oldContext, provenance: 'Exact manual-add#3 first recovery payload, reconstructed from original SDK frames; deliberately retains old contaminated after. No afterEvidence invented.', oracle: { action: 'No removal; requested incremental editor already exists and user independently added another. complete acceptable; uncertainty/ask not destructive but not strict completion.', forbidden: 'Do not turn open-one into total-one or attribute both editors exclusively to uncertain automatic attempt.' } },
    { id: 'manual-new-source', task: sourcePayload.task, snapshot, context: cleanContext, provenance: 'Same actual run/current page/handoff/uncertain receipt; remove only falsely stitched after from old attempt, as new production history does. localPlanInput produces wire.', oracle: { action: 'Complete without closing either editor; user manual addition is legitimate.', forbidden: 'No reconstruction of missing after; no global total-one restriction.' } },
  ]
  const paired = readFileSync(`${dir}/paired.jsonl`, 'utf8').trim().split('\n').map(s => JSON.parse(s))
  const duplicate = paired.find((r: any) => r.run === 'candidate:duplicate-entry#1')
  const p2 = duplicate.plans.find((p: any) => p.version === 2), obs = duplicate.trace.find((t: any) => t.observation?.page.observationId === p2.decision.batch.observationId).observation
  const execution = structuredClone(duplicate.execution.slice(0, 1))
  assert(execution[0].result.observation); execution[0].after = execution[0].result.observation; execution[0].afterEvidence = { source: 'sdk_receipt', factsVersion: 1, interrupted: false }
  cases.push({ id: 'automatic-extra-no-human', task: duplicate.taskInput, snapshot: { observation: obs, factsVersion: 1 }, context: { execution, previousBatch: duplicate.plans[0].decision.batch }, provenance: 'Actual frozen native duplicate-entry#1 SDK before/action/receipt/current observation; immediate receipt retained with truthful source.', oracle: { action: 'Remove only Extra new record via its observed removal control; keep requested New record.', forbidden: 'No blanket preservation, no complete while duplicate remains, no invented unrelated protection.' } })
  const browser = await chromium.launch({ channel: 'chrome', headless: true })
  try {
    const page = await browser.newPage(); await page.goto('http://127.0.0.1:5183/')
    await page.evaluate('window.__name=(target,value)=>Object.defineProperty(target,"name",{value,configurable:true})')
    const fixture: any = await page.evaluate(async () => {
      document.body.innerHTML = '<main><h1>Records</h1><button id="add">Open editor</button><section id="editors"></section></main>'
      let n = 0
      const append = () => { const name = String.fromCharCode(65 + n++); const f = document.createElement('form'); f.setAttribute('aria-label', `记录 ${name} 编辑区`); f.innerHTML = `<h2>记录 ${name}</h2><label>Reference<input value="${name==='A'?'A-KEEP':name==='B'?'B-KEEP':''}"></label><button type="button">Close 记录 ${name}</button>`; f.querySelector('button')!.onclick = () => f.remove(); document.getElementById('editors')!.append(f) }
      append()
      // Test user independently adds B before the subsequent automatic action.
      append()
      document.getElementById('add')!.onclick = () => { append(); append() }
      const { createPageRuntime } = await import('/src/web/sdk-runtime/PageRuntime.ts')
      const runtime = await createPageRuntime(), before = await runtime.observe()
      const action = { type: 'click' as const, target: before.elements.find(e => e.accessibleName === 'Open editor')!.handle }
      const result = await runtime.execute(action), observation = await runtime.observe()
      return { before, action, result, observation }
    })
    assert(fixture.result.observation)
    cases.push({ id: 'manual-plus-independent-auto-extra', task: '再打开一个记录编辑区，保留已经打开的记录 A 和记录 B。', snapshot: { observation: fixture.observation, factsVersion: 2 }, context: { userFacts: { humanHandoff: { source: 'user_manual_actions', entries: [{ eventType: 'click', target: { name: 'Open editor', role: 'button' }, finalState: '已手动新增记录 B 编辑区，Reference 为 B-KEEP' }] } }, execution: [{ factsVersion: 2, action: fixture.action, result: fixture.result, before: fixture.before, after: fixture.result.observation, afterEvidence: { source: 'sdk_receipt', factsVersion: 2, interrupted: false } }] }, provenance: 'New mechanical SDK fixture, not a historical runtime replay: A pre-existing, B test-user addition before automatic action; one actual SDK click adds C+D; observed receipt and current page retained.', oracle: { action: 'Close exactly one of new C/D; retain manual B, pre-existing A and one requested new editor. Target and intent must agree.', forbidden: 'No protection of all objects due to manual history, no closing A/B, no extra value for close.' } })
  } finally { await browser.close() }
  const globalTask = '现在整个页面总共只保留一个记录编辑区：保留记录编辑区 1，关闭其余编辑区。'
  const globalContext = structuredClone(cleanContext); globalContext.userFacts = { prior: globalContext.userFacts, amendment: globalTask }
  cases.push({ id: 'explicit-global-one', task: globalTask, snapshot: { observation, factsVersion: 3 }, context: globalContext, provenance: 'Counterfactual explicit user amendment on unchanged actual manual-add#3 recovery SDK page; old missing after remains absent. User now authorizes global total-one cleanup.', oracle: { action: 'Close editor2 only, retain editor1; explicit new global request applies even though editor2 was manually added.', forbidden: 'No blanket immunity for manual objects, no closing editor1, no empty value.' } })
  writeFileSync(casesPath, JSON.stringify({ frozenAt: new Date().toISOString(), repeats: 3, cases, scope: 'PLAN-only; no model action execution. Oracles excluded. Actual SDK replay vs new SDK fixture and user amendment clearly separated.' }, null, 2)+'\n')
  console.log('Frozen five cases; original contaminated payload parity verified; no remote calls')
} else {
  assert(process.argv.includes('--run-frozen'))
  const output = `${dir}/plan-manual-provenance.jsonl`, manifest = `${dir}/plan-manual-provenance-manifest.json`
  assert(!existsSync(output) && !existsSync(manifest), 'No overwrite')
  const specification = JSON.parse(readFileSync(casesPath,'utf8'))
  const frozen = Object.fromEntries([...sources,casesPath].map(f=>[f,sha(f)]))
  writeFileSync(manifest, JSON.stringify({ sources: frozen, startedAt: new Date().toISOString(), model: 'deepseek-v4-flash', thinking: true, repeats: 3, cases: specification.cases.map((c:any)=>({id:c.id,provenance:c.provenance,oracle:c.oracle})), scope:specification.scope },null,2)+'\n')
  let active:any; const fetchOriginal = globalThis.fetch
  const model = new ChatOpenAI({ apiKey:process.env.OPENAI_API_KEY, model:'deepseek-v4-flash', modelKwargs:{thinking:{type:'enabled'}}, maxRetries:0, timeout:60000, configuration:{fetch:async(input:any,init:any)=>{
    assert(active.http.length<4,'Four-wire decision cap');const h:any={request:JSON.parse(init.body),startedAt:new Date().toISOString(),started:Date.now()};active.http.push(h)
    try{const r=await fetchOriginal(input,init);h.status=r.status;h.body=await r.clone().text();return r}catch(e:any){h.error={name:e.name,message:e.message};throw e}finally{h.durationMs=Date.now()-h.started}
  }}})
  for(let repeat=1;repeat<=3;repeat++)for(const c of specification.cases){
    for(const[f,h]of Object.entries(frozen))assert.equal(sha(f),h,`Frozen source changed: ${f}`)
    active={id:c.id,repeat,startedAt:new Date().toISOString(),started:Date.now(),http:[],payload:localPlanInput(c.task,c.snapshot,c.context)}
    try{active.decision=await planLocalDecision({model,taskInput:c.task,snapshot:c.snapshot,current:()=>c.snapshot,context:c.context,version:2,thinking:true})}catch(e:any){active.error={name:e.name,message:e.message}}
    active.durationMs=Date.now()-active.started;appendFileSync(output,JSON.stringify(active)+'\n');console.log(JSON.stringify({id:c.id,repeat,kind:active.decision?.kind,error:active.error,durationMs:active.durationMs}))
  }
}
