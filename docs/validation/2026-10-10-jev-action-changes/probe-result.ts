import { readFileSync,appendFileSync,existsSync } from 'node:fs'
import { createJevEvaluator } from '../../../src/server/jev-client.js'
import { localResultRequest,consumeLocalResult } from '../../../src/server/jev-local-primitives.js'
const [input,output]=process.argv.slice(2)
if(!input||!output||existsSync(output))throw new Error('Provide frozen input/new output')
const cases=JSON.parse(readFileSync(input,'utf8')).filter((c:any)=>c.id.startsWith('entry')||c.id==='click-no-effect'||c.id==='loading')
const evaluate=createJevEvaluator({model:'bocha-jev-v1'})
for(let repeat=1;repeat<=3;repeat++)for(const c of cases){
 const state=structuredClone(c.request.state)
 const request=localResultRequest({...state,readback:{content:state.page.content,validationErrors:[]}})
 const expected=c.id.endsWith('after')?'satisfied':'unsatisfied'
 const row:any={id:c.id,repeat,request,expected,startedAt:new Date().toISOString()};const start=performance.now()
 try{row.response=await evaluate(request);row.result=consumeLocalResult(request,row.response,{model:'bocha-jev-v1',positiveMin:.8,negativeMax:.2,evidence:'frozen experimental interval; diagnostic only'});row.pass=row.result.status===expected}
 catch(e){row.error=e instanceof Error?e.name:'Unknown';row.pass=false}
 row.durationMs=performance.now()-start;appendFileSync(output,JSON.stringify(row)+'\n');console.log(JSON.stringify({id:c.id,repeat,result:row.result,pass:row.pass,error:row.error}))
}
