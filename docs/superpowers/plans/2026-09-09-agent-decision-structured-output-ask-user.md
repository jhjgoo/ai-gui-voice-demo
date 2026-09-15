# Agent Structured Decision、脚本兼容与 ask_user 实施计划

> **当前状态（2026-09-15）：** 这是早期分批实施计划，核心 Structured Decision、动作批次、`ask_user` 恢复和脚本隔离已由后续 Agent loop 稳定化计划扩展并纳入当前回归；当前问题呈现由 `AnchoredUserQuestionPrompt.ts` 承接，不再是旧 `UserQuestionPrompt`。复选框和文末 checkpoint 是历史记录，不代表当前功能缺失。当前事实以 `docs/superpowers/CURRENT-BASELINE-2026-09.md` 为准。

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 为 Agent 模式建立严格的结构化决策、可靠的批量动作和可恢复的人机问答，同时保持脚本模式的现有协议、执行链路和验收结果不变。

**Architecture:** Agent 模式的模型只返回一个 `AgentDecision` 结构化结果；AgentCore 将它编译为观察、批量页面动作、ask_user 或终态操作。页面 Runtime 继续只接收现有原子动作和批量页面动作，不接收模型原因字段。脚本模式继续直接运行 `ScriptedRunner`，不创建模型决策、不绑定 Agent schema、不触发 ask_user。

**Tech Stack:** TypeScript、Zod、LangChain JS `withStructuredOutput`（function-calling method）、现有 WebSocket Runtime Protocol、React/Shadow DOM 协作工作台、Vitest、Playwright、Langfuse JSONL/trace observer。

**Spec:** `docs/superpowers/CURRENT-BASELINE-2026-09.md`、当前对话中确认的 Agent Structured Output、脚本兼容和 ask_user 需求。

## Global Constraints

- `mode=scripted` 的 `ScriptedRunner`、`ScriptExecutionPort`、脚本 SSE/Runtime 协议和现有脚本 E2E 行为保持兼容。
- Agent schema 不得把业务字段、费用类型、金额、日期或表单默认值硬编码进 SDK Core。
- 页面提交、审批、付款、删除和发送仍然由用户完成；AgentDecision 不得生成这些动作。
- `reason` 只属于模型决策层，不进入 `page.execute.request` 或 `page.execute.batch.request` 的 Runtime payload。
- `ask_user` 只允许 Agent 模式使用；脚本模式的 `waitForUser` 继续使用现有活动和暂停语义。
- 所有新协议分支使用 Zod strict schema，并对未知字段失败；错误必须进入 `task.failed` 或 `waiting_user`，不能隐式变成 `ready_for_submit`。
- Langfuse 完整 prompt/output 捕获继续由 `LANGFUSE_CAPTURE_PROMPTS=1` 控制；密钥只从运行环境读取，不进入源码或测试。

## Current Evidence

- Trace `aa6ac67d-44f5-49df-b968-b6a141e8a756`：模型第 4 轮返回 `execute_page_actions`，但批量模型 schema、AgentCore 转换和 Runtime wire schema 的边界不一致，最终没有产生 `page.execute.batch.request`，run 失败。
- Trace `06e55766-bb6f-47f5-a510-2cbbb6c144ce`：模型第 18 轮 `finish_reason=stop`，输出明确要求用户补充金额；AgentCore 将“无 tool call”自动映射为 `task.ready_for_submit`。
- 现有脚本路径由 `AgentCore.runScripted()` 和 `ScriptedRunner` 驱动，与 Agent LangChain loop 可以完全分离。
- 现有 `CandidatePrompt`、`candidate.request` 和 `user.confirmation` 提供了选项确认基础，但服务端尚未完整处理确认消息并恢复 Agent。

## Planned Interfaces

### Agent decision schema

Create `src/shared/agent-decision.ts` with a strict discriminated union:

```ts
export const agentDecisionSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('observe') }).strict(),
  z.object({
    kind: z.literal('actions'),
    actions: z.array(z.object({ action: pageActionSchema, reason: z.string().trim().min(1).max(80) }).strict()).min(1).max(12),
  }).strict(),
  z.object({
    kind: z.literal('ask_user'),
    questionId: z.string().trim().min(1).max(80),
    question: z.string().trim().min(1).max(500),
    options: z.array(z.object({ id: z.string().trim().min(1).max(80), label: z.string().trim().min(1).max(160) }).strict()).max(6),
    allowFreeText: z.boolean(),
  }).strict(),
  z.object({ kind: z.literal('waiting_user'), message: z.string().trim().min(1).max(500) }).strict(),
  z.object({ kind: z.literal('ready_for_submit'), message: z.string().trim().min(1).max(500) }).strict(),
])
```

`actions[].action` is compiled to the existing Runtime payload. `reason` is retained in the Agent journal and activity diagnostics only. `ask_user` is compiled to a Runtime question event; it is not a DOM action.

### Runtime question protocol

Extend `src/shared/runtime-protocol.ts` with:

```ts
type UserQuestion = {
  type: 'user.question'
  sessionId: string
  questionId: string
  question: string
  options: Array<{ id: string; label: string }>
  allowFreeText: boolean
}

type UserAnswer = {
  type: 'user.answer'
  sessionId: string
  questionId: string
  value: string
  source: 'option' | 'free_text' | 'skip' | 'cancel'
}
```

Keep existing `candidate.request`/`user.confirmation` messages unchanged for compatibility. `user.question`/`user.answer` is the explicit Agent ask_user path and supports free text.

## Implementation Tasks

### Task 1: Add the shared AgentDecision schema

**Files:**
- Create: `src/shared/agent-decision.ts`
- Modify: `src/shared/protocol.ts` to re-export the shared decision types if server tests import from the protocol barrel
- Test: `tests/agent-decision.test.ts`

**Interfaces:**
- Produces: `agentDecisionSchema`, `AgentDecision`, `AgentActionDecision`, `AskUserDecision`
- Consumes: `pageActionSchema` from `src/shared/page-protocol.ts`

- [x] Write tests for all five decision kinds, unknown keys, empty action batches, and malformed nested/provider fields.
- [x] Run `npm test -- --run tests/agent-decision.test.ts`; the focused suite passes after implementation.
- [x] Implement the strict discriminated union exactly as specified above.
- [x] Run the focused test and confirm all decision shape tests pass: 8 passed.
- [x] Add a regression fixture for the observed malformed batch response containing `type2` and nested `reason`; parsing fails before Runtime.

### Task 2: Separate Agent planning from ScriptedRunner execution

**Files:**
- Modify: `src/server/agent.ts`
- Modify: `src/server/context-bound-agent-loop.ts`
- Test: `tests/agent.test.ts`, `tests/context-bound-agent-loop.test.ts`, `tests/server-observability.test.ts`

**Interfaces:**
- Consumes: `AgentDecision` from Task 1
- Produces: `runLangChain()` that invokes only in Agent mode; `runScripted()` remains unchanged; `runWith()` terminal handling distinguishes Agent decisions from scripted completion

- [ ] Add a regression test proving `runScripted()` never invokes the model, creates a model observer, or binds AgentDecision tools.
- [ ] Run the scripted test set and confirm the new isolation assertion fails with the current shared terminal path.
- [ ] Introduce an Agent-only `invokeDecision()` adapter using `baseModel.withStructuredOutput(agentDecisionSchema, { name: 'agent_decision', method: 'functionCalling', includeRaw: true })`.
- [ ] Keep `ScriptedRunner` on its existing `observe`, `execute`, `activity`, and `waitForUser` port.
- [ ] Make Agent natural termination explicit: `ready_for_submit` is emitted only from `AgentDecision.kind === 'ready_for_submit'`; `waiting_user` emits the waiting state; malformed/empty structured output fails the Agent run.
- [ ] Run Agent and scripted focused tests and confirm both paths pass.

### Task 3: Compile structured actions to the existing Runtime batch protocol

**Files:**
- Modify: `src/server/agent.ts`
- Modify: `src/server/tool-gateway.ts` only if the existing batch command needs type narrowing
- Modify: `src/shared/page-protocol.ts` and `src/shared/runtime-protocol.ts` only to preserve the existing page action batch wire contract
- Test: `tests/agent.test.ts`, `tests/protocol.test.ts`, `tests/runtime-protocol.test.ts`

**Interfaces:**
- Consumes: `AgentActionDecision.actions`
- Produces: `compileAgentActions(decision): RuntimePageAction[]`; `page.execute.batch.request` payload contains only `RuntimePageAction[]`

- [ ] Add a failing test using the observed trace shape: two wrapped actions with reasons must produce a wire payload containing two bare actions and no `reason` or `type2` keys.
- [ ] Run the focused test and verify the current mismatch fails.
- [ ] Implement `compileAgentActions()` with strict normalization and no silent unknown-field copying.
- [ ] Route the compiled actions through the existing batch executor; keep atomic actions available for one-step recovery and page-structure changes.
- [ ] Add tests for partial batch stop, stale result, rejected result, and final observation after a successful batch.
- [ ] Run protocol and Agent tests and verify the original schema error cannot recur.

### Task 4: Add ask_user server state and recovery

**Files:**
- Modify: `src/server/agent.ts`
- Modify: `src/server/server.ts`
- Modify: `src/server/session-coordinator.ts`
- Modify: `src/shared/runtime-protocol.ts`
- Test: `tests/agent.test.ts`, `tests/session-coordinator.test.ts`, `tests/runtime-protocol.test.ts`, `tests/server-observability.test.ts`

**Interfaces:**
- Consumes: `AskUserDecision`
- Produces: `askUser(context, decision): Promise<string>`; pending question state; `user.question` emission; `user.answer` resume path

- [ ] Add a failing test where the model returns `ask_user`, and assert the server emits `user.question`, enters `waiting_user`, and does not emit `task.ready_for_submit`.
- [ ] Add a failing test where `user.answer` arrives with an option value, and assert the Agent resumes with the answer in the next projection.
- [ ] Add a failing test for free-text answer, skip, cancel, duplicate answer, and stale question ID.
- [ ] Add pending-question fields to `RunContext`: `questionId`, question payload, and one-shot answer resolver; do not mark the Agent as successful terminal while waiting.
- [ ] Add server handling for `user.answer` only during `waiting_user`; reject answers from scripted sessions, wrong sessions, and unknown question IDs.
- [ ] Resume the Agent from the latest page state after an answer and force a fresh observation before new actions.
- [ ] Run the focused server and Agent tests.

### Task 5: Build the question UI in the existing collaboration workbench

**Files:**
- Modify: `src/web/sdk-runtime/RuntimeClient.ts`
- Modify: `src/web/sdk-runtime/CollaborationOverlay.ts`
- Modify: `src/web/sdk-runtime/CandidatePrompt.ts` or create `src/web/sdk-runtime/UserQuestionPrompt.ts` if the free-text path would compromise the existing candidate behavior
- Test: `tests/collaboration-overlay.test.ts`, `tests/runtime-client.test.ts`, `tests/e2e/runtime-demo.spec.ts`

**Interfaces:**
- Consumes: `user.question` and `task.status=waiting_user`
- Produces: `user.answer` with `source` and selected/free-text value

- [ ] Add a UI test for a question with 2–4 options: numbered choices render, only one answer is sent, buttons disable after selection, and the question remains visible in history.
- [ ] Add a UI test for `allowFreeText=true`: input row, submit, empty-input rejection, and cancel/skip behavior.
- [ ] Add a mobile viewport test based on the supplied screenshot: panel remains inside viewport, question card is readable, and the active button preserves keyboard focus.
- [ ] Implement `RuntimeClient.answerUserQuestion()` and route protocol messages through the existing Shadow DOM overlay.
- [ ] Render the question as a dedicated card in the expanded collaboration panel; compact mode shows an actionable `!` indicator and expands on click.
- [ ] Run overlay and RuntimeClient tests, then run the targeted Chromium E2E tests.

### Task 6: Preserve and clarify Langfuse/model diagnostics

**Files:**
- Modify: `src/server/model-observer.ts`
- Modify: `src/server/agent.ts`
- Test: `tests/model-observer.test.ts`, `tests/agent.test.ts`

**Interfaces:**
- Consumes: raw `AgentDecision` response and `includeRaw` model response
- Produces: Langfuse metadata fields `decisionKind`, `decisionParseStatus`, `batchActionCount`, `terminalReason`, `questionId`

- [ ] Add tests asserting malformed structured output is recorded with `decisionParseStatus=failed` and never produces `ready_for_submit`.
- [ ] Record the raw provider output, parsed decision, parse error, and terminal decision in Langfuse when `LANGFUSE_CAPTURE_PROMPTS=1`.
- [ ] Keep ordinary `.logs/server.log` content minimized; store detailed prompt/output data in `.logs/model-calls.jsonl` and Langfuse only.
- [ ] Replace per-call “模型判断完成” activities with one run summary while preserving detailed Langfuse generations.
- [ ] Verify trace ordering: planner generation → Runtime request/result → next planner generation → terminal decision.

### Task 7: Scripted compatibility and full regression gate

**Files:**
- Modify: `tests/e2e/expense-flow.spec.ts`
- Modify: `tests/e2e/runtime-injection.spec.ts`
- Modify: `tests/e2e/runtime-demo.spec.ts`
- Modify: `tests/agent.test.ts`
- Modify: `tests/protocol.test.ts`
- Modify: `tests/runtime-client.test.ts`

**Interfaces:**
- Consumes: all previous tasks
- Produces: regression evidence for both execution modes and the Agent question flow

- [ ] Run scripted unit tests and assert the same `ScriptedRunner` completion and host field behavior as before.
- [ ] Run scripted browser tests with the empty complex fixture and confirm no Agent schema or question messages are emitted.
- [ ] Run Agent browser tests for: observe → atomic action; observe → batch actions → reobserve; waiting_user → answer → reobserve; ready_for_submit only after explicit decision.
- [ ] Run malformed provider response tests for extra fields, missing `kind`, nested `reason`, empty actions, and unknown decision kinds.
- [ ] Run `npm test` and require all existing passing tests plus the new tests to pass.
- [ ] Run `npm run build` and `npm run test:e2e`.
- [ ] Run `git diff --check`.
- [ ] Restart `npm run dev`, verify `http://127.0.0.1:8000/health`, and manually inspect one Langfuse trace.

## Test Matrix

| Area | Scenario | Expected evidence |
| --- | --- | --- |
| Scripted mode | Existing form script completes | Existing scripted E2E passes; no model trace or ask_user event |
| Agent schema | Valid observe/actions/ask_user/waiting_user/ready decision | Parsed decision reaches the correct executor |
| Batch compile | Two wrapped actions with reasons | Runtime payload contains bare actions only |
| Batch safety | Second action depends on a new handle | Batch rejected or stopped before unsafe dispatch |
| Batch recovery | First action succeeds, second is stale/rejected | Batch returns partial; Agent reobserves; no false completion |
| ask_user options | User selects a predefined option | One `user.answer` reaches the correct pending run |
| ask_user free text | User enters text | Text is added to next projection; Agent reobserves before acting |
| ask_user interruption | Skip, cancel, disconnect, duplicate answer | Run remains waiting/failed according to source; never ready by default |
| Terminal state | Model says it needs user information | `waiting_user`, not `ready_for_submit` |
| Terminal state | Structured output parse failure | `task.failed` with parse diagnostic |
| Observability | One complete Agent run | Langfuse includes decision kind, tool/action sequence, question answer, and terminal reason |

## Acceptance Criteria

- Scripted mode passes its existing regression suite without importing or invoking AgentDecision or ask_user logic.
- Agent batch requests no longer fail because `reason` leaks into Runtime action payloads.
- A model response that asks the user for information cannot emit `task.ready_for_submit`.
- A model response that explicitly returns `ready_for_submit` is the only Agent path that emits `task.ready_for_submit`.
- `ask_user` supports both predefined options and free text, with duplicate-answer protection and resumable Agent context.
- The supplied collaboration overlay remains usable on narrow screens and keyboard navigation works for question controls.
- Langfuse traces make parsing errors, batch sizes, waiting questions, answers, and terminal decisions inspectable.
- `npm test`, `npm run build`, `npm run test:e2e`, and `git diff --check` pass before service restart.

## Rollback and Delivery

- Keep the old atomic `execute_page_action` path until batch and structured decisions pass the full regression suite.
- Guard AgentDecision/ask_user behind Agent mode; disabling Agent mode restores scripted behavior without migration.
- If the question UI is not ready, Agent `ask_user` must fail into an explicit `task.failed` diagnostic rather than silently marking completion.
- After all gates pass, restart `npm run dev` and manually verify one scripted run and one Agent run with a Langfuse trace.

## Execution Checkpoints

- 2026-09-09 Task 1 complete: added `src/shared/agent-decision.ts` and `tests/agent-decision.test.ts`; 8 focused tests passed and TypeScript passed.
- 2026-09-09 Task 2 checkpoint: the first terminal-only change was reverted after exposing 15 legacy Agent test assumptions. Structured decision migration and terminal semantics must land together so the test suite does not run with mixed implicit/explicit completion rules.
- 2026-09-09 Task 3 checkpoint: added batch input normalization for nested `reason` and provider-only `type2` fields; focused batch tests passed (2 passed). Full AgentDecision/terminal migration remains ahead of this compatibility layer.
- 2026-09-09 Task 4 checkpoint: added backward-compatible `user.question`/`user.answer` protocol variants and 2 protocol regressions; protocol/decision tests passed (20 passed). Server recovery and UI are not wired yet.
- 2026-09-09 Task 4 UI checkpoint: added `UserQuestionPrompt`, `RuntimeClient.answerUserQuestion()`, and overlay/iife routing for question cards. Existing RuntimeClient/overlay/protocol suites passed (84 tests); server ask_user recovery and dedicated question UI assertions remain.
- 2026-09-09 Task 2 checkpoint: added a feature-gated `withStructuredOutput` adapter that translates `AgentDecision` into the existing executor calls; `AGENT_STRUCTURED_OUTPUT=1` is enabled only in local runtime `.env`, while injected test models continue using the legacy path. Explicit terminal migration and provider-backed structured smoke test remain.
- 2026-09-09 Task 4 checkpoint: added server-side `ask_user` emission and `user.answer` resume plumbing; the answer is appended to the recovery projection before a fresh observation. Protocol/UI focused suites remain green (92 passed). A dedicated end-to-end waiting/resume test and explicit answer lifecycle assertions remain.
- 2026-09-09 Task 4 checkpoint: added an AgentCore regression proving `ask_user` emits the question callback, enters `waiting_user`, and never emits `ready_for_submit`; focused question test passed.
- 2026-09-09 Task 4 checkpoint: added Agent recovery coverage for `ask_user → user.answer → fresh observe → continue`; the focused integration-style test passed.
- 2026-09-09 Structured smoke checkpoint: DeepSeek rejected the discriminated-union root schema (`type: null`). Replaced it with a required-field top-level object schema; TypeScript and 20 schema/protocol tests pass. Service restarted for the next real smoke run.
- 2026-09-09 Structured smoke checkpoint: the next real run passed schema validation; a single-action decision was incorrectly routed to the 2+ action batch tool. The translator now routes one action to `execute_page_action` and 2+ actions to `execute_page_actions`.
