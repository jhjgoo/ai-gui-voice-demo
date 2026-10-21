import {readFileSync,writeFileSync,appendFileSync,existsSync} from 'node:fs'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {chromium} from '@playwright/test'
import {acceptLocalTaskBatch} from '../../../src/server/jev-local-plan.js'
import {decideLocalTool,localChoice} from '../../../src/server/jev-local-dispatch.js'
import {decideLocalTool as candidate} from './dispatch-candidate.js'
import {providerCapture} from '../2026-10-12-jev-local-tools/provider.js'
const dir='docs/validation/2026-10-12-jev-complete-verification',out=`${dir}/routes.jsonl`
assert(!existsSync(out))
const kinds=['editor','title','unchanged','wrong-editor','loading','retry']
const browser=await chromium.launch({channel:'chrome',headless:true}),fixtures:any[]=[]
try{for(const kind of kinds){
 const page=await browser.newPage();await page.goto('http://127.0.0.1:5183/')
 await page.setContent('<main><h1>Records</h1><button id=add>Add record</button><div id=editor></div></main>')
 const before=await page.evaluate(async(kind)=>{
  const {createPageRuntime}=await import('/src/web/sdk-runtime/PageRuntime.ts');(window as any).__runtime=await createPageRuntime()
  document.getElementById('add')!.onclick=()=>{
   const editor=document.getElementById('editor')!
   if(kind==='editor')editor.innerHTML='<form aria-label="New record"><label>Reference<input></label><button type=button>Save record</button></form>'
   if(kind==='wrong-editor')editor.innerHTML='<form aria-label="Search records"><label>Query<input></label><button type=button>Search</button></form>'
   if(kind==='title')editor.innerHTML='<h2>New record</h2>'
   if(kind==='loading')editor.innerHTML='<div role=status>Loading records...</div>'
   if(kind==='retry')editor.innerHTML='<div role=alert>Editor did not open. Please try again.</div>'
  };return (window as any).__runtime.observe()
 },kind)
 const beforeSnapshot={observation:before,factsVersion:1,batchVersion:1}
 const batch=acceptLocalTaskBatch({tasks:[{target:before.elements[0].handle.elementId,intent:'打开新增记录的编辑区。'}]},beforeSnapshot,beforeSnapshot,1)
 const receipt=await page.evaluate(action=>(window as any).__runtime.execute(action),{type:'click',target:before.elements[0].handle})
 const after=await page.evaluate(()=>(window as any).__runtime.observe())
 const current={observation:after,factsVersion:1,batchVersion:1}
 const requests:any={}
 for(const [arm,fn]of [['original',decideLocalTool],['expanded',candidate]] as const){
  const stop=new Error('Captured first request')
  try{await fn({batch,taskId:batch.tasks[0]!.id,snapshot:current,current:()=>current,previousObservation:before,
   recentResult:{tool:'execute_action',outcome:{action:'click',target:{name:'Add record'},beforeContent:before.content,status:receipt.status,effect:receipt.effect}},
   evaluate:async r=>{requests[arm]=r;throw stop}})}catch(e){if(e!==stop)throw e}
 }
 assert.deepEqual(requests.original.questions,requests.expanded.questions)
 if(kind==='editor'||kind==='wrong-editor')assert(requests.expanded.state.page.nodes.length>requests.original.state.page.nodes.length)
 const actual=await page.evaluate(()=>({forms:[...document.querySelectorAll('form')].map(x=>({name:x.getAttribute('aria-label'),editable:x.querySelectorAll('input:not([disabled]):not([readonly])').length})),content:document.body.innerText}))
 fixtures.push({kind,before,after,receipt,requests,actual});await page.close()
}}finally{await browser.close()}
writeFileSync(`${dir}/route-fixtures.json`,JSON.stringify(fixtures,null,2))
writeFileSync(`${dir}/route-manifest.json`,JSON.stringify({startedAt:new Date().toISOString(),kinds,repeats:3,maxCalls:36,model:'jev-1.13.0',scope:'Actual SDK observations after controlled fixture stimulus, fixed intent for diagnosis; tool selection is not completion',sources:Object.fromEntries([`${dir}/route-probe.ts`,`${dir}/dispatch-candidate.ts`,'src/server/jev-local-dispatch.ts',`${dir}/route-fixtures.json`].map(f=>[f,createHash('sha256').update(readFileSync(f)).digest('hex')]))},null,2))
if(process.argv.includes('--dry-run')){console.log('Six actual SDK fixtures captured; questions identical; new controls reach candidate. No paid calls.');process.exit(0)}
const capture=providerCapture();let unavailable=false
try{for(let repeat=1;repeat<=3;repeat++)for(const c of fixtures)for(const arm of repeat%2?['original','expanded']:['expanded','original']){
 const request=c.requests[arm]
 const r:any={kind:c.kind,repeat,arm,request,...(unavailable?{skipped:true}:await capture.run('jev-1.13.0',request))}
 if(r.response){r.acceptedTool=localChoice(r.response.answers.tool,.7);r.topTool=r.response.answers.tool.choice}
 else if(r.calls?.some((c:any)=>[401,402,403,451].includes(c.status)))unavailable=true
 appendFileSync(out,JSON.stringify(r)+'\n');console.log(JSON.stringify({kind:c.kind,repeat,arm,accepted:r.acceptedTool,top:r.topTool,error:r.error}))
}}finally{capture.restore()}
