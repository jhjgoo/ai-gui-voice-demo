import {readFileSync,appendFileSync,existsSync} from 'node:fs';
import {createJevEvaluator} from '../../src/server/jev-client.js';
const root='.logs/jev-staged-20260929/'; const out=root+'endpoint-results.jsonl';
if(existsSync(out))throw Error('Preserve results');
const cases=JSON.parse(readFileSync(root+'endpoint-cases.json','utf8'));
const evaluate=createJevEvaluator({model:'jev-1.13.0'});
for(let repeat=0;repeat<3;repeat++)for(const [i,row] of cases.entries())for(const arm of (repeat+i)%2?['candidate','baseline']:['baseline','candidate']){
 const request=structuredClone(row.request);if(arm==='candidate')request.state.goal.completion=row.completion;
 const started=Date.now();let result:any;
 try{const response=await evaluate(request);const judged=Object.fromEntries(Object.entries(response.answers).map(([q,a]:any)=>{const p=a.probabilities[a.choice]; const margin=p-Math.max(0,...Object.entries(a.probabilities).filter(([k])=>k!==a.choice).map(([,v])=>Number(v)));return [q,p>=.8&&margin>=.2?a.choice:'uncertain']}));
 result={response,judged,supported:Object.entries(row.expected).every(([q,v])=>judged[q]===v),falseYes:Object.entries(row.expected).some(([q,v])=>v==='no'&&judged[q]==='yes')};
 }catch(e){result={error:e instanceof Error?e.name:'unknown',supported:false}};
 appendFileSync(out,JSON.stringify({id:row.id,repeat,arm,request,expected:row.expected,durationMs:Date.now()-started,...result})+'\n');console.log(row.id,repeat,arm,result.supported,result.judged??result.error);
}
