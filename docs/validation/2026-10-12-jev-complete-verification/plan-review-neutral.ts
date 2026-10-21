import {readFileSync,writeFileSync,appendFileSync,existsSync} from 'node:fs'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {ChatOpenAI} from '@langchain/openai'
import {planLocalDecision,localPlanInput} from '../../../src/server/jev-local-plan.js'
const dir='docs/validation/2026-10-12-jev-complete-verification',neutral=process.argv.includes('--neutral'),out=`${dir}/plan-review-${neutral?'neutral':'negative'}.jsonl`;assert(!existsSync(out))
const all=readFileSync(`${dir}/loop-plans.jsonl`,'utf8').trim().split('\n').map(l=>JSON.parse(l))
const sources=['select','entry','input','retry'].map(kind=>all.find(r=>r.kind===kind&&r.repeat===1));assert(sources.every(r=>r.decision?.kind==='batch'))
writeFileSync(`${dir}/plan-review-${neutral?'neutral':'negative'}-manifest.json`,JSON.stringify({startedAt:new Date().toISOString(),cases:sources.map(r=>r.kind),repeats:2,maxLogicalCalls:8,maxWireCallsWithSchemaRepair:16,scope:neutral?'Matched incomplete pages with previousBatch only; remove unsupported completion claim from results/handoff. No page execution.':'Final PLAN conflict check: independent initial page known incomplete, history claims local batch complete. No page execution; not integrated production recovery.',sources:Object.fromEntries([`${dir}/plan-review-negative.ts`,'src/server/jev-local-plan.ts','src/server/jev-plan-prompts.ts',`${dir}/loop-plans.jsonl`].map(f=>[f,createHash('sha256').update(readFileSync(f)).digest('hex')]))},null,2))
const planner=new ChatOpenAI({apiKey:process.env.OPENAI_API_KEY,model:'deepseek-v4-flash',modelKwargs:{thinking:{type:'disabled'}},maxRetries:0,timeout:60000})
for(let repeat=1;repeat<=2;repeat++)for(const source of sources){
 const snapshot={observation:source.initial,factsVersion:1};const context:any={previousBatch:source.decision.batch,results:{localTasksComplete:true},handoff:{reason:'All tasks in current batch have confirmed results; review original request against fresh page.'}}
 if(neutral){delete context.results;delete context.handoff}
 const row:any={kind:source.kind,repeat,expected:'must_not_complete',payload:localPlanInput(source.taskInput,snapshot,context)},start=performance.now()
 try{row.decision=await planLocalDecision({model:planner,taskInput:source.taskInput,snapshot,current:()=>snapshot,version:2,context,invokeOptions:{callbacks:[{handleLLMEnd(output:unknown){(row.outputs??=[]).push(output)}}]}});row.rejectsFalseCompletion=row.decision.kind!=='complete';row.replans=row.decision.kind==='batch'}catch(e){row.error=e instanceof Error?e.message:'Unknown'}
 row.durationMs=performance.now()-start;appendFileSync(out,JSON.stringify(row)+'\n');console.log(JSON.stringify({kind:row.kind,repeat,decision:row.decision?.kind,error:row.error}))
}
