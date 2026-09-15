# Page-Agent 背书的 Agent 执行循环稳定性优化实施计划

> **当前状态（2026-09-15）：** Journal、ModelProjection、无独立 observe 工具、reflection/memory/nextGoal、有界重复动作保护和一次结构化解析修复已实现并纳入自动回归。逐步复选框是历史计划；真实模型长任务和真实 Maycur 页面稳定性仍待 UAT。当前事实以 `docs/superpowers/CURRENT-BASELINE-2026-09.md` 为准。

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在保留“一次观察、批量顺序执行”效率收益的同时，让 Agent 能持续记住上一步目标和结果，可靠识别任务进度，并在无进展时快速停止，消除重复点击、重复观察和 Structured Output fallback 放大。

**Architecture:** 参考 Page-Agent `v1.12.4` 的 Observe → Reflect → Act step loop：页面观察由 AgentCore 控制，每个模型决策必须评价上一步、更新短期记忆、声明下一目标并返回一个宏决策；每个原子或批量动作的完整结果作为一个 step 写入任务级历史。现有远端 Runtime、短 ID、批量动作和用户接管边界继续保留，脚本模式不进入这套循环。

**Tech Stack:** TypeScript、Zod 4、LangChain JS、现有 WebSocket Runtime Protocol、Vitest、Playwright、Langfuse。

**Spec:** `docs/superpowers/specs/2026-09-09-agent-tool-call-efficiency-accuracy-design.md`

## Global Constraints

- `mode=scripted` 的 `ScriptedRunner`、脚本协议、脚本表单行为和现有脚本测试保持兼容。
- 不在 AgentCore、SDK 或测试之外的生产代码中硬编码采购明细、费用类型、日期、金额或具体表单规则。
- SDK 继续只负责 DOM 观察、动作执行、批次停止、用户接管和协议传输；LLM loop 继续留在服务端。
- 不引入 `@page-agent/core` 或第二套 Agent loop；只借鉴经源码确认的 step、history、macro decision 和 bounded retry 设计。
- 页面提交、审批、付款、删除和发送继续禁止自动执行。
- 模型只能引用当前 observation 的短 ID；完整 `ElementHandle` 不进入模型 prompt。
- Structured Output 修复重试最多一次；不得降级到另一套 legacy 页面工具协议。
- `pageRevision` 只表示 observation 版本，不得单独作为业务进展证据。
- 每个任务先写会失败的测试，再做最小实现；任务完成后运行其定向测试，重启 `npm run dev` 并检查 `5173` 与 `8000/health`。
- 不提交或回滚当前工作区中的无关改动；只有用户明确要求时才创建 Git commit。

---

## 1. 当前故障基线

Langfuse trace `6b4038bf-dcd4-468c-a093-a6a9ffe1e227` 是本计划的回归基线：

| 指标 | 当前值 | 目标 |
| --- | ---: | ---: |
| 模型调用 | 84 | 同类任务不超过 6 |
| Structured parse failure | 17 | 0；最多发生 1 次格式修复调用 |
| 单动作调用 | 53 | 同一逻辑动作物理派发不超过 1 次 |
| batch 调用 | 1 | 稳定输入字段优先 1 个 batch |
| observe 模型决策 | 13 | 模型不再拥有 observe 工具 |
| 输入大小 | 2.8 KB → 48.2 KB | 10 step 后仍不超过 20 KB |
| 无进展退出 | 运行约 160 秒仍未正常结束 | 最多 2 个无进展 step 后进入 `waiting_user` 或失败终态 |

必须保留的具体回归事实：

1. 初始 observation 显示 `采购明细（1）`。
2. 第一次“添加采购明细”成功，下一份 observation 显示 `采购明细（2）`。
3. 模型随后继续请求同一点击，并明确说“需要确认是否真正新增了一行”。
4. 一次 11 项 batch 已填入两行内容，但 batch 前后 Journal transaction 数都为 9，说明 batch 完全没有进入模型历史。
5. duplicate/stale 预检会提前设置 `observationConsumed=false`，从而触发没有业务变化的真实观察和 revision 增长。
6. 84 次模型输入都只有 System + Human 两条消息，`AIMessage=0`、`ToolMessage=0`；当前 Human JSON 又没有 Page-Agent 风格的显式 step 评价和记忆。

## 2. Page-Agent 一手源码依据

本计划固定参考 Alibaba Page-Agent `v1.12.4`、commit [`9eb6b6646500264d9034dd466a4270cb9fc1ef1e`](https://github.com/alibaba/page-agent/tree/9eb6b6646500264d9034dd466a4270cb9fc1ef1e)，避免 `main` 后续变化使依据漂移。

| Page-Agent 行为 | 一手源码 | 本项目采用方式 |
| --- | --- | --- |
| Core 每一步先刷新 browser state，再调用模型 | [`PageAgentCore.ts` L251-L288](https://github.com/alibaba/page-agent/blob/9eb6b6646500264d9034dd466a4270cb9fc1ef1e/packages/core/src/PageAgentCore.ts#L251-L288) | `observe_page` 不再交给模型；AgentCore 保证每个决策都有且只有一份最新 observation |
| 每步保存上一步评价、记忆、下一目标、动作及结果 | [`PageAgentCore.ts` L290-L315](https://github.com/alibaba/page-agent/blob/9eb6b6646500264d9034dd466a4270cb9fc1ef1e/packages/core/src/PageAgentCore.ts#L290-L315) | 新增任务级 `AgentStepRecord`，原子与 batch 都原子写入完整 step |
| 用一个 MacroTool 强制输出 reflection + action | [`PageAgentCore.ts` L378-L467](https://github.com/alibaba/page-agent/blob/9eb6b6646500264d9034dd466a4270cb9fc1ef1e/packages/core/src/PageAgentCore.ts#L378-L467) | Agent Structured Output 收敛成一个 `AgentDecisionEnvelope`，不再同时维护 structured 与 legacy tool schemas |
| 下一轮 prompt 明确包含 step history 的 Action Results | [`PageAgentCore.ts` L579-L647](https://github.com/alibaba/page-agent/blob/9eb6b6646500264d9034dd466a4270cb9fc1ef1e/packages/core/src/PageAgentCore.ts#L579-L647) | projection 输出 `<agent_history>`、`<agent_state>`、`<browser_state>` 三块，历史只保留任务相关 step |
| 当前 DOM 每轮重建，索引仅对当前状态有效 | [`PageController.ts` L125-L218](https://github.com/alibaba/page-agent/blob/9eb6b6646500264d9034dd466a4270cb9fc1ef1e/packages/page-controller/src/PageController.ts#L125-L218) | 保留当前 observation alias 生命周期；旧短 ID 不猜测、不复用 |
| prompt 标记新出现的可交互元素 | [`system_prompt.md` L44-L61](https://github.com/alibaba/page-agent/blob/9eb6b6646500264d9034dd466a4270cb9fc1ef1e/packages/core/src/prompts/system_prompt.md#L44-L61) | 对前后 projection 生成通用 added/removed/value-changed delta，不依赖业务字段 |
| 不应重复同一动作超过 3 次，卡住时应停止或求助 | [`system_prompt.md` L64-L95](https://github.com/alibaba/page-agent/blob/9eb6b6646500264d9034dd466a4270cb9fc1ef1e/packages/core/src/prompts/system_prompt.md#L64-L95) | 服务端采用更严格的硬限制：相同动作 + 相同页面指纹最多一次恢复机会 |
| 必须评价上一步结果并识别 stuck 状态 | [`system_prompt.md` L113-L124](https://github.com/alibaba/page-agent/blob/9eb6b6646500264d9034dd466a4270cb9fc1ef1e/packages/core/src/prompts/system_prompt.md#L113-L124) | 每个决策强制返回 `evaluationPreviousGoal`、`memory`、`nextGoal` |
| done 显式区分成功与未完成 | [`system_prompt.md` L97-L110](https://github.com/alibaba/page-agent/blob/9eb6b6646500264d9034dd466a4270cb9fc1ef1e/packages/core/src/prompts/system_prompt.md#L97-L110) | `finish` 显式带 `success`；未完成、卡住、缺信息不能映射成 `ready_for_submit` |
| 每个 agent step 计入 maxSteps | [`PageAgentCore.ts` L348-L357](https://github.com/alibaba/page-agent/blob/9eb6b6646500264d9034dd466a4270cb9fc1ef1e/packages/core/src/PageAgentCore.ts#L348-L357) | 本项目按决策 step 计数，local rejection 和格式修复也受总调用上限约束 |

Page-Agent 每步只执行一个工具。本项目继续允许一次 observation 上执行 2～12 个稳定、互不依赖的输入动作，因为这是已确认的效率目标；整个 batch 在 history 中仍然只算一个完整 step，并保留每一项结果。

## 3. 目标执行流程

```text
start task
  → AgentCore 获取初始 observation，并保存 task baseline
  → 组装 task-scoped agent_history + current browser_state
  → 模型返回一个 AgentDecisionEnvelope
       evaluationPreviousGoal
       memory
       nextGoal
       decision: actions | ask_user | finish
  → actions: 编译当前 alias
       1 项 → atomic Runtime request
       2～12 项 → batch Runtime request
  → 将 decision、每项结果、最终 observation、页面 delta 原子写成一个 step
  → 若有进展：下一 step
  → 若同一动作且页面指纹不变：只允许一次重新规划
  → 第二个无进展 step：waiting_user / failed
  → finish(success=true)：通过通用完成门后 ready_for_submit
```

模型不再决定何时观察。Runtime 动作结果已经携带最终 observation 时直接作为下一 step 的 browser state；只有初始运行、结果没有 observation、恢复或明确 stale 时才向 Runtime 发起一次 observe。

## 4. Planned Interfaces

### 4.1 AgentDecisionEnvelope

修改 `src/shared/agent-decision.ts`，将 Page-Agent macro output 的三个反思字段加入现有严格结构：

```ts
export type AgentDecisionEnvelope = {
  evaluationPreviousGoal: string
  memory: string
  nextGoal: string
  decision:
    | { kind: 'actions'; actions: AgentActionDecision[] }
    | { kind: 'ask_user'; question: RuntimeUserQuestion }
    | { kind: 'finish'; success: boolean; message: string }
}
```

约束：

- `evaluationPreviousGoal` 必须明确包含 success、failure 或 uncertain 之一的结构化 verdict，不能只是过程描述。
- `memory` 保存与用户目标直接相关的事实，例如“初始 1 行，本轮已成功新增为 2 行”；不得复制整页 DOM。
- `nextGoal` 只描述下一步目标；`finish` 时必须为空字符串。
- `decision.kind='actions'` 时 actions 为 1～12 项；其他 kind 不携带 actions。
- 顶层仍是普通 object。若 DeepSeek provider 不接受 nested discriminated union，则在同一任务内退回固定字段 object，但不得恢复多工具 fallback。

### 4.2 AgentStepRecord

修改 `src/server/workspace-journal.ts`，由分散的 `recordAction` / `recordActionResult` / `recordObservation` 改成完整 step 写入：

```ts
export type AgentStepRecord = {
  stepIndex: number
  taskId: string
  before: JournalObservation
  reflection: {
    evaluationPreviousGoal: string
    memory: string
    nextGoal: string
  }
  actions: JournalAction[]
  results: JournalActionResult[]
  after: JournalObservation
  pageDelta: ObservationDelta
  progress: 'changed' | 'unchanged' | 'unknown'
}

recordStep(step: AgentStepRecord): void
```

`recordStep` 必须一次写完；batch 的 N 个 actions 与 N 个 results 保存在同一个 step。初始 observation 单独保存在 `taskBaseline`，新任务清空旧任务历史，ask_user 恢复继续同一个 task history。

### 4.3 ObservationDelta 与 progress fingerprint

修改 `src/server/model-projection.ts`：

```ts
export type ObservationDelta = {
  added: Array<{ key: string; role?: string; name?: string; value?: unknown }>
  removed: Array<{ key: string; role?: string; name?: string }>
  changed: Array<{ key: string; before?: unknown; after?: unknown }>
}

export const progressFingerprint = (projection: ModelPageProjection): string
export const diffObservation = (
  before: ModelPageProjection,
  after: ModelPageProjection,
): ObservationDelta
```

实现仅使用 Node `crypto.createHash('sha256')`。指纹排除 `page.revision`、`observationId`、临时短 ID 和纯视觉瞬态；元素 key 使用现有 `role + accessibleName + ordinal` 规则。delta 每类最多保留 20 项，防止 prompt 膨胀。

### 4.4 NoProgressGuard

在 `src/server/agent.ts` 内保持一个最小的 run-local 状态，不增加依赖：

```ts
type NoProgressState = {
  lastActionSignature?: string
  lastFingerprint?: string
  repeatedWithoutProgress: number
}
```

规则：

- 页面指纹变化时清零。
- 相同逻辑动作、相同指纹第一次重现：不物理派发，把明确的 duplicate result 写入 step，允许模型重新规划一次。
- 第二次仍返回相同动作：进入 `waiting_user`，不再调用模型或 Runtime。
- preflight rejected、duplicate、invalid alias 不得将当前 observation 标记为未消费。
- format repair 不算页面 step，但计入模型 generation 上限。

---

## 5. Implementation Tasks

### Task 1: 建立真实故障的确定性回归夹具

**Files:**
- Create: `tests/fixtures/agent-repeated-add-trace.ts`
- Modify: `tests/agent.test.ts`
- Modify: `tests/context-bound-agent-loop.test.ts`

**Interfaces:**
- Produces: `repeatedAddTraceFixture`，包含 revision 1 的一条空行、成功 add 后 revision 2 的两条空行，以及随后重复 click 的模型响应。
- Consumes: 现有 `PageObservation`、`PageActionResult` 和 fake model helpers。

- [ ] 从 trace 中脱敏提取最小 observation：`采购明细（1）`、`添加采购明细`、一组空输入；删除 URL、人员、公司和文档 ID。
- [ ] 添加 failing test `stops_repeated_add_after_success_without_more_runtime_dispatches`：fake model 连续返回相同 click，断言物理 `page.execute.request` 只有 1 次、总模型 generation 不超过 3、最终不是 `ready_for_submit`。
- [ ] 添加 failing test `keeps_batch_actions_and_results_in_the_next_projection`：执行 2 项 batch 后，下一轮 projection 必须包含两个 action、两个 result 和 changed delta。
- [ ] 添加 failing test `does_not_reobserve_after_local_duplicate_rejection`：duplicate 后 `page.observe.request` 数量不增加。
- [ ] 运行 `rtk npm test -- --run tests/agent.test.ts tests/context-bound-agent-loop.test.ts`，确认三个测试在现实现上分别因为重复循环、batch history 缺失和额外 observe 而失败。
- [ ] 本任务只建立红色基线，不改生产代码。

**Acceptance:** 三个测试准确捕获当前 trace 的三个独立症状，没有依赖真实模型或 UAT 页面。

### Task 2: 用 Page-Agent 风格完整 step 替换不完整 transaction

**Files:**
- Modify: `src/server/workspace-journal.ts`
- Modify: `src/server/context-projector.ts`
- Modify: `src/server/agent.ts`
- Test: `tests/workspace-journal.test.ts`
- Test: `tests/context-projector.test.ts`
- Test: `tests/agent.test.ts`

**Interfaces:**
- Produces: `AgentStepRecord`、`recordTaskBaseline()`、`recordStep()`、`recentSteps()`。
- Consumes: Task 1 fixture。

- [ ] 写 failing test：初始 observation 必须保存为 task baseline，即使之前没有 pending action。
- [ ] 写 failing test：batch 的 actions、results、final observation 必须作为一个 step 原子保存。
- [ ] 写 failing test：新 taskId 不读取上一任务 history；同一 task 的 ask_user resume 保留 history。
- [ ] 在 `WorkspaceJournal` 中实现 task-scoped baseline 与 step history；删除“没有 pendingAction 就丢掉 batch result”的路径。
- [ ] 将原子动作、batch、local rejection 都统一改为构造并调用一次 `recordStep()`。
- [ ] projection 字段从 `transactions` 改为 `steps`，保留 `checkpoint` 只用于真正的上下文压缩。
- [ ] 运行 `rtk npm test -- --run tests/workspace-journal.test.ts tests/context-projector.test.ts tests/agent.test.ts`。

**Acceptance:** batch 前后 step 数增加 1；下一轮能够看到每项动作和结果；新任务历史为空，恢复任务历史连续。

### Task 3: 增加通用页面 delta，禁止 revision 冒充进展

**Files:**
- Modify: `src/server/model-projection.ts`
- Modify: `src/server/workspace-journal.ts`
- Test: `tests/model-projection.test.ts`
- Test: `tests/workspace-journal.test.ts`

**Interfaces:**
- Produces: `progressFingerprint()`、`diffObservation()`、`ObservationDelta`。
- Consumes: Task 2 `AgentStepRecord`。

- [ ] 写 failing test：只有 revision/observationId 变化时，fingerprint 相同且 delta 为空。
- [ ] 写 failing test：从 1 组空字段变成 2 组空字段时，delta 包含新出现的第二组字段。
- [ ] 写 failing test：input value 从空变成 `A4打印纸` 时，delta 记录 value change，但不暴露完整 handle。
- [ ] 使用 `role + name + ordinal` 生成稳定 key；通过 Node crypto 计算固定序列化结果的 SHA-256。
- [ ] 将 before/after fingerprint、bounded delta 和 `progress` 写入 step。
- [ ] 运行 `rtk npm test -- --run tests/model-projection.test.ts tests/workspace-journal.test.ts`。

**Acceptance:** 纯重新观察不会被标记为进展；新增元素和值变化会被模型以小体积看到。

### Task 4: 让 AgentCore 控制观察，模型每步只返回一个宏决策

**Files:**
- Modify: `src/server/context-bound-agent-loop.ts`
- Modify: `src/server/agent.ts`
- Modify: `src/server/context-projector.ts`
- Test: `tests/context-bound-agent-loop.test.ts`
- Test: `tests/agent.test.ts`

**Interfaces:**
- Produces: `runAgentStepLoop()`，每轮输入为一个 current observation，输出一个完整 step 或终态。
- Consumes: Task 2 step history、Task 3 fingerprint/delta。

- [ ] 写 failing test：模型 tool/schema 中不存在 `observe_page`。
- [ ] 写 failing test：初始运行由 Core observe 一次；成功动作结果已带 observation 时下一轮不额外 observe。
- [ ] 写 failing test：stale 或 resume 且没有可用 observation 时，Core 只刷新一次。
- [ ] 将 `observe_page` 从 Agent model tools 删除；保留 `AgentCore.observe()` 给 scripted runner。
- [ ] 将每轮顺序固定为 `ensureCurrentObservation → project → invokeDecision → execute/terminal → recordStep`。
- [ ] 删除 `observationConsumed` 与 `cachedObservationRequests`；它们在 Core-owned observation 下不再需要。
- [ ] 每个 decision step 计入 `maxSteps`，local reject 也计数；到达限制时进入失败终态，不映射成 ready。
- [ ] 运行 `rtk npm test -- --run tests/context-bound-agent-loop.test.ts tests/agent.test.ts`。

**Acceptance:** 模型无法请求观察；同一 action result 不产生第二次观察；step 数与模型正常决策数一一对应。

### Task 5: 按 Page-Agent MacroTool 收敛 Structured Output，删除 legacy fallback

**Files:**
- Modify: `src/shared/agent-decision.ts`
- Modify: `src/server/agent.ts`
- Modify: `src/server/model-observer.ts`
- Test: `tests/agent-decision.test.ts`
- Test: `tests/agent.test.ts`
- Test: `tests/model-observer.test.ts`

**Interfaces:**
- Produces: `AgentDecisionEnvelope`、`invokeAgentDecision()`、一次性 `repairAgentDecision()`。
- Consumes: Task 4 step loop。

- [ ] 写 schema tests 覆盖 actions、ask_user、finish(success true/false)、未知字段、空 actions、错误层级 reason 和 null inactive fields。
- [ ] 写 failing test：structured parse failure 只能调用同一 decision schema 修复一次；不得绑定或调用 `execute_page_action` legacy model tools。
- [ ] 写 failing test：格式修复仍失败时发送 `task.failed`，没有 Runtime request，也没有 `ready_for_submit`。
- [ ] 将 `evaluationPreviousGoal`、`memory`、`nextGoal` 放入强制 macro envelope；decision 使用一个明确分支。
- [ ] 删除 `toolCallingModel` legacy fallback 以及 fallback full-handle 路径。
- [ ] repair 输入只包含 Zod issue paths、原始 decision 和同一 current projection；修复结果仍通过同一 strict schema。
- [ ] Langfuse generation 增加 `decisionParseStatus`、`formatRepairAttempt`、`stepIndex`；不记录密钥。
- [ ] 运行 `rtk npm test -- --run tests/agent-decision.test.ts tests/agent.test.ts tests/model-observer.test.ts`。

**Acceptance:** 一个 step 只有一种决策协议；无 `e82` 被伪装成完整 handle 的可能；解析失败最多增加一次模型调用。

### Task 6: 实现有页面状态依据的 no-progress 硬停止

**Files:**
- Modify: `src/server/agent.ts`
- Test: `tests/agent.test.ts`

**Interfaces:**
- Produces: run-local `NoProgressState` 和统一 `evaluateProgress()`。
- Consumes: Task 3 fingerprint、Task 4 step loop。

- [ ] 写 failing test：成功 click 后模型再次返回相同逻辑 click，第二次不派发 Runtime，但结果作为 unchanged step 返回模型。
- [ ] 写 failing test：模型第三次仍返回相同 click，直接进入 `waiting_user`，总模型调用不超过 3。
- [ ] 写 failing test：页面 fingerprint 改变并出现目标相关新元素时，重复计数清零，允许下一种动作。
- [ ] 写 failing test：相同 revision 但 value 改变属于进展；不同 revision 但 fingerprint 相同不属于进展。
- [ ] 将 duplicate 检查移到 observation 状态变更之前；local rejection 不使 observation 失效。
- [ ] `ready_for_submit` 通用门：最近 step 不得是 rejected/stale/uncertain/partial，`finish.success` 必须为 true；否则转为 `waiting_user` 或 failed。
- [ ] 运行 `rtk npm test -- --run tests/agent.test.ts`。

**Acceptance:** Task 1 重复 add 回归测试转绿；不依赖提示词自律即可阻止第 2 次物理派发和第 4 次模型调用。

### Task 7: 重新组装 Page-Agent 风格的紧凑 prompt

**Files:**
- Modify: `src/server/context-projector.ts`
- Modify: `src/server/agent.ts`
- Test: `tests/context-projector.test.ts`
- Test: `tests/agent.test.ts`

**Interfaces:**
- Produces: `projectAgentPrompt()`，包含 `agent_state`、`agent_history`、`browser_state`。
- Consumes: Task 2 steps、Task 3 delta、Task 5 reflection fields。

- [ ] 写 snapshot test，明确每个历史 step 只包含 evaluation、memory、nextGoal、actions、Action Results、page delta。
- [ ] 写预算 test：40 个 step 时优先保留 baseline、checkpoint、最近 steps 和 current browser state；旧 step 压缩后不留下重复 DOM。
- [ ] 写大小 test：重复 add fixture 连续 10 steps 的投影不超过 20 KB，且始终含 task、最近失败、当前元素和剩余 step 数。
- [ ] 使用明确标签组装 prompt；activity/UI 日志、原始 handle、旧完整 observation 和 transient error 不进入模型输入。
- [ ] 每个决策提供 `Step N of maxSteps` 和剩余步数；剩余 5、2 步时要求结束或求助，参考 Page-Agent 的 step warning。
- [ ] 运行 `rtk npm test -- --run tests/context-projector.test.ts tests/agent.test.ts`。

**Acceptance:** 模型输入能直接回答“上一步想做什么、结果是什么、总体完成了什么、下一步是什么”；历史增长受控。

### Task 8: 脚本兼容、真实页面与 Langfuse 验收

**Files:**
- Modify: `tests/agent.test.ts`
- Modify: `tests/maycur-expense-script.test.ts`
- Modify: `tests/e2e/runtime-demo.spec.ts`
- Modify: `tests/e2e/runtime-injection.spec.ts`
- Modify: `docs/superpowers/plans/2026-09-09-page-agent-backed-agent-loop-stability.md`，追加真实验证记录

**Interfaces:**
- Consumes: Tasks 1–7。
- Produces: 自动化回归证据、真实页面 trace 与指标对比。

- [ ] 运行 scripted focused tests，证明 `runScripted()` 不调用模型、不创建 AgentDecision、不产生 ask_user schema。
- [ ] 运行 Agent E2E：一次 Core observation → 一次 batch → 一次显式 finish；断言没有模型 observe decision。
- [ ] 运行 ask_user → answer → resume 场景，确认同一 task history 保留，恢复前只观察一次。
- [ ] 运行重复动作 E2E，确认页面只接收一次物理 click，overlay 最多显示一次 duplicate 提示后进入 waiting_user。
- [ ] 运行 `rtk npm test`。
- [ ] 运行 `rtk npm run build`。
- [ ] 运行 `rtk npm run test:e2e`。
- [ ] 运行 `rtk git diff --check`。
- [ ] 重启 `rtk npm run dev`，检查 `http://127.0.0.1:5173/` 返回 200、`http://127.0.0.1:8000/health` 返回 200。
- [ ] 在真实页面执行“随便加一个采购明细并填充内容”，记录新的 Langfuse trace ID。
- [ ] 将新 trace 与故障 trace 对比：模型调用不超过 6、相同动作物理派发 1 次、Structured parse failure 为 0、batch 至少 1 次、正常进入 ready 或在缺信息时进入 ask_user/waiting_user。

**Acceptance:** 全量自动化通过，脚本模式无回归，真实 trace 达到本计划第 1 节指标；页面保持由用户最终检查和提交。

---

## 6. Test Matrix

| 风险 | 测试场景 | Oracle | 证据 |
| --- | --- | --- | --- |
| 模型忘记第一次 add 已成功 | baseline 1 行，click 后 2 行，模型再次 click | 第二次不物理派发；history 显示 1→2 delta | Agent unit + trace replay |
| batch 执行后历史缺失 | 两个 input 同批成功 | 下一 projection 有 2 actions、2 results、最终 values | Journal/unit |
| revision 假进展 | 相同 DOM 连续 observe，revision 增长 | fingerprint 不变、progress=unchanged | projection unit |
| alias fallback 错配 | Structured 输出无效 | 只修复同一 schema 一次，不产生 Runtime action | decision unit |
| 重复循环失控 | fake model 永远返回同一 click | 最多 3 generations、1 physical dispatch、waiting_user | Agent integration |
| 提前声称完成 | 最近 step rejected 后模型 finish(success=true) | 不发送 ready_for_submit | Agent unit |
| 新任务串入旧历史 | 同 workspace 连续创建两个 task | 第二个 task history 为空 | Journal unit |
| ask_user 恢复丢进度 | question → answer → resume | baseline 与历史保留，fresh observation 一次 | Agent + protocol |
| scripted 被 Agent schema 影响 | 运行现有 expense scripted flow | 不调用模型，原输出不变 | scripted unit/E2E |
| prompt 再次膨胀 | 40-step synthetic history | 预算内，保留最新失败与 current browser state | projector unit |

## 7. 实施顺序与停止条件

任务严格按 1 → 8 执行。Task 1 必须先证明当前实现会失败；Task 2–7 每完成一个任务只运行该任务相关测试并重启服务，确认没有引入新的真实页面阻塞后再进入下一项；Task 8 才运行全量回归和真实 UAT 验证。

以下任一情况出现时停止当前任务，保留日志并回到根因调查：

- 连续 3 个实现任务都需要改动未在本计划列出的协议层；
- 为了通过测试需要硬编码采购、费用报销或某个页面字段；
- Structured Output 仍需要 legacy tools 才能工作；
- batch 无法提供每项结果和最终 observation；
- 真实 trace 的同一动作仍发生第二次物理派发。

## 8. Self-Review

- Spec coverage：覆盖 structured decision、batch、ask_user、脚本隔离、Langfuse、alias 生命周期、上下文预算和终态语义。
- Root-cause coverage：分别覆盖无状态重规划、baseline 缺失、batch history 丢失、revision 假进展、fallback handle 错配和循环上限失效。
- Page-Agent applicability：借鉴 Core-owned observe、persistent step history、reflection/memory/next goal、macro decision、stuck handling 和 max steps；没有照搬浏览器内 LLM、单动作限制、Panel、JavaScript tool 或依赖树。
- Placeholder scan：无 TBD/TODO/“类似 Task N”或未定义接口。
- Type consistency：`AgentDecisionEnvelope` → `AgentStepRecord` → `projectAgentPrompt()` → `runAgentStepLoop()` 的输入输出顺序一致。

## 9. Execution Record — 2026-09-09

- Task 1：已建立脱敏重复 add 回归夹具；RED 分别复现 12 次模型调用、batch history 丢失和 duplicate 后额外 observe。
- Task 2：Journal 记录 task baseline，batch actions/results 原子进入同一 transaction；新 task 清理旧 history，同 task resume 保留。
- Task 3：已实现忽略 observation 身份的 SHA-256 progress fingerprint，以及 added/removed/value-changed delta。
- Task 4：生产模型不再绑定 `observe_page`；AgentCore 在首个决策前观察，动作结果自带 observation 时不额外观察。
- Task 5：Structured Decision 增加 evaluation/memory/nextGoal；parse failure 只用同一 schema 修复一次，legacy tool fallback 已删除。
- Task 6：同一动作与同一页面指纹最多一次重新规划；第二次重复进入 waiting_user；失败动作后不能直接 ready。
- Task 7：模型输入已分为 agentState、agentHistory、browserState；history 包含 reflection、完整 Action Results 和 pageDelta。
- Task 8：脚本模式补齐通用 Cascader 父级展开，并在复杂表单中显示原币金额供 DOM 验证；干净表单不恢复默认值。
- 自动化：Vitest 377 passed / 2 skipped；Playwright 94 passed / 4 skipped；TypeScript、Web、IIFE、build-output 和 `git diff --check` 通过。
- 真实模型 smoke：Langfuse trace `6db1cab0-2524-4a0f-9fb9-c26ad05503c8`，2 个 generation；第 1 次执行标题 input，第 2 次 ready_for_submit；无 parse failure、重复动作或模型 observe。
