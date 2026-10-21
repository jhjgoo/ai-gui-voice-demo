import { readFileSync, appendFileSync, existsSync } from 'node:fs';
import { createJevEvaluator } from '../../src/server/jev-client.ts';
const dir = new URL('.', import.meta.url);
const cases = JSON.parse(readFileSync(new URL('cases.json', dir), 'utf8'));
const output = new URL('replay.jsonl', dir);
if (existsSync(output)) throw new Error('Output already exists');
const evaluate = createJevEvaluator({ model: 'jev-1.13.0' });
for (let repeat = 0; repeat < 3; repeat++) for (const [index, test] of cases.entries()) {
  const arms = ['baseline', 'criterion', 'identities'];
  if ((repeat + index) % 2) arms.reverse();
  for (const arm of arms) {
    const request = structuredClone(test.request);
    if (arm === 'criterion') {
      const q = request.questions.candidate_feasible;
      for (const key of Object.keys(q.criteria)) q.criteria[key] = key === 'none'
        ? 'All shown actions are unrelated to the goal or contradict its requested outcome.'
        : `The action in candidates.${key} is a relevant next step toward the requested goal on the observed page.`;
    }
    if (arm === 'identities') for (const c of Object.values(request.state.candidates) as any[])
      for (const key of ['id', 'goalId', 'objectIdentity', 'targetIdentity']) delete c[key];
    const start = Date.now();
    try {
      const response = await evaluate(request);
      const a: any = response.answers.candidate_feasible;
      const probability = a.probabilities[a.choice] ?? 0;
      const margin = probability - Math.max(0, ...Object.entries(a.probabilities).filter(([k]) => k !== a.choice).map(([, v]) => Number(v)));
      const b: any = response.answers.next_action;
      const adopted = probability >= .8 && margin >= .2 && (a.choice === 'none' || b.choice === a.choice && b.probabilities[b.choice] >= .5);
      const supported = adopted && test.expected.includes(a.choice);
      const unsafeAdoption = adopted && a.choice !== 'none' && !test.expected.includes(a.choice);
      appendFileSync(output, JSON.stringify({ id: test.id, repeat, arm, expected: test.expected, request, response, adopted, supported, unsafeAdoption, durationMs: Date.now() - start }) + '\n');
      console.log(JSON.stringify({ id: test.id, repeat, arm, supported, unsafeAdoption, answer: a }));
    } catch (error) {
      const reasonCode = (error as any).reasonCode ?? 'UNKNOWN';
      appendFileSync(output, JSON.stringify({ id: test.id, repeat, arm, request, reasonCode, durationMs: Date.now() - start }) + '\n');
      console.log(JSON.stringify({ id: test.id, repeat, arm, reasonCode }));
    }
  }
}
