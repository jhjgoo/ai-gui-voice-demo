import { readFileSync, appendFileSync } from 'node:fs';
import { createJevEvaluator } from '../../src/server/jev-client.ts';
const dir = new URL('.', import.meta.url);
const actual = JSON.parse(readFileSync(new URL('runtime-actual.json', dir), 'utf8'));
const previous = JSON.parse(readFileSync(new URL('runtime-replayed.json', dir), 'utf8'));
const evaluate = createJevEvaluator({model:'jev-1.13.0'});
for(let repeat=0;repeat<3;repeat++) for(const arm of (repeat%2?['previous','no-execution-ids','goal-id','identities','intent','goal','actual']:['actual','goal','intent','identities','goal-id','no-execution-ids','previous'])) {
 const request=structuredClone(arm==='previous'?previous:actual);
 if(arm==='goal') request.state.goal=previous.state.goal;
 if(arm==='intent') request.state.intents=previous.state.intents;
 if(arm==='identities') { for(const key of ['objectIdentity','targetIdentity'])request.state.candidates.c0[key]=previous.state.candidates.c0[key];request.state.page.surface.ancestors[0].identity=previous.state.page.surface.ancestors[0].identity; }
 if(arm==='goal-id')request.state.candidates.c0.goalId=previous.state.candidates.c0.goalId;
 if(arm==='no-execution-ids') {for(const c of Object.values(request.state.candidates) as any[])for(const key of ['id','goalId','objectIdentity','targetIdentity'])delete c[key]; for(const n of request.state.page.surface.ancestors)delete n.identity;}
 try {const response=await evaluate(request);appendFileSync(new URL('paraphrase.jsonl',dir),JSON.stringify({repeat,arm,request,response})+'\n');console.log(JSON.stringify({repeat,arm,answer:response.answers.candidate_feasible}));}catch(error){appendFileSync(new URL('paraphrase.jsonl',dir),JSON.stringify({repeat,arm,request,reasonCode:(error as any).reasonCode})+'\n');}
}
