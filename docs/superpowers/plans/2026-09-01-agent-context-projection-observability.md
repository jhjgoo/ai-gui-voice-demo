# AgentCore 上下文投影与服务端可观测性 Implementation Plan

> 当前全文是 context/observability 历史执行记录；Journal、Projector、Compactor、bounded loop、usage title 和 ServerLogger 已有实现。Tokenizer 级预算门禁、持久化 workspace 和真实模型长 run 仍未完成，见 [`../CURRENT-BASELINE-2026-09.md`](../CURRENT-BASELINE-2026-09.md)。

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 让每个 Agent 模型回合只接收受预算约束的通用页面上下文，并以脱敏 JSON Lines 串联 run、模型、工具与 WebSocket 的终态证据。

**Architecture:** 新增纯内存 `WorkspaceJournal`、`ContextProjector`、`ContextCompactor` 和无依赖 `ServerLogger`。`AgentCore` 用受控回合循环替换框架持有的无限 tool message 历史，但保持现有 Runtime 协议、`RuntimePageAction` 与 SDK IIFE 不变；`server.ts` 仅在现有生命周期 seam 写入无内容遥测。

**Tech Stack:** TypeScript、Vitest、Zod、LangChain、Node.js HTTP/WebSocket；不新增依赖、存储、RAG 或日志平台。

---

## 固定约束

- 不新增业务字段、平台 class、selector、关键词、元素排序或手写操作启发式。
- `workspaceId` 仅在当前 IIFE/服务进程内存有效；每个 run 仍重新 observe，绝不执行旧 handle。
- `WorkspaceJournal` 是审计事实，不直接作为模型消息历史；压缩只发生在完整事务边界。
- 服务端日志不得含任务原文、prompt/response、页面正文、元素、名称、choices、outerHTML、值、Token 或鉴权信息。
- context-length 只允许 compact-and-retry 一次；第二次必须以 `CONTEXT_EXHAUSTED` 结束，且不重放已派发工具。

## 文件结构

| 文件 | 职责 |
| --- | --- |
| `src/server/server-logger.ts` | stdout JSONL、级别过滤、允许字段白名单、关联键与无内容日志事件。 |
| `src/server/workspace-journal.ts` | workspace 内存 Journal、完整事务边界、checkpoint 元数据和安全快照。 |
| `src/server/context-projector.ts` | 从 checkpoint、完整事务尾部和最新 observation 生成纯 `ContextProjection` 与 token 估算。 |
| `src/server/context-compactor.ts` | 调用结构化摘要器、Zod 校验、替换 checkpoint 与一次 overflow 恢复决策。 |
| `src/server/context-bound-agent-loop.ts` | 每轮 rebuild projection 的 function-calling loop；不负责 DOM 或 socket。 |
| `src/server/agent.ts` | 注入上述模块，保留现有工具 gateway/Runtime 协议并发出日志。 |
| `src/server/server.ts` | 为 socket、offer、tool、pause/cancel、finish/release 接入关联日志。 |
| `tests/server-logger.test.ts` | JSONL 关联、级别过滤及脱敏单元测试。 |
| `tests/workspace-journal.test.ts` | 事务原子性、跨 run checkpoint 和 Journal 生命周期测试。 |
| `tests/context-projector.test.ts` | 有界投影、预算和旧 observation/handle 排除测试。 |
| `tests/context-compactor.test.ts` | schema 失败、一次 retry 和 `CONTEXT_EXHAUSTED` 测试。 |
| `tests/context-bound-agent-loop.test.ts` | 受控 loop 不累计 LangChain 历史、不重放工具的集成测试。 |
| `tests/agent.test.ts`、`tests/runtime-client.test.ts` | 既有 Agent/Runtime 行为的针对性回归。 |

### Task 1: ServerLogger 的脱敏关联基线

**Files:**
- Create: `src/server/server-logger.ts`
- Create: `tests/server-logger.test.ts`
- Modify: `src/server/server.ts`
- Modify: `src/server/agent.ts`
- Modify: `docs/superpowers/specs/2026-09-01-agent-context-projection-observability-test.md`

- [x] **Step 1: Write the failing tests for correlation and content minimization**

```ts
it('writes a correlated terminal JSONL chain without page or task content', () => {
  const lines: string[] = []
  const logger = createServerLogger({ level: 'debug', write: (line) => lines.push(line) })
  const scope = { workspaceId: 'workspace-1', taskId: 'task-1', sessionId: 'session-1', pageId: 'page-1' }

  logger.info('run.started', scope, { mode: 'agent', taskInput: 'UNIQUE_TASK_SECRET' })
  logger.debug('tool.result', scope, {
    requestId: 'request-1', status: 'succeeded', pageRevision: 3,
    observation: { content: 'UNIQUE_PAGE_SECRET', elements: [{ accessibleName: 'UNIQUE_NAME_SECRET', value: 'UNIQUE_VALUE_SECRET', outerHTML: 'UNIQUE_HTML_SECRET' }] },
  })
  logger.error('run.terminal', scope, { status: 'failed', failureCode: 'TOOL_TIMEOUT' })

  expect(lines).toHaveLength(3)
  expect(lines.map(JSON.parse)).toEqual(expect.arrayContaining([
    expect.objectContaining({ event: 'run.started', workspaceId: 'workspace-1', taskId: 'task-1' }),
    expect.objectContaining({ event: 'run.terminal', status: 'failed', failureCode: 'TOOL_TIMEOUT' }),
  ]))
  expect(lines.join('\n')).not.toMatch(/UNIQUE_(TASK|PAGE|NAME|VALUE|HTML)_SECRET/)
})
```

- [x] **Step 2: Run the test to verify RED**

Run: `rtk npm test -- tests/server-logger.test.ts`

Expected: FAIL because `createServerLogger` does not exist.

- [x] **Step 3: Implement the minimum allowlist logger**

```ts
export type ServerLogLevel = 'off' | 'error' | 'info' | 'debug'
export function createServerLogger(options: { level?: ServerLogLevel; write?: (line: string) => void } = {}) {
  const write = options.write ?? ((line: string) => process.stdout.write(`${line}\n`))
  return {
    info: (event: string, scope: ServerLogScope, meta: ServerLogMeta = {}) => emit('info', event, scope, meta),
    debug: (event: string, scope: ServerLogScope, meta: ServerLogMeta = {}) => emit('debug', event, scope, meta),
    error: (event: string, scope: ServerLogScope, meta: ServerLogMeta = {}) => emit('error', event, scope, meta),
  }
}
```

Implement `emit` with a level rank and a discriminated allowlist for only the Spec-approved metadata; unknown keys are omitted, never serialized recursively.

- [x] **Step 4: Run logger tests and the existing server/agent suite**

Run: `rtk npm test -- tests/server-logger.test.ts tests/agent.test.ts tests/runtime-client.test.ts`

Expected: PASS.

- [ ] **Step 5: Add lifecycle seams without altering runtime decisions**

Emit `runtime.socket.open|closed`, `run.offered|accepted|terminal`, `tool.dispatched|result`, `user.takeover`, `task.paused|cancelled` in `server.ts`; emit `model.started|completed|failed` in `agent.ts`. Every event receives the available existing `workspaceId/taskId/sessionId/pageId/turnId/requestId`, omitting absent keys.

- [ ] **Step 6: Verify the four terminal categories are distinguishable**

Run: `rtk npm test -- tests/server-logger.test.ts tests/agent.test.ts`

Expected: PASS; normal completion, model exception, tool timeout, and socket close produce a terminal reason without raw content.

### Task 2: WorkspaceJournal and complete transaction boundaries

**Files:**
- Create: `src/server/workspace-journal.ts`
- Create: `tests/workspace-journal.test.ts`
- Modify: `src/server/agent.ts`
- Modify: `src/server/server.ts`

- [x] **Step 1: Write failing journal atomicity tests**

```ts
it('never returns an action result without its action in the recent transaction tail', () => {
  const journal = new WorkspaceJournal('workspace-1')
  journal.recordObserve(observation('observation-1'))
  journal.recordAction(action('handle-1'))
  journal.recordActionResult(actionResult('succeeded'))
  journal.recordObserve(observation('observation-2'))

  const tail = journal.completeTransactions(1)
  expect(tail).toHaveLength(1)
  expect(tail[0]!.entries.map(({ type }) => type)).toEqual(['action', 'action.result', 'observe'])
})
```

- [x] **Step 2: Run the test to verify RED**

Run: `rtk npm test -- tests/workspace-journal.test.ts`

Expected: FAIL because `WorkspaceJournal` does not exist.

- [x] **Step 3: Implement the minimal in-memory Journal**

Create discriminated `JournalEntry` and `JournalTransaction` types. Increment `sequence` monotonically; close a transaction only after observe, action-result-follow-up-observe, takeover-follow-up-observe, or terminal. Store only allowed operational facts for historical records; retain a full `latestObservation` separately for the current model turn.

- [x] **Step 4: Write and verify cross-run stale-handle test**

```ts
it('carries a checkpoint into a new run but requires a new observation before action dispatch', () => {
  const journal = new WorkspaceJournal('workspace-1')
  journal.replaceCheckpoint(checkpointWith('handle-from-run-a'))
  const run = journal.startRun({ taskId: 'task-b', sessionId: 'session-b' })

  expect(run.canDispatchAction()).toBe(false)
  run.recordObserve(observation('observation-b'))
  expect(run.canDispatchAction()).toBe(true)
  expect(run.latestObservation!.elements.map(({ handle }) => handle.elementId)).not.toContain('handle-from-run-a')
})
```

Run: `rtk npm test -- tests/workspace-journal.test.ts`

Expected: PASS.

- [ ] **Step 5: Wire existing AgentCore tool seams to Journal only**

Record dispatch/result/observe/takeover at their existing seams, without changing action resolution. Register Journal instances by `workspaceId` in the server lifetime map and release them only when the workspace lifecycle is released.

- [ ] **Step 6: Run focused regression**

Run: `rtk npm test -- tests/workspace-journal.test.ts tests/agent.test.ts tests/tool-gateway.test.ts`

Expected: PASS.

### Task 3: Pure ContextProjector and budget gate

**Files:**
- Create: `src/server/context-projector.ts`
- Create: `tests/context-projector.test.ts`
- Modify: `src/server/agent.ts`

- [x] **Step 1: Write the long-history bounded projection RED test**

```ts
it('projects only checkpoint, complete recent transactions, and latest observation within budget', () => {
  const journal = journalWithTwentyCompleteTransactions()
  const projection = projectContext({
    taskInput: 'UNIQUE_TASK_SECRET', journal, latestObservation: observation('latest'),
    budget: { contextWindowTokens: 1_000, reserveTokens: 100, recentTransactionLimit: 2 },
  })

  expect(projection.estimatedTokens).toBeLessThanOrEqual(900)
  expect(projection.transactions).toHaveLength(2)
  expect(JSON.stringify(projection)).toContain('latest')
  expect(JSON.stringify(projection)).not.toContain('observation-1')
})
```

- [x] **Step 2: Run the test to verify RED**

Run: `rtk npm test -- tests/context-projector.test.ts`

Expected: FAIL because `projectContext` does not exist.

- [x] **Step 3: Implement pure projection and conservative estimator**

Define `ContextBudget` from `contextWindowTokens` and `reserveTokens`; accept those values through model capabilities rather than provider branches. Serialize only current observation protocol fields permitted by the Spec, checkpoint and complete tail transactions. Estimate with encoded UTF-8 bytes divided by four and mark `usageSource: 'estimated'` until provider usage exists.

- [x] **Step 4: Add an explicit no-content-to-compactor test**

```ts
it('does not pass old DOM content, values, choices or outerHTML to a checkpoint candidate', () => {
  const candidate = compactablePrefix(journalContainingUniqueObservationSecrets())
  expect(JSON.stringify(candidate)).not.toMatch(/UNIQUE_(CONTENT|VALUE|CHOICE|HTML)_SECRET/)
})
```

- [ ] **Step 5: Run projector and existing AgentCore tests**

Run: `rtk npm test -- tests/context-projector.test.ts tests/agent.test.ts`

Expected: PASS.

### Task 4: ContextCompactor and bounded overflow recovery

**Files:**
- Create: `src/server/context-compactor.ts`
- Create: `tests/context-compactor.test.ts`
- Modify: `src/server/agent.ts`

- [ ] **Step 1: Write the single compact-and-retry RED tests**

```ts
it('retries a context-length model turn exactly once after valid compaction', async () => {
  const model = fakeModelThatFailsWithContextLengthThenSucceeds()
  const loop = createLoop({ model, compactor: validCompactor() })

  await expect(loop.runTurn()).resolves.toEqual(expect.anything())
  expect(model.calls).toBe(2)
  expect(loop.dispatchedTools).toBe(0)
})

it('ends with CONTEXT_EXHAUSTED after a second context-length error', async () => {
  const loop = createLoop({ model: fakeModelThatAlwaysOverflows(), compactor: validCompactor() })

  await expect(loop.runTurn()).rejects.toMatchObject({ code: 'CONTEXT_EXHAUSTED' })
  expect(loop.modelCalls).toBe(2)
  expect(loop.dispatchedTools).toBe(0)
})
```

- [ ] **Step 2: Run the test to verify RED**

Run: `rtk npm test -- tests/context-compactor.test.ts`

Expected: FAIL because the compactor and bounded recovery loop do not exist.

- [ ] **Step 3: Implement schema-validated checkpoint compaction**

Use Zod to accept exactly `goal`, `confirmedState`, `completedActions`, `blockedOrFailedActions`, `pendingWork`, and `nextStep`. On schema or summary-call failure emit `context.compaction.failed` and end the turn; do not synthesize a handwritten summary. On a valid checkpoint, replace—not append—the prior checkpoint.

- [ ] **Step 4: Verify retry and schema-failure behavior**

Run: `rtk npm test -- tests/context-compactor.test.ts`

Expected: PASS; exactly one retry and no tool replay, invalid summary produces a distinct failure.

### Task 5: ContextBoundAgentLoop integration

**Files:**
- Create: `src/server/context-bound-agent-loop.ts`
- Create: `tests/context-bound-agent-loop.test.ts`
- Modify: `src/server/agent.ts`
- Modify: `tests/agent.test.ts`

- [ ] **Step 1: Write failing loop test proving independent per-turn projection**

```ts
it('rebuilds model input after each complete tool transaction instead of retaining framework history', async () => {
  const harness = createLoopHarness([
    modelCallsObserve(), toolResult(observation('one')),
    modelCallsAction(), toolResult(actionResult('succeeded')),
    modelCallsFinish(),
  ])

  await harness.run()

  expect(harness.modelInputs).toHaveLength(3)
  expect(harness.modelInputs[2]).not.toContain('observation-before-tail')
  expect(harness.toolDispatches).toHaveLength(2)
})
```

- [ ] **Step 2: Run the test to verify RED**

Run: `rtk npm test -- tests/context-bound-agent-loop.test.ts`

Expected: FAIL because `AgentCore` still delegates the run history to `createAgent().invoke()`.

- [ ] **Step 3: Implement the smallest controlled loop**

Move only model-turn orchestration from `runLangChain()` into `ContextBoundAgentLoop`: build a new projection, invoke the existing model/tool schema for one turn, journal the resulting tool transaction, then repeat until final output or bounded terminal error. Keep `observe_page`, `execute_page_action`, request queueing, action preflight, Runtime messages, activity copy and fallback behavior intact.

- [ ] **Step 4: Add provider usage integration**

Pass existing `modelUsageTracker()` facts to the projector/logger; use provider input/output tokens when present and estimator only when absent. Emit `context.projected` with budget, token count source, checkpoint revision, tail count and latest `elementCount`, never content.

- [ ] **Step 5: Run focused unit and protocol regression**

Run: `rtk npm test -- tests/context-bound-agent-loop.test.ts tests/context-projector.test.ts tests/context-compactor.test.ts tests/agent.test.ts tests/tool-gateway.test.ts`

Expected: PASS.

### Task 6: Runtime lifecycle integration and real-page evidence

**Files:**
- Modify: `src/server/server.ts`
- Modify: `tests/runtime-client.test.ts`
- Modify: `tests/agent.test.ts`
- Modify: `docs/superpowers/specs/2026-09-01-agent-context-projection-observability-test.md`
- Modify: `testing/TCO.md`

- [ ] **Step 1: Write the runtime terminal-chain RED test**

```ts
it.each(['completed', 'model-error', 'tool-timeout', 'socket-close'])(
  'emits a distinguishable correlated terminal reason for %s',
  async (caseName) => {
    const runtime = await startRuntimeWithCapturedServerLogs(caseName)
    await runtime.driveToTerminal()

    const chain = runtime.logsFor(runtime.sessionId)
    expect(chain.at(-1)).toEqual(expect.objectContaining({ event: 'run.terminal' }))
    expect(chain.at(-1)?.terminalReason).toBeDefined()
  },
)
```

- [ ] **Step 2: Run the test to verify RED**

Run: `rtk npm test -- tests/runtime-client.test.ts tests/agent.test.ts`

Expected: FAIL until server lifecycle seams produce the terminal log chain.

- [ ] **Step 3: Complete the minimal lifecycle wiring and verify GREEN**

Run: `rtk npm test -- tests/server-logger.test.ts tests/workspace-journal.test.ts tests/context-projector.test.ts tests/context-compactor.test.ts tests/context-bound-agent-loop.test.ts tests/agent.test.ts tests/runtime-client.test.ts`

Expected: PASS.

- [ ] **Step 4: Run type/build regression**

Run: `rtk npm run build && rtk npm test`

Expected: PASS.

- [ ] **Step 5: Execute the first real-page diagnostic charter**

Run: `rtk npm run dev:server:demo`

With `SERVER_LOG_LEVEL=debug`, perform one normal run and one intentional Runtime socket close. Save only command, event names, correlation IDs, terminal reasons, durations and token-source metadata in the Spec test document. Do not paste page content or form values.

- [ ] **Step 6: Update test evidence and residual risks**

Mark executed P0 checks in the Spec test document and update `testing/TCO.md` only with cross-Spec evidence: verified terminal taxonomy, remaining real-model context-size measurement gap, and any regression selection decision.

## Plan self-review

- **Spec coverage:** Tasks 1–2 implement P0-OBS-01/P0-SEC-01 and transaction integrity; Task 3 implements P0-CTX-01/P0-CTX-04; Task 4 implements P1-CTX-03/P1-CTX-06; Task 5 replaces uncontrolled ReAct-history growth; Task 6 produces terminal-chain and real-page evidence.
- **No hidden intelligence:** no task introduces business labels, selectors, DOM class matching, element ranking, action recommendation or manual summarization.
- **Atomicity:** Journal tail and compaction tests explicitly preserve action/result/re-observe transaction boundaries.
- **Safety:** logger and compactor tests use unique markers to demonstrate non-leakage; current observation remains available only to the model projection, not the server logs.
