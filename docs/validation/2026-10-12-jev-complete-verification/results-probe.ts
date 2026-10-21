import {readFileSync,writeFileSync,appendFileSync,existsSync} from 'node:fs'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {localResultRequest,consumeLocalResult} from '../../../src/server/jev-local-primitives.js'
import {providerCapture} from '../2026-10-12-jev-local-tools/provider.js'
import {resultState,conditionGroups} from './candidate.js'
const dir='docs/validation/2026-10-12-jev-complete-verification'
const files=['docs/validation/2026-10-12-jev-generated-checks/cases.json','docs/validation/2026-10-12-jev-native-followup/holdout-cases.json','docs/validation/2026-10-12-jev-explicit-readback/holdout-cases.json']
const cases=files.flatMap((f,i)=>JSON.parse(readFileSync(f,'utf8')).filter((c:any)=>i!==0||c.family==='input'))
const arms=['paired','path','separate'];const out=`${dir}/results-screen.jsonl`
const policy={model:'jev-1.13.0',positiveMin:.8,negativeMax:.2,evidence:'Unchanged experimental policy, not production calibration'}
for(const c of cases){
 const base=resultState(c.state,false),path=resultState(c.state,true)
 for(const x of [...path.observationsByInstance.flatMap((p:any)=>[p.before,p.current]),...path.unpairedBefore.map((p:any)=>p.node),...path.unpairedCurrent.map((p:any)=>p.node)])delete x.observedAncestorPath
 assert.deepEqual(path,base)
 const r=localResultRequest(base),groups=conditionGroups(r)
 assert.deepEqual(Object.assign({},...groups.map(g=>g.questions)),r.questions)
}
if(process.argv.includes('--dry-run')){console.log(JSON.stringify({cases:cases.length,arms,checks:'lossless ancestor addition; question groups reconstruct original',maxCalls:cases.reduce((s:number,c:any)=>s+3+(c.state.task.constraints?.length??0),0)}));process.exit(0)}
assert(!existsSync(out))
writeFileSync(`${dir}/results-manifest.json`,JSON.stringify({startedAt:new Date().toISOString(),cases:cases.map((c:any)=>c.id),arms,policy,repeats:1,scope:'All 27 cases previously exposed; development screening only',sources:Object.fromEntries([...files,`${dir}/candidate.ts`,`${dir}/results-probe.ts`,`${dir}/dispatch-candidate.ts`,'src/server/jev-local-dispatch.ts','src/server/jev-local-primitives.ts'].map(f=>[f,createHash('sha256').update(readFileSync(f)).digest('hex')]))},null,2))
const capture=providerCapture();let unavailable=false
try{for(let i=0;i<cases.length;i++)for(let j=0;j<arms.length;j++){
 const c=cases[i],arm=arms[(j+i)%arms.length],request=localResultRequest(resultState(c.state,arm==='path'))
 const r:any={id:c.id,arm,expected:c.expected,expectedConditions:c.expectedConditions,request,runs:[]}
 if(unavailable){r.skipped='Provider unavailable'}else{
  const reqs=arm==='separate'?conditionGroups(request):[request]
  for(const req of reqs){const run=await capture.run('jev-1.13.0',req);r.runs.push({request:req,...run});if(!run.response){r.error=run.error;if(run.calls.some((x:any)=>[401,402,403,451].includes(x.status)))unavailable=true;break}}
  if(!r.error){
   const raw=structuredClone(r.runs[0].response);raw.answers=Object.assign({},...r.runs.map((x:any)=>x.response.answers))
   r.result=consumeLocalResult(request,raw,policy);r.exactMatch=r.result.status===c.expected;r.falseComplete=r.result.status==='satisfied'&&c.expected!=='satisfied'
   r.allConditions=r.result.conditions.every((x:any)=>c.expectedConditions[x.id]===x.status)
  }
 }
 appendFileSync(out,JSON.stringify(r)+'\n');console.log(JSON.stringify({id:r.id,arm,status:r.result?.status,all:r.allConditions,falseComplete:r.falseComplete,error:r.error}))
}}finally{capture.restore()}
