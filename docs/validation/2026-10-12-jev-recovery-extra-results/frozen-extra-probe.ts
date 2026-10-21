import { readFileSync, appendFileSync, existsSync } from 'node:fs'
import assert from 'node:assert/strict'
import { ChatOpenAI } from '@langchain/openai'
import { planLocalDecision, localPlanInput } from '../../../src/server/jev-local-plan.js'
const dir = 'docs/validation/2026-10-12-jev-recovery-extra-results'
const source = readFileSync(`${dir}/paired-v2.jsonl`, 'utf8').trim().split('\n').map(JSON.parse as any).find((r:any) => r.run === 'candidate:duplicate-entry#3') as any
const failed = source.plans[1]
const observation = source.trace.map((r:any) => r.observation).filter(Boolean).find((o:any) => JSON.stringify(localPlanInput(source.taskInput, {observation:o, factsVersion:1}).page) === JSON.stringify(failed.payload.page))
assert(observation)
const snapshot = {observation, factsVersion:1}
const context = {previousBatch:source.plans[0].decision.batch,execution:source.execution}
assert.deepEqual(JSON.parse(JSON.stringify(localPlanInput(source.taskInput,snapshot,context))),failed.payload)
const out = `${dir}/frozen-extra-probe-v3.jsonl`
assert(!existsSync(out))
let active:any
const rawFetch = globalThis.fetch
const model = new ChatOpenAI({ apiKey:process.env.OPENAI_API_KEY, model:'deepseek-v4-flash',modelKwargs:{thinking:{type:'enabled'}},maxRetries:0,timeout:60000,configuration:{fetch:async(input:any,init?:any)=>{
 const r:any={request:JSON.parse(init.body),started:Date.now()};active.http.push(r)
 try {const response=await rawFetch(input,init);r.status=response.status;r.body=await response.clone().text();return response}finally{r.durationMs=Date.now()-r.started}
}}})
for(let i=1;i<=3;i++){
 active={repeat:i,sourceRun:source.run,payload:failed.payload,http:[],started:Date.now()}
 try {active.decision=await planLocalDecision({model,taskInput:source.taskInput,snapshot,current:()=>snapshot,version:2,thinking:true,context})}catch(e:any){active.error={name:e.name,message:e.message}}
 active.durationMs=Date.now()-active.started
 appendFileSync(out,JSON.stringify(active)+'\n');console.log(JSON.stringify({repeat:i,decision:active.decision,error:active.error,durationMs:active.durationMs}))
}
