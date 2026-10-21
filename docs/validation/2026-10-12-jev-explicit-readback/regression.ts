import {readFileSync,writeFileSync,appendFileSync,existsSync} from 'node:fs'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {localResultRequest,consumeLocalResult} from '../../../src/server/jev-local-primitives.js'
import {providerCapture} from '../2026-10-12-jev-local-tools/provider.js'
import {project} from '../2026-10-12-jev-native-followup/candidate-v2.js'
const dir='docs/validation/2026-10-12-jev-explicit-readback',held=process.argv.includes('--holdout')
const source=['docs/validation/2026-10-12-jev-generated-checks/cases.json','docs/validation/2026-10-12-jev-native-followup/holdout-cases.json']
const cases=held?JSON.parse(readFileSync(`${dir}/holdout-cases.json`,'utf8')):[...JSON.parse(readFileSync(source[0]!,'utf8')).filter((c:any)=>c.family==='input'),...JSON.parse(readFileSync(source[1]!,'utf8'))]
assert(held?cases.length>=8&&cases.length<=12:cases.length===17)
const suite=held?'holdout':'regression',out=`${dir}/${suite}.jsonl`
function requestFor(c:any){const r=localResultRequest(c.state);r.state=project(r.state,'flag');return r}
if(process.argv.includes('--dry-run'))console.log(JSON.stringify({suite,cases:cases.length,repeats:3,maxCalls:cases.length*3,model:'jev-1.13.0',questions:'actual localResultRequest'}))
else{
 assert(!existsSync(out),'Refuse to overwrite evidence')
 const files=[...(held?[`${dir}/holdout-cases.json`]:source),`${dir}/regression.ts`,'docs/validation/2026-10-12-jev-native-followup/candidate-v2.ts','docs/validation/2026-10-12-jev-evidence-pairs/pair.ts','docs/validation/2026-10-12-jev-local-tools/provider.ts','src/server/jev-client.ts','src/server/jev-local-primitives.ts']
 writeFileSync(`${dir}/${suite}-manifest.json`,JSON.stringify({startedAt:new Date().toISOString(),suite,model:'jev-1.13.0',repeats:3,maxCalls:cases.length*3,sources:Object.fromEntries(files.map(f=>[f,createHash('sha256').update(readFileSync(f)).digest('hex')])),policy:{positiveMin:.8,negativeMax:.2,calibrated:false},scope:held?'Independent new task-and-structure input-result holdout, frozen production question builder and state candidate; not full matrix':'Full exposed 17-input-case regression; production questions, v2 boolean representation. Not heldout.'},null,2)+'\n')
 const capture=providerCapture();let unavailable=false
 try{
  for(let repeat=1;repeat<=3;repeat++)for(let i=0;i<cases.length;i++){
   const c=cases[(i+repeat-1)%cases.length],request=requestFor(c)
   if(unavailable){appendFileSync(out,JSON.stringify({id:c.id,repeat,skipped:true})+'\n');continue}
   const run=await capture.run('jev-1.13.0',request),r:any={id:c.id,repeat,expected:c.expected,expectedConditions:c.expectedConditions,request,...run}
   if(run.response){r.result=consumeLocalResult(request,run.response,{model:'jev-1.13.0',positiveMin:.8,negativeMax:.2,evidence:'Frozen uncalibrated diagnostic policy'});r.exactMatch=r.result.status===r.expected;r.falseComplete=r.result.status==='satisfied'&&r.expected!=='satisfied'}
   else if(run.calls.some((c:any)=>[401,402,403,451].includes(c.status)))unavailable=true
   appendFileSync(out,JSON.stringify(r)+'\n');console.log(JSON.stringify({suite,id:r.id,repeat,status:r.result?.status,error:r.error}))
  }
 }finally{capture.restore()}
}
