import {readFileSync,writeFileSync,existsSync} from 'node:fs'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {createJevEvaluator,JevProviderError} from '../../../src/server/jev-client.js'
const dir='docs/validation/2026-10-13-jev-runtime-recovery'
const rows=readFileSync(`${dir}/local-today.jsonl`,'utf8').trim().split('\n').map(JSON.parse)
const sources=[rows.find(r=>r.traceId==='5d66d69a-2720-4d43-a54b-878d05434665'&&r.purpose==='jev_result_check'&&!r.output),rows.find(r=>r.traceId==='af77800b-e927-4400-bccd-d9e6289cc64d'&&r.purpose==='jev_tool_arguments'&&r.callIndex===9)]
const out=`${dir}/provider-product-replay.json`;assert(!existsSync(out));const records=[]
for(const source of sources){assert(source?.input);const start=Date.now();const row:any={traceId:source.traceId,callIndex:source.callIndex,model:source.model,purpose:source.purpose,requestHash:createHash('sha256').update(JSON.stringify(source.input)).digest('hex'),started:new Date().toISOString()};try{const response=await createJevEvaluator({model:source.model})(source.input);row.response=response}catch(error){assert(error instanceof JevProviderError);row.reasonCode=error.reasonCode;row.details=error.details;row.message=error.message}row.durationMs=Date.now()-start;records.push(row);console.log(JSON.stringify(row))}
writeFileSync(out,JSON.stringify(records,null,2));assert(records.every(r=>r.reasonCode==='PROVIDER_INPUT_TOO_LARGE'))
