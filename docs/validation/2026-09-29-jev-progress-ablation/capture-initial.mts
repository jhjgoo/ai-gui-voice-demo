import { writeFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { chromium } from '@playwright/test'
import { browserBundle, dispatch } from '../../scripts/benchmark-jev-browser.js'
import { JevFillController, createJevControllerState } from '../../src/server/jev-fill-controller.js'
const bundle=await browserBundle(); const browser=await chromium.launch({channel:'chrome',headless:true})
const cases:any[]=[];const runs:any[]=[]
const scenarios=[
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
  return {model:'controlled-capture',usage:{input_tokens:0,output_tokens:0},answers:Object.fromEntries(Object.entries(request.questions).map(([id,q]:any)=>{const picked=q.criteria[choice]?choice:Object.keys(q.criteria)[0];return[id,{type:'choice',choice:picked,confidence:1,probabilities:Object.fromEntries(Object.keys(q.criteria).map(k=>[k,k===picked?1:0]))}]}))} as any
 }})
 let result:any
 for(let turn=0;turn<8;turn++){
  result=await controller.next(observation)
  if(result.kind!=='actions') break
  for(const proposed of result.actions){const applied=await send('page.execute.request',{action:proposed.action});actions.push({action:proposed.action,result:applied});controller.noteActionResult(applied);observation=applied.observation??(await send('page.observe.request')).observation}
 }
 const actual=await page.evaluate(()=>({inputs:[...document.querySelectorAll('input')].map(e=>e.value),city:(window as any).selectedCity}))
 runs.push({scenario,actual,decision:result,actions});await page.close()
}}finally{await browser.close()}
writeFileSync('.logs/jev-progress-ablation-20260929/captured.json',JSON.stringify({cases,runs},null,2)+'\n')
console.log(JSON.stringify({cases:cases.map(c=>({id:c.id,expected:c.expected,progress:c.request.state.progress,candidates:c.request.state.candidates})),runs:runs.map(r=>({id:r.scenario.id,actual:r.actual,decision:r.decision.kind,actions:r.actions.length}))},null,2))
