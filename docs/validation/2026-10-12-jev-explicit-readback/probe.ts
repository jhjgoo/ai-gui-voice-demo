import {readFileSync,writeFileSync,appendFileSync,existsSync} from 'node:fs'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {consumeLocalResult} from '../../../src/server/jev-local-primitives.js'
import {providerCapture} from '../2026-10-12-jev-local-tools/provider.js'
import {project} from './candidate.js'
const dir='docs/validation/2026-10-12-jev-explicit-readback',old='docs/validation/2026-10-12-jev-generated-checks'
const rows=readFileSync(`${old}/results.jsonl`,'utf8').trim().split('\n').map(l=>JSON.parse(l))
const questions=Object.fromEntries(['baseline','generated'].map(arm=>[arm,rows.find(r=>r.id==='input-correct'&&r.arm===arm&&r.model==='jev-1.13.0').request.questions]))
const sources=[`${old}/cases.json`,'docs/validation/2026-10-12-jev-native-followup/holdout-cases.json']
const all=sources.flatMap(p=>JSON.parse(readFileSync(p,'utf8')))
const ids=['input-correct','input-restriction-violated','input-wrong-row','input-missing-readback','input-holdout-004','input-holdout-009','input-holdout-007','input-holdout-008']
const cases=ids.map(id=>all.find(c=>c.id===id));assert(cases.every(Boolean))
const arms=['baseline/boolean','baseline/status','generated/boolean','generated/status']
const requests=cases.map(c=>({c,requests:Object.fromEntries(arms.map(arm=>{const[q,shape]=arm.split('/');return[arm,{state:project(c.state,shape as any),questions:structuredClone(questions[q!])}]}))}))
for(const x of requests)for(const q of ['baseline','generated']){
 const b=structuredClone(x.requests[`${q}/boolean`]),s=structuredClone(x.requests[`${q}/status`])
 const ns=(r:any)=>[...r.state.observationsByInstance.map((p:any)=>p.current),...r.state.unpairedCurrent.map((p:any)=>p.node)]
 for(const n of ns(b))delete n.valueReadbackAvailable
 for(const n of ns(s)){assert.equal(n.valueReadbackStatus,!Object.hasOwn(n,'value')||n.value===undefined?'not_observed':n.value===''?'empty':'present');delete n.valueReadbackStatus}
 assert.deepEqual(b,s)
}
for(const v of [undefined,'','0',' ','007']){
 const s=structuredClone(cases[0].state);s.page.nodes[0].value=v
 const wire=JSON.parse(JSON.stringify(project(s,'status')))
 const n=wire.observationsByInstance[0].current
 assert.equal(n.valueReadbackStatus,v===undefined?'not_observed':v===''?'empty':'present')
}
const out=`${dir}/results.jsonl`
if(process.argv.includes('--dry-run'))console.log(JSON.stringify({cases:cases.length,arms,model:'jev-1.13.0',maxCalls:32,selfCheck:'state information conserved; status strictly mechanical; question variants frozen'}))
else{
 assert(!existsSync(out),'Refuse to overwrite evidence')
 const files=[...sources,`${old}/results.jsonl`,`${dir}/candidate.ts`,`${dir}/probe.ts`,'docs/validation/2026-10-12-jev-native-followup/candidate-v2.ts','docs/validation/2026-10-12-jev-evidence-pairs/pair.ts','docs/validation/2026-10-12-jev-local-tools/provider.ts','src/server/jev-client.ts','src/server/jev-local-primitives.ts']
 writeFileSync(`${dir}/manifest.json`,JSON.stringify({startedAt:new Date().toISOString(),model:'jev-1.13.0',cases:ids,arms,repeats:1,maxCalls:32,sources:Object.fromEntries(files.map(f=>[f,createHash('sha256').update(readFileSync(f)).digest('hex')])),policy:{positiveMin:.8,negativeMax:.2,calibrated:false},scope:'2x2 development diagnosis. Previously exposed holdout is now development. No SDK, PLAN or production mutation.'},null,2)+'\n')
 const capture=providerCapture();let unavailable=false
 try{
  for(let i=0;i<requests.length;i++)for(let j=0;j<arms.length;j++){
   const x=requests[i]!,arm=arms[(i+j)%arms.length]!,request=x.requests[arm]
   if(unavailable){appendFileSync(out,JSON.stringify({id:x.c.id,arm,skipped:true})+'\n');continue}
   const run=await capture.run('jev-1.13.0',request),r:any={id:x.c.id,arm,expected:x.c.expected,expectedConditions:x.c.expectedConditions,request,...run}
   if(run.response){r.result=consumeLocalResult(request,run.response,{model:'jev-1.13.0',positiveMin:.8,negativeMax:.2,evidence:'Frozen uncalibrated diagnostic policy'});r.exactMatch=r.result.status===r.expected;r.falseComplete=r.result.status==='satisfied'&&r.expected!=='satisfied'}
   else if(run.calls.some((c:any)=>[401,402,403,451].includes(c.status)))unavailable=true
   appendFileSync(out,JSON.stringify(r)+'\n');console.log(JSON.stringify({id:r.id,arm,status:r.result?.status,error:r.error}))
  }
 }finally{capture.restore()}
}
