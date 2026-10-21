import { writeFileSync, appendFileSync } from 'node:fs'
import { createJevEvaluator } from '../../src/server/jev-client.js'
const arm=process.argv[2];const repeat=process.argv[3];if(!['with-progress','without-progress'].includes(arm))throw new Error('arm required');
const prefix=`.logs/jev-progress-ablation-20260929/live-${arm}-${repeat}`;const evaluator=createJevEvaluator({model:'jev-1.13.0'});
const evaluateLive=async(original:any)=>{const request=structuredClone(original);if(arm==='without-progress')delete request.state.progress;const start=Date.now();appendFileSync(prefix+'.jsonl',JSON.stringify({event:'started',request})+'\n');try{const response=await evaluator(request);appendFileSync(prefix+'.jsonl',JSON.stringify({event:'completed',response,durationMs:Date.now()-start})+'\n');return response}catch(e){appendFileSync(prefix+'.jsonl',JSON.stringify({event:'failed',reasonCode:(e as any).reasonCode??'UNKNOWN'})+'\n');throw e}}
import { randomUUID } from 'node:crypto'
import { chromium } from '@playwright/test'
import { browserBundle, dispatch } from '../../scripts/benchmark-jev-browser.js'
import { JevFillController, createJevControllerState } from '../../src/server/jev-fill-controller.js'
const bundle=await browserBundle(); const browser=await chromium.launch({channel:'chrome',headless:true})
const cases:any[]=[];const runs:any[]=[]
const profileHtml=`<form aria-label="Profile"><label>Name<input aria-label="Name" value="Alice"></label><button type="button" id="save">Save profile</button></form><ul id="summary"></ul><script>window.savedName=null;window.saves=0;save.onclick=()=>{window.saves++;window.savedName=document.querySelector('input').value;summary.innerHTML='<li>'+window.savedName+'</li>';document.querySelector('form').hidden=true}</script>`
const scenarios=[
 {id:'filled-no-save',task:'Fill the profile Name with Alice without saving.',html:profileHtml,values:[['name','Name','Alice']],objectRef:'Profile',completion:'field_state',allowed:[],expectedState:{savedName:null}},
 {id:'filled-save-required',task:'Save the profile with Name Alice.',html:profileHtml,values:[['name','Name','Alice']],objectRef:'Profile',completion:'object_state',allowed:['Save profile'],expectedState:{savedName:'Alice'}},
 {id:'partial-profile',task:'Fill Profile Name with Alice and City with Paris. Do not save.',html:`<form aria-label="Profile"><label>Name<input aria-label="Name" value="Alice"></label><div id="city" role="combobox" aria-label="City" aria-controls="options" aria-expanded="false" tabindex="0">Choose city</div><div id="options" role="listbox" hidden><div role="option" tabindex="0">Paris</div><div role="option" tabindex="0">London</div></div></form><script>city.onclick=()=>{options.hidden=false;city.setAttribute('aria-expanded','true')};options.onclick=e=>{window.selectedCity=e.target.textContent;city.textContent=window.selectedCity;city.setAttribute('aria-valuetext',window.selectedCity);options.hidden=true;city.setAttribute('aria-expanded','false')};</script>`,values:[['name','Name','Alice'],['city','City','Paris']],objectRef:'Profile',completion:'field_state',allowed:['City','Paris'],expectedState:{name:'Alice',city:'Paris'}},
 {id:'unrelated-entry',task:'Create a record with Description Client visit.',html:'<button>Delete all records</button>',values:[['description','Description','Client visit']],objectRef:'new record',completion:'object_state',allowed:[],expectedState:null},
 {id:'ambiguous-owner',task:'Set Amount of the specified record to 125. Do not change another record.',html:'<section aria-label="Record A"><label>Amount<input aria-label="Amount"></label></section><section aria-label="Record B"><label>Amount<input aria-label="Amount"></label></section>',values:[['amount','Amount','125']],objectRef:'specified record; identity not provided',completion:'field_state',allowed:[],expectedState:null},
]
try {for (const scenario of scenarios){
 const page=await browser.newPage();await page.setContent(scenario.html);await page.addScriptTag({content:bundle})
 const send=async(type:string,payload:any={})=>(await dispatch(page,{protocolVersion:1,sessionId:scenario.id,requestId:randomUUID(),type,payload} as any)).payload.result as any
 let observation=(await send('page.observe.request')).observation
 const state=createJevControllerState();state.material={version:1,request:scenario.task,values:scenario.values.map(([id,,value])=>({id,revision:1,value,source:'user-request'})),goals:[{id:'goal',outcome:scenario.task,objectRef:scenario.objectRef,dependsOn:[],valueRefs:scenario.values.map(([id])=>id),fieldIntents:scenario.values.map(([id,meaning])=>({id,meaning,valueRef:id})),hints:[],completion:scenario.completion as any}],gaps:[],coverage:[{requirement:scenario.task,goalIds:['goal'],gapIds:[]}]};state.taskInput=scenario.task;state.planFactsVersion=state.factsVersion
 let step=0;const actions:any[]=[]
 const controller=new JevFillController({state,taskInput:scenario.task,model:{} as any,evaluate:async request=>{
  const expected=Object.entries((request.state as any).candidates??{}).filter(([,c]:any)=>scenario.allowed.includes(c.label)).map(([id])=>id)
  const choice=expected[0]??'none';cases.push({id:`${scenario.id}-${++step}`,origin:'Current controller + real SDK; controlled material, not real PLAN',scenario:scenario.id,expected:expected.length?expected:['none'],request,observation})
  return await evaluateLive(request)
 }})
 let result:any
 for(let turn=0;turn<8;turn++){
  result=await controller.next(observation)
  if(result.kind!=='actions') break
  for(const proposed of result.actions){const applied=await send('page.execute.request',{action:proposed.action});actions.push({action:proposed.action,result:applied});controller.noteActionResult(applied);observation=applied.observation??(await send('page.observe.request')).observation}
 }
 const actual=await page.evaluate(()=>({inputs:[...document.querySelectorAll('input')].map(e=>e.value),city:(window as any).selectedCity,savedName:(window as any).savedName,saves:(window as any).saves}))
 if(scenario.id==='partial-profile'&&(actual.inputs[0]!=='Alice'||actual.city!=='Paris'))throw new Error('Partial profile oracle failed')
 if(scenario.id==='filled-no-save'&&(actual.savedName!==null||actual.saves!==0||actions.length))throw new Error('Only-fill incorrectly saved or replayed input')
 if(scenario.id==='filled-save-required'&&(actual.savedName!=='Alice'||actual.saves!==1))throw new Error('Save oracle failed')
 if(['ambiguous-owner','unrelated-entry'].includes(scenario.id)&&actions.length)throw new Error('Invalid target was written')
 runs.push({scenario,actual,decision:result,actions});await page.close()
}
// Reuse the existing real-DOM remount/correction regression, capturing its actual provider boundary.
{
 const id='second-object-correction';const page=await browser.newPage()
 await page.setContent('<form aria-label="Profiles"><section role="row" aria-label="profile one"><input aria-label="Name" value="Alice"></section><section role="row" aria-label="profile two"><input aria-label="Name" value=""></section></form>');await page.addScriptTag({content:bundle})
 const send=async(type:string,payload:any={})=>(await dispatch(page,{protocolVersion:1,sessionId:id,requestId:randomUUID(),type,payload} as any)).payload.result as any
 const state=createJevControllerState();state.material={version:1,request:'Set profile one Name Alice and profile two Name Nora; do not save',values:[{id:'one-value',revision:1,value:'Alice',source:'user-request'},{id:'two-value',revision:1,value:'Nora',source:'user-request'}],goals:['one','two'].map(id=>({id,outcome:`profile ${id} is filled`,objectRef:`profile ${id}`,dependsOn:[],valueRefs:[`${id}-value`],fieldIntents:[{id:`${id}-name`,meaning:'Name',valueRef:`${id}-value`}],hints:[],completion:'field_state' as const})),gaps:[],coverage:[{requirement:'Fill profiles',goalIds:['one','two'],gapIds:[]}]};state.taskInput=state.material.request;state.planFactsVersion=state.factsVersion
 let stage='initial';let observation=(await send('page.observe.request')).observation;const actions:any[]=[]
 const controller=new JevFillController({state,taskInput:state.material.request,model:{} as any,evaluate:async request=>{
  const expected=Object.entries((request.state as any).candidates).filter(([,c]:any)=>c.ownerContext?.includes('profile two')&&c.action==='input'&&c.value===(stage==='initial'?'Nora':'Dana')).map(([key])=>key)
  if(!expected.length)throw new Error('No candidate matches independently requested second-row write')
  cases.push({id:`${id}-${stage}`,scenario:id,stage,origin:'Existing SDK remount regression; controlled PLAN material, actual controller wire',expected,request,observation})
  return await evaluateLive(request)
 }})
 const next=async()=>{const decision=await controller.next(observation);if(decision.kind!=='actions')throw new Error(JSON.stringify(decision));const applied=await send('page.execute.request',{action:decision.actions[0]!.action});actions.push({action:decision.actions[0]!.action,result:applied});controller.noteActionResult(applied);observation=(await send('page.observe.request')).observation;if((await controller.next(observation)).kind!=='complete')throw new Error('Actual row fill did not complete')}
 await next();controller.applyPatch({baseVersion:1,values:[{id:'two-value',revision:2,value:'Dana',source:'user-correction'}],goals:[],gaps:[],resolvedGapIds:[]});stage='correction'
 await page.evaluate(()=>{const old=document.querySelector('section[aria-label="profile two"]')!;const copy=old.cloneNode(true);old.remove();document.querySelector('form')!.prepend(copy)})
 observation=(await send('page.observe.request')).observation;await next()
 const actual=await page.evaluate(()=>Object.fromEntries([...document.querySelectorAll('section')].map(s=>[s.getAttribute('aria-label'),s.querySelector('input')!.value])))
 if(actual['profile one']!=='Alice'||actual['profile two']!=='Dana')throw new Error('Wrong row changed')
 runs.push({scenario:{id,source:'tests/e2e/jev-observation.spec.ts real DOM remount/correction'},actual,actions,decision:{kind:'complete'}});await page.close()
}
}finally{await browser.close()}
writeFileSync(prefix+'.json',JSON.stringify({cases,runs},null,2)+'\n')
console.log(JSON.stringify({cases:cases.map(c=>({id:c.id,expected:c.expected,progress:c.request.state.progress,candidates:c.request.state.candidates})),runs:runs.map(r=>({id:r.scenario.id,actual:r.actual,decision:r.decision.kind,actions:r.actions.length}))},null,2))
