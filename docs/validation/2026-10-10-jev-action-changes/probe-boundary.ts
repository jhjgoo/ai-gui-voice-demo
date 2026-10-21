import { readFileSync,appendFileSync,existsSync } from 'node:fs'
import { createJevEvaluator } from '../../../src/server/jev-client.js'
import { localResultRequest,consumeLocalResult } from '../../../src/server/jev-local-primitives.js'
import { localChoice } from '../../../src/server/jev-local-dispatch.js'
const [input,output]=process.argv.slice(2)
if(!input||!output||existsSync(output))throw new Error('Provide frozen input/new output')
const cases=JSON.parse(readFileSync(input,'utf8')).filter((c:any)=>c.id.startsWith('entry')||c.id==='click-no-effect'||c.id==='loading')
const evaluate=createJevEvaluator({model:'bocha-jev-v1'})
// Diagnostic paraphrase only. Never a runtime intent rewrite or business-specific template.
for(const c of cases)for(const stage of ['route','result']){
 const route=structuredClone(c.request)
 route.state.task.intent='Make the new-record editor visible. This local task ends at opening it; filling and saving are separate tasks.'
 const request=stage==='route'?route:localResultRequest({...route.state,readback:{content:route.state.page.content,validationErrors:[]}})
 const expected=stage==='route'?c.expected:[c.id.endsWith('after')?'satisfied':'unsatisfied']
 const row:any={id:c.id,stage,request,expected,startedAt:new Date().toISOString()};const start=performance.now()
 try{row.response=await evaluate(request);row.choice=stage==='route'?localChoice(row.response.answers.tool,.7):consumeLocalResult(request,row.response,{model:'bocha-jev-v1',positiveMin:.8,negativeMax:.2,evidence:'frozen experimental interval; diagnostic only'}).status;row.pass=expected.includes(row.choice)}
 catch(e){row.error=e instanceof Error?e.name:'Unknown';row.pass=false}
 row.durationMs=performance.now()-start;appendFileSync(output,JSON.stringify(row)+'\n');console.log(JSON.stringify({id:c.id,stage,choice:row.choice,pass:row.pass,error:row.error}))
}
