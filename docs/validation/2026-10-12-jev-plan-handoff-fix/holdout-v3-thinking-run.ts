import {readFileSync,writeFileSync,appendFileSync,existsSync} from 'node:fs'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {ChatOpenAI} from '@langchain/openai'
import {planLocalDecision,localPlanInput} from '../../../src/server/jev-local-plan.js'
const dir='docs/validation/2026-10-12-jev-plan-handoff-fix'
const out=`${dir}/holdout-v3-thinking-results.jsonl`,wire=`${dir}/holdout-v3-thinking-wire.jsonl`
for(const f of[out,wire,`${dir}/holdout-v3-thinking-manifest.json`])assert(!existsSync(f),`Will not overwrite ${f}`)
const sha=(f:string)=>createHash('sha256').update(readFileSync(f)).digest('hex')
const cases=JSON.parse(readFileSync(`${dir}/holdout-cases.json`,'utf8'))
assert.equal(cases.length,12)
const files=['src/server/jev-local-plan.ts','src/server/jev-plan-prompts.ts','src/shared/agent-decision.ts',`${dir}/holdout-cases.json`,`${dir}/holdout-oracles.md`,`${dir}/holdout-v3-thinking-run.ts`]
const manifest={startedAt:new Date().toISOString(),model:'deepseek-v4-flash',thinking:true,modelKwargs:{thinking:{type:'enabled'}},tool_choice:'auto',maxLogicalCalls:12,maxWireCalls:24,logicalDeadlineMs:60000,scope:'Development regression on same frozen 12 cases. v3 changes required constraints and observe_page tool together. Thinking enabled + auto unchanged. No live browser or task execution. PHF-12 previous intent is synthetic.',sources:Object.fromEntries(files.map(f=>[f,sha(f)])),sourceSnapshots:Object.fromEntries(files.filter(f=>f.endsWith('.ts')).map(f=>[f,readFileSync(f,'utf8')]))}
writeFileSync(`${dir}/holdout-v3-thinking-manifest.json`,JSON.stringify(manifest,null,2)+'\n')
let active:any,wireCount=0
const capturedFetch:typeof fetch=async(input,init)=>{
 if(wireCount>=24)throw new Error('Independent test wire budget exhausted')
 const n=++wireCount,startedAt=new Date().toISOString(),start=performance.now()
 const body=init?.body ?? (input instanceof Request?await input.clone().text():undefined)
 const rec:any={id:active.id,wire:n,startedAt,url:input instanceof Request?input.url:String(input),requestBody:typeof body==='string'?body:String(body)}
 try{const response=await fetch(input,init);rec.status=response.status;rec.responseBody=await response.clone().text();return response}
 catch(e){rec.error=e instanceof Error?e.message:String(e);throw e}
 finally{rec.durationMs=performance.now()-start;active.wires.push(n);appendFileSync(wire,JSON.stringify(rec)+'\n')}
}
const model=new ChatOpenAI({apiKey:process.env.OPENAI_API_KEY,model:'deepseek-v4-flash',modelKwargs:{thinking:{type:'enabled'}},maxRetries:0,timeout:60000,configuration:{fetch:capturedFetch}})
for(const c of cases){
 const row:any={id:c.id,startedAt:new Date().toISOString(),request:c.request,expected:c.expected,outputs:[],wires:[]};active=row;const start=performance.now()
 try{
  for(const f of files)assert.equal(sha(f),manifest.sources[f],`Frozen source changed: ${f}`)
  assert.equal(sha(c.observationSource.file),c.observationSource.sha256)
  const snapshot={observation:c.observation,factsVersion:1};row.payload=localPlanInput(c.request,snapshot,c.context)
  for(const key of['expected','necessaryTasks','allowedConstraints','forbidden','oracle'])assert(!(key in row.payload))
  row.decision=await planLocalDecision({model,taskInput:c.request,snapshot,current:()=>snapshot,context:c.context,version:1,thinking:true,signal:AbortSignal.timeout(60000),invokeOptions:{callbacks:[{handleLLMEnd(o:unknown){row.outputs.push(o)}}]}})
  row.kindPass=row.decision.kind===c.expected
 }catch(e){row.error={name:e instanceof Error?e.name:'Unknown',message:e instanceof Error?e.message:String(e)}}
 row.durationMs=performance.now()-start;appendFileSync(out,JSON.stringify(row)+'\n');console.log(JSON.stringify({id:row.id,kind:row.decision?.kind,kindPass:row.kindPass,wires:row.wires.length,error:row.error}))
}
writeFileSync(`${dir}/holdout-v3-thinking-run-summary.json`,JSON.stringify({finishedAt:new Date().toISOString(),logicalCalls:cases.length,wireCalls:wireCount,hashes:Object.fromEntries([out,wire,`${dir}/holdout-v3-thinking-manifest.json`].map(f=>[f,sha(f)]))},null,2)+'\n')
