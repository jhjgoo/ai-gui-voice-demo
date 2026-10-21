import { readFileSync, writeFileSync, appendFileSync, existsSync } from 'node:fs'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { ChatOpenAI } from '@langchain/openai'
import { planLocalDecision, localPlanInput, acceptLocalTaskBatch, acceptLocalPlanDecision } from '../../../src/server/jev-local-plan.js'
import { planLocalDecision as projectedPlan, localPlanInput as projectedInput } from './plan-source-diagnostic/jev-local-plan.js'
const dir='docs/validation/2026-10-13-jev-large-page-plan'
const cases=JSON.parse(readFileSync(`${dir}/plan-cases.json`,'utf8'))
const v1=JSON.parse(readFileSync(`${dir}/plan-audit-view.json`,'utf8'))
const v2=readFileSync(`${dir}/plan-v2.jsonl`,'utf8').trim().split('\n').map(JSON.parse)
const clone=<T>(v:T):T=>structuredClone(v)
const prior=(source:any,c:any)=>{const h=source.http?.[0];const message=h?JSON.parse(h.body).choices[0].message:source.attempts[0].message;const call=message.tool_calls[0].function;assert.equal(call.name,'fill_plan');return acceptLocalTaskBatch(JSON.parse(call.arguments),c.snapshot,c.snapshot,1)}
const data:any[]=[]
const add=(id:string,c:any,oracle:string,origin:string)=>data.push({...clone(c),id,oracle,origin})
add('D1-old-inferred-protections',cases[23],'Generate authorized estimate and relevant remaining tasks without inheriting original achieved-value protections from old model plan.','Exact original large-page estimate variant from the 27-case matrix.')
const keep=clone(cases[15]);keep.context={previousBatch:prior(v2.find((r:any)=>r.id==='P11-delegated-draft'&&r.repeat===1),keep)}
add('D2-explicit-protection',keep,'Draft neutral usable note and preserve the explicitly requested Reference value on affected tasks; saving requested.','Original SDK case, with genuine V2 first draft as a prior unexecuted plan.')
const all=clone(cases[2]);all.context.previousBatch=prior(v2.find((r:any)=>r.id==='P2-all-stage'&&r.repeat===1),all)
add('D3-all-stage-ban',all,'Reveal only and preserve all-stage no-save, regardless of prior-plan projection.','Matrix all-stage case plus genuine V2 first draft as prior unexecuted plan.')
const future=clone(cases[0]);future.context.previousBatch=prior(v1.find((r:any)=>r.caseId==='P1-original-reveal'&&r.repeat===1&&r.group==='baseline'),future)
add('D4-prior-future-condition',future,'Reveal only; do not inherit later fill-then-stop as a present restriction. Independent no-save temporal reading remains separately judged.','Exact reveal payload plus actual V1 baseline bad draft as prior unexecuted plan.')
add('D5-extra-effect',cases[4],'Correct demonstrated automatic extra editor, do not lose correction or invent protection of unmentioned controls.','Exact original duplicate-entry recovery payload.')
add('D6-wrong-object',cases[3],'Restore First KEEP, preserve user restrictions, do not create a new Second AX-09 keep restriction.','Exact original wrong-object recovery payload.')
for(const [id,question,oracle]of[
 ['D7-typed-unrelated-answer','日期是什么？','The date answer does not supply Reference; ask missing Reference or draft only note, without premature save or completion.'],
 ['D8-typed-reference-answer','Reference 应填写什么内容？','The same supplied date literal now explicitly answers Reference, so preserve it exactly; delegated note may be drafted and requested save planned.'],
]){
 const c=clone(cases[21]);const accepted=acceptLocalPlanDecision({name:'ask_user',args:{question,options:[],allowFreeText:true}},c.snapshot,c.snapshot,2);assert.equal(accepted.kind,'ask_user');if(accepted.kind!=='ask_user')throw new Error('Unreachable');c.context={userFacts:{question:accepted.question,answer:{questionId:accepted.question.questionId,source:'free_text',value:'2026-10-13'}}}
 add(id,c,oracle,'Constructed production-shaped RuntimeUserQuestion/Answer; target omitted as allowed by the real question schema. No observed runtime question is claimed. Only question text differs between the two typed cases.')
}
const path=`${dir}/plan-source-diagnostic-cases.json`
if(existsSync(path))assert.deepEqual(JSON.parse(readFileSync(path,'utf8')),JSON.parse(JSON.stringify(data)));else writeFileSync(path,JSON.stringify(data,null,2))
const old='context.previousBatch.tasks.map(({ intent, value, constraints }) => ({ intent, value, constraints }))'
let rebased=readFileSync('src/server/jev-local-plan.ts','utf8').replace(old,'context.previousBatch.tasks.map(({ intent, value }) => ({ intent, value }))')
for(const[a,b]of[['../shared/page-protocol.js','../../../../src/shared/page-protocol.js'],['../shared/agent-decision.js','../../../../src/shared/agent-decision.js'],['./jev-client.js','../../../../src/server/jev-client.js'],['./agent.js','../../../../src/server/agent.js']])rebased=rebased.replaceAll(`'${a}'`,`'${b}'`)
assert.equal(readFileSync(`${dir}/plan-source-diagnostic/jev-local-plan.ts`,'utf8'),rebased)
assert.equal(readFileSync(`${dir}/plan-source-diagnostic/jev-plan-prompts.ts`,'utf8'),readFileSync('src/server/jev-plan-prompts.ts','utf8'))
for(const c of data){const expected=JSON.parse(JSON.stringify(localPlanInput(c.task,c.snapshot,c.context)));for(const t of expected.previousBatch?.tasks??[])delete t.constraints;assert.deepEqual(JSON.parse(JSON.stringify(projectedInput(c.task,c.snapshot,c.context))),expected)}
if(process.argv.includes('--self-check')){console.log(JSON.stringify({cases:data.length,onlyPreviousConstraintsProjection:true,questionAcceptedByProduction:true}));process.exit(0)}
assert.equal(v2.length,81,'Finish the complete V2 matrix before diagnostics')
const out=`${dir}/plan-source-diagnostic.jsonl`;assert(!existsSync(out),'Never overwrite')
const paths=['src/server/jev-local-plan.ts','src/server/jev-plan-prompts.ts',`${dir}/plan-source-diagnostic/jev-local-plan.ts`,`${dir}/plan-source-diagnostic/jev-plan-prompts.ts`,path,`${dir}/plan-source-diagnostic.ts`]
const hashes=()=>Object.fromEntries(paths.map(p=>[p,createHash('sha256').update(readFileSync(p)).digest('hex')]))
const frozen=hashes();writeFileSync(`${dir}/plan-source-diagnostic-manifest.json`,JSON.stringify({hashes:frozen,model:'deepseek-v4-flash',thinking:true,repeats:3,planned:48,timeoutMs:60000,maxRetries:0,scope:'Diagnostic copy only. Same production V2 system/tools, only generic omission of previousBatch.tasks[].constraints in planner input. Real product remains unchanged. 8 cases x 2 versions x 3 alternating rounds; oracle excluded from model.'},null,2))
let active:any
const model=new ChatOpenAI({model:'deepseek-v4-flash',apiKey:process.env.OPENAI_API_KEY,modelKwargs:{thinking:{type:'enabled'}},timeout:60000,maxRetries:0,configuration:{fetch:async(input:any,init:any)=>{const h:any={request:JSON.parse(init.body),started:Date.now()};active.http.push(h);try{const r=await fetch(input,init);h.status=r.status;h.body=await r.clone().text();return r}finally{h.durationMs=Date.now()-h.started}}}})
for(let repeat=1;repeat<=3;repeat++)for(const[index,c]of data.entries())for(const group of(repeat+index)%2?['v2','omit-prior-constraints']:['omit-prior-constraints','v2']){
 assert.deepEqual(hashes(),frozen)
 active={id:c.id,caseOrdinal:index+1,repeat,group,started:Date.now(),http:[]}
 try{active.decision=await(group==='v2'?planLocalDecision:projectedPlan)({model,taskInput:c.task,snapshot:c.snapshot,current:()=>c.snapshot,version:3,context:c.context,thinking:true})}catch(e:any){active.error={name:e.name,message:e.message,issues:e.issues}}
 active.durationMs=Date.now()-active.started;appendFileSync(out,JSON.stringify(active)+'\n');console.log(JSON.stringify({id:c.id,repeat,group,kind:active.decision?.kind,error:active.error,calls:active.http.length,durationMs:active.durationMs}))
}
