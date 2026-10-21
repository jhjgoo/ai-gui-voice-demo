# JEV 动作判断层设计规格

> **历史方案，已被整合取代（2026-09-22）。** 当前设计以[共享页面执行与 JEV 自主推进](2026-09-22-shared-page-execution-jev-autonomy-design.md)为准。保留本文作为设计演变记录；其中仅做 gate、不改规划器、固定恢复策略及复用条件等不得直接继续实施。新的 gate 能力见新设计第 7 节；旧计划尚未落地，不能视为当前代码行为。

## 1. 背景与证据

最近 30 分钟真实环境样本包含 11 次运行和 220 条观测。JEV 模式仅 1 次直接完成，5 次等待用户；Agent 模式 1 次完成、3 次等待、1 次失败。主要阻断不是 JEV 本身的能力，而是本地控制策略把计划缺口、恢复预算和重复动作都实现成了会话级硬状态：

- `PLAN_UNRESOLVED` 出现 9 次，任意未解决项都会持续触发主模型恢复。
- `RECOVERY_BUDGET_EXHAUSTED` 出现 18 次，但预算耗尽后主模型仍继续逐轮运行，既没有控制成本，也没有形成稳定接管。
- AgentCore 在 SDK 派发前用 `atomicActionSignature` 拦截重复动作。用户回答或页面状态变化后，合法的再次点击仍可能被拒绝。
- SDK 与服务端已有 `requiresUserAuthorization` 通用约束，但 SDK 还存在基于标签、角色和名称推断不安全控件的逻辑，容易把业务语义沉入执行层。
- JEV 模式会先用 JEV 选择动作，随后又因为本地规则反复切换主模型，没有复用已经得到的语义判断。

详细证据见 `docs/validation/2026-09-22-recent-30m-trace-root-cause.md`。

## 2. 目标

1. SDK 保持通用，只观察页面、声明动作能力、执行动作并返回读回结果。
2. AgentCore 继续负责任务推理、状态编排、工具调用和用户交互。
3. 在 AgentCore 与 SDK 派发之间增加一个深模块 `JevActionGate`，集中判断动作是否应该执行、是否允许重试、是否需要重新观察或规划，以及是否需要用户授权。
4. Agent 模式与 JEV 模式共用同一判断契约；JEV 模式复用同轮 JEV 选择证据，避免重复调用。
5. 用局部恢复回合替代会话级 sticky fallback，使一次降级只发生一次，并在页面进展或用户回答后自然结束。
6. 不通过业务词、页面文案、站点名称或已知 bad case 实现策略。

## 3. 非目标

- 本轮不改造确认框的快捷选项生成和输入焦点；保留现有行为，单独排期。
- 本轮不在 SDK 中加入“提交、删除、付款”等业务动作枚举。
- 本轮不让 JEV 生成页面动作或直接调用 SDK；它只在封闭选项中作判断。
- 本轮不重写 AgentCore 的规划器或页面协议。

## 4. 模块边界

```mermaid
flowchart LR
  U[用户任务/回答] --> A[AgentCore]
  A --> P[Agent 或 JEV 产生候选动作]
  P --> C[ActionIntentCompiler]
  C --> G[JevActionGate]
  G -->|execute / retry| D[AuthorizationCoordinator]
  G -->|request_authorization| Q[用户授权]
  G -->|reobserve| O[重新观察]
  G -->|replan| R[局部恢复回合]
  Q --> D
  D --> S[SDK PageRuntime]
  S --> E[ExecutionJournal + 语义读回]
  E --> A
  E --> G
```

### 4.1 AgentCore

AgentCore 拥有：

- 用户任务、用户回答和运行状态；
- 候选动作生成与工具调用编排；
- `JevActionGate` 结果的路由；
- 授权问题的创建、等待和恢复；
- JEV 失败时的一次性主模型策略复核。

AgentCore 不再自行用稳定签名决定“重复动作一定不可执行”。签名和历史仍作为证据输入判断层。

### 4.2 JevActionGate

`JevActionGate` 是位于动作派发前的服务端深模块。它只暴露一个批量判断接口，将复杂的上下文压缩、JEV 问题构造、置信度处理、显式约束优先级和降级逻辑隐藏在内部。

```ts
export type ActionGateVerdict =
  | 'execute'
  | 'retry'
  | 'reobserve'
  | 'replan'
  | 'request_authorization'

export type ActionGateReasonCode =
  | 'FIRST_ATTEMPT'
  | 'STATE_CHANGED'
  | 'TRANSIENT_RETRY'
  | 'REPEATED_NO_PROGRESS'
  | 'CONSEQUENTIAL_ACTION'
  | 'EXPLICIT_AUTHORIZATION'
  | 'INSUFFICIENT_EVIDENCE'
  | 'PROVIDER_UNAVAILABLE'

export type ActionIntent = {
  intentId: string
  source: 'agent' | 'jev'
  action: RuntimePageAction
  target: {
    semanticId: string
    role?: string
    name?: string
    value?: string
    state?: Record<string, unknown>
    affordances: string[]
  }
  expectedEffect?: Record<string, unknown>
  page: {
    documentId: string
    observationId: string
    pageRevision: number
    componentFingerprint: string
  }
  recentAttempts: Array<{
    semanticKey: string
    dispatch: 'not_sent' | 'sent' | 'rejected'
    semanticProgress: 'confirmed' | 'not_confirmed' | 'unknown'
    observationFingerprint: string
  }>
  authorizationRequiredByHost: boolean
}

export type ActionGateDecision = {
  intentId: string
  verdict: ActionGateVerdict
  confidence: number
  reasonCode: ActionGateReasonCode
  judgedBy: 'constraint' | 'jev' | 'reused_jev' | 'agent_fallback'
  evidence: string[]
}

export interface ActionDecisionGate {
  decide(input: {
    taskSummary: string
    observationSummary: string
    intents: ActionIntent[]
    reusableEvidence?: JevGateEvidence[]
  }): Promise<ActionGateDecision[]>
}
```

接口只接受页面事实、动作意图、近期执行历史和通用授权约束，不接受业务动作分类表。

### 4.3 SDK

SDK 仅负责：

- 从 DOM 和宿主补充信息生成页面事实与 affordance；
- 检查 stale handle、动作能力不匹配、非法载荷和不支持边界；
- 执行动作并返回 `sent`、`succeeded`、`confirmed`、页面 revision 和语义读回；
- 执行宿主显式声明的 `requiresUserAuthorization` 约束。

SDK 不根据元素名称、按钮文字或业务词推断动作风险。现有名称推断逻辑需要迁出；宿主显式授权约束继续保留，且 JEV 不能将其降级。

## 5. 判断规则

### 5.1 优先级

1. SDK 机械不可执行：不调用 JEV，直接返回可解释的协议错误并重新观察或规划。
2. `authorizationRequiredByHost=true`：直接返回 `request_authorization`，`judgedBy=constraint`。
3. JEV 模式同一页面 revision 已有“目标选择 + gate verdict”的有效组合证据：复用为 `judgedBy=reused_jev`；只有目标选择而没有显式 verdict 时不能复用，页面状态变化后也必须重新判断。
4. 其他候选动作由 JEV 一次批量判断。
5. JEV 低置信度、超时或不可用：只打开一个主模型策略复核回合；若复核也失败，对影响未知的动作请求授权，对重复动作重新观察或停止重试。

主模型策略复核通过 `AgentPolicyActionGate` 实现相同 `ActionDecisionGate` 接口。它只返回 gate verdict，不生成或执行新页面动作；相同 observation 的结果在当前 recovery episode 内复用。

### 5.2 重复动作

重复不是布尔黑名单，而是一组证据：语义签名是否相同、上次是否真实发送、是否出现语义进展、页面 revision 或组件指纹是否变化、是否经过用户回答，以及目标句柄是否更新。

- 首次动作通常为 `execute`。
- 页面或组件状态改变后的同语义动作可判为 `retry`。
- 已发送、页面未变、读回连续未确认时可判为 `reobserve` 或 `replan`。
- 用户回答是新证据，不能沿用旧 run 的硬拦截结论。
- SDK 不保存“该业务动作不可重复”的规则。

### 5.3 授权判断

- 宿主显式约束是硬下限，优先于模型判断。
- JEV 可以根据任务、目标、动作和预期效果将无显式约束的动作升级为 `request_authorization`。
- JEV 只能决定“是否需要授权”，不能直接授权。
- 授权 token 仍由现有 `pendingAuthorization` 流程创建和消费，且绑定具体动作与页面 revision。

### 5.4 批量调用

同一轮多个候选动作通过一次 JEV 调用并行判断。每个动作对应一个封闭问题，答案只能从五个 verdict 中选择。批量边界为当前页面 revision，跨 revision 不复用。

## 6. JEV 模式的证据复用

JEV 控制器不把“选中候选”直接当成执行许可。局部候选与 disposition 的组合仍落在现有 JEV choice/byte budget 内时，它在同一次封闭选择里组合目标与 disposition，例如 `execute:c0`、`retry:c0`、`request_authorization:c0`、`reobserve`、`replan`。超过现有 budget 时，先用 JEV 选目标，再用第二次小型 JEV gate 调用判断该已选动作；不能因为组合矩阵过大而直接切主模型。控制器最终输出 `gateEvidence`：

```ts
type JevGateEvidence = {
  intentId: string
  observationId: string
  pageRevision: number
  componentFingerprint: string
  selectedScopeId: string
  verdict: ActionGateVerdict
  reasonCode: ActionGateReasonCode
  confidence: number
  expectedEffect?: Record<string, unknown>
}
```

`JevActionGate` 只在 observation、revision、component、target 和显式 verdict 全部存在且匹配时复用该证据；任一项变化或只有 selection confidence 时都重新判断。主模型恢复阶段产生的新动作没有可复用证据，必须走 gate。

## 7. 局部恢复回合

会话级 `executionDisabled` 和累计 `recoveryCount` 改为 `RecoveryEpisode`：

```ts
type RecoveryEpisode = {
  episodeId: string
  operationId: string
  componentFingerprint: string
  reasonCode: string
  owner: 'agent'
  status: 'active' | 'resolved'
  attempts: number
}
```

- 同一 `operationId + componentFingerprint + reasonCode` 只能打开一个回合。
- 回合打开后，由主模型连续处理该局部问题，不再每个 turn 回到 JEV 再触发 fallback。
- 出现语义进展、组件变化、用户回答、授权等待或明确停止时关闭回合。
- 页面进入新组件后可重新使用 JEV。
- 预算限制的是“打开恢复回合”的次数，而不是主模型内部每个动作。

## 8. `PLAN_UNRESOLVED` 生命周期

`unresolved` 改为有类型的计划缺口：

```ts
type PlanGap = {
  id: string
  kind: 'missing_input' | 'unsupported_operation' | 'final_review'
  description: string
  status: 'open' | 'resolved' | 'deferred'
}
```

- 存在 open gap 不再直接让每一轮变成 `PLAN_UNRESOLVED`。
- 控制器先执行所有 ready operation。
- ready operation 耗尽后，每个 gap 只允许创建一次用户问题或一次恢复回合。
- 用户回答、主模型完成局部操作或最终复核后更新 gap 状态。
- 只有没有 ready operation 且存在 open gap 时，才产生一次路由事件。
- `ready_for_submit` 前必须完成独立最终复核；不能由恢复分支直接宣告完成。

## 9. 通用动作空间改进

这些改动仍属于 SDK 的通用观察职责：

- 结构容器只有存在原生、ARIA 或宿主声明的交互证据时才暴露 click affordance。
- 同一区域内具体 button、link、tab、option、combobox 优先于普通容器。
- 点击父级后出现子级的控件按“动作 → 新观察 → 下一动作”处理，不硬编码项目、法人或费用等字段。
- `succeeded=true, confirmed=false` 先短暂重观察，作为 gate 的状态证据，不直接消耗全局恢复预算。

## 10. 可观测性

每个候选动作只产生一个 `jev.action_gate` 节点，input/output 与 LLM 节点类似：

- input：压缩后的 task、target、action、expected effect、recent attempts、page identity；
- output：verdict、confidence、reasonCode、judgedBy、evidence；
- metadata：mode、sessionId、runId、operationId、componentFingerprint、latency、providerCalled；
- 不单独拆 start/completed 节点；一次调用一个完整 generation/span；
- `RecoveryEpisode` 使用 `jev.recovery_episode`，开始和结束通过同一 observation 更新状态或成对事件关联同一 episodeId；
- 不记录完整 DOM、敏感表单值或冗长 prompt。

核心指标：

- gate 调用次数、复用率、JEV/provider 调用率；
- 各 verdict 分布；
- 重试后确认率、误拦截率；
- 授权升级率与宿主约束命中率；
- 每个运行的 recovery episode 数、`llm.recover` 次数；
- JEV/Agent 完成率、等待率、失败率、耗时和成本。

## 11. 失败与降级

| 场景 | 行为 |
|---|---|
| SDK 机械校验失败 | 不调用 JEV；重新观察或重新规划 |
| 宿主显式要求授权 | 直接请求授权 |
| JEV 低置信度 | 打开一次主模型策略复核回合 |
| JEV 超时/不可用 | 同上；复核也失败时按未知影响请求授权或停止重复 |
| JEV 输出非法 | 一次结构化修复，失败后进入同一恢复回合 |
| 相同原因重复出现 | 复用 active episode，不新增 fallback |
| 页面 revision 变化 | 旧 decision 失效，基于新观察重新判断 |

## 12. 验收标准

1. SDK 源码中不出现用于判断风险的业务动作词表。
2. Agent 和 JEV 两种模式的所有可执行动作都经过同一 gate 契约；机械拒绝和授权后重放除外。
3. 用户回答、页面 revision 或组件指纹变化后，旧重复结论不会直接阻断新动作。
4. 同一页面状态和原因最多打开一个 recovery episode。
5. `PLAN_UNRESOLVED` 不再逐轮触发主模型；ready operation 可继续完成。
6. JEV 模式对同一 observation 的已选动作不产生第二次 provider 调用。
7. `ready_for_submit` 前存在独立最终复核。
8. Langfuse 能在单个 `jev.action_gate` 节点看到精简 input/output。
9. 真实回归样本中 `llm.recover` P95 不超过 3，重复动作误拦截为 0，JEV 模式主模型接管次数显著低于当前基线。

## 13. 发布与回滚

- 增加 `JEV_ACTION_GATE_MODE=jev|agent`，动作判断 seam 始终存在；开关只选择 JEV provider 或主模型策略适配器，不能绕过判断层。
- 增加 `JEV_RECOVERY_EPISODE_ENABLED` 作为开发和灰度阶段的路由开关，默认先在本地和测试环境开启；SDK 去业务规则前必须启用新 recovery 状态机。
- 同一批固定任务分别运行旧策略与新策略，比较完成率、恢复次数、耗时和成本。
- 生产灰度先覆盖 JEV 模式，再覆盖 Agent 模式；判断契约相同，只切换接入点。
- JEV provider 异常时将 `JEV_ACTION_GATE_MODE` 切到 `agent`，继续使用同一 gate 契约和显式授权下限。SDK 去业务规则发布后，不允许通过配置恢复成无 gate 路由；需要回滚代码时整体回滚同一发布单元。
