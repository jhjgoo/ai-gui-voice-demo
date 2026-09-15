# 通用交互兜底与人工接管恢复 Implementation Plan

> 当前全文是 fallback/handoff 历史执行记录；一次 fallback、handoff journal 和恢复协议已进入代码，复选框与当前工作区状态可能不同。请以 [`../CURRENT-BASELINE-2026-09.md`](../CURRENT-BASELINE-2026-09.md) 为准。

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 让页内 IIFE Runtime 在 `click`、`input`、`scroll` 的明确未派发场景中只做一次通用兜底，并在人工接管后以冻结的操作摘要和最新页面观察恢复 Agent 回合。

**Architecture:** 保持当前 `RuntimeClient → WebSocket → AgentCore` 单通道。DOM 执行器在单个原子动作内部选择 primary 或一次 fallback；`PageRuntime` 只负责 settle、验证与可观测结果；AgentCore 只依据新的 observation 重新规划。人工接管摘要随 `task.resume` 一次发送，避免和单独事件竞争排序。

**Tech Stack:** TypeScript、Zod、Vitest、Playwright、页内 DOM/ARIA/MutationObserver/PointerEvent。

---

## 文件结构

| 文件 | 责任 |
| --- | --- |
| `src/shared/page-protocol.ts` | 给页面动作结果增加策略/确认语义，保持 wire schema 是唯一边界。 |
| `src/shared/runtime-protocol.ts` | 定义并校验随 `task.resume` 发送的通用人工 handoff。 |
| `src/web/sdk-runtime/DomActionExecutor.ts` | 仅实现三种原子动作的 primary/fallback 派发，不识别任何框架 class 或业务文字。 |
| `src/web/sdk-runtime/PageRuntime.ts` | 把执行器结果转为稳定的页面结果；400ms 定向 settle；输出 debug trace。 |
| `src/web/sdk-runtime/HumanHandoffJournal.ts` | 有界、去重、脱敏地积累人工操作，并在恢复时冻结摘要。 |
| `src/web/sdk-runtime/RuntimeClient.ts` | 首次接管暂停、后续人工事件入 journal、恢复时携带 frozen handoff。 |
| `src/server/server.ts` | 在状态机中把 `task.resume.handoff` 原子地传给当前任务。 |
| `src/server/agent.ts` | 将 handoff 写入新的 RunContext，先观察，再以“人工事实 + 新页面”运行新的 ReAct 回合。 |
| `tests/runtime-protocol.test.ts` | 锁住版本化 wire schema。 |
| `tests/user-handoff-journal.test.ts` | 锁住 20 条上限、合并、密码脱敏与冻结语义。 |
| `tests/runtime-client.test.ts` | 锁住接管、持续记录和 resume payload。 |
| `tests/agent.test.ts` | 锁住恢复 prompt、旧状态失效与 observation 优先级。 |
| `tests/e2e/page-runtime.spec.ts` | 在真实 DOM 中回归 click/input/scroll fallback、not-observed 与 400ms settle。 |

不修改 `CollaborationOverlay.ts`：它已经会显示 Server 的多行 `activity.append`，并默认滚到最新条目。为 handoff 新增第二套 UI 状态会制造重复状态源；恢复摘要继续作为普通 activity 展示即可。

### Task 1: 固化页面执行策略和人工 handoff 的协议边界

**Files:**

- Modify: `src/shared/page-protocol.ts:190-245`
- Modify: `src/shared/runtime-protocol.ts:70-145`
- Test: `tests/runtime-protocol.test.ts`

- [ ] **Step 1: 写出 wire schema 的失败测试**

```ts
import { expect, it } from 'vitest'
import { runtimeMessageSchema } from '../src/shared/runtime-protocol.js'
import { pageActionResultSchema } from '../src/shared/page-protocol.js'

const fixtureObservation = {
  page: { runtimeId: 'runtime-1', documentId: 'document-1', observationId: 'observation-1', pageRevision: 0, url: 'https://example.test/', title: 'Example' },
  state: 'ready' as const, content: '', elements: [], validationErrors: [],
}

it('accepts one frozen human handoff only on task.resume', () => {
  expect(runtimeMessageSchema.parse({
    protocolVersion: 3, messageId: 'resume-1', type: 'task.resume', sessionId: 'session-1',
    handoff: { entries: [{ eventType: 'change', target: { name: '出发地', role: 'combobox' }, finalState: '已选择 北京' }] },
  })).toMatchObject({ type: 'task.resume', handoff: { entries: [{ target: { role: 'combobox' } }] } })
})

it('rejects an overlong or business-shaped handoff entry', () => {
  expect(() => runtimeMessageSchema.parse({
    protocolVersion: 3, messageId: 'resume-2', type: 'task.resume', sessionId: 'session-1',
    handoff: { entries: Array.from({ length: 21 }, () => ({ eventType: 'input', target: {} })) },
  })).toThrow()
})

it('keeps a dispatched but unconfirmed fallback as a succeeded action', () => {
  expect(pageActionResultSchema.parse({
    status: 'succeeded', message: 'Fallback click was dispatched', dispatch: 'sent', effect: 'not-observed',
    execution: { strategy: 'fallback', attempts: 2 }, evidence: [{ kind: 'event-dispatched' }], observation: fixtureObservation,
  })).toMatchObject({ status: 'succeeded', execution: { strategy: 'fallback', attempts: 2 } })
})
```

- [ ] **Step 2: 运行测试，确认当前实现无法表达这些字段**

Run: `rtk npm test -- tests/runtime-protocol.test.ts`

Expected: FAIL，`task.resume` 不接受 `handoff`，`PageActionResult` 不接受 `execution`。

- [ ] **Step 3: 只增加协议需要的最小类型和 schema**

```ts
// src/shared/page-protocol.ts
export const pageActionExecutionSchema = z.object({
  strategy: z.enum(['primary', 'fallback']),
  attempts: z.number().int().min(1).max(2),
}).strict()
export type PageActionExecution = z.infer<typeof pageActionExecutionSchema>

const knownActionResultFields = {
  message: z.string().min(1),
  evidence: z.array(executionEvidenceSchema),
  observation: pageObservationSchema,
  execution: pageActionExecutionSchema.optional(),
}

// src/shared/runtime-protocol.ts
export const humanHandoffEntrySchema = z.object({
  eventType: z.enum(['pointerdown', 'input', 'change']),
  target: z.object({
    name: z.string().trim().min(1).max(160).optional(),
    role: z.string().trim().min(1).max(80).optional(),
  }).strict(),
  finalState: z.string().trim().min(1).max(160).optional(),
}).strict()
export const humanHandoffSchema = z.object({
  entries: z.array(humanHandoffEntrySchema).max(20),
}).strict()
export type HumanHandoff = z.infer<typeof humanHandoffSchema>

baseMessageSchema.extend({
  type: z.literal('task.resume'),
  sessionId: z.string().min(1),
  handoff: humanHandoffSchema.optional(),
})
```

`PageActionResult` 的 `status: 'succeeded' + dispatch: 'sent' + effect: 'not-observed'` 保持现有语义；不要再引入 `EFFECT_NOT_OBSERVED` failure code，也不要创建业务操作类别。

- [ ] **Step 4: 运行协议测试和类型检查**

Run: `rtk npm test -- tests/runtime-protocol.test.ts && rtk npm run build`

Expected: PASS；构建无 TypeScript 错误。

- [ ] **Step 5: 提交这个独立协议切片**

```bash
git add src/shared/page-protocol.ts src/shared/runtime-protocol.ts tests/runtime-protocol.test.ts
git commit -m "feat: define action fallback and handoff protocol"
```

### Task 2: 为三种原子 DOM 动作加入一次、可解释的通用 fallback

**Files:**

- Modify: `src/web/sdk-runtime/DomActionExecutor.ts:1-312`
- Modify: `src/web/sdk-runtime/PageRuntime.ts:10-175,386-451`
- Test: `tests/e2e/page-runtime.spec.ts`

- [ ] **Step 1: 写真实 DOM 的失败用例**

```ts
test('uses exactly one compatible pointer fallback after click preflight cannot dispatch', async ({ page }) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const trigger = document.createElement('div')
    trigger.setAttribute('role', 'button')
    trigger.setAttribute('aria-label', '打开城市')
    const child = document.createElement('span')
    trigger.append(child)
    const order: string[] = []
    for (const type of ['pointerover', 'pointerenter', 'pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) {
      child.addEventListener(type, () => order.push(type))
    }
    child.addEventListener('click', () => trigger.setAttribute('aria-expanded', 'true'))
    document.body.append(trigger)
    const nativeElementFromPoint = document.elementFromPoint.bind(document)
    let misses = 5
    document.elementFromPoint = ((x, y) => misses-- > 0 ? null : child) as typeof document.elementFromPoint
    const runtime = await createPageRuntime()
    const target = (await runtime.observe()).elements.find((item) => item.accessibleName === '打开城市')!.handle
    const result = await runtime.execute({ type: 'click', target, expectedEffect: { kind: 'state', target, key: 'expanded', equals: true } })
    document.elementFromPoint = nativeElementFromPoint
    return { result, order }
  })
  expect(result.result).toMatchObject({ status: 'succeeded', execution: { strategy: 'fallback', attempts: 2 } })
  expect(result.order).toEqual(['pointerover', 'pointerenter', 'pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click'])
})

test('does not replay an already dispatched action merely because its effect is not observed', async ({ page }) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const button = document.createElement('button')
    button.setAttribute('aria-label', '无可见后置条件')
    let clickCount = 0
    button.addEventListener('click', () => { clickCount += 1 })
    document.body.append(button)
    const runtime = await createPageRuntime()
    const target = (await runtime.observe()).elements.find((item) => item.accessibleName === '无可见后置条件')!.handle
    return { result: await runtime.execute({ type: 'click', target, expectedEffect: { kind: 'state', target, key: 'expanded', equals: true } }), clickCount }
  })
  expect(result).toMatchObject({ clickCount: 1, result: { status: 'succeeded', dispatch: 'sent', effect: 'not-observed', execution: { strategy: 'primary', attempts: 1 } } })
})

test('scroll fallback uses the nearest ancestor with remaining scroll range', async ({ page }) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const outer = document.createElement('div')
    const inner = document.createElement('div')
    const target = document.createElement('div')
    outer.style.cssText = 'height:80px;overflow:auto'
    inner.style.cssText = 'height:40px;overflow:auto'
    target.style.cssText = 'height:200px'
    target.setAttribute('aria-label', '可滚动内容')
    inner.append(target); outer.append(inner); document.body.append(outer)
    Object.defineProperties(inner, { scrollHeight: { value: 200 }, clientHeight: { value: 40 } })
    Object.defineProperties(outer, { scrollHeight: { value: 200 }, clientHeight: { value: 80 } })
    const runtime = await createPageRuntime(document, undefined, undefined, {
      supplement(element) {
        return element === target ? {
          accessibleName: '可滚动内容',
          affordances: [{ action: 'scroll', source: 'declared', evidence: [{ kind: 'aria-widget-role' }] }],
        } : undefined
      },
    })
    const handle = (await runtime.observe()).elements.find((item) => item.accessibleName === '可滚动内容')!.handle
    return { action: await runtime.execute({ type: 'scroll', target: handle, direction: 'down', amount: 24 }), outerTop: outer.scrollTop, innerTop: inner.scrollTop }
  })
  expect(result).toMatchObject({ action: { status: 'succeeded', execution: { strategy: 'fallback', attempts: 2 } }, outerTop: 0 })
  expect(result.innerTop).toBeGreaterThan(0)
})
```

- [ ] **Step 2: 运行新增 E2E 用例，确认 fallback 尚不存在**

Run: `rtk npm run test:e2e -- tests/e2e/page-runtime.spec.ts -g "compatible pointer fallback|does not replay|nearest ancestor"`

Expected: FAIL，现有 click 只派发 `pointerdown/mousedown/pointerup/mouseup/click`，没有 strategy metadata，scroll 不会选择祖先。

- [ ] **Step 3: 在执行器内实现动作级策略，不创建组件 driver**

```ts
type ExecutionStrategy = 'primary' | 'fallback'

private tagged(
  strategy: ExecutionStrategy,
  attempts: 1 | 2,
  result: DomExecutorResult,
): DomExecutorResult {
  return { ...result, execution: { strategy, attempts } }
}

private dispatchCompatibleClick(target: Element, strategy: ExecutionStrategy): DomExecutorResult {
  const view = target.ownerDocument.defaultView
  const mouse = (type: string) => new (view?.MouseEvent ?? MouseEvent)(type, { bubbles: true, cancelable: true, view })
  const pointer = (type: string) => view?.PointerEvent
    ? new view.PointerEvent(type, { bubbles: true, cancelable: true, view }) : mouse(type)
  const sequence = strategy === 'fallback'
    ? [pointer('pointerover'), pointer('pointerenter'), pointer('pointerdown'), mouse('mousedown'), pointer('pointerup'), mouse('mouseup'), mouse('click')]
    : [pointer('pointerdown'), mouse('mousedown'), pointer('pointerup'), mouse('mouseup'), mouse('click')]
  sequence.forEach((event) => target.dispatchEvent(event))
  return this.succeeded([{ kind: 'event-dispatched' }])
}

private nearestScrollableAncestor(element: HTMLElement, direction: Direction): HTMLElement | undefined {
  for (let current = element.parentElement; current; current = current.parentElement) {
    const state = this.observation.scrollStateFor(current)
    if (state && ((direction === 'down' && current.scrollTop < current.scrollHeight - current.clientHeight)
      || (direction === 'up' && current.scrollTop > 0)
      || (direction === 'right' && current.scrollLeft < current.scrollWidth - current.clientWidth)
      || (direction === 'left' && current.scrollLeft > 0))) return current
  }
  return undefined
}
```

Apply it with these exact constraints:

- primary returns immediately after any full event/write dispatch, even if verification is later `not-observed`;
- only a result with `dispatch !== 'sent'` may invoke fallback;
- `click` fallback redoes geometry/hit testing after `scrollIntoView`, then dispatches the seven-event pointer sequence to the deepest compatible element;
- `input` primary uses the native prototype `value` setter, then emits `input/change/blur` exactly once. This is the generic browser-level path that keeps React-style controlled inputs in sync; do not type character-by-character or branch on framework identity;
- `scroll` first tries the observed target, then uses `nearestScrollableAncestor` once; never pick a container by class name;
- neither strategy may inspect class names, framework names, page text, `choices`, or business terms.

Extend `DomExecutorResult` and `ControllerResult` with:

```ts
execution?: { strategy: 'primary' | 'fallback', attempts: 1 | 2 }
```

so `PageRuntime` can return the same fact through `pageActionResultSchema`.

Use this input write sequence so native and React-style controlled inputs receive one framework-neutral write:

```ts
const applyValue = (): boolean => {
  if (this.isContentEditable(element)) {
    element.textContent = value
  } else {
    this.setNativeValue(element as HTMLInputElement | HTMLTextAreaElement, value)
  }
  return this.isContentEditable(element) ? element.textContent === value
    : (element as HTMLInputElement | HTMLTextAreaElement).value === value
}

if (!applyValue()) return this.rejected('Input value was not applied', 'VALUE_NOT_APPLIED')
element.dispatchEvent(new Event('input', { bubbles: true }))
element.dispatchEvent(new Event('change', { bubbles: true }))
element.blur()
return this.tagged('primary', 1, this.succeeded([{ kind: 'event-dispatched' }, { kind: 'value-applied' }]))
```

- [ ] **Step 4: Make post-action settling bounded and keep not-observed successful**

```ts
// src/web/sdk-runtime/PageRuntime.ts
const quietWindowMs = 80
const maxSettleMs = 400
```

Continue observing current `mutationRoots()` and two animation frames. Once an action has caused a mutation, retain a 120ms minimum observation window (still capped at 400ms) so delayed Portal/ShadowRoot/frame rendering is not lost to the 80ms quiet window. Preserve this invariant in `executeCore`:

```ts
if (result.dispatch === 'sent') {
  return this.logExecution(action, {
    status: 'succeeded',
    message: result.message || 'Action completed',
    dispatch: 'sent',
    effect,
    execution: result.execution,
    evidence: result.evidence ?? [{ kind: 'event-dispatched' }],
    observation,
  }, evidence, timing)
}
```

Do not turn `effect === 'not-observed'` into `rejected`, and do not run fallback after it.

- [ ] **Step 5: 输出策略级 Console trace**

```ts
this.logger.debug(`page.execute.strategy.${result.execution?.strategy ?? 'primary'}`, {
  action,
  execution: result.execution,
  dispatch: result.dispatch ?? 'not-sent',
  verification: effect ?? 'not-applicable',
  timing,
})
```

Keep `page.execute.succeeded`/`page.execute.rejected` for backwards-compatible log consumers. Debug remains browser Console-only through the existing `RuntimeLogger` `debug` level.

- [ ] **Step 6: 运行动作回归和完整 SDK 单测**

Run: `rtk npm run test:e2e -- tests/e2e/page-runtime.spec.ts && rtk npm test -- tests/page-runtime.test.ts`

Expected: PASS；已派发但未确认的测试只看到一次 click；fallback 测试恰好看到一次 primary 加一次 fallback，绝不出现第三次。

- [ ] **Step 7: 提交 DOM 执行切片**

```bash
git add src/web/sdk-runtime/DomActionExecutor.ts src/web/sdk-runtime/PageRuntime.ts tests/e2e/page-runtime.spec.ts tests/page-runtime.test.ts
git commit -m "feat: add one-shot generic DOM action fallback"
```

### Task 3: 记录并冻结通用人工 handoff

**Files:**

- Create: `src/web/sdk-runtime/HumanHandoffJournal.ts`
- Modify: `src/web/sdk-runtime/PageRuntime.ts:63-71,235-280,462-470`
- Modify: `src/web/sdk-runtime/RuntimeClient.ts:1-190`
- Test: `tests/user-handoff-journal.test.ts`
- Test: `tests/runtime-client.test.ts:510-670`

- [ ] **Step 1: 写 journal 的失败测试**

```ts
it('merges repeated input events and freezes at most twenty generic summaries', () => {
  const journal = new HumanHandoffJournal((target) => target as HumanHandoffEntry['target'] & { finalState?: string })
  const city = { name: '出发地', role: 'combobox', finalState: '北京' }
  journal.record({ eventType: 'pointerdown', target: city as unknown as EventTarget })
  journal.record({ eventType: 'change', target: city as unknown as EventTarget })
  for (let index = 0; index < 25; index += 1) journal.record({ eventType: 'input', target: { name: `字段 ${index}` } as EventTarget })

  const handoff = journal.freeze()
  expect(handoff.entries).toHaveLength(20)
  expect(handoff.entries.find((entry) => entry.target.name === '出发地')).toMatchObject({ eventType: 'change', finalState: '北京' })
})

it('redacts password values and never stores every keystroke', () => {
  const journal = new HumanHandoffJournal(() => ({ name: '密码', role: 'textbox', finalState: '[redacted]' }))
  for (const key of ['a', 'b', 'c']) journal.record({ eventType: 'input', target: { key } as unknown as EventTarget })
  expect(journal.freeze()).toEqual({ entries: [{ eventType: 'input', target: { name: '密码', role: 'textbox' }, finalState: '[redacted]' }] })
})
```

- [ ] **Step 2: 运行测试，确认 journal 尚不存在**

Run: `rtk npm test -- tests/user-handoff-journal.test.ts`

Expected: FAIL，模块不存在。

- [ ] **Step 3: 实现小而独立的 journal**

```ts
// src/web/sdk-runtime/HumanHandoffJournal.ts
import type { HumanHandoff, HumanHandoffEntry } from '../../shared/runtime-protocol.js'

export class HumanHandoffJournal {
  private readonly records = new Map<string, { eventType: HumanHandoffEntry['eventType'], target: EventTarget }>()

  constructor(private readonly describe: (target: EventTarget) => Omit<HumanHandoffEntry, 'eventType'>) {}

  record(event: { eventType: HumanHandoffEntry['eventType'], target: EventTarget }): void {
    const fact = this.describe(event.target)
    const key = JSON.stringify([fact.target.name ?? '', fact.target.role ?? ''])
    this.records.delete(key)
    this.records.set(key, { eventType: event.eventType, target: event.target })
    while (this.records.size > 20) this.records.delete(this.records.keys().next().value!)
  }

  freeze(): HumanHandoff {
    return { entries: [...this.records.values()].map(({ eventType, target }) => ({ eventType, ...this.describe(target) })) }
  }

  clear(): void { this.records.clear() }
}
```

In `PageRuntime`, export a general `describeUserInteraction(target)` which obtains accessible name, ARIA role, and a compact final state from the element at freeze time. For `input[type=password]`, return `[redacted]`; for text inputs return only `已填写` rather than the entered value. Use the existing `accessibleName`, `valueFor`, `isContentEditable`, and `compact` helpers—do not replicate ARIA parsing in `RuntimeClient`.

- [ ] **Step 4: 让 RuntimeClient 首次暂停、之后持续记录、恢复时一次冻结**

```ts
reportUserTakeover(event: UserTakeoverEvent): boolean {
  if (this.destroyed || !this.sessionId) return false
  if (!this.userTookOver) {
    const takeover = this.options.runtime.invalidateForUserTakeover?.(event.target)
    if (!takeover) return false
    this.userTookOver = true
    this.journal.clear()
    this.journal.record(event)
    return this.send({ protocolVersion: 3, messageId: this.messageId(), type: 'user.takeover', sessionId: this.sessionId, pageId: this.options.pageId, pageRevision: takeover.pageRevision, eventType: event.eventType, isTrusted: event.isTrusted, target: takeover.target })
  }
  this.journal.record(event)
  return true
}

resume(): boolean {
  if (!this.sessionId) return false
  const handoff = this.journal.freeze()
  this.logger.debug('user.takeover.handoff.frozen', { sessionId: this.sessionId, handoff })
  return this.send({ protocolVersion: 3, messageId: this.messageId(), type: 'task.resume', sessionId: this.sessionId, ...(handoff.entries.length ? { handoff } : {}) })
}
```

Construct the journal from the optional `RuntimePort.describeUserInteraction`; when a host supplies no description, record `{ target: {} }`. Clear it only after receiving `task.resumed`, so a failed send can be retried with the same frozen facts.

- [ ] **Step 5: 增加 RuntimeClient 行为测试**

```ts
it('sends one pause but freezes all intervening human facts into task.resume', () => {
  // First interaction asserts one user.takeover. Later input/change return true but send no second pause.
  // resume asserts one task.resume whose handoff contains the merged final target state.
})
```

Run: `rtk npm test -- tests/user-handoff-journal.test.ts tests/runtime-client.test.ts`

Expected: PASS；第二个人工事件不会再调用 `invalidateForUserTakeover` 或发送第二条 `user.takeover`，但会出现在 `task.resume.handoff`。

- [ ] **Step 6: 提交人工 journal 切片**

```bash
git add src/web/sdk-runtime/HumanHandoffJournal.ts src/web/sdk-runtime/PageRuntime.ts src/web/sdk-runtime/RuntimeClient.ts tests/user-handoff-journal.test.ts tests/runtime-client.test.ts
git commit -m "feat: carry frozen human handoff on resume"
```

### Task 4: 让 Server 和 AgentCore 基于 handoff 与新 observation 恢复

**Files:**

- Modify: `src/server/server.ts:380-415`
- Modify: `src/server/agent.ts:22-42,297-378,500-690`
- Test: `tests/agent.test.ts:2440-2540`

- [ ] **Step 1: 写恢复上下文的失败测试**

```ts
it('uses a frozen human handoff only as context for the fresh resumed observation', async () => {
  const model = new FakeToolCallingModel({ toolCalls: [
    [{ name: 'observe_page', args: {}, id: 'resume-observe' }],
    [{ name: 'execute_page_action', args: { action: { type: 'click', target: resumed.elements[1]!.handle }, reason: '人工已选出发地，继续填写下一字段。' }, id: 'resume-next' }],
  ] })
  const core = new AgentCore({ model })
  await core.resumeRuntimeTask(task, channel, { entries: [{ eventType: 'change', target: { name: '出发地', role: 'combobox' }, finalState: '已选择 北京' }] })

  expect(agentTaskMessage('填写行程', { entries: [{ eventType: 'change', target: { name: '出发地', role: 'combobox' }, finalState: '已选择 北京' }] })).toContain('人工接管摘要')
  expect(requests.at(-1)).toMatchObject({ type: 'page.execute.request', payload: { action: { target: resumed.elements[1]!.handle } } })
})

it('makes the resumed observation authoritative when it conflicts with a handoff summary', async () => {
  const handoff = { entries: [{ eventType: 'change' as const, target: { name: '出发地', role: 'combobox' }, finalState: '已选择 北京' }] }
  const prompt = agentTaskMessage('填写行程', handoff)
  expect(prompt).toContain('当前页面观察和当前句柄优先')
  expect(prompt).toContain('已选择 北京')
  const current = observation('observation-after-handoff')
  expect(current.elements[0]!.handle.observationId).toBe('observation-after-handoff')
})
```

- [ ] **Step 2: 运行 Agent 测试，确认当前恢复回合没有 humanHandoff**

Run: `rtk npm test -- tests/agent.test.ts -t "frozen human handoff|resumed observation authoritative"`

Expected: FAIL，`resumeRuntimeTask` 只接受 `(task, channel)`，模型输入没有人工摘要。

- [ ] **Step 3: 把 handoff 放入新的恢复 RunContext，而非旧句柄状态**

```ts
// src/server/agent.ts
import type { HumanHandoff } from '../shared/runtime-protocol.js'

export interface RunContext {
  // existing fields
  humanHandoff?: HumanHandoff
}

export const agentTaskMessage = (taskInput: string | undefined, handoff?: HumanHandoff): string =>
  `${`用户任务：${taskInput?.trim() || '请先观察当前页面，再根据用户需求协助操作。'}`}${handoff?.entries.length
    ? `\n人工接管摘要（仅作路径提示，当前页面观察和当前句柄优先）：${handoff.entries.map((entry) => `${entry.eventType} ${entry.target.name ?? entry.target.role ?? '页面元素'}${entry.finalState ? `（${entry.finalState}）` : ''}`).join('；')}`
    : ''}`

async resumeRuntimeTask(task: RuntimeTask, channel: RuntimeTaskChannel, humanHandoff?: HumanHandoff): Promise<void> {
  // Preserve the existing coordinator/status/resume ordering.
  const recovery: RunContext = {
    ...freshRecoveryContext(task.context),
    humanHandoff,
    handleTargets: new Map(), recoverableSignatures: new Set(), recoverableFailures: new Map(),
  }
  // Request page.observe, register only this observation, then call run(recovery).
}
```

Change the existing recovery literal in place; do not introduce `freshRecoveryContext`. Retain the explicit new maps and omit `lastDispatchedAtomicSignature`, so stale handles, old recovery signatures, and old fallback budgets cannot leak through recovery.

At the start of `resumeRuntimeTask`, append one concise activity when entries exist:

```ts
this.activity(recovery, `已记录人工处理\n${humanHandoff.entries.map((entry) => `${entry.target.name ?? entry.target.role ?? '页面元素'}：${entry.finalState ?? entry.eventType}`).join('；')}`)
```

This is the existing overlay’s merged display; keep raw DOM facts only in Console debug.

- [ ] **Step 4: 将同一 handoff 原子传入 Server 状态机**

```ts
if ((phase === 'paused' || phase === 'waiting_user') && message.type === 'task.resume') {
  const active = activeRuntimeTasks.get(message.sessionId)
  if (!active || active.socketId !== socketId || (active.state !== 'paused' && active.state !== 'waiting_user')) {
    reject(); return
  }
  active.state = 'resuming'
  phase = 'resuming'
  void core.resumeRuntimeTask(active.task, runtimeChannel, message.handoff).finally(() => {
    const current = activeRuntimeTasks.get(message.sessionId)
    if (!current || current !== active || current.state !== 'resuming') return
    if (current.task.context.waitingForUser) {
      current.state = 'waiting_user'
      if (phase === 'resuming') phase = 'waiting_user'
      return
    }
    channel.complete(message.sessionId)
    activeRuntimeTasks.delete(message.sessionId)
    runtimeSocketBySession.delete(message.sessionId)
    if (phase === 'resuming' && socket.readyState === WebSocket.OPEN) phase = 'ready'
  })
  return
}
```

Do not add `user.handoff`, do not save the handoff globally, and do not let a `tool.result` be accepted before the resume observation. The existing `resuming` phase already supplies that ordering barrier.

- [ ] **Step 5: 让 Agent 说明 fallback 而不泄漏机械 trace**

```ts
const strategyDetail = result.execution?.strategy === 'fallback'
  ? '\n常规方式未派发；已改用兼容交互方式。'
  : ''

this.activity(context, result.effect === 'not-observed'
  ? `已执行：${progress.completed}${strategyDetail}\n预期变化尚未从 DOM 确认，正基于最新页面继续判断`
  : `已完成：${progress.completed}${strategyDetail}`)
```

Do not add LLM hidden-reasoning fields. This is a concise, verifiable outcome summary derived from the runtime result.

- [ ] **Step 6: 运行 Server/Agent 回归**

Run: `rtk npm test -- tests/agent.test.ts tests/runtime-client.test.ts tests/execution-channel.test.ts`

Expected: PASS；恢复顺序是 `task.resumed → page.observe → 新 Agent 回合`，模型只收到新 observation handles，并知道人工摘要不能覆盖页面现状。

- [ ] **Step 7: 提交恢复切片**

```bash
git add src/server/agent.ts src/server/server.ts tests/agent.test.ts
git commit -m "feat: resume agent from human handoff and fresh observation"
```

### Task 5: 完成端到端回归、构建产物和调试验收

**Files:**

- Modify: `tests/e2e/runtime-injection.spec.ts`（仅在现有 bookmark/IIFE 覆盖无法断言 handoff 时）
- Modify: `tests/e2e/collaboration.spec.ts`（仅添加恢复摘要与继续协作断言）
- Test: `tests/e2e/page-runtime.spec.ts`
- Test: `tests/e2e/collaboration.spec.ts`
- Test: `tests/build-output.test.ts`

- [ ] **Step 1: 写最小的跨层失败场景**

```ts
test('continues from a human-selected option instead of reopening the original control', async ({ page }) => {
  await page.goto('/runtime?fixture=adversarial&adapter=off')
  await page.getByRole('button', { name: '打开 AI 协作' }).click()
  await page.getByLabel('执行模式').selectOption('agent')
  await page.getByLabel('任务描述').fill('选择费用类型后继续填写金额')
  await page.getByRole('button', { name: '开始执行' }).click()
  await expect(page.getByText('等待你处理后继续协作')).toBeVisible()
  await page.getByLabel('费用类型').click()
  await page.getByRole('option', { name: '餐饮费' }).click()
  await page.getByRole('button', { name: '继续协作' }).click()
  await expect(page.getByText('已记录人工处理')).toBeVisible()
})
```

- [ ] **Step 2: 运行场景，确认它先失败再实施必要连线**

Run: `rtk npm run test:e2e -- tests/e2e/collaboration.spec.ts -g "human-selected option"`

Expected: FAIL，直到 Task 3/4 的 journal 和 resume payload 连通。

- [ ] **Step 3: 在真实 IIFE 路径验证三类结果**

在 `tests/e2e/page-runtime.spec.ts` 断言下列事实，而不是某个组件库的 DOM class：

```ts
expect(fallback).toMatchObject({ status: 'succeeded', dispatch: 'sent', execution: { strategy: 'fallback', attempts: 2 } })
expect(unconfirmed).toMatchObject({ status: 'succeeded', dispatch: 'sent', effect: 'not-observed', execution: { attempts: 1 } })
expect(blockedSubmit).toMatchObject({ status: 'blocked', dispatch: 'not-sent' })
```

这三个断言分别覆盖：可恢复的未派发、不能重击的已派发、浏览器原生高风险受信任激活边界。不要把“保存”“付款”等业务词写进测试或 Runtime。

- [ ] **Step 4: 运行完整验证套件**

Run: `rtk npm test && rtk npm run test:e2e && rtk npm run build`

Expected: 全部 PASS；`npm run build` 同时验证 IIFE 构建产物和 `tests/build-output.test.ts`。

- [ ] **Step 5: 做浏览器 Debug 冒烟检查**

Run: `rtk npm run dev`

Expected: 在运行时页面以 `logLevel: 'debug'` 启动时，浏览器 Console 出现以下可区分事件：

```text
[MaycurAiRuntime][page.execute.strategy.primary]
[MaycurAiRuntime][page.execute.strategy.fallback]
[MaycurAiRuntime][user.takeover.handoff.frozen]
```

确认 `activity.append` 只出现一条合并的人工摘要和每个原子动作一条结果摘要；不要把完整 DOM、逐键输入或原始 journal 写进协作面板。

- [ ] **Step 6: 提交验收测试**

```bash
git add tests/e2e/page-runtime.spec.ts tests/e2e/collaboration.spec.ts tests/e2e/runtime-injection.spec.ts
git commit -m "test: cover fallback and human handoff recovery"
```

## 设计自审

- 覆盖：一次 fallback、`not-observed` 成功语义、400ms settle、策略级 debug、20 条脱敏 journal、单消息恢复、恢复 observation 优先、旧状态失效、协作面板摘要均有对应任务。
- 非目标：没有引入 Page-Agent Controller、CDP/WebDriver、视觉模型、组件 class 识别、业务术语匹配、跨域 iframe 或高副作用重试。
- 一致性：wire 类型统一使用 `HumanHandoff`；`PageActionExecution` 只允许 `primary|fallback` 和 `1|2` 次；恢复后的 `RunContext` 总是创建新 handle/recovery 集合。
- YAGNI：不新增 Adapter、并行 WebSocket 消息、Overlay 状态机或组件专用 driver；现有 `activity.append` 和 `RuntimeLogger` 直接复用。
