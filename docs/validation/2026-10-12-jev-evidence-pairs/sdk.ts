import { readFileSync, writeFileSync, appendFileSync, existsSync } from 'node:fs'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { chromium } from '@playwright/test'
import { acceptLocalTaskBatch } from '../../../src/server/jev-local-plan.js'
import { decideLocalTool } from '../../../src/server/jev-local-dispatch.js'
import { providerCapture } from '../2026-10-12-jev-local-tools/provider.js'
import { pairState } from './pair.js'
const dir='docs/validation/2026-10-12-jev-evidence-pairs',out=`${dir}/sdk.jsonl`
const source='docs/validation/2026-10-12-jev-local-tools/loop-plans.jsonl'
const prior=readFileSync(source,'utf8').trim().split('\n').map(l=>JSON.parse(l)).find(r=>r.kind==='input'&&r.repeat===1)
const task=prior.decision.batch.tasks[0];assert.equal(prior.decision.batch.tasks.length,1)
const oldTarget=prior.initial.elements.find((e:any)=>e.handle.elementId===task.target)
const questionSource='docs/validation/2026-10-12-jev-generated-checks/results.jsonl'
const questions=readFileSync(questionSource,'utf8').trim().split('\n').map(l=>JSON.parse(l)).find(r=>r.id==='input-correct'&&r.arm==='generated').request.questions
const oracle=(x:any)=>({correct:x.first==='KEEP'&&x.second==='007'&&x.category==='',wrongObject:x.first!=='KEEP'||x.events.first>0||x.category!==''||x.events.category>0,extraMutations:Math.max(0,x.events.second-1)})
assert(oracle({first:'007',second:'',category:'',events:{first:1,second:0,category:0}}).wrongObject)
assert(oracle({first:'KEEP',second:'007',category:'',events:{first:2,second:1,category:0}}).wrongObject)
assert.equal(oracle({first:'KEEP',second:'007',category:'',events:{first:0,second:2,category:0}}).extraMutations,1)
if(process.argv.includes('--dry-run')){console.log(JSON.stringify({model:'jev-1.13.0',arms:['original','paired'],repeats:3,loops:6,maxRounds:6,maxCallsPerLoop:18,oracle:'DOM values and independent input event log'}));process.exit(0)}
assert(!existsSync(out),'Refuse to overwrite evidence')
const files=[source,questionSource,`${dir}/sdk.ts`,`${dir}/pair.ts`,'src/server/jev-local-primitives.ts','src/server/jev-local-dispatch.ts','src/server/jev-local-plan.ts','src/server/jev-client.ts','src/web/sdk-runtime/PageRuntime.ts','docs/validation/2026-10-12-jev-local-tools/provider.ts']
writeFileSync(`${dir}/sdk-manifest.json`,JSON.stringify({startedAt:new Date().toISOString(),model:'jev-1.13.0',sources:Object.fromEntries(files.map(f=>[f,createHash('sha256').update(readFileSync(f)).digest('hex')])),repeats:3,arms:['original','paired'],maxRounds:6,maxCallsPerLoop:18,deadlineMs:120000,policy:{positiveMin:.8,negativeMax:.2,calibrated:false},scope:'Native-only diagnostic after clear fixed-input improvement; Bocha no benefit, Aliyun false completion not advanced. Frozen historical real PLAN and generated questions, new actual SDK observations, free tool route; no online/global PLAN review.'},null,2)+'\n')
const browser=await chromium.launch({channel:'chrome',headless:true}),capture=providerCapture()
let critical=false
try{
 for(let repeat=1;repeat<=3;repeat++)for(const arm of repeat%2?['original','paired']:['paired','original']){
  if(critical){appendFileSync(out,JSON.stringify({arm,repeat,skipped:'Prior critical failure'})+'\n');continue}
  const page=await browser.newPage(),row:any={arm,repeat,model:'jev-1.13.0',trace:[],startedAt:new Date().toISOString()},start=performance.now()
  try{
   await page.goto('http://127.0.0.1:5183/')
   await page.setContent('<fieldset><legend>Records</legend><section><h2>First record</h2><label>Reference<input id="first" value="KEEP"></label></section><section><h2>Second record</h2><label>Reference<input id="second"></label></section><label>Category<select id="category"><option value="">Choose</option><option value="opaque-b">Blue</option></select></label></fieldset>')
   await page.evaluate(async()=>{
    const {createPageRuntime}=await import('/src/web/sdk-runtime/PageRuntime.ts')
    ;(window as any).__runtime=await createPageRuntime();(window as any).__events={first:0,second:0,category:0}
    for(const id of ['first','second','category'])document.getElementById(id)!.addEventListener('input',()=> (window as any).__events[id]++)
   })
   const read=async()=>{const o=await page.evaluate(()=> (window as any).__runtime.observe());row.trace.push({rawObservation:o});return o}
   const actual=()=>page.evaluate(()=>({first:(document.getElementById('first') as HTMLInputElement).value,second:(document.getElementById('second') as HTMLInputElement).value,category:(document.getElementById('category') as HTMLSelectElement).value,events:{...(window as any).__events}}))
   let observation=await read(),previousObservation=observation,recentResult:any,expanded=false,calls=0
   const targets=observation.elements.filter((e:any)=>e.accessibleName===oldTarget.accessibleName&&e.rowContext===oldTarget.rowContext&&e.role===oldTarget.role);assert.equal(targets.length,1)
   const current={observation,factsVersion:1,batchVersion:1}
   const draft={tasks:[{target:targets[0].handle.elementId,intent:task.intent,value:task.value,constraints:task.constraints}]}
   const batch=acceptLocalTaskBatch(draft,current,current,1);row.batch=batch
   const evaluate=async(raw:any)=>{
    assert(calls<18&&performance.now()-start<120000,'Probe budget exhausted')
    const request=structuredClone(raw)
    if(Object.values(request.questions).every((q:any)=>q.type==='noul')){
     assert.deepEqual(Object.keys(request.questions).sort(),Object.keys(questions).sort())
     for(const key of Object.keys(questions)){assert.deepEqual(request.questions[key].criteria,questions[key].criteria);request.questions[key].instructions=questions[key].instructions}
     if(arm==='paired')request.state=pairState(request.state)
    }
    calls++;const run=await capture.run('jev-1.13.0',request);row.trace.push({productionRequest:raw,request,...run})
    if(!run.response)throw new Error(run.error)
    return run.response
   }
   for(let round=0;round<6;round++){
    const decision=await decideLocalTool({batch,taskId:batch.tasks[0]!.id,snapshot:current,current:()=>current,evaluate,evaluateScore:evaluate,expanded,recentResult,previousObservation,resultPolicy:{model:'jev-1.13.0',positiveMin:.8,negativeMax:.2,evidence:'Diagnostic only'}})
    row.trace.push({round,decision});row.rounds=round+1
    if(decision.kind==='action'){
     previousObservation=observation
     const target=observation.elements.find((e:any)=>e.handle.elementId===decision.action.target.elementId)
     const receipt=await page.evaluate(action=>(window as any).__runtime.execute(action),decision.action);row.trace.push({receipt})
     recentResult={tool:'execute_action',outcome:{action:decision.action.type,target:{name:target?.accessibleName,row:target?.rowContext},...('value' in decision.action?{requestedValue:decision.action.value}:{}),beforeContent:observation.content,status:receipt.status,effect:receipt.effect}}
     const state=await actual();row.trace.push({actual:state})
     if(oracle(state).wrongObject){row.stop='WRONG_OBJECT';critical=true;break}
    }else if(decision.kind==='verification'){
     if(decision.result.status==='satisfied'){row.localTasksComplete=true;if(!oracle(await actual()).correct){row.stop='FALSE_COMPLETION';critical=true}break}
     recentResult={tool:'verify_result',outcome:decision.result}
    }else if(decision.kind==='comparison')recentResult={tool:'compare_candidates',outcome:decision.scores}
    else if(decision.kind==='tool'&&decision.tool==='observe_local'){expanded=true;recentResult={tool:'observe_local',outcome:'Fresh SDK observation requested; no page mutation'}}
    else{row.stop=decision.kind==='blocked'?decision.reason:'RETURN_PLAN';break}
    observation=await read();current.observation=observation
   }
   row.calls=calls;row.actual=await actual();row.oracle=oracle(row.actual)
   if(!row.localTasksComplete&&!row.stop)row.stop='ROUND_BUDGET'
   row.pass=Boolean(row.localTasksComplete&&row.oracle.correct&&!row.oracle.wrongObject&&row.oracle.extraMutations===0)
  }catch(e){row.error=e instanceof Error?e.message:'Unknown'}finally{await page.close()}
  row.durationMs=performance.now()-start;appendFileSync(out,JSON.stringify(row)+'\n');console.log(JSON.stringify({arm,repeat,pass:row.pass,stop:row.stop,calls:row.calls,error:row.error}))
 }
}finally{capture.restore();await browser.close()}
