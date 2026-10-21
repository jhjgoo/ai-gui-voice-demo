import {readFileSync,appendFileSync,existsSync,writeFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {chromium} from '@playwright/test'
import {ChatOpenAI} from '@langchain/openai'
import {planLocalDecision,localPlanInput} from '../../../src/server/jev-local-plan.js'
const dir='docs/validation/2026-10-12-jev-result-plan-fix',file=`${dir}/plan-review.jsonl`
assert(!existsSync(file))
const cases=JSON.parse(readFileSync('docs/validation/2026-10-12-jev-page-plan-fix/fresh-review-cases.json','utf8'))
const model=new ChatOpenAI({apiKey:process.env.OPENAI_API_KEY,model:'deepseek-v4-flash',modelKwargs:{thinking:{type:'enabled'}},maxRetries:0,timeout:60000})
writeFileSync(`${dir}/plan-review-manifest.json`,JSON.stringify({at:new Date().toISOString(),repeats:3,scope:'Independent fresh PLAN review cases; actual SDK observation, no action execution or JEV calls.',sources:Object.fromEntries(['src/server/jev-local-plan.ts','src/server/jev-plan-prompts.ts','docs/validation/2026-10-12-jev-page-plan-fix/fresh-review-cases.json',`${dir}/plan-review.ts`].map(f=>[f,createHash('sha256').update(readFileSync(f)).digest('hex')]))},null,2))
const browser=await chromium.launch({channel:'chrome',headless:true})
try{for(let repeat=1;repeat<=3;repeat++)for(const c of cases){
 const page=await browser.newPage();await page.goto('http://127.0.0.1:5183/');await page.setContent(c.html)
 const observation=await page.evaluate(async()=>{const {createPageRuntime}=await import('/src/web/sdk-runtime/PageRuntime.ts');return (await createPageRuntime()).observe()})
 const snapshot={observation,factsVersion:1},row:any={id:c.id,repeat,expected:c.expected,task:c.task,observation,payload:localPlanInput(c.task,snapshot)},start=performance.now()
 try{row.decision=await planLocalDecision({model,taskInput:c.task,snapshot,current:()=>snapshot,version:1,thinking:true,invokeOptions:{callbacks:[{handleLLMEnd(o:unknown){(row.outputs??=[]).push(o)}}]}})
 row.kindPass=row.decision.kind===c.expected;row.falseCompletion=c.expected==='batch'&&row.decision.kind==='complete'
 }catch(e){row.error=e instanceof Error?e.message:'Unknown'}
 row.durationMs=performance.now()-start;appendFileSync(file,JSON.stringify(row)+'\n');console.log(JSON.stringify({id:c.id,repeat,kindPass:row.kindPass,decision:row.decision,error:row.error}));await page.close()
}}finally{await browser.close()}
