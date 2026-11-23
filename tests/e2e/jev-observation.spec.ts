import { expect, test } from '@playwright/test'
import { buildJevContext, jevIdentity } from '../../src/server/jev-context.js'
import { autonomyScenarios, evaluateScenarioState } from '../fixtures/jev-autonomy-scenarios.js'
import { AgentCore, type RuntimeTask } from '../../src/server/agent.js'
import type { JevRequest, JevResponse } from '../../src/server/jev-client.js'
import type { PageActionResult, PageObservation } from '../../src/shared/page-protocol.js'
import { FakeToolCallingModel } from 'langchain'

for (const mode of ['agent', 'jev'] as const) {
for (const lowAgain of [false, true]) {
  test(`Gate uses real SDK fresh handles after controlled low confidence (${mode}, authorization=${lowAgain})`, async ({ page }) => {
    await page.goto('/')
    await page.setContent('<label>Reference<input aria-label="Reference"></label>')
    const initial: PageObservation = await page.evaluate(async () => {
      const path = '/src/web/sdk-runtime/PageRuntime.ts'
      const { createPageRuntime } = await import(/* @vite-ignore */ path)
      ;(window as any).__gateRuntime = await createPageRuntime()
      ;(window as any).__inputEvents = 0
      document.querySelector('input')!.addEventListener('input', () => (window as any).__inputEvents++)
      return (window as any).__gateRuntime.observe()
    })
    let calls = 0, resultChecks = 0
    const observations: PageObservation[] = [initial]
    const results: PageActionResult[] = []
    const questions: unknown[] = []
    const failures: unknown[] = []
    const localPlan = { tasks: [{ target: initial.elements.find(element => element.tagName === 'input')!.handle.elementId,
      intent: 'Set Reference to ABC', value: 'ABC', constraints: [] }] }
    const core = new AgentCore({ toolTimeoutMs: 5_000,
      model: mode === 'jev' ? new FakeToolCallingModel({ toolCalls: [
        [{ id: 'plan', name: 'fill_plan', args: localPlan }],
        [{ id: 'review', name: 'fill_plan', args: localPlan }],
        [{ id: 'finish', name: 'finish_task', args: { kind: 'ready_for_submit', message: 'Reference is ABC' } }],
      ] })
        : { bindTools: () => ({ invoke: async () => ({ tool_calls: [{ name: 'finish_task', id: 'done',
        args: { kind: 'ready_for_submit', message: 'done' } }] }) }) } as never,
      jevEvaluate: async (request: JevRequest): Promise<JevResponse> => {
        if (!request.questions.repeat_judgment && !request.questions.risk_judgment) {
          const state = request.state as any
          return { model: 'jev-1.13.0', usage: { input_tokens: 0, output_tokens: 0 },
            answers: Object.fromEntries(Object.entries(request.questions).map(([id, question]) => {
              if (question.type === 'noul') {
                if (id === 'satisfied') {
                  resultChecks++
                  const nodes = [...(state.observationsByInstance ?? []).map((pair: any) => pair.current),
                    ...(state.unpairedCurrent ?? []).map((entry: any) => entry.node)]
                  const reference = nodes.find((node: any) => node.name === 'Reference')
                  expect(reference?.valueReadback).toMatchObject({ status: 'observed', value: 'ABC' })
                }
                return [id, { type: 'noul', noul: id.endsWith('unsatisfied') ? .01 : .99 }]
              }
              const reference = state.page.nodes.find((node: any) => node.name === 'Reference')
              const choice = id === 'tool' ? 'execute_action' : Object.entries(question.criteria!).find(([key, text]) => {
                if (key === 'decline') return false
                const action = JSON.parse(text)
                return action.type === 'input' && action.target === reference.id && action.value === 'ABC'
              })?.[0]
              expect(choice).toBeDefined()
              return [id, { type: 'choice', choice: choice!, confidence: 1,
                probabilities: Object.fromEntries(Object.keys(question.criteria!).map(key => [key, key === choice ? 1 : 0])) }]
            })) }
        }
        const low = ++calls === 1 || lowAgain
        return { model: 'controlled-gate', usage: { input_tokens: 0, output_tokens: 0 },
          answers: Object.fromEntries(Object.entries(request.questions).map(([id, question]) => {
            const choice = id === 'repeat_judgment' ? 'needed' : 'ordinary'
            return [id, { type: 'choice', choice, confidence: low ? .5 : 1,
              probabilities: Object.fromEntries(Object.keys(question.criteria!).map(key =>
                [key, key === choice ? (low ? .51 : 1) : (low ? .245 : 0)])) }]
          })) }
      } })
    let task!: RuntimeTask
    const context = core.createRun(`gate-sdk-${mode}-${lowAgain}`, event => {
      if (event.type !== 'tool.request') return
      const message = event.message
      void (async () => {
        const gateway = (task.recovery ?? task.context).gateway
        if (message.type === 'page.observe.request') {
          const observation = await page.evaluate(() => (window as any).__gateRuntime.observe())
          observations.push(observation)
          gateway.resolve({ protocolVersion: 1, sessionId: message.sessionId, requestId: message.requestId,
            type: 'page.observe.result', payload: { result: { status: 'succeeded', observation } } })
        } else if (message.type === 'page.execute.request') {
          const result = await page.evaluate(action => (window as any).__gateRuntime.execute(action), message.payload.action)
          results.push(result)
          gateway.resolve({ protocolVersion: 1, sessionId: message.sessionId, requestId: message.requestId,
            type: 'page.execute.result', payload: { result } })
        } else throw new Error(`Unexpected SDK request: ${message.type}`)
      })().catch(error => failures.push(error))
    }, { mode, model: 'deepseek-v4-pro', thinking: false, gateEnabled: true, ...(mode === 'jev' ? { jevModel: 'jev-1.13.0' as const } : {}) }, 'Fill Reference with ABC',
    undefined, undefined, undefined, undefined, question => { questions.push(question); return true })
    task = { taskId: context.taskId!, context }
    context.latestObservation = initial
    const target = initial.elements.find(element => element.tagName === 'input')!.handle
    if (mode === 'jev') await core.run(context)
    else await core.runScripted(context, async port => { await port.execute({ type: 'input', target, value: 'ABC',
      expectedEffect: { kind: 'value', target, equals: 'ABC' } }) })
    expect(calls).toBe(2)
    expect(observations[1]!.elements.find(element => element.tagName === 'input')!.handle.elementId).not.toBe(target.elementId)
    if (lowAgain) {
      expect(results).toHaveLength(0)
      expect(questions).toHaveLength(1)
      await expect(page.getByRole('textbox')).toHaveValue('')
      const authorizationId = context.pendingAuthorization!.questionId
      await core.resumeRuntimeTask(task, { offer: () => true, sendTool: () => true, sendStatus: () => true,
        sendActivity: () => true, pause: () => {}, resume: () => { throw new Error('Amendment must not authorize') } },
        undefined, undefined, 'Continue with a different value')
      expect(task.context.pendingAuthorization?.questionId).toBe(authorizationId)
      expect(results).toHaveLength(0)
      await core.resumeRuntimeTask(task, { offer: () => true, sendTool: () => true, sendStatus: () => true,
        sendActivity: () => true, pause: () => {}, resume: () => {} }, undefined, {
        questionId: context.pendingAuthorization!.questionId, value: '确认执行一次', source: 'option', optionId: 'authorize',
      })
    }
    expect(failures).toEqual([])
    expect(results).toHaveLength(1)
    expect(results[0]).toMatchObject({ status: 'succeeded', dispatch: 'sent', effect: mode === 'jev' ? 'not-applicable' : 'satisfied' })
    await expect(page.getByRole('textbox')).toHaveValue('ABC')
    expect(await page.evaluate(() => (window as any).__inputEvents)).toBe(1)
    expect(calls).toBe(2)
    if (mode === 'jev') {
      expect(resultChecks).toBe(1)
      expect(task.context.outcome).toBe('ready_for_submit')
      expect(task.context.executionSnapshot?.llmPlanCalls).toBe(3)
      const execution = task.context.localJevState!.execution
      expect(execution).toHaveLength(lowAgain ? 2 : 1)
      if (lowAgain) expect(execution[0]!.result).toMatchObject({ status: 'blocked', dispatch: 'not-sent' })
      const sent = execution.filter(entry => 'dispatch' in entry.result && entry.result.dispatch === 'sent')
      expect(sent).toHaveLength(1)
      expect(sent[0]!.action).toMatchObject({ type: 'input', value: 'ABC' })
      expect(sent[0]!.after!.elements.find(element => element.tagName === 'input')?.value).toBe('ABC')
    }
  })
}
}


for (const variant of ['base', 'non-button-menu-item']) {
  test(`JEV offers an unowned menu command after opening the menu: ${variant}`, async ({ page }) => {
    const fixture = autonomyScenarios.find(scenario => scenario.id === 'menu-to-dialog')!
    await page.goto('/')
    await page.setContent(variant === 'base' ? fixture.initialHtml : fixture.variants[0]!.initialHtml!)
    const observation = await page.evaluate(async () => {
      const path = '/src/web/sdk-runtime/PageRuntime.ts'
      const { createPageRuntime } = await import(/* @vite-ignore */ path)
      ;(window as any).__menuRuntime = await createPageRuntime()
      return (window as any).__menuRuntime.observe()
    })
    const { JevFillController, createJevControllerState } = await import('../../src/server/jev-fill-controller.js')
    const state = createJevControllerState()
    state.material = { version: 1, request: fixture.task,
      values: [{ id: 'description', revision: 1, value: '客户拜访', source: 'user-request' }],
      goals: [{ id: 'record', objectRef: '新记录', outcome: '创建说明为客户拜访的记录', dependsOn: [],
        valueRefs: ['description'], fieldIntents: [{ id: 'description', meaning: '说明', valueRef: 'description' }],
        hints: [], completion: 'object_state' }], gaps: [],
      coverage: [{ requirement: fixture.task, goalIds: ['record'], gapIds: [] }] }
    state.taskInput = fixture.task; state.planFactsVersion = state.factsVersion
    let calls = 0
    const requests: any[] = []
    const controller = new JevFillController({ state, taskInput: fixture.task,
      model: {} as import('@langchain/core/language_models/chat_models').BaseChatModel,
      evaluate: async request => {
        calls++
        requests.push(request)
        const candidates = (request.state as { candidates: Record<string, { label: string; action: string }> }).candidates
        const choice = Object.entries(candidates).find(([, c]) => c.label === (calls === 1 ? '添加明细' : '新建记录') && c.action === 'click')?.[0]
        expect(choice).toBeDefined()
        return { model: 'controlled-menu-command', usage: { input_tokens: 0, output_tokens: 0 },
          answers: Object.fromEntries(Object.entries(request.questions).map(([id, q]) => {
            const selected = id.startsWith('feasible_') ? (id.slice(9) === choice ? 'yes' : 'no') : choice!;
            return [id, { type: 'choice' as const, choice: selected, confidence: 1,
              probabilities: Object.fromEntries(Object.keys(q.criteria ?? {}).map(key => [key, key === selected ? 1 : 0])) }];
          })) }
      } })
    const open = await controller.next(observation)
    expect(open.kind).toBe('actions')
    if (open.kind !== 'actions') throw new Error('Menu entry unavailable')
    const opened = await page.evaluate(async action => (window as any).__menuRuntime.execute(action), open.actions[0]!.action)
    expect(opened.status).toBe('succeeded')
    controller.noteActionResult(opened)
    const item = opened.observation.elements.find((element: any) => element.role === 'menuitem')!
    expect(item.accessibleName).toBe('新建记录')
    expect(item.optionFor).toBeUndefined()
    const decision = await controller.next(opened.observation)
    expect(requests[1].state.recentAction).toMatchObject({ actionType: 'click', target: '添加明细',
      resultStatus: 'succeeded', observedState: { expanded: true } })
    expect(requests[1].state.recentAction.newlyObservedAfterAction).toEqual([
      { label: '', role: 'menu' }, { label: '新建记录', role: 'menuitem' },
    ])
    expect(requests[1].state.recentAction.effect).toBeUndefined()
    expect(decision.kind, JSON.stringify(decision)).toBe('actions')
    expect(calls).toBe(2)
    if (decision.kind !== 'actions') throw new Error('Menu command unavailable')
    expect(decision.decisionOrigin).toBe('jev')
    const result = await page.evaluate(async action => (window as any).__menuRuntime.execute(action), decision.actions[0]!.action)
    expect(result.status).toBe('succeeded')
    await expect(page.getByRole('dialog')).toBeVisible()
    expect(await page.evaluate(() => (window as any).fixtureState.savedObject)).toBeNull()
  })
}

for (const summary of ['saved', 'choice', 'split', 'ambiguous', 'editor-visible'] as const) {
test(`JEV checks transitioned object summaries: ${summary}`, async ({ page }) => {
  const fixture = autonomyScenarios.find(scenario => scenario.id === 'two-object-create')!
  await page.goto('/')
  await page.setContent(fixture.initialHtml)
  const { JevFillController, createJevControllerState } = await import('../../src/server/jev-fill-controller.js')
  const { WorkspaceJournal } = await import('../../src/server/workspace-journal.js')
  const initial = await page.evaluate(async () => {
    const path = '/src/web/sdk-runtime/PageRuntime.ts'
    const { createPageRuntime } = await import(/* @vite-ignore */ path)
    ;(window as any).__completionRuntime = await createPageRuntime()
    return (window as any).__completionRuntime.observe()
  })
  const state = createJevControllerState()
  state.material = {
    version: 1, request: fixture.task,
    values: [
      { id: 'n1', revision: 1, value: '高铁票', source: 'user-request' },
      { id: 'a1', revision: 1, value: '553', source: 'user-request' },
      { id: 'n2', revision: 1, value: '工作餐', source: 'user-request' },
      { id: 'a2', revision: 1, value: '480', source: 'user-request' },
    ],
    goals: ['1', '2'].map((id, i) => ({ id, outcome: `创建${i ? '工作餐' : '高铁票'}记录`,
      objectRef: `${i ? '工作餐' : '高铁票'}记录`, dependsOn: [], valueRefs: [`n${id}`, `a${id}`],
      fieldIntents: [{ id: `name${id}`, meaning: '名称', valueRef: `n${id}` }, { id: `amount${id}`, meaning: '金额', valueRef: `a${id}` }],
      hints: [], completion: 'object_state' as const })),
    gaps: [], coverage: [{ requirement: fixture.task, goalIds: ['1', '2'], gapIds: [] }],
  }
  state.taskInput = fixture.task; state.planFactsVersion = state.factsVersion
  const journal = new WorkspaceJournal({ workspaceId: 'completion-test' })
  journal.startRun({ taskId: 'create-records', sessionId: 'run-1' })
  const controller = new JevFillController({ state, taskInput: fixture.task, objectJournal: journal,
    model: {} as import('@langchain/core/language_models/chat_models').BaseChatModel,
    evaluate: async request => {
      const candidates = (request.state as { candidates: Record<string, { action: string; label: string }> }).candidates
      const choice = Object.entries(candidates).find(([, c]) => c.action === 'input')?.[0]
        ?? Object.entries(candidates).find(([, c]) => ['新增记录', '保存记录'].includes(c.label))?.[0] ?? 'none'
      return { model: 'controlled-actions', usage: { input_tokens: 0, output_tokens: 0 },
        answers: Object.fromEntries(Object.entries(request.questions).map(([id, q]) => {
          const answer = q.criteria?.[choice] ? choice : Object.keys(q.criteria ?? {})[0]!
          return [id, { type: 'choice' as const, choice: answer, confidence: 1,
            probabilities: Object.fromEntries(Object.keys(q.criteria ?? {}).map(key => [key, key === answer ? 1 : 0])) }]
        })) }
    },
  })
  let observation = initial
  let decision: Awaited<ReturnType<typeof controller.next>> | undefined
  for (let step = 0; step < 10; step++) {
    journal.recordObservation({ ...observation.page, elementCount: observation.elements.length })
    decision = await controller.next(observation)
    if (decision.kind !== 'actions') break
    const result = await page.evaluate(async action => (window as any).__completionRuntime.execute(action), decision.actions[0]!.action)
    expect(result.status).toBe('succeeded')
    controller.noteActionResult(result)
    observation = await page.evaluate(async () => (window as any).__completionRuntime.observe())
    if (await page.evaluate(() => (window as any).fixtureState.objects.length === 2)) break
  }
  const actual = await page.evaluate(() => (window as any).fixtureState)
  expect(evaluateScenarioState(fixture.expectedState, {}, actual).every(check => check.matched)).toBe(true)
  expect(observation.elements.filter((element: any) => element.tagName === 'li')).toHaveLength(2)
  expect(observation.elements.filter((element: any) => element.tagName === 'li').every((element: any) =>
    element.affordances?.some((a: any) => a.action === 'click' && a.source === 'inferred'))).toBe(true)
  if (summary !== 'saved') observation = await page.evaluate(async variant => {
    const rows = document.querySelectorAll('li')
    if (variant === 'choice') {
      rows[1]!.parentElement!.setAttribute('role', 'listbox')
      rows.forEach(row => row.setAttribute('role', 'option'))
    } else if (variant === 'split') {
      rows[0]!.textContent = '高铁票 553 480'; rows[1]!.textContent = '工作餐'
    } else if (variant === 'ambiguous') {
      rows[1]!.after(rows[1]!.cloneNode(true))
    } else {
      document.getElementById('editor')!.hidden = false
      ;(document.getElementById('object-name') as HTMLInputElement).value = '工作餐'
      ;(document.getElementById('object-amount') as HTMLInputElement).value = '480'
    }
    return (window as any).__completionRuntime.observe()
  }, summary)
  journal.recordObservation({ ...observation.page, elementCount: observation.elements.length })
  decision = await controller.next(observation)
  expect(decision.kind === 'complete', JSON.stringify(decision)).toBe(summary === 'saved')
})
}

test('object oracle accepts actual reverse creation order and rejects incorrect saved values', async ({ page }) => {
  const fixture = autonomyScenarios.find(scenario => scenario.id === 'two-object-create')!
  await page.setContent(fixture.initialHtml)
  for (const object of [...fixture.expectedState.objects!].reverse()) {
    await page.getByRole('button', { name: '新增记录' }).click()
    await page.getByLabel('名称', { exact: true }).fill(object.name!)
    await page.getByLabel('金额', { exact: true }).fill(object.amount!)
    await page.getByRole('button', { name: '保存记录' }).click()
  }
  const actual = await page.evaluate(() => (window as any).fixtureState)
  expect(evaluateScenarioState(fixture.expectedState, {}, actual).every(check => check.matched)).toBe(true)
  const amounts = actual.objects.map((object: { amount: string }) => object.amount).reverse()
  actual.objects.forEach((object: { amount: string }, index: number) => { object.amount = amounts[index] })
  expect(evaluateScenarioState(fixture.expectedState, {}, actual).every(check => check.matched)).toBe(false)
})

test('business names exclude script/style/template text through every label source', async ({ page }) => {
  await page.goto('/')
  const names = await page.evaluate(async () => {
    const path = '/src/web/sdk-runtime/DomObservation.ts'
    const { DomObservation } = await import(/* @vite-ignore */ path) as typeof import('../../src/web/sdk-runtime/DomObservation.js')
    document.body.innerHTML = `
      <button id="self">保存<style>.pollution { color: red }</style><script type="application/json">{"pollution":true}</script><template>pollution</template></button>
      <label for="native">标题<style>.pollution { color: red }</style><script type="application/json">pollution</script></label><input id="native">
      <label for="custom">用途<style>.pollution { color: red }</style></label><div id="custom" role="textbox"></div>
      <span id="hidden-label" hidden>隐藏的合法名称<style>.pollution { color: red }</style><template>pollution</template></span><input id="referenced" aria-labelledby="hidden-label">
      <div id="container" role="group"><input aria-label="金额" value="123"><button>保存</button></div>`
    const observer = new DomObservation(document)
    return Object.fromEntries(['self', 'native', 'custom', 'referenced', 'container'].map(id => [id, observer.accessibleName(document.getElementById(id)!)]))
  })
  expect(names).toEqual({ self: '保存', native: '标题', custom: '用途', referenced: '隐藏的合法名称', container: undefined })
})

test('large CSS does not inflate actual JEV observation and empty values remain observed', async ({ page }) => {
  await page.goto('/')
  const observations = await page.evaluate(async () => {
    const path = '/src/web/sdk-runtime/PageRuntime.ts'
    const { createPageRuntime } = await import(/* @vite-ignore */ path) as typeof import('../../src/web/sdk-runtime/PageRuntime.js')
    document.body.innerHTML = '<div role="group" onclick="void 0"><style id="noise"></style><input aria-label="标题"><button>保存</button></div>'
    const runtime = await createPageRuntime()
    const before = await runtime.observe()
    document.getElementById('noise')!.textContent = '.pollution { color: red }\n'.repeat(40000)
    return [before, await runtime.observe()]
  })
  const contexts = observations.map(observation => buildJevContext(observation))
  expect(contexts.every(context => context.ok)).toBe(true)
  if (!contexts[0]!.ok || !contexts[1]!.ok) return
  expect(contexts[1]!.inputBytes).toBe(contexts[0]!.inputBytes)
  expect(contexts[1]!.descriptions.find(element => element.label === '标题')).toHaveProperty('value', '')
  expect(observations[1]!.elements.find(element => element.control?.label === '标题')!.control).toHaveProperty('value', '')
})

test('an empty input exposes an observed empty control value', async ({ page }) => {
  await page.goto('/')
  const observation = await page.evaluate(async () => {
    const path = '/src/web/sdk-runtime/PageRuntime.ts'
    const { createPageRuntime } = await import(/* @vite-ignore */ path) as typeof import('../../src/web/sdk-runtime/PageRuntime.js')
    document.body.innerHTML = '<input aria-label="标题">'
    return (await createPageRuntime()).observe()
  })
  expect(observation.elements.find(element => element.control?.label === '标题')!.control).toHaveProperty('value', '')
})

test('empty readonly comboboxes never adopt form headings or sibling labels as their value', async ({ page }) => {
  await page.goto('/')
  const observation = await page.evaluate(async () => {
    const path = '/src/web/sdk-runtime/PageRuntime.ts'
    const { createPageRuntime } = await import(/* @vite-ignore */ path) as typeof import('../../src/web/sdk-runtime/PageRuntime.js')
    document.body.innerHTML = '<form><h1>差旅申请（隔离测试）</h1><label for="company">承担法人</label><input id="company" readonly role="combobox"><label for="department">归属部门</label><input id="department" readonly role="combobox"><input aria-label="Declared value" readonly role="combobox" aria-valuetext="明确选择"></form>'
    return (await createPageRuntime()).observe()
  })
  for (const label of ['承担法人', '归属部门']) expect(observation.elements.find(element => element.control?.label === label)).toMatchObject({ value: '', control: { value: '' } })
  expect(observation.elements.find(element => element.control?.label === 'Declared value')).toMatchObject({ value: '明确选择', control: { value: '明确选择' } })
})

test('declared sibling popup ownership is unique and stays inside its document or shadow root', async ({ page }) => {
  await page.goto('/')
  const observation = await page.evaluate(async () => {
    const path = '/src/web/sdk-runtime/PageRuntime.ts'
    const { createPageRuntime } = await import(/* @vite-ignore */ path) as typeof import('../../src/web/sdk-runtime/PageRuntime.js')
    document.body.innerHTML = '<input aria-label="Main owner" readonly role="combobox" aria-controls="popup"><div id="popup" role="listbox"><div role="option">Main choice</div></div><input aria-label="Duplicate one" role="combobox" aria-controls="ambiguous"><input aria-label="Duplicate two" role="combobox" aria-controls="ambiguous"><div id="ambiguous" role="listbox"><div role="option">Ambiguous choice</div></div><div id="shadow-host"></div>'
    document.getElementById('shadow-host')!.attachShadow({ mode: 'open' }).innerHTML = '<input aria-label="Shadow owner" readonly role="combobox" aria-controls="popup"><div id="popup" role="listbox"><div role="option">Shadow choice</div></div>'
    return (await createPageRuntime()).observe()
  })
  const find = (name: string) => observation.elements.find(element => element.accessibleName === name)!
  expect(find('Main choice').optionFor).toBe(find('Main owner').control!.id)
  expect(find('Shadow choice').optionFor).toBe(find('Shadow owner').control!.id)
  expect(find('Shadow choice').optionFor).not.toBe(find('Main choice').optionFor)
  expect(find('Ambiguous choice').optionFor).toBeUndefined()
})

test('active controls do not claim choices across competing visible ARIA surface groups', async ({ page }) => {
  await page.goto('/')
  const choices = await page.evaluate(async () => {
    const path = '/src/web/sdk-runtime/PageRuntime.ts'
    const { createPageRuntime } = await import(/* @vite-ignore */ path) as typeof import('../../src/web/sdk-runtime/PageRuntime.js')
    document.body.innerHTML = [
      '<input aria-label="Generic hierarchy" readonly role="combobox" aria-expanded="false" onclick="this.setAttribute(\'aria-expanded\',\'true\')">',
      '<div style="position:fixed;left:10px;top:80px"><div role="tree"><div role="treeitem" aria-selected="false">Alpha</div><div role="treeitem" aria-selected="false">Beta</div></div></div>',
      '<div style="position:fixed;left:220px;top:80px"><div role="menu"><div role="menuitemcheckbox" aria-checked="false">Alpha</div><div role="menuitemcheckbox" aria-checked="false">Gamma</div></div></div>',
    ].join('')
    const runtime = await createPageRuntime()
    const before = await runtime.observe()
    const control = before.elements.find(element => element.role === 'combobox')!
    const opened = await runtime.execute({ type: 'click', target: control.handle })
    return opened.observation!.elements.filter(element => ['treeitem', 'menuitemcheckbox'].includes(element.role ?? ''))
      .map(element => ({ name: element.accessibleName, optionFor: element.optionFor }))
  })
  expect(choices).toEqual([
    { name: 'Alpha', optionFor: undefined }, { name: 'Beta', optionFor: undefined },
    { name: 'Alpha', optionFor: undefined }, { name: 'Gamma', optionFor: undefined },
  ])
})

test('an active control does not claim a virtual option from another explicitly owned surface', async ({ page }) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const path = '/src/web/sdk-runtime/PageRuntime.ts'
    const { createPageRuntime } = await import(/* @vite-ignore */ path) as typeof import('../../src/web/sdk-runtime/PageRuntime.js')
    document.body.innerHTML = [
      '<input aria-label="Active owner" readonly role="combobox" aria-controls="semantic-a" aria-expanded="false">',
      '<div id="semantic-a" role="listbox" hidden><div role="option">Shared choice</div></div>',
      '<input aria-label="Foreign owner" readonly role="combobox" aria-controls="surface-b" aria-expanded="true">',
      '<div id="surface-b" role="listbox" style="position:fixed;left:20px;top:80px">',
      '<button>Shared choice</button><button>Foreign only</button></div>',
    ].join('')
    const runtime = await createPageRuntime()
    const before = await runtime.observe()
    const active = before.elements.find(element => element.control?.label === 'Active owner')!
    const opened = await runtime.execute({ type: 'click', target: active.handle })
    const proxy = opened.observation!.elements.find(element => element.accessibleName === 'Shared choice' && element.tagName === 'button')!
    return { role: proxy.role, optionFor: proxy.optionFor, activeOwner: active.control!.id }
  })

  expect(result).toEqual({ role: 'button', optionFor: undefined, activeOwner: expect.any(String) })
})

test('sibling updates preserve bindings but same-named rows, reorder and remount require distinct identities', async ({ page }) => {
  await page.goto('/')
  const snapshots = await page.evaluate(async () => {
    const path = '/src/web/sdk-runtime/PageRuntime.ts'
    const { createPageRuntime } = await import(/* @vite-ignore */ path) as typeof import('../../src/web/sdk-runtime/PageRuntime.js')
    document.body.innerHTML = '<form><input aria-label="标题"><button id="company" type="button">旧公司</button><div id="rows"><div role="row"><input aria-label="金额"></div><div role="row"><input aria-label="金额"></div></div></form>'
    const runtime = await createPageRuntime()
    const initial = await runtime.observe()
    document.getElementById('company')!.textContent = '新公司'
    const sibling = await runtime.observe()
    const rows = document.getElementById('rows')!
    rows.prepend(rows.lastElementChild!)
    const reordered = await runtime.observe()
    rows.firstElementChild!.replaceWith(rows.firstElementChild!.cloneNode(true))
    const remounted = await runtime.observe()
    return { initial, sibling, reordered, remounted }
  })
  const identity = (snapshot: typeof snapshots.initial, label: string) => snapshot.elements.filter(element => element.control?.label === label).map(element => jevIdentity(element, snapshot.elements))
  const initialTitle = snapshots.initial.elements.find(element => element.control?.label === '标题')!
  const nextTitle = snapshots.sibling.elements.find(element => element.control?.label === '标题')!
  expect(initialTitle).toHaveProperty('instanceId')
  expect(nextTitle.instanceId).toBe(initialTitle.instanceId)
  expect(nextTitle.handle.elementId).not.toBe(initialTitle.handle.elementId)
  expect(identity(snapshots.sibling, '标题')).toEqual(identity(snapshots.initial, '标题'))
  const amounts = identity(snapshots.initial, '金额')
  expect(new Set(amounts).size).toBe(2)
  expect(identity(snapshots.reordered, '金额').every(value => !amounts.includes(value))).toBe(true)
  expect(identity(snapshots.remounted, '金额')[0]).not.toBe(identity(snapshots.reordered, '金额')[0])
  expect(snapshots.initial.elements.filter(element => element.role === 'row')).toHaveLength(2)
  expect(snapshots.initial.elements.some(element => element.tagName === 'form')).toBe(true)
})

test('same-named controls inherit distinct local context from repeated unmarked object containers', async ({ page }) => {
  await page.goto('/')
  const observation = await page.evaluate(async () => {
    const path = '/src/web/sdk-runtime/PageRuntime.ts'
    const { createPageRuntime } = await import(/* @vite-ignore */ path) as typeof import('../../src/web/sdk-runtime/PageRuntime.js')
    document.body.innerHTML = `<main>
      <section><span>高铁票</span><label>金额<input id="rail"></label></section>
      <section><span>工作餐</span><label>金额<input id="meal"></label></section>
    </main>`
    return (await createPageRuntime()).observe()
  })

  expect(observation.elements.filter(element => element.control?.label === '金额').map(element => element.rowContext))
    .toEqual(['高铁票金额', '工作餐金额'])
})

for (const cells of ['span', 'gridcell'] as const) test(`reused row business text in ${cells} changes identity without turning row content into its accessible name`, async ({ page }) => {
  await page.goto('/')
  const snapshots = await page.evaluate(async cells => {
    const path = '/src/web/sdk-runtime/PageRuntime.ts'
    const { createPageRuntime } = await import(/* @vite-ignore */ path) as typeof import('../../src/web/sdk-runtime/PageRuntime.js')
    document.body.innerHTML = cells === 'gridcell'
      ? '<form><div role="row"><style>.noise {color:red}</style><div role="gridcell"><span id="journey">上海行程</span></div><div role="gridcell"><input aria-label="金额"></div><div role="gridcell"><input aria-label="备注"></div><div role="gridcell"><button>保存</button></div></div></form>'
      : '<form><div role="row"><style>.noise {color:red}</style><span id="journey">上海行程</span><input aria-label="金额"><input aria-label="备注"><button>保存</button></div></form>'
    const runtime = await createPageRuntime()
    const initial = await runtime.observe()
    document.querySelector<HTMLInputElement>('[aria-label="备注"]')!.value = '已填备注'
    const edited = await runtime.observe()
    document.getElementById('journey')!.textContent = '北京行程'
    return { initial, edited, reused: await runtime.observe() }
  }, cells)
  const identity = (snapshot: typeof snapshots.initial) => jevIdentity(snapshot.elements.find(element => element.control?.label === '金额')!, snapshot.elements)
  expect(identity(snapshots.edited)).toBe(identity(snapshots.initial))
  expect(identity(snapshots.reused)).not.toBe(identity(snapshots.initial))
  const initialRow = snapshots.initial.elements.find(element => element.role === 'row')!
  const reusedRow = snapshots.reused.elements.find(element => element.role === 'row')!
  expect(reusedRow.instanceId).toBe(initialRow.instanceId)
  expect(initialRow).not.toHaveProperty('accessibleName')
  expect(initialRow).toHaveProperty('rowContext', '上海行程')
  expect(reusedRow).toHaveProperty('rowContext', '北京行程')
  const context = buildJevContext(snapshots.reused)
  expect(context.ok && context.nodes.some(node => node.rowContext === '北京行程')).toBe(true)
})

test('CSS-hidden structural regions are not observed as open sections', async ({ page }) => {
  await page.goto('/')
  const observation = await page.evaluate(async () => {
    const path = '/src/web/sdk-runtime/PageRuntime.ts'
    const { createPageRuntime } = await import(/* @vite-ignore */ path) as typeof import('../../src/web/sdk-runtime/PageRuntime.js')
    document.body.innerHTML = '<div role="group" aria-label="Visible"><button>打开明细</button></div><div role="group" aria-label="Hidden display" style="display:none"><button>隐藏按钮</button></div><div style="display:none"><div role="group" aria-label="Hidden ancestor">明细</div></div><div role="group" aria-label="Hidden visibility" style="visibility:hidden">明细</div>'
    return (await createPageRuntime()).observe()
  })
  expect(observation.elements.filter(element => element.role === 'group').map(element => element.accessibleName)).toEqual(['Visible'])
})

test('JEV keeps object progress after real DOM remount and edits only the corrected object', async ({ page }) => {
  await page.goto('/')
  const { JevFillController, createJevControllerState } = await import('../../src/server/jev-fill-controller.js')
  const initial = await page.evaluate(async () => {
    const path = '/src/web/sdk-runtime/PageRuntime.ts'
    const { createPageRuntime } = await import(/* @vite-ignore */ path) as typeof import('../../src/web/sdk-runtime/PageRuntime.js')
    document.body.innerHTML = '<form aria-label="Profiles"><section role="row" aria-label="profile one"><input aria-label="Name" value="Alice"></section><section role="row" aria-label="profile two"><input aria-label="Name" value=""></section></form>'
    const runtime = await createPageRuntime()
    ;(window as any).__jevProgressRuntime = runtime
    return runtime.observe()
  })
  const state = createJevControllerState()
  state.material = {
    version: 1, request: 'Set profile one Name Alice and profile two Name Nora; do not save',
    values: [{ id: 'one-value', revision: 1, value: 'Alice', source: 'user-request' }, { id: 'two-value', revision: 1, value: 'Nora', source: 'user-request' }],
    goals: ['one', 'two'].map(id => ({ id, outcome: `profile ${id} is filled`, objectRef: `profile ${id}`, dependsOn: [],
      valueRefs: [`${id}-value`], fieldIntents: [{ id: `${id}-name`, meaning: 'Name', valueRef: `${id}-value` }], hints: [], completion: 'field_state' as const })),
    gaps: [], coverage: [{ requirement: 'Fill profiles', goalIds: ['one', 'two'], gapIds: [] }],
  }
  state.taskInput = state.material.request; state.planFactsVersion = state.factsVersion
  const controller = new JevFillController({ state, taskInput: state.material.request,
    model: {} as import('@langchain/core/language_models/chat_models').BaseChatModel,
    evaluate: async request => ({ model: 'controlled-object-selection', usage: { input_tokens: 0, output_tokens: 0 },
      answers: Object.fromEntries(Object.entries(request.questions).map(([id, question]) => {
        const choice = Object.entries((request.state as { candidates: Record<string, { ownerContext?: string }> }).candidates)
          .find(([, candidate]) => candidate.ownerContext?.includes('profile two'))?.[0] ?? 'none'
        return [id, { type: 'choice' as const, choice, confidence: 1,
          probabilities: Object.fromEntries(Object.keys(question.criteria ?? {}).map(key => [key, key === choice ? 1 : 0])) }]
      })) }),
  })
  const first = await controller.next(initial)
  expect(first.kind, JSON.stringify({ first, elements: initial.elements })).toBe('actions')
  if (first.kind !== 'actions') throw new Error(JSON.stringify(first))
  const applied = await page.evaluate(async action => (window as any).__jevProgressRuntime.execute(action), first.actions[0]!.action)
  expect(applied.status).toBe('succeeded')
  controller.noteActionResult(applied)
  await expect(page.locator('section[aria-label="profile two"] input')).toHaveValue('Nora')
  const filled = await page.evaluate(async () => (window as any).__jevProgressRuntime.observe())
  expect((await controller.next(filled)).kind).toBe('complete')
  controller.applyPatch({ baseVersion: 1, values: [{ id: 'two-value', revision: 2, value: 'Dana', source: 'user-correction' }], goals: [], gaps: [], resolvedGapIds: [] })
  const remounted = await page.evaluate(async () => {
    const second = document.querySelector('section[aria-label="profile two"]')!
    const copy = second.cloneNode(true)
    second.remove(); document.querySelector('form')!.prepend(copy)
    return (window as any).__jevProgressRuntime.observe()
  })
  const correction = await controller.next(remounted)
  expect(correction.kind).toBe('actions')
  if (correction.kind !== 'actions') throw new Error(JSON.stringify(correction))
  expect(state.completed.has('one')).toBe(true)
  const corrected = await page.evaluate(async action => (window as any).__jevProgressRuntime.execute(action), correction.actions[0]!.action)
  controller.noteActionResult(corrected)
  await expect(page.locator('section[aria-label="profile one"] input')).toHaveValue('Alice')
  await expect(page.locator('section[aria-label="profile two"] input')).toHaveValue('Dana')
  await expect(page.locator('section')).toHaveCount(2)
  expect((await controller.next(await page.evaluate(async () => (window as any).__jevProgressRuntime.observe()))).kind).toBe('complete')
})

for (const layout of ['single-form', 'separate-forms'] as const) test(`same-name fields remain selectable and row context cannot hide a command name: ${layout}`, async ({ page }) => {
  await page.goto('/')
  const { JevFillController, createJevControllerState } = await import('../../src/server/jev-fill-controller.js')
  const initial = await page.evaluate(async layout => {
    const path = '/src/web/sdk-runtime/PageRuntime.ts'
    const { createPageRuntime } = await import(/* @vite-ignore */ path) as typeof import('../../src/web/sdk-runtime/PageRuntime.js')
    document.body.innerHTML = '<form aria-label="Editor"><section role="group" aria-label="Workspace A"><label>Name<input aria-label="Name"></label><button type="button">Save</button></section><section role="group" aria-label="Workspace B"><label>Name<input aria-label="Name"></label><button type="button">Save</button></section></form>'
    if (layout === 'separate-forms') document.body.innerHTML = document.body.innerHTML
      .replace('<form aria-label="Editor"><section role="group" aria-label="Workspace A">', '<form aria-label="Workspace A">')
      .replace('</section><section role="group" aria-label="Workspace B">', '</form><form aria-label="Workspace B">')
      .replace('</section></form>', '</form>')
    ;(window as any).__saves = 0
    document.querySelectorAll('button').forEach(button => button.onclick = () => { (window as any).__saves++ })
    const runtime = await createPageRuntime(); (window as any).__scopeRuntime = runtime
    return runtime.observe()
  }, layout)
  const state = createJevControllerState()
  state.material = {
    version: 1, request: 'Fill Name Nora only in Workspace B; do not save.',
    values: [{ id: 'name', revision: 1, value: 'Nora', source: 'user-request' }],
    goals: [{ id: 'name', outcome: 'Name is Nora', objectRef: 'Name field within Workspace B', dependsOn: [], valueRefs: ['name'],
      fieldIntents: [{ id: 'name', meaning: 'Name', valueRef: 'name' }], hints: [], completion: 'field_state',
      constraints: [{ text: 'Only Workspace B; do not save', source: 'user-request' }] }],
    gaps: [], coverage: [{ requirement: 'Fill Name', goalIds: ['name'], gapIds: [] }],
  }
  state.taskInput = state.material.request; state.planFactsVersion = state.factsVersion
  const requests: JevRequest[] = []
  const controller = new JevFillController({ state, taskInput: state.taskInput, model: {} as never, evaluate: async request => {
    requests.push(request)
    const choice = request.questions.readback_matches_goal ? 'yes'
      : Object.entries((request.state as any).candidates).find(([, c]: any) => c.action === 'input' && c.ownerContext === 'Workspace B')?.[0] ?? 'none'
    return { model: 'controlled-decision', usage: { input_tokens: 0, output_tokens: 0 }, answers: Object.fromEntries(Object.entries(request.questions).map(([id, q]) => {
      const selected = id.startsWith('feasible_') ? (id.slice(9) === choice ? 'yes' : 'no') : choice;
      return [id, { type: 'choice' as const, choice: selected, confidence: 1, probabilities: Object.fromEntries(Object.keys(q.criteria!).map(key => [key, key === selected ? 1 : 0])) }];
    })) }
  } })
  const decision = await controller.next(initial)
  expect(decision.kind).toBe('actions')
  if (decision.kind !== 'actions') throw new Error(JSON.stringify(decision))
  const candidates = Object.values((requests[0]!.state as any).candidates) as any[]
  expect(candidates.filter(c => c.action === 'input').map(c => c.ownerContext)).toEqual(['Workspace A', 'Workspace B'])
  expect(candidates.filter(c => c.action === 'click').every(c => c.label === 'Save')).toBe(true)
  const applied = await page.evaluate(async action => (window as any).__scopeRuntime.execute(action), decision.actions[0]!.action)
  controller.noteActionResult(applied)
  await expect(page.locator('[aria-label="Workspace A"] input')).toHaveValue('')
  await expect(page.locator('[aria-label="Workspace B"] input')).toHaveValue('Nora')
  expect(await page.evaluate(() => (window as any).__saves)).toBe(0)
  expect((await controller.next(await page.evaluate(() => (window as any).__scopeRuntime.observe()))).kind).toBe('complete')
  expect(requests).toHaveLength(2)
})

for (const variant of ['base', 'non-button-menu-item']) {
  test(`menu save fixture exposes its persisted result to SDK readback: ${variant}`, async ({ page }) => {
    const scenario = autonomyScenarios.find(scenario => scenario.id === 'menu-to-dialog')!
    const html = variant === 'base' ? scenario.initialHtml : scenario.variants.find(item => item.id === variant)!.initialHtml!
    await page.goto('/')
    await page.setContent(html)
    await page.evaluate(async () => {
      const path = '/src/web/sdk-runtime/PageRuntime.ts'
      const { createPageRuntime } = await import(/* @vite-ignore */ path)
      ;(window as any).__menuReadbackRuntime = await createPageRuntime()
    })
    const initial = await page.evaluate(() => (window as any).__menuReadbackRuntime.observe())
    expect(initial.content).not.toContain('客户拜访')
    await page.getByRole('button', { name: '添加明细' }).click()
    await page.getByRole('menuitem', { name: '新建记录' }).click()
    await page.getByLabel('说明').fill('客户拜访')
    await page.getByRole('button', { name: '保存', exact: true }).click()
    expect(await page.evaluate(() => (window as any).fixtureState.savedObject)).toEqual({ description: '客户拜访' })
    const saved = await page.evaluate(() => (window as any).__menuReadbackRuntime.observe())
    expect(saved.content).toContain('客户拜访')
    expect(saved.elements.some((element: any) => element.role === 'dialog')).toBe(false)
    const record = saved.elements.find((element: any) => element.role === 'listitem')
    expect(record).toMatchObject({ accessibleName: '说明：客户拜访' })
    expect(saved.elements.find((element: any) => element.handle.elementId === record.parentHandle?.elementId))
      .toMatchObject({ role: 'list', accessibleName: '已保存记录' })
  })
}

for (const tag of ['aria', 'ul', 'ol']) {
  test(`SDK preserves static list object boundaries without inventing actions: ${tag}`, async ({ page }) => {
    const list = (name: string, attributes = '') => tag === 'aria'
      ? `<div role="list" aria-label="${name}" ${attributes}><div role="listitem">Reference: ABC</div></div>`
      : `<${tag} aria-label="${name}" ${attributes}><li>Reference: ABC</li></${tag}>`
    await page.goto('/')
    await page.setContent(list('Workspace A') + list('Workspace B') + list('Hidden', 'hidden') + list('Inert', 'inert')
      + `<div data-maycur-ai-runtime>${list('Runtime')}</div>`)
    const observation: PageObservation = await page.evaluate(async () => {
      const path = '/src/web/sdk-runtime/PageRuntime.ts'
      const { createPageRuntime } = await import(/* @vite-ignore */ path)
      return (await createPageRuntime()).observe()
    })
    const records = observation.elements.filter(element => element.role === 'listitem' || element.tagName === 'li')
    expect(records).toHaveLength(2)
    expect(records.map(record => observation.elements.find(element => element.handle.elementId === record.parentHandle?.elementId)?.accessibleName))
      .toEqual(['Workspace A', 'Workspace B'])
    expect(records.every(record => record.accessibleName === 'Reference: ABC' && record.availableActions?.length === 0)).toBe(true)
    expect(observation.elements.some(element => ['Hidden', 'Inert', 'Runtime'].includes(element.accessibleName ?? ''))).toBe(false)
  })
}

test('SDK retains text and declared click affordance of an interactive list item', async ({ page }) => {
  await page.goto('/')
  await page.setContent('<div role="list" aria-label="Records"><div role="listitem" onclick="this.textContent=\'Opened\'">Record ABC</div></div>')
  const before: PageObservation = await page.evaluate(async () => {
    const path = '/src/web/sdk-runtime/PageRuntime.ts'
    const { createPageRuntime } = await import(/* @vite-ignore */ path)
    ;(window as any).__listRuntime = await createPageRuntime()
    return (window as any).__listRuntime.observe()
  })
  const item = before.elements.find(element => element.role === 'listitem')!
  expect(item.accessibleName).toBe('Record ABC')
  expect(item.availableActions).toContain('click')
  const result = await page.evaluate(target => (window as any).__listRuntime.execute({ type: 'click', target }), item.handle)
  expect(result.status).toBe('succeeded')
  await expect(page.getByRole('listitem')).toHaveText('Opened')
})

for (const delay of ['base', 'delayed-results', 'selection-rejected', 'collapsed-results', 'page-gap', 'global-page-gap'] as const) {
  test(`editable search selects an entity after query readback (${delay})`, async ({ page }) => {
    const fixture = autonomyScenarios.find(scenario => scenario.id === 'async-search')!
    await page.goto('/')
    await page.setContent(delay === 'delayed-results' ? fixture.variants[0]!.initialHtml! : fixture.initialHtml)
    const observe = () => page.evaluate(() => (window as any).__searchRuntime.observe())
    await page.evaluate(async () => {
      const path = '/src/web/sdk-runtime/PageRuntime.ts'
      const { createPageRuntime } = await import(/* @vite-ignore */ path)
      ;(window as any).__searchRuntime = await createPageRuntime()
    })
    const { JevFillController, createJevControllerState } = await import('../../src/server/jev-fill-controller.js')
    const state = createJevControllerState()
    state.material = { version: 1, request: fixture.task,
      values: [{ id: 'supplier', revision: 1, value: '上海示例供应商', source: 'user-request' }],
      goals: [{ id: 'supplier', objectRef: '供应商', outcome: fixture.task, dependsOn: [], valueRefs: ['supplier'],
        completion: 'field_state', hints: [], fieldIntents: [{ id: 'supplier', meaning: '供应商', valueRef: 'supplier' }] }],
      gaps: [], coverage: [{ requirement: fixture.task, goalIds: ['supplier'], gapIds: [] }] }
    if (delay === 'page-gap' || delay === 'global-page-gap') {
      state.material.gaps.push({ id: 'page-gap', goalIds: delay === 'page-gap' ? ['supplier'] : [],
        kind: 'page_evidence', detail: 'Observe and confirm the matching option' })
      state.material.coverage[0]!.gapIds.push('page-gap')
    }
    state.taskInput = fixture.task; state.planFactsVersion = state.factsVersion
    const controller = new JevFillController({ state, taskInput: fixture.task, model: {} as never,
      evaluate: async request => {
        const candidates = (request.state as { candidates: Record<string, { action: string; role?: string }> }).candidates
        const choice = Object.entries(candidates).find(([, c]) => c.action === 'input' || c.role === 'option')?.[0]
        expect(choice, JSON.stringify(candidates)).toBeDefined()
        return { model: 'controlled-search', usage: { input_tokens: 0, output_tokens: 0 },
          answers: Object.fromEntries(Object.entries(request.questions).map(([id, q]) => {
            const selected = id.startsWith('feasible_') ? (id.slice(9) === choice ? 'yes' : 'no') : choice!;
            return [id, { type: 'choice' as const, choice: selected, confidence: 1,
              probabilities: Object.fromEntries(Object.keys(q.criteria ?? {}).map(key => [key, key === selected ? 1 : 0])) }];
          })) }
      } })
    const initial = await observe()
    const field = initial.elements.find((e: any) => e.role === 'combobox')!
    expect(field.availableActions).toContain('input')
    const query = await controller.next(initial)
    expect(query.kind, JSON.stringify(query)).toBe('actions')
    if (query.kind !== 'actions') throw new Error('Search input unavailable')
    expect(query.actions[0]!.action.type).toBe('input')
    const typed = await page.evaluate(async action => (window as any).__searchRuntime.execute(action), query.actions[0]!.action)
    expect(typed.status).toBe('succeeded')
    controller.noteActionResult(typed)
    await expect(page.locator('#supplier')).toHaveValue('上海示例供应商')
    expect(await page.evaluate(() => (window as any).fixtureState.selectedEntities.supplier)).toBeNull()
    await expect(page.getByRole('option')).toBeVisible()
    if (delay === 'collapsed-results') {
      await page.evaluate(() => {
        const field = document.querySelector('[role=combobox]')!
        const list = document.querySelector('[role=listbox]') as HTMLElement
        list.hidden = true; field.setAttribute('aria-expanded', 'false')
        ;(field as HTMLElement).onclick = () => { list.hidden = false; field.setAttribute('aria-expanded', 'true') }
      })
      const reopen = await controller.next(await observe())
      expect(reopen.kind, JSON.stringify(reopen)).toBe('actions')
      if (reopen.kind !== 'actions') throw new Error('Pending choice cannot reopen')
      const reopened = await page.evaluate(async action => (window as any).__searchRuntime.execute(action), reopen.actions[0]!.action)
      controller.noteActionResult(reopened)
    }
    const selection = await controller.next(await observe())
    expect(selection.kind, JSON.stringify(selection)).toBe('actions')
    if (selection.kind !== 'actions') throw new Error('Query text was treated as entity completion')
    expect(selection.actions[0]!.action.type).toBe('click')
    if (delay === 'selection-rejected') await page.getByRole('option').evaluate(element => { (element as HTMLElement).onclick = () => {} })
    const selected = await page.evaluate(async action => (window as any).__searchRuntime.execute(action), selection.actions[0]!.action)
    expect(selected.status).toBe('succeeded')
    controller.noteActionResult(selected)
    if (delay === 'selection-rejected') {
      expect(await page.evaluate(() => (window as any).fixtureState.selectedEntities.supplier)).toBeNull()
      expect((await controller.next(await observe())).kind).not.toBe('complete')
      return
    }
    expect(await page.evaluate(() => (window as any).fixtureState.selectedEntities.supplier), JSON.stringify({ selection, selected })).toBe('supplier-shanghai-example')
    expect(await controller.next(await observe())).toMatchObject({ kind: 'complete' })
  })
}

for (const mode of ['agent', 'jev'] as const) {
  test(`paused overlay sends an explicit amendment without a question id (${mode})`, async ({ page }) => {
    await page.goto('/')
    await page.evaluate(async mode => {
      const path = '/src/web/sdk-runtime/CollaborationOverlay.ts'
      const { CollaborationOverlay } = await import(/* @vite-ignore */ path)
      const host = document.createElement('div'); document.body.append(host)
      const overlay = new CollaborationOverlay(host.attachShadow({ mode: 'open' }), () => {}, { taskInput: 'Fill a record' })
      overlay.setRunControls({ pause: () => {}, cancel: () => {}, resume: (amendment: string) => { (window as any).__receivedAmendment = amendment } })
      ;(window as any).__amendmentOverlay = overlay
      overlay.open()
    }, mode)
    await page.getByRole('combobox', { name: '执行模式', exact: true }).selectOption(mode)
    await page.getByRole('button', { name: '开始执行', exact: true }).click()
    await page.evaluate(() => (window as any).__amendmentOverlay.setTaskState('paused'))
    const editor = page.getByRole('textbox', { name: '补充或修改当前任务' })
    await editor.fill('Change the second amount to 25')
    await page.evaluate(() => (window as any).__amendmentOverlay.appendActivity('已暂停'))
    await expect(editor).toHaveValue('Change the second amount to 25')
    await page.getByRole('button', { name: '继续协作', exact: true }).click()
    expect(await page.evaluate(() => (window as any).__receivedAmendment)).toBe('Change the second amount to 25')
  })
}
