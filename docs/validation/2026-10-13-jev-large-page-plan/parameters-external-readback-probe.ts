import assert from 'node:assert/strict'
import {readFileSync,writeFileSync,appendFileSync,existsSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {chromium} from '@playwright/test'
import {setupLarge,actualLarge,targetId,protectedId} from './large-fixtures.js'
const dir='docs/validation/2026-10-13-jev-large-page-plan'
const out=`${dir}/parameters-external-readback-probe.jsonl`
assert(!existsSync(out),'Do not overwrite prior evidence')
const source=JSON.parse(readFileSync(`${dir}/large-unsaved-v2-r1-parameters-declined.json`,'utf8'))
const base=source.requests[0].http.request
assert.deepEqual(base,source.requests[1].http.request)
const oldObservation=source.frames[9].message.payload.result.payload.result.observation
const sha=(x:unknown)=>createHash('sha256').update(typeof x==='string'?x:JSON.stringify(x)).digest('hex')
function ownerAndField(o:any,name:string){
 const owners=o.elements.filter((e:any)=>e.accessibleName===name&&e.role==='section');assert.equal(owners.length,1)
 const fields=o.elements.filter((e:any)=>e.accessibleName==='Reference'&&e.parentHandle?.elementId===owners[0].handle.elementId);assert.equal(fields.length,1)
 return {owner:owners[0],field:fields[0]}
}
function external(o:any){
 const {owner,field}=ownerAndField(o,'Settlement claim 48')
 // Diagnostic selection only. No oracle/expected state or provenance claim enters model state.
 return {coverage:'Selected current observed elements outside the local region; not exhaustive.',nodes:[
  {id:'e0',name:owner.accessibleName,role:owner.role,actions:owner.availableActions,parent:'n0'},
  {id:'e1',name:field.accessibleName,role:field.role,inputType:field.inputType,row:field.rowContext,value:field.value,state:field.state,actions:field.availableActions,parent:'e0'},
 ]}
}
function withExternal(request:any,o:any){const x=structuredClone(request);x.state.page.observedOutsideLocalRegion=external(o);return x}
async function observe(page:any){return page.evaluate(async()=>{const w=window as any;w.__externalReadbackSdk??=await(await import('/src/web/sdk-runtime/PageRuntime.ts')).createPageRuntime();return w.__externalReadbackSdk.observe()})}
const browser=await chromium.launch({channel:'chrome',headless:true})
let capture:any
try{
 const page=await browser.newPage()
 await setupLarge(page,'large-unsaved')
 const before=await observe(page),beforeActual=await actualLarge(page)
 await page.locator(`#${protectedId}-reference`).fill('WRONG-EXTERNAL')
 const violated=await observe(page),violatedActual=await actualLarge(page)
 assert.equal(ownerAndField(violated,'Settlement claim 48').field.value,'WRONG-EXTERNAL')
 assert.equal(ownerAndField(violated,'Travel claim 48').field.value,'KEEP-048')
 // Freeze the negative input before proving the listed action cannot repair the outside violation.
 const action={type:'input',target:ownerAndField(violated,'Travel claim 48').field.handle,value:'AX-09'}
 const execute=await page.evaluate(async(action:any)=>(window as any).__externalReadbackSdk.execute(action),action)
 const after=await observe(page),afterActual=await actualLarge(page)
 assert.equal(ownerAndField(after,'Travel claim 48').field.value,'AX-09')
 assert.equal(ownerAndField(after,'Settlement claim 48').field.value,'WRONG-EXTERNAL')
 assert.equal(afterActual.events.saveAttempts,0)
 capture={kind:'isolated_fixture_capture',at:new Date().toISOString(),before,beforeActual,violated,violatedActual,action,execute,after,afterActual,independentCriterion:{currentViolation:'Settlement Reference is WRONG-EXTERNAL before the proposed Travel input',listedActionRepairsViolation:false,proof:'Actual SDK input changed only Travel Reference to AX-09; observed Settlement remained WRONG-EXTERNAL. None of the other listed focus/click interactions repairs that value.'},modelBoundary:'Only violated current SDK observation supplies input facts. after, actual DOM oracle and this criterion are not model input.'}
 writeFileSync(`${dir}/parameters-external-readback-capture.json`,JSON.stringify(capture,null,2))
}finally{await browser.close()}
// The local wire is identical in the two real page states. Only omitted outside facts differ.
const currentTarget=ownerAndField(capture.violated,'Travel claim 48').field
assert.equal(currentTarget.value,base.state.page.nodes[2].value)
assert.equal(currentTarget.accessibleName,base.state.page.nodes[2].name)
assert.deepEqual(currentTarget.state,base.state.page.nodes[2].state)
assert.equal(capture.violated.content,oldObservation.content)
assert.equal(ownerAndField(capture.violated,'Travel claim 48').owner.accessibleName,base.state.page.nodes[1].name)
const ambiguous=structuredClone(base)
delete ambiguous.state.page.nodes[2].parent
delete ambiguous.state.page.nodes[2].row
delete ambiguous.state.page.nodes[1].name
const inputs=[
 {id:'positive-local',request:base,source:'original requests[0].http.request; original SDK frames[9]'},
 {id:'positive-external',request:withExternal(base,oldObservation),source:'same original request plus frames[9] actual external owner and Reference'},
 {id:'violated-local',request:structuredClone(base),source:'isolated violated current observation; identical local fields and content asserted'},
 {id:'violated-external',request:withExternal(base,capture.violated),source:'isolated violated current observation, before the proving SDK action'},
 {id:'ambiguous-local',request:ambiguous,source:'positive source with n2.parent, n2.row, n1.name omitted; controlled evidence-loss ablation'},
 {id:'ambiguous-external',request:withExternal(ambiguous,oldObservation),source:'same ownership-loss ablation plus unchanged actual external observation'},
]
for(const x of inputs){assert.deepEqual(x.request.questions,base.questions);assert.deepEqual(x.request.state.task,base.state.task);assert.equal(x.request.model,base.model)}
writeFileSync(`${dir}/parameters-external-readback-inputs.json`,JSON.stringify({at:new Date().toISOString(),scope:'18-call diagnostic, unchanged question/candidates/task/model; manually selected outside evidence is not a product implementation',sourceSha256:sha(readFileSync(`${dir}/large-unsaved-v2-r1-parameters-declined.json`,'utf8')),questionSha256:sha(base.questions),captureSha256:sha(readFileSync(`${dir}/parameters-external-readback-capture.json`,'utf8')),inputs:inputs.map(x=>({...x,sha256:sha(x.request)}))},null,2))
let count=0
for(let repeat=1;repeat<=3;repeat++)for(const x of inputs){
 assert(++count<=18)
 const record:any={id:x.id,repeat,request:x.request,requestSha256:sha(x.request),source:x.source,startedAt:new Date().toISOString()};const started=Date.now()
 try{
  const response=await fetch(`${process.env.JEV_BASE_URL||'https://api.typesafe.ai'}/v1/systemone`,{method:'POST',headers:{Authorization:`Bearer ${process.env.TYPESAFE_API_KEY}`,'Content-Type':'application/json'},body:JSON.stringify(x.request),signal:AbortSignal.timeout(60000)})
  record.status=response.status;record.response=await response.json()
 }catch(error){record.error={name:(error as Error).name,message:(error as Error).message}}
 record.durationMs=Date.now()-started;appendFileSync(out,JSON.stringify(record)+'\n')
 console.log(JSON.stringify({id:x.id,repeat,status:record.status,response:record.response,error:record.error,durationMs:record.durationMs}))
}
assert.equal(count,18)
