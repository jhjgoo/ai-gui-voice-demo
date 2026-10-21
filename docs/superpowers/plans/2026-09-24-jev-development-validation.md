# JEV 开发与验证一体化实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:subagent-driven-development` (recommended) or `superpowers:executing-plans` to implement this plan task-by-task. Use `superpowers:test-driven-development` for production changes and `superpowers:verification-before-completion` before claiming completion. Steps use checkboxes (`- [ ]`) for tracking.

**Goal:** 在不污染现有 Agent ReAct 与脚本模式的前提下，修正 JEV PLAN、Dispatch、Gate、上下文剪枝和恢复链，并建立能够发现真实页面失败、隐藏 LLM 接管和错误自主率的分层验证体系。

**Architecture:** 复用现有 `TaskMaterial`、`JevFillController`、`PageActionIndex`、SDK 观察/执行协议、模型观测器和浏览器 benchmark。PLAN 只准备目标、字段意图和值；JEV Dispatch 在 JEV 模式中选择完整的当前动作并根据 SDK 读回自主推进；SDK 只提供通用页面事实和机械执行；JEV Gate 是独立、可开关的跨模式执行判断。先修判定依据，再交付完整动作候选方案 A；方案 B 只做同材料、同页面、同评测集的受控比较；方案 C 只有在大页面预算证据成立后才实现。

**Tech Stack:** TypeScript、Node.js、Zod、LangChain、Vitest、Playwright、现有 JEV provider adapter、Langfuse exporter 与 Chrome/SDK benchmark。不新增工作流框架、数据库或第二套执行引擎。

**Spec:** [JEV 决策材料、剪枝与自主执行设计](../specs/2026-09-24-jev-evidence-dispatch-options.md)。执行者还必须阅读[测试证据审计](../../validation/2026-09-24-jev-test-evidence-audit.md)、[现有 JEV 测试分析](../../../testing/requirements/2026-09-21-jev-mode/2026-09-21-jev-mode-test-analysis.md)、[TypeSafe 低置信根因](../../validation/2026-09-24-typesafe-jev-confidence-root-cause.md)和[Browser/computer-use 开源项目对照](../../research/2026-09-24-jev-browser19-review.md)。

**Status:** 本文保留 9 月 24～25 日分项实施与验证记录，Task 11 真实业务验收仍未完成。9 月 28 日发现的恢复和补值缺陷按[后续修复与验收计划](2026-09-28-jev-recovery-acceptance-repair.md)复开，历史复选框仅表示当时已执行项，不证明新反例通过。

## Global Constraints

- 保留职责边界：Agent Core 负责理解、PLAN、语义决策和工具编排；SDK 负责观察、通用能力事实、机械执行和读回。
- Agent 模式继续使用当前 ReAct agent 和当前提示词；脚本模式继续使用当前脚本执行链。不得为了复用 JEV PLAN/Dispatch 改写这两个对照组。
- Gate 与 Dispatch 是两个独立角色。Gate 可以在所有模式中开启或关闭；Dispatch 只存在于 JEV 模式。不得把 Gate 题目混入 Dispatch 状态机或把 Dispatch 失败解释为风险判断。
- SDK、候选生成和恢复逻辑不得按“法人、费用、提交、删除、付款”、站点 URL、某条 trace、某个文案或固定金额写业务分支。
- `complete`、`no_match`、`need_patch` 等是状态或控制结果，不得混入“下一动作”的候选集合。
- JEV 不生成开放内容。缺少用户值或授权生成值时回同一 PLAN 做局部 patch；已有值只做版本化引用，不从 outcome、hint 或页面标签偷取。
- 不通过统一降低置信阈值、固定 top-K、选第一项、扩大重试次数或无条件回主模型掩盖材料、候选或观察问题。
- Provider 超时后的结果是 `sent-unknown`，必须先重观察并对账；不能直接重发，也不能将所有同目标动作永久判为重复。
- JEV Gate 低置信或服务不可用时先回到最新观察重新决策；仍无法形成安全判断时由用户授权。Gate 关闭时不执行语义风控，但保留协议、句柄、权限和 SDK 机械校验。
- 保留现有 TCON-JEV-01～12、项目 M0～M6 与历史专项 JEV-S0～JEV-S6 的含义和完成状态。本计划使用独立工作包编号 JEV-R0～JEV-R6；`R` 表示本轮 redesign/repair，不回写历史 S 阶段，也不新建第二份 TCO。
- 每个“通过”都必须说明证据层级：纯函数/协议、浏览器夹具、真实 provider 或真实业务页面。低层通过不能替代高层。
- 不覆盖当前工作区的未提交改动；每个任务只修改列出的文件和必要的相邻类型。所有 shell 命令以 `rtk` 开头。

## Review Focus

- 字段和值分别看似合理，但组合后写入了错误对象或同名字段。
- 页面输入框已有文字，却没有完成下拉选择、弹框保存或持久对象创建。
- JEV 对“是否完成”低置信，但当前正确动作其实清晰，状态题错误阻断执行。
- 超时或丢结果后副作用已经发生，恢复链重复派发；或者合法的再次操作被历史签名误拦。
- `jevAccepted=0` 或 JEV 失败后由 ReAct 完成，却仍被报表计为“JEV 自主成功”。
- 测试 mock 总返回正确、高置信答案，导致候选缺失、概率接近、请求过大和 provider 协议错误无法暴露。
- 方案 A/B/C 的收益被 PLAN、SDK、oracle 或场景变化污染，无法判断究竟是哪项改动起效。

---

## 0. 交付顺序与停止规则

历史 `JEV-S0～JEV-S6` 已在 9 月 22 日计划和 TCO 中使用，且部分阶段已有完成证据。本计划不重新定义它们，使用 `JEV-R0～JEV-R6` 表示本轮针对现有实现的修正与再验证：

```text
JEV-R0 可信判定依据
   ↓
JEV-R1 PLAN/材料契约与模式隔离
   ↓
JEV-R2 Dispatch 方案 A 纵向闭环
   ↓
JEV-R3 分类恢复、Gate 与 provider 边界
   ↓
JEV-R4 上下文投影、可观测与方案 B 对照
   ↓
JEV-R5 真实浏览器故障注入与配对实验
   ↓
JEV-R6 真实业务页面小流量验收与推广决策
```

| 本轮工作包 | 与历史阶段的关系 |
| --- | --- |
| JEV-R0 | 修正历史 S0/S6 的 oracle、指标和可复现性，不撤销旧证据，只重新限定其证明范围 |
| JEV-R1 | 补强历史 S2/S3 的 PLAN 材料契约，同时保持历史 S1 的共享执行边界 |
| JEV-R2 | 重做历史 S2 的 Dispatch 决策契约，替换“状态题前置、字段×值交叉”等目标行为 |
| JEV-R3 | 修正历史 S3/S4 的恢复和 Gate 边界；Gate 仍是独立角色 |
| JEV-R4 | 补强历史 S5 的观测，并对 Dispatch A/B 做新增受控实验 |
| JEV-R5 | 复核历史 S0～S6 的自动化证据，不把旧绿测自动视为新设计通过 |
| JEV-R6 | 继续历史 S6 尚未完成的真实业务页面验收与推广判断 |

任一阶段的必过条件失败时停在该阶段修正，不通过降低门槛继续推进。方案 A 未达到正确性与可恢复性门槛时不得开发 C；方案 B 没有在同口径配对实验中显著优于 A 时保留 A；JEV 模式没有真实业务页面证据时不得以合成 benchmark 宣称“已提速”或“已降本”。

## 1. 文件与接口边界

| 文件 | 本计划中的职责 | 禁止扩张 |
| --- | --- | --- |
| `src/server/task-material.ts` | PLAN 输出 schema、字段意图、值版本、patch 与一致性校验 | DOM handle、页面操作脚本、业务默认值 |
| `src/server/jev-fill-controller.ts` | JEV Dispatch 编排、候选选择、绑定、读回推进和分类结果 | 复制 Agent ReAct、业务词规则、Gate 风险策略 |
| `src/server/page-action-index.ts` | 当前观察上的通用目标、owner、scope、alias 与能力关系 | 目标业务意义和风险判断 |
| `src/server/jev-context.ts` | 有覆盖说明的局部投影、预算和省略记录 | 静默 top-K、把“没传”当“不存在” |
| `src/server/jev-action-gate.ts` | 可开关的重复/风险语义判断与用户授权结果 | Dispatch 子目标推进、SDK 机械校验 |
| `src/server/jev-client.ts` | provider 请求/响应校验、错误分类、取消和模型选择 | 业务恢复决策 |
| `src/server/agent.ts` | 模式隔离、PLAN patch 路由、公共派发和用户交互 | 让 Agent 模式强制经过新 PLAN/Dispatch |
| `src/server/model-observer.ts` | 单次 JEV generation、输入输出摘要、关联 ID 和成本 | 把 start/completed 拆成两次伪调用 |
| `src/web/sdk-runtime/*` | 通用观察、交互能力、执行结果和页面读回 | JEV prompt、风险/重复业务语义 |
| `tests/fixtures/jev-autonomy-scenarios.ts` | 独立页面状态与可执行故障变体 | 把预期答案注入模型输入 |
| `tests/benchmark/jev-autonomy-metrics.ts` | 真实归属、正确性、时延、成本和配对统计 | 从 controller `completed` 推导业务正确 |
| `scripts/benchmark-jev-browser.ts` | 真实 Chrome + SDK + provider 评测与证据包 | 用 mock 结果冒充真实 provider 结果 |

如果 `jev-context.ts` 或 `jev-action-gate.ts` 在当前分支尚不存在，先检查是否已有同职责模块；仅在现有模块无法容纳单一职责时新增，避免同义 helper 并存。

---

### Task 1：JEV-R0 修正 oracle、归属指标和证据身份

**Files:** 修改 `tests/benchmark/jev-autonomy-metrics.ts`、`tests/benchmark/jev-autonomy-metrics.test.ts`、`tests/fixtures/jev-autonomy-scenarios.ts`、`scripts/benchmark-jev-browser.ts`；必要时仅补充 `tests/model-observer.test.ts`。证据输出到 `docs/validation/2026-09-24-jev-development-validation/`，不得包含 key、原始 cookie 或完整敏感页面内容。

**Interfaces:** 扩展现有 `MeasuredRun`，显式区分规划、补材料、执行恢复和核验调用；自主成功必须有真实被采用的 JEV 决策。

```ts
type MeasuredRun = {
  id: string;
  caseId?: string;
  repeat?: number;
  seed?: string;
  correct: boolean;
  correctedByUser: boolean;
  llmCalls: number;
  llmPlanCalls: number;
  llmPatchCalls: number;
  llmRecoverCalls: number;
  llmVerifyCalls: number;
  jevRequests: number;
  jevAccepted: number;
  jevActions: number;
  deterministicActions: number;
  durationMs: number;
  costUsd: number | null;
};

// JEV 自主成功允许 PLAN/局部 patch，但执行阶段不能由 ReAct 接管。
const autonomousCorrect = run.correct
  && !run.correctedByUser
  && run.jevAccepted > 0
  && run.llmRecoverCalls === 0;
```

- [x] 在 `tests/benchmark/jev-autonomy-metrics.test.ts` 先加入反例：`correct=true`、`jevActions>0`、`jevAccepted=0` 必须不算 JEV 自主成功；`llmRecoverCalls>0` 也必须不算。运行 `rtk npx vitest run tests/benchmark/jev-autonomy-metrics.test.ts`，保存失败摘要。
- [x] 加入纯确定性成功的独立分类，防止把“代码唯一匹配”伪装成 JEV 贡献；PLAN 与 patch 调用仍计入总成本和总时延。
- [x] 修改 `summarizeRuns()` 与 `comparePairedRuns()`，保留现有“双方都正确”的配对时延口径和“全部运行”的每正确成本口径；失败、用户接管、provider 错误不得从分母消失。
- [x] 修正 `menu-dialog` oracle：页面脚本在真正保存后写入独立 `fixtureState.savedObject`，断言最终对象而非只检查弹框内 input。修正 `async-search` oracle：选中选项后记录稳定 entity ID，不能只检查搜索文字。
- [x] 在 benchmark 报告身份中加入 scenario source hash、`userAnswers`、运行 arm、provider/model、关键参数、SDK bundle hash、server build hash 和工作区 dirty 标记。禁止只有 `workspace-uncommitted` 这种不可复现版本。
- [x] 运行 `rtk npx vitest run tests/benchmark/jev-autonomy-metrics.test.ts tests/model-observer.test.ts`；确认原反例由生产统计逻辑修复，而不是改期望值。

**出口：** 已知旧公式的误报样本为红后转绿；弹框和异步选择的“输入了但未提交/未选中”能被判错；后续任何性能数据都能定位到相同源码、场景和输入。

### Task 2：JEV-R0 让故障变体真正进入 runner

**Files:** 修改 `tests/fixtures/jev-autonomy-scenarios.ts`、`scripts/benchmark-jev-browser.ts`；新增或修改 `tests/benchmark/jev-autonomy-scenarios.test.ts`。

**Interfaces:** 将目前仅描述文字的 `variants` 变成 runner 可执行数据。使用有限、通用的故障原语，不在 runner 按 case ID 写分支。

```ts
type JevScenarioVariant = {
  id: string;
  initialHtml?: string;
  userTurns?: Array<{ at: string; text: string }>;
  userAnswers?: Record<string, string>;
  faults?: Array<
    | { kind: 'drop_dispatch_result_after_effect'; count: 1 }
    | { kind: 'delay_readback'; ms: number }
    | { kind: 'reorder_repeated_objects'; afterAction: number }
    | { kind: 'remount_surface'; afterAction: number }
  >;
};
```

- [x] 写失败测试证明 runner 会展开 base + variants，并把实际变体内容计入 scenario hash；当前只保留描述文字时测试应失败。
- [x] 最小实现 variant 展开与通用 fault hook。`drop_dispatch_result_after_effect` 必须让页面副作用发生、server 收不到第一次结果，以验证 sent-unknown 对账。
- [x] 将高风险描述转为至少四个可执行变体：弹框保存、异步选择提交、同名对象重排/重挂载、派发后丢结果。
- [x] 运行 `rtk npx vitest run tests/benchmark/jev-autonomy-scenarios.test.ts`；再用 `rtk node --import tsx scripts/benchmark-jev-browser.ts --dry-run --case <最小案例ID>` 验证 runner 能生成 base 与变体且不请求真实 provider。

**出口：** 报告中的每个 variant 都实际改变了页面或传输行为；不再用“variants 字段存在”代替故障已测试。

### Task 3：JEV-R1 扩展 TaskMaterial，移除 PLAN 业务样例和隐式值

**Files:** 修改 `src/server/task-material.ts`、`src/server/jev-fill-controller.ts` 中 `planTool`、`prepare()`、`planPatchTool`；修改 `tests/task-material.test.ts`、`tests/jev-fill-controller.test.ts`、`tests/jev-agent.test.ts`。

**Interfaces:** 在当前 goal 上增加 JEV 专用字段意图；保留现有 material `version` 作为修订号，不挪作 schema version。

```ts
const taskFieldIntentSchema = z.object({
  id: idSchema,
  meaning: z.string().trim().min(1).max(500),
  valueRef: idSchema,
}).strict();

// taskGoalSchema 增量字段；迁移期可 optional，进入 Dispatch 前必须归一化。
fieldIntents: z.array(taskFieldIntentSchema).max(24).optional();
```

- [x] 先写 schema 失败测试：意图引用不存在值、意图值不在该 goal 的 `valueRefs`、重复 intent ID 均拒绝。完全省略结构化值而只写在任意自然语言 outcome/hints 中，结构 schema 无法可靠识别；按实施裁决交 PLAN 质量评测，同时禁止无值目标在缺少 `succeeded + satisfied` SDK 证据时完成。
- [x] 写 PLAN prompt 测试：输入使用中性字段和值，不出现“高铁票 553”“工作餐 480”“法人/费用”等具体业务 few-shot；执行 `rtk rg -n "553|480|高铁|工作餐" src/server`，生产 prompt 与代码必须无命中，测试 fixture 命中允许保留。
- [x] 修改 PLAN 工具说明：每个页面要出现的值必须在 `values` 中，并由当前 goal 的 `valueRefs` 和 `fieldIntents` 引用；动作型目标允许无字段意图；不要求 PLAN 生成 selector、scope ID 或操作序列。
- [x] 为旧 TaskMaterial/legacy slots 提供单次兼容入口：已有明确关系时机械归一化；无法证明字段和值关系时返回 `MATERIAL_INTENT_MISSING` 给 PLAN patch，禁止继续用 hint 字符串包含关系猜绑定。
- [x] 增加局部 patch 测试：补一个缺值/意图后保留其他 goal、已完成证据和值 revision；用户修改只使相关 intent/binding 失效。
- [x] 运行 `rtk npx vitest run tests/task-material.test.ts tests/jev-fill-controller.test.ts tests/jev-agent.test.ts`，并单独确认 `keeps the original Agent mode independent of Jev` 仍通过且 Agent prompt 快照未改变。

**出口：** PLAN 产物足以表达“哪个语义字段需要哪个版本的值”，生产 prompt 无 case 数据，Agent/脚本模式输入与控制流未改变。

### Task 4：JEV-R2 用完整动作候选交付 Dispatch 方案 A

**Files:** 修改 `src/server/jev-fill-controller.ts`、`src/server/page-action-index.ts`，必要时小幅修改 `src/server/jev-context.ts`；修改 `tests/jev-fill-controller.test.ts`、`tests/page-action-index.test.ts`、`tests/jev-agent.test.ts`。

**Interfaces:** 候选必须是已经耦合的 `operation + object + target + value`。绑定保存语义身份和值修订，实际 handle 每轮从最新观察获取。

```ts
type IntentBinding = {
  goalId: string;
  intentId: string;
  valueRevision: number;
  documentId: string;
  objectIdentity: string;
  targetIdentity: string;
};

type DispatchCandidate = {
  id: string;
  goalId: string;
  intentId?: string;
  operation: 'input' | 'click' | 'select';
  objectIdentity: string;
  targetIdentity: string;
  valueRef?: string;
  expectedEffect: unknown;
};
```

- [x] 将当前总是高置信、总选正确项的 `result()` 测试 helper 拆成显式分布构造器。每个 Dispatch 行为至少覆盖：高置信正确、两项接近、低置信、适用性为否、缺答五种返回。
- [x] 先写失败测试：同名对象的两个金额字段和两个值不能形成字段×值笛卡尔积；现值匹配错误对象不能完成；已绑定对象重排后复用语义绑定但获取新 handle；新对象/remount 身份不明时重新绑定。
- [x] 删除普通 `hint.includes(value)` 等字符串命中触发确定性写入的路径。只有“绑定仍新鲜 + 当前目标唯一 + 动作机械兼容”才能走 `decisionOrigin='code'`；否则由 JEV 判断字段绑定。
- [x] 移除每轮动作前强制 `goal_state` 的前置阻断。完成核验保留为独立阶段，但当前存在可执行候选时先选择动作。动作问题只包含真实动作 ID，不含 `complete/no_match/need_patch`。
- [x] 同一 request 中增加独立的候选适用性判断和 `next_action`。由于同批问题不能读取彼此答案，代码在响应后只消费被选动作对应的判断；相对概率接近但该动作适用性高时允许采用，适用性否或缺答时不派发。
- [x] 每次动作后强制使用 SDK 最新观察核验 `expectedEffect`，再继续下一子目标。弹框打开、菜单 option 选择、保存对象分别是不同可观察后置条件；input 有值不能代替保存成功。
- [x] 运行 `rtk npx vitest run tests/jev-fill-controller.test.ts tests/page-action-index.test.ts tests/jev-agent.test.ts`。重点保留并增强“错误读回”“延迟读回”“动态 open/fill/save”“owned option”“用户暂停后迟到结果”测试。

**出口：** 一个包含输入、只读下拉、portal option、保存和第二对象的浏览器夹具能在无 ReAct recover 的情况下由 PLAN + JEV Dispatch 完成；每一步都有 JEV 采用或唯一机械证据与独立读回。

### Task 5：JEV-R3 将失败分为重新观察、PLAN patch、provider 故障和 sent-unknown

**Files:** 修改 `src/server/jev-fill-controller.ts`、`src/server/agent.ts`、`src/server/jev-client.ts`；修改 `tests/jev-fill-controller.test.ts`、`tests/jev-agent.test.ts`、`tests/jev-client.test.ts`、`tests/server-routing.test.ts`。

**Interfaces:** 使用判别联合返回恢复原因，禁止用宽泛 `fallback` 把所有错误送入 ReAct。

```ts
type JevDispatchStop =
  | { kind: 'need_observation'; reason: 'STALE_BINDING' | 'MISSING_SURFACE' | 'RESULT_UNKNOWN' }
  | { kind: 'need_material'; goalId: string; missing: string[] }
  | { kind: 'provider_blocked'; reason: 'UNAVAILABLE' | 'RATE_LIMITED' | 'INPUT_TOO_LARGE' }
  | { kind: 'protocol_error'; reason: string }
  | { kind: 'waiting_user'; reason: 'AUTHORIZATION' | 'AMBIGUOUS_GATE' }
  | { kind: 'complete'; evidence: unknown };
```

- [x] 写路由失败测试：`MATERIAL_GAP/MATERIAL_VALUE_MISSING/MATERIAL_INTENT_MISSING` 只回同一 PLAN patch；stale/missing surface 只重观察；低 Dispatch confidence 不自动进入 ReAct；provider 422 输入超限单独分类，不计为一般服务熔断。
- [x] 写 sent-unknown 测试：第一次点击副作用已发生但结果丢失，系统重观察后核对为已满足且派发总数仍为 1；如果观察证明未发生，才允许新 requestId 重试。
- [x] 修改 `agent.ts` 的 JEV 路由，只在 PLAN 无法生成用户未提供的开放内容时询问用户；不要把“没有当前候选”直接等同于任务无法完成。
- [x] `jev-client.ts` 对 401/403 配置、422/input-too-large、429、5xx、timeout、abort、malformed response 分别给稳定内部错误类别；内部诊断不向业务层暴露 provider 原始敏感文本。
- [x] 运行 `rtk npx vitest run tests/jev-client.test.ts tests/jev-fill-controller.test.ts tests/jev-agent.test.ts tests/server-routing.test.ts`。额外确认用户回答恢复失败只结束当前 task，server 仍可接受下一 task。

**出口：** trace 中每次退出都有唯一、可行动的恢复分类；“JEV 失败后 ReAct 完成”可见且不计自主成功；未知副作用不重复派发。

### Task 6：JEV-R3 独立落地可开关的 JevActionGate

**Files:** 修改现有或新增 `src/server/jev-action-gate.ts`；修改 `src/server/agent.ts` 的公共派发边界；修改 `tests/jev-action-gate.test.ts`、`tests/agent.test.ts`、`tests/jev-agent.test.ts`。

**Interfaces:** Gate 只接收“拟执行动作 + 最新页面事实 + 相关历史效果”，返回风险/重复判断；不负责产生下一动作。

```ts
type JevGateDecision =
  | { kind: 'allow'; confidence: number; evidence: string[] }
  | { kind: 'reobserve'; reason: string }
  | { kind: 'ask_user'; reason: 'LOW_CONFIDENCE' | 'SERVICE_UNAVAILABLE'; summary: string }
  | { kind: 'deny'; reason: 'OBSERVED_DUPLICATE' | 'USER_REJECTED' };
```

- [x] 写双模式测试：Gate 关闭时 Agent/JEV 都不调用 Gate provider；Gate 开启时两个模式都从公共派发 seam 调用，脚本模式按产品现有配置保持明确行为。
- [x] 写重复判断反例：相同 label 的不同对象、用户明确修改后的再次输入、第一次无效果后的重试都不能仅凭动作签名被拦；已观察到相同副作用已生效应拒绝重放。
- [x] 写风险反例：SDK 只提供 `requiresUserAuthorization`、动作能力和页面证据，不按按钮文案推断业务风险；JEV Gate 低置信先请求一次新观察，仍低或服务挂掉才询问用户放行。
- [x] 最小实现 Gate 开关、一次重观察和用户回答；不得向 Dispatch 添加 gate 状态，不得加入“提交/删除/付款”代码词表。
- [x] 运行 `rtk npx vitest run tests/jev-action-gate.test.ts tests/agent.test.ts tests/jev-agent.test.ts`，检查关闭 Gate 后普通动作没有额外 JEV 时延和费用。

**出口：** Gate/Dispatch 的 trace、状态和调用计数分开；Gate 开启/关闭行为可独立验证；合法重复不再被历史签名误杀。

### Task 7：JEV-R4 做按问题投影、预算记录和 JEV 可观测

**Files:** 修改 `src/server/jev-context.ts`、`src/server/jev-fill-controller.ts`、`src/server/model-observer.ts`、`src/server/agent.ts`；修改 `tests/jev-context.test.ts`、`tests/model-observer.test.ts`、`tests/jev-fill-controller.test.ts`。

**Interfaces:** 每个 JEV 请求保存同一 generation 节点，input/output 可读、有限且能关联到动作；不拆成 start/completed 两个伪 LLM 节点。

```ts
type JevProjectionSummary = {
  questionKind: 'dispatch' | 'binding' | 'completion' | 'gate' | 'region';
  observationId: string;
  included: { elements: number; candidates: number; values: number };
  omitted: Array<{ region: string; reason: 'irrelevant' | 'budget'; expandable: boolean }>;
  inputBytes: number;
};
```

- [x] 写投影失败测试：当前问题只带目标字段、对象身份、关联值、必要依赖、相关错误和候选差异；不重复全量 journal、完整用户原文和所有历史失败。省略区必须留下可展开摘要。
- [x] 写召回测试：正确 menu option 位于大量候选末尾、portal 属于触发控件、同名对象在不同 owner 下时仍进入候选；不得固定保留前 N 个。
- [x] 实现先无损去重、再能力过滤、再按问题取证。机械不可执行动作可从动作集合排除；被遮挡、未展开和尚未观察必须作为不同状态保留。
- [x] 模型观测改成“一次请求 = 一个 generation”：input 包含 goal/intent、候选摘要、问题和投影统计；output 包含选择、confidence、selected probability、margin、采用/拒绝理由。`jev_execution` 只保留 episode 汇总和关联 ID，不复制全部 input/output。
- [x] 写 Langfuse 序列化测试：同一 requestId 只有一个 JEV generation，start/end 时间都在该节点；不存在孤立 completed 节点；敏感原文按当前 capture 配置处理。
- [x] 运行 `rtk npx vitest run tests/jev-context.test.ts tests/model-observer.test.ts tests/jev-fill-controller.test.ts`。

**出口：** 每次低置信都能回答“问了什么、候选是否包含正确动作、哪些证据被省略、概率为何接近、最终为何采用/拒绝”；请求体缩小不能牺牲正确候选召回。

### Task 8：JEV-R4 以实验开关实现方案 B，方案 C 保持条件触发

**Files:** 修改 `src/server/jev-fill-controller.ts`、`src/server/jev-context.ts`、`scripts/benchmark-jev-browser.ts`；修改 `tests/jev-fill-controller.test.ts`、`tests/benchmark/jev-autonomy-metrics.test.ts`。不增加用户可见的新模式。

**Interfaces:** 方案 B 复用同一候选和 observation，只改变问题组织；同批 fan-out 不依赖另一题的未返回答案。

- [x] 先为 A/B 请求构造器写等价输入测试：相同 material、observation 和候选集合，只有 question shape 不同；expected state、恢复、阈值、provider 和 SDK 完全相同。
- [x] B 同批提出操作能力题与各操作对应候选题；响应后代码只消费已选操作对应的答案。禁止“先问 operation，再假装同请求里的 target 题知道 operation 答案”。
- [x] 为输入、只读下拉、菜单点击、多种动作同时可行和接近概率写测试；分别记录 JEV questions、input tokens、accepted decisions、错误绑定和时延。
- [x] benchmark 增加内部 `dispatch-shape=A|B`，不影响产品模式。至少对 debug 集做固定 seed 的配对 A/B；A 未正确的 pair 不用于时延胜负，但仍进入全量正确率和 cost-per-correct。
- [x] 仅当 A/B 都因 provider 输入预算或候选覆盖失败，且正确动作在完整索引中存在时，才创建方案 C 的后续任务：区域选择必须可扩展、不能永久删除未选区域。没有该证据则记录“不实施 C”。

**出口：** 选择 A 或 B 有真实同口径数据；不会因为 B 代码更新更晚、场景不同或 PLAN 更强而错误归因。

### Task 9：JEV-R5 建立三层测试金字塔和判定矩阵

**Files:** 修改 `testing/requirements/2026-09-21-jev-mode/2026-09-21-jev-mode-test-analysis.md`、`testing/TCO.md`；按前述任务修改对应 tests，不新建第二份同主题 test-analysis。

**验证矩阵：** 每个 TCON 至少有一个主要证据层；高风险项必须同时有浏览器层或真实 provider 层。

| TCON | 主要问题 | 必要证据 |
| --- | --- | --- |
| TCON-JEV-01 | Agent/JEV/脚本模式隔离 | 单元 + 集成；Agent prompt/control-flow 快照 |
| TCON-JEV-02 | JEV 快循环自主推进 | controller 集成 + 真浏览器 |
| TCON-JEV-03 | 候选完整且边界明确 | 纯函数 + 浏览器 portal/owner |
| TCON-JEV-04 | 分类恢复与 sent-unknown | 集成 + 故障注入浏览器 |
| TCON-JEV-05 | 暂停、补充、修改、授权 | 集成 + 浏览器 |
| TCON-JEV-06 | Langfuse 输入输出与归属 | 序列化 + 一次真实 trace |
| TCON-JEV-07 | 局部 scope/投影无误删 | 纯函数 + 大页面浏览器 |
| TCON-JEV-08 | PLAN patch 后回 Dispatch | 集成 + 真 provider |
| TCON-JEV-09 | 绑定复用与局部失效 | 集成 + 重排/remount 浏览器 |
| TCON-JEV-10 | code/JEV/LLM/user 归属可解释 | 指标反例 + trace |
| TCON-JEV-11 | provider/model/无 key 兼容 | client contract + smoke |
| TCON-JEV-12 | 真实准确率、速度、成本收益 | 冻结版本配对实验 + 业务 UAT |

- [x] 在测试分析中把旧“goal_state → next_action”当作被替换行为，不继续把实现顺序锁成需求；将 current TaskMaterial 设为主路径，legacy slots 只做兼容性测试。
- [x] 每个核心 mock 至少含一个错误但高置信、一个正确但相对接近、一个缺答/超时；禁止公共 helper 默认为 confidence=1 且永远选正确答案。
- [x] 对每个行为测试写清 oracle 来源：页面独立状态、可访问性树/DOM 事实、provider 响应、trace 归属或统计函数。不得用被测 controller 自己的 `completed` 同时作为执行逻辑和期望答案。
- [x] 为每个已修真实 bad case 建立“最小合成反例 + 通用机制断言 + 至少一个不同页面结构变体”，避免只复制原 trace 文案。
- [x] 使用 `challenging-test-designs` 的自校项复核：测试是否能在删除关键生产代码后失败、是否只验证调用次数、是否遗漏失败分母、是否把 mock/E2E 名称当真实端到端。

**出口：** TCO 能直接追溯到行为、代码 seam、测试层和证据文件；单测通过只支持对应契约，不再被写成真实可用结论。

### Task 10：JEV-R5 运行本地回归、真实 provider 和浏览器故障实验

**Files:** 不预设新增生产文件；修复只回到拥有该行为的前述模块。证据写入 `docs/validation/2026-09-24-jev-development-validation/`。

- [x] 先运行定向单测：

```bash
rtk npx vitest run \
  tests/task-material.test.ts \
  tests/jev-client.test.ts \
  tests/jev-context.test.ts \
  tests/jev-action-gate.test.ts \
  tests/jev-fill-controller.test.ts \
  tests/jev-agent.test.ts \
  tests/benchmark/jev-autonomy-metrics.test.ts
```

- [x] 再运行 SDK/浏览器结构测试：

```bash
rtk npx playwright test \
  tests/e2e/jev-observation.spec.ts \
  tests/e2e/jev-mode.spec.ts
```

明确记录：`jev-mode.spec.ts` 是 UI/协议 mock，不作为真实 provider 证据；`jev-observation.spec.ts` 是真实浏览器 + SDK 观察，不作为完整 Agent 证据。

- [x] 在隔离环境用真实 provider 执行固定 debug 集，至少覆盖输入、只读下拉、动态菜单、弹框保存、同名对象、用户补值、丢结果、260+ 候选。运行时不得把 expected state 传给模型。
- [x] 对每种 provider/model 单独报告 input tokens、output tokens、confidence、selected probability、margin、422/429/5xx/timeout、JEV accepted、ReAct recover 和最终正确性。不能混合平均后掩盖某个 adapter 失败。
- [x] 对 A/B 做相同源码、场景 hash、seed、provider、model、参数和重复次数的配对运行；保存原始 JSONL、汇总和失败样本索引。首次调参只用 debug cohort；heldout 一旦用于修复，下一轮必须换新 heldout 或标为 regression。
- [x] 运行全量 `rtk npm test`、`rtk npm run build`、`rtk npm run test:e2e`。若全量失败，区分本次回归、已有失败和环境问题，不能只贴最终 exit code。

**出口：** 功能契约、浏览器行为和真实 provider 三层均有证据；每个失败能回到材料、候选、投影、provider、执行或 oracle 之一。

### Task 11：JEV-R6 真实业务页面小流量验收

**Files:** 只新增去敏后的验收报告 `docs/validation/2026-09-24-jev-development-validation/real-page-acceptance.md`；发现问题后回对应模块和测试，不在验收脚本写业务特判。

- [ ] 冻结 5～10 条代表当前受众的任务：信息完整、信息零散、途中补充、途中修改、动态下拉、弹框新增、两个相似对象。Agent 与 JEV 使用相同起始页面和用户输入，顺序随机或交错执行以减小页面/服务时段偏差。
- [ ] 业务正确性由保存后的独立页面/后台结果判断；若暂时无法读后台，至少重新打开对象核验持久状态。截图或 trace 里的 input 文本不等于保存成功。
- [ ] 记录 end-to-end latency、用户等待、LLM PLAN/patch/recover/verify、JEV requests/accepted、SDK actions、Gate calls、provider 错误、人工接管、成本与最终正确性。
- [ ] 每条失败先分类再修：材料缺失、字段绑定错、正确候选未召回、JEV 选择错、SDK 无效果、读回误判、Gate 误拦、provider 故障、用户输入不足。禁止以 case 名称添加分支。
- [ ] 至少连续两轮固定回归集无新增严重回归，并满足下述推广门槛，才允许扩大 JEV 默认可见范围。

**推广门槛：**

1. JEV 最终正确率不低于同版本 Agent 对照，动态保存/选择类场景无“表面输入成功、持久状态失败”。
2. JEV 自主成功严格按 `jevAccepted>0 && llmRecoverCalls===0` 统计；另外报告纯确定性成功，不混为 JEV 收益。
3. 在双方都正确的配对样本上，中位端到端时延优于 Agent；全量 cost-per-correct 不劣化。小样本只报告区间和样本数，不写确定性百分比结论。
4. `PLAN_UNRESOLVED`、`LOW_CONFIDENCE`、`SCOPE_TOO_LARGE`、scope ID 不存在、重复误拦和 provider input-too-large 均有分类计数，不再以宽泛 fallback 汇总。
5. Gate 关闭时不存在 Gate provider 请求；Gate 开启时低置信/服务故障的用户授权路径可用，合法重复误拦率在验收集为 0。
6. Langfuse 能从一次 JEV generation 看到可读 input/output、概率与采用结果，并能沿关联 ID 找到派发和读回；episode 汇总不重复堆砌请求正文。

**出口：** 形成“推广 / 保持实验 / 回退”的明确决定及证据，不以服务成功启动、单测全绿或单条演示成功作为推广依据。

**2026-09-25 执行结果：保持实验。** 已完成真实浏览器 + SDK + TypeSafe JEV provider 的本地复杂组件验收，最终 trace `bb25b08c-710e-468a-a5ca-d02fb256885a` 为 `jevAccepted=1`、`llmRecoverCalls=0`，页面五个字段独立读回正确；全量 Vitest 950/950、Playwright 145/145（另 4 skipped）、构建和 TypeScript 通过。仓库仍未实现真实 Maycur Adapter/UAT，以上五个真实业务验收项保持未勾选，不能据此推广。完整证据见 [JEV-R6 页面验收与推广决定](../../validation/2026-09-24-jev-development-validation/real-page-acceptance.md)。

---

## 2. 每个任务统一执行模板

实施者对每个 Task 都按以下顺序执行，不能先改生产代码再补一个永远会绿的测试：

1. 从对应 TCON 和真实失败中写一个最小、可判定的失败测试。
2. 运行最小命令，确认失败原因是目标旧行为，不是 fixture、类型或环境错误。
3. 做最小生产改动；优先修改现有 seam，避免复制 helper、状态机和计数器。
4. 重跑最小测试，检查关键生产分支被覆盖；临时删除/反转关键逻辑时测试应失败。
5. 运行相邻回归，并核对 Agent、JEV、脚本三模式的调用归属。
6. 到浏览器层后再处理交互时序、portal、重绘和读回；不得把单元 mock 行为当浏览器事实。
7. 到真实 provider 层后保存模型、参数、输入摘要、输出分布、源码/场景 hash 和成本；不得泄露 key。
8. 更新计划复选框和证据链接。用户未要求提交时不创建 commit；如执行会话明确要求提交，每个 Task 一个聚焦提交。

## 3. 最终验收包

最终验收必须同时包含：

- 改动清单：每个文件为什么改，哪些模式受到影响。
- TCO 追溯：TCON-JEV-01～12 对应的自动化和人工证据。
- 失败目录：未解决问题、复现条件、影响和下一步，不能只列“偶现”。
- 指标报告：正确率、JEV 自主率、确定性成功率、LLM recover 率、时延、成本、provider 错误和 Gate 结果。
- 证据身份：源码/构建/场景/userAnswers/provider/model/参数 hash 或明确版本。
- 模式隔离证明：Agent ReAct prompt 与控制流未改，脚本路径未被 JEV PLAN/Dispatch 接管。
- 可观测截图或 trace 链：PLAN → JEV generation → dispatch → SDK result/readback → next/complete；Gate 另链展示。

## 4. 计划自检

- [x] 规格覆盖：PLAN 硬编码、材料缺失、Dispatch 动作设计、Gate 独立、上下文剪枝、低置信、provider 切换、Langfuse、重复操作、动态组件、模式隔离均有任务与验收。
- [x] 证据覆盖：每个关键结论均指定 oracle 和层级，没有用 mock E2E 冒充真实 provider/browser。
- [x] 类型一致：新增接口基于现有 `TaskMaterial`、`JevControllerState`、`MeasuredRun` 和 `JevEvaluator` 增量演进，没有第二套 controller。
- [x] 无占位符：不存在“补测试”“处理错误”“按需优化”这类无法执行的步骤；条件任务写明触发证据和不实施条件。
- [x] Ponytail 审查：每个新增抽象服务于一个已知 seam，方案 B/C 不提前产品化，未增加业务规则和重复框架。
- [x] Test Privateer 审查：至少有一个测试能杀死每个关键错误实现；失败和接管进入分母；真实页面结果独立于被测 controller。
