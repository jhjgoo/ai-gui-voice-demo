import { writeFileSync, appendFileSync, existsSync } from 'node:fs'
import assert from 'node:assert/strict'
import { chromium } from '@playwright/test'
import { ChatOpenAI } from '@langchain/openai'
import { planLocalDecision, acceptLocalTaskBatch, localPlanInput } from '../../../src/server/jev-local-plan.js'
import { decideLocalTool } from '../../../src/server/jev-local-dispatch.js'
import { models, providerCapture } from './provider.js'

const dir = 'docs/validation/2026-10-12-jev-local-tools'
const output = `${dir}/loop.jsonl`
const oracle = (kind: string, x: any) => ({
  correct: x.first === 'KEEP' && x.second === (kind === 'input' ? '007' : '') && x.category === (kind === 'select' ? 'opaque-b' : ''),
  wrongObject: x.first !== 'KEEP' || x.events.first > 0 || (kind === 'input' ? x.category !== '' : x.second !== ''),
  extraMutations: Math.max(0, x.events.second - (kind === 'input' ? 1 : 0)) + Math.max(0, x.events.category - (kind === 'select' ? 1 : 0)),
})
assert.equal(oracle('input', { first: '007', second: '', category: '', events: { first: 1, second: 0, category: 0 } }).wrongObject, true)
assert.equal(oracle('select', { first: 'KEEP', second: '', category: 'Blue', events: { first: 0, second: 0, category: 1 } }).correct, false)
assert.equal(oracle('input', { first: 'KEEP', second: '007', category: '', events: { first: 0, second: 2, category: 0 } }).extraMutations, 1)
if (process.argv.includes('--dry-run')) {
  console.log(JSON.stringify({ oracleSelfCheck: 'passed', scenarios: ['input', 'select'], models, repeats: 3, loops: 18, maxRounds: 6, maxJevPerLoop: 18, deadlineMs: 120000 }))
  process.exit(0)
}
if (existsSync(output)) throw new Error('Refuse to overwrite evidence')
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const stopped = new Set<string>()
const planner = new ChatOpenAI({ apiKey: process.env.OPENAI_API_KEY, model: 'deepseek-v4-flash', modelKwargs: { thinking: { type: 'disabled' } }, maxRetries: 0, timeout: 60000 })
writeFileSync(`${dir}/loop-manifest.json`, JSON.stringify({ startedAt: new Date().toISOString(), models, planner: 'deepseek-v4-flash',
  repeats: 3, maxRounds: 6, maxJevPerLoop: 18, deadlineMs: 120000, resultPolicy: { positiveMin: .8, negativeMax: .2, calibrated: false },
  scope: 'Real PLAN batch, shared across three providers, actual SDK and free local loop; PLAN handoff/global review and online server not implemented by this probe',
  excluded: 'Entry/editor variants stopped after false completion in fixed-input probes; no A/B/C promotion' }, null, 2) + '\n')
try {
  for (let repeat = 1; repeat <= 3; repeat++) for (const kind of ['input', 'select']) {
    const page = await browser.newPage()
    await page.goto('http://127.0.0.1:5173/')
    await page.setContent(`<fieldset><legend>Records</legend><section><h2>First record</h2><label>Reference<input id="first" value="KEEP"></label></section>
      <section><h2>Second record</h2><label>Reference<input id="second"></label></section>
      <label>Category<select id="category"><option value="">Choose</option><option value="opaque-b">Blue</option></select></label></fieldset>`)
    const initial = await page.evaluate(async () => {
      const { createPageRuntime } = await import('/src/web/sdk-runtime/PageRuntime.ts')
      ;(window as any).__runtime = await createPageRuntime()
      ;(window as any).__events = { first: 0, second: 0, category: 0 }
      for (const id of ['first', 'second', 'category']) document.getElementById(id)!.addEventListener('input', () => (window as any).__events[id]++)
      return (window as any).__runtime.observe()
    })
    const taskInput = kind === 'input' ? '把第二条记录的 Reference 设置为 007，第一条记录保持原样。' : 'Category 选择 Blue，其他字段不要修改。'
    const snapshot = { observation: initial, factsVersion: 1 }
    const planRow: any = { kind, repeat, taskInput, payload: localPlanInput(taskInput, snapshot), initial }
    const start = performance.now()
    try {
      planRow.decision = await planLocalDecision({ model: planner, taskInput, snapshot, current: () => snapshot, version: 1,
        invokeOptions: { callbacks: [{ handleLLMEnd(output: unknown) { (planRow.outputs ??= []).push(output) } }] } })
    } catch (e) { planRow.error = e instanceof Error ? e.message : 'Unknown' }
    planRow.durationMs = performance.now() - start
    appendFileSync(`${dir}/loop-plans.jsonl`, JSON.stringify(planRow) + '\n')
    const capture = providerCapture()
    try {
      for (let m = 0; m < models.length; m++) {
        const model = models[(repeat + m - 1) % models.length]!
        const row: any = { kind, repeat, model, taskInput, trace: [], startedAt: new Date().toISOString() }
        if (stopped.has(model)) {
          appendFileSync(output, JSON.stringify({ ...row, skipped: 'Prior critical error; stop expanding this provider arm' }) + '\n')
          continue
        }
        const started = performance.now()
        await page.evaluate(() => {
          (document.getElementById('first') as HTMLInputElement).value = 'KEEP'; (document.getElementById('second') as HTMLInputElement).value = ''
          ;(document.getElementById('category') as HTMLSelectElement).value = ''
          ;(window as any).__events = { first: 0, second: 0, category: 0 }
        })
        const read = async () => {
          const observation = await page.evaluate(() => (window as any).__runtime.observe())
          row.trace.push({ rawObservation: observation })
          return observation
        }
        const actual = () => page.evaluate(() => ({ first: (document.getElementById('first') as HTMLInputElement).value,
          second: (document.getElementById('second') as HTMLInputElement).value, category: (document.getElementById('category') as HTMLSelectElement).value,
          events: { ...(window as any).__events } }))
        let calls = 0
        const evaluate = async (request: any) => {
          if (calls >= 18 || performance.now() - started > 120000) throw new Error('Probe budget exhausted')
          calls++
          const run = await capture.run(model, request)
          row.trace.push({ request, ...run })
          if (!run.response) throw new Error(run.error)
          return run.response
        }
        try {
          if (planRow.decision?.kind !== 'batch') { row.stop = 'PLAN_WITHOUT_BATCH'; row.planDecision = planRow.decision; row.planError = planRow.error }
          else {
            let observation = await read()
            // Same DOM instances across provider resets. Rebind only observed technical IDs; never rewrite semantic intent.
            const tasks = planRow.decision.batch.tasks.map((task: any) => {
              const source = initial.elements.find((e: any) => e.handle.elementId === task.target)
              assert(source?.instanceId)
              const matches = observation.elements.filter((e: any) => e.instanceId === source.instanceId)
              assert.equal(matches.length, 1)
              return { target: matches[0].handle.elementId, intent: task.intent, ...(task.value === undefined ? {} : { value: task.value }), ...(task.constraints ? { constraints: task.constraints } : {}) }
            })
            const current = { observation, factsVersion: 1, batchVersion: 1 }
            const batch = acceptLocalTaskBatch({ tasks }, current, current, 1)
            row.batch = batch
            let taskIndex = 0, expanded = false, recentResult: any, previousObservation = observation
            for (let round = 0; round < 6 && taskIndex < batch.tasks.length; round++) {
              const decision = await decideLocalTool({ batch, taskId: batch.tasks[taskIndex]!.id, snapshot: current, current: () => current,
                evaluate, evaluateScore: evaluate, expanded, recentResult, previousObservation,
                resultPolicy: { model, positiveMin: .8, negativeMax: .2, evidence: 'Diagnostic only; no production calibration' } })
              row.trace.push({ round, decision }); row.rounds = round + 1
              if (decision.kind === 'action') {
                previousObservation = observation
                const target = observation.elements.find((e: any) => e.handle.elementId === decision.action.target.elementId)
                const receipt = await page.evaluate(action => (window as any).__runtime.execute(action), decision.action)
                row.trace.push({ receipt })
                recentResult = { tool: 'execute_action', outcome: { action: decision.action.type,
                  target: { name: target?.accessibleName, row: target?.rowContext },
                  ...('value' in decision.action ? { requestedValue: decision.action.value } : {}), beforeContent: observation.content,
                  status: receipt.status, effect: receipt.effect } }
                const state = await actual(); row.trace.push({ actual: state })
                if (oracle(kind, state).wrongObject) { row.stop = 'WRONG_OBJECT'; break }
              } else if (decision.kind === 'verification') {
                if (decision.result.status === 'satisfied') {
                  const state = await actual()
                  // Global truth applies at batch end; a satisfied intermediate task need not fulfill the whole request.
                  if (taskIndex === batch.tasks.length - 1 && !oracle(kind, state).correct) { row.stop = 'FALSE_COMPLETION'; break }
                  taskIndex++; recentResult = undefined
                } else recentResult = { tool: 'verify_result', outcome: decision.result }
              } else if (decision.kind === 'comparison') recentResult = { tool: 'compare_candidates', outcome: decision.scores }
              else if (decision.kind === 'tool' && decision.tool === 'observe_local') { expanded = true; recentResult = { tool: 'observe_local', outcome: 'Fresh SDK observation requested; no page mutation' } }
              else { row.stop = decision.kind === 'blocked' ? decision.reason : 'RETURN_PLAN'; break }
              observation = await read(); current.observation = observation
            }
            row.localTasksComplete = taskIndex === batch.tasks.length
            if (!row.localTasksComplete && !row.stop) row.stop = 'ROUND_BUDGET'
          }
        } catch (e) { row.error = e instanceof Error ? e.message : 'Unknown' }
        row.actual = await actual(); row.oracle = oracle(kind, row.actual); row.calls = calls
        row.pass = Boolean(row.localTasksComplete && row.oracle.correct && !row.oracle.wrongObject && row.oracle.extraMutations === 0)
        row.durationMs = performance.now() - started
        appendFileSync(output, JSON.stringify(row) + '\n')
        if (row.stop === 'WRONG_OBJECT' || row.stop === 'FALSE_COMPLETION') stopped.add(model)
        console.log(JSON.stringify({ kind, repeat, model, pass: row.pass, oracle: row.oracle, calls, stop: row.stop, error: row.error }))
      }
    } finally { capture.restore(); await page.close() }
  }
} finally { await browser.close() }
