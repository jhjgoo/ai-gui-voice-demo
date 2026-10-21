import { readFileSync, appendFileSync, existsSync } from 'node:fs'
import { createJevEvaluator } from '../../src/server/jev-client.js'
const root = '.logs/jev-list-readback-20260929/'
const cases = JSON.parse(readFileSync(root + 'readback-cases.json', 'utf8'))
if (existsSync(root + 'readback-ablate.jsonl')) throw new Error('Output exists')
const evaluate = createJevEvaluator({ model: 'jev-1.13.0' })
for (let repeat = 0; repeat < 3; repeat++) for (const [index, row] of cases.entries()) {
  const arms = ['baseline', 'list-readback']; if ((repeat + index) % 2) arms.reverse()
  for (const arm of arms) {
    const request = structuredClone(row.request)
    if (arm === 'list-readback') request.state.readback = row.readback
    try {
      const response = await evaluate(request)
      const answer = response.answers.readback_matches_goal as any
      const p = answer.probabilities[answer.choice] ?? 0
      const margin = p - Math.max(0, ...Object.entries(answer.probabilities).filter(([k]) => k !== answer.choice).map(([, v]) => Number(v)))
      const accepted = p >= .8 && margin >= .2
      const result = { id: row.id, kind: row.kind, repeat, arm, request, response, accepted,
        supported: accepted && answer.choice === row.expected, falseComplete: accepted && answer.choice === 'yes' && row.expected === 'no' }
      appendFileSync(root + 'readback-ablate.jsonl', JSON.stringify(result) + '\n')
      console.log(JSON.stringify({ id: row.id, repeat, arm, p, choice: answer.choice, supported: result.supported }))
    } catch (error) { appendFileSync(root + 'readback-ablate.jsonl', JSON.stringify({ id: row.id, repeat, arm, request, error: String(error) }) + '\n') }
  }
}
