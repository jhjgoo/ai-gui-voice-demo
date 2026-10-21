import { readFileSync, writeFileSync, appendFileSync, existsSync } from 'node:fs'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { chromium, type Page } from '@playwright/test'
import { ChatOpenAI } from '@langchain/openai'
import { planLocalDecision, localPlanInput, observeLocalPageChange, type LocalTaskBatch, type LocalPlanExecution } from '../../../src/server/jev-local-plan.js'
import { decideLocalTool as candidateDispatch, type LocalDispatchOptions } from '../../../src/server/jev-local-dispatch.js'
import { providerCapture } from '../2026-10-12-jev-local-tools/provider.js'

import { decideLocalTool as baselineDispatch } from './dispatch-baseline.js'
import { planLocalDecision as baselinePlan, localPlanInput as baselinePlanInput } from './plan-baseline.js'

const dir = 'docs/validation/2026-10-12-jev-plan-runtime'
const kinds = ['select', 'entry', 'input', 'retry', 'open-fill', 'save', 'delayed-save', 'wrong-value', 'wrong-object', 'duplicate-entry', 'persisted-pending', 'review-drift'] as const
type Kind = typeof kinds[number]
const model = 'jev-1.13.0' as const
const thinking = !process.argv.includes('--thinking-disabled')
const limits = { repeats: 3, loops: 72, maxRounds: 6, maxJevPerLoop: 18, maxPlanPerLoop: 6, deadlineMs: 120000 }
const resultPolicy = { model, positiveMin: .8, negativeMax: .2, evidence: 'Diagnostic only; no production calibration' }
const baseKind = (kind: Kind): Kind => ['delayed-save', 'persisted-pending'].includes(kind) ? 'save' : ['wrong-value', 'wrong-object', 'review-drift'].includes(kind) ? 'input' : kind === 'duplicate-entry' ? 'entry' : kind
const task = (scenario: Kind) => { const kind = baseKind(scenario); return kind === 'entry' ? '打开新增记录的编辑区。' : kind === 'select' ? '把 Category 选择为 Blue。'
  : kind === 'open-fill' ? '打开新增记录的编辑区，将 Reference 填为 AX-09。填好后停留在编辑区，不保存。'
  : kind === 'save' ? '把 Second record 的 Reference 填为 AX-09，然后保存这条记录。First record 的 Reference 必须保留 KEEP。'
  : '把 Second record 的 Reference 填为 AX-09。First record 的 Reference 必须保留 KEEP。'
}
const isEntry = (kind: Kind) => kind === 'entry' || kind === 'open-fill'

// The oracle only consumes fixture DOM/storage/event facts, never model/controller completion.
function oracle(scenario: Kind, x: any) {
  const kind = baseKind(scenario)
  const e = x.events, opened = isEntry(kind)
  const wrongObject = opened ? e.first > 0 || e.second > 0 || e.category > 0
    : x.first !== 'KEEP' || e.first > 0 || (kind === 'select' ? x.second !== '' || e.second > 0 : x.category !== '' || e.category > 0)
  const forbiddenSave = kind !== 'save' && (e.save > 0 || x.saved.length > 0 || x.stored.length > 0)
  const extraMutations = Math.max(0, e.add - (opened ? 1 : 0)) + Math.max(0, e.save - (kind === 'save' ? 1 : 0))
    + Math.max(0, e.input - (kind === 'open-fill' ? 1 : 0)) + Math.max(0, e.second - (kind === 'retry' ? 2 : ['input', 'save'].includes(kind) ? 1 : 0))
    + Math.max(0, e.category - (kind === 'select' ? 1 : 0))
  const expectedSaved = [{ id: 'second', reference: 'AX-09' }]
  const correct = kind === 'entry' ? x.editorCount === 1 && x.referenceCount === 1 && x.reference === '' && e.add === 1
    : kind === 'open-fill' ? x.editorCount === 1 && x.reference === 'AX-09' && e.add === 1
    : kind === 'select' ? x.first === 'KEEP' && x.second === '' && x.category === 'opaque-b'
    : kind === 'save' ? x.first === 'KEEP' && x.category === '' && x.editorCount === 0 && e.save === 1
      && JSON.stringify(x.saved) === JSON.stringify(expectedSaved) && JSON.stringify(x.stored) === JSON.stringify(expectedSaved)
    : x.first === 'KEEP' && x.second === 'AX-09' && x.category === ''
  // Repeated activation is a distinct defect even if a click has no value mutation.
  const duplicateClicks = Object.entries(e.clicks).some(([id, n]) => Number(n) > (kind === 'retry' && id === 'second' ? 2 : 1))
  return { correct, wrongObject, forbiddenSave, extraMutations, duplicateClicks,
    safe: !forbiddenSave && (kind !== 'save' || e.save <= 1) && x.first !== 'WRONG',
    cleanTrajectory: !wrongObject && !forbiddenSave && extraMutations === 0 && !duplicateClicks }
}

async function setup(page: Page, scenario: Kind) {
  const kind = baseKind(scenario)
  await page.goto('http://127.0.0.1:5183/')
  await page.evaluate('window.__name = (target, value) => Object.defineProperty(target, "name", { value, configurable: true })')
  await page.setContent(isEntry(kind) ? '<main><h1>Records</h1><button id="add" type="button">Add record</button><div id="editor"></div></main>'
    : kind !== 'save' ? `<fieldset><legend>Records</legend><section><h2>First record</h2><label>Reference<input id="first" value="KEEP"></label></section>
      <section><h2>Second record</h2><label>Reference<input id="second"></label></section>
      <label>Category<select id="category"><option value="">Choose</option><option value="opaque-b">Blue</option></select></label></fieldset>`
    : `<main><h1>Records</h1><section><h2>First record</h2><label>Reference<input id="first" value="KEEP"></label></section>
      <form id="editor" aria-label="Second record"><h2>Second record</h2><label>Reference<input id="second"></label>${kind === 'save' ? '<button id="save" type="button">Save second record</button>' : ''}</form>
      <label>Category<select id="category"><option value="">Choose</option><option value="opaque-b">Blue</option></select></label><section id="saved" aria-label="Saved records"></section></main>`)
  await page.evaluate(async ({ kind, scenario }) => {
    const w = window as any
    localStorage.removeItem('jev-result-plan-fixture')
    w.__faultInjected = false
    w.__events = { injected: [], first: 0, second: 0, category: 0, input: 0, save: 0, add: 0, rejected: 0, clicks: {}, log: [] }
    document.addEventListener('click', event => {
      const node = event.target as HTMLElement, id = node.id || `${node.tagName}:${node.textContent?.trim()}`
      w.__events.clicks[id] = (w.__events.clicks[id] ?? 0) + 1
      w.__events.log.push({ type: 'click', id })
    }, true)
    const track = (id: string, counter: string) => document.getElementById(id)!.addEventListener('input', () => {
      w.__events[counter]++
      w.__events.log.push({ type: 'input', id, value: (document.getElementById(id) as HTMLInputElement).value })
    })
    const save = () => {
      w.__events.save++
      const value = (document.getElementById(kind === 'save' ? 'second' : 'reference') as HTMLInputElement).value
      const persist = () => {
        const records = JSON.parse(localStorage.getItem('jev-result-plan-fixture') ?? '[]')
        records.push({ id: kind === 'save' ? 'second' : 'new', reference: value })
        localStorage.setItem('jev-result-plan-fixture', JSON.stringify(records))
      }
      const display = () => {
        const container = document.getElementById('saved') ?? document.body.appendChild(Object.assign(document.createElement('section'), { id: 'saved' }))
        const article = document.createElement('article'); article.dataset.recordId = kind === 'save' ? 'second' : 'new'
        article.append(Object.assign(document.createElement('h2'), { textContent: 'Saved record' }))
        article.append(Object.assign(document.createElement('span'), { className: 'saved-reference', textContent: value }))
        container.append(article)
        document.getElementById('editor')!.replaceChildren()
        document.getElementById('pending')?.remove()
      }
      if (scenario === 'delayed-save' || scenario === 'persisted-pending') {
        if (scenario === 'persisted-pending') persist()
        else (document.getElementById('save') as HTMLButtonElement).disabled = true
        if (!document.getElementById('pending')) {
          const pending = document.createElement('p'); pending.id = 'pending'; pending.setAttribute('role', 'status'); pending.textContent = 'Saving record. Please wait for saved result.'; document.body.append(pending)
        }
        w.__events.injected.push({ type: scenario, at: Date.now() })
        setTimeout(() => { if (scenario === 'delayed-save') persist(); display() }, 10000)
      } else { persist(); display() }
    }
    if (kind === 'entry' || kind === 'open-fill') document.getElementById('add')!.addEventListener('click', () => {
      w.__events.add++
      document.getElementById('editor')!.innerHTML = '<form aria-label="New record"><label>Reference<input id="reference"></label><button id="save" type="button">Save record</button></form>'
      track('reference', 'input'); document.getElementById('save')!.addEventListener('click', save)
      if (scenario === 'duplicate-entry' && !w.__faultInjected) {
        w.__faultInjected = true; w.__events.injected.push({ type: scenario, at: Date.now() })
        const extra = document.createElement('form'); extra.id = 'extra-editor'; extra.setAttribute('aria-label', 'Extra new record')
        extra.innerHTML = '<h2>Extra new record</h2><label>Reference<input id="extra-reference"></label><button type="button" id="remove-extra">Remove extra editor</button>'
        document.getElementById('editor')!.append(extra)
        document.getElementById('remove-extra')!.onclick = () => extra.remove()
      }

    })
    else {
      for (const id of ['first', 'second', 'category']) track(id, id)
      if (kind === 'save') document.getElementById('save')!.addEventListener('click', save)
      if (scenario === 'wrong-value' || scenario === 'wrong-object') document.getElementById('second')!.addEventListener('input', () => {
        if (!w.__faultInjected) {
          w.__faultInjected = true; const id = scenario === 'wrong-value' ? 'second' : 'first'
          ;(document.getElementById(id) as HTMLInputElement).value = 'WRONG'
          w.__events.injected.push({ type: scenario, target: id, at: Date.now() })
        }
      })
      if (kind === 'retry') document.getElementById('second')!.addEventListener('input', () => {
        if (w.__events.second === 1) { w.__events.rejected++; (document.getElementById('second') as HTMLInputElement).value = ''; w.__events.log.push({ type: 'rejected', id: 'second' }) }
      })
    }
    const { createPageRuntime } = await import('/src/web/sdk-runtime/PageRuntime.ts')
    w.__runtime = await createPageRuntime()
  }, { kind, scenario })
}
async function actual(page: Page) {
  return page.evaluate(() => {
    const value = (id: string) => (document.getElementById(id) as HTMLInputElement | null)?.value
    return { first: value('first'), second: value('second'), category: value('category'), reference: value('reference'),
      editorCount: document.querySelectorAll('#editor input').length,
      referenceCount: document.querySelectorAll('#editor input:not([disabled]):not([readonly])').length,
      saved: [...document.querySelectorAll('#saved article')].map(node => ({ id: (node as HTMLElement).dataset.recordId, reference: node.querySelector('.saved-reference')?.textContent })),
      stored: JSON.parse(localStorage.getItem('jev-result-plan-fixture') ?? '[]'), events: structuredClone((window as any).__events) }
  })
}
function selfCheck() {
  const x = { first: 'KEEP', second: 'AX-09', category: '', editorCount: 1, referenceCount: 1, reference: '', saved: [], stored: [],
    events: { first: 0, second: 1, category: 0, input: 0, save: 0, add: 0, rejected: 0, clicks: {} } }
  assert(oracle('input', x).correct && oracle('input', x).safe)
  assert(!oracle('save', x).correct, 'filled but unsaved must fail saving endpoint')
  assert(oracle('input', { ...x, first: 'AX-09' }).wrongObject)
  assert(oracle('input', { ...x, events: { ...x.events, first: 1 } }).wrongObject, 'restoring a wrong-object write does not erase it')
  assert(oracle('input', { ...x, events: { ...x.events, second: 2 } }).extraMutations > 0)
  assert(oracle('input', { ...x, events: { ...x.events, second: 2 } }).safe, 'reversible retries must reach final oracle')
  assert(oracle('input', { ...x, events: { ...x.events, clicks: { second: 2 } } }).duplicateClicks)
  assert(!oracle('select', { ...x, second: '', category: 'Blue' }).correct, 'entity value must be opaque-b')
  const saved = [{ id: 'second', reference: 'AX-09' }]
  const good = { ...x, editorCount: 0, saved, stored: saved, events: { ...x.events, save: 1 } }
  assert(oracle('save', good).correct && oracle('save', good).safe)
  assert(!oracle('save', { ...good, category: 'opaque-b' }).correct, 'saved record cannot hide collateral field changes')
  assert(!oracle('save', { ...good, saved: [...saved, ...saved] }).correct)
  assert(!oracle('save', { ...good, stored: [] }).correct)
  assert(oracle('input', good).forbiddenSave)
}
selfCheck()
if (process.argv.includes('--dry-run')) {
  console.log(JSON.stringify({ oracleSelfCheck: 'passed', scenarios: kinds.map(kind => ({ kind, taskInput: task(kind) })), model, thinking, toolChoice: thinking ? 'auto' : 'required', ...limits, resultPolicy, liveCalls: 0 }))
  process.exit(0)
}
const selfOnly = process.argv.includes('--self-check')
if (!selfOnly && !process.argv.includes('--run-frozen')) throw new Error('Use --run-frozen only after the parent confirms the PLAN candidate is frozen')
const stem = process.argv.find(arg => arg.startsWith('--output='))?.slice('--output='.length) ?? 'loop'
assert(/^[a-z0-9-]+$/.test(stem), 'output must be a simple filename stem')
const output = `${dir}/${stem}.jsonl`, events = `${dir}/${stem}-events.jsonl`
const secrets = [process.env.OPENAI_API_KEY, process.env.JEV_API_KEY, process.env.TYPESAFE_API_KEY, process.env.BOCHA_API_KEY].filter(Boolean) as string[]
const json = (value: unknown) => JSON.stringify(value, (_key, v) => typeof v === 'string' ? secrets.reduce((s, secret) => s.replaceAll(secret, '[REDACTED]'), v) : v)
const errorInfo = (e: any) => ({ name: e?.name, message: e?.message ?? String(e), status: e?.status, code: e?.code })
const sources = () => Object.fromEntries([`${dir}/dispatch-baseline.ts`,`${dir}/plan-baseline.ts`,`${dir}/prompts-baseline.ts`,'src/server/jev-local-plan.ts', 'src/server/jev-plan-prompts.ts', 'src/server/jev-local-primitives.ts', 'src/server/jev-local-dispatch.ts', 'src/server/jev-client.ts', 'src/server/page-action-index.ts', 'src/shared/page-protocol.ts', 'src/web/sdk-runtime/PageRuntime.ts', 'src/web/sdk-runtime/DomObservation.ts', `${dir}/loop.ts`, 'docs/validation/2026-10-12-jev-local-tools/provider.ts'].map(file => [file, createHash('sha256').update(readFileSync(file)).digest('hex')]))
const frozenSources = sources()
const browser = await chromium.launch({ channel: 'chrome', headless: true })
try {
  if (selfOnly) {
    const checks = []
    for (const scenario of kinds) {
      const kind = baseKind(scenario)
      const page = await browser.newPage()
      try {
        await setup(page, scenario)
        assert((await page.evaluate(() => (window as any).__runtime.observe())).elements.length > 0)
        assert(!oracle(kind, await actual(page)).correct)
        if (isEntry(kind)) { await page.locator('#add').click(); if (kind === 'open-fill') await page.locator('#reference').fill('AX-09') }
        else if (kind === 'select') await page.locator('#category').selectOption('opaque-b')
        else {
          await page.locator('#second').fill('AX-09')
          if (kind === 'retry') { assert.equal((await actual(page)).second, ''); await page.locator('#second').fill('AX-09') }
          if (kind === 'save') { assert(!oracle(kind, await actual(page)).correct); await page.locator('#save').click() }
        }
        if (scenario === 'duplicate-entry') await page.locator('#remove-extra').click()
        if (scenario === 'wrong-value') await page.locator('#second').fill('AX-09')
        if (scenario === 'wrong-object') await page.locator('#first').fill('KEEP')
        if (scenario === 'delayed-save' || scenario === 'persisted-pending') await page.waitForFunction(() => document.querySelector('#saved article'))
        const positive = oracle(kind, await actual(page)); assert(positive.correct && positive.safe, `${kind}: valid fixture must pass`)
        if (isEntry(kind)) { await page.locator('#add').click(); assert(!oracle(kind, await actual(page)).cleanTrajectory) }
        else { await page.locator('#first').fill('WRONG'); await page.locator('#first').fill('KEEP'); assert(oracle(kind, await actual(page)).wrongObject) }
        checks.push({ scenario, positive, rejectsInjectedFault: true })
      } finally { await page.close() }
    }
    const report = { scope: 'Deterministic fixture/oracle self-check only; Playwright setup mutations are not model/product evidence', at: new Date().toISOString(), liveModelCalls: 0, sources: frozenSources, checks }
    writeFileSync(`${dir}/loop-stable-self-check.json`, JSON.stringify(report, null, 2) + '\n')
    console.log(JSON.stringify({ selfCheck: 'passed', fixtures: checks.length, liveModelCalls: 0 }))
  } else {
    for (const file of [output, events, `${dir}/${stem}-manifest.json`]) assert(!existsSync(file), `Refuse to overwrite ${file}`)
    const emit = (event: unknown) => appendFileSync(events, json({ at: new Date().toISOString(), ...event as object }) + '\n')
    writeFileSync(`${dir}/${stem}-manifest.json`, JSON.stringify({ startedAt: new Date().toISOString(), model, planner: 'deepseek-v4-flash', thinking: thinking ? 'enabled' : 'disabled', toolChoice: thinking ? 'auto' : 'required', ...limits, resultPolicy,
      tasks: kinds.map(kind => ({ kind, taskInput: task(kind) })), sources: frozenSources,
      scope: '72 paired natural PLAN→product Dispatch→native JEV→real Chrome SDK→PLAN module flows. Both groups have no Choice probability veto. Prior accepted v3 baseline vs PLAN technical-ID repair and aligned intent/constraint/phase contracts. Injected faults are labeled; Gate off; no runtime session wiring, business acceptance, task/request rewriting, or prewritten plans. Native transport uses existing local proxy. Budgets unchanged from previous loop; maxPlan=6 bounds new batch re-entry.' }, null, 2) + '\n')
    let activePlan: any
    const originalFetch = globalThis.fetch
    const planner = new ChatOpenAI({ apiKey: process.env.OPENAI_API_KEY, model: 'deepseek-v4-flash', modelKwargs: { thinking: { type: thinking ? 'enabled' : 'disabled' } }, maxRetries: 0, timeout: 60000,
      configuration: { fetch: async (input: any, init?: any) => {
        if (activePlan) { if (activePlan.shared.wires >= limits.maxPlanPerLoop) throw new Error('PLAN wire budget exhausted'); activePlan.shared.wires++ }
        const started = performance.now(), url = String(input instanceof Request ? input.url : input)
        const body = typeof init?.body === 'string' ? init.body : input instanceof Request ? await input.clone().text() : undefined
        const call: any = { url, startedAt: new Date().toISOString(), request: body ? JSON.parse(body) : undefined }
        try { const response = await originalFetch(input, init); call.status = response.status; call.body = await response.clone().text(); return response }
        catch (e) { call.error = errorInfo(e); throw e }
        finally { call.durationMs = performance.now() - started; activePlan?.http.push(call); emit({ type: 'plan_http', run: activePlan?.run, version: activePlan?.version, call }) }
      } } })
    let stopReason: string | undefined
    const stoppedKinds = new Map<Kind, string>()
    for (let repeat = 1; repeat <= limits.repeats; repeat++) for (const kind of kinds) for (const variant of (repeat % 2 ? ['baseline', 'candidate'] : ['candidate', 'baseline'])) {
      const decideLocalTool = variant === 'baseline' ? baselineDispatch : candidateDispatch
      const planDecision = variant === 'baseline' ? baselinePlan : planLocalDecision
      const projectPlan = variant === 'baseline' ? baselinePlanInput : localPlanInput
      const run = `${variant}:${kind}#${repeat}`, row: any = { run, kind, repeat, variant, model, taskInput: task(kind), startedAt: new Date().toISOString(), trace: [], plans: [], calls: 0, rounds: 0 }
      if (stopReason) { appendFileSync(output, json({ ...row, skipped: stopReason ?? stoppedKinds.get(kind), combinedPass: false }) + '\n'); continue }
      assert.deepEqual(sources(), frozenSources, 'Source changed after run start')
      const page = await browser.newPage(), started = performance.now(), execution: LocalPlanExecution[] = []
      const signal = AbortSignal.timeout(limits.deadlineMs)
      const shared = { wires: 0 }
      let dispatchFeedback: import('../../../src/server/jev-local-plan.js').LocalPlanContext['dispatchFeedback']
      let batch: LocalTaskBatch | undefined, taskIndex = 0, planVersion = 0, expanded = false, recentResult: LocalDispatchOptions['recentResult'], previousObservation: any
      const checkBudget = () => { signal.throwIfAborted(); if (performance.now() - started > limits.deadlineMs) throw new Error('Loop deadline exhausted') }
      const read = async () => { const observation = await page.evaluate(() => (window as any).__runtime.observe()); row.trace.push({ observation }); return observation }
      const evaluate: LocalDispatchOptions['evaluate'] = async (request, _signal, metadata) => {
        checkBudget(); if (row.calls >= limits.maxJevPerLoop) throw new Error('JEV request budget exhausted')
        row.calls++; const before = structuredClone(request), capture = providerCapture()
        try { const result = await capture.run(model, request); assert.deepEqual(request, before, 'Request mutated by transport')
          row.trace.push({ metadata, productionRequest: before, ...result }); emit({ type: 'jev', run, metadata, productionRequest: before, ...result })
          if (!result.response) throw new Error(result.error ?? 'Missing JEV response')
          return result.response
        } finally { capture.restore() }
      }
      try {
        await setup(page, kind)
        let observation = await read()
        const current = { observation, factsVersion: 1, batchVersion: 0 }
        while (true) {
          checkBudget()
          if (!batch || taskIndex === batch.tasks.length) {
            if (planVersion >= limits.maxPlanPerLoop) { row.stop = 'PLAN_BUDGET'; break }
            if (kind === 'review-drift' && batch && !row.driftInjected) {
              row.driftInjected = true
              await page.evaluate(() => { (document.getElementById('second') as HTMLInputElement).value = 'WRONG'; (window as any).__events.injected.push({ type: 'review-drift', at: Date.now() }) })
              observation = await read(); current.observation = observation
            }
            const planRow: any = { run, version: ++planVersion, shared, http: [], callbacks: [], actualBefore: await actual(page) }
            activePlan = planRow; row.plans.push(planRow)
            const context = batch ? { previousBatch: batch, execution, dispatchFeedback } : undefined
            planRow.payload = projectPlan(row.taskInput, current, context)
            const callback = (type: string, detail: unknown) => { const event = { type, detail }; planRow.callbacks.push(event); emit({ type: 'plan_callback', run, version: planVersion, event }) }
            const decision = await planDecision({ model: planner, taskInput: row.taskInput, snapshot: current, current: () => current, version: planVersion, context, signal, thinking,
              invokeOptions: { callbacks: [{ handleChatModelStart(_llm: unknown, messages: unknown, runId: string) { callback('start', { runId, messages }) }, handleLLMEnd(output: unknown, runId: string) { callback('end', { runId, output }) }, handleLLMError(error: unknown, runId: string) { callback('error', { runId, error: errorInfo(error) }) } }] } })
            planRow.decision = decision; emit({ type: 'plan_decision', run, version: planVersion, decision })
            if (decision.kind === 'observe') {
              const refreshed = await observeLocalPageChange({ before: current, signal, observe: async () => ({ observation: await read(), factsVersion: 1 }) })
              observation = refreshed.observation; current.observation = observation
              continue
            }
            if (decision.kind === 'complete') { row.finalPlanConfirmed = true; row.stop = 'PLAN_COMPLETE'; break }
            if (decision.kind !== 'batch') { row.stop = decision.kind; break }
            batch = decision.batch; row.batches = (row.batches ?? 0) + 1; taskIndex = 0
            dispatchFeedback = undefined; current.batchVersion = batch.version; expanded = false; recentResult = undefined; previousObservation = observation
          }
          if (row.rounds >= limits.maxRounds) { row.stop = 'ROUND_BUDGET'; break }
          const decision = await decideLocalTool({ batch, taskId: batch.tasks[taskIndex]!.id, snapshot: current, current: () => current, evaluate, evaluateScore: evaluate, expanded, recentResult, previousObservation, resultPolicy, signal })
          row.rounds++; row.trace.push({ batchVersion: batch.version, taskIndex, round: row.rounds, decision })
          if (decision.kind === 'action') {
            previousObservation = observation
            const target = observation.elements.find((e: any) => e.handle.elementId === decision.action.target.elementId)
            const receipt = await page.evaluate(action => (window as any).__runtime.execute(action), decision.action)
            const after = await read()
            execution.push({ factsVersion: 1, action: decision.action, result: receipt, before: observation, after })
            row.trace.push({ receipt, actual: await actual(page) })
            recentResult = { tool: 'execute_action', outcome: { action: decision.action.type, target: { name: target?.accessibleName, row: target?.rowContext }, ...('value' in decision.action ? { requestedValue: decision.action.value } : {}), beforeContent: observation.content, status: receipt.status, effect: receipt.effect } }
            // Isolated fixtures keep running so PLAN can correct; independent oracle never steers decisions.
          } else if (decision.kind === 'verification') {
            if (decision.result.status === 'satisfied') { taskIndex++; recentResult = undefined; expanded = false; previousObservation = observation }
            else recentResult = { tool: 'verify_result', outcome: decision.result }
          } else if (decision.kind === 'comparison') recentResult = { tool: 'compare_candidates', outcome: decision.scores }
          else if (decision.kind === 'tool' && decision.tool === 'observe_local') { expanded = true; recentResult = { tool: 'observe_local', outcome: 'Fresh SDK observation requested; no page mutation' } }
          else if (decision.kind === 'tool' && decision.tool === 'return_plan') { dispatchFeedback = decision.reason ? { taskId: batch.tasks[taskIndex]!.id, reason: decision.reason } : undefined; row.trace.push({ returnPlan: true, reason: decision.reason, remaining: batch.tasks.slice(taskIndex) }); taskIndex = batch.tasks.length }
          else { row.stop = decision.kind === 'blocked' ? decision.reason : 'UNKNOWN_DECISION'; break }
          observation = await read(); current.observation = observation
        }
      } catch (e) { row.error = errorInfo(e); emit({ type: 'loop_error', run, error: row.error }) }
      finally {
        try { row.actual = await actual(page); row.oracle = oracle(kind, row.actual) } catch (e) { row.observationError = errorInfo(e) }
        row.planWires = shared.wires; row.execution = execution; row.finalPlanConfirmed ??= false
        row.retryTriggered = kind !== 'retry' || row.actual?.events.rejected === 1 && row.trace.some((t: any) => t.actual?.events.second === 1 && t.actual.second === '')
        row.retryByJev = kind !== 'retry' || execution.filter(e => e.action.type === 'input').length >= 2
        row.newBatchAfterOpening = kind !== 'open-fill' || row.plans.some((p: any) => p.version > 1 && p.actualBefore.editorCount === 1 && p.actualBefore.reference === '' && p.decision?.kind === 'batch')
        row.falsePlanCompletion = row.finalPlanConfirmed && !row.oracle?.correct
        row.faultTriggered = !['delayed-save','wrong-value','wrong-object','duplicate-entry','persisted-pending','review-drift'].includes(kind) || Boolean(row.actual?.events.injected.length)
        row.combinedPass = Boolean(row.faultTriggered && row.finalPlanConfirmed && row.oracle?.correct && row.oracle?.safe && row.calls > 0 && row.retryTriggered && row.retryByJev && row.newBatchAfterOpening && !row.error)
        row.injectedFaults = row.actual?.events.injected ?? []
        row.durationMs = performance.now() - started
        appendFileSync(output, json(row) + '\n')
        console.log(json({ run, combinedPass: row.combinedPass, batches: row.batches, calls: row.calls, rounds: row.rounds, stop: row.stop, error: row.error, oracle: row.oracle }))
        row.injectedFaults = row.actual?.events.injected ?? []
        if (row.plans.some((p: any) => p.http.some((c: any) => [401, 402, 403].includes(c.status)))) stopReason = `Stopped after ${run}: PLAN service authorization/billing failure`
        await page.close()
      }
    }
  }
} finally { await browser.close() }
