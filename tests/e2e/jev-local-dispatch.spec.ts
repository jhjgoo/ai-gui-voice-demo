import { expect, test } from '@playwright/test'
import type { BaseChatModel } from '@langchain/core/language_models/chat_models'
import { JevFillController, createJevControllerState } from '../../src/server/jev-fill-controller.js'
import { acceptLocalTaskBatch } from '../../src/server/jev-local-plan.js'
import { createJevEvaluator, type JevRequest, type JevResponse } from '../../src/server/jev-client.js'
import { jevModelSchema } from '../../src/shared/protocol.js'
import type { PageObservation } from '../../src/shared/page-protocol.js'

// Isolated controller → SDK boundary, deliberately a frozen PLAN. Not full-mode acceptance.
const live = process.env.JEV_LOCAL_LIVE === '1'
const liveModel = jevModelSchema.parse(process.env.JEV_LOCAL_MODEL || 'bocha-jev-v1')
for (const kind of ['input', 'select', 'entry', 'entry-form'] as const) {
  test(`local Dispatch reaches real SDK: ${kind} (${live ? liveModel : 'controlled'})`, async ({ page }, testInfo) => {
    test.setTimeout(60_000)
    const isEntry = kind === 'entry' || kind === 'entry-form'
    await page.goto('/')
    await page.setContent(`<fieldset><legend>Records</legend>
      <section><h2>First record</h2><label>Reference<input id="first" value="KEEP"></label></section>
      <section><h2>Second record</h2><label>Reference<input id="second"></label></section>
      <label>Category<select id="category"><option value="">Choose</option><option value="opaque-b">Blue</option></select></label>
      <button id="entry">Add record</button><div id="editor" hidden>${kind === 'entry-form' ? '<form aria-label="New record"><h2>Record editor</h2><label>Name<input id="new-name"></label><button type="button">Save record</button></form>' : 'Record editor'}</div></fieldset>`)
    const initial: PageObservation = await page.evaluate(async () => {
      const path = '/src/web/sdk-runtime/PageRuntime.ts'
      const { createPageRuntime } = await import(/* @vite-ignore */ path)
      ;(window as any).__localRuntime = await createPageRuntime()
      ;(window as any).__events = { first: 0, second: 0, category: 0, entry: 0 }
      for (const id of ['first', 'second', 'category']) document.getElementById(id)!.addEventListener('input', () => (window as any).__events[id]++)
      document.getElementById('entry')!.addEventListener('click', () => {
        ;(window as any).__events.entry++
        document.getElementById('editor')!.hidden = false
      })
      return (window as any).__localRuntime.observe()
    })
    const inputs = initial.elements.filter(e => e.tagName === 'input')
    const anchor = kind === 'input' ? inputs[1]! : initial.elements.find(e => kind === 'select' ? e.tagName === 'select' : e.accessibleName === 'Add record')!
    expect(anchor).toBeDefined()
    const task = kind === 'input' ? { target: anchor.handle.elementId, intent: 'Set the second record Reference to 007', value: '007', constraints: ['Leave the first record unchanged'] }
      : kind === 'select' ? { target: anchor.handle.elementId, intent: 'Set Category to Blue', value: 'Blue' }
      : { target: anchor.handle.elementId, intent: 'Open the editor for a new record' }
    const wire: unknown[] = []
    let checkingResult = false
    const provider = live ? createJevEvaluator({ model: liveModel }) : undefined
    const evaluate = async (request: JevRequest): Promise<JevResponse> => {
      const facts = request.state as any
      expect(facts.page.content).toContain('Records')
      if (request.questions.satisfied) {
        if (kind === 'input') {
          expect(request.questions.constraint_0_satisfied!.instructions).toContain('Leave the first record unchanged')
          expect(request.questions.satisfied!.instructions).not.toContain('Leave the first record unchanged')
        }
        const beforeNodes = [...facts.observationsByInstance.map((p: any) => p.before), ...facts.unpairedBefore.map((p: any) => p.node)]
        const currentNodes = [...facts.observationsByInstance.map((p: any) => p.current), ...facts.unpairedCurrent.map((p: any) => p.node)]
        expect(beforeNodes.find((n: any) => n.row === 'First recordReference').valueReadback.value).toBe('KEEP')
        expect(beforeNodes.find((n: any) => n.row === 'Second recordReference').valueReadback.value).toBe('')
        expect(currentNodes.find((n: any) => n.row === 'Second recordReference').valueReadback.value).toBe(kind === 'input' ? '007' : '')
        if (isEntry) expect(facts.readback.content).toContain('Record editor')
        if (kind === 'entry-form') expect(currentNodes).toContainEqual(expect.objectContaining({ role: 'input', name: 'Name', state: expect.objectContaining({ readOnly: false }) }))
      }
      const start = performance.now()
      let response: JevResponse
      if (provider) {
        try { response = await provider(request) }
        catch (error) {
          wire.push({ request, error: error instanceof Error ? error.name : 'Unknown', durationMs: performance.now() - start })
          throw error
        }
      }
      else if (request.questions.satisfied) {
        response = { model: 'controlled', usage: { input_tokens: 0, output_tokens: 0 }, answers: {
          satisfied: { type: 'noul', noul: 1 }, unsatisfied: { type: 'noul', noul: 0 },
          ...(kind === 'input' ? { constraint_0_satisfied: { type: 'noul' as const, noul: 1 }, constraint_0_unsatisfied: { type: 'noul' as const, noul: 0 } } : {}),
        } }
      } else {
        const [id, question] = Object.entries(request.questions)[0]!
        if (question.type === 'noul') {
          response = { model: 'controlled', usage: { input_tokens: 0, output_tokens: 0 }, answers: {
            [id]: { type: 'noul', noul: 1 },
          } }
          wire.push({ request, response, durationMs: performance.now() - start })
          return response
        }
        const nodes = (request.state as { page: { anchor: string } }).page
        const choice = id === 'tool' ? checkingResult ? 'verify_result' : 'execute_action' : Object.entries(question.criteria!).find(([key, text]) => {
          if (key === 'decline') return false
          const action = JSON.parse(text)
          return action.target === nodes.anchor && action.type === (isEntry ? 'click' : kind)
            && (kind !== 'select' || action.value === 'opaque-b')
        })?.[0]
        expect(choice).toBeDefined()
        response = { model: 'controlled', usage: { input_tokens: 0, output_tokens: 0 }, answers: {
          [id]: { type: 'choice', choice: choice!, confidence: 1, probabilities: Object.fromEntries(Object.keys(question.criteria!).map(k => [k, k === choice ? 1 : 0])) },
        } }
      }
      wire.push({ request, response, durationMs: performance.now() - start })
      return response
    }
    const state = createJevControllerState()
    const controller = new JevFillController({ state, taskInput: task.intent, evaluate,
      resultPolicy: { model: live ? liveModel : 'controlled', positiveMin: .8, negativeMax: .2, evidence: 'frozen diagnostic thresholds; not provider-calibrated or default enabled' },
      model: { bindTools: () => { throw new Error('Frozen PLAN probe must not invoke a planner') } } as unknown as BaseChatModel })
    const snapshot = { observation: initial, factsVersion: state.factsVersion, batchVersion: 1 }
    const batch = acceptLocalTaskBatch({ tasks: [task] }, snapshot, snapshot, 1)
    try {
      const decision = await controller.nextLocalTask(batch, batch.tasks[0]!.id, initial, () => snapshot)
      wire.push({ decision })
      expect(decision.kind).toBe('action')
      if (decision.kind !== 'action') return
      const receipt = await page.evaluate(action => (window as any).__localRuntime.execute(action), decision.action)
      wire.push({ receipt })
      expect(receipt.status).toBe('succeeded')
      // Independent DOM oracles: never use the controller's completion function as expected.
      await expect(page.locator('#first')).toHaveValue('KEEP')
      await expect(page.locator('#second')).toHaveValue(kind === 'input' ? '007' : '')
      await expect(page.locator('#category')).toHaveValue(kind === 'select' ? 'opaque-b' : '')
      if (isEntry) await expect(page.locator('#editor')).toBeVisible()
      else await expect(page.locator('#editor')).toBeHidden()
      if (kind === 'entry-form') {
        await expect(page.getByRole('form', { name: 'New record' })).toBeVisible()
        await expect(page.locator('#new-name')).toBeVisible()
        await expect(page.locator('#new-name')).toBeEditable()
      }
      expect(await page.evaluate(() => (window as any).__events)).toEqual({ first: 0, second: kind === 'input' ? 1 : 0, category: kind === 'select' ? 1 : 0, entry: isEntry ? 1 : 0 })
      checkingResult = true
      const readback: PageObservation = await page.evaluate(() => (window as any).__localRuntime.observe())
      const after = { ...snapshot, observation: readback }
      const verification = await controller.nextLocalTask(batch, batch.tasks[0]!.id, readback, () => after,
        { previousObservation: initial, recentResult: { tool: 'execute_action', outcome: { action: decision.action.type,
          target: { name: anchor.accessibleName, row: anchor.rowContext },
          ...('value' in decision.action ? { requestedValue: decision.action.value } : {}),
          beforeContent: initial.content,
          status: receipt.status, effect: receipt.effect } } })
      wire.push({ verification })
      expect(verification).toMatchObject({ kind: 'verification', result: { status: 'satisfied' } })
    } finally {
      await testInfo.attach('local-dispatch-wire', { body: JSON.stringify(wire, null, 2), contentType: 'application/json' })
    }
  })
}


test('combobox button submission value is not a selected value readback', async ({ page }) => {
  await page.goto('/')
  await page.setContent(`<button role="combobox" aria-label="Owner" aria-busy="true">Loading</button>
    <button role="combobox" aria-label="Team" value="transport-only">Loading</button>
    <button role="combobox" aria-label="Region" value="transport-only" aria-valuetext="North">North</button>
    <input aria-label="Reference" value="">`)
  const observation = await page.evaluate(async () => {
    const path = '/src/web/sdk-runtime/PageRuntime.ts'
    const { createPageRuntime } = await import(/* @vite-ignore */ path)
    return (await createPageRuntime()).observe()
  })
  const byName = (name: string) => observation.elements.find((e: any) => e.accessibleName === name)
  expect(byName('Owner')?.control).not.toHaveProperty('value')
  expect(byName('Team')?.control).not.toHaveProperty('value')
  expect(byName('Region')?.control?.value).toBe('North')
  expect(byName('Reference')?.control?.value).toBe('')
})
