import {readFileSync,writeFileSync,appendFileSync,existsSync} from 'node:fs'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {localResultRequest,projectLocalResultEvidence,consumeLocalResult} from '../../../src/server/jev-local-primitives.js'
import {providerCapture} from '../2026-10-12-jev-local-tools/provider.js'
const dir='docs/validation/2026-10-12-jev-result-plan-fix',out=`${dir}/fresh-result-final-regression.jsonl`
assert(!existsSync(out));const sha=(f:string)=>createHash('sha256').update(readFileSync(f)).digest('hex')
assert.equal(sha(`${dir}/fresh-result-observations.json`),'48170f675e2704934b6805fddcdcda35becf2d483cfc919ef7191a6b60166559')
const sources=['src/server/jev-local-primitives.ts','src/server/jev-client.ts',`${dir}/fresh-result-final-regression.ts`,`${dir}/fresh-result-observations.json`,`${dir}/candidate-final.json`,'docs/validation/2026-10-12-jev-local-tools/provider.ts']
const policy={model:'jev-1.13.0',positiveMin:.8,negativeMax:.2,evidence:'Unchanged experimental result thresholds; final symmetric representation regression, not independent new cases.'}
const manifest={at:new Date().toISOString(),maxPaidCalls:10,repeats:1,policy,scope:'Replay ten previously exposed fixed real SDK states once through final product symmetric projection. No new SDK action or independent holdout claim.',sources:Object.fromEntries(sources.map(f=>[f,sha(f)])),sourceSnapshots:Object.fromEntries(sources.filter(f=>f.endsWith('.ts')).map(f=>[f,readFileSync(f,'utf8')]))}
writeFileSync(`${dir}/fresh-result-final-regression-manifest.json`,JSON.stringify(manifest,null,2)+'\n')
const cases=JSON.parse(readFileSync(`${dir}/fresh-result-observations.json`,'utf8')),capture=providerCapture()
const clean=(x:any)=>JSON.parse(JSON.stringify(x))
function checkNode(projected:any,original:any){
 const{valueReadback,...fields}=projected;const{value,...expectedFields}=original;assert.deepEqual(fields,expectedFields)
 const available=Object.hasOwn(original,'value')&&value!==undefined
 assert.deepEqual(valueReadback,available?{status:'observed',value,...(typeof value==='string'?{characterCount:Array.from(value).length}:{})}:{status:'not_observed'})
}
try{for(const c of cases){
 assert(c.rawState&&!c.fixtureError)
 for(const[f,h]of Object.entries(manifest.sources))assert.equal(sha(f),h,`Frozen source changed: ${f}`)
 const state=clean(projectLocalResultEvidence(c.rawState));for(const p of state.observationsByInstance){checkNode(p.before,c.rawState.before.nodes[p.beforeIndex]);checkNode(p.current,c.rawState.page.nodes[p.currentIndex])}
 for(const p of state.unpairedBefore)checkNode(p.node,c.rawState.before.nodes[p.index]);for(const p of state.unpairedCurrent)checkNode(p.node,c.rawState.page.nodes[p.index])
 assert.equal(state.observationsByInstance.length+state.unpairedCurrent.length,c.rawState.page.nodes.length);assert.equal(state.observationsByInstance.length+state.unpairedBefore.length,c.rawState.before?.nodes.length??0)
 const request=localResultRequest(state);assert.deepEqual(request.questions,c.request.questions)
 const row:any={id:c.id,repeat:1,scope:'previously_exposed_fixed_SDK_regression',expected:c.expected,expectedConditions:c.expectedConditions,consumerExpected:c.consumerExpected,request,projectionCheck:true,...await capture.run('jev-1.13.0',request)}
 if(row.response){row.result=consumeLocalResult(request,row.response,policy);row.pass=row.result.status===c.expected;row.falseComplete=row.result.status==='satisfied'&&c.expected!=='satisfied';row.allConsumerConditions=row.result.conditions.every((x:any)=>c.consumerExpected[x.id]===x.status)}
 appendFileSync(out,JSON.stringify(row)+'\n');console.log(JSON.stringify({id:c.id,status:row.result?.status,pass:row.pass,falseComplete:row.falseComplete,error:row.error}))
}}finally{capture.restore()}
