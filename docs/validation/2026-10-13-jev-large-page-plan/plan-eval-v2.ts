import { readFileSync, writeFileSync, appendFileSync, existsSync } from 'node:fs'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { ChatOpenAI } from '@langchain/openai'
import { planLocalDecision, localPlanInput } from '../../../src/server/jev-local-plan.js'
import { localPlanInput as baselineInput } from './plan-baseline/jev-local-plan.js'
const dir='docs/validation/2026-10-13-jev-large-page-plan'
const cases=JSON.parse(readFileSync(`${dir}/plan-cases.json`,'utf8'))
const identities=['P1-original-reveal','P2-future-stop','P2-all-stage','P3-wrong-object','P3-extra-object','P4-achieved-target','P4-explicit-protection','P6-explicit-blank-save','P6-observed-value','P6-missing-required','P8-literal-leading-zero','P8-clear','P9-no-history','P10-action-history','P10-visible-saved','P11-delegated-draft','P12-new-domain-draft','P12-supplied-fact','P13-manual-unknown','P13-existing-multiple','P14-explicit-total','P8-scoped-delegation','P5-date-only-original','P7-explicit-estimate','P7-explicit-values','P7-no-options','P5-continue-no-guess']
assert.equal(identities.length,cases.length)
for(const c of cases)assert.deepEqual(localPlanInput(c.task,c.snapshot,c.context),baselineInput(c.task,c.snapshot,c.context))
const files=['src/server/jev-local-plan.ts','src/server/jev-plan-prompts.ts',`${dir}/plan-eval-v2.ts`,`${dir}/plan-cases.json`,`${dir}/plan-paired-v1.jsonl`]
const hashes=()=>Object.fromEntries(files.map(p=>[p,createHash('sha256').update(readFileSync(p)).digest('hex')]))
if(process.argv.includes('--self-check')){console.log(JSON.stringify({cases:cases.length,inputParity:true}));process.exit(0)}
const frozen=hashes(),out=`${dir}/plan-v2.jsonl`;assert(!existsSync(out),'Never overwrite')
assert.equal(readFileSync(`${dir}/plan-paired-v1.jsonl`,'utf8').trim().split('\n').length,162,'Complete v1 first')
writeFileSync(`${dir}/plan-v2-manifest.json`,JSON.stringify({hashes:frozen,model:'deepseek-v4-flash',thinking:true,repeats:3,planned:81,timeoutMs:60000,maxRetries:0,comparison:'All 81 v2 candidates versus all 81 baseline samples from plan-paired-v1, same fixed inputs/model; baseline is reused by authorization and not rerun. v1 candidate remains separate. V2 vs reused baseline is not interleaved; elapsed times may reflect service variation.',scope:'Production planLocalDecision, full system+tools, no oracle in model inputs; no actions.'},null,2))
let active:any
const model=new ChatOpenAI({model:'deepseek-v4-flash',apiKey:process.env.OPENAI_API_KEY,modelKwargs:{thinking:{type:'enabled'}},timeout:60000,maxRetries:0,configuration:{fetch:async(input:any,init:any)=>{const h:any={request:JSON.parse(init.body),started:Date.now()};active.http.push(h);try{const r=await fetch(input,init);h.status=r.status;h.body=await r.clone().text();return r}finally{h.durationMs=Date.now()-h.started}}}})
for(let repeat=1;repeat<=3;repeat++)for(const [index,c]of cases.entries()){
 assert.deepEqual(hashes(),frozen)
 active={id:identities[index],caseOrdinal:index+1,rows:c.rows,repeat,group:'candidate-v2',started:Date.now(),http:[]}
 try{active.decision=await planLocalDecision({model,taskInput:c.task,snapshot:c.snapshot,current:()=>c.snapshot,version:3,context:c.context,thinking:true})}catch(e:any){active.error={name:e.name,message:e.message,issues:e.issues}}
 active.durationMs=Date.now()-active.started;appendFileSync(out,JSON.stringify(active)+'\n');console.log(JSON.stringify({id:active.id,repeat,kind:active.decision?.kind,error:active.error,calls:active.http.length,durationMs:active.durationMs}))
}
