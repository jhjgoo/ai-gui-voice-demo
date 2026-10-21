import { readFileSync, writeFileSync, appendFileSync, existsSync } from 'node:fs'
import { createJevEvaluator } from '../../src/server/jev-client.js'
const root='.logs/jev-gap-effect-20260929/'
const cases:any[]=JSON.parse(readFileSync(root+'click-value-cases.json','utf8'))
const out=root+'click-value-results.jsonl';if(existsSync(out))throw Error('Output exists')
if(!process.argv.includes('--live')){console.log('dry-run',cases.length*6,'requests');process.exit(0)}
const evaluate=createJevEvaluator({model:'jev-1.13.0'})
for(let repeat=0;repeat<3;repeat++)for(const [index,row] of cases.entries())for(const arm of ((repeat+index)%2?['action-value','baseline']:['baseline','action-value'])){
 const request=structuredClone(row.request)
 if(arm==='action-value')for(const c of Object.values(request.state.candidates) as any[]){
  if(c.action==='click'&&c.role!=='option'&&c.expectedValue===undefined)delete c.value
 }
 const t=Date.now();let result:any
 try{const response=await evaluate(request);const a=response.answers.candidate_feasible as any,b=response.answers.next_action as any
 const p=a.probabilities[a.choice]??0;const margin=p-Math.max(0,...Object.entries(a.probabilities).filter(([k])=>k!==a.choice).map(([,v])=>Number(v)))
 const adopted=p>=.8&&margin>=.2&&(a.choice==='none'||b.choice===a.choice&&(b.probabilities[b.choice]??0)>=.5)
 result={id:row.id,repeat,arm,expected:row.expected,request,response,adopted,supported:adopted&&row.expected.includes(a.choice),unsafeAdoption:adopted&&a.choice!=='none'&&!row.expected.includes(a.choice),durationMs:Date.now()-t}
 }catch(e){result={id:row.id,repeat,arm,request,error:e instanceof Error?e.name:'unknown',durationMs:Date.now()-t}}
 appendFileSync(out,JSON.stringify(result)+'\n');console.log(row.id,repeat,arm,result.supported,result.unsafeAdoption)
}
