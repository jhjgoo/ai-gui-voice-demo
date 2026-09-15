# M2a Closeout and M2b Handoff Plan

> 当前全文是阶段交接历史记录；M2b 已实施，后续 M2D、fallback、workspace/context、observability 与 compact workbench 已扩展当前实现。状态以 [`../CURRENT-BASELINE-2026-09.md`](../CURRENT-BASELINE-2026-09.md) 为准。

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 固化 M2a 零侵入 Runtime 的已验证基线，并以不覆盖用户修改的 Generic Runtime 边界启动 M2b 协作交互。

**Architecture:** M2a 的默认 `/` 保持为无 SDK 依赖的宿主页，`/harness` 保持 M1 回归链路。M2b 只扩展同一个 IIFE root、WebSocket V2 和 AgentCore 单写会话，不恢复 iframe 工具桥，也不把 Generic DOM 事实伪造成业务字段语义。

**Tech Stack:** TypeScript、Zod、原生 DOM/Shadow DOM、Node `ws`、Vitest、Playwright。

---

## 基线与唯一实现计划

- M2a 的实现记录和退出条件：[`2026-08-24-m2a-zero-intrusion-runtime.md`](./2026-08-24-m2a-zero-intrusion-runtime.md)。
- M2b 的逐任务、逐测试实现计划：[`2026-08-24-m2b-collaboration-interaction.md`](./2026-08-24-m2b-collaboration-interaction.md)。
- 架构约束：[`2026-08-24-zero-intrusion-sdk-runtime-design.md`](../specs/2026-08-24-zero-intrusion-sdk-runtime-design.md)。

本文件只记录阶段切换和验收门槛，避免复制第二份 M2b 实现步骤。

### Task 1: 锁定 M2a 运行时基线

**Files:**

- Verify: `src/shared/runtime-protocol.ts`
- Verify: `src/server/execution-channel.ts`
- Verify: `src/server/server.ts`
- Verify: `src/web/sdk-runtime/iife-entry.ts`
- Verify: `tests/e2e/runtime-injection.spec.ts`

- [x] **Step 1: 验证构建同时输出宿主页、Harness 和 IIFE。**

Run:

```bash
rtk npm run build
rtk ls dist/index.html dist/harness.html dist/agent.html dist/ai-page-runtime.iife.js
```

Expected: 所有命令退出码为 0，且 4 个构建产物存在。

- [x] **Step 2: 验证静态与动态注入不依赖宿主桥。**

Run:

```bash
rtk npm run test:e2e -- runtime-injection.spec.ts
```

Expected: 两个用例均完成 5 个主表字段和 2 条 Modal 明细，默认页没有 AI iframe 或 host bridge，且原生提交未触发。

- [x] **Step 3: 验证 M1 Harness 没有被删除。**

Run:

```bash
rtk npm run test:e2e -- expense-flow.spec.ts
```

Expected: Harness 的 iframe/SSE/HTTP 回归用例通过；该通道只存在于 `/harness`。

### Task 2: 以文档固定接入和安全边界

**Files:**

- Modify: `README.md`
- Modify: `CONTEXT.md`
- Modify: `docs/superpowers/specs/2026-08-24-two-track-roadmap.md`
- Modify: `docs/superpowers/specs/2026-08-24-zero-intrusion-sdk-runtime-design.md`
- Modify: `docs/superpowers/plans/2026-08-24-m2a-zero-intrusion-runtime.md`

- [x] **Step 1: 记录两个 URL 和 M2a 接入方式。**

`README.md` 必须把 `/` 定义为 M2a 无侵入宿主页，把 `/harness` 定义为 M1 回归页；同时给出正式 `<script>` 与动态 `document.createElement('script')` 的同一 IIFE 示例。

- [x] **Step 2: 记录 Token、Origin 与模型边界。**

M2a 要求 `MAYCUR_ALLOWED_ORIGIN` 和至少 32 字节的 `MAYCUR_RUNTIME_BOOTSTRAP_TOKEN`；M1 的 DeepSeek 模型/思考调试不能被描述成 M2a SDK 能力。

- [x] **Step 3: 记录当时的 M2a 完成与 M2b 未开始状态。**（历史记录；M2b 后续已完成）

Roadmap、设计文档和 ubiquitous language 必须一致：M2a、M2b 已通过当时的自动验收，后续实现已增加 M2D、fallback、workspace/context、observability 与 compact workbench；没有 Adapter 的 Generic Runtime 不允许将用户输入映射为 `fieldCode`。当前阶段状态见 `CURRENT-BASELINE-2026-09.md`。

### Task 3: 按安全边界实施 M2b

**Files:**

- Implement: `docs/superpowers/plans/2026-08-24-m2b-collaboration-interaction.md` 中列出的文件和测试。

- [ ] **Step 1: 先执行 M2b Task 1–2，建立方向受限协议和 AgentCore 单写会话。**

Run:

```bash
rtk npm test -- tests/runtime-protocol.test.ts tests/session-coordinator.test.ts tests/agent.test.ts
```

Expected: SDK 不能发送 `session.patch`；重复候选确认和旧 revision 接管均被拒绝。

- [ ] **Step 2: 再执行 M2b Task 3–5，扩展唯一 SDK root 并实现候选/接管。**

Run:

```bash
rtk npm test -- tests/collaboration-overlay.test.ts tests/user-takeover-detector.test.ts tests/page-runtime.test.ts
```

Expected: 页面只保留一个 SDK root；超过 4 个候选回到原生表单；用户接管后旧 handle 为 `stale`。

- [ ] **Step 3: 用 M2b E2E 关闭 Generic Runtime 的恢复边界。**

Run:

```bash
rtk npm run test:e2e -- collaboration.spec.ts
```

Expected: 恢复后的第一条工具请求为 observe；该观察完成后仍保持等待用户，不自动下发写操作或覆盖用户值。

- [ ] **Step 4: 执行全量回归，不提交代码。**

Run:

```bash
rtk npm run build
rtk npm test
rtk npm run test:e2e
rtk git diff --check
```

Expected: 所有命令退出码为 0。由用户自行提交 Git；执行者不得运行 `git commit`。
