# Ant Design 差旅复杂页与 Runtime 稳定化 Implementation Plan

> 当前全文是 Demo fixture 稳定化历史计划。Ant Design TravelExpenseForm 与 DemoPageAdapter 已进入代码；这不等于真实 Maycur Adapter 或 M3 Spike 已完成。当前状态见 [`../CURRENT-BASELINE-2026-09.md`](../CURRENT-BASELINE-2026-09.md)。

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 让 Demo 启动链路不再产生 SDK/AgentCore 版本漂移，并以 Ant Design 实现可由 Scripted 与 Agent 完成的真实差旅复杂报销页。

**Architecture:** 开发脚本统一管理 Vite、AgentCore 与 IIFE watch，避免旧进程和旧 IIFE。baseline 保留原生表单；adversarial 单独使用 Ant Design 和 Demo 专用差旅状态。`TravelExpenseSession` 只在 Demo 编译器/脚本使用，SDK 继续只消费通用页面动作。

**Tech Stack:** React 19、TypeScript、Vite、Ant Design、Zod、Vitest、Playwright。

---

### Task 1: 可重复的开发启动链路

**Files:**
- Modify: `package.json`
- Modify: `scripts/dev.mjs`
- Create: `tests/dev-launcher.test.ts`

- [ ] **Step 1: 写启动配置的失败测试**

```ts
test('dev launches web, demo server, and IIFE watch', () => {
  expect(packageScripts.dev).toContain('scripts/dev.mjs')
  expect(packageScripts['dev:iife']).toContain('vite build --mode iife --watch')
})
```

- [ ] **Step 2: 运行红测**

Run: `rtk npx vitest run tests/dev-launcher.test.ts`

Expected: `dev:iife` 缺失导致失败。

- [ ] **Step 3: 实现最小启动器修复**

```ts
start('dev:server:demo')
start('dev:iife')
start('dev:web')
```

在 `scripts/dev.mjs` 中让每个子进程作为独立进程组启动；退出时杀死整个组。启动前只回收 cwd 等于项目根目录的端口监听者，外部项目占用则抛出包含端口/PID 的错误。

- [ ] **Step 4: 运行绿测**

Run: `rtk npx vitest run tests/dev-launcher.test.ts`

Expected: PASS。

### Task 2: 两个入口读取同一 fixture 参数

**Files:**
- Modify: `src/web/main.tsx`
- Create: `src/web/fixture-options.ts`
- Modify: `src/web/runtime-demo.tsx`
- Modify: `tests/e2e/runtime-demo.spec.ts`

- [ ] **Step 1: 写 URL 解析失败测试**

```ts
expect(readFixtureOptions('?fixture=adversarial&adapter=demo')).toEqual({
  fixture: 'adversarial', adapter: 'demo',
})
expect(readFixtureOptions('')).toEqual({ fixture: 'baseline', adapter: 'off' })
```

并在 Playwright 验证 `/ ?fixture=adversarial&adapter=off` 显示复杂组件标记。

- [ ] **Step 2: 运行红测**

Run: `rtk npx vitest run tests/fixture-options.test.ts`

Expected: 模块不存在导致失败。

- [ ] **Step 3: 实现共享解析器和入口传参**

```ts
export const readFixtureOptions = (search = window.location.search) => ({
  fixture: new URLSearchParams(search).get('fixture') === 'adversarial' ? 'adversarial' : 'baseline',
  adapter: new URLSearchParams(search).get('adapter') === 'demo' ? 'demo' : 'off',
})
```

`main.tsx` 和 `runtime-demo.tsx` 都使用该函数，并将结果传给 `ExpenseForm`。

- [ ] **Step 4: 运行绿测**

Run: `rtk npx vitest run tests/fixture-options.test.ts && rtk npx playwright test tests/e2e/runtime-demo.spec.ts`

Expected: PASS。

### Task 3: Ant Design 差旅状态与业务规则

**Files:**
- Modify: `package.json`
- Modify: `package-lock.json`
- Create: `src/web/host-form/travel-expense-state.ts`
- Create: `tests/travel-expense-state.test.ts`

- [ ] **Step 1: 写规则失败测试**

```ts
test('computes local expense and enterprise payable after loan offset', () => {
  const state = reduceTravelExpense(initialTravelExpenseState, addExpense({ originalAmount: 100, exchangeRate: 7.2 }))
  expect(state.expenses[0].localAmount).toBe(720)
  expect(travelSummary({ ...state, loanOffset: 200 }).enterprisePayable).toBe(520)
})

test('rejects an expense date outside its itinerary range', () => {
  expect(validateTravelExpense(invalidDateState)).toContainEqual(expect.objectContaining({ field: 'occurredOn' }))
})
```

- [ ] **Step 2: 运行红测**

Run: `rtk npx vitest run tests/travel-expense-state.test.ts`

Expected: 模块不存在导致失败。

- [ ] **Step 3: 安装并实现最小状态层**

Run: `rtk npm install antd`

实现纯函数 reducer、`travelSummary` 与 `validateTravelExpense`。状态包含基础字段、行程、费用、收款、关联申请/借款、分摊与协作备注；不得放入 SDK 或 `src/shared`。

- [ ] **Step 4: 运行绿测**

Run: `rtk npx vitest run tests/travel-expense-state.test.ts`

Expected: PASS。

### Task 4: Ant Design 真实差旅复杂页面

**Files:**
- Replace: `src/web/host-form/AdversarialFields.tsx`
- Replace: `src/web/host-form/AdversarialDetailModal.tsx`
- Create: `src/web/host-form/TravelItineraryDrawer.tsx`
- Create: `src/web/host-form/TravelPaymentAndRelations.tsx`
- Modify: `src/web/host-form/ExpenseForm.tsx`
- Modify: `src/web/host-form/adversarial-controls.css`
- Modify: `tests/e2e/runtime-demo.spec.ts`

- [ ] **Step 1: 写 Ant Design 页面失败测试**

```ts
await page.goto('/runtime?fixture=adversarial&adapter=off')
await expect(page.getByRole('tab', { name: '行程信息' })).toBeVisible()
await page.getByLabel('费用承担部门').click()
await expect(page.getByRole('tree')).toBeVisible()
await page.getByRole('button', { name: '添加行程' }).click()
await expect(page.getByRole('dialog', { name: '编辑行程' })).toBeVisible()
```

- [ ] **Step 2: 运行红测**

Run: `rtk npx playwright test tests/e2e/runtime-demo.spec.ts --grep "Ant Design travel"`

Expected: `行程信息` tab 不存在导致失败。

- [ ] **Step 3: 实现业务组件**

adversarial 使用 `ConfigProvider`、`Form`、`Tabs`、`Collapse`、`Select`、`TreeSelect`、`Cascader`、虚拟 `Select`、`Drawer`、`Transfer`、`Modal`、`DatePicker`、`TimePicker`、`InputNumber`、`Table`、`Upload`、`Segmented`、`Switch`、`Slider`、`Dropdown`、`Mentions`、`Alert` 和 `Statistic`。

baseline 分支保持原 DOM。默认状态显示完整差旅表单，但不自动提交；表单错误由 `validateTravelExpense` 转为 `Form.Item` 反馈和 `Alert`。

- [ ] **Step 4: 运行绿测**

Run: `rtk npx playwright test tests/e2e/runtime-demo.spec.ts --grep "Ant Design travel"`

Expected: PASS。

### Task 5: Scripted TravelExpenseSession 编译

**Files:**
- Create: `src/demo/travel-expense-session.ts`
- Modify: `src/demo/demo-task-compiler.ts`
- Modify: `src/demo/maycur-expense-script.ts`
- Modify: `fixtures/form-session.json`
- Modify: `tests/maycur-expense-script.test.ts`

- [ ] **Step 1: 写复杂默认任务失败测试**

```ts
expect(compileDemoTask(travelSession)).toEqual(expect.arrayContaining([
  expect.objectContaining({ label: '添加行程' }),
  expect.objectContaining({ label: '收款账户' }),
  expect.objectContaining({ label: '关联差旅申请' }),
]))
```

- [ ] **Step 2: 运行红测**

Run: `rtk npx vitest run tests/maycur-expense-script.test.ts`

Expected: 复杂任务 intent 缺失导致失败。

- [ ] **Step 3: 扩展 Demo 专用编译器**

新增 `TravelExpenseSession`（可选扩展，不修改共享 FormSession schema），由编译器将行程、费用、收款、关联申请和借款转换为现有通用 `PageIntent`。Scripted 通过观测重新定位，不向 SDK 传字段代码。

- [ ] **Step 4: 运行绿测**

Run: `rtk npx vitest run tests/maycur-expense-script.test.ts`

Expected: PASS。

### Task 6: Agent 协议断线回归与复杂任务矩阵

**Files:**
- Modify: `tests/runtime-client.test.ts`
- Modify: `tests/e2e/p0-dom-benchmark.spec.ts`
- Modify: `tests/benchmark/p0-runtime-matrix.ts`
- Modify: `tests/e2e/runtime-demo.spec.ts`

- [ ] **Step 1: 写 focus 工具结果失败测试**

```ts
await socket.receive(toolRequest('page.execute.request', focusAction))
expect(server.received).toContainEqual(expect.objectContaining({
  type: 'tool.result', payload: expect.objectContaining({ result: expect.objectContaining({ status: 'succeeded' }) }),
}))
expect(socket.closeEvents).toEqual([])
```

- [ ] **Step 2: 运行红测**

Run: `rtk npx vitest run tests/runtime-client.test.ts`

Expected: 当前模拟无法证明 Server 与 IIFE 同构时不关闭连接，测试失败。

- [ ] **Step 3: 补齐可复现协议集成测试并更新矩阵**

使用当前 Runtime bundle 和真实 WebSocket Server 执行 focus 后 `tool.result`，断言服务端接受且连接保持 open。扩展 P0 的 adversarial 路径为 Ant Design 默认任务，要求六个矩阵均 `technicalFailures === 0`、`socketClosed === false` 和 `ready_for_submit`。

- [ ] **Step 4: 运行绿测**

Run: `rtk npx vitest run tests/runtime-client.test.ts && rtk npm run benchmark:p0`

Expected: PASS，六个矩阵无技术失败和断线。

### Task 7: 全量验证与文档收尾

**Files:**
- Modify: `README.md`
- Modify: `docs/superpowers/specs/2026-08-28-ant-design-travel-demo-stabilization-design.md`
- Modify: `docs/superpowers/plans/2026-08-28-ant-design-travel-demo-stabilization.md`

- [ ] **Step 1: 更新启动说明和任务勾选状态**

说明 `npm run dev` 会自动 watch IIFE；记录 baseline/Ant Design 两种 fixture 和默认复杂任务边界。

- [ ] **Step 2: 运行全量验证**

Run: `rtk npm test`

Run: `rtk npm run build`

Run: `rtk npm run test:e2e`

Run: `rtk npm run benchmark:p0`

Expected: 全部退出码为 0。

- [ ] **Step 3: 检查交付内容**

Run: `rtk git diff --check`

Run: `rtk git status --short`

Expected: 无空白错误，未覆盖无关用户变更。
