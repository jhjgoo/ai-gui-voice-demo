import { readFileSync, appendFileSync } from 'node:fs';
import { createJevEvaluator } from '../../src/server/jev-client.ts';
const dir = new URL('.', import.meta.url);
const actual = JSON.parse(readFileSync(new URL('runtime-actual.json', dir), 'utf8'));
const previous = JSON.parse(readFileSync(new URL('runtime-replayed.json', dir), 'utf8'));
const evaluate = createJevEvaluator({model:'jev-1.13.0'});
for(let repeat=0;repeat<3;repeat++) for(const arm of (repeat%2?['coverage','original-request','actual']:['actual','original-request','coverage'])) {
 const request=structuredClone(actual);
 if(arm==='original-request')request.state.userRequest='通过添加明细菜单新建一条说明为“客户拜访”的记录。';
 if(arm==='coverage')request.state.goal.userRequirement='通过添加明细菜单新建一条说明为“客户拜访”的记录。';
 try {const response=await evaluate(request);appendFileSync(new URL('user-requirement.jsonl',dir),JSON.stringify({repeat,arm,request,response})+'\n');console.log(JSON.stringify({repeat,arm,answer:response.answers.candidate_feasible}));}catch(error){appendFileSync(new URL('user-requirement.jsonl',dir),JSON.stringify({repeat,arm,request,reasonCode:(error as any).reasonCode})+'\n');}
}
