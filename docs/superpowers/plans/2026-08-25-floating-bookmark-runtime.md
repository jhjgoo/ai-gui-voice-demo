# 浮动书签 Runtime 与执行设置 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 将 M2 Runtime 从常驻侧栏改为 page-agent 式悬浮入口，并在 SDK 浮框中选择执行模式、模型和思考参数后交由 AgentCore 执行。

**Architecture:** 同一 IIFE SDK 在 Shadow DOM 中默认渲染收起的浮动启动器；展开浮框后才允许选择并启动 Runtime。严格的 `RuntimeExecutionOptions` 随 `page.register` 单向进入 AgentCore，后者转换为既有 `RunOptions`；SDK 只呈现设置和可验证执行过程，不调用 LLM。

**Tech Stack:** TypeScript、Zod、Node `ws`、React 19、Vite、Vitest、Playwright。

---

## 文件结构

| 文件 | 职责 |
| --- | --- |
| `src/shared/runtime-protocol.ts` | 定义并严格校验 Runtime 注册时的执行设置。 |
| `src/web/sdk-runtime/RuntimeClient.ts` | 在用户启动后随 `page.register` 上送执行设置。 |
| `src/server/server.ts` | 校验设置并用它创建本次 Demo Runtime 任务。 |
| `src/web/sdk-runtime/ExecutionSettings.ts` | 管理浮框内的内存态设置控件。 |
| `src/web/sdk-runtime/CollaborationOverlay.ts` | 组合收起启动器、浮框、设置和既有任务 UI。 |
| `src/web/sdk-runtime/iife-entry.ts` | 将展开/开始的设置传给 RuntimeClient；不引入 LLM。 |
| `tests/runtime-protocol.test.ts` | 校验合法/非法 `page.register.execution`。 |
| `tests/runtime-client.test.ts` | 断言注册消息携带用户选择。 |
| `tests/agent.test.ts` | 断言 AgentCore 采用注册设置而非硬编码 Fixture 参数。 |
| `tests/collaboration-overlay.test.ts` | 覆盖浮动收起、展开、收起后运行状态与设置锁定。 |
| `tests/e2e/runtime-demo.spec.ts` | 覆盖 `/runtime` 的悬浮 UI、设置协议和完整填写。 |
| `README.md`、`CONTEXT.md` | 记录书签命令、UI 状态与 SDK/AgentCore 职责。 |

### Task 1: 严格协议与 AgentCore 执行设置透传

**Files:**

- Modify: `src/shared/runtime-protocol.ts`
- Modify: `src/web/sdk-runtime/RuntimeClient.ts`
- Modify: `src/server/server.ts`
- Modify: `tests/runtime-protocol.test.ts`
- Modify: `tests/runtime-client.test.ts`
- Modify: `tests/agent.test.ts`

- [x] **Step 1: 为 `page.register.execution` 写协议红测试**

  在 `tests/runtime-protocol.test.ts` 新增三个用例：合法 payload 通过；`model: 'unknown'` 被拒绝；缺失 `thinking` 被拒绝。合法消息为：

  ```ts
  {
    protocolVersion: 2, messageId: 'register-1', type: 'page.register', pageId: 'page-1',
    execution: { mode: 'agent', model: 'deepseek-v4-flash', thinking: true },
  }
  ```

- [x] **Step 2: 运行协议测试确认失败**

  Run: `rtk npx vitest run tests/runtime-protocol.test.ts`

  Expected: 现有 `page.register` schema 以严格对象拒绝未知 `execution` 字段。

- [x] **Step 3: 只在 Runtime 协议增加执行设置 schema**

  在 `src/shared/runtime-protocol.ts` 定义并复用：

  ```ts
  const runtimeExecutionOptionsSchema = z.object({
    mode: z.enum(['scripted', 'agent']),
    model: z.enum(['deepseek-v4-pro', 'deepseek-v4-flash']),
    thinking: z.boolean(),
  }).strict()
  ```

  将 `page.register` 改为 `pageId` 与必填 `execution: runtimeExecutionOptionsSchema`。不要改变 `sdk.hello`、`task.accepted` 或 Core→SDK 消息的方向。

- [x] **Step 4: 写 RuntimeClient 注册消息红测试**

  在 `tests/runtime-client.test.ts` 创建 `RuntimeClient` 时提供：

  ```ts
  execution: { mode: 'agent', model: 'deepseek-v4-flash', thinking: true }
  ```

  触发 FakeSocket open 后断言第二条 `page.register` 消息完整包含该对象。

- [x] **Step 5: 最小化扩展 RuntimeClient**

  将 `RuntimeClientOptions` 新增必填 `execution`，并在 `register()` 中发送：

  ```ts
  type: 'page.register', pageId: this.options.pageId, execution: this.options.execution
  ```

  更新所有既有构造点与测试使用固定默认：`{ mode: 'scripted', model: 'deepseek-v4-pro', thinking: false }`。RuntimeClient 不解析、修改或使用模型参数。

- [x] **Step 6: 为 AgentCore 采用注册设置写红测试**

  在 `tests/agent.test.ts` 建立 Runtime socket，发送合法 `sdk.hello` 与 `page.register` 的 `agent/flash/thinking=true` 设置。等待 `task.offered` 后接受任务；断言运行上下文的 `options` 等于该对象，而非 `demoRuntimeTask.options`。

- [x] **Step 7: 在 Server 注册阶段把设置传入任务**

  将 `offerSeededTask(socketId, scenario)` 改为接收 `execution: RunOptions`，并在 `page.register` 分支以 `message.execution` 调用它。`taskForScenario` 继续仅产生 Fixture session；不要再让 `demoRuntimeTask.options` 覆盖注册设置。

- [x] **Step 8: 运行聚焦验证**

  Run:

  ```bash
  rtk npx vitest run tests/runtime-protocol.test.ts tests/runtime-client.test.ts tests/agent.test.ts
  rtk npx tsc --noEmit
  ```

  Expected: 通过；未知模型或缺少字段的 Runtime 注册仍被拒绝且不创建任务。

### Task 2: Shadow DOM 悬浮启动器与执行设置浮框

**Files:**

- Create: `src/web/sdk-runtime/ExecutionSettings.ts`
- Modify: `src/web/sdk-runtime/CollaborationOverlay.ts`
- Modify: `src/web/sdk-runtime/iife-entry.ts`
- Modify: `tests/collaboration-overlay.test.ts`
- Modify: `tests/runtime-client.test.ts`

- [x] **Step 1: 写浮动初始态红测试**

  在 `tests/collaboration-overlay.test.ts` 实例化 Overlay，断言：

  ```ts
  expect(root.querySelector('[data-maycur-ai-launcher="true"]')).not.toBeNull()
  expect(root.querySelector('[data-maycur-ai-panel="true"]')).toBeNull()
  expect(root.querySelector('[data-maycur-ai-overlay="true"]')).toBeNull()
  ```

  并断言启动器为 `button`，可访问名是“打开 AI 协作”。

- [x] **Step 2: 运行 Overlay 测试确认失败**

  Run: `rtk npx vitest run tests/collaboration-overlay.test.ts`

  Expected: 当前实现只有常驻 `[data-maycur-ai-overlay]` aside。

- [x] **Step 3: 创建无依赖的 ExecutionSettings 组件**

  `ExecutionSettings` 只创建三个原生控件：模式 `<select aria-label="执行模式">`、模型 `<select aria-label="模型">`、`<input type="checkbox" aria-label="启用思考">`；默认 `scripted / deepseek-v4-pro / false`。

  它暴露：

  ```ts
  getValue(): RuntimeExecutionOptions
  setDisabled(disabled: boolean): void
  ```

  不读取 localStorage、不调用 WebSocket、不定义模型以外的配置项。

- [x] **Step 4: 将 Overlay 改为 launcher + 可收起浮框**

  `CollaborationOverlay` 在同一 ShadowRoot 内：

  - 始终创建 `button[data-maycur-ai-launcher="true"]`，固定右下角、圆形、最高 z-index；
  - 启动器点击调用 `open()`，创建 `aside[data-maycur-ai-panel="true"]`，定位在右下启动器上方，宽度 360px；
  - panel 提供 `button[aria-label="关闭 AI 协作"]`，点击 `close()` 移除 panel 但不销毁 RuntimeClient；
  - 任务 `running` 时启动器设置 `data-task-state="running"`，panel 收起后仍可再次展开；
  - 尚未启动时 panel 显示 ExecutionSettings 和“开始协作”；任务开始后禁用 settings，显示只读设置摘要、任务内容和既有活动/候选/接管 UI。

  保留 `renderOffer`、`appendActivity`、`renderCandidate`、`setTaskState` 的公有语义；仅让它们在 panel 打开时渲染，关闭期间保留数据以便重开。

- [x] **Step 5: 将开始回调改为携带设置**

  把 Overlay 构造回调从 `() => void` 改为 `(execution: RuntimeExecutionOptions) => void`。`iife-entry.ts` 在开始时用该 execution 构造 `RuntimeClient`。收到 `task.failed` 或任务完成后解锁设置；关闭 panel 不调用 `releaseClient()`。

- [x] **Step 6: 写并运行浮框行为绿测试**

  在 `tests/collaboration-overlay.test.ts` 覆盖：启动器点击才创建 panel；关闭移除 panel、保留 launcher；设置默认值与用户修改值正确传回；运行态关闭/重开仍显示状态；开始后三个控件 disabled。

  Run: `rtk npx vitest run tests/collaboration-overlay.test.ts tests/runtime-client.test.ts`

  Expected: 通过；宿主 document 中只增加一个 Shadow root 根。

### Task 3: 真实书签路径、Demo 验收与端到端回归

**Files:**

- Modify: `src/web/runtime-demo.tsx`
- Modify: `tests/e2e/runtime-demo.spec.ts`
- Modify: `tests/e2e/runtime-injection.spec.ts`
- Modify: `README.md`
- Modify: `CONTEXT.md`

- [x] **Step 1: 让 `/runtime` 只模拟书签注入，不替代产品入口**

  保持 `runtime-demo.tsx` 的动态 IIFE 加载，且不传 `bootstrapToken`；更新页面 title 为“书签 Runtime 验收”。不在此文件 import SDK 源码、创建控制条或直接修改浮框状态。

- [x] **Step 2: 写 `/runtime` 的浮框 E2E 红测试**

  在 `tests/e2e/runtime-demo.spec.ts` 进入 `/runtime` 后先断言：启动器可见、`[data-maycur-ai-panel]` 为 0、没有 WebSocket Runtime 连接。点击“打开 AI 协作”，设置为 `agent / deepseek-v4-flash / true`，再点击“开始协作”；捕获发送的 `page.register` frame 并断言 execution 完整相等。

- [x] **Step 3: 运行新 E2E 确认失败**

  Run: `rtk npx playwright test tests/e2e/runtime-demo.spec.ts`

  Expected: 当前启动器不存在，或注册消息不包含 execution。

- [x] **Step 4: 完成并验证完整协作流程**

  在同一 E2E 中继续断言 `task.offered`、接收、`ready_for_submit`、主表和两条明细均填写、原生提交未发生。点击关闭 panel 后断言启动器仍存在；重新打开后断言可见“已准备好，请在页面中提交”。

  在 `tests/e2e/runtime-injection.spec.ts` 的静态与动态 IIFE 初始化均提供默认 execution options，并断言注入后是 launcher 而不是常驻侧栏。

- [x] **Step 5: 补齐用户书签和职责说明**

  README 增加本地 Demo bookmarklet：动态加载 `http://127.0.0.1:5173/dist/ai-page-runtime.iife.js` 并以免 Token `gatewayUrl` 调用 `init()`。生产 snippet 保持先获取短期 Token、内存传递与 query 脱敏约束。明确书签点击后的默认状态是收起启动器。

  CONTEXT 将 Web Runtime UI 从“侧栏”更正为“悬浮启动器 + 浮框”；将 `RuntimeExecutionOptions` 定义为 SDK 发起任务的用户选择、由 AgentCore 执行的参数，不是 SDK LLM 配置。

- [x] **Step 6: 运行全量验收**

  Run:

  ```bash
  rtk npm run build
  rtk npm test
  rtk npm run test:e2e
  rtk git diff --check
  ```

  Expected: 构建通过；M1 Harness 与已有 M2 注入、候选、接管、移动端回归均通过；Web `/runtime` 以浮框跑通 Agent 设置透传和完整 Fixture。不要提交 Git 变更。

## 完成记录

- 2026-08-25：三项任务均已完成；本地书签与 `/runtime` 复用同一 IIFE，启动器在运行中显示可访问状态与可见状态点。
- 历史验证记录：当时 `rtk npm run build`、`rtk npm test`（150 passed / 1 skipped）和 Chrome（21 passed）通过；这些数量已过时，当前结果以最近运行命令为准。
