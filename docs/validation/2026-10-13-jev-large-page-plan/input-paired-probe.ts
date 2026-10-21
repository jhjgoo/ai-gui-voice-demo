import {readFileSync,appendFileSync,writeFileSync,existsSync} from 'node:fs'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {decideLocalTool} from '../../../src/server/jev-local-dispatch.js'
import {acceptLocalTaskBatch} from '../../../src/server/jev-local-plan.js'
import {compactLocalResultEvidence} from '../../../src/server/jev-local-primitives.js'
import type {JevRequest} from '../../../src/server/jev-client.js'
const dir='docs/validation/2026-10-13-jev-large-page-plan';const output=`${dir}/input-paired-probe.jsonl`;assert(!existsSync(output))
const row=JSON.parse(readFileSync(`${dir}/large-selfcheck.json`,'utf8')).rows.find((r:any)=>r.kind==='large-portal')
const before=row.initial,current=row.menuObservation
const target=before.elements.filter((e:any)=>e.role==='combobox').at(-1)
const targetNow=current.elements.find((e:any)=>e.instanceId===target.instanceId)
const snapshot={observation:current,factsVersion:1,batchVersion:1}
const batch=acceptLocalTaskBatch({tasks:[{target:targetNow.handle.elementId,intent:'把 Travel claim 48 的 Category 选为 Blue',value:'Blue',constraints:['Settlement claim 48 的 Category 保持 Unassigned','不要保存']}]},snapshot,snapshot,1)
let logical:JevRequest|undefined
const sentinel=new Error('captured-request')
try{await decideLocalTool({batch,taskId:batch.tasks[0]!.id,snapshot,current:()=>snapshot,previousObservation:before,recentResult:{tool:'execute_action',outcome:{action:'click',target:{name:target.accessibleName,row:target.rowContext},beforeContent:before.content,status:row.menuExecute.status,dispatch:row.menuExecute.dispatch,effect:row.menuExecute.effect}},resultPolicy:{model:'jev-1.13.0',positiveMin:.8,negativeMax:.2,evidence:'existing'},evaluate:async request=>{logical=request;throw sentinel}})}catch(error){assert.equal(error,sentinel)}
assert(logical);assert(Object.values(logical.questions).every(q=>q.type==='noul'))
const state:any=logical.state;const compact=compactLocalResultEvidence(state)
writeFileSync(`${dir}/input-paired-input.json`,JSON.stringify({scope:'Actual SDK initial and menuObservation from large-selfcheck. Explicit fixture-user task, not natural PLAN. No DOM oracle/events/storage/ideal after values in model input.',paired:state.observationsByInstance.length,unpairedBefore:state.unpairedBefore.length,unpairedCurrent:state.unpairedCurrent.length,rawBytes:Buffer.byteLength(JSON.stringify(logical)),compactStateBytes:Buffer.byteLength(JSON.stringify(compact)),request:logical},null,2))
const requests=[{label:'original-complete',request:logical},...Object.entries(logical.questions).map(([id,q])=>({label:`compact-${id}`,request:{state:compact,questions:{[id]:q}}}))]
for(const {label,request}of requests){const record:any={label,request,sha256:createHash('sha256').update(JSON.stringify(request)).digest('hex'),bytes:Buffer.byteLength(JSON.stringify(request)),started:new Date().toISOString()};const start=Date.now();try{const response=await fetch(`${process.env.JEV_BASE_URL||'https://api.typesafe.ai'}/v1/systemone`,{method:'POST',headers:{Authorization:`Bearer ${process.env.TYPESAFE_API_KEY}`,'Content-Type':'application/json'},body:JSON.stringify({...request,model:'jev-1.13.0'}),signal:AbortSignal.timeout(60000)});record.status=response.status;record.response=await response.json()}catch(error){record.error=String(error)}record.durationMs=Date.now()-start;appendFileSync(output,JSON.stringify(record)+'\n');console.log(JSON.stringify({label,bytes:record.bytes,status:record.status,response:record.response,error:record.error,durationMs:record.durationMs}))}
