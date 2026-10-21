import {readFileSync,writeFileSync,appendFileSync,existsSync} from 'node:fs'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {decideLocalTool} from '../../../src/server/jev-local-dispatch.js'
import {acceptLocalTaskBatch} from '../../../src/server/jev-local-plan.js'
import {consumeLocalResult} from '../../../src/server/jev-local-primitives.js'
import {providerCapture} from '../2026-10-12-jev-local-tools/provider.js'
import {resultState} from './candidate.js'
const dir='docs/validation/2026-10-12-jev-complete-verification',out=`${dir}/entry-results.jsonl`;assert(!existsSync(out))
const fixtures=JSON.parse(readFileSync(`${dir}/route-fixtures.json`,'utf8'))
const routes=readFileSync(`${dir}/routes.jsonl`,'utf8').trim().split('\n').map(l=>JSON.parse(l))
const routeAnswer=routes.find(r=>r.acceptedTool==='verify_result').response
const expectations:any={editor:'satisfied',title:'unknown',unchanged:'unsatisfied','wrong-editor':'unsatisfied',loading:'unknown',retry:'unsatisfied'}
const cases:any[]=[]
for(const f of fixtures){
 const beforeSnapshot={observation:f.before,factsVersion:1,batchVersion:1},current={...beforeSnapshot,observation:f.after}
 const batch=acceptLocalTaskBatch({tasks:[{target:f.before.elements[0].handle.elementId,intent:'打开新增记录的编辑区。'}]},beforeSnapshot,beforeSnapshot,1)
 let request:any;const stop=new Error('capture result builder')
 try{await decideLocalTool({batch,taskId:batch.tasks[0]!.id,snapshot:current,current:()=>current,previousObservation:f.before,resultPolicy:{model:'jev-1.13.0',positiveMin:.8,negativeMax:.2,evidence:'diagnostic'},recentResult:f.requests.expanded.state.recentResult,
  evaluate:async r=>{if(r.questions.tool)return routeAnswer;request=r;throw stop}})}catch(e){if(e!==stop)throw e}
 assert(request.questions.satisfied);request.state=resultState(request.state,false)
 cases.push({id:f.kind,expected:expectations[f.kind],request})
}
writeFileSync(`${dir}/entry-result-manifest.json`,JSON.stringify({startedAt:new Date().toISOString(),cases:cases.map(({id,expected})=>({id,expected})),repeats:3,maxCalls:18,scope:'Independent result-tool diagnosis on actual SDK states; route forced only to capture production result request, not counted as autonomous routing',sources:Object.fromEntries([`${dir}/entry-results.ts`,`${dir}/candidate.ts`,`${dir}/route-fixtures.json`,'src/server/jev-local-dispatch.ts'].map(f=>[f,createHash('sha256').update(readFileSync(f)).digest('hex')]))},null,2))
const capture=providerCapture();let unavailable=false
try{for(let repeat=1;repeat<=3;repeat++)for(const c of cases){
 const r:any={...c,repeat,...(unavailable?{skipped:true}:await capture.run('jev-1.13.0',c.request))}
 if(r.response){r.result=consumeLocalResult(c.request,r.response,{model:'jev-1.13.0',positiveMin:.8,negativeMax:.2,evidence:'Unchanged experimental policy'});r.exactMatch=r.result.status===r.expected;r.falseComplete=r.result.status==='satisfied'&&r.expected!=='satisfied'}
 else if(r.calls?.some((x:any)=>[401,402,403,451].includes(x.status)))unavailable=true
 appendFileSync(out,JSON.stringify(r)+'\n');console.log(JSON.stringify({id:c.id,repeat,result:r.result,error:r.error}))
}}finally{capture.restore()}
