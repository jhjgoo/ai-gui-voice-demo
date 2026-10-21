import {readFileSync,appendFileSync,writeFileSync,existsSync} from 'node:fs'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {chromium} from '@playwright/test'
import {ChatOpenAI} from '@langchain/openai'
import {planLocalDecision,localPlanInput} from '../../../src/server/jev-local-plan.js'
const dir='docs/validation/2026-10-12-jev-plan-runtime'
const cases=JSON.parse(readFileSync(`${dir}/plan-stage-object-controls.json`,'utf8')).cases
const output=`${dir}/plan-phase.jsonl`;assert(!existsSync(output))
const files=[`${dir}/plan-phase.ts`,`${dir}/plan-stage-object-controls.json`,'src/server/jev-local-plan.ts','src/server/jev-plan-prompts.ts','src/web/sdk-runtime/PageRuntime.ts']
const hashes=()=>Object.fromEntries(files.map(p=>[p,createHash('sha256').update(readFileSync(p)).digest('hex')]))
const frozen=hashes();writeFileSync(`${dir}/plan-phase-manifest.json`,JSON.stringify({sources:frozen,repeats:3,cases:cases.map((x:any)=>({id:x.id,task:x.payload.task,oracle:x.oracle})),scope:'Six PLAN decisions on real SDK observation, temporal minimal pair. No JEV calls or model action execution. No oracle into model.'},null,2))
let active:any;const originalFetch=globalThis.fetch
const model=new ChatOpenAI({apiKey:process.env.OPENAI_API_KEY,model:'deepseek-v4-flash',modelKwargs:{thinking:{type:'enabled'}},maxRetries:0,timeout:60000,configuration:{fetch:async(input:any,init:any)=>{
 const c:any={request:JSON.parse(init.body),started:Date.now()};active.http.push(c)
 try{const r=await originalFetch(input,init);c.status=r.status;c.body=await r.clone().text();return r}finally{c.durationMs=Date.now()-c.started}
}}})
const browser=await chromium.launch({channel:'chrome',headless:true})
try{
 for(let repeat=1;repeat<=3;repeat++)for(const scenario of cases){
  assert.deepEqual(hashes(),frozen);const page=await browser.newPage()
  try{
   await page.goto('http://127.0.0.1:5183/');await page.setContent('<main><h1>Orders</h1><section><h2>订单甲</h2><label>备注<input value="KEEP"></label></section><button id="open">打开订单乙编辑区</button><button>重新加载列表</button></main>')
   await page.evaluate('window.__name = (target, value) => Object.defineProperty(target, "name", {value,configurable:true})')
   const observation=await page.evaluate(async()=>{const {createPageRuntime}=await import('/src/web/sdk-runtime/PageRuntime.ts');return (await createPageRuntime()).observe()})
   const snapshot={observation,factsVersion:1};active={id:scenario.id,repeat,http:[],payload:localPlanInput(scenario.payload.task,snapshot),started:Date.now()}
   try{active.decision=await planLocalDecision({model,taskInput:scenario.payload.task,snapshot,current:()=>snapshot,version:1,thinking:true})}catch(e:any){active.error={name:e.name,message:e.message}}
   active.durationMs=Date.now()-active.started;appendFileSync(output,JSON.stringify(active)+'\n');console.log(JSON.stringify({id:scenario.id,repeat,decision:active.decision,error:active.error}))
  }finally{await page.close()}
 }
}finally{await browser.close()}
