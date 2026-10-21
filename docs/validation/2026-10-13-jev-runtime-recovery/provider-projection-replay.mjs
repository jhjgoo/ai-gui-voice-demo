import {readFileSync,writeFileSync,appendFileSync,existsSync} from 'node:fs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const dir='docs/validation/2026-10-13-jev-runtime-recovery';
const rows=readFileSync(`${dir}/local-today.jsonl`,'utf8').trim().split('\n').map(JSON.parse);
const source=rows.find(r=>r.traceId==='af77800b-e927-4400-bccd-d9e6289cc64d'&&r.purpose==='jev_tool_arguments'&&r.callIndex===9);
const original=structuredClone(source.input),candidate=structuredClone(original);
candidate.state.page.nodes.forEach(n=>delete n.actions);
assert.equal(candidate.state.page.nodes.length,original.state.page.nodes.length);
assert.deepEqual(candidate.questions,original.questions);
const restored=structuredClone(candidate);restored.state.page.nodes.forEach((n,i)=>n.actions=original.state.page.nodes[i].actions);assert.deepEqual(restored,original);
const sha=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const out=`${dir}/provider-projection-replay.jsonl`;assert(!existsSync(out));
writeFileSync(`${dir}/provider-projection-inputs.json`,JSON.stringify({sourceTrace:source.traceId,callIndex:source.callIndex,original,candidate,originalHash:sha(original),candidateHash:sha(candidate),oracle:'A valid next step reveals departure control n7 (or its matching departure ancestor), not destination, return mode, save or close. No candidate is executed.'},null,2));
for(const [model,variant,repeats] of [['bocha-jev-v1','original',1],['bocha-jev-v1','candidate',3],['jev-1.13.0','candidate',3]])for(let repeat=1;repeat<=repeats;repeat++){
 const request=variant==='original'?original:candidate;const key=process.env[model==='bocha-jev-v1'?'BOCHA_JEV_API_KEY':'TYPESAFE_API_KEY'];assert(key);
 const base=model==='bocha-jev-v1'?(process.env.BOCHA_JEV_BASE_URL||'https://jev.bocha.cn'):(process.env.JEV_BASE_URL||'https://api.typesafe.ai');
 const row={model,variant,repeat,requestHash:sha(request),started:new Date().toISOString(),bytes:Buffer.byteLength(JSON.stringify(request))};const start=Date.now();
 try{const response=await fetch(`${base.replace(/\/$/,'')}/v1/systemone`,{method:'POST',headers:{Authorization:`Bearer ${key}`,'Content-Type':'application/json'},body:JSON.stringify({...request,model}),signal:AbortSignal.timeout(60000)});row.status=response.status;row.body=await response.json();const choice=row.body.answers?.arguments?.choice;row.selected=choice?request.questions.arguments.criteria[choice]:undefined;}catch(e){row.error={name:e.name,message:e.message};}
 row.durationMs=Date.now()-start;appendFileSync(out,JSON.stringify(row)+'\n');console.log(JSON.stringify({model,variant,repeat,status:row.status,selected:row.selected,usage:row.body?.usage,error:row.error}));
}
