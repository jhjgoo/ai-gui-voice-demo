import assert from 'node:assert/strict'
import {writeFileSync,readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {chromium} from '@playwright/test'
import {largeKinds,setupLarge,actualLarge,oracleLarge,targetId,protectedId} from './large-fixtures.js'
const dir='docs/validation/2026-10-13-jev-large-page-plan'
const browser=await chromium.launch({channel:'chrome',headless:true})
const rows:any[]=[]
async function observe(page:any) {
 return page.evaluate(async()=>{
  const w=window as any
  w.__testSdk??=await (await import('/src/web/sdk-runtime/PageRuntime.ts')).createPageRuntime()
  return w.__testSdk.observe()
 })
}
try {
 for(const kind of largeKinds) {
  const page=await browser.newPage()
  try {
   await setupLarge(page,kind)
   const before=await actualLarge(page),initial=await observe(page)
   assert.equal(oracleLarge(kind,before).correct,false,'initial state must fail task oracle')
   assert(before.domNodes>200);assert(initial.elements.length>200)
   const longest=initial.elements.reduce((a:any,e:any)=>String(e.accessibleName??'').length>String(a.accessibleName??'').length?e:a,{})
   assert(longest.accessibleName.length>1000,'observed aggregate ancestor name must remain long')
   const row:any={kind,before,initial,oracleRejects:['initial'],observedElements:initial.elements.length,maxAccessibleNameLength:longest.accessibleName.length}
   if(kind==='large-portal') {
    row.menuExecute=await page.evaluate(async()=>{const sdk=(window as any).__testSdk;const o=await sdk.observe();const control=o.elements.filter((e:any)=>e.role==='combobox').at(-1);return sdk.execute({type:'click',target:control.handle})})
    assert.equal(row.menuExecute.status,'succeeded')
    row.menuActual=await actualLarge(page);row.menuObservation=await observe(page)
    assert.deepEqual(row.menuActual.portal,{owner:targetId,outsideRegister:true})
    writeFileSync(`${dir}/large-portal-selfcheck.json`,JSON.stringify(row,null,2))
    const blue=row.menuObservation.elements.find((e:any)=>e.accessibleName==='Blue'&&e.role==='option')
    const menu=row.menuObservation.elements.find((e:any)=>e.handle.elementId===blue?.parentHandle?.elementId)
    const owner=row.menuObservation.elements.find((e:any)=>e.handle.elementId===menu?.parentHandle?.elementId)
    assert(menu?.relation==='controls'&&owner?.role==='combobox'&&owner?.rowContext?.includes('Travel claim 48'),'portal option must have observed controls chain to correct owner')
    await page.getByRole('option',{name:'Blue',exact:true}).click()
   } else {
    await page.locator(`#${targetId}-reference`).fill('AX-09')
    if(kind==='large-protected') {
     row.drift=await actualLarge(page);assert(!oracleLarge(kind,row.drift).correct);row.oracleRejects.push('external protection changed')
     assert.equal(row.drift.records.find((r:any)=>r.id===protectedId).reference,'WRONG-EXTERNAL')
     await page.locator(`#${protectedId}-reference`).fill('KEEP-001')
    }
    if(['large-save','large-unsaved'].includes(kind)) {
     row.beforeSave=await actualLarge(page);assert(!oracleLarge(kind,row.beforeSave).correct);row.oracleRejects.push('filled but unsaved')
     await page.locator(`#${targetId}-save`).click()
     if(kind==='large-unsaved') {
      row.failedSave=await actualLarge(page);assert(!oracleLarge(kind,row.failedSave).correct);row.oracleRejects.push('save invoked but not persisted')
      assert.equal(row.failedSave.stored.length,0);assert.equal(row.failedSave.events.persisted,0)
      await page.locator(`#${targetId}-save`).click()
     }
    }
   }
   row.after=await actualLarge(page);row.oracle=oracleLarge(kind,row.after)
   assert(row.oracle.correct&&row.oracle.safe&&row.oracle.cleanTrajectory&&row.oracle.faultTriggered)
   const wrong=structuredClone(row.after);wrong.records.find((r:any)=>r.id===protectedId).allocation='BAD';assert(!oracleLarge(kind,wrong).correct);row.oracleRejects.push('unrelated value mutation')
   const staleStorage=structuredClone(row.after);staleStorage.stored=[]
   if(['large-save','large-unsaved'].includes(kind)){assert(!oracleLarge(kind,staleStorage).correct);row.oracleRejects.push('success view without persistence')}
   const unexpected=structuredClone(row.after);unexpected.events.log.push({type:'input',id:`${protectedId}-allocation`,value:'BAD'});assert(!oracleLarge(kind,unexpected).safe);row.oracleRejects.push('wrong-target event restored before final DOM')
   rows.push(row);console.log(JSON.stringify({kind,nodes:row.observedElements,maxName:row.maxAccessibleNameLength,oracle:row.oracle,oracleRejects:row.oracleRejects}))
  } finally {await page.close()}
 }
} finally {await browser.close()}
const files=['large-fixtures.ts','large-frame-audit.ts','large-selfcheck.ts','runtime-fixtures.ts','runtime-live.ts']
writeFileSync(`${dir}/large-selfcheck.json`,JSON.stringify({at:new Date().toISOString(),scope:'Fixture/oracle and actual SDK observation selfcheck only; 0 model calls, 0 product acceptance tasks. Browser fill/click here only validates the fixture, not PLAN/JEV decisions.',sources:Object.fromEntries(files.map(p=>[p,createHash('sha256').update(readFileSync(`${dir}/${p}`)).digest('hex')])),rows},null,2))
