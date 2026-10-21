import { readFileSync, writeFileSync, appendFileSync, existsSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { z } from 'zod'
import { ChatOpenAI } from '@langchain/openai'
import { HumanMessage, SystemMessage } from '@langchain/core/messages'
import { planTool, planPatchTool } from '../../src/server/jev-fill-controller.js'
import { taskMaterialSchema, taskPatchSchema, taskGapSchema } from '../../src/server/task-material.js'
import { jevPlanPrompt, jevPlanPatchPrompt } from '../../src/server/jev-plan-prompts.js'
import { checkPlanOutput } from '../../scripts/evaluate-jev-plan.js'
const root = '.logs/jev-staged-20260929/'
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
cases.push({id:'five-field-edit-only',stage:'initial',payload:JSON.parse(readFileSync(root+'five-field-plan-input.json','utf8')),checks:{requiredValues:['上海客户交流差旅申请','1234.50','华东科技有限公司','市场部','客户体验提升项目'],counts:{gaps:0},allowedCompletions:['field_state']}});
const grounded = (text: string) => text;
const valueSchema = taskMaterialSchema.shape.values.element;
const goalSchema = taskMaterialSchema.shape.goals.element.extend({completion:z.enum(['field_state','object_state']).optional().describe('field_state: filling or changing fields, including selecting existing entities, regardless of how many fields or which form owns them. This requires field and selection readback, not a saved record. If no save/create is requested, remaining ready for review or stopping before submission is an execution constraint, not an object_state result. object_state: the user requests a saved/created record or an observable structural change, beyond field edits. The form itself being an object does not make field edits object_state.')});
const candidateSchemas = {initial:taskMaterialSchema.extend({values:z.array(valueSchema).max(64),goals:z.array(goalSchema).min(1).max(64)}),patch:taskPatchSchema.extend({values:z.array(valueSchema).max(64),goals:z.array(goalSchema).max(64)})};
const dataset={cases,fixtures:original.fixtures,initial:jevPlanPrompt,patch:jevPlanPatchPrompt,candidateInitial:grounded(jevPlanPrompt),candidatePatch:grounded(jevPlanPatchPrompt)}
writeFileSync(root+'completion-scope-dataset.json',JSON.stringify(dataset,null,2))
const out=root+'completion-scope-results.jsonl';if(existsSync(out))throw Error('Output exists')
const hash=(p:string)=>createHash('sha256').update(readFileSync(p)).digest('hex')
writeFileSync(root+'completion-scope-manifest.json',JSON.stringify({model:'deepseek-v4-flash',thinking:false,source:Object.fromEntries(['src/server/jev-fill-controller.ts','src/server/task-material.ts','src/server/jev-plan-prompts.ts',root+'completion-scope-dataset.json'].map(p=>[p,hash(p)])),requests:54,scope:'completion description only; preserve entity value description; no schema validation changes'},null,2))
if(!process.argv.includes('--live')){console.log('dry-run 9 cases x 2 arms x 3 repeats = 54');process.exit(0)}
const model = new ChatOpenAI({model:'deepseek-v4-flash',maxRetries:0,modelKwargs:{thinking:{type:'disabled'}}})
const schedule=Array.from({length:3},(_,repeat)=>cases.flatMap((row,i)=>((repeat+i)%2?['candidate','baseline']:['baseline','candidate']).map(arm=>({row,repeat,arm})))).flat()
let cursor=0;let count=0
await Promise.all(Array.from({length:4},async()=>{while(cursor<schedule.length){
 const {row,repeat,arm}=schedule[cursor++]!; const patch=row.stage==='patch';const tool=patch?planPatchTool:planTool
 const request=structuredClone(row.payload); if(row.materialFixture)request.material=structuredClone(original.fixtures[row.materialFixture])
 const selected={name:tool.name,description:tool.description,schema:arm==='candidate'?candidateSchemas[patch?'patch':'initial']:tool.schema}
 const t=performance.now();let result:any
 try{const response=await model.bindTools([selected],{tool_choice:tool.name}).invoke([new SystemMessage(arm==='candidate'?grounded(patch?jevPlanPatchPrompt:jevPlanPrompt):(patch?jevPlanPatchPrompt:jevPlanPrompt)),new HumanMessage(JSON.stringify(request))],{signal:AbortSignal.timeout(90000)})
 result={caseId:row.id,arm,repeat,durationMs:performance.now()-t,input:request,output:response.tool_calls,usage:response.usage_metadata,...checkPlanOutput(row,response.tool_calls??[],original.fixtures)}
 }catch(e){result={caseId:row.id,arm,repeat,error:e instanceof Error?e.name:'unknown'}}
 appendFileSync(out,JSON.stringify(result)+'\n');console.log(++count, row.id, arm, result.structuralValid,result.semanticFailures)
}}))
