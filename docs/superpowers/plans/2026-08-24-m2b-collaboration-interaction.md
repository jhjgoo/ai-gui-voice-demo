# M2b 协作交互 Implementation Plan

> 当前全文是 M2b 历史执行记录；后续已增加 workspace/run 控制、fallback/handoff、context/observability 和 compact workbench。旧测试数量与旧浮框布局不代表当前实现；以 [`../CURRENT-BASELINE-2026-09.md`](../CURRENT-BASELINE-2026-09.md) 为准。

> **协议出入：** 本历史计划中的 `session.patch/FormSession SessionCoordinator` 方案没有作为当前 SDK Runtime 协议保留；当前实现以通用 PageObservation、RuntimePageAction、candidate.request、WorkspaceJournal 和 Runtime 状态消息为准。相关段落仅记录当时被否决/替代的设计。

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

> **状态（2026-08-24）：已完成实现与自动验收。** Task 1–5 已先后经过规格与 Ponytail 质量复核；Task 6 新增 `tests/e2e/collaboration.spec.ts`，以真实浏览器闭合未接收不写入、2 候选确认、用户接管 observe-only 恢复，以及移动底部面板/Modal 共存。最后一次回归为 Vitest `137 passed / 1 skipped`、Playwright Chrome `17 passed`、build 与 `git diff --check` 均通过。默认验证为确定性脚本，不调用模型；没有虚构真实 Agent 模型手工验收。

**Goal:** 在已验收的 M2a 零侵入执行通道上，让用户在现有 SDK 注入 UI 中查看可验证活动、快速确认简单候选、回到原生表单处理复杂候选，并可随时暂停、接管和恢复。

**Architecture:** AgentCore 通过一个内存 `SessionCoordinator` 单写 canonical `FormSession`，把经过校验的快照和补丁下发给 SDK。M2b 扩展 M2a 已有的 IIFE root 和 open Shadow DOM，不创建第二个 SDK 根节点；SDK UI 只采集用户意图和展示证据，不直接改写会话。用户手改宿主 DOM 时，SDK 上报事实、使页面句柄过期并要求 AgentCore 重新观察。M2b 不增加语音、Adapter、百分比置信度、后端持久化或宿主业务 API。

**Tech Stack:** M2a 的 TypeScript、Zod、原生 DOM/Shadow DOM、Vitest、Playwright。

---

## 已确认的 Generic Runtime 接管边界

M2b 的 Generic Runtime 只能报告「哪个页面元素发生了用户输入/变更」，不能把它臆测为业务 `fieldCode`。因此「继续」的最小安全语义是：AgentCore 先请求一次新的观察、展示结果，然后保持 `waiting_user`；不得复用被中止的脚本/模型循环，也不得在这次恢复中自动下发新的写操作。M3 Adapter 能提供稳定字段语义后，才讨论针对未受接管字段的重新规划和继续填写。

这不是功能缺失，而是用户优先边界：在没有页面业务映射时，自动继续存在覆盖用户修改的风险。

## Repository map

```text
src/
├── shared/
│   ├── protocol.ts
│   └── runtime-protocol.ts              # 扩展确认、补丁、接管、活动流消息
├── server/
│   ├── session-coordinator.ts           # 新增：canonical session 单写与 patch
│   ├── execution-channel.ts
│   └── agent.ts
└── web/sdk-runtime/
    ├── RuntimeClient.ts
    ├── CollaborationOverlay.ts          # 新增：扩展已有 root 的面板/活动流
    ├── CandidatePrompt.ts                # 新增：≤4 快捷确认与 >4 页面引导
    └── UserTakeoverDetector.ts           # 新增：捕获宿主 input/change
tests/
├── session-coordinator.test.ts
├── collaboration-overlay.test.ts
├── user-takeover-detector.test.ts
└── e2e/collaboration.spec.ts
```

### Task 1: 明确协作消息和 Session Patch 的数据边界（已完成）

**Files:**

- Modify: `src/shared/runtime-protocol.ts`
- Test: `tests/runtime-protocol.test.ts`

- [x] **Step 1: 写失败的协作协议测试。**

```ts
it('accepts a server-authored session patch', () => {
  expect(runtimeMessageSchema.parse({
    protocolVersion: 2, messageId: 'm-3', type: 'session.patch',
    sessionId: 's-1', baseRevision: 1, revision: 2,
    payload: { ops: [{ type: 'set-status', status: 'waiting_user' }] },
  }).type).toBe('session.patch')
})

it('rejects a client attempt to send session.patch', () => {
  expect(() => sdkToCoreMessageSchema.parse({
    protocolVersion: 2, messageId: 'm-4', type: 'session.patch', payload: {},
  })).toThrow()
})
```

- [x] **Step 2: 运行测试并确认失败。**

Run: `npm test -- tests/runtime-protocol.test.ts`

Expected: FAIL，M2a 协议没有 `session.patch`。

- [x] **Step 3: 添加最小判别分支和方向校验。**

新增但只新增以下消息：

```ts
// AgentCore → SDK
// session.patch { sessionId, baseRevision, revision, ops }
// activity.append { sessionId, activity: { id, kind, text, at } }
// candidate.request { sessionId, confirmationId, label, options, target? }

// SDK → AgentCore
// user.confirmation { sessionId, confirmationId, value }
// user.takeover { sessionId, pageId, pageRevision, eventType, target: { elementId, name? } }
// task.resume { sessionId }
```

`ops` 仅允许 `set-status`、`set-field`、`set-confirmation`。`candidate.request.options` 必须至少 1 个并包含稳定 `id` 与用户可读 `label`；`target` 可选且只使用 M2a 的 `ElementHandle`。分别导出 `coreToSdkMessageSchema` 和 `sdkToCoreMessageSchema`，防止 SDK 构造 `session.patch`。

- [x] **Step 4: 验证协议通过。**

Run: `npm test -- tests/runtime-protocol.test.ts`

Expected: PASS，错误方向、base revision 缺失、空候选和未知 patch op 都被拒绝。

### Task 2: 以 SessionCoordinator 保持 AgentCore 单写（已完成）

**Files:**

- Create: `src/server/session-coordinator.ts`
- Test: `tests/session-coordinator.test.ts`
- Modify: `src/server/agent.ts`
- Modify: `src/server/server.ts`
- Modify: `src/server/execution-channel.ts`

- [x] **Step 1: 写失败的 canonical session 测试。**

```ts
import { expect, it } from 'vitest'
import { SessionCoordinator } from '../src/server/session-coordinator.js'

it('applies a confirmation once and emits a revisioned patch', () => {
  const coordinator = new SessionCoordinator(fixtureSession)
  coordinator.registerConfirmation({ id: 'project', fieldCode: 'project' })
  const patch = coordinator.confirm('project', '客户 A 交付项目')
  expect(patch).toMatchObject({ baseRevision: 1, revision: 2 })
  expect(coordinator.snapshot().fields.find((f) => f.fieldCode === 'project')?.value)
    .toBe('客户 A 交付项目')
  expect(() => coordinator.confirm('project', 'other')).toThrow('already resolved')
})
```

添加接管用例：`takeover(pageRevision)` 会将 session 状态改为 `waiting_user`、产生 `set-status` patch，并返回 `true`；重复或较旧 revision 返回 `false`。

- [x] **Step 2: 运行失败测试。**

Run: `npm test -- tests/session-coordinator.test.ts`

Expected: FAIL，模块不存在。

- [x] **Step 3: 实现最小协调器。**

`SessionCoordinator` 只持有一个深拷贝 session、已注册 confirmation 的 `Map` 和最后接管的 page revision。实现：

```ts
snapshot(): FormSession
registerConfirmation(definition): void
confirm(confirmationId, value): SessionPatch
takeover(pageRevision: number): SessionPatch | null
resume(): SessionPatch
```

所有变更在服务端递增 `revision` 并返回 patch；不得让 SDK 传入完整 `FormSession` 或任意 fieldCode。`resume()` 只能处理 `waiting_user`，并要求 AgentCore 先请求 observe。Generic Runtime 收到观察结果后必须回到 `waiting_user` 并追加「已重新观察，请继续填写或发起新任务」活动；不得恢复旧 Agent/脚本循环或自动发送新的写操作。无需数据库、事件溯源、冲突合并或多会话锁。

- [x] **Step 4: 接入现有执行流。**

AgentCore 收到 `user.confirmation` 时调用 `confirm()`、先下发 `session.patch`，再决定继续工具循环；收到 `user.takeover` 时调用 `takeover()`、发 `task.paused` 与 `activity.append`，中止/清空当前 gateway 队列。收到 `task.resume` 时调用 `resume()`、下发 patch 后强制先发 `page.observe.request`；Generic Runtime 回传该观察后保持等待用户。

`ExecutionChannel` 只把 SDK 的方向正确消息交给 AgentCore；不解释 fieldCode、候选或 Session 业务含义。

- [x] **Step 5: 验证核心状态机。**

Run:

```bash
npm test -- tests/session-coordinator.test.ts tests/agent.test.ts
```

Expected: PASS，重复确认、旧 revision 接管和未重新观察的恢复都被拒绝。

### Task 3: 构建 SDK 自有的 Shadow DOM 协作 UI（已完成）

**Files:**

- Create: `src/web/sdk-runtime/CollaborationOverlay.ts`
- Create: `src/web/sdk-runtime/CandidatePrompt.ts`
- Modify: `src/web/sdk-runtime/RuntimeClient.ts`
- Test: `tests/collaboration-overlay.test.ts`

- [x] **Step 1: 写失败的 UI 状态测试。**

在 DOM 环境测试中创建 overlay，断言：初始只可见「开始协作」；收到 `task.offered` 后显示任务摘要和「接收并执行」；收到 `activity.append` 后显示文字但不包含任何 `reasoning` 属性；收到 `task.ready_for_submit` 后显示「已准备好，请在页面中提交」。

- [x] **Step 2: 运行失败测试。**

Run: `npm test -- tests/collaboration-overlay.test.ts`

Expected: FAIL，模块不存在。

- [x] **Step 3: 用原生 DOM 扩展现有单一 Overlay。**

`iife-entry.ts` 继续在 `document.body` 追加唯一的 `data-maycur-ai-runtime` root 和现有 open `ShadowRoot`；`CollaborationOverlay` 接收该 ShadowRoot，仅替换其内部最小 M2a 控件。Web 用 `matchMedia('(min-width: 768px)')` 决定右侧侧栏，其他视口使用底部抽屉；不引入 UI 库、第二个 SDK root 或第二套 React root。公开最少方法：

```ts
renderOffer(summary: string, onAccept: () => void): void
appendActivity(text: string): void
renderCandidate(request: CandidateRequest, onConfirm: (value: unknown) => void): void
setTaskState(state: 'idle' | 'running' | 'paused' | 'ready'): void
destroy(): void
```

活动项最多保留 20 条，超出时删除最旧 DOM 节点；它们只接受服务端定义的 `kind/text/at`，没有展示原始模型消息的入口。`RuntimeClient` 负责把方向正确的消息转为这些调用。

- [x] **Step 4: 验证 UI。**

Run: `npm test -- tests/collaboration-overlay.test.ts`

Expected: PASS，且宿主页面 DOM（除 SDK 根节点）没有被 UI 修改。

### Task 4: 实现候选的两种最小交互（已完成）

**Files:**

- Modify: `src/web/sdk-runtime/CandidatePrompt.ts`
- Modify: `src/web/sdk-runtime/CollaborationOverlay.ts`
- Test: `tests/collaboration-overlay.test.ts`

- [x] **Step 1: 写失败的候选行为测试。**

```ts
it('renders no more than four options as quick choices', () => {
  overlay.renderCandidate({ options: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }] }, onConfirm)
  expect(root.querySelectorAll('button[data-candidate-id]')).toHaveLength(2)
})

it('guides rather than recreates the native picker for five options', () => {
  overlay.renderCandidate({ options: Array.from({ length: 5 }, option) , target: handle }, onConfirm)
  expect(root.textContent).toContain('请在表单中选择')
  expect(root.querySelectorAll('button[data-candidate-id]')).toHaveLength(0)
})
```

- [x] **Step 2: 运行失败测试。**

Run: `npm test -- tests/collaboration-overlay.test.ts`

Expected: FAIL，当前没有候选阈值逻辑。

- [x] **Step 3: 实现阈值与页面引导。**

选项数 `<= 4` 时只渲染 label 卡片，点击一次即禁用卡片并调用 `onConfirm(id)`；不在 SDK 保存值。选项数 `> 4` 时，不复制搜索、分页或选择组件：调用 `PageRuntime.highlight(handle)` 与 `scrollIntoView`，显示「请在表单中选择：{label}」。当用户在原生字段产生接管事件时，由 Task 5 的流程暂停并重新观察。

如果大候选缺少 `target`，显示「请在当前表单中完成选择」并保持任务暂停；不要猜 Selector 或回退成聊天询问。M2a 还没有 `PageRuntime.highlight()`，本任务须新增一个最小公开方法：仅解析当前 revision 的既有 opaque handle、调用原生 `scrollIntoView()`，并在 SDK Shadow DOM 内绘制临时高亮；遇到旧 handle 只返回 `stale`，绝不寻找新 Selector。

- [x] **Step 4: 验证候选交互。**

Run: `npm test -- tests/collaboration-overlay.test.ts`

Expected: PASS；5 个候选不会在协作层重建业务选择器。

### Task 5: 实现用户接管检测与恢复前重新观察（已完成）

**Files:**

- Create: `src/web/sdk-runtime/UserTakeoverDetector.ts`
- Modify: `src/web/sdk-runtime/RuntimeClient.ts`
- Modify: `src/web/sdk-runtime/PageRuntime.ts`
- Test: `tests/user-takeover-detector.test.ts`
- Modify: `tests/page-runtime.test.ts`

- [x] **Step 1: 写失败的归因测试。**

```ts
it('reports a trusted user input outside the SDK action window', () => {
  detector.start()
  input.dispatchEvent(new Event('input', { bubbles: true }))
  expect(onTakeover).toHaveBeenCalledWith(expect.objectContaining({ eventType: 'input' }))
})

it('does not report an SDK-owned action', () => {
  detector.withAiAction(() => input.dispatchEvent(new Event('input', { bubbles: true })))
  expect(onTakeover).not.toHaveBeenCalled()
})
```

- [x] **Step 2: 运行失败测试。**

Run: `npm test -- tests/user-takeover-detector.test.ts`

Expected: FAIL，模块不存在。

- [x] **Step 3: 实现捕获监听和失效处理。**

`UserTakeoverDetector` 在 `document` 的 capture phase 监听 `input`、`change`。`withAiAction(fn)` 只在同步执行 `PageRuntime.execute()` 时增加内部计数；计数为 0 的事件调用 `onTakeover`。将 `event.isTrusted` 写入诊断字段但不要把它作为唯一条件，以保证自动化测试可覆盖。

`PageRuntime.invalidateForUserTakeover()` 递增 page revision、清理临时 element map 并返回被修改 element 的内部 id/name。`RuntimeClient` 发送 `user.takeover` 后禁用「继续」以外的 Agent 操作；服务端 `task.paused` 到达后展示「已暂停，页面由你接管」。

- [x] **Step 4: 实现恢复规则并验证。**

点击「继续」仅发送 `task.resume`。客户端在收到其后的 `tool.request(page.observe.request)` 前不得执行任何旧 `tool.request(page.execute.request)`；服务端测试断言恢复后的第一条工具消息是 observe，并且该观察完成后不会自动发送新的写动作。

Run:

```bash
npm test -- tests/user-takeover-detector.test.ts tests/page-runtime.test.ts tests/agent.test.ts
```

Expected: PASS；手改后的旧 handle 得到 `stale`，不会被 AI 覆盖。

补充竞态证据：`tests/agent.test.ts` 以真实 Runtime WebSocket 制造「旧 `page.execute.request` 已发出、用户接管、其 `tool.result` 迟到」；迟到结果在 `paused` 和 `resuming` 窗口都会按已标记 requestId 一次性消费并安全丢弃，不会 resolve 新 observe 或关闭连接；重复同一结果会按未知请求拒绝。`tests/e2e/collaboration.spec.ts` 进一步验证客户端对接管后送达的旧写请求回传 `uncertain` 而不触碰宿主标题，随后仍可完成 observe-only resume。

### Task 6: 用端到端证据闭合协作路径（已完成）

**Files:**

- Create: `tests/e2e/collaboration.spec.ts`
- Modify: `README.md`
- Modify: `CONTEXT.md`

- [x] **Step 1: 写 Playwright 用例。**

1. 任务先 `task.offered`，未点击「接收并执行」前宿主表单值不变化；接收后脚本模式完成填写。
2. 2 个项目候选在 SDK 侧栏以快捷卡片出现；点击其中一个后，表单显示 AgentCore `session.patch` 的值。
3. Agent 填写标题后，用户直接编辑标题；侧栏显示暂停，旧工具请求不再写入；点击继续后第一条工具调用是 observe，之后任务仍保持等待用户且不再下发写动作，标题保留用户值。

在移动 viewport 重跑第 1 个用例，断言协作容器位于底部且宿主 Modal 仍可操作。

- [x] **Step 2: 运行 E2E 并确认首次失败。**

Run: `npm run test:e2e -- collaboration.spec.ts`

实际 RED：`candidate` 场景走普通脚本，SDK 侧栏不存在候选卡。随后只增加 Demo AgentCore 内部 fixture：页面 URL 选择固定 scenario，不开放 SDK/宿主/HTTP 的 `FormSession` 创建入口。

- [x] **Step 3: 完成最小缺口后运行所有验证。**

Run:

```bash
npm run build
npm test
npm run test:e2e
```

Expected: 全部 PASS；M1 Harness 和 M2a 测试仍通过，且默认 E2E 不调用真实模型。

**真实 Agent 模型手工验证不属于本次完成证据。** `/` 的 M2 Runtime 没有模型选择 UI；模型/思考开关是 M1 `/harness` 调试能力。本期未调用外部模型，也不把未执行的手工验证写成通过。

- [x] **Step 5: 不提交代码。**

用户自行提交 Git。只报告变化与真实验证结果。

## M2b exit checklist

- [x] `session.patch` 只能由 AgentCore 发出，SDK 只提交用户事实。
- [x] Web 侧栏和 H5 底部面板均由 SDK Shadow DOM 注入。
- [x] 至多 4 个候选可在协作区快捷确认；更多候选回到原生表单。
- [x] 活动流只有可验证事件，不含模型原始思维链。
- [x] 用户手改立即使旧页面句柄失效、暂停任务；恢复前强制重新观察，Generic Runtime 不会自动恢复写操作。
- [x] 不引入语音、Adapter、模型置信度百分比、宿主业务 API 或自动提交。
