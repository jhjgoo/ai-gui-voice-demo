import { readFileSync, writeFileSync, appendFileSync, existsSync } from 'node:fs'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { ChatOpenAI } from '@langchain/openai'
import { planLocalDecision as baseline } from './baseline-plan/jev-local-plan.js'
import { planLocalDecision as candidate } from '../../../src/server/jev-local-plan.js'

const dir = 'docs/validation/2026-10-13-jev-semantic-recovery'
const group = process.argv.find(x => x.startsWith('--group='))?.slice(8) ?? 'baseline'
assert(['baseline', 'candidate'].includes(group))
const stem = process.argv.find(x => x.startsWith('--output='))?.slice(9) ?? `plan-${group}`
assert(/^[a-z0-9-]+$/.test(stem))
const out = `${dir}/${stem}.jsonl`
assert(!existsSync(out), 'Keep all prior attempts')
const cases = JSON.parse(readFileSync(`${dir}/plan-cases.json`, 'utf8'))
const files = ['src/server/jev-local-plan.ts', 'src/server/jev-plan-prompts.ts', `${dir}/baseline-plan/jev-local-plan.ts`, `${dir}/baseline-plan/jev-plan-prompts.ts`, `${dir}/plan-cases.json`, `${dir}/plan-probe.ts`]
const hashes = () => Object.fromEntries(files.map(file => [file, createHash('sha256').update(readFileSync(file)).digest('hex')]))
const frozen = hashes()
writeFileSync(`${dir}/${stem}-manifest.json`, JSON.stringify({ group, frozen, cases: cases.map((c: any) => c.id), repeats: 3, total: cases.length * 3,
  model: 'deepseek-v4-flash', thinking: true, timeoutMs: 60000, maxRetries: 0,
  scope: 'Real production PLAN calls on frozen diagnostic snapshots, no SDK execution. D7/D8 are constructed typed answers, not production resume evidence. Oracles remain only in the case file, outside model input. Sequential groups; timing is not an interleaved performance comparison.' }, null, 2))
let active: any
const model = new ChatOpenAI({ model: 'deepseek-v4-flash', apiKey: process.env.OPENAI_API_KEY, modelKwargs: { thinking: { type: 'enabled' } }, timeout: 60000, maxRetries: 0,
  configuration: { fetch: async (input: any, init: any) => {
    const call: any = { request: JSON.parse(init.body), started: Date.now() }
    active.http.push(call)
    try { const response = await fetch(input, init); call.status = response.status; call.body = await response.clone().text(); return response }
    finally { call.durationMs = Date.now() - call.started }
  } } })
for (let repeat = 1; repeat <= 3; repeat++) for (const c of cases) {
  assert.deepEqual(hashes(), frozen)
  active = { id: c.id, repeat, group, started: Date.now(), http: [] }
  try { active.decision = await (group === 'baseline' ? baseline : candidate)({ model, taskInput: c.task, snapshot: c.snapshot, current: () => c.snapshot, context: c.context, version: 3, thinking: true }) }
  catch (error: any) { active.error = { name: error.name, message: error.message, issues: error.issues } }
  active.durationMs = Date.now() - active.started
  appendFileSync(out, JSON.stringify(active) + '\n')
  console.log(JSON.stringify({ id: c.id, repeat, group, kind: active.decision?.kind, error: active.error?.message, durationMs: active.durationMs }))
}
