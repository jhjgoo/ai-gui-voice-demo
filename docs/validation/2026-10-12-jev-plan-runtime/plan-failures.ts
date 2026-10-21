import {readFileSync,appendFileSync,existsSync,writeFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {ChatOpenAI} from '@langchain/openai'
import {planLocalDecision,localPlanInput} from '../../../src/server/jev-local-plan.js'
const dir='docs/validation/2026-10-12-jev-plan-runtime'
const old='docs/validation/2026-10-12-jev-recovery-extra-results/paired-v3.jsonl'
const ids=['candidate:delayed-save#1','candidate:review-drift#1','candidate:input#2','candidate:save#3','candidate:open-fill#3']
const rows=readFileSync(old,'utf8').trim().split('\n').map(JSON.parse as any).filter((r:any)=>ids.includes(r.run)) as any[]
const samples=rows.map(row=>{
 const prior=row.plans[0],observation=row.trace.map((t:any)=>t.observation).find((o:any)=>o&&JSON.stringify(localPlanInput(row.taskInput,{observation:o,factsVersion:1}).page)===JSON.stringify(prior.payload.page))
 assert(observation);const snapshot={observation,factsVersion:1}
 assert.deepEqual(JSON.parse(JSON.stringify(localPlanInput(row.taskInput,snapshot))),prior.payload)
 return {row,prior,snapshot}
})
const files=[old,'src/server/jev-local-plan.ts','src/server/jev-plan-prompts.ts',`${dir}/plan-failures.ts`]
const hashes=()=>Object.fromEntries(files.map(p=>[p,createHash('sha256').update(readFileSync(p)).digest('hex')]))
const frozen=hashes(),output=`${dir}/plan-failures.jsonl`
assert(!existsSync(output))
writeFileSync(`${dir}/plan-failures-manifest.json`,JSON.stringify({sources:frozen,cases:ids,repeats:3,scope:'15 development reruns of exact initial PLAN inputs from prior failures. No action execution; not unseen acceptance.'},null,2))
let active:any;const fetchOriginal=globalThis.fetch
const model=new ChatOpenAI({apiKey:process.env.OPENAI_API_KEY,model:'deepseek-v4-flash',modelKwargs:{thinking:{type:'enabled'}},maxRetries:0,timeout:60000,configuration:{fetch:async(input:any,init:any)=>{
 const call:any={request:JSON.parse(init.body),started:Date.now()};active.http.push(call)
 try{const r=await fetchOriginal(input,init);call.status=r.status;call.body=await r.clone().text();return r}finally{call.durationMs=Date.now()-call.started}
}}})
for(let repeat=1;repeat<=3;repeat++)for(const {row,prior,snapshot} of samples){
 assert.deepEqual(hashes(),frozen);active={source:row.run,repeat,payload:prior.payload,previous:prior.decision,http:[],started:Date.now()}
 try{active.decision=await planLocalDecision({model,taskInput:row.taskInput,snapshot,current:()=>snapshot,version:1,thinking:true})}catch(e:any){active.error={name:e.name,message:e.message}}
 active.durationMs=Date.now()-active.started;appendFileSync(output,JSON.stringify(active)+'\n');console.log(JSON.stringify({source:row.run,repeat,decision:active.decision,error:active.error}))
}
