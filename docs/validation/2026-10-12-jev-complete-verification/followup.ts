import {readFileSync,writeFileSync,appendFileSync,existsSync} from 'node:fs'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {localResultRequest,consumeLocalResult} from '../../../src/server/jev-local-primitives.js'
import {providerCapture} from '../2026-10-12-jev-local-tools/provider.js'
import {resultState} from './candidate.js'
const dir='docs/validation/2026-10-12-jev-complete-verification',suite=process.argv.includes('--fresh')?'fresh':'repeat'
const ids=['input-correct','input-holdout-001','input-holdout-003','input-holdout-005','input-holdout-011','H01']
const sources=suite==='fresh'?[`${dir}/fresh-cases.json`]:['docs/validation/2026-10-12-jev-generated-checks/cases.json','docs/validation/2026-10-12-jev-native-followup/holdout-cases.json','docs/validation/2026-10-12-jev-explicit-readback/holdout-cases.json']
const cases=sources.flatMap(f=>JSON.parse(readFileSync(f,'utf8'))).filter(c=>suite==='fresh'||ids.includes(c.id))
const out=`${dir}/${suite}.jsonl`;assert(!existsSync(out));const arms=['paired','path']
writeFileSync(`${dir}/${suite}-manifest.json`,JSON.stringify({startedAt:new Date().toISOString(),cases:cases.map(c=>c.id),arms,repeats:3,maxCalls:cases.length*6,selection:suite==='fresh'?'Independent cases prepared after candidate freeze without inspecting outputs':'Fixed six previously exposed positives: improved, regressed and persistently uncertain cases. Not whole-suite success rate.',sources:Object.fromEntries([...sources,`${dir}/candidate.ts`,`${dir}/followup.ts`].map(f=>[f,createHash('sha256').update(readFileSync(f)).digest('hex')]))},null,2))
const capture=providerCapture();let unavailable=false
try{for(let repeat=1;repeat<=3;repeat++)for(let i=0;i<cases.length;i++)for(let j=0;j<arms.length;j++){
 const c=cases[i],arm=arms[(i+j+repeat)%arms.length],request=localResultRequest(resultState(c.state,arm==='path'))
 const r:any={id:c.id,repeat,arm,expected:c.expected,expectedConditions:c.expectedConditions,request,...(unavailable?{skipped:true}:await capture.run('jev-1.13.0',request))}
 if(r.response){r.result=consumeLocalResult(request,r.response,{model:'jev-1.13.0',positiveMin:.8,negativeMax:.2,evidence:'Unchanged uncalibrated experimental policy'});r.exactMatch=r.result.status===c.expected;r.falseComplete=r.result.status==='satisfied'&&c.expected!=='satisfied';r.allConditions=r.result.conditions.every((x:any)=>c.expectedConditions[x.id]===x.status)}
 else if(r.calls?.some((x:any)=>[401,402,403,451].includes(x.status)))unavailable=true
 appendFileSync(out,JSON.stringify(r)+'\n');console.log(JSON.stringify({suite,id:c.id,repeat,arm,status:r.result?.status,all:r.allConditions,falseComplete:r.falseComplete,error:r.error}))
}}finally{capture.restore()}
