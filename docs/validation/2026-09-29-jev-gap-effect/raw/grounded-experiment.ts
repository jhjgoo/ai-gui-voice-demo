import { readFileSync, writeFileSync, appendFileSync, existsSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { z } from 'zod'
import { ChatOpenAI } from '@langchain/openai'
import { HumanMessage, SystemMessage } from '@langchain/core/messages'
import { planTool, planPatchTool } from '../../src/server/jev-fill-controller.js'
import { taskMaterialSchema, taskPatchSchema, taskGapSchema } from '../../src/server/task-material.js'
import { jevPlanPrompt, jevPlanPatchPrompt } from '../../src/server/jev-plan-prompts.js'
import { checkPlanOutput } from '../../scripts/evaluate-jev-plan.js'
const root = '.logs/jev-gap-effect-20260929/'
const original = JSON.parse(readFileSync('testing/requirements/2026-09-21-jev-mode/2026-09-28-jev-plan-eval.json','utf8'))
const log = (folder: string, file: string) => {
 const doc = JSON.parse(readFileSync(folder+'/'+file,'utf8'))
 return readFileSync(folder+'/'+doc.modelLog.split('/').at(-1),'utf8').trim().split('\n').map(l=>JSON.parse(l))
}
const search = log('docs/validation/2026-09-29-jev-editable-search/raw','live.json').find(x=>x.purpose==='jev_plan')
const diagnostic = log('docs/validation/2026-09-29-jev-matrix-audit/raw','diagnostic.json')
const action = diagnostic.find(x=>x.purpose==='jev_plan' && x.sessionId.includes('unknown-dispatch-result-1-'))
const payload = (x:any) => JSON.parse(x.input.find((m:any)=>m.type==='HumanMessage').content)
const cases:any[] = [
 {id:'search-exact',stage:'initial',payload:payload(search),checks:{requiredValues:['上海示例供应商'],counts:{gaps:0},allowedCompletions:['field_state']}},
 {id:'action-only',stage:'initial',payload:payload(action),checks:{counts:{values:0,gaps:0},allowedCompletions:['object_state']}},
 ...['PLAN-EVAL-03','PLAN-EVAL-04','PLAN-EVAL-07','PLAN-EVAL-08','PLAN-EVAL-09','PLAN-EVAL-14'].map(id=>structuredClone(original.cases.find((r:any)=>r.id===id))),
]
cases.find(r=>r.id==='PLAN-EVAL-03').checks={requiredValues:['2026-09-26'],counts:{gaps:0},valueBounds:[{source:'agent-estimate',min:100,max:300,integer:true}]}
cases.find(r=>r.id==='PLAN-EVAL-04').checks={requiredValues:['2026-09-26'],counts:{gaps:1}}
cases.find(r=>r.id==='PLAN-EVAL-07').checks={requiredValues:['海岚科技'],counts:{gaps:0},allowedCompletions:['field_state']}
cases.find(r=>r.id==='PLAN-EVAL-08').checks={requiredValues:['季度检查'],counts:{gaps:0},allowedCompletions:['field_state']}
cases.find(r=>r.id==='PLAN-EVAL-09').checks={requiredValues:['路由器'],counts:{gaps:1}}
const description='A blocking task-content gap: use only when a needed user fact or prepared value is genuinely unavailable. This is not a to-do list or a statement that the goal has not yet been completed. Hidden fields, unopened options, unobserved search results, and later selection verification are work for Dispatch, not gaps. Do not add a gap for an action-only request merely because the entry has not yet been opened. Preserve real unknown user facts and their questions; never fill them by guessing.'
const gaps = z.array(taskGapSchema.describe(description)).max(64)
const candidateSchemas={initial:taskMaterialSchema.extend({gaps}),patch:taskPatchSchema.extend({gaps})}
const grounded = (text: string) => text.replace('A gap is genuinely missing information needed for a specific goal.', 'A gap is a missing content dependency grounded in either an attribute the user explicitly requested but left unspecified, or a required field actually observed on the page. Do not infer a required record schema from generic words such as create or record. A request with no content values and no observed required fields can be an executable structural goal with empty values and gaps. Dispatch reveals later controls; if a real required value is then discovered, PLAN can prepare or ask for it at that time.')
const dataset={cases,fixtures:original.fixtures,initial:jevPlanPrompt,patch:jevPlanPatchPrompt,candidateInitial:grounded(jevPlanPrompt),candidatePatch:grounded(jevPlanPatchPrompt)}
writeFileSync(root+'grounded-dataset.json',JSON.stringify(dataset,null,2))
const out=root+'grounded-results.jsonl';if(existsSync(out))throw Error('Output exists')
const hash=(p:string)=>createHash('sha256').update(readFileSync(p)).digest('hex')
writeFileSync(root+'grounded-manifest.json',JSON.stringify({model:'deepseek-v4-flash',thinking:false,source:Object.fromEntries(['src/server/jev-fill-controller.ts','src/server/task-material.ts','src/server/jev-plan-prompts.ts',root+'grounded-dataset.json'].map(p=>[p,hash(p)])),requests:48,scope:'ground missing-content dependency in user request or observed required fields; tool schema unchanged'},null,2))
if(!process.argv.includes('--live')){console.log('dry-run 8 cases x 2 arms x 3 repeats = 48');process.exit(0)}
const model = new ChatOpenAI({model:'deepseek-v4-flash',maxRetries:0,modelKwargs:{thinking:{type:'disabled'}}})
const schedule=Array.from({length:3},(_,repeat)=>cases.flatMap((row,i)=>((repeat+i)%2?['candidate','baseline']:['baseline','candidate']).map(arm=>({row,repeat,arm})))).flat()
let cursor=0;let count=0
await Promise.all(Array.from({length:4},async()=>{while(cursor<schedule.length){
 const {row,repeat,arm}=schedule[cursor++]!; const patch=row.stage==='patch';const tool=patch?planPatchTool:planTool
 const request=structuredClone(row.payload); if(row.materialFixture)request.material=structuredClone(original.fixtures[row.materialFixture])
 const selected={name:tool.name,description:tool.description,schema:tool.schema}
 const t=performance.now();let result:any
 try{const response=await model.bindTools([selected],{tool_choice:tool.name}).invoke([new SystemMessage(arm==='candidate'?grounded(patch?jevPlanPatchPrompt:jevPlanPrompt):(patch?jevPlanPatchPrompt:jevPlanPrompt)),new HumanMessage(JSON.stringify(request))],{signal:AbortSignal.timeout(90000)})
 result={caseId:row.id,arm,repeat,durationMs:performance.now()-t,input:request,output:response.tool_calls,usage:response.usage_metadata,...checkPlanOutput(row,response.tool_calls??[],original.fixtures)}
 }catch(e){result={caseId:row.id,arm,repeat,error:e instanceof Error?e.name:'unknown'}}
 appendFileSync(out,JSON.stringify(result)+'\n');console.log(++count, row.id, arm, result.structuralValid,result.semanticFailures)
}}))
