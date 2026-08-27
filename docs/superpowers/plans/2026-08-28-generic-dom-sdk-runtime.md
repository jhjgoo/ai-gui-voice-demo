# Generic DOM SDK Runtime Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在不读取 Demo adversarial 组件源码的前提下，为 SDK、协议和 AgentCore 实现逐动作 Affordance、可靠执行结果、`pressKey`、Page Adapter 扩展缝与有界重规划。

**Architecture:** `PageRuntime` 仍是唯一公共门面；`DomObservation` 负责 composed DOM、surface 和逐动作证据，`DomActionExecutor` 负责 preflight、滚动、多点命中、派发和局部验证。Adapter 只能补充元素事实或把一个逻辑动作改写为现有 Core 原语，所有动作仍经过同一个 Executor。

**Tech Stack:** TypeScript、Zod、Vitest、Playwright、LangChain；不增加依赖，不读取或修改 `src/web/host-form/**`、`src/web/runtime-demo.tsx`、`src/web/demo-adapter/**`、`tests/e2e/runtime-demo.spec.ts`。

---

## 文件所有权

SDK 子代理仅可修改：

- `src/shared/page-protocol.ts`
- `src/shared/runtime-protocol.ts`（仅类型透传确有缺口时）
- `src/web/sdk-runtime/PageRuntime.ts`
- `src/web/sdk-runtime/DomObservation.ts`（新增）
- `src/web/sdk-runtime/DomActionExecutor.ts`（新增）
- `src/web/sdk-runtime/PageAdapter.ts`（新增）
- `src/web/sdk-runtime/iife-entry.ts`
- `src/server/agent.ts`
- `tests/protocol.test.ts`
- `tests/runtime-protocol.test.ts`
- `tests/page-runtime.test.ts`
- `tests/agent.test.ts`
- `tests/e2e/page-runtime.spec.ts`

不得读取 Demo adversarial 实现文件；浏览器测试只使用 SDK 子代理自行创建的通用、无业务 fixture。

## Task 1：扩展逐动作协议与兼容字段

**Files:**

- Modify: `src/shared/page-protocol.ts`
- Modify: `tests/protocol.test.ts`
- Modify: `tests/runtime-protocol.test.ts`

- [ ] **Step 1: 写协议红测。**

  增加 `Affordance`、`pressKey` 和三段结果事实的断言：

  ```ts
  const parsed = pageElementSchema.parse({
    ...element,
    affordances: [{
      action: 'click',
      source: 'inferred',
      evidence: [{ kind: 'hit-test-contained' }, { kind: 'named-local-boundary' }],
    }],
    availableActions: ['click'],
  })
  expect(parsed.affordances[0].source).toBe('inferred')

  expect(pageActionSchema.parse({
    type: 'pressKey', target: handle, key: 'ArrowDown',
  }).type).toBe('pressKey')

  expect(pageActionResultSchema.parse({
    status: 'succeeded', dispatch: 'sent', effect: 'not-applicable',
    message: 'Action dispatched', observation, evidence: [],
  }).dispatch).toBe('sent')
  ```

  同时断言未知 evidence、任意 key、selector、fieldCode 和业务 payload 被严格 schema 拒绝。

- [ ] **Step 2: 运行红测。**

  Run: `rtk npx vitest run tests/protocol.test.ts tests/runtime-protocol.test.ts`

  Expected: FAIL，当前协议没有 `affordances`、`pressKey`、`dispatch`、`not-applicable` 或 execution evidence。

- [ ] **Step 3: 写最小协议实现。**

  在 `src/shared/page-protocol.ts` 增加：

  ```ts
  export const pageActionTypeSchema = z.enum(['click', 'input', 'select', 'scroll', 'pressKey', 'focus'])
  export const actionEvidenceKindSchema = z.enum([
    'native-element', 'native-editable', 'native-scroll-range',
    'aria-widget-role', 'aria-interaction-state', 'tab-focusable',
    'onclick-property', 'pointer-cursor', 'active-surface',
    'hit-test-contained', 'repeated-sibling-group', 'named-local-boundary',
  ])
  export const affordanceSchema = z.object({
    action: pageActionTypeSchema,
    source: z.enum(['native', 'declared', 'inferred']),
    evidence: z.array(z.object({ kind: actionEvidenceKindSchema }).strict()).min(1),
  }).strict()
  ```

  `pageElementSchema` 增加必填 `affordances`；`availableActions` 暂时保留并由 Runtime 派生。`pressKey` 只接受 `Enter | Space | Escape | Tab | ArrowUp | ArrowDown | ArrowLeft | ArrowRight`。结果统一包含 `dispatch`、`effect` 和可为空的 observation；新增 `unsupported`，迁移期仍可解析旧 `uncertain`，新 Runtime 不生成它。

- [ ] **Step 4: 运行绿测并提交。**

  Run: `rtk npx vitest run tests/protocol.test.ts tests/runtime-protocol.test.ts`

  Expected: PASS。

  Commit: `feat(protocol): add action affordance evidence`

## Task 2：提取通用 DOM Observation

**Files:**

- Create: `src/web/sdk-runtime/DomObservation.ts`
- Modify: `src/web/sdk-runtime/PageRuntime.ts`
- Modify: `tests/page-runtime.test.ts`

- [ ] **Step 1: 写 native/declared/inferred 红测。**

  使用通用 DOM fixture 覆盖 button、contenteditable、ARIA option、真实 overflow、重复卡片、唯一命名 tile 和纯展示 section。断言：

  ```ts
  expect(byName('Native').affordances).toContainEqual(expect.objectContaining({ action: 'click', source: 'native' }))
  expect(byName('Choice A').affordances).toContainEqual(expect.objectContaining({ action: 'click', source: 'declared' }))
  expect(byName('Unique tile').affordances).toContainEqual(expect.objectContaining({ action: 'click', source: 'inferred' }))
  expect(byName('Explanation').affordances).toEqual([])
  expect(byName('Unique tile').availableActions).toEqual(['click'])
  ```

- [ ] **Step 2: 运行红测。**

  Run: `rtk npx vitest run tests/page-runtime.test.ts`

  Expected: FAIL，当前 boolean evidence 无法解释动作来源，单例 tile 被漏掉。

- [ ] **Step 3: 实现 `DomObservation` 最小深模块。**

  导出：

  ```ts
  export type ObservedDomElement = {
    element: Element
    tagName: string
    role?: string
    accessibleName?: string
    parentIndex?: number
    affordances: Affordance[]
    value?: unknown
    state?: PageElement['state']
    scroll?: PageElement['scroll']
  }

  export function observeDom(document: Document, runtimeRoot?: Element): ObservedDomElement[]
  ```

  复用当前 `PageRuntime.ts` 已有可见性、accessible name、composed parent、scroll 和 SDK root 排除逻辑；只搬迁为有测试的内部函数。共同守卫之后，重复 sibling 或唯一命名局部边界才生成 inferred click。不得用 class/data token 词义或业务字符串判定。

- [ ] **Step 4: 增加 composed tree 与 surface 红测。**

  覆盖 open ShadowRoot、slot、原生 modal、自定义遮罩、非阻塞 popover 和同源 iframe；跨域 iframe 只输出边界元素。背景只有在 inert 或 hit test 证明阻塞时才失去动作。

- [ ] **Step 5: 实现并运行绿测。**

  Run: `rtk npx vitest run tests/page-runtime.test.ts`

  Expected: PASS。

  Commit: `refactor(runtime): extract evidence based DOM observation`

## Task 3：统一机械动作执行器

**Files:**

- Create: `src/web/sdk-runtime/DomActionExecutor.ts`
- Modify: `src/web/sdk-runtime/PageRuntime.ts`
- Modify: `tests/page-runtime.test.ts`
- Modify: `tests/e2e/page-runtime.spec.ts`

- [ ] **Step 1: 写 preflight、命中和结果语义红测。**

  覆盖 stale、disabled、readonly、遮挡、wrapper 内 span 命中、中心点不可用但内缩点可用、动作已派发但无 DOM effect。普通 click 断言：

  ```ts
  expect(result).toMatchObject({
    status: 'succeeded', dispatch: 'sent', effect: 'not-applicable',
  })
  ```

  input 回读失败仍断言 `rejected + dispatch:sent + VALUE_NOT_APPLIED`；未派发的遮挡为 `rejected + dispatch:not-sent`。

- [ ] **Step 2: 运行红测。**

  Run: `rtk npx vitest run tests/page-runtime.test.ts && rtk npx playwright test tests/e2e/page-runtime.spec.ts --workers=1`

  Expected: FAIL，当前执行与 effect/result 分类仍耦合且只做中心点命中。

- [ ] **Step 3: 实现统一执行器。**

  导出：

  ```ts
  export type ExecuteDomAction = (action: PageAction) => Promise<{
    status: PageActionResult['status']
    dispatch: 'sent' | 'not-sent'
    effect: 'satisfied' | 'not-observed' | 'not-applicable'
    message: string
    failure?: { code: string }
    evidence: Array<{ kind: string; detail?: string }>
  }>
  ```

  执行顺序固定为 current/attached → visible → stable → enabled/editable → scroll → multi-point hit test → dispatch → local verification。stable 使用两个连续 animation frame、rect 差不超过 1 CSS px、总上限 300ms。点击只派发一次；input 使用 native setter；自定义 listbox 不走原生 select。

- [ ] **Step 4: 实现 `pressKey` 红绿循环。**

  先断言 ARIA tree/listbox 能收到 Arrow/Enter，非法 key 被协议拒绝；再添加最小 KeyboardEvent 派发，保留 trusted activation 边界。

- [ ] **Step 5: 运行绿测并提交。**

  Run: `rtk npx vitest run tests/page-runtime.test.ts && rtk npx playwright test tests/e2e/page-runtime.spec.ts --workers=1`

  Expected: PASS。

  Commit: `feat(runtime): add reliable DOM action executor`

## Task 4：增加受控 Page Adapter seam

**Files:**

- Create: `src/web/sdk-runtime/PageAdapter.ts`
- Modify: `src/web/sdk-runtime/PageRuntime.ts`
- Modify: `src/web/sdk-runtime/iife-entry.ts`
- Modify: `tests/page-runtime.test.ts`
- Modify: `tests/protocol.test.ts`

- [ ] **Step 1: 写 Adapter 隔离红测。**

  使用无业务 fake adapter，断言它能为一个真实 DOM 元素补 accessibleName/affordance，能把 wrapper input 改写为 observation 中 inner input 的单个 Core action；同时断言 adapter 不能返回 selector、Element、任意 JS 或已执行结果。

- [ ] **Step 2: 运行红测。**

  Run: `rtk npx vitest run tests/page-runtime.test.ts tests/protocol.test.ts`

  Expected: FAIL，`platformAdapter` 当前未被加载或调用。

- [ ] **Step 3: 定义最小契约并实现。**

  ```ts
  export type PageAdapter = {
    id: string
    match(document: Document): boolean
    patches(document: Document): Array<{
      element: Element
      accessibleName?: string
      role?: string
      affordances?: Affordance[]
    }>
    plan?(action: PageAction, context: {
      resolve(handle: ElementHandle): Element | null
      handleFor(element: Element): ElementHandle | null
    }): { handled: false } | { handled: true; actions: PageAction[] }
  }
  ```

  `plan` 返回的每个 action 必须重新通过 handle/current/affordance/Safety/Executor；actions 为空或含未知 handle 时拒绝。执行任何 primitive 后不得回退 Generic 重做。Adapter 加载失败只禁用当前 document，不污染 Generic 路径。

- [ ] **Step 4: 运行绿测并提交。**

  Run: `rtk npx vitest run tests/page-runtime.test.ts tests/protocol.test.ts`

  Expected: PASS。

  Commit: `feat(runtime): add controlled page adapter seam`

## Task 5：AgentCore 消费证据并有界重规划

**Files:**

- Modify: `src/server/agent.ts`
- Modify: `tests/agent.test.ts`

- [ ] **Step 1: 写 ReAct 红测。**

  使用 `FakeToolCallingModel` 覆盖：native/declared/inferred 证据进入模型工具结果；`succeeded + not-observed` 不重放；stale 重新观察；同一逻辑目标、动作和 failure code 连续两次后进入 waiting_user。

- [ ] **Step 2: 运行红测。**

  Run: `rtk npx vitest run tests/agent.test.ts`

  Expected: FAIL，当前模型上下文没有 affordance source/evidence 和新结果字段。

- [ ] **Step 3: 最小调整工具说明与恢复签名。**

  明确模型只能使用目标 affordance 中的动作；优先 native/declared 但以任务和 surface 为准。`succeeded` 始终消费 fresh observation；`rejected` 允许一次不同策略；`unsupported` 直接等待用户。活动面板只输出证据摘要，不输出隐藏思维链。

- [ ] **Step 4: 运行绿测并提交。**

  Run: `rtk npx vitest run tests/agent.test.ts`

  Expected: PASS。

  Commit: `feat(agent): consume DOM affordance evidence`

## Task 6：SDK Track 完整验证

- [ ] **Step 1: 运行 Track 测试。**

  ```bash
  rtk npx vitest run tests/protocol.test.ts tests/runtime-protocol.test.ts tests/page-runtime.test.ts tests/agent.test.ts
  rtk npx playwright test tests/e2e/page-runtime.spec.ts --workers=1
  rtk npm run build
  rtk git diff --check
  ```

  Expected: 全部 exit 0；IIFE 不含 Demo/Maycur 业务字符串。

- [ ] **Step 2: 提交 SDK Track。**

  仅 stage 文件所有权列表中的实际改动，不包含 Demo、benchmark、用户其他未提交文件。

  Commit: `feat: implement generic DOM affordance runtime`

