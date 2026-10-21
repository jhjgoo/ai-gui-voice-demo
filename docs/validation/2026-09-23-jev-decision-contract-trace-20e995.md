# JEV 决策契约与 Gate 观测根因调查

日期：2026-09-23  
Trace：`20e995f0797a9841732a889b29658f0d26c17d9eac496baf9bb618d137c56663`

## 结论

本次失败不是 JEV 单点能力不足。当前实现把任务状态、动作候选和控制器状态混在同一个 Choice 中，又用固定高阈值拒绝结果；被拒绝后，LLM recovery 的成功动作没有推进当前材料目标，导致同一 `g_header` 被连续重新求值。

该 trace 中：

- `jev.plan` 1 次，耗时 3.884 秒，输入/输出 3155/1172 tokens。
- `jev.decide` 7 次，合计耗时 4.301 秒，输入/输出 21056/947 tokens。
- `llm.recover` 7 次，合计耗时 15.345 秒，输入/输出 45960/3583 tokens。
- 7 次 JEV 选择全部为 `complete` 或 `no_match`，没有一次选择真实动作候选。
- 7 次均被固定 `probability >= 0.8` 且 `margin >= 0.2` 的规则判为 `LOW_CONFIDENCE`。
- 7 次请求的当前目标始终为 `g_header`，没有随 LLM recovery 的页面推进而切换。
- trace 中不存在 `jev.action_gate` 或独立 `jev.gate` 节点。

## 观察与根因

### 1. `jev.plan` 确实包含业务 case 硬编码

`src/server/jev-fill-controller.ts` 的 planner system message 包含：

> Example: for “高铁票 553 元”, include both “高铁票” and “553” as values/valueRefs, and do not create value “元”.

该内容不是 Langfuse 拼接，也不是 JEV 生成。它是为了约束多值拆分加入的业务示例。当前文件尚未纳入 Git，无法追溯到已提交变更。

这属于通用 planner 契约中的 case 定向修补，应改为可验证的通用不变量和 schema/linter 约束。它不是本次 7 次 `LOW_CONFIDENCE` 的直接触发点；直接触发点发生在计划生成后的候选构造与状态机。

### 2. 候选构造产生大量语义无效动作

`goalCandidates()` 对当前目标的所有 `valueRefs` 与所有可写输入框做笛卡尔积。trace 首次请求中出现了以下真实候选：

- 报销标题 ← 每刻科技
- 报销标题 ← 华东销售部
- 报销标题 ← 客户 A
- 日期 ← 每刻科技 / 华东销售部 / 客户 A
- 金额 ← 每刻科技 / 华东销售部 / 客户 A
- 说明 ← 每刻科技 / 华东销售部 / 客户 A

此前只收紧了“确定性编译器不得把值写入无关空字段”，但同一批无效配对仍被发送给 JEV。JEV 因而没有在若干可执行下一步中择优，而是在大量明显错误动作、`complete` 和 `no_match` 之间判断。

### 3. `complete`、`no_match`、`more` 与动作候选混成一个 Choice

当前 `nextMaterial()` 给同一个 Choice 注入：

- `c0...cN`：页面动作；
- `complete`：目标完成状态；
- `no_match`：候选缺失状态；
- `more`：分页控制状态。

这四类选项不在同一决策维度。动作选择是在可执行动作之间择优；完成是读回验证；无匹配是候选生成或语义绑定结果；翻页是控制器流程。

在本 trace 中，JEV 给出的主要分布是：

| 轮次 | 首选 | 首选概率 | 次选 | 次选概率 | provider confidence |
|---|---:|---:|---:|---:|---:|
| 1 | complete | 0.65 | no_match | 0.30 | 0.62 |
| 2 | complete | 0.62 | no_match | 0.26 | 0.57 |
| 3 | no_match | 0.53 | complete | 0.28 | 0.48 |
| 4 | complete | 0.65 | no_match | 0.30 | 0.62 |
| 5 | complete | 0.71 | no_match | 0.18 | 0.67 |
| 6 | no_match | 0.43 | complete | 0.43 | 0.37 |
| 7 | no_match | 0.49 | complete | 0.40 | 0.43 |

这些结果说明 JEV 主要在判断当前目标是否已完成或没有合适动作，而非在真实动作之间犹豫。

### 4. 置信度门槛没有使用 JEV 的 confidence，也没有按动作风险校准

`acceptedChoice()` 忽略 provider 返回的 `confidence`，统一要求首选概率不低于 0.8，且与第二名差值不低于 0.2。所有目标、输入、导航、可逆点击和潜在高风险动作共用同一门槛。

这会把“可逆、可读回的普通填写”和“不可逆副作用”当成同一风险等级，也让 `complete/no_match` 分走的概率直接造成动作失败。门槛应依据真实样本校准，并由代码按决策类型与后果分层。

### 5. LLM recovery 成功后没有推进当前目标状态

JEV 在 `acceptedChoice()` 抛出 `LOW_CONFIDENCE` 前没有进入 `dispatchMaterialCandidate()`，因此：

- `awaitingActionResult` 没有设置；
- recovery 动作结束时 `noteActionResult()` 立即返回；
- recovery 的读回没有关联到 `g_header`；
- `g_header` 的完成检测又被全页任意 pending click 等条件干扰。

结果是主模型已经继续新增和保存费用明细，控制器仍连续七轮拿 `g_header` 重新生成候选。这是循环和主模型大量接管的状态同步根因。

### 6. Gate 不可见有两个原因

本 trace 中 Gate 没有被调用：动作 Choice 在进入 `dispatchMaterialCandidate()` 前已全部被 `LOW_CONFIDENCE` 拒绝，控制器 Gate 没有机会运行；JEV 模式下的 LLM recovery 又被 `gateAgentAction()` 的 `mode === agent` 条件跳过。

观测模型也不完整：

- 控制器 Gate 的真实 provider 调用复用通用 `evaluate()`，Langfuse 名称仍是 `jev.decide`；
- 随后的 `jev.action_gate` 仅是 EVENT，无法和真实 provider generation 清楚对应；
- Agent 模式的 Gate 使用原始 evaluator，真实调用没有走 generation 观测封装。

因此“没有 Gate 节点”既可能表示未调用，也可能表示调用身份被 `jev.decide` 淹没；当前 trace 属于前者。

## 建议的决策边界

建议把 JEV 模式拆成四类原子判断，每类只做一个维度：

1. **绑定判断**：针对一个 prepared value，判断哪个可写控件与其语义字段匹配。候选必须先满足机械 affordance，不再生成值×所有空字段的笛卡尔积。
2. **动作选择**：只在已经合法的真实动作候选之间 Choice；候选集合中不放 `complete`、`no_match`、`more`。
3. **完成核验**：控制器先做确定性读回；确需语义判断时单独询问 JEV 当前证据是否足以证明该目标完成，再由控制器更新目标状态。
4. **动作 Gate**：对即将派发的完整动作，独立判断执行、重观察、重规划或请求授权。该判断不承担候选绑定和目标完成。

控制器状态建议显式区分：`ready → binding → executable → dispatched → verifying → completed`，以及 `candidate_absent`、`candidate_ambiguous`、`needs_patch`。`no_match` 和 `complete` 成为状态转换结果，不再作为动作选项；`more` 由控制器分页或层级检索处理。

每个真实 JEV provider 请求只产生一个 generation，并按用途命名：`jev.bind`、`jev.select_action`、`jev.verify_goal`、`jev.gate`。本地规则、缓存命中和证据复用只记 event 或 execution metadata，不伪造成模型调用。

## 待确认的设计决定

1. 绑定判断采用“每个值对候选控件并行判断，再由代码组合”，还是“每个值一个 Choice 直接选控件”。前者更原子、可解释，后者请求和输出更小。
2. 低风险、可逆且有强读回的输入动作，是否允许中等 confidence 执行一次并立即核验；高风险动作始终进入 Gate/授权链。
3. LLM recovery 是否必须返回它推进的 `goalId/valueRefs`，让控制器在下一观察中只验证并更新对应目标，随后立即交还 JEV。
4. 对实际 provider Gate，是否采用独立 `jev.gate` generation；本地证据判定只记 `jev.gate.local` event。

## 证据位置

- Planner 与材料状态：`src/server/jev-fill-controller.ts`
- Gate 构造与语义：`src/server/jev-action-gate.ts`
- Agent/JEV 调度与 Langfuse 包装：`src/server/agent.ts`
- Langfuse observation 序列：通过 `langfuse-cli api observations list --trace-id ...` 获取，原始副本仅保存在本机临时目录，未提交业务数据。
