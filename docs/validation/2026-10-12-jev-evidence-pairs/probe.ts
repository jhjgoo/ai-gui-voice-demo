import { readFileSync, writeFileSync, appendFileSync, existsSync } from 'node:fs'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { consumeLocalResult } from '../../../src/server/jev-local-primitives.js'
import { models, providerCapture } from '../2026-10-12-jev-local-tools/provider.js'

const dir='docs/validation/2026-10-12-jev-evidence-pairs'
const source='docs/validation/2026-10-12-jev-generated-checks/results.jsonl'
const cases=readFileSync(source,'utf8').trim().split('\n').map(l=>JSON.parse(l)).filter(r=>r.family==='input'&&r.arm==='generated'&&r.model===models[0])
const arms=['original','without-receipt','paired','paired-without-receipt']
function pairState(original:any){
  const s=structuredClone(original)
  const before=s.before.nodes, current=s.page.nodes
  const links=s.before.retainedInstances
  assert.equal(new Set(links.map((l:any)=>l.before)).size,links.length)
  assert.equal(new Set(links.map((l:any)=>l.current)).size,links.length)
  s.observationsByInstance=links.map((l:any)=>{
    const bi=before.findIndex((n:any)=>n.id===l.before),ci=current.findIndex((n:any)=>n.id===l.current)
    assert(bi>=0&&ci>=0)
    return {beforeIndex:bi,currentIndex:ci,before:before[bi],current:current[ci]}
  })
  s.unpairedBefore=before.map((node:any,index:number)=>({node,index})).filter((x:any)=>!links.some((l:any)=>l.before===x.node.id))
  s.unpairedCurrent=current.map((node:any,index:number)=>({node,index})).filter((x:any)=>!links.some((l:any)=>l.current===x.node.id))
  delete s.before.nodes;delete s.page.nodes
  return s
}
function unpair(paired:any){
  const s=structuredClone(paired),before:any[]=[],current:any[]=[]
  for(const p of s.observationsByInstance){before[p.beforeIndex]=p.before;current[p.currentIndex]=p.current}
  for(const x of s.unpairedBefore)before[x.index]=x.node
  for(const x of s.unpairedCurrent)current[x.index]=x.node
  s.before.nodes=before;s.page.nodes=current
  delete s.observationsByInstance;delete s.unpairedBefore;delete s.unpairedCurrent
  return s
}
function requestFor(c:any,arm:string){
  const r=structuredClone(c.request)
  if(arm.startsWith('paired'))r.state=pairState(r.state)
  if(arm.includes('without-receipt'))delete r.state.recentResult
  return r
}
assert.equal(cases.length,5)
for(const c of cases){
  assert.deepEqual(unpair(pairState(c.request.state)),c.request.state)
  for(const arm of arms)assert.deepEqual(requestFor(c,arm).questions,c.request.questions)
}
// Exercise retained, removed, added, missing-value, and reordered nodes without model calls.
const edge=structuredClone(cases[0].request.state)
edge.page.nodes.reverse();edge.before.retainedInstances.splice(1,1)
edge.before.nodes.push({id:'removed',role:'input',value:'historical'})
edge.page.nodes.push({id:'added',role:'input'})
assert.deepEqual(unpair(pairState(edge)),edge)
if(process.argv.includes('--dry-run'))console.log(JSON.stringify({cases:5,arms,models,maxCalls:60,selfCheck:'lossless representation including unpaired/reordered/missing-value nodes; questions frozen'}))
else{
  const output=`${dir}/results.jsonl`
  assert(!existsSync(output),'Refuse to overwrite evidence')
  const files=[source,`${dir}/probe.ts`,'src/server/jev-local-primitives.ts','src/server/jev-client.ts','docs/validation/2026-10-12-jev-local-tools/provider.ts']
  writeFileSync(`${dir}/manifest.json`,JSON.stringify({startedAt:new Date().toISOString(),sources:Object.fromEntries(files.map(f=>[f,createHash('sha256').update(readFileSync(f)).digest('hex')])),models,arms,cases:cases.map(c=>c.id),repeats:1,maxCalls:60,policy:{positiveMin:.8,negativeMax:.2,calibrated:false},scope:'Two-factor development diagnosis, current-state and before/current consistency only; not process-history compliance or new holdout. No SDK/online changes.'},null,2)+'\n')
  const capture=providerCapture(),unavailable=new Set<string>()
  try{
    for(let i=0;i<cases.length;i++)for(let a=0;a<arms.length;a++)for(let j=0;j<models.length;j++){
      const c=cases[i],arm=arms[(i+a)%arms.length]!,model=models[(i+a+j)%models.length]!,request=requestFor(c,arm)
      if(unavailable.has(model)){appendFileSync(output,JSON.stringify({id:c.id,arm,model,skipped:'Provider unavailable'})+'\n');continue}
      const run=await capture.run(model,request)
      const row:any={id:c.id,arm,expected:c.expected,expectedConditions:c.expectedConditions,request,...run}
      if(run.response){
        row.result=consumeLocalResult(request,run.response,{model,positiveMin:.8,negativeMax:.2,evidence:'Frozen experimental policy, not calibrated'})
        row.exactMatch=row.result.status===c.expected
        row.falseComplete=row.result.status==='satisfied'&&c.expected!=='satisfied'
      }else if((run.calls as any[]).some(x=>[401,402,403,451].includes(x.status)))unavailable.add(model)
      appendFileSync(output,JSON.stringify(row)+'\n')
      console.log(JSON.stringify({id:c.id,arm,model,status:row.result?.status,error:row.error}))
    }
  }finally{capture.restore()}
}
