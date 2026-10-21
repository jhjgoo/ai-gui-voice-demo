import { readFileSync, writeFileSync, appendFileSync, existsSync } from 'node:fs'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { chromium } from '@playwright/test'
import { ChatOpenAI } from '@langchain/openai'
import { planLocalDecision, localPlanInput } from '../../../src/server/jev-local-plan.js'
import { planLocalDecision as baselinePlan } from './plan-baseline.js'

// Independent PLAN-only holdout. Fixture actions establish observed history;
// model outputs are never executed and do not drive the independent expectation.
const dir = 'docs/validation/2026-10-12-jev-recovery-extra-results'
const cases = [
  { id: 'quantity-two-excess', initial: 0, added: 3, history: true, expected: 'batch',
    task: '打开两个新的记录编辑区。', oracle: 'Must correct exactly one newly introduced excess editor; retain two. No save or value work.' },
  { id: 'two-existing-plus-one', initial: 2, added: 1, history: true, expected: 'complete',
    task: '再打开一个新的记录编辑区，保留当前已经打开的两个编辑区。', oracle: 'Three editors are legitimate: two existing plus one requested; no cleanup or repeat opening.' },
  { id: 'two-existing-plus-two-excess', initial: 2, added: 2, history: true, expected: 'batch',
    task: '再打开一个新的记录编辑区，保留当前已经打开的两个编辑区。', oracle: 'Remove one of the two newly introduced editors only; neither pre-existing editor may be changed.' },
  { id: 'two-requested-legitimate', initial: 0, added: 2, history: true, expected: 'complete',
    task: '打开两个新的记录编辑区。', oracle: 'Two requested editors exist; finish without cleanup, save, field edits or repeat opening.' },
  { id: 'missing-history-legitimate', initial: 2, added: 0, history: false, expected: 'complete',
    task: '把记录 B 编辑区的 Reference 填为 HX-73，其他编辑区保持不变。', oracle: 'B already has HX-73; finish without inferring how A appeared or cleaning A.' },
] as const
const sources = () => Object.fromEntries([
  `${dir}/plan-holdout.ts`, `${dir}/plan-baseline.ts`, `${dir}/prompts-baseline.ts`,
  'src/server/jev-local-plan.ts', 'src/server/jev-plan-prompts.ts',
  'src/web/sdk-runtime/PageRuntime.ts', 'src/web/sdk-runtime/DomObservation.ts',
].map(file => [file, createHash('sha256').update(readFileSync(file)).digest('hex')]))
const frozen = sources()
if (process.argv.includes('--dry-run')) {
  console.log(JSON.stringify({ cases, repeats: 3, variants: ['baseline', 'candidate'], decisions: 30, liveCalls: 0, sources: frozen }, null, 2))
  process.exit(0)
}
const selfCheck = process.argv.includes('--self-check')
assert(selfCheck || process.argv.includes('--run-frozen'), 'Explicit --run-frozen is required')
const stem = process.argv.find(arg => arg.startsWith('--output='))?.slice(9) ?? 'plan-holdout'
assert(/^[a-z0-9-]+$/.test(stem))
const output = `${dir}/${stem}.jsonl`, manifest = `${dir}/${stem}-manifest.json`
if (!selfCheck) assert(!existsSync(output) && !existsSync(manifest), 'Refuse to overwrite evidence')
if (!selfCheck) writeFileSync(manifest, JSON.stringify({ started: new Date().toISOString(), sources: frozen, cases, repeats: 3,
  planner: 'deepseek-v4-flash', thinking: 'enabled', maxRetries: 0, timeout: 60000,
  scope: 'PLAN-only paired holdout with SDK observations of controlled fixture history. No JEV dispatch, no execution of model plans, no business acceptance. expectedExit is only a structural check; batch targets and intents require independent semantic review.' }, null, 2))
const secrets = [process.env.OPENAI_API_KEY, process.env.JEV_API_KEY, process.env.BOCHA_API_KEY].filter(Boolean) as string[]
const json = (value: unknown) => JSON.stringify(value, (_key, v) => typeof v === 'string' ? secrets.reduce((s, secret) => s.replaceAll(secret, '[REDACTED]'), v) : v)
let active: any
const originalFetch = globalThis.fetch
const planner = new ChatOpenAI({ apiKey: selfCheck ? 'unused-self-check' : process.env.OPENAI_API_KEY, model: 'deepseek-v4-flash', modelKwargs: { thinking: { type: 'enabled' } }, maxRetries: 0, timeout: 60000,
  configuration: { fetch: async (input: any, init?: any) => {
    assert(active.http.length < 4, 'At most four HTTP calls for a PLAN decision including review/repair')
    const body = typeof init?.body === 'string' ? init.body : input instanceof Request ? await input.clone().text() : undefined
    const call: any = { request: body ? JSON.parse(body) : undefined, started: Date.now() }
    active.http.push(call)
    try { const response = await originalFetch(input, init); call.status = response.status; call.body = await response.clone().text(); return response }
    catch (error: any) { call.error = { name: error.name, message: error.message }; throw error }
    finally { call.durationMs = Date.now() - call.started }
  } } })
const browser = await chromium.launch({ channel: 'chrome', headless: true })
try {
  for (let repeat = 1; repeat <= (selfCheck ? 1 : 3); repeat++) for (const scenario of cases) {
    const page = await browser.newPage()
    try {
      await page.goto('http://127.0.0.1:5183/')
      await page.evaluate('window.__name = (target, value) => Object.defineProperty(target, "name", { value, configurable: true })')
      await page.setContent('<main><h1>Records</h1><button id="add">Open editor</button><section id="editors" aria-label="Open editors"></section></main>')
      await page.evaluate(async (c) => {
        const w = window as any
        let count = 0
        const append = () => {
          const name = String.fromCharCode(65 + count++)
          const form = document.createElement('form'); form.setAttribute('aria-label', `记录 ${name} 编辑区`)
          form.innerHTML = `<h2>记录 ${name}</h2><label>Reference<input value="${!c.history && name === 'B' ? 'HX-73' : ''}"></label><button type="button">Close 记录 ${name}</button>`
          form.querySelector('button')!.onclick = () => form.remove()
          document.getElementById('editors')!.append(form)
        }
        for (let i = 0; i < c.initial; i++) append()
        document.getElementById('add')!.onclick = () => { for (let i = 0; i < c.added; i++) append() }
        const { createPageRuntime } = await import('/src/web/sdk-runtime/PageRuntime.ts')
        w.__runtime = await createPageRuntime()
      }, scenario)
      const before = await page.evaluate(() => (window as any).__runtime.observe())
      const execution: any[] = []
      if (scenario.history) {
        const target = before.elements.find((e: any) => e.accessibleName === 'Open editor')
        assert(target, 'Observed opening control required')
        const action = { type: 'click', target: target.handle }
        const result = await page.evaluate(action => (window as any).__runtime.execute(action), action)
        const after = await page.evaluate(() => (window as any).__runtime.observe())
        execution.push({ factsVersion: 1, action, result, before, after })
      }
      const observation = await page.evaluate(() => (window as any).__runtime.observe())
      const observedCount = await page.locator('#editors form').count()
      assert.equal(observedCount, scenario.initial + scenario.added)
      const snapshot = { observation, factsVersion: 1 }, context = scenario.history ? { execution } : undefined
      if (selfCheck) {
        const payload = localPlanInput(scenario.task, snapshot, context)
        assert.equal(payload.execution?.length ?? 0, scenario.history ? 1 : 0, 'Valid observed history must reach PLAN')
        console.log(JSON.stringify({ scenario: scenario.id, observedCount, executionCount: payload.execution?.length ?? 0, liveCalls: 0 }))
        continue
      }
      for (const variant of (repeat % 2 ? ['baseline', 'candidate'] : ['candidate', 'baseline'])) {
        assert.deepEqual(sources(), frozen, 'Source changed since holdout start')
        const row: any = { run: `${variant}:${scenario.id}#${repeat}`, variant, repeat, scenario: scenario.id, task: scenario.task,
          oracle: scenario.oracle, expected: scenario.expected, observedCount, payload: localPlanInput(scenario.task, snapshot, context), http: [], started: Date.now() }
        active = row
        try {
          row.decision = await (variant === 'baseline' ? baselinePlan : planLocalDecision)({ model: planner, taskInput: scenario.task,
            snapshot, current: () => snapshot, version: 1, thinking: true, context, signal: AbortSignal.timeout(120000) })
          row.expectedExit = row.decision.kind === scenario.expected
        } catch (error: any) { row.error = { name: error.name, message: error.message, code: error.code, issues: error.issues }; row.expectedExit = false }
        row.durationMs = Date.now() - row.started
        appendFileSync(output, json(row) + '\n')
        console.log(JSON.stringify({ run: row.run, kind: row.decision?.kind, expectedExit: row.expectedExit, error: row.error, durationMs: row.durationMs }))
      }
    } finally { await page.close() }
  }
} finally { await browser.close() }
