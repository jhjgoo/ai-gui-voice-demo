# Adversarial Demo Runtime Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 将 `/runtime` 升级为 baseline/adversarial 双实现的复杂表单靶场，并以 Demo Task Compiler 与 Demo Page Adapter 仿真未来 Maycur 完整链路。

**Architecture:** 两个 fixture 共享同一 `ExpenseFormState` 和完成契约，只替换 DOM 组件实现。Scripted 将 FormSession 编译为 PageIntent；Agent 与 Scripted 在 `adapter=demo` 时共同使用 Demo Page Adapter，Adapter 只能消费 SDK 的公开契约并生成 Core actions。

**Tech Stack:** React 19、TypeScript、Vitest、Playwright；不增加 UI/组件依赖，不读取或修改 SDK 的 `DomObservation.ts`、`DomActionExecutor.ts`、`PageRuntime.ts`、`src/server/agent.ts` 和 SDK 单元测试。

---

## 文件所有权

Demo 子代理仅可修改或新增：

- `src/web/host-form/**`
- `src/web/runtime-demo.tsx`
- `src/web/demo-adapter/**`
- `src/demo/page-intent.ts`
- `src/demo/demo-task-compiler.ts`
- `src/demo/maycur-expense-script.ts`
- `vite.config.ts`（仅 Demo bundle 输入/分包）
- `tests/maycur-expense-script.test.ts`
- `tests/e2e/runtime-demo.spec.ts`
- `tests/e2e/real-llm-expense-flow.spec.ts`

只能通过 `src/shared/page-protocol.ts` 和 `src/web/sdk-runtime/PageAdapter.ts` 的公开导出使用 SDK，不得改 SDK 实现来适配页面。

## Task 1：共享状态与 baseline/adversarial 切换

**Files:**

- Create: `src/web/host-form/expense-form-state.ts`
- Modify: `src/web/host-form/ExpenseForm.tsx`
- Modify: `src/web/runtime-demo.tsx`
- Modify: `tests/e2e/runtime-demo.spec.ts`

- [ ] **Step 1: 写 URL 和完成契约红测。**

  Playwright 分别打开 `/runtime?fixture=baseline&adapter=off`、`/runtime?fixture=adversarial&adapter=off`，断言页面显示当前配置，且两者初始 state 相同。内部完成状态只通过 E2E `page.evaluate(() => window.__DEMO_ACCEPTANCE_STATE__)` 读取，页面 Runtime 不引用该变量。

- [ ] **Step 2: 运行红测。**

  Run: `rtk npx playwright test tests/e2e/runtime-demo.spec.ts --workers=1`

  Expected: FAIL，当前 `/runtime` 没有 fixture/adapter 选择和统一验收 state。

- [ ] **Step 3: 实现共享 state。**

  ```ts
  export type ExpenseFormState = {
    title: string
    legalEntity: string
    department: string
    project: string
    currency: string
    details: Array<{ type: string; date: string; amount: string; description: string }>
    detailOpen: boolean
    submitted: boolean
    validationErrors: string[]
  }

  export type FixtureKind = 'baseline' | 'adversarial'
  ```

  `ExpenseForm` 接受 `fixture`，共享同一个 reducer/state；无参数默认 `adversarial/off`。页面只显示简短 badge，不增加实验控制台。

- [ ] **Step 4: 运行绿测并提交。**

  Run: `rtk npx playwright test tests/e2e/runtime-demo.spec.ts --workers=1`

  Expected: PASS。

  Commit: `feat(demo): add baseline and adversarial fixtures`

## Task 2：实现 adversarial 主表组件

**Files:**

- Create: `src/web/host-form/AdversarialFields.tsx`
- Create: `src/web/host-form/adversarial-controls.css`
- Modify: `src/web/host-form/ExpenseForm.tsx`
- Modify: `tests/e2e/runtime-demo.spec.ts`

- [ ] **Step 1: 写黑盒组件红测。**

  只按用户行为测试 controlled title、Portal combobox、tree、异步搜索虚拟列表和无 ARIA 币种卡片；不读取 SDK observation。每个控件选择后断言可见值与 acceptance state 更新。

- [ ] **Step 2: 运行红测。**

  Run: `rtk npx playwright test tests/e2e/runtime-demo.spec.ts --workers=1 -g 'adversarial main fields'`

  Expected: FAIL，复杂组件尚不存在。

- [ ] **Step 3: 写最小 React 组件。**

  不引入第三方库。Portal 使用 `createPortal`；虚拟列表只渲染当前窗口 8 项并在滚动时替换；币种卡片故意不加 ARIA role/tabindex/onclick attribute，但使用 React 委托 `onClick`。候选文本保持与 baseline 相同。

- [ ] **Step 4: 运行绿测并提交。**

  Run: `rtk npx playwright test tests/e2e/runtime-demo.spec.ts --workers=1 -g 'adversarial main fields'`

  Expected: PASS。

  Commit: `feat(demo): add adversarial main form controls`

## Task 3：实现复杂明细 Modal

**Files:**

- Create: `src/web/host-form/AdversarialDetailModal.tsx`
- Modify: `src/web/host-form/ExpenseForm.tsx`
- Modify: `tests/e2e/runtime-demo.spec.ts`

- [ ] **Step 1: 写 Modal 红测。**

  测试无原生 button 的“添加费用明细”tile、自定义遮罩 Modal、无语义类型卡片、date grid、格式化金额、contenteditable 说明和异步保存。断言保存后 Modal 关闭、列表重渲染、未提交。

- [ ] **Step 2: 运行红测。**

  Run: `rtk npx playwright test tests/e2e/runtime-demo.spec.ts --workers=1 -g 'adversarial detail modal'`

  Expected: FAIL。

- [ ] **Step 3: 实现最小组件。**

  Modal 通过 Portal 挂到 body，遮罩阻断背景；保存显示短暂 loading 后关闭。日期格使用标准 `role=grid/gridcell`；类型卡片保持无语义重复结构；amount 在 state 中保存规范字符串、界面显示格式化值；contenteditable 在 input 事件同步 state。

- [ ] **Step 4: 运行绿测并提交。**

  Run: `rtk npx playwright test tests/e2e/runtime-demo.spec.ts --workers=1 -g 'adversarial detail modal'`

  Expected: PASS。

  Commit: `feat(demo): add adversarial detail workflow`

## Task 4：将 Scripted 收敛为 Task Compiler + PageIntent

**Files:**

- Create: `src/demo/page-intent.ts`
- Create: `src/demo/demo-task-compiler.ts`
- Modify: `src/demo/maycur-expense-script.ts`
- Modify: `tests/maycur-expense-script.test.ts`

- [ ] **Step 1: 写 compiler 红测。**

  ```ts
  expect(compileDemoTask(session)).toEqual(expect.arrayContaining([
    { kind: 'set-field', label: '法人实体', value: '每刻科技' },
    { kind: 'activate', label: '添加费用明细' },
    { kind: 'set-field', label: '日期', value: '2026-08-27' },
  ]))
  ```

  断言 PageIntent 不含 selector、handle、DOM tag 或 React state。

- [ ] **Step 2: 运行红测。**

  Run: `rtk npx vitest run tests/maycur-expense-script.test.ts`

  Expected: FAIL，当前脚本把 accessibleName 与原生动作类型写在同一数组。

- [ ] **Step 3: 实现最小 intent executor。**

  `PageIntent` 仅包含 `set-field | choose | activate | wait-visible`。执行器每次从 fresh observation 按 label/value 定位，并依据公开 affordance 选择 select、input、click、pressKey 或 scroll；任一 primitive 后更新 observation，不缓存旧 handle。同一 intent 技术失败两次后 `waitForUser`。

- [ ] **Step 4: 运行绿测并提交。**

  Run: `rtk npx vitest run tests/maycur-expense-script.test.ts`

  Expected: PASS，baseline 和 adversarial 的脚本输入相同。

  Commit: `refactor(demo): compile FormSession into page intents`

## Task 5：实现 fixture-scoped Demo Page Adapter

**Files:**

- Create: `src/web/demo-adapter/DemoPageAdapter.ts`
- Create: `src/web/demo-adapter/component-drivers.ts`
- Modify: `src/web/runtime-demo.tsx`
- Modify: `tests/e2e/runtime-demo.spec.ts`
- Modify: `vite.config.ts`

- [ ] **Step 1: 写 adapter on/off 红测。**

  在 adversarial 页面断言 off 时没有 adapter patch 标记；demo 时 adapter 通过受信 local import 注入，Agent 与 Scripted 看到相同逻辑名称。构建后断言 Demo Adapter 存在于 Demo asset，不存在于 `ai-page-runtime.iife.js`。

- [ ] **Step 2: 运行红测。**

  Run: `rtk npx playwright test tests/e2e/runtime-demo.spec.ts --workers=1 -g 'demo adapter'`

  Expected: FAIL。

- [ ] **Step 3: 实现最小 Adapter。**

  Adapter 只识别本 fixture 的组件结构，补充实际 DOM 元素的名称/role/affordance；Component Driver 仅在 wrapper 与 inner native target 不一致时把一个逻辑 action 改写为现有 Core action。不得读取 FormSession、taskInput、`__DEMO_ACCEPTANCE_STATE__` 或调用 React state。

- [ ] **Step 4: 运行绿测并提交。**

  Run: `rtk npx playwright test tests/e2e/runtime-demo.spec.ts --workers=1 -g 'demo adapter' && rtk npm run build`

  Expected: PASS；IIFE build 不含 Demo Adapter 与业务字段字符串。

  Commit: `feat(demo): add fixture scoped page adapter`

## Task 6：Demo Track 完整验证

- [ ] **Step 1: 运行 deterministic Demo 路径。**

  ```bash
  rtk npx vitest run tests/maycur-expense-script.test.ts
  rtk npx playwright test tests/e2e/runtime-demo.spec.ts --workers=1
  rtk npm run build
  rtk git diff --check
  ```

  Expected: 全部 exit 0；baseline/off、adversarial/off、adversarial/demo 的 Scripted 都达到同一 acceptance state。

- [ ] **Step 2: 提交 Demo Track。**

  仅 stage Demo 文件所有权列表中的实际改动。

  Commit: `feat: add adversarial demo and adapter simulation`

