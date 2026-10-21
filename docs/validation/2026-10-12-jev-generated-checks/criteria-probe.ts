import { readFileSync, writeFileSync, appendFileSync, existsSync } from 'node:fs'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { consumeLocalResult } from '../../../src/server/jev-local-primitives.js'
import { models, providerCapture } from '../2026-10-12-jev-local-tools/provider.js'

const dir = 'docs/validation/2026-10-12-jev-generated-checks'
const rows = readFileSync(`${dir}/results.jsonl`, 'utf8').trim().split('\n').map(JSON.parse as any)
const cases = rows.filter((r:any) => r.family === 'input' && r.arm === 'generated' && r.model === models[0])
const out = `${dir}/criteria-results.jsonl`
const requestFor = (c:any, arm:string) => {
  const r = structuredClone(c.request)
  if (arm === 'without-criteria') for (const q of Object.values(r.questions) as any[]) delete q.criteria
  return r
}
assert.equal(cases.length, 5)
for(const c of cases) {
  const r = requestFor(c, 'without-criteria')
  assert.deepEqual(r.state, c.request.state)
  for(const key of Object.keys(r.questions)) assert.deepEqual(r.questions[key], {type:c.request.questions[key].type,instructions:c.request.questions[key].instructions})
}
if(process.argv.includes('--dry-run')) console.log(JSON.stringify({cases:5,arms:2,providers:models,maxCalls:30,parity:'only criteria removed'}))
else {
  assert(!existsSync(out), 'Refuse to overwrite evidence')
  const files=[`${dir}/criteria-probe.ts`,`${dir}/results.jsonl`,'src/server/jev-client.ts','src/server/jev-local-primitives.ts','docs/validation/2026-10-12-jev-local-tools/provider.ts']
  writeFileSync(`${dir}/criteria-manifest.json`,JSON.stringify({startedAt:new Date().toISOString(),models,cases:cases.map((c:any)=>c.id),maxCalls:30,repeats:1,sources:Object.fromEntries(files.map(f=>[f,createHash('sha256').update(readFileSync(f)).digest('hex')])),policy:{positiveMin:.8,negativeMax:.2,calibrated:false},scope:'Development diagnosis, only removing criteria; fresh controls. No product or SDK changes.'},null,2)+'\n')
  const capture=providerCapture(), unavailable=new Set<string>()
  try{
    for(let i=0;i<cases.length;i++) for(const arm of i%2?['without-criteria','with-criteria']:['with-criteria','without-criteria']) for(let j=0;j<models.length;j++){
      const model=models[(i+j)%models.length]!, c=cases[i],request=requestFor(c,arm)
      if(unavailable.has(model)){appendFileSync(out,JSON.stringify({id:c.id,arm,model,skipped:true})+'\n');continue}
      const run=await capture.run(model,request)
      const row:any={id:c.id,arm,expected:c.expected,expectedConditions:c.expectedConditions,request,...run}
      if(run.response){
        row.result=consumeLocalResult(request,run.response,{model,positiveMin:.8,negativeMax:.2,evidence:'Frozen experimental policy; not calibrated'})
        row.exactMatch=row.result.status===c.expected
        row.falseComplete=row.result.status==='satisfied'&&c.expected!=='satisfied'
      } else if((run.calls as any[]).some(x=>[401,402,403,451].includes(x.status)))unavailable.add(model)
      appendFileSync(out,JSON.stringify(row)+'\n')
      console.log(JSON.stringify({id:c.id,arm,model,status:row.result?.status,error:row.error}))
    }
  }finally{capture.restore()}
}
