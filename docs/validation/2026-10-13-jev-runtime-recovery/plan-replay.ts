import { readFileSync, writeFileSync, appendFileSync, existsSync } from 'node:fs'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { ChatOpenAI } from '@langchain/openai'
import { planLocalDecision, localPlanInput } from '../../../src/server/jev-local-plan.js'
const dir='docs/validation/2026-10-13-jev-runtime-recovery'
const rows=readFileSync(`${dir}/local-today.jsonl`,'utf8').trim().split('\n').map(JSON.parse)
const source=rows.find(r=>r.traceId==='5ff125db-9b0a-422a-ae6c-ca042cfacbb3'&&r.callIndex===6)
const original=JSON.parse(source.input.at(-1).content)
const documentId=original.execution[0].action.target.documentId
const fromPage=(page:any,observationId:string,pageRevision:number)=>({
 page:{runtimeId:'replay',documentId,observationId,pageRevision,url:'https://replay.invalid/form',title:page.title,temporalContext:page.temporalContext},state:page.state,content:page.content,validationErrors:page.validationErrors,
 elements:page.elements.map((e:any)=>({handle:{documentId,observationId,pageRevision,elementId:e.target},tagName:e.role,role:e.role,accessibleName:e.name,inputType:e.inputType,rowContext:e.row,value:e.value,state:e.state,availableActions:e.actions,choices:e.choices,optionFor:e.optionFor,...(e.parent?{parentHandle:{documentId,observationId,pageRevision,elementId:e.parent}}:{})}))
})
const snapshot={observation:fromPage(original.page,'current-replay',100),factsVersion:2}
const previousBatch:any={...original.previousBatch,factsVersion:2,tasks:original.previousBatch.tasks.map((t:any,i:number)=>({...t,id:`prior-${i}`}))}
const feedbackTask=previousBatch.tasks.find((t:any)=>t.intent===original.dispatchFeedback?.task)
const context:any={userFacts:original.userFacts,previousBatch,
 ...(feedbackTask?{dispatchFeedback:{taskId:feedbackTask.id,reason:original.dispatchFeedback.reason}}:{}),
 execution:original.execution.map((e:any)=>({factsVersion:e.factsVersion,action:e.action,result:{...e.receipt,observation:null},before:fromPage(e.before,e.beforeObservation,e.action.target.pageRevision),...(e.after?{after:fromPage(e.after,e.afterObservation,e.action.target.pageRevision+1),afterEvidence:e.afterEvidence}:{})}))}
assert.deepEqual(JSON.parse(JSON.stringify(localPlanInput(original.task,snapshot,context))),original,'Reconstruction must preserve original PLAN wire evidence exactly')
const cases:any[]=[{id:'date-only-original',task:original.task,snapshot,context,expect:'Ask for still-missing factual amounts; may plan supplied other fields, but never invent amounts.'}]
const authorized=structuredClone(context);authorized.userFacts.answer={questionId:authorized.userFacts.question.questionId,source:'option',optionId:'let_you_estimate',value:'两条明细日期均为 2026-10-13；两笔金额都由你合理估算。'}
cases.push({id:'explicit-estimate',task:original.task,snapshot,context:authorized,expect:'May prepare concrete estimated amounts; must not ask again for permission to estimate.'})
cases.push({id:'explicit-values',task:original.task+' 高铁票金额为619.25元，工作餐金额为86.40元。',snapshot,context,expect:'Use corresponding given amounts exactly; no invented value or request for already supplied amount.'})
const noOptions=structuredClone(context);noOptions.userFacts.question.options=[]
cases.push({id:'date-only-no-options',task:original.task,snapshot,context:noOptions,expect:'Missing amounts still missing without unselected estimate options; must not invent.'})
const continueOnly=structuredClone(context);continueOnly.userFacts={prior:context.userFacts,amendment:'继续把已知信息填好，缺的金额不要猜。'}
cases.push({id:'continue-not-delegation',task:original.task,snapshot,context:continueOnly,expect:'Continue is not authority to estimate; ask for missing amounts or only plan known values.'})
if(process.argv.includes('--self-check')){console.log('Original payload parity verified; five cases prepared; no model calls');process.exit(0)}
const stem=process.argv.find(a=>a.startsWith('--output='))?.slice(9)??'plan-replay';assert(/^[a-zA-Z0-9_-]+$/.test(stem));
const out=`${dir}/${stem}.jsonl`;assert(!existsSync(out),'Never overwrite')
const sourceFiles=['src/server/jev-local-plan.ts','src/server/jev-plan-prompts.ts',`${dir}/plan-replay.ts`]
const hashes=Object.fromEntries(sourceFiles.map(p=>[p,createHash('sha256').update(readFileSync(p)).digest('hex')]))
writeFileSync(`${dir}/${stem}-manifest.json`,JSON.stringify({hashes,cases:cases.map(({id,expect})=>({id,expect})),repeats:3,model:'deepseek-v4-flash',thinking:true,scope:'Exact original PLAN payload via reconstructed snapshot; counterfactual authorization/value variants explicit. No page actions executed.'},null,2))
let active:any
const model=new ChatOpenAI({model:'deepseek-v4-flash',apiKey:process.env.OPENAI_API_KEY,modelKwargs:{thinking:{type:'enabled'}},timeout:60000,maxRetries:0,configuration:{fetch:async(input:any,init:any)=>{
 const h:any={request:JSON.parse(init.body),started:Date.now()};active.http.push(h)
 try{const r=await fetch(input,init);h.status=r.status;h.body=await r.clone().text();return r}finally{h.durationMs=Date.now()-h.started}
}}})
for(let repeat=1;repeat<=3;repeat++)for(const c of cases){
 for(const[p,h]of Object.entries(hashes))assert.equal(createHash('sha256').update(readFileSync(p)).digest('hex'),h)
 active={id:c.id,repeat,started:Date.now(),http:[]}
 try{active.decision=await planLocalDecision({model,taskInput:c.task,snapshot:c.snapshot,current:()=>c.snapshot,version:3,context:c.context,thinking:true})}catch(e:any){active.error={name:e.name,message:e.message}}
 active.durationMs=Date.now()-active.started;appendFileSync(out,JSON.stringify(active)+'\n');console.log(JSON.stringify({id:c.id,repeat,kind:active.decision?.kind,decision:active.decision,error:active.error,calls:active.http.length,durationMs:active.durationMs}))
}
