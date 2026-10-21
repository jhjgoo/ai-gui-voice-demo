import {readFileSync,appendFileSync,existsSync,writeFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {chromium} from '@playwright/test'
import {ChatOpenAI} from '@langchain/openai'
import {planLocalDecision,localPlanInput} from '../../../src/server/jev-local-plan.js'
const dir='docs/validation/2026-10-12-jev-result-plan-fix',out=`${dir}/fresh-plan.jsonl`
assert(!existsSync(out));assert(!existsSync(`${dir}/fresh-plan-manifest.json`))
const cases=JSON.parse(readFileSync(`${dir}/plan-fresh-cases.json`,'utf8'))
const sha=(f:string)=>createHash('sha256').update(readFileSync(f)).digest('hex')
const files=['src/server/jev-local-plan.ts','src/server/jev-plan-prompts.ts','src/web/sdk-runtime/PageRuntime.ts','src/web/sdk-runtime/DomObservation.ts',`${dir}/plan-fresh-cases.json`,`${dir}/oracles.md`,`${dir}/fresh-plan.ts`]
const manifest={startedAt:new Date().toISOString(),model:'deepseek-v4-flash',modelKwargs:{thinking:{type:'enabled'}},thinking:true,repeats:3,maxLogicalCalls:18,maxCallsWithSchemaRepair:36,scope:'6 independently predesigned natural requests, fresh real SDK initial observations, enabled model thinking and product thinking=true. No execution or integrated recovery.',sources:Object.fromEntries(files.map(f=>[f,sha(f)])),sourceSnapshots:Object.fromEntries(files.filter(f=>f.endsWith('.ts')).map(f=>[f,readFileSync(f,'utf8')]))}
writeFileSync(`${dir}/fresh-plan-manifest.json`,JSON.stringify(manifest,null,2)+'\n')
const model=new ChatOpenAI({apiKey:process.env.OPENAI_API_KEY,model:'deepseek-v4-flash',modelKwargs:{thinking:{type:'enabled'}},maxRetries:0,timeout:60000})
const browser=await chromium.launch({channel:'chrome',headless:true})
try{for(let repeat=1;repeat<=3;repeat++)for(const c of cases){
 const row:any={id:c.id,repeat,expected:c.expected,requestText:c.request,necessaryTasks:c.necessaryTasks,allowedConstraints:c.allowedConstraints,forbiddenTasks:c.forbiddenTasks,outputs:[]},page=await browser.newPage(),start=performance.now()
 try{
  await page.route('http://127.0.0.1:5184/plan-fixture',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><html><body></body></html>'}))
  await page.goto('http://127.0.0.1:5184/plan-fixture');await page.setContent(c.html)
  const prepared=await page.evaluate(async()=>{
   const{createPageRuntime}=await import('/src/web/sdk-runtime/PageRuntime.ts'),runtime:any=await createPageRuntime(),observation=await runtime.observe()
   const mapping=[...document.querySelectorAll('[id]')].map(el=>{const records=runtime.controller.indexedElements.filter((x:any)=>x.element===el),handles=records.length===1?[...runtime.indexByElementId].filter((x:any)=>x[1]===records[0].snapshot.index):[];return{selector:'#'+el.id,elementId:handles.length===1?handles[0][0]:undefined,matchedDomReferences:records.length,matchedHandles:handles.length}})
   return{observation,mapping}
  })
  row.observation=prepared.observation;row.selectorMapping=prepared.mapping
  for(const t of c.necessaryTasks)assert(prepared.mapping.some((m:any)=>m.selector===t.targetSelector&&m.matchedDomReferences===1&&m.matchedHandles===1),'Necessary target not observed uniquely')
  for(const f of['src/server/jev-local-plan.ts','src/server/jev-plan-prompts.ts'])assert.equal(sha(f),manifest.sources[f],`Frozen PLAN source changed: ${f}`)
  const snapshot={observation:prepared.observation,factsVersion:1};row.payload=localPlanInput(c.request,snapshot)
  assert.deepEqual(Object.keys(row.payload).sort(),['page','task'])
  row.decision=await planLocalDecision({model,taskInput:c.request,snapshot,current:()=>snapshot,version:1,thinking:true,invokeOptions:{callbacks:[{handleLLMEnd(o:unknown){row.outputs.push(o)}}]}})
  row.kindPass=row.decision.kind===c.expected
 }catch(e){row.error=e instanceof Error?e.message:'Unknown'}finally{await page.close()}
 row.durationMs=performance.now()-start;appendFileSync(out,JSON.stringify(row)+'\n');console.log(JSON.stringify({id:row.id,repeat,kind:row.decision?.kind,kindPass:row.kindPass,calls:row.outputs.length,error:row.error}))
}}finally{await browser.close()}
