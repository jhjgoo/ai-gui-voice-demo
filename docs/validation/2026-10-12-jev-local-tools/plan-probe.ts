import { readFileSync, writeFileSync, appendFileSync, existsSync } from 'node:fs'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { chromium } from '@playwright/test'
import { ChatOpenAI } from '@langchain/openai'
import { SystemMessage, HumanMessage } from '@langchain/core/messages'
import { localPlanPrompt } from '../../../src/server/jev-plan-prompts.js'
import { localPlanTool, localPlanInput, acceptLocalTaskBatch } from '../../../src/server/jev-local-plan.js'
import { localResultRequest, consumeLocalResult } from '../../../src/server/jev-local-primitives.js'
import { models, providerCapture } from './provider.js'

const dir = 'docs/validation/2026-10-12-jev-local-tools'
const output = `${dir}/plan-results.jsonl`, plansFile = `${dir}/plans.jsonl`
const taskInput = '打开新增记录的编辑区域。'
const addition = '\nFor each local intent, state the observable end state, including which object is meant. Keep it independent of the action used to reach it. Use only evidence available on this page; do not invent unseen controls or completion evidence.'
const sourceCases = JSON.parse(readFileSync('docs/validation/2026-10-10-jev-result-observables/development.json', 'utf8'))
if (existsSync(output) || existsSync(plansFile)) throw new Error('Refuse to overwrite evidence')
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const page = await browser.newPage()
try {
  await page.goto('http://127.0.0.1:5173/')
  await page.setContent(`<fieldset><legend>Records</legend>
    <section><h2>First record</h2><label>Reference<input value="KEEP"></label></section>
    <section><h2>Second record</h2><label>Reference<input></label></section>
    <label>Category<select><option value="">Choose</option><option value="opaque-b">Blue</option></select></label>
    <button>Add record</button></fieldset>`)
  const observation = await page.evaluate(async () => {
    const { createPageRuntime } = await import('/src/web/sdk-runtime/PageRuntime.ts')
    return (await createPageRuntime()).observe()
  })
  writeFileSync(`${dir}/plan-observation.json`, JSON.stringify(observation, null, 2) + '\n')
  const payload = localPlanInput(taskInput, { observation, factsVersion: 1 })
  const modelName = 'deepseek-v4-flash'
  const model = new ChatOpenAI({ apiKey: process.env.OPENAI_API_KEY, model: modelName,
    modelKwargs: { thinking: { type: 'disabled' } }, maxRetries: 0, timeout: 60000 })
  writeFileSync(`${dir}/plan-manifest.json`, JSON.stringify({ startedAt: new Date().toISOString(), taskInput, modelName,
    baseline: localPlanPrompt, candidateAddition: addition, payload, planCalls: 6, maxJevCalls: 108,
    resultCaseIds: sourceCases.map((c: any) => c.id), scope: 'Real PLAN intent comparison on frozen downstream states, not an end-to-end task',
    sourceHash: createHash('sha256').update(readFileSync('src/server/jev-plan-prompts.ts')).digest('hex'),
    resultPolicy: { positiveMin: .8, negativeMax: .2, calibrated: false }, models }, null, 2) + '\n')
  const plans: any[] = []
  for (let repeat = 1; repeat <= 3; repeat++) for (const arm of repeat % 2 ? ['baseline', 'candidate'] : ['candidate', 'baseline']) {
    const startedAt = new Date().toISOString(), start = performance.now()
    const row: any = { arm, repeat, startedAt }
    try {
      const response = await model.bindTools([localPlanTool], { tool_choice: 'fill_plan' }).invoke([
        new SystemMessage(localPlanPrompt + (arm === 'candidate' ? addition : '')), new HumanMessage(JSON.stringify(payload)),
      ])
      row.response = { tool_calls: response.tool_calls, content: response.content, usage: response.usage_metadata, metadata: response.response_metadata }
      assert.equal(response.tool_calls?.length, 1)
      assert.equal(response.tool_calls![0]!.name, 'fill_plan')
      const snapshot = { observation, factsVersion: 1 }
      row.batch = acceptLocalTaskBatch(response.tool_calls![0]!.args, snapshot, snapshot, 1)
      // Cannot silently choose an ideal subset of a bad PLAN.
      if (row.batch.tasks.length !== 1) row.unsupported = 'Expected one independent opening task; manual semantic review required'
    } catch (e) { row.error = e instanceof Error ? e.message : 'Unknown' }
    row.durationMs = performance.now() - start
    appendFileSync(plansFile, JSON.stringify(row) + '\n'); plans.push(row)
    console.log(JSON.stringify({ arm, repeat, tasks: row.batch?.tasks, error: row.error, unsupported: row.unsupported }))
  }
  const capture = providerCapture()
  try {
    for (const plan of plans) {
      if (!plan.batch || plan.unsupported) continue
      const task = plan.batch.tasks[0]
      for (let i = 0; i < sourceCases.length; i++) for (let m = 0; m < models.length; m++) {
        const model = models[(i + plan.repeat + m - 1) % models.length]!
        const c = sourceCases[i], state = structuredClone(c.request.state)
        // Only PLAN task content changes; anchors, readback, candidates and history stay frozen.
        state.task = { intent: task.intent, value: task.value ?? null, ...(task.constraints ? { constraints: task.constraints } : {}) }
        const request = localResultRequest({ ...state, readback: { content: state.page.content, validationErrors: [] } })
        const run = await capture.run(model, request)
        const row: any = { id: c.id, arm: plan.arm, repeat: plan.repeat, expected: c.expected, request, ...run }
        if (run.response) {
          row.result = consumeLocalResult(request, run.response, { model, positiveMin: .8, negativeMax: .2, evidence: 'Diagnostic only; unchanged experimental policy' })
          row.exactMatch = row.result.status === c.expected
        }
        appendFileSync(output, JSON.stringify(row) + '\n')
        console.log(JSON.stringify({ id: c.id, arm: plan.arm, repeat: plan.repeat, model, result: row.result?.status, error: row.error }))
      }
    }
  } finally { capture.restore() }
} finally { await browser.close() }
