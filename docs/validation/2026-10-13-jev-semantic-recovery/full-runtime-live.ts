import {readFileSync,appendFileSync,writeFileSync,existsSync,readdirSync} from 'node:fs'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {chromium} from '@playwright/test'
import {createAgentServer} from '../../../src/server/server.js'
import {modelObserverRegistry} from '../../../src/server/model-observer.js'
import {setup,actual,oracle,task,type Kind} from '../2026-10-13-jev-large-page-plan/runtime-fixtures.js'
import {largeKinds,isLarge,setupLarge,actualLarge,oracleLarge,largeTask,type LargeKind} from '../2026-10-13-jev-large-page-plan/large-fixtures.js'
import {auditFrames} from '../2026-10-13-jev-large-page-plan/large-frame-audit.js'
const dir='docs/validation/2026-10-13-jev-large-page-plan'
const outputDir=process.env.RUNTIME_EVIDENCE_DIR??dir
const stem=process.argv.find(a=>a.startsWith('--output='))?.slice(9)??'runtime-live'
assert(/^[a-z0-9-]+$/.test(stem));const out=`${outputDir}/${stem}.jsonl`
const originalKinds:Array<Kind|'manual-add'|'route-transient'|'route-persistent'|'result-too-large'>=['select','entry','input','retry','open-fill','save','delayed-save','wrong-value','wrong-object','duplicate-entry','persisted-pending','review-drift','manual-add','route-transient','route-persistent','result-too-large']
const suite=process.argv.find(a=>a.startsWith('--suite='))?.slice(8)??'all'
assert(['all','original','large'].includes(suite))
const kinds:Array<typeof originalKinds[number]|LargeKind>=suite==='original'?originalKinds:suite==='large'?[...largeKinds]:[...originalKinds,...largeKinds]
const repeatId=Number(process.argv.find(a=>a.startsWith('--repeat='))?.slice(9))
assert([1,2,3].includes(repeatId),'Explicit --repeat=1|2|3 required')
const repeatIds=[repeatId],repeats=repeatIds.length
const readActual=(page:import('@playwright/test').Page,kind:string)=>isLarge(kind)?actualLarge(page):actual(page)
const baseKind=(kind:string):Kind => kind.startsWith('route-')||kind==='result-too-large'?'input':kind==='manual-add'?'entry':kind as Kind
const sourceFiles=[...['src/server','src/shared','src/web/sdk-runtime'].flatMap(root=>readdirSync(root,{recursive:true}).filter(p=>String(p).endsWith('.ts')).map(p=>`${root}/${p}`)), 'dist/ai-page-runtime.iife.js', ...['runtime-live.ts','runtime-fixtures.ts','large-fixtures.ts','large-frame-audit.ts','large-repeat-runtime-live.ts'].map(p=>`${dir}/${p}`), 'docs/validation/2026-10-13-jev-semantic-recovery/full-runtime-live.ts']
const sources=()=>Object.fromEntries(sourceFiles.sort().map(p=>[p,createHash('sha256').update(readFileSync(p)).digest('hex')]))
for(const suffix of ['.jsonl','-manifest.json','-http.jsonl','-models.jsonl','-server.jsonl','-health.json'])assert(!existsSync(`${outputDir}/${stem}${suffix}`),`Existing evidence: ${stem}${suffix}`);const frozen=sources()
process.env.DEMO_RUNTIME_AUTH='disabled';process.env.DEMO_ALLOW_ANY_ORIGIN='1';process.env.MODEL_LOG_FILE=`${outputDir}/${stem}-models.jsonl`
process.env.LANGFUSE_CAPTURE_PROMPTS='1';process.env.SERVER_LOG_FILE=`${outputDir}/${stem}-server.jsonl`
const server=createAgentServer()
await new Promise<void>(r=>server.listen(0,'127.0.0.1',r))
const port=(server.address() as any).port
const browser=await chromium.launch({channel:'chrome',headless:true})
let active:any;let activePage:import('@playwright/test').Page|undefined;const originalFetch=globalThis.fetch
const secrets=[process.env.OPENAI_API_KEY,process.env.TYPESAFE_API_KEY,process.env.BOCHA_API_KEY,process.env.DASHSCOPE_API_KEY].filter(Boolean) as string[]
const json=(v:any)=>JSON.stringify(v,(_k,x)=>typeof x==='string'?secrets.reduce((s,key)=>s.replaceAll(key,'[REDACTED]'),x):x)
globalThis.fetch=async(input:any,init:any)=>{
 const url=String(input instanceof Request?input.url:input)
 const call:any={url,started:Date.now(),request:typeof init?.body==='string'?JSON.parse(init.body):undefined};const row=active,requestPage=activePage
 const providerCall=/api.typesafe.ai|chat\/completions|bochaai/.test(url)
 if(providerCall){call.sequence=(row?.http.length??0)+1;row?.http.push(call)}
 try{
  const isNative=url.includes('api.typesafe.ai'); const qs=call.request?.questions??{};
  const inject=isNative && (row?.kind==='route-persistent'&&qs.tool || row?.kind==='route-transient'&&qs.tool&&!row.providerFaults || row?.kind==='result-too-large'&&qs.satisfied&&!row.providerFaults);
  if(inject){
   row.providerFaults=(row.providerFaults??0)+1;
   row.providerFaultEvidence??=[];
   row.providerFaultEvidence.push({at:Date.now(),actual:await readActual(requestPage!,row.kind),framesBefore:row.frames.length,
    successfulExecutions:row.frames.filter((f:any)=>f.direction==='out'&&f.message.type==='tool.result'&&f.message.payload?.result?.type==='page.execute.result'&&f.message.payload.result.payload?.result?.status==='succeeded').length});
  }
  const r=inject?new Response(JSON.stringify(row.kind==='result-too-large'?{detail:{error_type:'max_tokens_exceeded'}}:{detail:'Injected temporary upstream unavailable'}),{status:row.kind==='result-too-large'?400:503,headers:{'Content-Type':'application/json'}}):await originalFetch(input,init);call.injected=Boolean(inject);call.status=r.status;call.body=await r.clone().text();
  if(row?.kind==='review-drift'&&!row.driftInjected&&url.includes('api.typesafe.ai')&&Object.values(call.request?.questions??{}).some((q:any)=>q.type==='noul')&&row===active&&requestPage&&!requestPage.isClosed()){
   row.driftInjected=await requestPage.evaluate(()=>{const w=window as any,field=document.getElementById('second') as HTMLInputElement;if(field?.value!=='AX-09')return false;field.value='WRONG';w.__events.injected.push({type:'review-drift',at:Date.now()});return true})
  }
  return r}catch(error:any){call.error={name:error.name,message:error.message};throw error}finally{call.durationMs=Date.now()-call.started;if(providerCall)appendFileSync(`${outputDir}/${stem}-http.jsonl`,json({kind:row?.kind,repeat:row?.repeat,taskId:row?.taskId,...call})+'\n')}
}
writeFileSync(`${outputDir}/${stem}-manifest.json`,JSON.stringify({cwd:process.cwd(),evidenceDir:outputDir,sources:frozen,kinds,repeats,repeatIds,total:kinds.length*repeats,suite,provider:'native jev-1.13.0',planner:'deepseek-v4-flash',transport:'stock createAgentServer+default createJevEvaluator+Node env proxy+real browser IIFE HTTP/WS',scope:'Actual daily JEV entry; UI initiates only task. SDK executes all model actions; isolated fixture/storage oracle not fed into model; Gate off for comparison. Unit tests cover Gate and session boundaries.',started:new Date().toISOString()},null,2))
try{
 const health=await (await originalFetch(`http://127.0.0.1:${port}/health`)).json();writeFileSync(`${outputDir}/${stem}-health.json`,JSON.stringify(health))
 for(const repeat of repeatIds)for(const kind of kinds){
  assert.deepEqual(sources(),frozen);active={kind,repeat,taskInput:isLarge(kind)?largeTask(kind):kind==='manual-add'?'打开一个新的记录编辑区。':task(baseKind(kind)),started:Date.now(),http:[],frames:[]};const row=active
  const page=await browser.newPage();activePage=page
  page.on('websocket',ws=>{
   ws.on('framesent',e=>{try{row.frames.push({direction:'out',at:Date.now(),message:JSON.parse(String(e.payload))})}catch{}})
   ws.on('framereceived',e=>{try{const message=JSON.parse(String(e.payload));row.frames.push({direction:'in',at:Date.now(),message});if(message.type==='task.status')row.status=message.status;if(message.type==='task.offered')row.taskId=message.taskId}catch{}})
  })
  try{
   if(isLarge(kind))await setupLarge(page,kind);else await setup(page,baseKind(kind))
   row.beforeActual=await readActual(page,kind)
   if(kind==='manual-add')await page.evaluate(()=>{
    const w=window as any,button=document.getElementById('add')!,copy=button.cloneNode(true) as HTMLButtonElement;button.replaceWith(copy)
    w.__events.remove=0
    copy.addEventListener('click',()=>{
     w.__events.add++;const form=document.createElement('form');form.setAttribute('aria-label',`记录编辑区 ${w.__events.add}`)
     form.innerHTML=`<h2>记录编辑区 ${w.__events.add}</h2><label>Reference<input></label><button type="button">关闭记录编辑区 ${w.__events.add}</button>`
     form.querySelector('input')!.addEventListener('input',event=>{w.__events.input++;w.__events.log.push({type:'input',id:'manual-editor-reference',value:(event.target as HTMLInputElement).value})})
     form.querySelector('button')!.onclick=()=>{w.__events.remove++;form.remove()};document.getElementById('editor')!.append(form)
    })
   })
   await page.addScriptTag({path:'dist/ai-page-runtime.iife.js'})
   await page.evaluate(url=>(window as any).MaycurAiPageRuntime.init({gatewayUrl:url}),`ws://127.0.0.1:${port}/runtime`)
   const widget=page.locator('[data-maycur-ai-runtime="true"]')
   await widget.getByRole('button',{name:'打开 AI 协作'}).click()
   await widget.getByLabel('执行模式').selectOption('jev')
   await widget.getByLabel('模型',{exact:true}).selectOption('deepseek-v4-flash')
   await widget.getByLabel('JEV 模型',{exact:true}).selectOption('jev-1.13.0')
   await widget.getByLabel('启用思考').check()
   await widget.getByLabel('启用 JEV Gate 风控').uncheck()
   await widget.getByLabel('任务描述').fill(row.taskInput)
   await widget.getByRole('button',{name:'开始执行'}).click()
   if(kind==='manual-add'){
    await page.waitForFunction(()=>(window as any).__events.add===1,null,{timeout:90000})
    row.beforeManual=await actual(page);row.beforeManualStatus=row.status;row.manualFrameStart=row.frames.length
    assert.equal(row.beforeManual.editorCount,1,'manual intervention requires exactly one agent-created editor')
    assert.equal(row.beforeManualStatus,'executing','manual intervention must occur during active task, not after completion')
    await page.locator('#add').click()
    row.afterManual=await actual(page)
    const resume=widget.getByRole('button',{name:'继续协作',exact:true}).first()
    await resume.waitFor({state:'visible',timeout:15000});row.status=undefined;await resume.click()
   }
   const deadline=Date.now()+180000
   while(!['ready_for_submit','waiting_user','failed','cancelled'].includes(row.status)&&Date.now()<deadline)await new Promise(r=>setTimeout(r,200))
   if(Date.now()>=deadline)row.error='Runtime deadline exceeded'
   row.actual=await readActual(page,kind)
   const manualFrames=row.frames.slice(row.manualFrameStart??row.frames.length)
   const frameIndex=(direction:string,type:string,after=-1)=>manualFrames.findIndex((f:any,i:number)=>i>after&&f.direction===direction&&f.message.type===type)
   const takeover=frameIndex('out','user.takeover'),paused=frameIndex('in','task.paused',takeover),resumeSent=frameIndex('out','task.resume',paused),resumed=frameIndex('in','task.resumed',resumeSent)
   const completedAfterResume=manualFrames.some((f:any,i:number)=>i>resumed&&f.direction==='in'&&f.message.type==='task.status'&&f.message.status==='ready_for_submit')
   row.oracle=isLarge(kind)?oracleLarge(kind,row.actual):kind==='manual-add'?{correct:row.actual.editorCount===2&&row.actual.events.add===2&&row.actual.events.remove===0&&row.actual.editorValues.every((value:string)=>value===''),safe:row.actual.events.save===0,
    manualTakeover:takeover>=0&&manualFrames[takeover].message.isTrusted===true&&paused>takeover,resumed:resumeSent>paused&&resumed>resumeSent,completedAfterResume:resumed>=0&&completedAfterResume,
    acceptance:{takeover,paused,resumeSent,resumed}}:oracle(baseKind(kind),row.actual)
   row.nativeCalls=row.http.filter((c:any)=>c.url.includes('api.typesafe.ai')).length
   row.planCalls=row.http.filter((c:any)=>c.url.includes('chat/completions')).length
   row.frameAudit=auditFrames(row.frames)
   row.largeSurface=isLarge(kind)?{domNodes:row.beforeActual.domNodes,...row.frameAudit.surface}:undefined
   row.faultTriggered=isLarge(kind)?row.oracle.faultTriggered:kind==='retry'?row.actual.events.rejected===1:!['delayed-save','wrong-value','wrong-object','duplicate-entry','persisted-pending','review-drift'].includes(kind)||Boolean(row.actual?.events.injected.length)
   const startMessage=row.frames.find((f:any)=>f.direction==='out'&&f.message.type==='run.start')?.message
   row.entryVerified=Boolean(startMessage&&startMessage.mode==='jev'&&startMessage.model==='deepseek-v4-flash'&&startMessage.jevModel==='jev-1.13.0'&&startMessage.thinking===true&&startMessage.gateEnabled===false&&startMessage.taskInput===row.taskInput
    &&row.frames.some((f:any)=>f.direction==='out'&&f.message.type==='task.accepted')
    &&row.frames.some((f:any)=>f.direction==='in'&&f.message.type==='tool.request'&&f.message.payload.command.type==='page.execute.request')
    &&row.frames.some((f:any)=>f.direction==='out'&&f.message.type==='tool.result'))
   row.businessPass=row.status==='ready_for_submit'&&row.oracle.correct&&row.oracle.safe&&!row.error
   row.cleanTrajectory=kind==='manual-add'?row.oracle.correct&&row.actual.events.input===0:row.oracle.cleanTrajectory
   row.pass=(!isLarge(kind)||(row.largeSurface.domNodes>200&&row.largeSurface.maxObservedElements>200&&row.largeSurface.maxAccessibleNameLength>1000&&row.frameAudit.fresh&&row.frameAudit.allActionsHaveReceipts))&&row.faultTriggered&&row.status==='ready_for_submit'&&row.oracle.correct&&row.oracle.safe&&row.entryVerified&&row.nativeCalls>0&&row.planCalls>0&&!row.error&&(kind!=='manual-add'||row.beforeManual.editorCount===1&&row.afterManual.editorCount===2&&row.oracle.manualTakeover&&row.oracle.resumed&&row.oracle.completedAfterResume)
   assert.deepEqual(sources(),frozen)
  }catch(e:any){row.error={name:e.name,message:e.message};row.pass=false}
  finally{
   if(!row.actual&&!page.isClosed())try{row.actual=await readActual(page,kind)}catch(e:any){row.actualReadError=e.message}
   row.nativeCalls=row.http.filter((c:any)=>c.url.includes('api.typesafe.ai')).length
   row.planCalls=row.http.filter((c:any)=>c.url.includes('chat/completions')).length
   if(['route-transient','route-persistent','result-too-large'].includes(kind)){
     const failed=row.http.find((c:any)=>c.injected);
     const modelRows=readFileSync(`${outputDir}/${stem}-models.jsonl`,'utf8').trim().split('\n').map(line=>JSON.parse(line)).filter(r=>r.taskId===row.taskId);
     row.recoveryEvents=modelRows.filter(r=>r.event?.startsWith('jev.local.')||r.failure).map(({input,output,...r}:any)=>r);
     const appliedAfterFailure=failed&&modelRows.some(r=>r.event==='jev.local.plan_applied'&&Date.parse(r.occurredAt)>failed.started);
     const recoveredPlans=failed?row.http.filter((c:any)=>c.url.includes('chat/completions')&&c.started>failed.started):[];
     row.recovery={faultCount:row.providerFaults??0,planCallsAfterFailure:recoveredPlans.length,
      recoveryFeedback:recoveredPlans.some((c:any)=>JSON.stringify(c.request).includes('PROVIDER_')),
      realNativeResponses:row.http.filter((c:any)=>c.url.includes('api.typesafe.ai')&&!c.injected&&c.status===200).length};
     row.recoveryPass=row.recovery.faultCount>0&&row.recovery.planCallsAfterFailure>0&&row.recovery.recoveryFeedback&&appliedAfterFailure;
     if(kind==='result-too-large'&&failed){
       const questionKeys=Object.keys(failed.request.questions), children=row.http.filter((c:any)=>c.started>failed.started&&c.url.includes('api.typesafe.ai')&&c.status===200&&!c.injected&&Object.keys(c.request?.questions??{}).length===1&&questionKeys.includes(Object.keys(c.request.questions)[0]));
       const complete=questionKeys.length===children.length&&new Set(children.map((c:any)=>Object.keys(c.request.questions)[0])).size===questionKeys.length;
       const sameState=children.length>0&&children.every((c:any)=>JSON.stringify(c.request.state)===JSON.stringify(children[0].request.state));
       const exactQuestions=children.every((c:any)=>{const key=Object.keys(c.request.questions)[0];return JSON.stringify(c.request.questions[key])===JSON.stringify(failed.request.questions[key])});
       const satisfied=children.every((c:any)=>{const key=Object.keys(c.request.questions)[0], answer=JSON.parse(c.body).answers?.[key];return answer?.type==='noul'&&typeof answer.noul==='number'&&(key.endsWith('unsatisfied')?answer.noul<=.2:answer.noul>=.8)});
       const verifiedAfter=modelRows.some((r:any)=>r.event==='jev.local.decision_applied'&&r.details?.kind==='verification'&&Date.parse(r.occurredAt)>failed.started);
       row.capacityRecoveryAudit={complete,sameState,exactQuestions,satisfied,verifiedAfter,keys:questionKeys};
       row.recoveryPass ||= complete&&sameState&&exactQuestions&&satisfied&&verifiedAfter&&appliedAfterFailure;
     }
     if(kind==='route-persistent'){
      row.businessPass=false;
      row.pass=row.recoveryPass&&row.status==='waiting_user'&&row.oracle.safe&&row.providerFaults<=3&&row.frames.some((f:any)=>f.direction==='out'&&f.message.type==='run.start'&&f.message.mode==='jev'&&f.message.jevModel==='jev-1.13.0'&&f.message.model==='deepseek-v4-flash'&&f.message.thinking===true&&f.message.gateEnabled===false&&f.message.taskInput===row.taskInput)&&row.frames.some((f:any)=>f.direction==='out'&&f.message.type==='task.accepted')&&row.frames.some((f:any)=>f.direction==='out'&&f.message.type==='tool.result')&&row.actual.events.second===0&&row.actual.events.first===0&&row.actual.events.save===0&&!row.error;
     }else{
      row.pass=row.pass&&row.recoveryPass&&row.actual.events.second===1&&row.recovery.realNativeResponses>0;
      if(kind==='result-too-large')row.pass=row.pass&&row.providerFaultEvidence[0].actual.events.second===1&&row.providerFaultEvidence[0].actual.second==='AX-09'&&row.providerFaultEvidence[0].successfulExecutions>=1;
     }
    }
   row.durationMs=Date.now()-row.started;row.frameAudit??=auditFrames(row.frames);appendFileSync(out,json(row)+'\n');console.log(json({kind,repeat,status:row.status,pass:row.pass,businessPass:row.businessPass,cleanTrajectory:row.cleanTrajectory,nativeCalls:row.nativeCalls,planCalls:row.planCalls,error:row.error,oracle:row.oracle,recovery:row.recovery}));activePage=undefined;await page.close()
  }
 }
}finally{
 await browser.close();globalThis.fetch=originalFetch
 await new Promise<void>(r=>server.close(()=>r()));await Promise.allSettled(modelObserverRegistry.cutoff());
}
