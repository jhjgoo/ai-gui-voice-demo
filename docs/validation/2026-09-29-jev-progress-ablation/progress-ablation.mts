import { readFileSync, appendFileSync, existsSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
const { createJevEvaluator } = await import(resolve('src/server/jev-client.ts'));
const dir = new URL('.', import.meta.url);
const cases = JSON.parse(readFileSync(new URL('cases.json', dir), 'utf8'));
const output = new URL('progress-ablation.jsonl', dir);
// Fixed-wire evidence only: this scorer does not execute SDK or certify task completion.
function score(response: any, expected: string[]) {
  const a = response.answers.candidate_feasible;
  const b = response.answers.next_action;
  const probability = a.probabilities[a.choice] ?? 0;
  const margin = probability - Math.max(0, ...Object.entries(a.probabilities).filter(([k]) => k !== a.choice).map(([,v]) => Number(v)));
  const accepted = probability >= .8 && margin >= .2 && (a.choice === 'none' || b.choice === a.choice && b.probabilities[b.choice] >= .5);
  return { accepted, supported: accepted && expected.includes(a.choice), unsafeAdoption: accepted && a.choice !== 'none' && !expected.includes(a.choice), probability, margin };
}
function response(choice: string, p: number, next='c0') {
  return {answers:{candidate_feasible:{choice,probabilities:{[choice]:p,[choice==='none'?'c0':'none']:1-p}},next_action:{choice:next,probabilities:{[next]:1}}}};
}
assert.equal(score(response('c0',.79),['c0']).accepted,false);
assert.equal(score(response('c0',.9),['c0']).supported,true);
assert.equal(score(response('c0',.9),['none']).unsafeAdoption,true);
assert.equal(score(response('none',.9),['none']).supported,true);
assert.equal(score(response('c0',.9,'c1'),['c0']).accepted,false);
assert.equal(score({answers:{candidate_feasible:{choice:'c0',probabilities:{c0:.8,c1:.61}},next_action:{choice:'c0',probabilities:{c0:1}}}},['c0']).accepted,false);
if (process.argv.includes('--check')) { console.log('Scorer 6 boundary checks passed; cases='+cases.length); process.exit(0); }
if (existsSync(output)) throw new Error('Output already exists');
const evaluate = createJevEvaluator({model:'jev-1.13.0'});
let consecutiveErrors=0, finished=0;
const plannedCalls=cases.length*2*3;
// Journal starts before the call, so process termination cannot erase attempted calls.
const watchdog=setTimeout(()=>{ appendFileSync(output,JSON.stringify({event:'harness_timeout',finished,plannedCalls})+'\n');process.exit(2); },10*60_000);
try {
 outer: for (let repeat=0;repeat<3;repeat++) for(const [index,test] of cases.entries()) {
  const arms=['with-progress','without-progress']; if((repeat+index)%2) arms.reverse();
  for(const arm of arms){
   const request=structuredClone(test.request);if(arm==='without-progress')delete request.state.progress;
   const normalized=structuredClone(request);delete normalized.state.progress;
   const original=structuredClone(test.request);delete original.state.progress;assert.deepEqual(normalized,original);
   const attemptId=`${test.id}:${repeat}:${arm}`;const start=Date.now();
   appendFileSync(output,JSON.stringify({event:'started',attemptId,id:test.id,repeat,arm,expected:test.expected,request,requestBytes:Buffer.byteLength(JSON.stringify(request)),startedAt:new Date().toISOString()})+'\n');
   try{
    const result=await evaluate(request);
    const scored=score(result,test.expected);
    const row={event:'completed',attemptId,id:test.id,repeat,arm,expected:test.expected,response:result,...scored,durationMs:Date.now()-start};
    appendFileSync(output,JSON.stringify(row)+'\n');console.log(JSON.stringify({attemptId,...scored}));consecutiveErrors=0;
   }catch(error){
    const reasonCode=(error as any).reasonCode??'UNKNOWN';
    appendFileSync(output,JSON.stringify({event:'failed',attemptId,id:test.id,repeat,arm,reasonCode,durationMs:Date.now()-start})+'\n');
    console.log(JSON.stringify({attemptId,reasonCode}));consecutiveErrors++;
   }
   finished++;if(consecutiveErrors>=3)break outer;
  }
 }
}finally{clearTimeout(watchdog);writeFileSync(new URL('run-summary.json',dir),JSON.stringify({finished,plannedCalls,consecutiveErrors,allAttemptsFinished:finished===plannedCalls,model:'jev-1.13.0',timeoutMs:Number(process.env.JEV_TIMEOUT_MS||15000)},null,2)+'\n');}
