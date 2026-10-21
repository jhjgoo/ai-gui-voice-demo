import { readFileSync, appendFileSync, existsSync } from 'node:fs';
import { createJevEvaluator } from '../../src/server/jev-client.ts';
const dir = new URL('.', import.meta.url);
const test = JSON.parse(readFileSync(new URL('cases.json', dir), 'utf8')).find((c: any) => c.id === 'actual-menu-command');
const output = new URL('effect.jsonl', dir);
if (existsSync(output)) throw new Error('Output exists');
const evaluate = createJevEvaluator({ model: 'jev-1.13.0' });
for (let repeat = 0; repeat < 3; repeat++) {
  const arms = ['baseline', 'no-recent-action', 'no-effect', 'scoped-effect', 'no-surface'];
  if (repeat % 2) arms.reverse();
  for (const arm of arms) {
    const request = structuredClone(test.request);
    if (arm === 'no-recent-action') delete request.state.recentAction;
    if (arm === 'no-effect') delete request.state.recentAction.effect;
    if (arm === 'scoped-effect') request.state.recentAction.expectedEffect = { kind: 'surface_changed' };
    if (arm === 'no-surface') delete request.state.page.surface;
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
