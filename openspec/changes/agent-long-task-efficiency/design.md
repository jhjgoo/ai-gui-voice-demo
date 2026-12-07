# Design

## Context

动机与真实 trace 基线见 `proposal.md` 和 `docs/validation/2026-10-20-agent-long-task-efficiency/trace-analysis.md`。当前 `projectContext` 从 `WorkspaceJournal` 取得 checkpoint、recent transactions、task baseline 和最新页面投影；`projectAgentPageObservation` 已对大型 action space 做结构化 scope 投影，但历史事务仍是主要增长来源。模型记录已经能保存 provider usage、输入字节和调用关联，适合做同条件对照。普通 Agent 的 ReAct 循环、system prompt、动作协议与 SDK 观察/执行合同必须保持不变。

## Goals / Non-Goals

**Goals:**

- 把模型输入拆成可审计的事实类别，能够说明每一段为何进入本轮决策，以及哪些历史事实被省略、摘要或保留。
- 在不改变页面执行语义的情况下，减少长任务中重复历史的 provider input tokens 和模型往返，并在完整任务 oracle 下验证收益。
- 保留当前页面的可执行目标、对象归属、用户变更、派发/效果/读回区别和保存终点；对摘要失败、预算不足和输入错误给出可追踪出口。
- 让 Langfuse/本地观察记录候选投影版本、原始/投影估算、实际 usage 和完整任务关联，支持复盘而不记录页面敏感正文。

**Non-Goals:**

- 不将普通 Agent 拆成 PLAN/Dispatch，不把 JEV 或 Gate 重新接入本 change。
- 不修改普通 Agent 的 system prompt、工具名称、工具参数语义、action-batch policy、SDK observation/execute/readback、页面句柄生命周期或业务完成判定。
- 不引入 gzip、压缩模型、任意代码执行、selector 生成器或新的持久化工作流；不以 JSON bytes、单次调用通过或模型自报完成作为采用依据。

## Decisions

### 1. 先做输入分解和基线，再改变投影

复用 `WorkspaceJournal`、`projectContext`、`projectAgentPageObservation` 和 `ModelObserver`，新增仅供实验/观测的投影版本标识与安全计数。每次模型请求记录：任务/episode/decision 关联、projection variant、估算字节、provider input/output usage、页面 revision、历史事务数/摘要数和省略原因；开启 prompt 捕获时仍遵守现有脱敏开关。

备选方案：直接把 `JSON.stringify` 改成缩进更少或自定义短键。放弃原因：当前已经是紧凑 JSON，trace 显示主要体积来自 `agentHistory` 的语义内容；短键还可能损失可解释性，并不能证明 tokenizer 或正确率收益。

### 2. 采用“事实类别 + 有界投影”，不采用模型自写摘要

候选输入分三层：

1. **当前决策事实**：用户原始请求及已接纳修改、最新 observation 的页面身份/状态/可执行元素、当前未完成/阻塞动作。
2. **必要因果事实**：最近仍影响下一步的完整 action → result → observation 事务，含 dispatch/effect/读回和对象归属；旧句柄只作历史证据，不作为可执行 target。
3. **可压缩历史**：更早事务按宿主生成的有来源条目保存“目标、动作类型、结果、对象锚点、是否已核验、是否仍有未完成影响”；无法安全归纳时保留原事务或减少历史条数，不让模型补写事实。

优先实现最小安全候选：按事务边界从尾部保留，超出预算时将更早事务转换为结构化 `historyDigest`，并将当前用户变更与未完成项置于独立字段。摘要由代码从已记录事实生成，不调用第二个 LLM；若某事务含未知派发、冲突对象归属或用户修改，禁止压成已完成。现有 checkpoint 仍保留并作为来源之一，不能覆盖最新页面。为提高长任务多轮调用的 Prompt Cache 前缀命中率，仅在 `candidate` 变体中按“稳定前缀在前、逐轮易变字段在后”的顺序序列化投影字段（`taskBaseline` → `checkpoint` → `historyDigest` → `agentHistory` → `agentState` → `browserState`），不改变字段结构或 `baseline` 序列化顺序。

备选方案：让模型先总结历史再继续。放弃原因：增加一次模型调用和失败面，且模型自评不能作为独立业务 oracle；后续若有证据可另立 change。

### 3. 页面投影按需，但执行校验仍使用最新完整 observation

沿用 `projectAgentPageObservation` 的 scope 机制，只改变送入模型的可见投影策略：首轮/恢复/页面结构变化提供完整可执行 action space；连续同 revision 的局部动作可提供与当前目标相关的 scope 和变化摘要。任何 `execute_page_action` 仍在服务端以最新 observation、当前 document/pageRevision 和 alias map 做校验；模型未看到的目标不能被猜测或通过旧历史执行。

用户回答恢复是高风险页面变更窗口：若首个动作目标无效且结构化 repair 仍重试旧 alias，Agent 不把该 repair 当作可执行决策，而是派发一次 `observe_page`。该次强制观察后的下一轮输入使用完整 action space，使模型只能从当前观察选择新目标；普通首轮运行中“一次 repair 后仍失败即终止”的保护保持不变。

备选方案：只发送页面 diff。放弃原因：新模型回合可能需要未改变但仍相关的候选；diff 仅可作为补充，不能替代首次/恢复时的完整事实。

### 4. 采用门槛以完整任务为单位

对每个候选固定 provider/model、thinking/tool choice、任务文本、页面 fixture/真实页面起始状态和执行设置，交错运行 baseline 与 candidate。结果由独立 oracle 读取正确对象/字段、额外副作用和保存结果；统计所有尝试（失败、超时、provider 错误、跳过）。只有同时满足 spec 中的 token、耗时、正确率和副作用门槛才允许切默认；否则保留 baseline 并记录候选不采纳。受控 fixture 只证明机制，真实 Runtime 另行记录，不能合并分母。

### 5. 失败与回滚

投影构造失败、摘要字段不合法或保留事实无法满足容量时，回退到当前 baseline projection；若 provider 仍报 context-length，沿现有一次 compact-and-retry，不重放工具。实验配置通过显式 `AGENT_CONTEXT_PROJECTION_VARIANT` 选择，默认保持 baseline，直到完整任务证据达到采用门槛。撤回只需关闭 variant，不改变 journal 原始记录和 SDK 协议。

## Risks / Trade-offs

- **[Risk] 历史剪枝漏掉仍影响目标的约束或对象归属。** → 保留用户变更、未完成项、未知/冲突事务和最近完整因果链；用相同任务的多对象、修改、保存、异步页面反例验收。
- **[Risk] 结构化摘要让模型过度信任已核验状态。** → 摘要只由宿主事实生成，显式区分 dispatched/effect/readback/persisted；独立 oracle 不接受模型完成声明。
- **[Risk] 只减少 bytes，provider tokens 或耗时不降。** → 以实际 provider usage 和每正确任务总耗时作为采用门槛；失败候选不接默认。
- **[Risk] 模型输入变短导致 stale/invalid target 增加。** → 执行前继续使用最新 observation/alias 校验，记录 stale/invalid target 率，任何新增回归阻止采用。
- **[Risk] 输入观测包含页面敏感内容。** → 延续现有 `LANGFUSE_CAPTURE_PROMPTS` 开关和脱敏日志；默认只记录版本、尺寸、计数和关联键，不把原始 prompt 写入新报告。
- **[Risk] 与既有 checkpoint/compaction 规则冲突。** → 先用回归固定事务边界和一次压缩重试，再在同一调用入口替换投影；不修改 `ContextBoundAgentLoop` 的重试次数或工具派发。

## Migration Plan

1. 冻结并提交本报告所引用的 trace 摘要、当前 baseline projection 指纹和测试环境信息。
2. 先实现 variant=baseline 的观测字段和离线投影分解，不改变输入语义；通过确定性测试后再启用候选。
3. 实现宿主生成的有界 history digest 和按需页面投影，默认关闭候选；运行固定 fixture/真实 Runtime 对照。
4. 只有完整任务门槛达成才切换默认；否则保留实验开关和失败报告。回滚为关闭候选 variant，原 journal/SDK 协议无需迁移。

## Open Questions

无会改变当前 spec、设计或任务拆分的未决问题。候选摘要字段的最终名称和 provider tokenizer 适配属于实现时的局部选择，必须在任务验证中记录，不得改变事实保留边界。
