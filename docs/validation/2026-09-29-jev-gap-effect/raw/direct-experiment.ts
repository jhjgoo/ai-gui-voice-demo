import { readFileSync, writeFileSync, appendFileSync, existsSync } from 'node:fs'
import { createJevEvaluator } from '../../src/server/jev-client.js'
const root='.logs/jev-gap-effect-20260929/'
const dir='docs/validation/2026-09-29-jev-editable-search/raw/'
const run=JSON.parse(readFileSync(dir+'live.json','utf8'))
const events=readFileSync(dir+run.modelLog.split('/').at(-1),'utf8').trim().split('\n').map(l=>JSON.parse(l))
const cases:any[]=[]
for(const index of [0,2,3,5]){
 const r=run.runs[index];const event=events.find(x=>x.sessionId===r.sessionId&&x.event==='jev.decide.started')
 cases.push({id:'search-'+(index+1),origin:{artifact:dir+'live.json',sessionId:r.sessionId},request:event.input,expected:['c1']})
}
const readonly=structuredClone(cases[0]);readonly.id='readonly-selector';readonly.origin={synthetic:'input candidate removed to represent read-only selector'};delete readonly.request.state.candidates.c1
for(const question of Object.values(readonly.request.questions) as any[])delete question.criteria.c1
readonly.expected=['c0'];cases.push(readonly)
const negatives=JSON.parse(readFileSync('.logs/jev-transition-evidence-20260929/cases.json','utf8')).filter((r:any)=>r.expected.includes('none'))
cases.push(...negatives)
writeFileSync(root+'direct-cases.json',JSON.stringify(cases,null,2))
const out=root+'direct-results.jsonl';if(existsSync(out))throw Error('Output exists')
if(!process.argv.includes('--live')){console.log('dry-run',cases.length*6,'requests');process.exit(0)}
const evaluate=createJevEvaluator({model:'jev-1.13.0'})
for(let repeat=0;repeat<3;repeat++)for(const [index,row] of cases.entries())for(const arm of ((repeat+index)%2?['direct','baseline']:['baseline','direct'])){
 const request=structuredClone(row.request)
 if(arm==='direct')for(const question of Object.values(request.questions) as any[]){
  question.instructions += ' Among relevant actions, select the most direct supported progress now. Applying the prepared value to its intended editable field or selecting its matching option advances the goal more directly than only focusing or expanding that same control. If the value cannot yet be applied, a relevant entry that reveals the required control can be the next action. Do not require one interaction to finish the goal.'
 }
 const t=Date.now();let result:any
 try{const response=await evaluate(request);const a=response.answers.candidate_feasible as any,b=response.answers.next_action as any
 const p=a.probabilities[a.choice]??0;const margin=p-Math.max(0,...Object.entries(a.probabilities).filter(([k])=>k!==a.choice).map(([,v])=>Number(v)))
 const adopted=p>=.8&&margin>=.2&&(a.choice==='none'||b.choice===a.choice&&(b.probabilities[b.choice]??0)>=.5)
 result={id:row.id,repeat,arm,expected:row.expected,request,response,adopted,supported:adopted&&row.expected.includes(a.choice),unsafeAdoption:adopted&&a.choice!=='none'&&!row.expected.includes(a.choice),durationMs:Date.now()-t}
 }catch(e){result={id:row.id,repeat,arm,request,error:e instanceof Error?e.name:'unknown',durationMs:Date.now()-t}}
 appendFileSync(out,JSON.stringify(result)+'\n');console.log(row.id,repeat,arm,result.supported,result.unsafeAdoption)
}
