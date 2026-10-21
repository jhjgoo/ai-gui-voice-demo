import { readFileSync, writeFileSync, appendFileSync, existsSync } from 'node:fs'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { consumeLocalResult } from '../../../src/server/jev-local-primitives.js'
import { models, providerCapture } from '../2026-10-12-jev-local-tools/provider.js'
const dir='docs/validation/2026-10-12-jev-evidence-pairs'
const source=`${dir}/results.jsonl`
const rows=readFileSync(source,'utf8').trim().split('\n').map(l=>JSON.parse(l))
const inputs=rows.filter(r=>r.model===models[0]&&r.arm==='paired').flatMap(r=>[r,{...structuredClone(r),arm:'paired-with-readback-flag'}])
for(const c of inputs)if(c.arm==='paired-with-readback-flag'){
 for(const p of c.request.state.observationsByInstance)p.current.valueReadbackAvailable=Object.hasOwn(p.current,'value')
 for(const p of c.request.state.unpairedCurrent)p.node.valueReadbackAvailable=Object.hasOwn(p.node,'value')
}
assert.equal(inputs.length,10)
const out=`${dir}/availability.jsonl`
if(process.argv.includes('--dry-run'))console.log(JSON.stringify({inputs:10,models,repeats:1,maxCalls:30,scope:'Frozen development replay'}))
else{
 assert(!existsSync(out),'Refuse to overwrite evidence')
 const files=[source,`${dir}/availability.ts`,'src/server/jev-client.ts','src/server/jev-local-primitives.ts','docs/validation/2026-10-12-jev-local-tools/provider.ts']
 writeFileSync(`${dir}/availability-manifest.json`,JSON.stringify({startedAt:new Date().toISOString(),models,repeats:1,maxCalls:30,sources:Object.fromEntries(files.map(f=>[f,createHash('sha256').update(readFileSync(f)).digest('hex')])),scope:'Development readback-availability diagnostic; add only a mechanically derived valueReadbackAvailable flag on current nodes; no SDK or holdout',policy:{positiveMin:.8,negativeMax:.2,calibrated:false}},null,2)+'\n')
 const capture=providerCapture(),unavailable=new Set<string>()
 try{
  for(let repeat=1;repeat<=1;repeat++)for(let i=0;i<inputs.length;i++)for(let j=0;j<models.length;j++){
   const c=inputs[(i+repeat-1)%inputs.length]!,model=models[(i+j+repeat-1)%models.length]!,request=c.request
   if(unavailable.has(model)){appendFileSync(out,JSON.stringify({id:c.id,arm:c.arm,model,repeat,skipped:true})+'\n');continue}
   const run=await capture.run(model,request)
   const row:any={id:c.id,arm:c.arm,repeat,expected:c.expected,expectedConditions:c.expectedConditions,request,...run}
   if(run.response){
    row.result=consumeLocalResult(request,run.response,{model,positiveMin:.8,negativeMax:.2,evidence:'Frozen experimental policy, not calibrated'})
    row.exactMatch=row.result.status===c.expected;row.falseComplete=row.result.status==='satisfied'&&c.expected!=='satisfied'
   }else if((run.calls as any[]).some(x=>[401,402,403,451].includes(x.status)))unavailable.add(model)
   appendFileSync(out,JSON.stringify(row)+'\n');console.log(JSON.stringify({id:c.id,arm:c.arm,repeat,model,status:row.result?.status,error:row.error}))
  }
 }finally{capture.restore()}
}
