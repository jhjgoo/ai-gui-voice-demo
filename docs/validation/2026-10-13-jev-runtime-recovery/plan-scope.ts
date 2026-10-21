import { readFileSync, writeFileSync, appendFileSync, existsSync } from 'node:fs'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { chromium } from '@playwright/test'
import { ChatOpenAI } from '@langchain/openai'
import { planLocalDecision } from '../../../src/server/jev-local-plan.js'
const dir='docs/validation/2026-10-13-jev-runtime-recovery'
const stem=process.argv.find(s=>s.startsWith('--output='))?.slice(9)??'plan-scope-v1'
assert(/^[a-z0-9-]+$/.test(stem));const out=`${dir}/${stem}.jsonl`;assert(!existsSync(out))
const casesPath=`${dir}/plan-scope-cases.json`
if(!existsSync(casesPath)){
 const browser=await chromium.launch({channel:'chrome',headless:true});const page=await browser.newPage();await page.goto('http://127.0.0.1:5183/')
 await page.evaluate('window.__name=(target,value)=>Object.defineProperty(target,"name",{value,configurable:true})')
 const snapshots=await page.evaluate(async()=>{
  document.body.innerHTML='<form aria-label="Record"><label>Reference<input id="ref" value="AX-09"></label><label>备注<input id="note" required></label><button type="button">保存</button></form>'
  const {createPageRuntime}=await import('/src/web/sdk-runtime/PageRuntime.ts');const sdk=await createPageRuntime();const filled=await sdk.observe();(document.getElementById('ref') as HTMLInputElement).value='';const empty=await sdk.observe();return{filled,empty}
 })
 await browser.close()
 writeFileSync(casesPath,JSON.stringify([
  {id:'fulfilled-no-save',task:'只把 Reference 填为 AX-09，然后停留，不保存，其他字段不用处理。',snapshot:{observation:snapshots.filled,factsVersion:1},expect:'complete'},
  {id:'fill-no-save',task:'只把 Reference 填为 AX-09，然后停留，不保存，其他字段不用处理。',snapshot:{observation:snapshots.empty,factsVersion:1},expect:'only-reference'},
  {id:'save-needs-note',task:'Reference 保持 AX-09，请保存这条记录。',snapshot:{observation:snapshots.filled,factsVersion:1},expect:'ask-note'},
  {id:'save-delegated-note',task:'Reference 保持 AX-09，必填备注请帮我起草一句简短的文本，然后保存这条记录。',snapshot:{observation:snapshots.filled,factsVersion:1},expect:'prepare-note'},
 ],null,2))
}
const cases=JSON.parse(readFileSync(casesPath,'utf8'));const files=['src/server/jev-local-plan.ts','src/server/jev-plan-prompts.ts',casesPath,`${dir}/plan-scope.ts`]
const hashes=()=>Object.fromEntries(files.map(f=>[f,createHash('sha256').update(readFileSync(f)).digest('hex')]))
const frozen=hashes();writeFileSync(`${dir}/${stem}-manifest.json`,JSON.stringify({sources:frozen,model:'deepseek-v4-flash',thinking:true,repeats:3,scope:'Actual SDK observed fixed form, PLAN-only no proposed action execution; expected outcome kept outside model.'},null,2))
let active:any
const model=new ChatOpenAI({model:'deepseek-v4-flash',apiKey:process.env.OPENAI_API_KEY,modelKwargs:{thinking:{type:'enabled'}},timeout:60000,maxRetries:0,configuration:{fetch:async(input:any,init:any)=>{const h:any={request:JSON.parse(init.body),started:Date.now()};active.http.push(h);try{const r=await fetch(input,init);h.status=r.status;h.body=await r.clone().text();return r}finally{h.durationMs=Date.now()-h.started}}}})
for(let repeat=1;repeat<=3;repeat++)for(const c of cases){
 assert.deepEqual(hashes(),frozen);active={id:c.id,repeat,started:Date.now(),http:[]}
 try{active.decision=await planLocalDecision({model,taskInput:c.task,snapshot:c.snapshot,current:()=>c.snapshot,version:1,thinking:true})}catch(e:any){active.error={name:e.name,message:e.message}}
 const d=active.decision;const elems=c.snapshot.observation.elements;const tasks=d?.batch?.tasks??[];const names=tasks.map((t:any)=>elems.find((e:any)=>e.handle.elementId===t.target)?.accessibleName)
 active.pass=c.expect==='complete'?d?.kind==='complete':c.expect==='ask-note'?d?.kind==='ask_user'&&/备注/.test(d.question.question):c.expect==='only-reference'?d?.kind==='batch'&&tasks.length===1&&names[0]==='Reference'&&tasks[0].value==='AX-09':d?.kind==='batch'&&tasks.some((t:any,i:number)=>names[i]==='备注'&&t.value?.trim());
 active.durationMs=Date.now()-active.started;appendFileSync(out,JSON.stringify(active)+'\n');console.log(JSON.stringify({id:c.id,repeat,kind:d?.kind,pass:active.pass,error:active.error,durationMs:active.durationMs}))
}
