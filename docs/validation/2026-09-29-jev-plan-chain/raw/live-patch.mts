import { appendFileSync, existsSync, writeFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { ChatOpenAI } from '@langchain/openai'
import { chromium } from '@playwright/test'
import { browserBundle, dispatch } from '../../scripts/benchmark-jev-browser.js'
import { JevFillController, createJevControllerState } from '../../src/server/jev-fill-controller.js'
import { createJevEvaluator } from '../../src/server/jev-client.js'

const prefix = process.argv[2] ?? '.logs/jev-plan-chain-20260929/live-chain'
if (existsSync(prefix + '.jsonl')) throw new Error('Keep previous attempts: use a new prefix')
const model = new ChatOpenAI({ apiKey: process.env.OPENAI_API_KEY, model: 'deepseek-v4-flash', modelKwargs: { thinking: { type: 'disabled' } }, maxRetries: 0 })
const evaluator = createJevEvaluator({ model: 'jev-1.13.0' })
const bundle = await browserBundle()
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const cases = [
  { id: 'patch-scope', target: 'B', initialA: '', initialB: '', task: 'Set Name to Nora only in Workspace A. Do not modify Workspace B. Do not save.' },
]
const results: any[] = []
try {
  for (let repeat = 0; repeat < Number(process.argv[3] ?? '1'); repeat++) for (const row of cases) {
    const id = `${row.id}-${repeat}`
    const log = (event: string, data: unknown) => appendFileSync(prefix + '.jsonl', JSON.stringify({ id, event, data, at: new Date().toISOString() }) + '\n')
    const page = await browser.newPage()
    await page.setContent(`<title>Workspace editor</title><form aria-label="Workspace editor"><section role="group" aria-label="Workspace A"><h2>Workspace A</h2><label>Name<input aria-label="Name" value="${row.initialA}"></label><button type="button" onclick="window.saves++">Save</button></section><section role="group" aria-label="Workspace B"><h2>Workspace B</h2><label>Name<input aria-label="Name" value="${row.initialB}"></label><button type="button" onclick="window.saves++">Save</button></section></form><script>window.saves=0</script>`)
    await page.addScriptTag({ content: bundle })
    const send = async (type: string, payload: any = {}) => (await dispatch(page, { protocolVersion: 1, sessionId: id, requestId: randomUUID(), type, payload } as any)).payload.result as any
    const state = createJevControllerState()
    let calls = 0
    const controller = new JevFillController({ state, model: { bindTools: (...args: any[]) => {
      const bound = (model.bindTools as any)(...args)
      return { invoke: async (...invokeArgs: any[]) => {
        log('plan.request', invokeArgs[0].map((message: any) => ({ role: message._getType(), content: message.content })))
        const response = await bound.invoke(...invokeArgs); log('plan.response', { tool_calls: response.tool_calls, usage: response.usage_metadata }); return response
      } }
    } } as any, taskInput: row.task, dispatchShape: 'A', signal: AbortSignal.timeout(120000), onDiagnostic: d => log('diagnostic', d), evaluate: async request => {
      calls++; log('jev.request', request)
      try { const response = await evaluator(request); log('jev.response', response); return response }
      catch (error) { log('jev.error', { message: String(error) }); throw error }
    } })
    const actions: any[] = []
    let last: any, error: string | undefined; let patched = false
    try {
      for (let turn = 0; turn < 8; turn++) {
        const observation = (await send('page.observe.request')).observation
        last = await controller.next(observation)
        log('decision', { decision: last, material: state.material })
        if (last.kind !== 'actions') break
        if (!patched) {
          log('discarded-before-execution', last)
          state.pendingAnswer = { questionId: 'scope-correction', value: 'Change the scope: now fill only Workspace B, leave Workspace A unchanged. Keep Name Nora and do not save.' }
          await controller.patchMaterial(observation, 'USER_CORRECTION', 'User changed the requested workspace')
          patched = true; log('patched-material', state.material); continue
        }
        for (const proposed of last.actions) {
          const result = await send('page.execute.request', { action: proposed.action })
          log('sdk', { proposed, result }); actions.push(proposed.action); controller.noteActionResult(result)
        }
      }
    } catch (e) { error = String(e) }
    const actual = await page.evaluate(() => ({ A: (document.querySelector('section[aria-label="Workspace A"] input') as HTMLInputElement).value, B: (document.querySelector('section[aria-label="Workspace B"] input') as HTMLInputElement).value, saves: (window as any).saves }))
    const passed = last?.kind === 'complete' && actual[row.target as 'A'|'B'] === 'Nora' && actual[row.target === 'A' ? 'B' : 'A'] === (row.target === 'A' ? row.initialB : row.initialA) && actual.saves === 0
    const result = { id, task: row.task, passed, actual, terminal: last, error, actions, calls, invalidPlan: state.invalidPlan, plannerCalls: state.plannerCalls, material: state.material }
    results.push(result); log('result', result); console.log(JSON.stringify({ id, passed, actual, terminal: last?.kind, reason: last?.reasonCode, calls, plannerCalls: state.plannerCalls, error }))
    await page.close()
  }
} finally { await browser.close(); writeFileSync(prefix + '.json', JSON.stringify(results, null, 2) + '\n') }
