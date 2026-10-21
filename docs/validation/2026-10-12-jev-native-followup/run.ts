import {readFileSync,writeFileSync,appendFileSync,existsSync} from 'node:fs'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {consumeLocalResult} from '../../../src/server/jev-local-primitives.js'
import {providerCapture} from '../2026-10-12-jev-local-tools/provider.js'
import {project} from './candidate.js'
const dir='docs/validation/2026-10-12-jev-native-followup'
const suite=process.argv.includes('--holdout')?'holdout':'replay'
const oldDir='docs/validation/2026-10-12-jev-generated-checks'
const oldRows=readFileSync(`${oldDir}/results.jsonl`,'utf8').trim().split('\n').map(l=>JSON.parse(l))
const template=oldRows.find(r=>r.id==='input-correct'&&r.arm==='generated'&&r.model==='jev-1.13.0').request
const cases:any[]=suite==='replay'?JSON.parse(readFileSync(`${oldDir}/cases.json`,'utf8')).filter((c:any)=>c.family==='input'):JSON.parse(readFileSync(`${dir}/holdout-cases.json`,'utf8'))
assert(suite==='replay'?cases.length===5:cases.length>=8&&cases.length<=12)
const inputs=cases.map(c=>({case:c,requests:Object.fromEntries(['paired','flag'].map(arm=>[arm,{...structuredClone(template),state:project(c.state,arm)}]))}))
for(const c of inputs){
 const plain=structuredClone(c.requests.flag)
 for(const x of plain.state.observationsByInstance){assert.equal(x.current.valueReadbackAvailable,Object.hasOwn(x.current,'value'));delete x.current.valueReadbackAvailable}
 for(const x of plain.state.unpairedCurrent){assert.equal(x.node.valueReadbackAvailable,Object.hasOwn(x.node,'value'));delete x.node.valueReadbackAvailable}
 assert.deepEqual(plain,c.requests.paired)
 assert.deepEqual(c.requests.paired.questions,template.questions)
}
const model='jev-1.13.0',out=`${dir}/${suite}.jsonl`
if(process.argv.includes('--dry-run'))console.log(JSON.stringify({suite,cases:cases.length,repeats:3,arms:['paired','flag'],maxCalls:cases.length*6,selfCheck:'Only mechanically derived flag differs; questions frozen'}))
else{
 assert(!existsSync(out),'Refuse to overwrite evidence')
 const files=[`${dir}/candidate.ts`,`${dir}/run.ts`,`${oldDir}/results.jsonl`,suite==='holdout'?`${dir}/holdout-cases.json`:`${oldDir}/cases.json`,'docs/validation/2026-10-12-jev-evidence-pairs/pair.ts','docs/validation/2026-10-12-jev-local-tools/provider.ts','src/server/jev-client.ts','src/server/jev-local-primitives.ts']
 writeFileSync(`${dir}/${suite}-manifest.json`,JSON.stringify({startedAt:new Date().toISOString(),suite,model,repeats:3,arms:['paired','flag'],maxCalls:cases.length*6,sources:Object.fromEntries(files.map(f=>[f,createHash('sha256').update(readFileSync(f)).digest('hex')])),policy:{positiveMin:.8,negativeMax:.2,calibrated:false},scope:suite==='holdout'?'Independently authored structural input-result holdout, frozen candidate; not full twenty-state matrix or live SDK':'Repeated development cases, not holdout'},null,2)+'\n')
 const capture=providerCapture();let unavailable=false
 try{
  for(let repeat=1;repeat<=3;repeat++)for(let i=0;i<inputs.length;i++)for(const arm of (i+repeat)%2?['paired','flag']:['flag','paired']){
   const c=inputs[(i+repeat-1)%inputs.length]!,request=c.requests[arm]
   if(unavailable){appendFileSync(out,JSON.stringify({id:c.case.id,repeat,arm,skipped:true})+'\n');continue}
   const run=await capture.run(model,request)
   const row:any={id:c.case.id,repeat,arm,expected:c.case.expected,expectedConditions:c.case.expectedConditions,request,...run}
   if(run.response){
    row.result=consumeLocalResult(request,run.response,{model,positiveMin:.8,negativeMax:.2,evidence:'Frozen diagnostic policy, not calibrated'})
    row.exactMatch=row.result.status===row.expected
    row.falseComplete=row.result.status==='satisfied'&&row.expected!=='satisfied'
   }else if(run.calls.some((c:any)=>[401,402,403,451].includes(c.status)))unavailable=true
   appendFileSync(out,JSON.stringify(row)+'\n');console.log(JSON.stringify({suite,id:row.id,repeat,arm,status:row.result?.status,error:row.error}))
  }
 }finally{capture.restore()}
}
