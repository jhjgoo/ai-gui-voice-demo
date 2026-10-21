import {readFileSync,appendFileSync,existsSync} from 'node:fs';
import {createJevEvaluator} from '../../src/server/jev-client.js';
const root='.logs/jev-gap-effect-20260929/';
const cases=JSON.parse(readFileSync(root+'field-completion-cases.json','utf8'));
const out=root+'field-completion-results.jsonl';if(existsSync(out))throw Error('Output exists');
const evaluate=createJevEvaluator({model:'jev-1.13.0'});
for(let repeat=0;repeat<3;repeat++)for(const [index,row] of cases.entries())for(const arm of ((repeat+index)%2?['scoped','baseline']:['baseline','scoped'])){
 const request=structuredClone(row.request);
 if(arm==='scoped')request.questions.readback_matches_goal.instructions=request.questions.readback_matches_goal.instructions.replace('For field_state, assess present field values and local conditions; saved-record evidence is not required.', 'For field_state, mechanical current field-value readback has passed; that does not prove the semantic constraints. Judge whether the observed fields belong to the requested object and scope and satisfy the current conditions. Do not require a past action log or a saved record to establish a present field state.');
 const start=Date.now();let result:any;
 try{const response=await evaluate(request);const a=response.answers.readback_matches_goal as any;const p=a.probabilities[a.choice]??0;const margin=p-Math.max(0,...Object.entries(a.probabilities).filter(([k])=>k!==a.choice).map(([,v])=>Number(v)));const accepted=p>=.8&&margin>=.2;
 result={id:row.id,repeat,arm,request,response,expected:row.expected,supported:accepted&&a.choice===row.expected,unsafeAdoption:accepted&&a.choice==='yes'&&row.expected==='no',durationMs:Date.now()-start};
 }catch(e){result={id:row.id,repeat,arm,request,error:e instanceof Error?e.name:'unknown',durationMs:Date.now()-start};}
 appendFileSync(out,JSON.stringify(result)+'\n');console.log(row.id,repeat,arm,result.supported,result.unsafeAdoption);
}
