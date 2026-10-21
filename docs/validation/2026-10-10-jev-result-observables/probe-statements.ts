import { readFileSync,appendFileSync,existsSync } from 'node:fs'
import { createJevEvaluator } from '../../../src/server/jev-client.js'
const [input,output]=process.argv.slice(2)
if(!input||!output||existsSync(output))throw new Error('Provide frozen input/new output')
const cases=JSON.parse(readFileSync(input,'utf8'));const evaluate=createJevEvaluator({model:'bocha-jev-v1'})
// Human-authored diagnostic equivalents; never emitted by host in production.
for(const c of cases)for(const arm of ['question','statement']){
 const request={state:structuredClone(c.request.state),questions:{outcome:{type:'noul' as const,instructions:arm==='question'?'Is an editor for a new record currently visible on the page?':'The editor for a new record is open on the current page.'}}}
 const row:any={id:c.id,arm,request,expected:c.expected,startedAt:new Date().toISOString()};const start=performance.now()
 try{row.response=await evaluate(request);const p=row.response.answers.outcome.noul;row.result=p>=.8?'satisfied':p<=.2?'unsatisfied':'unknown';row.pass=row.result===row.expected}
 catch(e){row.error=e instanceof Error?e.name:'Unknown';row.pass=false}
 row.durationMs=performance.now()-start;appendFileSync(output,JSON.stringify(row)+'\n');console.log(JSON.stringify({id:c.id,arm,response:row.response?.answers,result:row.result,pass:row.pass,error:row.error}))
}
