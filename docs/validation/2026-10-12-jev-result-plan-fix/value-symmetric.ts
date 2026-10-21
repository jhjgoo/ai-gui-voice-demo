import{readFileSync,appendFileSync,existsSync,writeFileSync}from'node:fs'
import assert from'node:assert/strict'
import{consumeLocalResult}from'../../../src/server/jev-local-primitives.js'
import{providerCapture}from'../2026-10-12-jev-local-tools/provider.js'
const dir='docs/validation/2026-10-12-jev-result-plan-fix',out=`${dir}/value-symmetric.jsonl`;assert(!existsSync(out))
const history=readFileSync(`${dir}/result-compare.jsonl`,'utf8').trim().split('\n').map(JSON.parse).filter((r:any)=>r.arm==='paired')
const fresh=readFileSync(`${dir}/fresh-result.jsonl`,'utf8').trim().split('\n').map(JSON.parse).filter((r:any)=>r.repeat===1)
const rows=[...history,...fresh]
function readable(node:any){const{value,valueReadbackAvailable,...rest}=node;return{...rest,valueReadback:Object.hasOwn(node,'value')&&value!==undefined?{status:'observed',value,...(typeof value==='string'?{characterCount:[...value].length}:{})}:{status:'not_observed'}}}
const capture=providerCapture(),policy={model:'jev-1.13.0',positiveMin:.8,negativeMax:.2,evidence:'Unchanged experimental policy'}
writeFileSync(`${dir}/value-symmetric-design.json`,JSON.stringify({scope:'Diagnostic only; all inputs already exposed, NOT new holdout. Same questions and thresholds. Move current literal into explicit observed/not_observed record with exact Unicode character count. No semantic comparison.',cases:rows.map(r=>r.id)},null,2))
try{for(const r of rows){const request=structuredClone(r.request),s=request.state;s.observationsByInstance=s.observationsByInstance.map((p:any)=>({...p,before:readable(p.before),current:readable(p.current)}));s.unpairedBefore=s.unpairedBefore.map((p:any)=>({...p,node:readable(p.node)}));s.unpairedCurrent=s.unpairedCurrent.map((p:any)=>({...p,node:readable(p.node)}));assert.deepEqual(request.questions,r.request.questions)
const run=await capture.run('jev-1.13.0',request),row:any={id:r.id,expected:r.expected,request,...run};if(run.response){row.result=consumeLocalResult(request,run.response,policy);row.pass=row.result.status===r.expected;row.falseComplete=row.result.status==='satisfied'&&r.expected!=='satisfied'}appendFileSync(out,JSON.stringify(row)+'\n');console.log(JSON.stringify({id:r.id,pass:row.pass,status:row.result?.status,error:row.error}))}}finally{capture.restore()}
