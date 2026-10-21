import {readFileSync,appendFileSync,existsSync} from 'node:fs'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {compactResultV2Final as compactResult} from './input-candidate-v2-final.js'
import {consumeLocalResult} from '../../../src/server/jev-local-primitives.js'
import {validateJevResponse} from '../../../src/server/jev-client.js'
const dir='docs/validation/2026-10-13-jev-large-page-plan';const inputs=JSON.parse(readFileSync(`${dir}/result-independent-inputs.json`,'utf8'))
const output=`${dir}/input-independent-v2.jsonl`;assert(!existsSync(output));const candidateHash=createHash('sha256').update(readFileSync(`${dir}/input-candidate-v2-final.ts`)).digest('hex')
for(const model of ['jev-1.13.0','bocha-jev-v1'])for(const input of inputs)for(const arm of ['raw','compact']){
 const row:any={id:input.id,arm,model,candidateHash,calls:[]};const state=arm==='compact'?compactResult(input.request.state):input.request.state
 const requests=arm==='compact'?Object.entries(input.request.questions).map(([id,q])=>({state,questions:{[id]:q}})):[input.request]
 let answers={};let usage={input_tokens:0,output_tokens:0}
 for(const request of requests){const call:any={request,bytes:Buffer.byteLength(JSON.stringify(request)),started:new Date().toISOString()};const start=Date.now();try{const native=model==='jev-1.13.0';const response=await fetch(`${native?(process.env.JEV_BASE_URL||'https://api.typesafe.ai'):(process.env.BOCHA_JEV_BASE_URL||'https://jev.bocha.cn')}/v1/systemone`,{method:'POST',headers:{Authorization:`Bearer ${native?process.env.TYPESAFE_API_KEY:process.env.BOCHA_JEV_API_KEY}`,'Content-Type':'application/json'},body:JSON.stringify({...request,model}),signal:AbortSignal.timeout(60000)});call.status=response.status;call.response=await response.json();assert(response.ok);const parsed=validateJevResponse(request as any,call.response);answers={...answers,...parsed.answers};usage.input_tokens+=parsed.usage.input_tokens;usage.output_tokens+=parsed.usage.output_tokens}catch(e){call.error=String(e)}call.durationMs=Date.now()-start;row.calls.push(call);if(call.error)break}
 try{assert(row.calls.length===requests.length&&row.calls.every((c:any)=>!c.error));row.result=consumeLocalResult(input.request,{model,answers,usage},{model,positiveMin:.8,negativeMax:.2,evidence:'frozen-existing-policy'})}catch(e){row.error=String(e)}appendFileSync(output,JSON.stringify(row)+'\n');console.log(JSON.stringify({id:row.id,model,arm,result:row.result,error:row.error,calls:row.calls.length}))
}
