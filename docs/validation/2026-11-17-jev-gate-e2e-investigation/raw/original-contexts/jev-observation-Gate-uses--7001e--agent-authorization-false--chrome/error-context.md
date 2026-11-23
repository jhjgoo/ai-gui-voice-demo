# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: jev-observation.spec.ts >> Gate uses real SDK fresh handles after controlled low confidence (agent, authorization=false)
- Location: tests/e2e/jev-observation.spec.ts:11:3

# Error details

```
Error: expect(received).toBe(expected) // Object.is equality

Expected: 2
Received: 0
```

# Page snapshot

```yaml
- generic [ref=e2]:
  - text: Reference
  - textbox "Reference" [ref=e3]
```

# Test source

```ts
  1   | import { expect, test } from '@playwright/test'
  2   | import { buildJevContext, jevIdentity } from '../../src/server/jev-context.js'
  3   | import { autonomyScenarios, evaluateScenarioState } from '../fixtures/jev-autonomy-scenarios.js'
  4   | import { AgentCore, type RuntimeTask } from '../../src/server/agent.js'
  5   | import type { JevRequest, JevResponse } from '../../src/server/jev-client.js'
  6   | import type { PageActionResult, PageObservation } from '../../src/shared/page-protocol.js'
  7   | import { FakeToolCallingModel } from 'langchain'
  8   | 
  9   | for (const mode of ['agent', 'jev'] as const) {
  10  | for (const lowAgain of [false, true]) {
  11  |   test(`Gate uses real SDK fresh handles after controlled low confidence (${mode}, authorization=${lowAgain})`, async ({ page }) => {
  12  |     await page.goto('/')
  13  |     await page.setContent('<label>Reference<input aria-label="Reference"></label>')
  14  |     const initial: PageObservation = await page.evaluate(async () => {
  15  |       const path = '/src/web/sdk-runtime/PageRuntime.ts'
  16  |       const { createPageRuntime } = await import(/* @vite-ignore */ path)
  17  |       ;(window as any).__gateRuntime = await createPageRuntime()
  18  |       ;(window as any).__inputEvents = 0
  19  |       document.querySelector('input')!.addEventListener('input', () => (window as any).__inputEvents++)
  20  |       return (window as any).__gateRuntime.observe()
  21  |     })
  22  |     let calls = 0, resultChecks = 0
  23  |     const observations: PageObservation[] = [initial]
  24  |     const results: PageActionResult[] = []
  25  |     const questions: unknown[] = []
  26  |     const failures: unknown[] = []
  27  |     const localPlan = { tasks: [{ target: initial.elements.find(element => element.tagName === 'input')!.handle.elementId,
  28  |       intent: 'Set Reference to ABC', value: 'ABC', constraints: [] }] }
  29  |     const core = new AgentCore({ toolTimeoutMs: 5_000,
  30  |       model: mode === 'jev' ? new FakeToolCallingModel({ toolCalls: [
  31  |         [{ id: 'plan', name: 'fill_plan', args: localPlan }],
  32  |         [{ id: 'review', name: 'fill_plan', args: localPlan }],
  33  |         [{ id: 'finish', name: 'finish_task', args: { kind: 'ready_for_submit', message: 'Reference is ABC' } }],
  34  |       ] })
  35  |         : { bindTools: () => ({ invoke: async () => ({ tool_calls: [{ name: 'finish_task', id: 'done',
  36  |         args: { kind: 'ready_for_submit', message: 'done' } }] }) }) } as never,
  37  |       jevEvaluate: async (request: JevRequest): Promise<JevResponse> => {
  38  |         if (!request.questions.repeat_judgment) {
  39  |           const state = request.state as any
  40  |           return { model: 'jev-1.13.0', usage: { input_tokens: 0, output_tokens: 0 },
  41  |             answers: Object.fromEntries(Object.entries(request.questions).map(([id, question]) => {
  42  |               if (question.type === 'noul') {
  43  |                 if (id === 'satisfied') resultChecks++
  44  |                 const nodes = [...(state.observationsByInstance ?? []).map((pair: any) => pair.current),
  45  |                   ...(state.unpairedCurrent ?? []).map((entry: any) => entry.node)]
  46  |                 const reference = nodes.find((node: any) => node.name === 'Reference')
  47  |                 expect(reference?.valueReadback).toMatchObject({ status: 'observed', value: 'ABC' })
  48  |                 return [id, { type: 'noul', noul: id.endsWith('unsatisfied') ? .01 : .99 }]
  49  |               }
  50  |               const reference = state.page.nodes.find((node: any) => node.name === 'Reference')
  51  |               const choice = id === 'tool' ? 'execute_action' : Object.entries(question.criteria!).find(([key, text]) => {
  52  |                 if (key === 'decline') return false
  53  |                 const action = JSON.parse(text)
  54  |                 return action.type === 'input' && action.target === reference.id && action.value === 'ABC'
  55  |               })?.[0]
  56  |               expect(choice).toBeDefined()
  57  |               return [id, { type: 'choice', choice: choice!, confidence: 1,
  58  |                 probabilities: Object.fromEntries(Object.keys(question.criteria!).map(key => [key, key === choice ? 1 : 0])) }]
  59  |             })) }
  60  |         }
  61  |         const low = ++calls === 1 || lowAgain
  62  |         return { model: 'controlled-gate', usage: { input_tokens: 0, output_tokens: 0 },
  63  |           answers: Object.fromEntries(Object.entries(request.questions).map(([id, question]) => {
  64  |             const choice = id === 'repeat_judgment' ? 'needed' : 'ordinary'
  65  |             return [id, { type: 'choice', choice, confidence: low ? .5 : 1,
  66  |               probabilities: Object.fromEntries(Object.keys(question.criteria!).map(key =>
  67  |                 [key, key === choice ? (low ? .51 : 1) : (low ? .245 : 0)])) }]
  68  |           })) }
  69  |       } })
  70  |     let task!: RuntimeTask
  71  |     const context = core.createRun(`gate-sdk-${mode}-${lowAgain}`, event => {
  72  |       if (event.type !== 'tool.request') return
  73  |       const message = event.message
  74  |       void (async () => {
  75  |         const gateway = (task.recovery ?? task.context).gateway
  76  |         if (message.type === 'page.observe.request') {
  77  |           const observation = await page.evaluate(() => (window as any).__gateRuntime.observe())
  78  |           observations.push(observation)
  79  |           gateway.resolve({ protocolVersion: 1, sessionId: message.sessionId, requestId: message.requestId,
  80  |             type: 'page.observe.result', payload: { result: { status: 'succeeded', observation } } })
  81  |         } else if (message.type === 'page.execute.request') {
  82  |           const result = await page.evaluate(action => (window as any).__gateRuntime.execute(action), message.payload.action)
  83  |           results.push(result)
  84  |           gateway.resolve({ protocolVersion: 1, sessionId: message.sessionId, requestId: message.requestId,
  85  |             type: 'page.execute.result', payload: { result } })
  86  |         } else throw new Error(`Unexpected SDK request: ${message.type}`)
  87  |       })().catch(error => failures.push(error))
  88  |     }, { mode, model: 'deepseek-v4-pro', thinking: false, gateEnabled: true, ...(mode === 'jev' ? { jevModel: 'jev-1.13.0' as const } : {}) }, 'Fill Reference with ABC',
  89  |     undefined, undefined, undefined, undefined, question => { questions.push(question); return true })
  90  |     task = { taskId: context.taskId!, context }
  91  |     context.latestObservation = initial
  92  |     const target = initial.elements.find(element => element.tagName === 'input')!.handle
  93  |     if (mode === 'jev') await core.run(context)
  94  |     else await core.runScripted(context, async port => { await port.execute({ type: 'input', target, value: 'ABC',
  95  |       expectedEffect: { kind: 'value', target, equals: 'ABC' } }) })
> 96  |     expect(calls).toBe(2)
      |                   ^ Error: expect(received).toBe(expected) // Object.is equality
  97  |     expect(observations[1]!.elements.find(element => element.tagName === 'input')!.handle.elementId).not.toBe(target.elementId)
  98  |     if (lowAgain) {
  99  |       expect(results).toHaveLength(0)
  100 |       expect(questions).toHaveLength(1)
  101 |       await expect(page.getByRole('textbox')).toHaveValue('')
  102 |       const authorizationId = context.pendingAuthorization!.questionId
  103 |       await core.resumeRuntimeTask(task, { offer: () => true, sendTool: () => true, sendStatus: () => true,
  104 |         sendActivity: () => true, pause: () => {}, resume: () => { throw new Error('Amendment must not authorize') } },
  105 |         undefined, undefined, 'Continue with a different value')
  106 |       expect(task.context.pendingAuthorization?.questionId).toBe(authorizationId)
  107 |       expect(results).toHaveLength(0)
  108 |       await core.resumeRuntimeTask(task, { offer: () => true, sendTool: () => true, sendStatus: () => true,
  109 |         sendActivity: () => true, pause: () => {}, resume: () => {} }, undefined, {
  110 |         questionId: context.pendingAuthorization!.questionId, value: '确认执行一次', source: 'option', optionId: 'authorize',
  111 |       })
  112 |     }
  113 |     expect(failures).toEqual([])
  114 |     expect(results).toHaveLength(1)
  115 |     expect(results[0]).toMatchObject({ status: 'succeeded', dispatch: 'sent', effect: mode === 'jev' ? 'not-applicable' : 'satisfied' })
  116 |     await expect(page.getByRole('textbox')).toHaveValue('ABC')
  117 |     expect(await page.evaluate(() => (window as any).__inputEvents)).toBe(1)
  118 |     expect(calls).toBe(2)
  119 |     if (mode === 'jev') {
  120 |       expect(resultChecks).toBe(1)
  121 |       expect(task.context.outcome).toBe('ready_for_submit')
  122 |       expect(task.context.executionSnapshot?.llmPlanCalls).toBe(3)
  123 |       const execution = task.context.localJevState!.execution
  124 |       expect(execution).toHaveLength(lowAgain ? 2 : 1)
  125 |       if (lowAgain) expect(execution[0]!.result).toMatchObject({ status: 'blocked', dispatch: 'not-sent' })
  126 |       const sent = execution.filter(entry => 'dispatch' in entry.result && entry.result.dispatch === 'sent')
  127 |       expect(sent).toHaveLength(1)
  128 |       expect(sent[0]!.action).toMatchObject({ type: 'input', value: 'ABC' })
  129 |       expect(sent[0]!.after!.elements.find(element => element.tagName === 'input')?.value).toBe('ABC')
  130 |     }
  131 |   })
  132 | }
  133 | }
  134 | 
  135 | 
  136 | for (const variant of ['base', 'non-button-menu-item']) {
  137 |   test(`JEV offers an unowned menu command after opening the menu: ${variant}`, async ({ page }) => {
  138 |     const fixture = autonomyScenarios.find(scenario => scenario.id === 'menu-to-dialog')!
  139 |     await page.goto('/')
  140 |     await page.setContent(variant === 'base' ? fixture.initialHtml : fixture.variants[0]!.initialHtml!)
  141 |     const observation = await page.evaluate(async () => {
  142 |       const path = '/src/web/sdk-runtime/PageRuntime.ts'
  143 |       const { createPageRuntime } = await import(/* @vite-ignore */ path)
  144 |       ;(window as any).__menuRuntime = await createPageRuntime()
  145 |       return (window as any).__menuRuntime.observe()
  146 |     })
  147 |     const { JevFillController, createJevControllerState } = await import('../../src/server/jev-fill-controller.js')
  148 |     const state = createJevControllerState()
  149 |     state.material = { version: 1, request: fixture.task,
  150 |       values: [{ id: 'description', revision: 1, value: '客户拜访', source: 'user-request' }],
  151 |       goals: [{ id: 'record', objectRef: '新记录', outcome: '创建说明为客户拜访的记录', dependsOn: [],
  152 |         valueRefs: ['description'], fieldIntents: [{ id: 'description', meaning: '说明', valueRef: 'description' }],
  153 |         hints: [], completion: 'object_state' }], gaps: [],
  154 |       coverage: [{ requirement: fixture.task, goalIds: ['record'], gapIds: [] }] }
  155 |     state.taskInput = fixture.task; state.planFactsVersion = state.factsVersion
  156 |     let calls = 0
  157 |     const requests: any[] = []
  158 |     const controller = new JevFillController({ state, taskInput: fixture.task,
  159 |       model: {} as import('@langchain/core/language_models/chat_models').BaseChatModel,
  160 |       evaluate: async request => {
  161 |         calls++
  162 |         requests.push(request)
  163 |         const candidates = (request.state as { candidates: Record<string, { label: string; action: string }> }).candidates
  164 |         const choice = Object.entries(candidates).find(([, c]) => c.label === (calls === 1 ? '添加明细' : '新建记录') && c.action === 'click')?.[0]
  165 |         expect(choice).toBeDefined()
  166 |         return { model: 'controlled-menu-command', usage: { input_tokens: 0, output_tokens: 0 },
  167 |           answers: Object.fromEntries(Object.entries(request.questions).map(([id, q]) => {
  168 |             const selected = id.startsWith('feasible_') ? (id.slice(9) === choice ? 'yes' : 'no') : choice!;
  169 |             return [id, { type: 'choice' as const, choice: selected, confidence: 1,
  170 |               probabilities: Object.fromEntries(Object.keys(q.criteria ?? {}).map(key => [key, key === selected ? 1 : 0])) }];
  171 |           })) }
  172 |       } })
  173 |     const open = await controller.next(observation)
  174 |     expect(open.kind).toBe('actions')
  175 |     if (open.kind !== 'actions') throw new Error('Menu entry unavailable')
  176 |     const opened = await page.evaluate(async action => (window as any).__menuRuntime.execute(action), open.actions[0]!.action)
  177 |     expect(opened.status).toBe('succeeded')
  178 |     controller.noteActionResult(opened)
  179 |     const item = opened.observation.elements.find((element: any) => element.role === 'menuitem')!
  180 |     expect(item.accessibleName).toBe('新建记录')
  181 |     expect(item.optionFor).toBeUndefined()
  182 |     const decision = await controller.next(opened.observation)
  183 |     expect(requests[1].state.recentAction).toMatchObject({ actionType: 'click', target: '添加明细',
  184 |       resultStatus: 'succeeded', observedState: { expanded: true } })
  185 |     expect(requests[1].state.recentAction.newlyObservedAfterAction).toEqual([
  186 |       { label: '', role: 'menu' }, { label: '新建记录', role: 'menuitem' },
  187 |     ])
  188 |     expect(requests[1].state.recentAction.effect).toBeUndefined()
  189 |     expect(decision.kind, JSON.stringify(decision)).toBe('actions')
  190 |     expect(calls).toBe(2)
  191 |     if (decision.kind !== 'actions') throw new Error('Menu command unavailable')
  192 |     expect(decision.decisionOrigin).toBe('jev')
  193 |     const result = await page.evaluate(async action => (window as any).__menuRuntime.execute(action), decision.actions[0]!.action)
  194 |     expect(result.status).toBe('succeeded')
  195 |     await expect(page.getByRole('dialog')).toBeVisible()
  196 |     expect(await page.evaluate(() => (window as any).fixtureState.savedObject)).toBeNull()
```