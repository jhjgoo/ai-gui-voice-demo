import {readFileSync,appendFileSync,existsSync} from 'node:fs'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {compactResultV2} from './input-candidate-v2.js'
import {compactResultV2Shared} from './input-candidate-v2-shared.js'
import {compactResultV2Role} from './input-candidate-v2-role.js'
import {compactResultV2Relations} from './input-candidate-v2-relations.js'
import {compactResultV2Indexed} from './input-candidate-v2-indexed.js'
const dir='docs/validation/2026-10-13-jev-large-page-plan';const mode=process.argv[2]||'first';const output=`${dir}/input-paired-v2-${mode}.jsonl`;assert(!existsSync(output))
const logical=JSON.parse(readFileSync(`${dir}/input-paired-input.json`,'utf8')).request;const compact=mode.startsWith('indexed')?compactResultV2Indexed(logical.state):mode.startsWith('relations')?compactResultV2Relations(logical.state):mode.startsWith('role')?compactResultV2Role(logical.state):mode.startsWith('shared')?compactResultV2Shared(logical.state):compactResultV2(logical.state)
for(let repeat=0;repeat<(mode.endsWith('repeat')?3:1);repeat++)for(const model of ['jev-1.13.0','bocha-jev-v1'])for(const [id,question]of Object.entries(logical.questions)){
 const request={state:mode.includes('json')?JSON.stringify(compact):compact,questions:{[id]:question}};const record:any={label:id,model,repeat,request,sha256:createHash('sha256').update(JSON.stringify(request)).digest('hex'),bytes:Buffer.byteLength(JSON.stringify(request)),started:new Date().toISOString()};const start=Date.now();try{const native=model==='jev-1.13.0';const response=await fetch(`${native?(process.env.JEV_BASE_URL||'https://api.typesafe.ai'):(process.env.BOCHA_JEV_BASE_URL||'https://jev.bocha.cn')}/v1/systemone`,{method:'POST',headers:{Authorization:`Bearer ${native?process.env.TYPESAFE_API_KEY:process.env.BOCHA_JEV_API_KEY}`,'Content-Type':'application/json'},body:JSON.stringify({...request,model}),signal:AbortSignal.timeout(60000)});record.status=response.status;record.response=await response.json()}catch(error){record.error=String(error)}record.durationMs=Date.now()-start;appendFileSync(output,JSON.stringify(record)+'\n');console.log(JSON.stringify({label:id,model,repeat,bytes:record.bytes,status:record.status,response:record.response,error:record.error,durationMs:record.durationMs}))
}
