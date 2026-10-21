import { readFileSync, writeFileSync, appendFileSync, existsSync } from 'node:fs'
import { createJevEvaluator } from '../../src/server/jev-client.js'
const root='.logs/jev-gap-effect-20260929/'
const cases:any[]=JSON.parse(readFileSync(root+'direct-neighbor-cases.json','utf8'))
const out=root+'direct-neighbor-results.jsonl';if(existsSync(out))throw Error('Output exists')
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
