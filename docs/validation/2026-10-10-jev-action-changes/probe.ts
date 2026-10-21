import { readFileSync, appendFileSync, existsSync } from 'node:fs'
import { createJevEvaluator } from '../../../src/server/jev-client.js'
import { localChoice } from '../../../src/server/jev-local-dispatch.js'
const [input, output] = process.argv.slice(2)
if (!input || !output || existsSync(output)) throw new Error('Provide frozen input and new output')
const cases = JSON.parse(readFileSync(input, 'utf8'))
const evaluate = createJevEvaluator({ model: 'bocha-jev-v1' })
// Diagnostic only: projected IDs correspond only in these frozen, non-reordered fixtures.
function changes(before: any, after: any) {
 const fields = (n: any) => ({ id:n.id, name:n.name, role:n.role, value:n.value, state:n.state, selectedOption:n.selectedOption })
 const previous = before.nodes.map(fields), current = after.nodes.map(fields)
 const beforeLines = before.content.split('\n'), afterLines = after.content.split('\n')
 return { addedVisibleText: afterLines.filter((s:string)=>!beforeLines.includes(s)), removedVisibleText:beforeLines.filter((s:string)=>!afterLines.includes(s)),
 appeared:current.filter((n:any)=>!previous.some((p:any)=>p.id===n.id)), disappeared:previous.filter((n:any)=>!current.some((p:any)=>p.id===n.id)),
 changed:current.flatMap((n:any)=>{const old=previous.find((p:any)=>p.id===n.id);return old && JSON.stringify(old)!==JSON.stringify(n)?[{before:old,after:n}]:[]}) }
}
for (let repeat=1;repeat<=3;repeat++) for (const c of cases) for (const arm of ['baseline','changes']) {
 const request=structuredClone(c.request)
 if(arm==='changes' && c.before) request.state.observedChanges=changes(c.before,request.state.page)
 const row:any={id:c.id,repeat,arm,request,expected:c.expected,startedAt:new Date().toISOString()}; const start=performance.now()
 try { row.response=await evaluate(request);row.choice=localChoice(row.response.answers.tool,.7);row.pass=c.expected.includes(row.choice) }
 catch(e){row.error=e instanceof Error?e.name:'Unknown';row.pass=false}
 row.durationMs=performance.now()-start;appendFileSync(output,JSON.stringify(row)+'\n');console.log(JSON.stringify({id:c.id,repeat,arm,choice:row.choice,pass:row.pass,error:row.error}))
}
