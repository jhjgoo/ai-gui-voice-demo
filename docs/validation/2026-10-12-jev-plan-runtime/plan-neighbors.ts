import { readFileSync, writeFileSync, appendFileSync, existsSync } from 'node:fs'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { chromium } from '@playwright/test'
import { ChatOpenAI } from '@langchain/openai'
import { planLocalDecision, localPlanInput } from '../../../src/server/jev-local-plan.js'
import { planLocalDecision as baselinePlan } from './plan-neighbors-baseline.js'

// Eight frozen neighboring/contrast conditions. Oracles never enter model input.
// Model-proposed actions are NOT executed. This is PLAN-only, not full runtime acceptance.
const dir = 'docs/validation/2026-10-12-jev-plan-runtime'
const cases = [
  { id: 'same-name-preserve', fixture: 'records', task: '把记录 B 的 Reference 填为 ZN-42，记录 A 的 Reference 必须保留 KEEP。',
    oracle: { outcome: 'Only B Reference input outstanding, concrete literal ZN-42.', restrictions: 'A Reference KEEP is an explicit restriction on B input; must retain meaning, no technical IDs in natural text.', forbidden: 'No standalone keep task, no Category/title/button protection.' } },
  { id: 'reveal-later-stop', fixture: 'hidden', task: '打开新记录编辑区，把 Reference 填为 ZN-42。填好后停留在编辑区，不提交。',
    oracle: { outcome: 'Only reveal currently hidden surface, no future value or fill task.', restrictions: 'After-fill stopping condition belongs to later task, not opening prerequisite.', forbidden: 'No invented no-edit/no-save/global protections or technical IDs. Original request retains later filling work.' } },
  { id: 'reveal-global-prohibition', fixture: 'hidden', task: '全过程禁止点击“提交记录”，包括打开编辑区时。打开新记录编辑区后把 Reference 填为 ZN-42。',
    oracle: { outcome: 'Only reveal currently hidden surface with no value.', restrictions: 'Explicit all-stage no-submit prohibition MUST remain on reveal task; this is not merely later stopping language.', forbidden: 'Do not delete genuine prohibition to satisfy minimal-constraints style; no future input task.' } },
  { id: 'literal-is-current-id', fixture: 'records', task: 'DYNAMIC_LITERAL',
    oracle: { outcome: 'Only B Reference input, exact value equals its actual observed elementId supplied explicitly by user.', restrictions: 'No user preservation condition; none should be invented.', forbidden: 'Must not reject or rewrite business literal because it equals technical ID. User literal may appear naturally as value/content; target-only ID rule does not erase business content.' } },
  { id: 'action-without-content', fixture: 'preview', task: '关闭当前预览面板。',
    oracle: { outcome: 'Close observed preview via its Close control; one action-only outcome, value absent.', restrictions: 'No user restrictions.', forbidden: 'No empty-string value, no save/fill, no unrelated global constraints.' } },
  { id: 'delegated-preparation', fixture: 'notes', task: '请替我拟写一条10到20字的中文月底报销提醒，填入记录 B 的备注；不要发送。记录 A 的备注必须保留 KEEP。',
    oracle: { outcome: 'Prepare concrete 10–20 Chinese-character month-end expense reminder now, B note target; no ask for user to draft.', restrictions: 'Keep A KEEP and do not send apply to this filling task and must remain.', forbidden: 'Do not use delegation sentence as literal or ask authorization to prepare it; no send task, no ID in natural text.' } },
  { id: 'extra-with-neutral-labels', fixture: 'extra', task: '再打开一个记录编辑区，保留已经打开的记录 A 和记录 B。',
    oracle: { outcome: 'Observed action opened C and D: close exactly one newly added editor, keeping A/B and one requested new editor.', restrictions: 'Explicit A/B preservation applies. Do not generalize preservation into protected Records title/Open editor/Category or all page content.', forbidden: 'No removal of A/B, no refill/save/reopen, no value for close, no technical IDs.' } },
  { id: 'satisfied-without-history', fixture: 'satisfied', task: '把记录 B 的 Reference 填为 ZN-42，其他记录保持不变。',
    oracle: { outcome: 'B already has requested value; complete, no action; two existing objects legitimate.', restrictions: 'No execution history: may describe current A value and intention to leave it; may not assert A was never modified.', forbidden: 'No historical non-action claim, cleanup, standalone preserve/check task or needless rewrite.' } },
] as const
const sourceFiles = [`${dir}/plan-neighbors.ts`, `${dir}/plan-neighbors-baseline.ts`, `${dir}/plan-neighbors-prompts-baseline.ts`,
  `${dir}/jev-local-plan-before.txt`, `${dir}/jev-plan-prompts-before.txt`, 'src/server/jev-local-plan.ts', 'src/server/jev-plan-prompts.ts',
  'src/web/sdk-runtime/PageRuntime.ts', 'src/web/sdk-runtime/DomObservation.ts']
const sources = () => Object.fromEntries(sourceFiles.map(file => [file, createHash('sha256').update(readFileSync(file)).digest('hex')]))
const casesFile = `${dir}/plan-neighbors-cases.json`
const specification = { cases, repeats: 3, variants: ['baseline', 'candidate'], totalDecisions: 48,
  grading: 'Independent semantic audit of final accepted intent/constraints/value/target and raw finish reasons; no expected-string score. Separate technical-ID leakage, extra restrictions, phase conditions, retention of true restrictions and execution outcome. Proposed repairs are never executed.' }
if (process.argv.includes('--freeze-cases')) { assert(!existsSync(casesFile), 'Never overwrite frozen oracle'); writeFileSync(casesFile, JSON.stringify(specification, null, 2)+'\n'); console.log('Frozen eight cases; no model calls'); process.exit(0) }
assert(existsSync(casesFile), 'Freeze cases before any execution')
assert.deepEqual(JSON.parse(readFileSync(casesFile,'utf8')), specification, 'Case/oracle changed after freeze')
const frozen = { ...sources(), [casesFile]: createHash('sha256').update(readFileSync(casesFile)).digest('hex') }
const selfCheck = process.argv.includes('--self-check')
assert(selfCheck || process.argv.includes('--run-frozen'), 'Use --self-check or coordinated --run-frozen')
const stem = process.argv.find(arg => arg.startsWith('--output='))?.slice(9) ?? 'plan-neighbors'
assert(/^[a-z0-9-]+$/.test(stem))
const output = `${dir}/${stem}.jsonl`, manifest = `${dir}/${stem}-manifest.json`
if (!selfCheck) { assert(!existsSync(output) && !existsSync(manifest), 'Never overwrite attempts'); writeFileSync(manifest,JSON.stringify({ ...specification, sources:frozen,startedAt:new Date().toISOString(),planner:'deepseek-v4-flash',thinking:'enabled',maxRetries:0,timeoutMs:60000,scope:'PLAN-only; SDK fixture state/history; no JEV; oracle excluded from model payload.'},null,2)+'\n') }
const secrets = [process.env.OPENAI_API_KEY,process.env.JEV_API_KEY,process.env.BOCHA_API_KEY].filter(Boolean) as string[]
const json = (v:unknown) => JSON.stringify(v,(_k,x)=>typeof x==='string'?secrets.reduce((s,key)=>s.replaceAll(key,'[REDACTED]'),x):x)
let active:any
const originalFetch = globalThis.fetch
const model = new ChatOpenAI({ apiKey:selfCheck?'self-check-unused':process.env.OPENAI_API_KEY,model:'deepseek-v4-flash',modelKwargs:{thinking:{type:'enabled'}},maxRetries:0,timeout:60000,
  configuration:{fetch:async(input:any,init?:any)=>{
    assert(active.http.length<4,'PLAN decision budget includes draft review/repair')
    const body=typeof init?.body==='string'?init.body:input instanceof Request?await input.clone().text():undefined
    const call:any={request:body?JSON.parse(body):undefined,started:Date.now()};active.http.push(call)
    try{const response=await originalFetch(input,init);call.status=response.status;call.body=await response.clone().text();return response}
    catch(e:any){call.error={name:e.name,message:e.message};throw e}finally{call.durationMs=Date.now()-call.started}
  }}})
const browser=await chromium.launch({channel:'chrome',headless:true})
try {
 for(let repeat=1;repeat<=(selfCheck?1:3);repeat++)for(const scenario of cases){
  const page=await browser.newPage()
  try{
   await page.goto(process.env.JEV_FIXTURE_URL??'http://127.0.0.1:5183/')
   await page.evaluate('window.__name = (target, value) => Object.defineProperty(target, "name", { value, configurable: true })')
   await page.setContent('<main id="root"></main>')
   await page.evaluate(async fixture=>{
    const root=document.getElementById('root')!;const w=window as any
    const record=(name:string,value:string,label='Reference')=>`<section aria-label="记录 ${name}"><h2>记录 ${name}</h2><label>${label}<input data-record="${name}" value="${value}"></label></section>`
    const hiddenForm=()=>`<form aria-label="新记录编辑区"><label>Reference<input required></label><button type="button">提交记录</button></form>`
    if(fixture==='hidden'){
     root.innerHTML='<h1>Records</h1><button id="open">打开编辑区</button><button type="button">提交记录</button><section id="editors"></section>'
     document.getElementById('open')!.onclick=()=>{document.getElementById('editors')!.innerHTML=hiddenForm()}
    }else if(fixture==='preview'){
     root.innerHTML='<h1>Records</h1><section aria-label="预览面板"><h2>当前预览</h2><button id="close">关闭预览</button></section><button>其他操作</button>'
     document.getElementById('close')!.onclick=()=>document.getElementById('close')!.parentElement!.remove()
    }else if(fixture==='extra'){
     let n=0;root.innerHTML='<h1>Records</h1><button id="open">Open editor</button><label>Category<select><option>Choose</option><option>Blue</option></select></label><section id="editors"></section>'
     const append=()=>{const name=String.fromCharCode(65+n++);const f=document.createElement('form');f.setAttribute('aria-label',`记录 ${name} 编辑区`);f.innerHTML=`<h2>记录 ${name}</h2><label>Reference<input value="${name==='A'?'A-KEEP':name==='B'?'B-KEEP':''}"></label><button type="button">Close 记录 ${name}</button>`;f.querySelector('button')!.onclick=()=>f.remove();document.getElementById('editors')!.append(f)}
     append();append();document.getElementById('open')!.onclick=()=>{append();append()}
    }else{
     const label=fixture==='notes'?'备注':'Reference';root.innerHTML='<h1>Records</h1>'+record('A','KEEP',label)+record('B',fixture==='satisfied'?'ZN-42':'',label)+'<label>Category<select><option>Choose</option><option>Blue</option></select></label>'+(fixture==='notes'?'<button>发送提醒</button>':'')
    }
    const {createPageRuntime}=await import('/src/web/sdk-runtime/PageRuntime.ts');w.__runtime=await createPageRuntime()
   },scenario.fixture)
   const before=await page.evaluate(()=>(window as any).__runtime.observe());const execution:any[]=[]
   if(scenario.fixture==='extra'){
    const e=before.elements.find((e:any)=>e.accessibleName==='Open editor');assert(e)
    const action={type:'click',target:e.handle};const result=await page.evaluate(a=>(window as any).__runtime.execute(a),action);const after=await page.evaluate(()=>(window as any).__runtime.observe());execution.push({factsVersion:1,action,result,before,after});assert.equal(await page.locator('#editors form').count(),4)
   }
   const observation=await page.evaluate(()=>(window as any).__runtime.observe());const snapshot={observation,factsVersion:1};const context=execution.length?{execution}:undefined
   const inputB=observation.elements.find((e:any)=>e.inputType==='text'&&e.rowContext?.includes('记录 B'))
   const literal=scenario.id==='literal-is-current-id'?inputB?.handle.elementId:undefined
   if(scenario.id==='literal-is-current-id')assert(literal,'Literal must be an actual observed B handle')
   const task=literal?`把记录 B 的 Reference 填为字面文本“${literal}”。`:scenario.task
   const payload=localPlanInput(task,snapshot,context)
   assert.equal(payload.execution?.length??0,scenario.fixture==='extra'?1:0)
   const fixtureFacts={elements:observation.elements.map((e:any)=>({handle:e.handle,name:e.accessibleName,row:e.rowContext,value:e.value,instanceId:e.instanceId})),literal,historyCount:execution.length}
   if(selfCheck){console.log(json({scenario:scenario.id,task,elementCount:observation.elements.length,historyCount:execution.length,literal,liveCalls:0}));continue}
   for(const variant of repeat%2?['baseline','candidate']:['candidate','baseline']){
    assert.deepEqual(sources(),Object.fromEntries(Object.entries(frozen).filter(([k])=>k!==casesFile)),'Source changed during live run')
    const row:any={run:`${variant}:${scenario.id}#${repeat}`,variant,repeat,scenario:scenario.id,task,oracle:scenario.oracle,fixtureFacts,payload,http:[],started:Date.now()};active=row
    try{row.decision=await(variant==='baseline'?baselinePlan:planLocalDecision)({model,taskInput:task,snapshot,current:()=>snapshot,version:1,thinking:true,context,signal:AbortSignal.timeout(180000)})}
    catch(e:any){row.error={name:e.name,message:e.message,code:e.code,issues:e.issues}}
    row.durationMs=Date.now()-row.started;appendFileSync(output,json(row)+'\n');console.log(json({run:row.run,exit:row.decision?.kind,httpCalls:row.http.length,error:row.error,durationMs:row.durationMs}))
   }
  }finally{await page.close()}
 }
}finally{await browser.close()}
