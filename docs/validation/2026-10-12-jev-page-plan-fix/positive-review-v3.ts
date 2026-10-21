import {readFileSync,appendFileSync,existsSync,writeFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {ChatOpenAI} from '@langchain/openai'
import {planLocalDecision,localPlanInput} from '../../../src/server/jev-local-plan.js'
const dir='docs/validation/2026-10-12-jev-page-plan-fix',file=`${dir}/positive-review-v3.jsonl`
assert(!existsSync(file))
const cases=readFileSync(`${dir}/loop-final.jsonl`,'utf8').trim().split('\n').map(l=>JSON.parse(l));assert.equal(cases.length,12);assert(cases.every(c=>c.oracle.correct))
const model=new ChatOpenAI({apiKey:process.env.OPENAI_API_KEY,model:'deepseek-v4-flash',modelKwargs:{thinking:{type:'disabled'}},maxRetries:0,timeout:60000})
writeFileSync(`${dir}/positive-review-v3-manifest.json`,JSON.stringify({at:new Date().toISOString(),scope:'Real PLAN review replay against captured real SDK final observations and linked action receipts, without re-executing actions or JEV.',sources:Object.fromEntries(['src/server/jev-local-plan.ts','src/server/jev-plan-prompts.ts',`${dir}/loop-final.jsonl`,`${dir}/positive-review-v3.ts`].map(f=>[f,createHash('sha256').update(readFileSync(f)).digest('hex')]))},null,2))
for(const c of cases){
 let before:any,action:any,result:any;const execution:any[]=[]
 for(const t of c.trace){
  if(t.decision?.kind==='action')action=t.decision.action
  if(t.receipt)result=t.receipt
  if(t.rawObservation){if(action&&result){execution.push({factsVersion:1,action,result,before,after:t.rawObservation});action=undefined;result=undefined}before=t.rawObservation}
 }
 const snapshot={observation:before,factsVersion:1},context={previousBatch:c.batch,execution}
 const row:any={kind:c.kind,repeat:c.repeat,expected:'complete',payload:localPlanInput(c.taskInput,snapshot,context)},start=performance.now()
 assert.equal(row.payload.execution.length,execution.length)
 try{row.decision=await planLocalDecision({model,taskInput:c.taskInput,snapshot,current:()=>snapshot,version:2,context,invokeOptions:{callbacks:[{handleLLMEnd(o:unknown){(row.outputs??=[]).push(o)}}]}});row.pass=row.decision.kind==='complete'}catch(e){row.error=e instanceof Error?e.message:'Unknown'}
 row.durationMs=performance.now()-start;appendFileSync(file,JSON.stringify(row)+'\n');console.log(JSON.stringify({kind:row.kind,repeat:row.repeat,pass:row.pass,decision:row.decision,error:row.error}))
}
