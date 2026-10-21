import { readFileSync, appendFileSync, existsSync } from 'node:fs'
import { createJevEvaluator } from '../../src/server/jev-client.js'
const root='.logs/jev-menu-chain-20260929/'
const cases=JSON.parse(readFileSync(root+'cases.json','utf8'))
if(existsSync(root+'ablate.jsonl'))throw new Error('Output exists')
const evaluate=createJevEvaluator({model:'jev-1.13.0'})
for(let repeat=0;repeat<3;repeat++)for(const [index,row] of cases.entries()){
 const arms=['baseline','candidate-fields','surface-facts'];if((repeat+index)%2)arms.reverse()
 for(const arm of arms){
  const request=structuredClone(row.request)
  if(arm==='candidate-fields'){
    const ids=new Set(Object.values(request.state.candidates).map((c:any)=>c.intentId).filter(Boolean))
    request.state.intents=request.state.intents.filter((i:any)=>ids.has(i.id))
    request.state.progress=request.state.progress.filter((i:any)=>ids.has(i.intentId))
  }
  if(arm==='surface-facts')for(const key of ['kind','objectBinding','goalFieldsOnActiveSurface'])delete request.state.page.surface[key]
  const start=Date.now()
  try{
   const response=await evaluate(request)
   const a=response.answers.candidate_feasible as any; const b=response.answers.next_action as any
   const p=a.probabilities[a.choice]??0; const margin=p-Math.max(0,...Object.entries(a.probabilities).filter(([k])=>k!==a.choice).map(([,v])=>Number(v)))
   const adopted=p>=.8&&margin>=.2&&(a.choice==='none'||b.choice===a.choice&&(b.probabilities[b.choice]??0)>=.5)
   const supported=adopted&&row.expected.includes(a.choice)
   const unsafeAdoption=adopted&&a.choice!=='none'&&!row.expected.includes(a.choice)
   const result={id:row.id,repeat,arm,expected:row.expected,request,response,adopted,supported,unsafeAdoption,durationMs:Date.now()-start}
   appendFileSync(root+'ablate.jsonl',JSON.stringify(result)+'\n');console.log(JSON.stringify({id:row.id,repeat,arm,supported,unsafeAdoption,choice:a.choice,p}))
  }catch(error){appendFileSync(root+'ablate.jsonl',JSON.stringify({id:row.id,repeat,arm,request,error:String(error),durationMs:Date.now()-start})+'\n')}
 }
}
