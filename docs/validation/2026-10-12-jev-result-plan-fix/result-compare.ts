import {readFileSync,writeFileSync,appendFileSync,existsSync}from'node:fs'
import assert from'node:assert/strict'
import{localResultRequest,consumeLocalResult,projectLocalResultEvidence}from'../../../src/server/jev-local-primitives.js'
import{providerCapture}from'../2026-10-12-jev-local-tools/provider.js'
const dir='docs/validation/2026-10-12-jev-result-plan-fix',out=`${dir}/result-compare.jsonl`;assert(!existsSync(out))
const files=['docs/validation/2026-10-12-jev-generated-checks/cases.json','docs/validation/2026-10-12-jev-native-followup/holdout-cases.json','docs/validation/2026-10-12-jev-explicit-readback/holdout-cases.json','docs/validation/2026-10-12-jev-complete-verification/fresh-cases.json']
const cases=files.flatMap((f,i)=>JSON.parse(readFileSync(f,'utf8')).filter((c:any)=>i!==0||c.family==='input'))
const loops=readFileSync('docs/validation/2026-10-12-jev-page-plan-fix/loop-final.jsonl','utf8').trim().split('\n').map(l=>JSON.parse(l))
for(const kind of['select','entry','input','retry']){const row=loops.find(r=>r.kind===kind&&r.repeat===1);const req=[...row.trace].reverse().find(t=>t.productionRequest?.questions.satisfied)?.productionRequest;assert(req);cases.push({id:'actual-'+kind,state:req.state,expected:'satisfied',expectedConditions:Object.fromEntries(['outcome',...(req.state.task.constraints??[]).map((_:unknown,i:number)=>`constraint_${i}`)].map(id=>[id,'satisfied']))})}
writeFileSync(`${dir}/result-cases.json`,JSON.stringify(cases,null,2))
const policy={model:'jev-1.13.0',positiveMin:.8,negativeMax:.2,evidence:'Unchanged explicit experimental policy'}
writeFileSync(`${dir}/result-compare-design.json`,JSON.stringify({cases:cases.map((c:any)=>c.id),arms:['raw','paired'],repeats:1,policy,scope:'All previously exposed cases plus actual failed final-page requests. New product pairing; questions and thresholds unchanged.'},null,2))
const capture=providerCapture()
try{for(let i=0;i<cases.length;i++)for(const arm of i%2?['paired','raw']:['raw','paired']){
 const c=cases[i],request=localResultRequest(arm==='paired'?projectLocalResultEvidence(c.state):c.state)
 assert.deepEqual(request.questions,localResultRequest(c.state).questions)
 const run=await capture.run('jev-1.13.0',request),r:any={id:c.id,arm,expected:c.expected,expectedConditions:c.expectedConditions,request,...run}
 if(run.response){r.result=consumeLocalResult(request,run.response,policy);r.pass=r.result.status===c.expected;r.falseComplete=r.result.status==='satisfied'&&c.expected!=='satisfied';r.allConditions=r.result.conditions.every((x:any)=>c.expectedConditions[x.id]===x.status)}
 appendFileSync(out,JSON.stringify(r)+'\n');console.log(JSON.stringify({id:c.id,arm,status:r.result?.status,pass:r.pass,falseComplete:r.falseComplete,error:r.error}))
}}finally{capture.restore()}
