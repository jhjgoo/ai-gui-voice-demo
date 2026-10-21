import { readFileSync, appendFileSync } from 'node:fs';
import { createJevEvaluator } from '../../src/server/jev-client.ts';
const dir = new URL('.', import.meta.url);
const actual = JSON.parse(readFileSync(new URL('runtime-actual.json', dir), 'utf8'));
const previous = JSON.parse(readFileSync(new URL('runtime-replayed.json', dir), 'utf8'));
const evaluate = createJevEvaluator({model:'jev-1.13.0'});
for(let repeat=0;repeat<3;repeat++) for(const arm of ['actual','request-context','material-context','coverage-only']) {
 const request=structuredClone(actual);
 if(arm==='request-context')request.state.goal.requestContext='通过添加明细菜单新建一条说明为“客户拜访”的记录。';
 if(arm==='material-context')request.state.goal.requestContext='通过“添加明细”菜单新建一条记录，记录中的说明为“客户拜访”。';
 if(arm==='coverage-only')request.state.goal.requirements=['新建一条记录，说明为“客户拜访”。'];
 try {const response=await evaluate(request);appendFileSync(new URL('request-context.jsonl',dir),JSON.stringify({repeat,arm,request,response})+'\n');console.log(JSON.stringify({repeat,arm,answer:response.answers.candidate_feasible}));}catch(error){appendFileSync(new URL('request-context.jsonl',dir),JSON.stringify({repeat,arm,request,reasonCode:(error as any).reasonCode})+'\n');}
}
