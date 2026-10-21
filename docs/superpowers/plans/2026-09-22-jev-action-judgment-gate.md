# JEV Action Judgment Gate Implementation Plan

> **历史计划，停止按本文件推进（2026-09-22）。** 已整合到[共享页面执行与 JEV 自主推进实施计划](2026-09-22-shared-page-execution-jev-autonomy.md)。下方未完成任务保留历史状态；新计划重新安排共享执行、JEV 自主推进、局部 patch 和 gate 授权链，避免先加全局判断层后继续叠加补丁。

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:executing-plans` to implement this plan task-by-task. Use `superpowers:test-driven-development` for every production change and `superpowers:verification-before-completion` before reporting completion.

**Goal:** 在不向 SDK 注入业务规则的前提下，为 Agent 与 JEV 两种模式增加统一的 JEV 动作判断层，消除错误的重复拦截、sticky `PLAN_UNRESOLVED` 和逐轮主模型切换，同时保留显式授权与机械执行边界。

**Architecture:** AgentCore 仍负责推理、编排、工具调用和用户授权；SDK 仍负责通用观察、机械校验、动作执行和读回；新增服务端深模块 `JevActionGate`，在候选动作与 SDK 派发之间基于动作意图、页面状态、近期执行历史和宿主显式约束，返回 `execute | retry | reobserve | replan | request_authorization`。JEV 模式复用同轮选择证据；低置信度或 provider 失败只打开一个局部主模型恢复回合。

**Tech Stack:** TypeScript、Node.js、LangChain、Zod、Vitest、Playwright、现有 `JevEvaluator`、Langfuse OTEL exporter。

**Spec:** `docs/superpowers/specs/2026-09-22-jev-action-judgment-gate-design.md`

**Global Constraints:**

- 所有命令以 `rtk` 开头。
- 不把提交、删除、付款、法人、项目、费用等业务词写进 SDK、gate 或测试决策规则。
- 宿主显式 `requiresUserAuthorization` 是硬下限；JEV 可以升级授权，不能降级该约束。
- stale handle、unsupported boundary、缺少 affordance、非法 payload 继续由 SDK 或 AgentCore 做机械拒绝，不进入 JEV。
- 本轮不改造确认框快捷选项和焦点。
- 不覆盖或回滚工作区现有未提交改动。
- 每一任务先写失败测试，再写最小实现，再运行目标测试。

**Review Focus:**

- SDK 是否仍含基于业务文案的风险分类。
- Agent 与 JEV 是否都经过同一个 gate 契约，且 JEV 模式没有重复 provider 调用。
- 用户回答、页面 revision 或组件变化后，旧重复结论是否失效。
- `PLAN_UNRESOLVED` 和恢复预算是否从会话级永久状态变成局部、有结束条件的状态。
- Langfuse 是否以一个可读节点展示一次判断的 input/output。

---

## Task 1: 固化动作判断契约和批量 JEV 适配器

**Files:**

- Create: `src/server/action-decision-gate.ts`
- Create: `src/server/jev-action-gate.ts`
- Create: `tests/jev-action-gate.test.ts`
- Modify: `src/server/jev-client.ts`

- [ ] **Step 1: 写契约测试，覆盖显式约束、批量判断和低置信度**

在 `tests/jev-action-gate.test.ts` 添加三个失败测试：

```ts
it('requests authorization without calling JEV when the host requires it', async () => {
  const evaluate = vi.fn()
  const gate = new JevActionGate({ evaluate })
  const [decision] = await gate.decide(input(intent({ authorizationRequiredByHost: true })))
  expect(evaluate).not.toHaveBeenCalled()
  expect(decision).toMatchObject({
    verdict: 'request_authorization',
    reasonCode: 'EXPLICIT_AUTHORIZATION',
    judgedBy: 'constraint',
  })
})

it('judges all intents in one provider call', async () => {
  const evaluate = vi.fn(async request => answer(request, ['execute', 'retry']))
  const gate = new JevActionGate({ evaluate })
  const decisions = await gate.decide(input(intent(), intent({ intentId: 'i2' })))
  expect(evaluate).toHaveBeenCalledTimes(1)
  expect(decisions.map(({ verdict }) => verdict)).toEqual(['execute', 'retry'])
})

it('returns replan when JEV evidence is insufficient', async () => {
  const gate = new JevActionGate({ evaluate: async request => lowConfidenceAnswer(request) })
  await expect(gate.decide(input(intent()))).resolves.toMatchObject([
    { verdict: 'replan', reasonCode: 'INSUFFICIENT_EVIDENCE' },
  ])
})
```

- [ ] **Step 2: 运行目标测试并确认失败**

Run: `rtk npm test -- tests/jev-action-gate.test.ts`

Expected: FAIL，因为模块和导出尚不存在。

- [ ] **Step 3: 实现窄接口和纯数据类型**

在 `src/server/action-decision-gate.ts` 写入规格中的 `ActionGateVerdict`、`ActionGateReasonCode`、`ActionIntent`、`ActionGateDecision` 和 `ActionDecisionGate`。额外提供：

```ts
export const actionGateKey = (intent: ActionIntent): string =>
  JSON.stringify([
    intent.action.type,
    intent.target.semanticId,
    'value' in intent.action ? intent.action.value : '',
    intent.page.componentFingerprint,
  ])
```

该 key 只编码通用动作和页面身份，不检查业务名称。

- [ ] **Step 4: 实现 `JevActionGate`**

在 `src/server/jev-action-gate.ts`：

- 先短路 `authorizationRequiredByHost`；
- 将剩余 intents 编译为一次 `JevRequest`，每个 intent 一个封闭问题；
- 只接受五个 verdict；
- 用现有 JEV 置信度和 margin 规则接纳答案；
- 低置信度、非法输出或 provider 错误返回 `replan`，并使用 `INSUFFICIENT_EVIDENCE` 或 `PROVIDER_UNAVAILABLE`；
- 不在模块内调用主模型，不维护 session 状态。

- [ ] **Step 5: 运行测试与类型检查**

Run: `rtk npm test -- tests/jev-action-gate.test.ts tests/jev-client.test.ts`

Expected: PASS。

Run: `rtk npm run build`

Expected: TypeScript、Vite 和 build-output 检查全部 PASS。

- [ ] **Step 6: 提交本任务**

```bash
rtk git add src/server/action-decision-gate.ts src/server/jev-action-gate.ts src/server/jev-client.ts tests/jev-action-gate.test.ts
rtk git commit -m "feat: 增加 JEV 动作判断层"
```

## Task 2: 建立通用 ActionIntent 和执行历史证据

**Files:**

- Create: `src/server/action-intent.ts`
- Modify: `src/server/semantic-action-progress.ts`
- Modify: `src/server/agent.ts`
- Create: `tests/action-intent.test.ts`
- Modify: `tests/semantic-action-confirmation.test.ts`

- [ ] **Step 1: 写失败测试定义证据语义**

覆盖以下行为：

1. 同语义动作在相同 observation、未发送时不是重复派发。
2. 已发送但未确认会形成 `recentAttempts`，不会在 compiler 中直接拒绝。
3. page revision、component fingerprint、目标 identity 或用户回答变化会生成新的判断证据。
4. `succeeded + confirmed=false` 表示 `semanticProgress=not_confirmed`，不等于危险动作。

关键断言：

```ts
expect(compileActionIntent(context, action)).toMatchObject({
  source: 'agent',
  recentAttempts: [{ dispatch: 'sent', semanticProgress: 'not_confirmed' }],
})
expect(compileActionIntent(context, action)).not.toHaveProperty('blocked')
```

- [ ] **Step 2: 运行测试并确认失败**

Run: `rtk npm test -- tests/action-intent.test.ts tests/semantic-action-confirmation.test.ts`

Expected: FAIL，因为 compiler 尚不存在，旧逻辑仍在预发送阶段硬拒绝。

- [ ] **Step 3: 实现 `compileActionIntent`**

`src/server/action-intent.ts` 只从现有数据组装：

- `RuntimePageAction`；
- `observedTargetFor` 得到的目标事实；
- `semanticIntentFor` / `evaluateSemanticProgress` 的结果；
- journal 中最近同语义派发；
- documentId、observationId、pageRevision 和通用 component fingerprint；
- `requiresUserAuthorization` 显式标志。

不在 compiler 中产生 verdict，也不按标签内容分类。

- [ ] **Step 4: 将重复状态降级为历史证据**

在 `src/server/agent.ts` 保留 `actionSignature` 用于关联历史，但删除 `repeatsLastDispatch && !controlledRetry` 和 `recoverableSignatures.has(signature)` 的直接拒绝分支。将相关字段逐步收敛为 `recentAttempts` 数据源：

```ts
const intent = compileActionIntent({
  source: decisionSource,
  taskInput: context.taskInput,
  observation: context.latestObservation,
  action: resolvedAction,
  target: observedTarget,
  journal: context.journal,
  resumedFromUserAnswer: context.resumedFromUserAnswer === true,
})
```

机械校验仍在 compiler 和 gate 前执行。

- [ ] **Step 5: 运行目标回归**

Run: `rtk npm test -- tests/action-intent.test.ts tests/semantic-action-confirmation.test.ts tests/agent.test.ts`

Expected: PASS；原有“相同原子动作必定拒绝”的测试改成验证 gate verdict，用户回答后的同目标点击能够再次派发。

- [ ] **Step 6: 提交本任务**

```bash
rtk git add src/server/action-intent.ts src/server/semantic-action-progress.ts src/server/agent.ts tests/action-intent.test.ts tests/semantic-action-confirmation.test.ts tests/agent.test.ts
rtk git commit -m "refactor: 将重复动作改为判断证据"
```

## Task 3: 将 gate 接入 Agent 模式与授权流程

**Files:**

- Create: `src/server/agent-policy-action-gate.ts`
- Modify: `src/server/agent.ts`
- Modify: `src/server/server.ts`
- Create: `tests/agent-policy-action-gate.test.ts`
- Modify: `tests/agent.test.ts`
- Modify: `tests/server-routing.test.ts`

- [ ] **Step 1: 写 Agent 接入失败测试**

至少覆盖：

- gate 返回 `execute` 才发送 `page.execute.request`；
- gate 返回 `retry` 可再次发送同语义动作；
- gate 返回 `reobserve` 调用 `wait_page`，不发送动作；
- gate 返回 `replan` 把 reason/evidence 加入下一次 Agent 决策，且同一状态只进入一次策略复核；
- gate 返回 `request_authorization` 使用现有 `pendingAuthorization`，不直接发送普通执行请求；
- 宿主显式授权不会调用 provider；
- 用户回答后重新编译 intent，不继承旧硬拒绝。
- JEV provider 不可用时，同一 observation 只调用一次主模型策略适配器。

关键断言：

```ts
expect(gate.decide).toHaveBeenCalledTimes(1)
expect(requests.filter(({ type }) => type === 'page.execute.request')).toHaveLength(1)
expect(question.purpose).toBe('action_authorization')
```

- [ ] **Step 2: 运行测试并确认失败**

Run: `rtk npm test -- tests/agent-policy-action-gate.test.ts tests/agent.test.ts tests/server-routing.test.ts`

Expected: 新增用例 FAIL，旧 Agent 仍绕过 gate。

- [ ] **Step 3: 注入 gate**

扩展 `AgentCoreOptions`：

```ts
export type AgentCoreOptions = {
  // existing options
  actionDecisionGate?: ActionDecisionGate
}
```

`createAgentServer` 继续通过现有 options 注入。生产工厂先构造 `AgentPolicyActionGate`；`JEV_ACTION_GATE_MODE=jev` 时由 `jevEvaluate ?? createJevEvaluator()` 构造带该 fallback 的 `JevActionGate`，mode 为 `agent` 时直接使用策略适配器。测试可注入 fake gate。

实现 `AgentPolicyActionGate` 作为同一接口的降级适配器。它用一次结构化主模型调用返回相同五类 verdict，不生成页面动作；`JEV_ACTION_GATE_MODE=agent` 或 `JevActionGate` 返回 provider failure 时使用。相同 observation 的 fallback 结果按 `actionGateKey` 缓存到本次恢复回合，避免逐轮重复调用。

- [ ] **Step 4: 在唯一派发 seam 调用 gate**

在机械 preflight 完成、`page.execute.request` 发送之前：

1. 编译一个或一批 `ActionIntent`；
2. 调用 `actionDecisionGate.decide`；
3. 将 verdict 路由到执行、重新观察、重新规划或现有授权流；
4. 授权成功后只重放 gate 已批准并与 page revision 绑定的动作；
5. JEV provider 失败只触发一次 `agent_fallback` 策略复核，不能在同一 observation 循环。

- [ ] **Step 5: 放宽非业务结构化输出失败**

修改 `src/shared/agent-decision.ts` 与 `src/server/agent.ts` 中 `reason` 的 80 字硬上限为 240，并在进入日志前裁剪空白。增加测试证明较长解释不会丢掉合法 action。

- [ ] **Step 6: 运行目标测试与构建**

Run: `rtk npm test -- tests/agent-policy-action-gate.test.ts tests/agent.test.ts tests/server-routing.test.ts tests/agent-decision.test.ts tests/agent-decision-invoker.test.ts`

Expected: PASS。

Run: `rtk npm run build`

Expected: PASS。

- [ ] **Step 7: 提交本任务**

```bash
rtk git add src/server/agent-policy-action-gate.ts src/server/agent.ts src/server/server.ts src/shared/agent-decision.ts tests/agent-policy-action-gate.test.ts tests/agent.test.ts tests/server-routing.test.ts tests/agent-decision.test.ts tests/agent-decision-invoker.test.ts
rtk git commit -m "feat: 在 Agent 派发前接入 JEV 判断"
```

## Task 4: 用 RecoveryEpisode 消除 sticky fallback

**Files:**

- Create: `src/server/jev-recovery-episode.ts`
- Create: `tests/jev-recovery-episode.test.ts`
- Modify: `src/server/jev-fill-controller.ts`
- Modify: `src/server/agent.ts`
- Modify: `tests/jev-fill-controller.test.ts`
- Modify: `tests/jev-agent.test.ts`

- [ ] **Step 1: 写恢复状态机失败测试**

覆盖：

```ts
it('opens only one episode for the same operation, component and reason')
it('keeps the agent as owner until semantic progress closes the episode')
it('closes the episode after a user answer or component change')
it('allows JEV again after the episode closes')
it('does not turn budget exhaustion into repeated llm.recover calls')
```

在集成断言中，同一页面状态连续三轮只允许：

```ts
expect(events.filter(e => e.event === 'jev.recovery_episode' && e.details?.stage === 'opened')).toHaveLength(1)
expect(modelCalls.filter(c => c.purpose === 'llm_recover').length).toBeLessThanOrEqual(1)
```

- [ ] **Step 2: 运行测试并确认失败**

Run: `rtk npm test -- tests/jev-recovery-episode.test.ts tests/jev-fill-controller.test.ts tests/jev-agent.test.ts`

Expected: FAIL；当前 state 仍使用 session 级 `recoveryCount`、`recoveryOperations` 和 `executionDisabled`。

- [ ] **Step 3: 实现局部状态机**

`src/server/jev-recovery-episode.ts` 提供：

```ts
export type RecoveryEpisode = {
  episodeId: string
  operationId: string
  componentFingerprint: string
  reasonCode: string
  status: 'active' | 'resolved'
  attempts: number
}

export class RecoveryEpisodeStore {
  open(key: Omit<RecoveryEpisode, 'episodeId' | 'status' | 'attempts'>): RecoveryEpisode
  activeFor(operationId: string, componentFingerprint: string): RecoveryEpisode | undefined
  resolve(episodeId: string, reason: 'progress' | 'component_changed' | 'user_answer' | 'authorization' | 'stopped'): void
}
```

同一 key 的 `open` 幂等；store 不认识任何业务动作。

- [ ] **Step 4: 替换会话级熔断字段**

从 `JevControllerState` 移除 `recoveryCount`、`recoveryOperations`、`recoveryReentries`、`executionDisabled` 和 `executionDisabledReason` 的路由职责，改为持有 `RecoveryEpisodeStore` 或可序列化的 episode map。迁移 `noteRecoveryStarted` 为 `openRecoveryEpisode`。

在 `src/server/agent.ts` 中：

- active episode 存在时，主模型拥有该局部操作；
- 不再每执行一个恢复动作就重新调用 JEV controller；
- 语义进展、用户回答、组件变化、授权等待或停止时关闭 episode；
- 关闭后才允许 JEV 在新观察上恢复工作。

- [ ] **Step 5: 运行测试**

Run: `rtk npm test -- tests/jev-recovery-episode.test.ts tests/jev-fill-controller.test.ts tests/jev-agent.test.ts tests/agent.test.ts`

Expected: PASS，且不再断言 session 永久 `executionDisabled`。

- [ ] **Step 6: 提交本任务**

```bash
rtk git add src/server/jev-recovery-episode.ts src/server/jev-fill-controller.ts src/server/agent.ts tests/jev-recovery-episode.test.ts tests/jev-fill-controller.test.ts tests/jev-agent.test.ts tests/agent.test.ts
rtk git commit -m "fix: 将 JEV 恢复限制在局部回合"
```

## Task 5: 拆分计划缺口状态并复用 JEV 决策证据

**Files:**

- Modify: `src/server/jev-fill-controller.ts`
- Modify: `src/server/action-decision-gate.ts`
- Modify: `src/server/jev-action-gate.ts`
- Modify: `src/server/agent.ts`
- Modify: `tests/jev-fill-controller.test.ts`
- Modify: `tests/jev-action-gate.test.ts`
- Modify: `tests/jev-agent.test.ts`

- [ ] **Step 1: 写 `PlanGap` 生命周期失败测试**

测试必须证明：

- open gap 与 ready operation 共存时，ready operation 正常执行；
- 同一 gap 只产生一次询问或恢复 episode；
- 用户回答或局部恢复后 gap 变为 resolved；
- open gap 不再让每轮都返回 `PLAN_UNRESOLVED`；
- `ready_for_submit` 前必须经过 `FINAL_REVIEW`，恢复分支不能直接结束。

- [ ] **Step 2: 写 JEV 选择证据复用失败测试**

```ts
it('reuses an explicit JEV selection verdict on the same page revision', async () => {
  const evaluate = vi.fn()
  const decision = await gate.decide({
    ...input(intent({ source: 'jev' })),
    reusableEvidence: [matchingEvidence()],
  })
  expect(evaluate).not.toHaveBeenCalled()
  expect(decision[0]).toMatchObject({ verdict: 'execute', judgedBy: 'reused_jev' })
})

it('does not treat selection confidence alone as execution permission', async () => {
  const evaluate = vi.fn(async request => answer(request, ['execute']))
  await gate.decide({
    ...input(intent({ source: 'jev' })),
    reusableEvidence: [selectionOnlyEvidence()],
  })
  expect(evaluate).toHaveBeenCalledTimes(1)
})

it('uses a second bounded JEV call instead of LLM fallback when combined choices exceed budget', async () => {
  const evaluate = vi.fn()
  const decision = await controller.next(largeButLocalObservation())
  expect(evaluate).toHaveBeenCalledTimes(2)
  expect(decision).toMatchObject({ kind: 'actions' })
  expect(llmRecover).not.toHaveBeenCalled()
})

it('does not reuse evidence after the page revision changes', async () => {
  const evaluate = vi.fn(async request => answer(request, ['execute']))
  await gate.decide({
    ...input(intent({ pageRevision: 8 })),
    reusableEvidence: [matchingEvidence({ pageRevision: 7 })],
  })
  expect(evaluate).toHaveBeenCalledTimes(1)
})
```

- [ ] **Step 3: 运行测试并确认失败**

Run: `rtk npm test -- tests/jev-fill-controller.test.ts tests/jev-action-gate.test.ts tests/jev-agent.test.ts`

Expected: FAIL；当前 `unresolved` 是字符串数组，且 gate 尚无复用输入。

- [ ] **Step 4: 将 `unresolved` 改为 `PlanGap[]`**

在 plan schema 中使用：

```ts
const planGapSchema = z.object({
  id: idSchema,
  kind: z.enum(['missing_input', 'unsupported_operation', 'final_review']),
  description: z.string().min(1).max(500),
  status: z.enum(['open', 'resolved', 'deferred']),
}).strict()
```

更新 planner prompt 和兼容迁移：旧字符串只在解析边界映射为稳定 id 的 `unsupported_operation/open`，内部状态不再使用字符串数组。

- [ ] **Step 5: 改写 controller 路由**

- 删除 `plan.unresolved.length` 对每轮 `blockedCode` 的直接赋值；
- 先执行所有 ready operations；
- ready 耗尽后才为第一个 open gap 创建一次 question 或 recovery episode；
- final review 是独立 phase，不作为普通 unresolved；
- JEV selection 的封闭选项在现有 choice/byte budget 内组合 target 与 disposition，例如 `execute:c0`、`retry:c0`、`request_authorization:c0`、`reobserve`、`replan`，在同一次 provider 调用中产生显式 gate verdict。
- 组合矩阵超过现有 budget 时先选 target，再进行一次只含五个 verdict 的小型 JEV 调用；不得以 `SCOPE_TOO_LARGE` 直接切主模型。
- `JevGateEvidence` 包含 observationId、revision、component fingerprint、target、verdict、reasonCode 和 confidence；单纯 target selection confidence 不能作为 gate 许可。

- [ ] **Step 6: 在 gate 中校验证据并复用**

只有 observationId、pageRevision、componentFingerprint、selected scope/target 全部一致，且 evidence 含显式 verdict/reasonCode 时返回 `judgedBy=reused_jev`。任何不一致或只有选择置信度都走正常批量判断。

- [ ] **Step 7: 运行目标回归**

Run: `rtk npm test -- tests/jev-fill-controller.test.ts tests/jev-action-gate.test.ts tests/jev-agent.test.ts tests/agent.test.ts`

Expected: PASS；同一 observation 的 JEV 动作只调用一次 provider。

- [ ] **Step 8: 提交本任务**

```bash
rtk git add src/server/jev-fill-controller.ts src/server/action-decision-gate.ts src/server/jev-action-gate.ts src/server/agent.ts tests/jev-fill-controller.test.ts tests/jev-action-gate.test.ts tests/jev-agent.test.ts tests/agent.test.ts
rtk git commit -m "fix: 拆分 JEV 计划缺口与执行状态"
```

## Task 6: 完成 SDK 去业务化和通用动作空间修正

**Files:**

- Modify: `src/web/sdk-runtime/PageRuntime.ts`
- Modify: `src/web/sdk-runtime/DomObservation.ts`
- Modify: `src/shared/page-protocol.ts`
- Modify: `tests/page-runtime.test.ts`
- Modify: `tests/e2e/page-runtime.spec.ts`
- Modify: `tests/e2e/agent-decision-stability.spec.ts`

- [ ] **Step 1: 写 SDK 边界失败测试**

测试以下通用行为：

1. `requiresUserAuthorization=true` 仍返回 `authorization_required`。
2. 一个仅因名称或 `type=submit` 被识别的普通控件，在没有显式约束时不由 SDK 做语义授权判断。
3. file/image input 等浏览器需要用户激活的机械限制继续返回 user takeover。
4. 普通结构 `div` 没有原生、ARIA 或宿主交互证据时不暴露 click affordance。
5. 具体 button/option 和外层容器同时存在时，具体控件仍可观察和执行。

- [ ] **Step 2: 运行测试并确认失败**

Run: `rtk npm test -- tests/page-runtime.test.ts tests/model-projection.test.ts`

Expected: 新增用例 FAIL；当前 `isUnsafeControl` / `requiresAuthorization` 仍按 submit 类型和名称正则推断。

- [ ] **Step 3: 移除 SDK 业务语义判断**

在 `PageRuntime.ts`：

- `requiresAuthorization` 只读取 `requiresUserAuthorization`；
- `isUnsafeControl` 只保留 file/image 等浏览器机械限制和显式授权约束；
- 删除提交、审批、发送及英文同义词正则；
- 不新增替代业务词表。

服务端 gate 已在 Task 3 接入后再合入此改动，避免出现无判断窗口。

- [ ] **Step 4: 收紧通用 affordance 证据**

在 `DomObservation.ts` 仅当元素具有以下任一证据时暴露 click：原生交互标签、可执行 ARIA role、显式 tabindex/listener/宿主 action。结构容器文字本身不是证据。级联菜单继续通过新 observation 暴露子项，不写字段特例。

- [ ] **Step 5: 运行单元与 E2E 回归**

Run: `rtk npm test -- tests/page-runtime.test.ts tests/model-observer.test.ts tests/model-projection.test.ts`

Expected: PASS。

Run: `rtk npm run test:e2e -- tests/e2e/page-runtime.spec.ts tests/e2e/agent-decision-stability.spec.ts`

Expected: PASS。

- [ ] **Step 6: 检查业务词未进入 SDK 规则**

Run: `rtk rg -n "提交|删除|付款|审批|法人|项目|费用|submit|approve|payment|delete" src/web/sdk-runtime`

Expected: 不出现用于风险/重复判断的匹配规则；示例文案或类型名若存在，人工确认与策略无关。

- [ ] **Step 7: 提交本任务**

```bash
rtk git add src/web/sdk-runtime/PageRuntime.ts src/web/sdk-runtime/DomObservation.ts src/shared/page-protocol.ts tests/page-runtime.test.ts tests/e2e/page-runtime.spec.ts tests/e2e/agent-decision-stability.spec.ts
rtk git commit -m "refactor: 保持 SDK 观察与执行通用化"
```

## Task 7: 合并 Langfuse 判断观测并补齐运行指标

**Files:**

- Modify: `src/server/model-observer.ts`
- Modify: `src/server/agent.ts`
- Modify: `src/server/jev-action-gate.ts`
- Modify: `tests/model-observer.test.ts`
- Modify: `tests/jev-agent.test.ts`

- [ ] **Step 1: 写单节点观测失败测试**

测试一次 gate 调用只生成一个 `jev.action_gate` generation/span，且：

```ts
expect(span.name).toBe('jev.action_gate')
expect(attributes(span)['langfuse.observation.input']).toMatchObject({
  intents: [{ intentId: expect.any(String), action: expect.any(Object) }],
})
expect(attributes(span)['langfuse.observation.output']).toMatchObject({
  decisions: [{ verdict: expect.any(String), reasonCode: expect.any(String) }],
})
```

同时验证 input 不包含完整 DOM，output 不包含 start/completed 两个重复节点。

- [ ] **Step 2: 运行测试并确认失败**

Run: `rtk npm test -- tests/model-observer.test.ts tests/jev-agent.test.ts`

Expected: FAIL，因为尚无 `jev.action_gate` purpose/event 聚合。

- [ ] **Step 3: 增加紧凑观测类型**

为 `ModelObserver` 增加 `recordActionGate`，一次记录完整开始时间、结束时间、精简 input/output、providerCalled、latency、mode、operationId、componentFingerprint 和 judgedBy。Langfuse observation type 使用 `generation`；provider 未调用时 usage 为空。

- [ ] **Step 4: 合并恢复观测**

用 `jev.recovery_episode` 关联相同 episodeId 的 opened/resolved 状态，避免每个 turn 重复输出冗长 execution 信息。现有 `execution` tool span 继续用于真实 SDK 派发与读回。

- [ ] **Step 5: 暴露基线指标**

在现有 `ExecutionSnapshot` 或 trace metadata 中增加：

- `actionGateCalls`；
- `actionGateProviderCalls`；
- `actionGateReused`；
- `authorizationEscalations`；
- `recoveryEpisodes`；
- `llmRecoverCalls`。

- [ ] **Step 6: 运行测试**

Run: `rtk npm test -- tests/model-observer.test.ts tests/jev-agent.test.ts tests/runtime-protocol.test.ts`

Expected: PASS。

- [ ] **Step 7: 提交本任务**

```bash
rtk git add src/server/model-observer.ts src/server/agent.ts src/server/jev-action-gate.ts src/shared/runtime-protocol.ts tests/model-observer.test.ts tests/jev-agent.test.ts tests/runtime-protocol.test.ts
rtk git commit -m "feat: 精简 JEV 动作判断观测"
```

## Task 8: 端到端验收、灰度和文档收口

**Files:**

- Modify: `.env.example`
- Modify: `README.md`
- Modify: `tests/e2e/jev-mode.spec.ts`
- Modify: `tests/e2e/agent-decision-stability.spec.ts`
- Create: `scripts/benchmark-action-gate.ts`
- Create: `docs/validation/2026-09-22-jev-action-judgment-gate.md`

- [ ] **Step 1: 增加特性开关**

在服务端读取：

```dotenv
JEV_ACTION_GATE_MODE=jev
JEV_RECOVERY_EPISODE_ENABLED=1
```

`JEV_ACTION_GATE_MODE=agent` 时仍经过相同 gate 契约，只把语义判断交给一次主模型策略适配器。不存在跳过 gate 的配置。文档明确 SDK 去业务规则必须与 gate 和新 recovery 状态机一起发布。

- [ ] **Step 2: 写跨模式 E2E 场景**

至少覆盖：

1. Agent 模式：打开父级 → 新观察出现子项 → 选择子项，不被重复拦截。
2. JEV 模式：相同 staged control 流程只在必要时调用主模型。
3. 两种模式：用户回答后可以重试先前同语义动作。
4. 两种模式：宿主显式授权仍等待用户，授权后只执行一次。
5. JEV 模式：open gap 不阻塞其他 ready operation，且同一 gap 只产生一次 recovery episode。
6. 两种模式：结构容器不被当成具体操作目标。

- [ ] **Step 3: 运行目标 E2E 并确认通过**

Run: `rtk npm run test:e2e -- tests/e2e/jev-mode.spec.ts tests/e2e/agent-decision-stability.spec.ts tests/e2e/page-runtime.spec.ts`

Expected: PASS。

- [ ] **Step 4: 建立同任务成对 benchmark**

`scripts/benchmark-action-gate.ts` 固定使用不含业务硬编码的场景集，分别记录 old/new、Agent/JEV：完成状态、总耗时、JEV 调用、gate 复用、主模型调用、recovery episode、误拦截和授权等待。输出 JSON 到 `docs/validation`。

Run: `rtk node --import tsx scripts/benchmark-action-gate.ts`

Expected: 生成包含所有指标的结果文件；任何失败场景保留 trace id。

- [ ] **Step 5: 按验收阈值评估**

新策略必须同时满足：

- 固定回归集中完成率不低于旧策略；
- 用户回答后的合法重试误拦截为 0；
- 每个相同页面状态/原因最多 1 个 recovery episode；
- `llm.recover` P95 ≤ 3；
- 同 observation 的 JEV 动作 gate provider 二次调用为 0；
- `ready_for_submit` 全部有 final review；
- Langfuse 可在一个节点查看 gate input/output；
- SDK 没有新增业务词决策规则。

任一门槛失败时不扩大灰度，使用 trace id 回到对应任务修复。

- [ ] **Step 6: 运行完整验证**

Run: `rtk npm run verify`

Expected: 单元、构建、全部 Playwright 测试 PASS。

Run: `rtk git diff --check`

Expected: 无空白错误。

- [ ] **Step 7: 编写验证报告并提交**

验证报告写明基线、场景、结果、trace、已知限制和开关回滚步骤；确认框快捷选项/焦点明确列入后续工作，不宣称已解决。

```bash
rtk git add .env.example README.md tests/e2e/jev-mode.spec.ts tests/e2e/agent-decision-stability.spec.ts scripts/benchmark-action-gate.ts docs/validation/2026-09-22-jev-action-judgment-gate.md
rtk git commit -m "test: 验证 JEV 动作判断架构"
```

## 实施顺序和灰度门禁

1. Task 1–3 先让 Agent 模式具备 gate，但保持 SDK 旧安全逻辑，形成双层保护的短暂开发阶段。
2. Task 4–5 修复 JEV 路由和状态生命周期，并复用已有 JEV 证据。
3. Task 6 在两个模式都已接入 gate 后，移除 SDK 业务文案判断。
4. Task 7 完成观测后才开始真实灰度，确保每个错误决定可追踪。
5. Task 8 先本地成对回归，再灰度 JEV 模式，最后灰度 Agent 模式。

## 完成定义

- 设计规格中的 12 项验收标准全部有自动化或 trace 证据。
- 最近真实 trace 中的三类根因均有直接回归：sticky unresolved、会话级熔断、用户回答后的重复误拦截。
- SDK 决策只依赖通用机械事实和显式授权约束。
- AgentCore、JEV controller 与 SDK 之间只有一个动作判断 seam。
- 确认框问题保持原状并记录为后续工作，没有混入本轮发布范围。
