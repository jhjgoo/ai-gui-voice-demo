# M2a 零侵入 SDK Runtime Implementation Plan

> 当前全文是 M2a 历史执行记录；后续 M2D、fallback、workspace/context 与协作工作台已扩展实现，当前总状态以 [`../CURRENT-BASELINE-2026-09.md`](../CURRENT-BASELINE-2026-09.md) 为准。

> **状态（2026-08-24）：** 已完成实现与自动验收。M1 iframe 链路已隔离至 `/harness`；默认 `/` 是无 SDK 依赖的宿主页。后续协作功能使用 [M2b 协作交互计划](./2026-08-24-m2b-collaboration-interaction.md)，不在本计划继续扩展。

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 用同页 IIFE SDK 和受认证 WebSocket 替换 M1 的 iframe/宿主工具桥，使 AgentCore 能在用户确认后向当前页面下发受控页面工具。

**Architecture:** 保留 M1 的 `PageRuntime`、`ClientToolGateway` 和 AgentCore 工具语义，但不再让 iframe 或宿主中继。SDK 将 IIFE 注入当前 `document`，建立一个原生 WebSocket；服务器以一条连接登记 Active page，并在现有 gateway 有待执行工具时直接把请求推到该连接。M1 HTTP/SSE Harness 继续保留为回归入口，不被 M2a 修改或删除。

**Tech Stack:** TypeScript、React/Vite、原生浏览器 `WebSocket`、Node `ws`、Zod、Vitest、Playwright。

---

## 完成记录

- Task 1–4：V2 Runtime 协议、单 Active page 路由、认证 WebSocket 和同页 IIFE 已实现。
- Task 5：默认 `/` 已移除 iframe/host bridge；M1 回归入口为 `/harness`；静态与动态注入共用 `dist/ai-page-runtime.iife.js`。
- Task 6：README 与 `CONTEXT.md` 已按实际入口、短期 Token 和动态 E2E 端口更新。M2a Runtime 只验证脚本化 Fixture；真实模型手工验证仍只属于 M1 Harness，因而不是本阶段退出条件。

## Repository map

```text
src/
├── shared/
│   ├── protocol.ts                    # 保留 M1 HTTP/SSE 协议
│   └── runtime-protocol.ts            # 新增：WebSocket 判别消息
├── server/
│   ├── execution-channel.ts           # 新增：单连接 Active-page 路由
│   ├── server.ts                      # 新增 WebSocket upgrade 与 Runtime 路由
│   └── agent.ts                       # 用 channel 驱动现有 ClientToolGateway
└── web/
    ├── sdk-runtime/
    │   ├── RuntimeClient.ts           # 新增：连接、协议校验、工具执行
    │   ├── iife-entry.ts              # 新增：window.MaycurAiPageRuntime.init
    │   └── PageRuntime.ts             # 复用：观察、操作和 Safety Gateway
    └── main.tsx                       # 删除 M1 专用 host tool bridge 的接入
tests/
├── runtime-protocol.test.ts
├── execution-channel.test.ts
├── runtime-client.test.ts
└── e2e/runtime-injection.spec.ts
vite.config.ts                          # 输出 IIFE bundle
package.json                            # 增加 ws 与 @types/ws
```

### Task 1: 定义不混入 M1 的 Runtime 协议

**Files:**

- Create: `src/shared/runtime-protocol.ts`
- Test: `tests/runtime-protocol.test.ts`

- [ ] **Step 1: 写失败的协议边界测试。**

```ts
import { expect, it } from 'vitest'
import { runtimeMessageSchema } from '../src/shared/runtime-protocol.js'

it('accepts an AgentCore tool request for the active page only', () => {
  expect(runtimeMessageSchema.parse({
    protocolVersion: 2, messageId: 'm-1', type: 'tool.request',
    sessionId: 's-1', pageId: 'p-1', requestId: 'r-1', pageRevision: 3,
    payload: { command: { type: 'page.observe.request', payload: {} } },
  }).type).toBe('tool.request')
})

it('rejects a task acceptance without task and page identity', () => {
  expect(() => runtimeMessageSchema.parse({
    protocolVersion: 2, messageId: 'm-2', type: 'task.accepted',
    payload: {},
  })).toThrow()
})
```

- [ ] **Step 2: 运行测试并确认失败。**

Run: `npm test -- tests/runtime-protocol.test.ts`

Expected: FAIL，原因是 `runtime-protocol.ts` 尚不存在。

- [ ] **Step 3: 实现最小的 Zod 判别联合。**

导出单一 `runtimeMessageSchema` 和推导类型，不为消息手写重复 interface。定义以下精确分支：

```ts
const base = z.object({
  protocolVersion: z.literal(2),
  messageId: z.string().min(1),
})

// sdk.hello { sdkVersion, page: { url, title, viewport } }
// page.register { pageId }
// page.registered { pageId }
// task.offered { taskId, summary }
// task.accepted | task.declined { taskId, pageId }
// session.assigned { session: formSessionSchema }
// tool.request { sessionId, pageId, requestId, pageRevision, command }
// tool.result { sessionId, pageId, requestId, pageRevision, result }
// task.paused | task.resumed | task.failed | task.ready_for_submit
```

`command` 只允许已有 `toolRequestMessageSchema` 的 `type/payload`，`result` 只允许已有 `toolResultMessageSchema` 的 `type/payload`。不要在 M2a 定义 `session.patch`、候选确认或接管消息，它们属于 M2b。

- [ ] **Step 4: 验证协议。**

Run: `npm test -- tests/runtime-protocol.test.ts`

Expected: PASS，且非法版本、缺失 `pageId`、错误 Tool 类型均被拒绝。

### Task 2: 先为 Active page 路由写单元测试

**Files:**

- Create: `src/server/execution-channel.ts`
- Test: `tests/execution-channel.test.ts`

- [ ] **Step 1: 写失败的单页绑定测试。**

```ts
import { expect, it, vi } from 'vitest'
import { ExecutionChannel } from '../src/server/execution-channel.js'

it('sends tools only after the user accepts the offered task', () => {
  const send = vi.fn()
  const channel = new ExecutionChannel()
  channel.register('socket-1', 'p-1', send)
  expect(channel.offer('s-1', 'task-1', '填写费用报销单')).toBe(true)
  expect(channel.sendTool('s-1', { requestId: 'r-1' })).toBe(false)
  expect(channel.accept('socket-1', 'task-1')).toBe(true)
  expect(channel.sendTool('s-1', { requestId: 'r-1' })).toBe(true)
  expect(send).toHaveBeenCalledTimes(3)
})
```

添加第二个用例：另一个 socket 注册相同 session 后，只有已接受 task 的连接为 Active page；`close(socketId)` 会释放 session 并让后续 `sendTool` 返回 `false`。

- [ ] **Step 2: 运行失败测试。**

Run: `npm test -- tests/execution-channel.test.ts`

Expected: FAIL，模块不存在。

- [ ] **Step 3: 实现一个无依赖路由类。**

`ExecutionChannel` 仅维护 `Map<socketId, Connection>`、`Map<taskId, OfferedTask>` 和 `Map<sessionId, socketId>`。暴露：

```ts
register(socketId, pageId, send): void
offer(sessionId, taskId, summary): boolean
accept(socketId, taskId): boolean
sendTool(sessionId, message): boolean
receiveResult(socketId, message): ToolResultMessage | null
close(socketId): string | null
```

`accept` 必须验证 offer 的 session、socket 已注册的 page 和尚无其他 Active page；成功时先 `session.assigned`，再允许 `sendTool`。`sendTool` 找不到 Active page 时返回 `false`，不得排队、轮询或广播。`close` 只释放关联 session，由上层暂停任务。

- [ ] **Step 4: 验证通过。**

Run: `npm test -- tests/execution-channel.test.ts`

Expected: PASS。

### Task 3: 接入 WebSocket 和 AgentCore，不破坏 M1 Harness

**Files:**

- Modify: `package.json`
- Modify: `src/server/server.ts`
- Modify: `src/server/agent.ts`
- Test: `tests/agent.test.ts`

- [ ] **Step 1: 写失败的 server/channel 集成测试。**

在 `tests/agent.test.ts` 增加用例：连接 Runtime 后，在接收 `task.offered` 前不产生工具请求；发送合法 `task.accepted` 后，脚本模式的第一条 `tool.request` 是 `page.observe.request`；将匹配 `tool.result` 写回后，gateway 的 pending 请求被 resolve。测试构造 server 时传入固定 token 校验函数 `() => true`，不依赖真实 Token。

- [ ] **Step 2: 运行测试并确认失败。**

Run: `npm test -- tests/agent.test.ts`

Expected: FAIL，当前 server 没有 Runtime WebSocket。

- [ ] **Step 3: 最小化添加服务端依赖和 Upgrade 路由。**

运行：

```bash
npm install ws
npm install -D @types/ws
```

在 `server.ts` 用 `new WebSocketServer({ noServer: true })` 处理唯一 `/runtime?token=...` upgrade。Token 校验由 `createAgentServer({ validateBootstrapToken })` 注入；Demo 默认只接受 `demo-bootstrap-token`，生产接入替换该函数。不要把 token 写入日志、Health 响应或 WebSocket 回包。

消息处理顺序固定为：`sdk.hello` → `page.register` → `task.accepted` → `tool.result`。顺序、Zod 校验、页面/会话/requestId 不匹配时关闭 socket（code `1008`）。`task.declined` 和 socket close 令对应 `gateway.abort(sessionId, new Error('Execution channel unavailable'))`，AgentCore 发出 `task.paused`，不尝试切换到 M1 HTTP 通道。

在 AgentCore 新增 `offerRuntimeTask(session, options, channel)`：创建既有 `RunContext` 后调用 `channel.offer(...)`；用户 accept 才调用既有 `run(context)`。将 Runtime `context.emit` 的 `tool.request` 分支改为 `channel.sendTool(sessionId, message)`，而不是把它写为 SSE。保留已有 `createRun` 和 HTTP 路由供 M1 使用。

为 Demo 添加只在进程启动时使用的 `seedRuntimeTask` 选项，默认载入已有费用报销 Fixture。它模拟未来 Main Agent 的内部 `offerRuntimeTask` 调用，使 SDK 注册后能收到 `task.offered`；SDK、宿主页面和公开 HTTP 均不得创建或传入 `FormSession`。

- [ ] **Step 4: 验证 server 不回归。**

Run:

```bash
npm test -- tests/agent.test.ts tests/tool-gateway.test.ts
npm run build
```

Expected: PASS；M1 的 HTTP/SSE 测试仍通过。

### Task 4: 让 SDK 自己拥有连接和页面工具

**Files:**

- Create: `src/web/sdk-runtime/RuntimeClient.ts`
- Create: `src/web/sdk-runtime/iife-entry.ts`
- Modify: `src/web/sdk-runtime/PageRuntime.ts`
- Test: `tests/runtime-client.test.ts`
- Modify: `vite.config.ts`

- [ ] **Step 1: 写失败的 RuntimeClient 测试。**

用一个最小 FakeSocket 验证：`start()` 发送 `sdk.hello` 与 `page.register`；收到 `tool.request` 时调用 stubbed `PageRuntime.observe()`；返回的 `tool.result` 保持相同 `sessionId/pageId/requestId/pageRevision`。再验证错误的 `pageId` 不会调用页面工具。

- [ ] **Step 2: 运行失败测试。**

Run: `npm test -- tests/runtime-client.test.ts`

Expected: FAIL，模块不存在。

- [ ] **Step 3: 实现客户端和全局初始化入口。**

实现以下窄 API：

```ts
export type RuntimeInit = {
  gatewayUrl: string
  bootstrapToken: string
  platformAdapter?: { load: () => Promise<unknown> }
}

export function init(config: RuntimeInit): { destroy(): void }
```

`init` 创建一个 `PageRuntime(document)` 和一个 `RuntimeClient`，并在 `window.MaycurAiPageRuntime` 上暴露它。M2a 仅在用户点击 Runtime 自己注入的「开始协作」按钮后创建 socket；不能在页面加载时自动连接。`destroy()` 关闭 socket、移除入口和所有 SDK DOM，但不触碰宿主表单。

收到 `tool.request` 时：校验消息 → 比对 Active `pageId` → 调用 `observe()` 或 `execute()` → 发送一条 `tool.result`。无论工具异常与否都按现有 result schema 回传；`PageRuntime` 继续拦截提交等禁止动作。`platformAdapter` 在 M2a 完全忽略，仅保留类型以避免后续破坏 `init` 兼容性。

用 Vite library build 输出 `dist/ai-page-runtime.iife.js`，格式为 `iife`，全局名 `MaycurAiPageRuntime`。不要用 iframe、React、`postMessage` 或额外 SDK Framework。

- [ ] **Step 4: 验证客户端与 Bundle。**

Run:

```bash
npm test -- tests/runtime-client.test.ts tests/page-runtime.test.ts
npm run build
```

Expected: PASS，`dist/ai-page-runtime.iife.js` 存在并声明全局 `MaycurAiPageRuntime`。

### Task 5: 删除 Demo 宿主的执行职责，并同时验证两种注入入口

**Files:**

- Modify: `src/web/main.tsx`
- Delete: `src/web/host-form/toolBridge.ts`
- Modify: `src/web/agent-frame.tsx`
- Modify: `src/web/agent-ui/AgentPanel.tsx`
- Create: `tests/e2e/runtime-injection.spec.ts`
- Modify: `tests/e2e/expense-flow.spec.ts`

- [ ] **Step 1: 写失败的 Playwright 场景。**

新增两个同样的脚本验证场景：

```ts
test('a static runtime script fills the form without a host bridge', async ({ page }) => {
  await page.goto('/')
  await page.addScriptTag({ path: 'dist/ai-page-runtime.iife.js' })
  await page.evaluate(() => window.MaycurAiPageRuntime.init({
    gatewayUrl: 'ws://127.0.0.1:8000/runtime', bootstrapToken: 'demo-bootstrap-token',
  }))
  await page.getByRole('button', { name: '开始协作' }).click()
  // 接收 task 后使用脚本模式，断言两条明细已保存且未提交。
})
```

第二个场景用 `document.createElement('script')` 动态添加同一文件，模拟书签入口，断言相同结果。两个场景都断言 `window` 上没有 `createHostToolBridge`，且页面中没有 `iframe[title="AI 协作"]`。

- [ ] **Step 2: 运行场景并确认失败。**

Run: `npm run test:e2e -- runtime-injection.spec.ts`

Expected: FAIL，旧 Demo 仍由 iframe 与 `toolBridge` 驱动。

- [ ] **Step 3: 删除旧宿主桥接职责。**

`main.tsx` 只渲染 `ExpenseForm`，不得 import `PageRuntime` 或 `toolBridge`。删除 `toolBridge.ts`。`AgentPanel` 和 `agent-frame.tsx` 从 M2a 页面执行路径移除；若保留作 M1 Harness，必须移动到 `/harness` 独立入口，不能在默认页面挂载。既有 M1 E2E 改为访问 `/harness`，M2a E2E 访问 `/`。

为 Demo 添加最小受控启动按钮：它只创建 Runtime 连接、显示 `task.offered` 的摘要和一个「接收并执行」按钮。这个 UI 由 SDK 自己创建，不能由 `ExpenseForm` 传 props、回调或业务数据。

- [ ] **Step 4: 跑完整验证。**

Run:

```bash
npm run build
npm test
npm run test:e2e
```

Expected: 全部 PASS；M1 Harness 与 M2a 两套 E2E 各自覆盖，默认页面没有 iframe 工具桥。

### Task 6: 更新运行说明并做手工通道验证

**Files:**

- Modify: `README.md`
- Modify: `CONTEXT.md`

- [ ] **Step 1: 在 README 说明两个明确入口。**

添加 `/harness`（M1 回归）和 `/`（M2a 同页 Runtime）的区别；给出静态 `<script>` 和动态注入的最小示例。明确 bootstrap token 是短期凭据，Demo token 不能复制到生产。

- [ ] **Step 2: 手工执行一次 Agent 推理。**

Run:

```bash
npm run dev:server
npm run dev:web
```

在 `/` 选择 Agent 推理、点击「开始协作」与「接收并执行」，记录模型、端到端耗时、工具调用数、终态与第一处失败层。若出现 `uncertain`、断线或用户接管，停止并记录；不得自动重试。

- [ ] **Step 3: 不提交代码。**

本仓库由用户自行提交。完成后仅报告验证命令与结果，不执行 `git commit`。

## M2a exit checklist

- [x] 同一 IIFE 同时支持静态脚本和动态书签注入。
- [x] 默认页面宿主不再承担工具执行、iframe 消息或会话同步。
- [x] WebSocket 只有用户启动后才建立，且工具只在接受任务后下发。
- [x] AgentCore 下发、SDK 执行、SDK 回传的工具链串行且全量 Zod 校验。
- [x] 页面工具保持 `stale / failed / uncertain / blocked` 的既有安全语义。
- [x] 提交仍被阻断，且 M1 Harness 的回归用例不退化。
