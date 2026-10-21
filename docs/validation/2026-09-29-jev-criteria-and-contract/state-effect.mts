import { readFileSync, appendFileSync, existsSync } from 'node:fs';
import { createJevEvaluator } from '../../src/server/jev-client.ts';
const dir = new URL('.', import.meta.url);
const test = JSON.parse(readFileSync(new URL('cases.json', dir), 'utf8')).find((c: any) => c.id === 'actual-menu-command');
const output = new URL('state-effect.jsonl', dir);
if (existsSync(output)) throw new Error('Output exists');
const evaluate = createJevEvaluator({ model: 'jev-1.13.0' });
for (let repeat = 0; repeat < 3; repeat++) {
  const arms = ['baseline', 'state-effect', 'state-effect-criterion'];
  if (repeat % 2) arms.reverse();
  for (const arm of arms) {
    const request = structuredClone(test.request);
    if (arm !== 'baseline') request.state.recentAction.expectedEffect = { kind: 'state', key: 'expanded', equals: true };
    if (arm === 'state-effect-criterion') {
      const q = request.questions.candidate_feasible;
      for (const key of Object.keys(q.criteria)) q.criteria[key] = key === 'none'
        ? 'All shown actions are unrelated to the goal or contradict its requested outcome.'
        : `The action in candidates.${key} is a relevant next step toward the requested goal on the observed page.`;
    }
    const started = Date.now();
    try {
      const response = await evaluate(request);
      appendFileSync(output, JSON.stringify({ id: test.id, arm, repeat, request, response, durationMs: Date.now() - started }) + '\n');
      console.log(JSON.stringify({ arm, repeat, answer: response.answers.candidate_feasible }));
    } catch (error) {
      appendFileSync(output, JSON.stringify({ id: test.id, arm, repeat, request, reasonCode: (error as any).reasonCode }) + '\n');
    }
  }
}
