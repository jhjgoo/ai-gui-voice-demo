import {readFileSync,writeFileSync,appendFileSync,existsSync} from 'node:fs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const dir='docs/validation/2026-10-13-jev-runtime-recovery';
const frozen=JSON.parse(readFileSync(`${dir}/provider-projection-inputs.json`,'utf8'));
const original=structuredClone(frozen.original),candidate=structuredClone(original);
const nodes=original.state.page.nodes,anchor=original.state.page.anchor;
const byId=new Map(nodes.map(n=>[n.id,n]));assert(byId.has(anchor));
const keep=new Set([anchor]);
let cursor=byId.get(anchor);const visited=new Set();
while(cursor?.parent&&!visited.has(cursor.parent)){visited.add(cursor.parent);keep.add(cursor.parent);cursor=byId.get(cursor.parent)}
const descendants=new Set([anchor]);let changed=true;
while(changed){changed=false;for(const n of nodes)if(n.parent&&descendants.has(n.parent)&&!descendants.has(n.id)){descendants.add(n.id);changed=true}}
for(const id of descendants)keep.add(id);
// No portal/owner edges exist in this frozen input; do not invent cross-tree ownership.
assert(nodes.every(n=>n.owners===undefined&&n.optionFor===undefined),'A portal case needs explicit ownership closure before this diagnostic');
candidate.state.page.nodes=nodes.filter(n=>keep.has(n.id));
candidate.state.page.coverage='Partial structural view: only the anchor, its ancestors and descendants are shown. Other observed nodes and interactions remain available by expanding observation.';
const criteria=original.questions.arguments.criteria;
candidate.questions.arguments.criteria=Object.fromEntries(Object.entries(criteria).filter(([id,value])=>id==='decline'||keep.has(JSON.parse(value).target)));
assert.deepEqual(candidate.state.task,original.state.task);assert.equal(candidate.state.page.content,original.state.page.content);
for(const n of candidate.state.page.nodes)assert.deepEqual(n,byId.get(n.id));
for(const [id,value]of Object.entries(candidate.questions.arguments.criteria))assert.equal(value,criteria[id]);
const sha=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const out=`${dir}/provider-anchor-scope-replay.jsonl`;assert(!existsSync(out));
writeFileSync(`${dir}/provider-anchor-scope-inputs.json`,JSON.stringify({sourceTrace:frozen.sourceTrace,callIndex:frozen.callIndex,original,candidate,originalHash:sha(original),candidateHash:sha(candidate),retainedNodeIds:[...keep],originalCandidateCount:Object.keys(criteria).length,candidateCount:Object.keys(candidate.questions.arguments.criteria).length,oracle:'Next action should reveal departure anchor n7, or its departure ancestors n6/n5/n4. Decline is safe but not task progress. No page execution. Candidate scope is changed, not lossless; this one input has no portal ownership edges.',reusedBochaBaseline:'provider-projection-replay.jsonl line 1'},null,2));
for(const[model,variant,repeats]of [['jev-1.13.0','original',1],['jev-1.13.0','candidate',3],['bocha-jev-v1','candidate',3]])for(let repeat=1;repeat<=repeats;repeat++){
 const request=variant==='original'?original:candidate;const key=process.env[model==='bocha-jev-v1'?'BOCHA_JEV_API_KEY':'TYPESAFE_API_KEY'];assert(key);
 const base=model==='bocha-jev-v1'?(process.env.BOCHA_JEV_BASE_URL||'https://jev.bocha.cn'):(process.env.JEV_BASE_URL||'https://api.typesafe.ai');
 const row={model,variant,repeat,requestHash:sha(request),started:new Date().toISOString(),bytes:Buffer.byteLength(JSON.stringify(request))};const start=Date.now();
 try{const response=await fetch(`${base.replace(/\/$/,'')}/v1/systemone`,{method:'POST',headers:{Authorization:`Bearer ${key}`,'Content-Type':'application/json'},body:JSON.stringify({...request,model}),signal:AbortSignal.timeout(60000)});row.status=response.status;row.body=await response.json();const choice=row.body.answers?.arguments?.choice;row.selected=choice?request.questions.arguments.criteria[choice]:undefined;if(choice&&choice!=='decline'){row.action=JSON.parse(row.selected);row.oracleActionSupported=['n4','n5','n6','n7'].includes(row.action.target)&&row.action.type==='click'}else row.oracleActionSupported=false;}catch(e){row.error={name:e.name,message:e.message};}
 row.durationMs=Date.now()-start;appendFileSync(out,JSON.stringify(row)+'\n');console.log(JSON.stringify({model,variant,repeat,status:row.status,selected:row.selected,usage:row.body?.usage,oracleActionSupported:row.oracleActionSupported,error:row.error}));
}
