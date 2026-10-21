import { createServer } from 'node:http'
import { randomUUID } from 'node:crypto'
import { appendFileSync, writeFileSync } from 'node:fs'
import { chromium } from '@playwright/test'
import { FakeToolCallingModel } from 'langchain'
import { AgentCore } from '../../src/server/agent.js'
import { ModelObserver } from '../../src/server/model-observer.js'
import { createJevEvaluator } from '../../src/server/jev-client.js'
import { browserBundle, dispatch } from '../../scripts/benchmark-jev-browser.js'
const directory='.logs/jev-observation-recovery-20260929'
const log=`${directory}/controlled.models.jsonl`;writeFileSync(log,'');process.env.MODEL_LOG_FILE=log;process.env.LANGFUSE_CAPTURE_PROMPTS='1'
let branch='';let requests=0
const received:any[]=[]
const server=createServer((req,res)=>{
 let body='';req.on('data',chunk=>body+=chunk);req.on('end',()=>{
  const request=JSON.parse(body);requests++;received.push({branch,request});
  if(branch==='timeout')return // Actual TCP request received; no response until client deadline.
  res.writeHead(200,{'content-type':'application/json'})
  res.end(JSON.stringify({model:'controlled-transport-fixture',usage:{input_tokens:0,output_tokens:0},answers:branch==='malformed'?{}:Object.fromEntries(Object.entries(request.questions).map(([key,q]:any)=>{const choice=key==='candidate_feasible'?'none':Object.keys(q.criteria)[0];return[key,{type:'choice',choice,confidence:1,probabilities:Object.fromEntries(Object.keys(q.criteria).map(k=>[k,k===choice?1:0]))}]}))}))
 })
})
await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));process.env.JEV_BASE_URL=`http://127.0.0.1:${(server.address() as any).port}`;process.env.TYPESAFE_API_KEY='controlled-fixture';process.env.JEV_TIMEOUT_MS='250'
const browser=await chromium.launch({channel:'chrome',headless:true});const bundle=await browserBundle();const runs:any[]=[]
try{
 for(const scenario of ['timeout','malformed','refusal','no-call']){
  branch=scenario;requests=0;const sessionId=`jev-controlled-observation-${scenario}-${randomUUID()}`
  const page=await browser.newPage();await page.setContent('<form aria-label="Profile"><label>Name<input aria-label="Name" value="Alice"></label><button type="button">Save profile</button></form>');await page.addScriptTag({content:bundle})
  const task=scenario==='no-call'?'Fill Profile Name with Nora without saving.':'Save Profile with Name Alice.'
  const material={version:1,request:task,values:[{id:'name',revision:1,value:scenario==='no-call'?'Nora':'Alice',source:'user-request'}],goals:[{id:'profile',outcome:task,objectRef:'Profile',dependsOn:[],valueRefs:['name'],fieldIntents:[{id:'name',meaning:'Name',valueRef:'name'}],hints:[],completion:scenario==='no-call'?'field_state':'object_state'}],gaps:[],coverage:[{requirement:task,goalIds:['profile'],gapIds:[]}]}
  const model=new FakeToolCallingModel({toolCalls:[[{id:'plan',name:'fill_plan',args:material}]]});const core=new AgentCore({model,jevEvaluate:createJevEvaluator({model:'jev-1.13.0'}),toolTimeoutMs:2000,pageWaitMs:0,maxSteps:8});const runtime:any[]=[];let queue=Promise.resolve();let ctx:any
  ctx=core.createRun(sessionId,event=>{if(event.type!=='tool.request')return;queue=queue.then(async()=>{const response=await dispatch(page,event.message);runtime.push({request:event.message,result:response});ctx.gateway.resolve(response)})},{mode:'jev',model:'deepseek-v4-flash',thinking:false,gateEnabled:false},task)
  await core.run(ctx);await queue;await ModelObserver.flushAll()
  const value=await page.locator('input').inputValue();const actions=runtime.filter(x=>x.request.type==='page.execute.request').length
  if(scenario==='no-call'?(requests!==0||value!=='Nora'||actions!==1):((scenario==='refusal'?requests<1:requests!==1)||value!=='Alice'||actions!==0))throw new Error('Independent fixture assertion failed '+scenario)
  runs.push({scenario,sessionId,providerKind:'controlled local HTTP, not Typesafe availability test',planKind:'FakeToolCallingModel',requests,value,actions,outcome:ctx.outcome,waitingForUser:ctx.waitingForUser,execution:ctx.executionSnapshot,runtime});writeFileSync(`${directory}/controlled-results.json`,JSON.stringify({runs,received},null,2)+'\n');console.log(JSON.stringify({scenario,sessionId,requests,actions,outcome:ctx.outcome,waitingForUser:ctx.waitingForUser}));await page.close()
 }
}finally{await ModelObserver.flushAll();await browser.close();server.closeAllConnections();await new Promise<void>(resolve=>server.close(()=>resolve()))}
