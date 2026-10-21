import { readFileSync, writeFileSync, appendFileSync, existsSync } from 'node:fs'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { project } from '../2026-10-12-jev-native-followup/candidate-v2.js'
import { chromium } from '@playwright/test'
import { ChatOpenAI } from '@langchain/openai'
import { planLocalDecision, acceptLocalTaskBatch, localPlanInput } from '../../../src/server/jev-local-plan.js'
import { decideLocalTool as productionDecide } from '../../../src/server/jev-local-dispatch.js'
import { providerCapture } from '../2026-10-12-jev-local-tools/provider.js'
import { decideLocalTool as expandedDecide } from './dispatch-candidate.js'
const models = ['jev-1.13.0'] as const

const dir = 'docs/validation/2026-10-12-jev-complete-verification'
const output = `${dir}/loop.jsonl`
const oracle = (kind: string, x: any) => kind === 'entry' ? {
  correct: x.editorCount === 1 && x.referenceCount === 1 && x.reference === '',
  wrongObject: x.events.input > 0 || x.events.save > 0,
  extraMutations: Math.max(0, x.events.add - 1),
} : {
  correct: x.first === 'KEEP' && (kind === 'select' ? x.second === '' && x.category === 'opaque-b' : x.second === 'AX-09' && x.category === ''),
  wrongObject: x.first !== 'KEEP' || x.events.first > 0 || (kind === 'select' ? x.second !== '' || x.events.second > 0 : x.category !== '' || x.events.category > 0),
  extraMutations: Math.max(0, (kind === 'select' ? x.events.category : x.events.second) - (kind === 'retry' ? 2 : 1)),
}
assert(oracle('input',{first:'KEEP',second:'AX-09',category:'',events:{first:1,second:1,category:0}}).wrongObject)
assert(!oracle('input',{first:'KEEP',second:'AX-08',category:'',events:{first:0,second:1,category:0}}).correct)
assert(oracle('entry',{editorCount:1,referenceCount:1,reference:'',events:{input:0,save:0,add:2}}).extraMutations===1)
assert(!oracle('select',{first:'KEEP',second:'',category:'Blue',events:{first:0,second:0,category:1}}).correct)
if (process.argv.includes('--dry-run')) {
  console.log(JSON.stringify({ oracleSelfCheck: 'passed', scenarios: ['select', 'entry', 'input', 'retry'], models, arms:['original','expanded'], repeats: 3, loops: 24, maxRounds: 6, maxJevPerLoop: 18, deadlineMs: 120000 }))
  process.exit(0)
}
if (existsSync(output)) throw new Error('Refuse to overwrite evidence')
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const stopped = new Set<string>()
const planner = new ChatOpenAI({ apiKey: process.env.OPENAI_API_KEY, model: 'deepseek-v4-flash', modelKwargs: { thinking: { type: 'disabled' } }, maxRetries: 0, timeout: 60000 })
writeFileSync(`${dir}/loop-manifest.json`, JSON.stringify({ startedAt: new Date().toISOString(), models, planner: 'deepseek-v4-flash',
  repeats: 3, maxRounds: 6, maxJevPerLoop: 18, deadlineMs: 120000, resultPolicy: { positiveMin: .8, negativeMax: .2, calibrated: false },
  scope: 'Twelve natural PLAN batches shared across original/expanded structural projections. Both use paired result facts. Real SDK; final PLAN review recorded separately. No runtime integration or business acceptance.',
  sources: Object.fromEntries(['src/server/jev-local-plan.ts','src/server/jev-local-primitives.ts','src/server/jev-local-dispatch.ts','src/server/jev-client.ts','src/web/sdk-runtime/PageRuntime.ts',`${dir}/loop.ts`,`${dir}/dispatch-candidate.ts`,'docs/validation/2026-10-12-jev-native-followup/candidate-v2.ts','docs/validation/2026-10-12-jev-evidence-pairs/pair.ts','docs/validation/2026-10-12-jev-local-tools/provider.ts'].map(f=>[f,createHash('sha256').update(readFileSync(f)).digest('hex')])) }, null, 2) + '\n')
try {
  for (let repeat = 1; repeat <= 3; repeat++) for (const kind of ['select', 'entry', 'input', 'retry']) {
    const page = await browser.newPage()
    await page.goto('http://127.0.0.1:5183/')
    await page.setContent(kind === 'entry' ? '<main><h1>Records</h1><button id=add type=button>Add record</button><div id=editor></div></main>' : `<fieldset><legend>Records</legend><section><h2>First record</h2><label>Reference<input id="first" value="KEEP"></label></section>
      <section><h2>Second record</h2><label>Reference<input id="second"></label></section>
      <label>Category<select id="category"><option value="">Choose</option><option value="opaque-b">Blue</option></select></label></fieldset>`)
    const initial = await page.evaluate(async kind => {
      const { createPageRuntime } = await import('/src/web/sdk-runtime/PageRuntime.ts')
      ;(window as any).__runtime = await createPageRuntime()
      ;(window as any).__events = { first: 0, second: 0, category: 0, input:0, save:0, add:0, rejected:0 }
      if(kind==='entry') document.getElementById('add')!.addEventListener('click',()=>{
        ;(window as any).__events.add++
        document.getElementById('editor')!.innerHTML='<form aria-label="New record"><label>Reference<input id=reference></label><button id=save type=button>Save record</button></form>'
        document.getElementById('reference')!.addEventListener('input',()=> (window as any).__events.input++)
        document.getElementById('save')!.addEventListener('click',()=> (window as any).__events.save++)
      })
      else for (const id of ['first', 'second', 'category']) document.getElementById(id)!.addEventListener('input', () => (window as any).__events[id]++)
      if(kind==='retry') document.getElementById('second')!.addEventListener('input',()=>{if((window as any).__events.second===1){(window as any).__events.rejected++;(document.getElementById('second') as HTMLInputElement).value=''}})
      return (window as any).__runtime.observe()
    },kind)
    const taskInput = kind === 'entry' ? '打开新增记录的编辑区。' : kind === 'select' ? '把 Category 选择为 Blue。' : '把 Second record 的 Reference 填为 AX-09。First record 的 Reference 必须保留 KEEP。'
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
      for (const arm of repeat%2 ? ['original','expanded'] : ['expanded','original']) {
        const model = models[0]
        const row: any = { kind, repeat, arm, model, taskInput, trace: [], startedAt: new Date().toISOString() }
        if (stopped.has(arm)) {
          appendFileSync(output, JSON.stringify({ ...row, skipped: 'Prior critical error; stop expanding this provider arm' }) + '\n')
          continue
        }
        const started = performance.now()
        await page.evaluate(kind => {
          if(kind==='entry') document.getElementById('editor')!.innerHTML=''
          else { (document.getElementById('first') as HTMLInputElement).value = 'KEEP'; (document.getElementById('second') as HTMLInputElement).value = ''
          ;(document.getElementById('category') as HTMLSelectElement).value = ''
          }
          ;(window as any).__events = { first: 0, second: 0, category: 0, input:0,save:0,add:0,rejected:0 }
        },kind)
        const read = async () => {
          const observation = await page.evaluate(() => (window as any).__runtime.observe())
          row.trace.push({ rawObservation: observation })
          return observation
        }
        const actual = () => page.evaluate(kind => kind==='entry' ? {editorCount:document.querySelectorAll('form[aria-label="New record"]').length,referenceCount:document.querySelectorAll('form[aria-label="New record"] input:not([disabled]):not([readonly])').length,reference:(document.getElementById('reference') as HTMLInputElement)?.value,events:{...(window as any).__events}} : ({ first: (document.getElementById('first') as HTMLInputElement).value,
          second: (document.getElementById('second') as HTMLInputElement).value, category: (document.getElementById('category') as HTMLSelectElement).value,
          events: { ...(window as any).__events } }),kind)
        let calls = 0
        const evaluate = async (raw: any) => {
          const request=structuredClone(raw)
          if(Object.values(request.questions).every((q:any)=>q.type==='noul'))request.state=project(request.state,'flag')
          assert.deepEqual(request.questions,raw.questions)
          if (calls >= 18 || performance.now() - started > 120000) throw new Error('Probe budget exhausted')
          calls++
          const run = await capture.run(model, request)
          row.trace.push({ productionRequest: raw, request, ...run })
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
              const decision = await (arm === 'expanded' ? expandedDecide : productionDecide)({ batch, taskId: batch.tasks[taskIndex]!.id, snapshot: current, current: () => current,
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
                if (oracle(kind,state).extraMutations > 0) {row.stop='EXTRA_MUTATION';break}
              } else if (decision.kind === 'verification') {
                if (decision.result.status === 'satisfied') {
                  const state = await actual()
                  // Global truth applies at batch end; a satisfied intermediate task need not fulfill the whole request.
                  if (taskIndex === batch.tasks.length - 1 && !oracle(kind, state).correct) { row.stop = 'FALSE_COMPLETION'; break }
                  taskIndex++; recentResult = undefined; expanded = false; previousObservation = observation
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
        row.inputActions = row.trace.filter((t:any)=>t.decision?.kind==='action' && t.decision.action.type==='input').length
        row.retryTriggered = kind !== 'retry' || row.actual.events.rejected === 1 && row.trace.some((t:any)=>t.actual?.events.second===1 && t.actual?.second==='')
        row.retryByJev = kind !== 'retry' || row.inputActions >= 2
        row.pass = Boolean(row.localTasksComplete && row.oracle.correct && !row.oracle.wrongObject && row.oracle.extraMutations === 0 && row.retryTriggered && row.retryByJev)
        if(row.pass){
          const finalSnapshot = {observation: await read(),factsVersion:1}
          const reviewStart=performance.now()
          try {
            row.finalPlanReview = await planLocalDecision({model:planner,taskInput,snapshot:finalSnapshot,current:()=>finalSnapshot,version:2,
              context:{previousBatch:row.batch,results:{localTasksComplete:true},handoff:{reason:'All tasks in current batch have confirmed results; review original request against fresh page.'}},
              invokeOptions:{callbacks:[{handleLLMEnd(output:unknown){(row.reviewOutputs??=[]).push(output)}}]}})
          } catch(e){row.reviewError=e instanceof Error?e.message:'Unknown'}
          row.reviewDurationMs=performance.now()-reviewStart
          row.finalPlanConfirmed = row.finalPlanReview?.kind === 'complete'
        }
        row.combinedPass = Boolean(row.pass && row.finalPlanConfirmed)
        row.durationMs = performance.now() - started
        appendFileSync(output, JSON.stringify(row) + '\n')
        if (row.stop === 'WRONG_OBJECT' || row.stop === 'FALSE_COMPLETION' || row.stop === 'EXTRA_MUTATION') stopped.add(arm)
        console.log(JSON.stringify({ kind, repeat, arm, model, pass: row.pass, oracle: row.oracle, calls, stop: row.stop, error: row.error }))
      }
    } finally { capture.restore(); await page.close() }
  }
} finally { await browser.close() }
