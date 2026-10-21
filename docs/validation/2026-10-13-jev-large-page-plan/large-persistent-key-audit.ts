import {readFileSync,writeFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {localPageFactsFingerprint} from '../../../src/server/jev-local-plan.js'
const dir='docs/validation/2026-10-13-jev-large-page-plan'
const input=JSON.parse(readFileSync(`${dir}/runtime-candidate-v3-persistent-r3.json`,'utf8'))
const hash=(x:string)=>createHash('sha256').update(x).digest('hex')
const recovered=new Set<string>(),rows:any[]=[]
for(const h of input.http.filter((x:any)=>x.url.includes('api.typesafe.ai'))){
 const m=input.models.find((x:any)=>x.failure==='PROVIDER_UNAVAILABLE'&&Math.abs(Date.parse(x.startedAt)-h.started)<1000)
 if(!m)throw new Error(`No matching model call for HTTP sequence ${h.sequence}`)
 const before=input.row.frames.filter((f:any)=>f.at<=h.started)
 const observations=before.filter((f:any)=>f.direction==='out'&&f.message.type==='tool.result').map((f:any)=>f.message.payload.result.payload.result.observation).filter(Boolean)
 const observation=observations.at(-1)
 const applied=input.models.filter((x:any)=>x.event==='jev.local.plan_applied'&&Date.parse(x.occurredAt)<=h.started).at(-1)
 const factsVersion=applied.details.factsVersion
 const successfulExecutions=before.filter((f:any)=>f.direction==='out'&&f.message.type==='tool.result'&&f.message.payload.result.type==='page.execute.result'&&f.message.payload.result.payload.result.status==='succeeded').length
 const page=localPageFactsFingerprint({observation,factsVersion})
 const progress=JSON.stringify({page,successfulExecutions})
 const key=JSON.stringify({progress,request:m.input})
 const alreadyRecovered=recovered.has(key),sizeBefore=recovered.size
 if(!alreadyRecovered)recovered.add(key)
 rows.push({httpSequence:h.sequence,modelCallIndex:m.callIndex,taskRevision:m.taskRevision,goalId:m.goalId,startedAt:m.startedAt,status:h.status,reason:m.failure,stage:m.details.decisionStage,providerDetails:m.details.providerDetails,intent:m.input.state.task.intent,value:m.input.state.task.value,constraints:m.input.state.task.constraints,observationId:observation.page.observationId,pageRevision:observation.page.pageRevision,factsVersion,successfulExecutions,pageFingerprintHash:hash(page),progressHash:hash(progress),requestHash:hash(JSON.stringify(m.input)),pageRequestHash:hash(JSON.stringify(m.input.state.page)),questionsHash:hash(JSON.stringify(m.input.questions)),recoveredObstacleKeyHash:hash(key),alreadyRecovered,reconstructedSetSizeBefore:sizeBefore,reconstructedSetSizeAfter:recovered.size})
}
const report={scope:'Read-only exact replay of the frozen implementation key from captured model request and latest raw SDK observation. No model calls. Set counts are reconstructed, not emitted telemetry.',implementation:'agent.ts:1780 JSON.stringify({progress: progress(), request}); progress includes localPageFactsFingerprint and successful execution count. agent.ts:1850 stops when the exact key is already in recoveredObstacles. No global hard limit of three failures exists here.',sameAgentSourceV2V3:JSON.parse(readFileSync(`${dir}/runtime-candidate-v2-manifest.json`,'utf8')).sources['src/server/agent.ts']===JSON.parse(readFileSync(`${dir}/runtime-candidate-v3-manifest.json`,'utf8')).sources['src/server/agent.ts'],rows,providerRecoveryEvents:input.models.filter((x:any)=>x.event==='jev.local.provider_recovery'),noDedicatedNumericBudgetEvents:!input.models.some((x:any)=>/budget|obstacle_count|recovery_count/.test(x.event??'')),inputHash:hash(readFileSync(`${dir}/runtime-candidate-v3-persistent-r3.json`,'utf8'))}
writeFileSync(`${dir}/runtime-candidate-v3-persistent-key-audit.json`,JSON.stringify(report,null,2)+'\n')
console.log(JSON.stringify({sameAgentSourceV2V3:report.sameAgentSourceV2V3,calls:rows.length,distinctProgress:new Set(rows.map(x=>x.progressHash)).size,distinctPageRequests:new Set(rows.map(x=>x.pageRequestHash)).size,distinctQuestions:new Set(rows.map(x=>x.questionsHash)).size,distinctKeys:new Set(rows.map(x=>x.recoveredObstacleKeyHash)).size,stopOnCalls:rows.filter(x=>x.alreadyRecovered).map(x=>x.httpSequence)}))
