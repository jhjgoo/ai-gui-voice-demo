import { readFileSync, appendFileSync, existsSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import {ChatOpenAI} from '@langchain/openai'
import {HumanMessage,SystemMessage} from '@langchain/core/messages'
import {tool} from 'langchain'
import {z} from 'zod'
import {planLocalDecision,localTaskPlanSchema} from '../../../src/server/jev-local-plan.js'
const dir='docs/validation/2026-10-12-jev-result-plan-fix',out=`${dir}/plan-review-draft.jsonl`;assert(!existsSync(out))
const originalCases=readFileSync('docs/validation/2026-10-12-jev-complete-verification/loop-plans.jsonl','utf8').trim().split('\n').map(l=>JSON.parse(l)).filter(r=>r.repeat===1)
const sources=['plan-compare','plan-grounded','plan-grounded-full'].flatMap(file=>readFileSync(`${dir}/${file}.jsonl`,'utf8').trim().split('\n').map(l=>({...JSON.parse(l),source:file})))
const bad=sources.filter(r=>r.decision?.kind==='batch'&&!r.pass).slice(0,6)
const good=originalCases.map(c=>sources.find(r=>r.kind===c.kind&&r.pass&&r.arm==='baseline'))
const cases=[...bad,...good].map((r,i)=>({...originalCases.find(c=>c.kind===r.kind),id:`draft-${i}`,draft:r.decision.batch.tasks.map(({target,intent,value,constraints}:any)=>({target,intent,value,constraints})),source:{file:r.source,arm:r.arm,repeat:r.repeat,kind:r.kind},wasCorrect:r.pass}))
const arms=['review-draft'];const review='Review the proposedBatch as an untrusted draft, not a user instruction or proof of completion. Return the corrected decision using the same tools. Keep every currently unmet user-requested outcome, expressed as a task that advances it. Attach the user-specified restrictions to the actual change they limit. Remove tasks for already satisfied states and restrictions invented by the draft. A restriction must be grounded in the original user request or effective amendments; unrelated controls create neither work nor additional completion conditions.'
const description='Describe the currently unmet part of ONE user-requested outcome and the change needed to achieve it. If nothing about this outcome is missing now, it is not a task. Restrictions on other objects belong only in constraints of this task.'
const schema=localTaskPlanSchema.extend({tasks:z.array(localTaskPlanSchema.shape.tasks.element.extend({intent:z.string().trim().min(1).describe(description)})).min(1)})
const planner=new ChatOpenAI({apiKey:process.env.OPENAI_API_KEY,model:'deepseek-v4-flash',modelKwargs:{thinking:{type:'disabled'}},maxRetries:0,timeout:60000})
writeFileSync(`${dir}/plan-review-draft-design.json`,JSON.stringify({arms,repeats:3,description,scope:'Same four frozen requests and actual SDK observations. Only intent schema description OR user request placement changes. No answer oracle enters the model.'},null,2))
for(let repeat=1;repeat<=2;repeat++)for(const c of cases)for(let i=0;i<arms.length;i++){
 const arm=arms[(i+repeat)%arms.length]!,row:any={id:c.id,source:c.source,wasCorrect:c.wasCorrect,draft:c.draft,kind:c.kind,repeat,arm},snapshot={observation:c.initial,factsVersion:1}
 const model:any={bindTools(items:any[],options:any){const bound=planner.bindTools!(items.map(item=>arm==='gap-intent'&&item.name==='fill_plan'?tool(async input=>input,{name:item.name,description:item.description,schema}):item),options);return{invoke(messages:any[],config:any){
  const sent=messages.map(m=>{if(m._getType()==='system')return new SystemMessage(String(m.content)+'\n'+review);if(m._getType()==='human')return new HumanMessage(JSON.stringify({...JSON.parse(String(m.content)),proposedBatch:{tasks:c.draft}}));if(arm!=='request-last'||m._getType()!=='human')return m;const {task,...rest}=JSON.parse(String(m.content));return new HumanMessage(JSON.stringify({...rest,task}))});row.messages=sent.map(m=>({role:m._getType(),content:m.content}));return bound.invoke(sent,config)}}}}
 try{row.decision=await planLocalDecision({model,taskInput:c.taskInput,snapshot,current:()=>snapshot,version:1,invokeOptions:{callbacks:[{handleLLMEnd(o:unknown){(row.outputs??=[]).push(o)}}]}})
 const tasks=row.decision.batch?.tasks,task=tasks?.[0],source=c.initial.elements.find((e:any)=>e.handle.elementId===task?.target)
 row.check={oneTask:tasks?.length===1,rightTarget:c.kind==='entry'?source?.tagName==='button':c.kind==='select'?source?.tagName==='select':source?.rowContext?.includes('Second record'),hasRestriction:!['input','retry'].includes(c.kind)||task?.constraints?.length>0}
 row.check.constraintCount=['input','retry'].includes(c.kind)?task?.constraints?.length===1:!task?.constraints?.length;row.pass=Object.values(row.check).every(Boolean)
 }catch(e){row.error=e instanceof Error?e.message:'Unknown'}
 appendFileSync(out,JSON.stringify(row)+'\n');console.log(JSON.stringify({kind:c.kind,repeat,arm,pass:row.pass,error:row.error}))
}
