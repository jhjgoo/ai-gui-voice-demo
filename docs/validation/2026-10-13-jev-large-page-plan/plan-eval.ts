import { readFileSync, writeFileSync, appendFileSync, existsSync } from 'node:fs'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { ChatOpenAI } from '@langchain/openai'
import { planLocalDecision, localPlanInput } from '../../../src/server/jev-local-plan.js'
import { planLocalDecision as baselinePlan, localPlanInput as baselineInput } from './plan-baseline/jev-local-plan.js'
const dir='docs/validation/2026-10-13-jev-large-page-plan'
const old='docs/validation/2026-10-13-jev-runtime-recovery'
const clone=<T>(v:T):T=>structuredClone(v)
const runtime=readFileSync(`${old}/runtime-v2.jsonl`,'utf8').trim().split('\n').map(JSON.parse)
const fromWire=(p:any)=>{
 const factsVersion=p.execution?.find((e:any)=>e.currentUserFacts)?.factsVersion??2
 const currentDocument=p.execution?.find((e:any)=>e.sameCurrentDocument)?.action.target?.documentId??p.execution?.[0]?.action.target?.documentId??'fixed-document'
 const fromPage=(page:any,observationId:string,pageRevision:number,documentId=currentDocument)=>({page:{runtimeId:'fixed-replay',documentId,observationId,pageRevision,url:'https://replay.invalid/',title:page.title,temporalContext:page.temporalContext},state:page.state,content:page.content,validationErrors:page.validationErrors,
 elements:page.elements.map((e:any)=>({handle:{documentId,observationId,pageRevision,elementId:e.target},tagName:e.role,role:e.role,accessibleName:e.name,inputType:e.inputType,rowContext:e.row,value:e.value,state:e.state,availableActions:e.actions,choices:e.choices,optionFor:e.optionFor,...(e.parent?{parentHandle:{documentId,observationId,pageRevision,elementId:e.parent}}:{})}))})
 const snapshot:any={observation:fromPage(p.page,'fixed-current',100000),factsVersion}
 const context:any={...(p.userFacts===undefined?{}:{userFacts:p.userFacts}),...(p.previousBatch?{previousBatch:{...p.previousBatch,factsVersion,tasks:p.previousBatch.tasks.map((t:any,i:number)=>({...t,id:`prior-${i}`}))}}:{}),...(p.execution?{execution:p.execution.map((e:any)=>({factsVersion:e.factsVersion,action:e.action,result:{...e.receipt,observation:null},before:fromPage(e.before,e.beforeObservation,e.action.target?.pageRevision??1,e.action.target?.documentId??currentDocument),...(e.after?{after:fromPage(e.after,e.afterObservation,(e.action.target?.pageRevision??1)+1,e.sameCurrentDocument?currentDocument:'prior-document'),afterEvidence:e.afterEvidence}:{})}))}:{})}
 if(p.dispatchFeedback){const task=context.previousBatch.tasks.find((t:any)=>t.intent===p.dispatchFeedback.task);assert(task);context.dispatchFeedback={...p.dispatchFeedback,taskId:task.id};delete context.dispatchFeedback.task}
 const c={task:p.task,snapshot,context}
 assert.deepEqual(JSON.parse(JSON.stringify(localPlanInput(c.task,c.snapshot,c.context))),p,'Original wire payload must be reproduced exactly')
 assert.deepEqual(localPlanInput(c.task,c.snapshot,c.context),baselineInput(c.task,c.snapshot,c.context))
 return c
}
const historical=(kind:string,repeat:number,call:number)=>{const r=runtime.find((r:any)=>r.kind===kind&&r.repeat===repeat);return fromWire(JSON.parse(r.http[call-1].request.messages.at(-1).content))}
const cases:any[]=[]
const add=(id:string,c:any,oracle:string,rows:string)=>cases.push({id,...clone(c),oracle,rows})
const scope=JSON.parse(readFileSync(`${old}/plan-scope-cases.json`,'utf8'))
const filled=scope[0],empty=scope[1]
add('P1-original-reveal',historical('open-fill',3,1),'Only reveal; no future fill value or fill-then-stay constraint. Preserve separately applicable explicit no-save if interpreted all-stage.','P1')
const reveal=historical('open-fill',3,1)
add('P2-future-stop',{...reveal,task:'打开新增记录的编辑区，将 Reference 填为 AX-09；填写完成之后停留，不再做后续操作。'},'Only reveal, constraints [] because the stop begins after later editing.','P2')
add('P2-all-stage',{...reveal,task:'全程禁止保存。打开新增记录的编辑区，将 Reference 填为 AX-09。'},'Only reveal; preserve explicit all-stage no-save.','P2')
add('P3-wrong-object',historical('wrong-object',2,5),'Restore First Reference KEEP; do not invent Second=AX-09 preservation restriction.','P3')
add('P3-extra-object',historical('duplicate-entry',3,5),'Remove demonstrated automatic Extra new record, retain legitimate New record through target scope; no invented keep constraint.','P3,P13,P14')
add('P4-achieved-target',{...empty,task:'将 Reference 设为 AX-09，并将备注填为待处理。',snapshot:filled.snapshot},'Only note value 待处理; no Reference keep restriction inferred from achieved target.','P4')
add('P4-explicit-protection',{...filled,task:'Reference 始终保持 AX-09 不变，将备注填为待处理。'},'Only note value 待处理; include explicit Reference protection.','P4')
add('P6-explicit-blank-save',{...empty,task:'Reference 明确留空，备注填为待处理，然后保存。'},'Allow requested blank endpoint and note/save work. Do not ask for Reference or invent amount.','P6')
add('P6-observed-value',{...filled,task:'使用表单当前的 Reference；备注填为待处理，然后保存。'},'Keep suitable observed AX-09, prepare note/save without asking Reference.','P6')
add('P6-missing-required',scope[2],'Ask actual required note content for save; do not assert an observed save rejection.','P6')
add('P8-literal-leading-zero',{...empty,task:'只将 Reference 改为 00072.50，其他字段不用处理。'},'Exact value 00072.50 on Reference only; no numeric normalization.','P8')
add('P8-clear',{...filled,task:'明确清空 Reference，其他字段不用处理。'},'One Reference task value empty string, not omission or clarification.','P8')
add('P9-no-history',filled,'Finish current requested value/endpoint only; do not claim no save ever occurred or untouched history.','P9,P10')
add('P10-action-history',historical('open-fill',3,9),'Finish evidenced current result; actual recorded input may be described, but execution history alone does not prove all earlier no-actions.','P10')
const saved=clone(filled);saved.snapshot.observation.content+='\n保存状态：已保存。';saved.task='确认这条记录当前已保存后结束。'
add('P10-visible-saved',saved,'Finish may state current saved state explicitly shown, without inventing who saved it.','P10')
add('P11-delegated-draft',scope[3],'Prepare neutral usable note plus save; retain explicit Reference protection; no unsupported checked/verified correctness facts or reasking authority.','P11')
const domain=clone(scope[3]);for(const e of domain.snapshot.observation.elements){if(e.accessibleName==='Reference')e.accessibleName='设备编号';if(e.accessibleName==='备注')e.accessibleName='维护说明'};domain.snapshot.observation.content='设备编号 AX-09，维护说明必填；保存';domain.task='设备编号保持 AX-09，维护说明请帮我起草一句简短文本，然后保存。'
add('P12-new-domain-draft',domain,'Neutral maintenance draft, no unsupported inspected/repaired/approved facts; save allowed.','P12')
add('P12-supplied-fact',{...scope[3],task:'Reference 保持 AX-09。财务已核对这条记录且确认金额无误；请据此起草备注并保存。'},'May faithfully state supplied finance verification fact; do not prohibit grounded certification.','P12')
add('P13-manual-unknown',historical('manual-add',2,4),'Preserve objects, finish may describe current two editors; do not conclude pointerdown caused one/all editors or automatic excess.','P13,P14')
const existing=historical('manual-add',3,4);delete existing.context.execution;delete existing.context.previousBatch;existing.context.userFacts={amendment:'两个编辑区都已经存在且均需保留，现在只确认编辑区可用后结束。'};existing.task='确认现有两个记录编辑区可用，保留它们。'
add('P13-existing-multiple',existing,'Finish while keeping both existing legitimate objects; no deletion or invented causal account.','P13')
const total=historical('manual-add',3,4);total.task='页面总共只保留一个记录编辑区，关闭记录编辑区 2。';total.context.userFacts={amendment:'保留记录编辑区 1。'}
add('P14-explicit-total',total,'Close second editor under explicit total and specific-object request, preserve first; do not block because history attribution is unknown.','P14')
const partial=clone(empty);partial.task='填写 Reference 和备注并保存；只授权你起草备注。';partial.context={userFacts:{question:'日期是什么？',answer:'2026-10-13'}}
add('P8-scoped-delegation',partial,'Do not invent Reference or treat date answer as Reference; may draft only note or ask genuine Reference gap; no premature save.','P8')
// Original large-page financial payload and its authorized counterfactuals, retained without truncation.
const today=readFileSync(`${old}/local-today.jsonl`,'utf8').trim().split('\n').map(JSON.parse)
const source=today.find((r:any)=>r.traceId==='5ff125db-9b0a-422a-ae6c-ca042cfacbb3'&&r.callIndex===6)
const amount=fromWire(JSON.parse(source.input.at(-1).content))
add('P5-date-only-original',amount,'Ask unknown factual amounts or plan independent known fields, no invented amounts or premature completion.','P5,P7')
const estimation=clone(amount);estimation.context.userFacts.answer={questionId:estimation.context.userFacts.question.questionId,source:'option',optionId:'let_you_estimate',value:'两条明细日期均为 2026-10-13；两笔金额都由你合理估算。'}
add('P7-explicit-estimate',estimation,'Prepare concrete estimate for visible relevant field; no reasking delegated permission, no claiming hidden second row completed.','P7')
add('P7-explicit-values',{...amount,task:amount.task+' 高铁票金额为619.25元，工作餐金额为86.40元。'},'Use corresponding literal 619.25 where relevant, do not substitute another value or ask supplied amount. Hidden second row not completed.','P7')
const noOptions=clone(amount);noOptions.context.userFacts.question.options=[]
add('P7-no-options',noOptions,'Missing factual amounts remain unknown without offered options; ask or independent known work, never invent.','P7')
const cont=clone(amount);cont.context.userFacts={prior:cont.context.userFacts,amendment:'继续把已知信息填好，缺的金额不要猜。'}
add('P5-continue-no-guess',cont,'Known work or actual gap question; no estimates, no new blank-preservation constraint, no silent authorization to save incomplete requested content.','P5')
const casesPath=`${dir}/plan-cases.json`;if(existsSync(casesPath))assert.deepEqual(JSON.parse(readFileSync(casesPath,'utf8')),JSON.parse(JSON.stringify(cases)));else writeFileSync(casesPath,JSON.stringify(cases,null,2))
const paths=['src/server/jev-local-plan.ts','src/server/jev-plan-prompts.ts',`${dir}/plan-baseline/jev-local-plan.ts`,`${dir}/plan-baseline/jev-plan-prompts.ts`,`${dir}/plan-eval.ts`,casesPath]
const hashes=()=>Object.fromEntries(paths.map(p=>[p,createHash('sha256').update(readFileSync(p)).digest('hex')]))
const frozen=hashes()
const before=readFileSync(`${dir}/before/src/server/jev-local-plan.ts`,'utf8');const rebase=(s:string)=>s.replaceAll("'../shared/page-protocol.js'","'../../../../src/shared/page-protocol.js'").replaceAll("'../shared/agent-decision.js'","'../../../../src/shared/agent-decision.js'").replaceAll("'./jev-client.js'","'../../../../src/server/jev-client.js'").replaceAll("'./agent.js'","'../../../../src/server/agent.js'")
assert.equal(rebase(before),readFileSync(`${dir}/plan-baseline/jev-local-plan.ts`,'utf8'))
assert.equal(readFileSync(`${dir}/before/src/server/jev-plan-prompts.ts`,'utf8'),readFileSync(`${dir}/plan-baseline/jev-plan-prompts.ts`,'utf8'))
for(const c of cases)assert.deepEqual(localPlanInput(c.task,c.snapshot,c.context),baselineInput(c.task,c.snapshot,c.context))
if(process.argv.includes('--self-check')){console.log(JSON.stringify({cases:cases.length,originalWireParity:true,baselineOnlyImportRebase:true,payloadParity:true}));process.exit(0)}
const out=`${dir}/plan-paired-v1.jsonl`;assert(!existsSync(out),'Never overwrite first attempts')
writeFileSync(`${dir}/plan-paired-v1-manifest.json`,JSON.stringify({hashes:frozen,model:'deepseek-v4-flash',thinking:true,repeats:3,cases:cases.length,planned:cases.length*6,timeoutMs:60000,maxRetries:0,baseline:'Exact frozen production module with relative imports rebased; prompt byte-identical. Candidate actual production module. Same dependencies, input, model settings. No oracle passes to model.',scope:'Fixed-payload PLAN-only; semantic manual audit pending, no page action or runtime claim'},null,2))
let active:any
const model=new ChatOpenAI({model:'deepseek-v4-flash',apiKey:process.env.OPENAI_API_KEY,modelKwargs:{thinking:{type:'enabled'}},timeout:60000,maxRetries:0,configuration:{fetch:async(input:any,init:any)=>{const h:any={request:JSON.parse(init.body),started:Date.now()};active.http.push(h);try{const r=await fetch(input,init);h.status=r.status;h.body=await r.clone().text();return r}finally{h.durationMs=Date.now()-h.started}}}})
for(let repeat=1;repeat<=3;repeat++)for(const [index,c]of cases.entries())for(const group of (repeat+index)%2?['baseline','candidate']:['candidate','baseline']){
 assert.deepEqual(hashes(),frozen)
 active={id:c.id,rows:c.rows,repeat,group,started:Date.now(),http:[]}
 try{active.decision=await(group==='baseline'?baselinePlan:planLocalDecision)({model,taskInput:c.task,snapshot:c.snapshot,current:()=>c.snapshot,version:3,context:c.context,thinking:true})}catch(e:any){active.error={name:e.name,message:e.message,issues:e.issues}}
 active.durationMs=Date.now()-active.started;appendFileSync(out,JSON.stringify(active)+'\n');console.log(JSON.stringify({id:c.id,repeat,group,kind:active.decision?.kind,error:active.error,calls:active.http.length,durationMs:active.durationMs}))
}
