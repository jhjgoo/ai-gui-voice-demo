import {readFileSync,appendFileSync,existsSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {ChatOpenAI} from '@langchain/openai'
import {planLocalDecision,localPlanInput} from '../../../src/server/jev-local-plan.js'
const dir='docs/validation/2026-10-12-jev-page-plan-fix',file=`${dir}/initial-plan-v5.jsonl`
assert(!existsSync(file))
const cases=readFileSync('docs/validation/2026-10-12-jev-complete-verification/loop-plans.jsonl','utf8').trim().split('\n').map(l=>JSON.parse(l)).filter(r=>r.repeat===1)
const model=new ChatOpenAI({apiKey:process.env.OPENAI_API_KEY,model:'deepseek-v4-flash',modelKwargs:{thinking:{type:'disabled'}},maxRetries:0,timeout:60000})
writeFileSync(`${dir}/initial-plan-v5-manifest.json`,JSON.stringify({at:new Date().toISOString(),repeats:3,sources:Object.fromEntries(['src/server/jev-local-plan.ts','src/server/jev-plan-prompts.ts'].map(f=>[f,createHash('sha256').update(readFileSync(f)).digest('hex')]))},null,2))
for(let repeat=1;repeat<=3;repeat++)for(const c of cases){
 const snapshot={observation:c.initial,factsVersion:1},row:any={kind:c.kind,repeat,payload:localPlanInput(c.taskInput,snapshot)},start=performance.now()
 try{row.decision=await planLocalDecision({model,taskInput:c.taskInput,snapshot,current:()=>snapshot,version:1,invokeOptions:{callbacks:[{handleLLMEnd(o:unknown){(row.outputs??=[]).push(o)}}]}})
 const task=row.decision.batch?.tasks?.[0],source=c.initial.elements.find((e:any)=>e.handle.elementId===task?.target)
 row.structuralOracle={oneTask:row.decision.batch?.tasks?.length===1,rightTarget:c.kind==='entry'?source?.tagName==='button':c.kind==='select'?source?.tagName==='select':source?.rowContext?.includes('Second record'),restrictionPresent:!['input','retry'].includes(c.kind)||task?.constraints?.length>0}
 row.pass=Object.values(row.structuralOracle).every(Boolean)
 }catch(e){row.error=e instanceof Error?e.message:'Unknown'}
 row.durationMs=performance.now()-start;appendFileSync(file,JSON.stringify(row)+'\n');console.log(JSON.stringify({kind:row.kind,repeat,pass:row.pass,error:row.error,decision:row.decision}))
}
