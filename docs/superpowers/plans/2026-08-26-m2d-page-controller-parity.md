# M2D 通用 PageController 能力追平与可靠执行 Implementation Plan

> 当前全文是 M2D 历史执行记录；未勾选步骤不等于当前能力未实现。稳定性、Portal 动画和 fallback 的当前状态以 [`../CURRENT-BASELINE-2026-09.md`](../CURRENT-BASELINE-2026-09.md) 与现行测试为准。

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** 让同页 SDK 以无业务语义的 DOM 事实可靠发现、执行和验证复合控件/容器动作，并使 AgentCore 对可证明失败进行有界恢复。

**Architecture:** 在现有 V3 `PageObservation → PageAction → PageActionResult` 协议上增加动态 `availableActions`、节点关系、滚动事实和可选 `ExpectedEffect`。`SameDocumentController` 按 Page-Agent 的 DOM 原子动作算法实现证据化操作；`PageRuntime` 负责句柄、结果分类与效果验证，AgentCore 只决定下一步或停止。

**Tech Stack:** TypeScript、Zod、Vitest、Playwright；不增加运行时依赖，也不引入 Page-Agent 包。

---

## 文件结构

| 文件 | 职责 |
| --- | --- |
| `src/shared/page-protocol.ts` | 通用页面节点、动作、后置条件与严格结果 schema。 |
| `src/shared/runtime-protocol.ts` | Runtime WebSocket 对上述 page protocol 的严格透传。 |
| `src/web/sdk-runtime/PageRuntime.ts` | 同 document DOM 索引、active surface、可靠动作和效果验证。 |
| `src/server/agent.ts` | 有界 ReAct 重规划与工具结果摘要。 |
| `tests/page-runtime.test.ts` | Runtime/Controller 的行为与失败分类。 |
| `tests/protocol.test.ts`、`tests/runtime-protocol.test.ts` | schema 和 Runtime message 兼容性。 |
| `tests/agent.test.ts` | AgentCore 对 rejected/stale/effect 的恢复边界。 |
| `tests/e2e/page-runtime.spec.ts`、`tests/e2e/runtime-demo.spec.ts` | 浏览器中复合控件、Modal、浮框通道回归。 |

### Task 1: 扩展通用页面协议

**Files:**

- Modify: `src/shared/page-protocol.ts`
- Modify: `src/shared/runtime-protocol.ts`
- Modify: `tests/protocol.test.ts`
- Modify: `tests/runtime-protocol.test.ts`

- [x] **Step 1: 先写 PageElement 和 PageAction schema 的失败用例。**

  在 `tests/protocol.test.ts` 新增只含通用 DOM 事实的断言：

  ```ts
  expect(pageObservationSchema.parse({ ...observation, elements: [{
    ...observation.elements[0], tagName: 'div', parentHandle: observation.elements[0].handle,
    availableActions: ['click', 'scroll'], scroll: { x: false, y: true, atStart: true, atEnd: false },
  }] }).elements[0].availableActions).toEqual(['click', 'scroll'])

  expect(pageActionSchema.parse({
    type: 'focus', target: handle,
    expectedEffect: { kind: 'state', target: handle, key: 'expanded', equals: true },
  }).type).toBe('focus')
  ```

  同时断言 `scroll` 可带可选 target 和四方向，`ExpectedEffect` 拒绝 `fieldCode`、selector、未知 state key。

- [x] **Step 2: 运行红测。**

  Run: `rtk npx vitest run tests/protocol.test.ts tests/runtime-protocol.test.ts`

  Expected: FAIL，因为当前 schema 不含 `availableActions`、`focus`、横向/目标滚动和 `expectedEffect`。

- [x] **Step 3: 以最小 schema 扩展协议。**

  在 `src/shared/page-protocol.ts` 定义并导出：

  ```ts
  const availableActionSchema = z.enum(['click', 'input', 'select', 'scroll', 'focus'])
  const expectedEffectSchema = z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('value'), target: elementHandleSchema, equals: z.string() }).strict(),
    z.object({ kind: z.literal('state'), target: elementHandleSchema,
      key: z.enum(['checked', 'selected', 'expanded']), equals: z.boolean() }).strict(),
    z.object({ kind: z.literal('surface'), changed: z.boolean() }).strict(),
    z.object({ kind: z.literal('scroll'), target: elementHandleSchema.optional(),
      moved: z.enum(['x', 'y', 'either']) }).strict(),
  ])
  ```

  `pageElementSchema` 增加 `tagName`、`parentHandle`、`relation`、`state.activeDescendant`、必填 `availableActions` 和 `scroll`。`pageActionSchema` 的每个动作可带 `expectedEffect`；`scroll` 增加可选 `target` 及 `up/down/left/right`。增加 `focus`。结果增加可选 `effect: 'satisfied' | 'not-observed'`，并将 `SCROLL_NOT_MOVED`、`FOCUS_NOT_APPLIED`、`EFFECT_NOT_OBSERVED` 放入 rejected code。

  保持 `FormSession`、平台名和 selector 不在 schema 中；在 `runtime-protocol.ts` 仅复用该 schema，不添加第二套动作定义。

- [x] **Step 4: 运行绿测。**

  Run: `rtk npx vitest run tests/protocol.test.ts tests/runtime-protocol.test.ts`

  Expected: PASS；V3 Runtime 接受新的通用 action，继续拒绝业务 payload。

### Task 2: 以动态 DOM 证据生成 observation

**Files:**

- Modify: `src/web/sdk-runtime/PageRuntime.ts`
- Modify: `tests/page-runtime.test.ts`

- [x] **Step 1: 写 observation 的失败用例。**

  在 `tests/page-runtime.test.ts` 建立真实 document fixture：一个可点击 `role=listbox` 容器及其两个 `role=option`、一个只有 overflow 的容器、一个带 `onclick` 的 `div`、一个打开的 modal 与背景 button。断言：

  ```ts
  expect(byName('Option A').availableActions).toContain('click')
  expect(byName('choices').availableActions).toEqual(['scroll'])
  expect(byName('card').availableActions).toContain('click')
  expect(observation.elements.map((element) => element.accessibleName)).not.toContain('Background')
  ```

  加一个关联 `aria-labelledby` 的输入和开放 Shadow Root 内的 button；断言其可访问名称和 parent handle 来自实际 DOM。测试 SDK root 不在 observation 内。

- [x] **Step 2: 运行红测。**

  Run: `rtk npx vitest run tests/page-runtime.test.ts`

  Expected: FAIL，因为当前固定 selector 不发现 option/容器/Shadow DOM，也不提供 `availableActions` 或 parent relation。

- [x] **Step 3: 实现最小事实化索引。**

  在 `SameDocumentController` 中：

  1. 用一个递归 `collectElements(root)` 收集 document 和开放 Shadow Root 内的元素；
  2. 以原生控件、ARIA role、`tabindex`、`onclick`、pointer cursor、可滚动性为候选证据；
  3. 为每个候选计算 `availableActions`，`click/input/select/scroll/focus` 都必须有对应 DOM 证据；
  4. 为已导出父节点填充 `parentIndex` 与从 `aria-owns`/`aria-controls`/`aria-labelledby` 推导的关系；
  5. 保持 active surface、可见性、disabled/readOnly、密码掩码和 SDK root 排除。

  `InteractiveElementSnapshot` 携带 `tagName`、`parentIndex`、`relation`、`availableActions` 和 `scroll`；`PageRuntime.observe()` 在生成 opaque handle 后把 parent index 翻译为同一 observation 的 `parentHandle`。

- [x] **Step 4: 运行绿测。**

  Run: `rtk npx vitest run tests/page-runtime.test.ts`

  Expected: PASS；复合控件的容器/子项同时可见，但容器是否可点只取决于证据。

### Task 3: 可靠原子动作与 ExpectedEffect

**Files:**

- Modify: `src/web/sdk-runtime/PageRuntime.ts`
- Modify: `tests/page-runtime.test.ts`
- Modify: `tests/e2e/page-runtime.spec.ts`

- [x] **Step 1: 写动作失败用例。**

  增加以下最小行为测试：

  ```ts
  await expect(runtime.execute({ type: 'focus', target: input.handle }))
    .resolves.toMatchObject({ status: 'succeeded' })
  await expect(runtime.execute({ type: 'scroll', target: panel.handle, direction: 'down', amount: 100 }))
    .resolves.toMatchObject({ status: 'rejected', failure: { code: 'SCROLL_NOT_MOVED' } })
  await expect(runtime.execute({ type: 'click', target: button.handle,
    expectedEffect: { kind: 'surface', changed: true } }))
    .resolves.toMatchObject({ status: 'rejected', failure: { code: 'EFFECT_NOT_OBSERVED' } })
  ```

  再覆盖原生 select 的精确文本选择、contenteditable 回读、click 目标被覆盖时的命中校正、input 的 `beforeinput/input/change/blur` 事件顺序和 Dialog 打开后的背景句柄 stale。

- [x] **Step 2: 运行红测。**

  Run: `rtk npx vitest run tests/page-runtime.test.ts && rtk npx playwright test tests/e2e/page-runtime.spec.ts --workers=1`

  Expected: FAIL，因为 Controller 尚不支持 focus、指定容器滚动、后置条件或完整输入/点击行为。

- [x] **Step 3: 实现最小动作路径。**

  扩展 `PageControllerPort` 以接受 target-aware scroll 和 `focusElement()`；`SameDocumentController`：

  - click：滚入视图、派发 hover/pointer/mouse 序列、用中心点最深命中元素执行 click，并将焦点交给原目标；
  - input：native setter 后按 `beforeinput`、`input`、`change`、`blur` 派发；contenteditable 的直接写入未回读时才调用 `document.execCommand('insertText', false, value)`；
  - scroll：从 target 向上寻找最近可滚动祖先，比较动作前后坐标，未移动返回 `SCROLL_NOT_MOVED`；
  - focus：滚入视图后 focus 并回读 active element。

  在 `PageRuntime.execute()` 先校验 `availableActions`，再执行 controller，重观察后以 `ExpectedEffect` 只验证 value/state/surface/scroll。没有 effect 时保留原子动作自己的最小验证；异常保持 `uncertain`。

- [x] **Step 4: 运行绿测。**

  Run: `rtk npx vitest run tests/page-runtime.test.ts && rtk npx playwright test tests/e2e/page-runtime.spec.ts --workers=1`

  Expected: PASS；所有可证明未生效的情况均为 `rejected`，不会变成 `uncertain` 或 false success。

### Task 4: AgentCore 的有界恢复

**Files:**

- Modify: `src/server/agent.ts`
- Modify: `tests/agent.test.ts`

- [x] **Step 1: 写 AgentCore 失败用例。**

  用 `FakeToolCallingModel` 构造 `observe → click listbox → rejected(EFFECT_NOT_OBSERVED) → observe → click option → succeeded`。断言第二次工具调用使用新 handle；并分别断言：

  ```ts
  // 原 action / target / value 不会在 rejected 后重复发送
  expect(executedSignatures).toHaveLength(new Set(executedSignatures).size)
  // 同一逻辑目标连续两次 recoverable failure 后停止
  expect(context.session.status).toBe('waiting_user')
  ```

  加 `blocked` 与 `uncertain` 不重试的覆盖，并在活动摘要中断言显示 effect 是否满足而非隐藏思维链。

- [x] **Step 2: 运行红测。**

  Run: `rtk npx vitest run tests/agent.test.ts`

  Expected: FAIL，因为现有恢复签名不含 expected effect，且活动摘要未呈现效果证据。

- [x] **Step 3: 最小化调整 ReAct 护栏。**

  将 `actionSignature()` 扩展为包含 `expectedEffect` 的稳定 JSON；`logicalTarget()` 优先使用最新 observation 中的 handle/accessible name，不能读取业务字段。`rejected/stale` 工具结果连同 observation 和 effect 写回模型上下文；同一逻辑动作最多一次、同目标两次失败转 `waiting_user`。`blocked/uncertain` 直接等待用户。

  Scripted 路径只重新定位已编译动作的 target，不修改 `FormSession` 或其值。

- [x] **Step 4: 运行绿测。**

  Run: `rtk npx vitest run tests/agent.test.ts`

  Expected: PASS；恢复有界、可解释且不改变 SDK 无业务边界。

### Task 5: Runtime 通道、构建边界与完整验收

**Files:**

- Modify: `src/web/sdk-runtime/RuntimeClient.ts`（仅在新 action 类型造成穷尽性缺口时）
- Modify: `src/server/execution-channel.ts`（仅在 schema 透传造成穷尽性缺口时）
- Modify: `tests/runtime-client.test.ts`（仅在新 action 类型造成穷尽性缺口时）
- Modify: `tests/e2e/runtime-demo.spec.ts`
- Modify: `tests/build-output.test.ts`

- [x] **Step 1: 写端到端失败用例。**

  在 `/runtime` 路径断言协作浮框收到的 tool request 可传递 `focus` 和带 `ExpectedEffect` 的 `click`，并在打开 Modal 后只显示当前 surface 的操作摘要。`build-output` 继续断言 IIFE 没有 `FormSession`、`fieldCode`、`maycur-demo` 或费用字段字符串。

- [x] **Step 2: 运行红测。**

  Run: `rtk npx playwright test tests/e2e/runtime-demo.spec.ts --workers=1 && rtk npx vitest run tests/build-output.test.ts`

  Expected: FAIL，直到 Runtime Client、Execution Channel 和 IIFE 的联合类型通过新增动作。

- [x] **Step 3: 只修复实际出现的穷尽性缺口。**

  让 Client/Channel 原样复用 `PageAction` schema，避免按 action type 写业务分支。完善 IIFE/runtime E2E fixture 的真实 DOM 控件和断言；不增加 Platform Adapter、视觉依赖或模拟业务候选。

- [x] **Step 4: 完整验收。**

  Run:

  ```bash
  rtk npm test
  rtk npm run build
  rtk npm run test:e2e -- --workers=1
  rtk git diff --check
  ```

  Expected: 所有测试通过，构建产物无业务模型字符串，且无 whitespace error。由于本工作区包含用户已有未提交改动，不执行 reset、checkout 或自动 commit。

## 自检记录

- 覆盖：动态节点事实、复合控件、开放 Shadow DOM、active surface、五种原子动作、ExpectedEffect、失败分类、有界恢复、Runtime/IIFE 与构建边界。
- 无业务字段、平台 selector、视觉依赖、键盘提交或任意脚本执行被加入 M2D。
- 所有新增行为均以红测 → 最小实现 → 绿测顺序执行；Task 5 只为真实联合类型缺口修改通道，避免无意义重构。
