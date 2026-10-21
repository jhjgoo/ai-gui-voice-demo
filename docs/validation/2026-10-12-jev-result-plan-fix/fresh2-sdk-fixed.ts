import {readFileSync,writeFileSync,appendFileSync,existsSync} from 'node:fs'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {chromium} from '@playwright/test'
import {decideLocalTool} from '../../../src/server/jev-local-dispatch.js'
import {localResultRequest,projectLocalResultEvidence,consumeLocalResult} from '../../../src/server/jev-local-primitives.js'
import {providerCapture} from '../2026-10-12-jev-local-tools/provider.js'
const dir='docs/validation/2026-10-12-jev-result-plan-fix',output=`${dir}/fresh2-sdk-fixed.jsonl`,prepared=`${dir}/fresh2-sdk-fixed-observations.json`
const sha=(file:string)=>createHash('sha256').update(readFileSync(file)).digest('hex')
const clean=(x:any)=>JSON.parse(JSON.stringify(x))
const sources=[`${dir}/candidate-final.json`,'src/server/jev-local-primitives.ts','src/server/jev-local-dispatch.ts','src/server/jev-client.ts','src/server/page-action-index.ts','src/web/sdk-runtime/PageRuntime.ts','src/web/sdk-runtime/DomObservation.ts','docs/validation/2026-10-12-jev-local-tools/provider.ts',`${dir}/fresh2-sdk-fixed.ts`,`${dir}/fresh2-cases.json`,`${dir}/fresh2-oracles.md`]
const policy={model:'jev-1.13.0',positiveMin:.8,negativeMax:.2,evidence:'Unchanged experimental result thresholds; no calibration claim.'}
function inverse(projected:any){
 const {observationsByInstance,unpairedBefore,unpairedCurrent,page,before,...rest}=projected
 const prior:any[]=[],now:any[]=[]
 const strip=(x:any)=>{const{valueReadback,...node}=x;return valueReadback.status==='observed'?{...node,value:valueReadback.value}:node}
 for(const p of observationsByInstance){prior[p.beforeIndex]=strip(p.before);now[p.currentIndex]=strip(p.current)}
 for(const p of unpairedBefore)prior[p.index]=strip(p.node)
 for(const p of unpairedCurrent)now[p.index]=strip(p.node)
 return{...rest,page:{...page,nodes:now},...(before?{before:{...before,nodes:prior}}:{})}
}
if(process.argv.includes('--prepare')){
 assert(!existsSync(prepared));assert(!existsSync(`${dir}/fresh2-sdk-fixed-manifest.json`))
 writeFileSync(`${dir}/fresh2-sdk-fixed-manifest.json`,JSON.stringify({startedAt:new Date().toISOString(),repeats:3,maxPaidCalls:12,policy,scope:'4 previously exposed HTML cases re-observed after SDK valueFor fix, fixed inputs repeated 3 times. Regression, not new holdout. Forced verify_result route only constructs production request; no PLAN/choice evaluation or action-success claim.',sources:Object.fromEntries(sources.map(f=>[f,sha(f)])),sourceSnapshots:Object.fromEntries(sources.filter(f=>f.endsWith('.ts')).map(f=>[f,readFileSync(f,'utf8')]))},null,2))
 const cases=JSON.parse(readFileSync(`${dir}/fresh2-cases.json`,'utf8')),results:any[]=[]
 const browser=await chromium.launch({channel:'chrome',headless:true})
 try{for(const c of cases){
  const row:any={id:c.id,expected:c.expected,expectedConditions:c.expectedConditions,task:c.task,oracle:c.oracle}
  const page=await browser.newPage()
  try{
   await page.route('http://127.0.0.1:5184/fixture',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><html><body></body></html>'}))
   await page.goto('http://127.0.0.1:5184/fixture');await page.setContent(c.beforeHtml??c.html)
   const first=await page.evaluate(async()=>{const{createPageRuntime}=await import('/src/web/sdk-runtime/PageRuntime.ts');(window as any).__freshRuntime=await createPageRuntime();return(window as any).__freshRuntime.observe()})
   if(c.beforeHtml){row.beforeObservation=first;row.transition=c.observationContinuity.transition
    await page.evaluate(transitions=>{for(const tr of transitions){const es=document.querySelectorAll(tr.selector);if(es.length!==1)throw Error('Nonunique transition');(es[0]as any)[tr.property]=tr.value;for(const name of tr.events)es[0]!.dispatchEvent(new Event(name,{bubbles:true}))}},c.observationContinuity.transition)
    row.observation=await page.evaluate(()=>(window as any).__freshRuntime.observe())
    assert.equal(row.beforeObservation.page.runtimeId,row.observation.page.runtimeId);assert.equal(row.beforeObservation.page.documentId,row.observation.page.documentId)
   }else row.observation=first
   row.targetMapping=await page.evaluate(selector=>{
    const es=document.querySelectorAll(selector);if(es.length!==1)throw Error('Nonunique target selector')
    const runtime=(window as any).__freshRuntime,records=runtime.controller.indexedElements.filter((x:any)=>x.element===es[0]);if(records.length!==1)throw Error('SDK did not uniquely observe target DOM reference')
    const index=records[0].snapshot.index,handles=[...runtime.indexByElementId].filter((entry:any)=>entry[1]===index);if(handles.length!==1)throw Error('SDK index did not map uniquely to handle')
    return{selector,method:'Exact DOM reference in controller.indexedElements -> snapshot.index -> indexByElementId',index,elementId:handles[0][0],tagName:es[0]!.tagName,hasNativeValue:'value'in es[0]!,nativeValue:'value'in es[0]!?(es[0]as any).value:undefined}
   },c.task.targetSelector)
   const target=row.observation.elements.find((e:any)=>e.handle.elementId===row.targetMapping.elementId);assert(target)
   if(c.beforeHtml){const protectedNow=row.observation.elements.find((e:any)=>e.control?.value==='CAL-L'||e.value==='CAL-L');assert(protectedNow?.instanceId);assert(row.beforeObservation.elements.some((e:any)=>e.instanceId===protectedNow.instanceId&&e.handle.documentId===protectedNow.handle.documentId));row.continuity={runtime:true,document:true,protectedInstanceId:protectedNow.instanceId}}
   row.targetReadback={sdkValue:target.control?.value??target.value,nativeValue:row.targetMapping.nativeValue,role:target.role}
   const task={id:'1:0',target:target.handle.elementId,intent:c.task.intent,...(Object.hasOwn(c.task,'value')?{value:c.task.value}:{}),...(c.task.constraints?{constraints:c.task.constraints}:{}),anchor:target.handle,anchorInstanceId:target.instanceId}
   const snapshot={observation:row.observation,factsVersion:1},batch:any={format:'local-tasks-v1',version:1,factsVersion:1,observationId:row.observation.page.observationId,tasks:[task],provenance:{kind:'planner-output',factsVersion:1,observationId:row.observation.page.observationId}}
   let productRequest:any
   const stop=new Error('RESULT_REQUEST_CAPTURED')
   try{await decideLocalTool({batch,taskId:task.id,snapshot,current:()=>({...snapshot,batchVersion:1}),expanded:true,previousObservation:row.beforeObservation,resultPolicy:policy,evaluate:async(request,_signal,metadata)=>{
    if(metadata?.decisionStage==='tool_route')return{model:'test-route-only',answers:{tool:{type:'choice',choice:'verify_result',probabilities:Object.fromEntries(Object.keys(request.questions.tool!.criteria!).map(k=>[k,k==='verify_result'?1:0])),confidence:1}},usage:{input_tokens:0,output_tokens:0}}
    assert.equal(metadata?.decisionStage,'result_check');productRequest=clean(request);throw stop
   }})}catch(e){if(e!==stop)throw e}
   assert(productRequest);row.rawState=inverse(productRequest.state);row.request=clean(localResultRequest(projectLocalResultEvidence(row.rawState)));assert.deepEqual(row.request,productRequest);assert.deepEqual(row.request.questions,clean(localResultRequest(row.rawState)).questions)
   row.consumerExpected={outcome:c.expectedConditions.filter((x:any)=>x.id!=='preservation').some((x:any)=>x.expected==='unsatisfied')?'unsatisfied':c.expectedConditions.filter((x:any)=>x.id!=='preservation').some((x:any)=>x.expected==='unknown')?'unknown':'satisfied',...(c.task.constraints?{constraint_0:c.expectedConditions.find((x:any)=>x.id==='preservation').expected}:{})}
  }catch(e){row.fixtureError=e instanceof Error?e.message:'Unknown fixture error'}finally{await page.close()}
  results.push(row);console.log(JSON.stringify({id:row.id,prepared:!!row.request,error:row.fixtureError,nodes:row.observation?.elements.length,target:row.targetMapping?.elementId}))
 }}finally{await browser.close()}
 writeFileSync(prepared,JSON.stringify(results,null,2)+'\n')
}else{
 assert(!existsSync(output));const manifest=JSON.parse(readFileSync(`${dir}/fresh2-sdk-fixed-manifest.json`,'utf8'));for(const[f,h]of Object.entries(manifest.sources))assert.equal(sha(f),h,`Frozen source changed: ${f}`)
 const cases=JSON.parse(readFileSync(prepared,'utf8'));writeFileSync(`${dir}/fresh2-sdk-fixed-input-freeze.json`,JSON.stringify({at:new Date().toISOString(),preparedSha256:sha(prepared),requestSha256:Object.fromEntries(cases.filter((c:any)=>c.request).map((c:any)=>[c.id,createHash('sha256').update(JSON.stringify(c.request)).digest('hex')]))},null,2))
 const capture=providerCapture()
 try{for(let repeat=1;repeat<=3;repeat++)for(const c of cases){const row:any={id:c.id,repeat,expected:c.expected,expectedConditions:c.expectedConditions,consumerExpected:c.consumerExpected,request:c.request}
  if(c.fixtureError)row.fixtureError=c.fixtureError
  else{for(const f of['src/server/jev-local-primitives.ts','src/server/jev-local-dispatch.ts','src/server/jev-client.ts'])assert.equal(sha(f),manifest.sources[f]);Object.assign(row,await capture.run('jev-1.13.0',c.request));if(row.response){row.result=consumeLocalResult(c.request,row.response,policy);row.pass=row.result.status===c.expected;row.falseComplete=row.result.status==='satisfied'&&c.expected!=='satisfied';row.allConsumerConditions=row.result.conditions.every((x:any)=>c.consumerExpected[x.id]===x.status)}}
  appendFileSync(output,JSON.stringify(row)+'\n');console.log(JSON.stringify({id:row.id,repeat,status:row.result?.status,pass:row.pass,falseComplete:row.falseComplete,error:row.error??row.fixtureError}))
 }}finally{capture.restore()}
}
