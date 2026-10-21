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
const grounded = (text: string) => text.replace('For an EXISTING object being edited, text used only to locate that object stays in objectRef; do not turn it into a field edit.', 'For an EXISTING object being edited, text used only to locate that object stays in objectRef; do not turn it into a field edit. This differs from assigning an existing entity to a field: its requested name or identifier IS the desired field value and needs a valueRef and fieldIntent. Preserve the full literal supplied by the user, even when it resembles example data; do not shorten it to a search keyword, reinterpret it as a category, or invent an identity gap. Whether the requested entity exists in the options is for Dispatch to observe, not for PLAN to assume.');
const dataset={cases,fixtures:original.fixtures,initial:jevPlanPrompt,patch:jevPlanPatchPrompt,candidateInitial:grounded(jevPlanPrompt),candidatePatch:grounded(jevPlanPatchPrompt)}
writeFileSync(root+'entity-role-dataset.json',JSON.stringify(dataset,null,2))
const out=root+'entity-role-results.jsonl';if(existsSync(out))throw Error('Output exists')
const hash=(p:string)=>createHash('sha256').update(readFileSync(p)).digest('hex')
writeFileSync(root+'entity-role-manifest.json',JSON.stringify({model:'deepseek-v4-flash',thinking:false,source:Object.fromEntries(['src/server/jev-fill-controller.ts','src/server/task-material.ts','src/server/jev-plan-prompts.ts',root+'entity-role-dataset.json'].map(p=>[p,hash(p)])),requests:48,scope:'distinguish existing owner locator from desired selected entity value; schema unchanged'},null,2))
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
