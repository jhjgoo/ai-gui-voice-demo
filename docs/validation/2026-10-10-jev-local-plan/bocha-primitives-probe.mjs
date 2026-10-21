import { writeFile } from 'node:fs/promises'
const apiKey = process.env.BOCHA_JEV_API_KEY
if (!apiKey) throw new Error('Bocha key unavailable')
const url = new URL('/v1/systemone', process.env.BOCHA_JEV_BASE_URL || 'https://jev.bocha.cn')
const questions = {
 choice: { type: 'choice', instructions: 'Which city is the capital of France?', criteria: { paris: 'Paris', tokyo: 'Tokyo' } },
 noul: { type: 'noul', instructions: 'Is the capital of France Paris?' },
 score: { type: 'score', instructions: 'How complete is this request?', criteria: ['No requested field values supplied', 'Some requested field values supplied', 'All requested field values supplied'] },
}
const results = []
for (const [type, question] of Object.entries(questions)) {
 const request = { model: 'bocha-jev-v1', state: type === 'score' ? 'The user requests name and date. They supplied name Ada and date 2026-10-10.' : 'France has Paris as its capital.', questions: { probe: question } }
 const start = Date.now()
 try {
  const response = await fetch(url, { method: 'POST', headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' }, body: JSON.stringify(request), signal: AbortSignal.timeout(30000) })
  const body = await response.json()
  results.push({ type, status: response.status, durationMs: Date.now() - start, request, response: body })
  console.log(JSON.stringify({ type, status: response.status, durationMs: Date.now() - start, response: body }))
 } catch (e) { results.push({ type, error: e.name, durationMs: Date.now() - start }); console.log(type, e.name) }
}
await writeFile(new URL('./bocha-primitives.json', import.meta.url), JSON.stringify({ timestamp: new Date().toISOString(), results, evidence: 'synthetic protocol probe, not page-task acceptance' }, null, 2) + '\n')
