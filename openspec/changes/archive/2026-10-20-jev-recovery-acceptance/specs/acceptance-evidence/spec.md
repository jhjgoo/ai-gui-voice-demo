## ADDED Requirements

### Requirement: Recovery acceptance proves the triggered path

恢复验收 MUST 证明目标故障实际触发、恢复由正确角色处理、继续后任务结果可独立核对；正确等待只能算恢复行为通过，不算业务任务完成。

#### Scenario: Invalid initial material
- **WHEN** 真实生命周期得到非法引用的 PLAN
- **THEN** 保存触发证据和具体 issue，证明修复前 execute 为零、同一 PLAN 修复后可继续，普通 ReAct 没有代做

#### Scenario: Unknown dispatched effect
- **WHEN** SDK 动作已发送而回执丢失
- **THEN** 先读取实际对象和副作用计数，证明既没有盲重发也能在结果明确后继续

### Requirement: Natural-language task acceptance includes real planning

完整任务验收 SHALL 从原始任务经真实 PLAN、JEV 和 SDK 起跑，并覆盖多轮补充、授权生成、修改、表面错位、动态搜索、对象重建与竞态；不能预置最终材料绕过 PLAN。

#### Scenario: Estimated content through actual resume
- **WHEN** 用户通过真实 user.answer/resume 授权估值
- **THEN** 独立核对授权范围、生成值格式/来源与页面归属，授权句不得成为字段值，也不能用固定553作为答案

#### Scenario: Fresh held-out plan task
- **WHEN** PLAN prompt 候选完成开发集比较
- **THEN** 用未参与调参的新任务核对结构、引用、覆盖和语义；用过的留出转回开发资产，不能继续声称盲测

#### Scenario: Different task endpoints share the same field values
- **WHEN** 两条任务分别要求只填不保存和填写后保存，且读回字段值相同
- **THEN** oracle 分别按字段状态及持久化终点判断，不能统一要求保存，也不能把未保存当成保存任务通过。


### Requirement: Tool loop acceptance includes natural planning and full cost

新JEV验收 SHALL 使用真实初始PLAN、实际provider工具决策及SDK执行，独立核对原始需求、对象结果与副作用。固定正确材料回放、schema通过、工具被调用或provider高概率不能替代全链通过；未触发分支不得计覆盖。普通Agent对照保持既有ReAct/prompt，实际provider结果分报。

#### Scenario: Frozen task succeeds while natural planning fails
- **WHEN** 注入正确任务批次能完成，但自然语言首次PLAN遗漏名称或终点
- **THEN** 前者只计Dispatch隔离证据，完整任务仍失败；不得将二者合并成功分母。

#### Scenario: Router increases serial latency
- **WHEN** 新循环增加路由、参数或结果调用
- **THEN** 成本和耗时计全部真实请求、失败与重规划，报告正确任务配对和全尝试每正确任务成本，不仅比较执行工具阶段。

#### Scenario: High local result probability but no saved object
- **WHEN** 任务要求保存而实际对象数量/持久状态不满足，模型却宣称完成
- **THEN** 独立oracle判失败并保留错误肯定证据，不能用本批完成或模型自报覆盖抵消。

### Requirement: Probability policy comparison proves correction and final outcomes

本轮 SHALL 以冻结旧Dispatch和取消概率否决Dispatch进行同配置原生JEV完整对照；每组十二类各三次。错误注入与自然错误分别报告，oracle不可替PLAN决定纠错。正确率、错误残留、重复持久化、假完成及包含所有PLAN复核的总耗时必须同时呈现。

#### Scenario: A wrong value is repaired
- **WHEN** 一次执行后页面出现错误值或错误对象变更
- **THEN** 保留错误及注入记录，真实PLAN/Dispatch根据读回修正后独立核对全部原请求终点；报告PLAN是否实际参与，不能将JEV自行恢复算PLAN纠错。

#### Scenario: A save is pending but already persisted
- **WHEN** 存储已有一条记录而页面尚在等待显示结果
- **THEN** 最终必须恰好一条正确记录，不把可重复点击/调用成功当授权重存；全部重复存储事件计缺陷。

#### Scenario: Probability policy shows no net benefit
- **WHEN** 取消否决后更常执行但最终正确率下降、出现新增错误副作用或耗时未改善
- **THEN** 如实报告不支持推广及具体失败，不删除失败、不改oracle刷通过；runtime接入和整体产品验收仍保持开放。


### Requirement: 纠错验证区分新增偏差与合法多对象
恢复验收 SHALL 同时包含违反限制的真实注入、正常局部重试、额外对象、既有合法对象和用户请求多对象。固定无概率否决基线与候选完整流程对照，独立结果依据不参与模型决策。

#### Scenario: 对照完成但仍有失败
- **WHEN** 真实模型首次尝试存在失败或无进展复核
- **THEN** 保留原始请求、响应、最终独立页面判据及耗时，不用重跑或mock覆盖失败，不标整体出口通过


#### Scenario: Evidence-supported correction is part of the original task
- **WHEN** valid execution evidence and the current page show unintended excess results caused by this task
- **THEN** PLAN SHALL treat supported correction as outstanding original work without requiring a separate cleanup request, while preserving legitimate existing and requested multiple objects
- **AND** no-history planning, Dispatch Choice adoption, independent Gate and ordinary Agent SHALL remain unchanged; no extra model vote or budget expansion is introduced


### Requirement: Local PLAN material and runtime share the accepted contract
PLAN SHALL reserve transient observation IDs for target, keep intent and constraints semantic, and attach only effective user restrictions applicable to the current task. JEV runtime SHALL consume the validated local tasks through dedicated PLAN/Dispatch with independent Gate and unchanged ordinary Agent ReAct.

#### Scenario: Localization does not become a semantic restriction
- **WHEN** PLAN copies a current observation ID into intent or constraints without an explicit user literal basis
- **THEN** the existing targeted repair receives the exact invalid field path before execution; ordinary business literals resembling IDs remain valid

#### Scenario: Revealing a surface precedes later work
- **WHEN** the user asks to open then fill a not-yet-visible surface and stop after filling
- **THEN** the reveal task contains no later fill completion condition, no speculative value and no unrelated global protection rule; the original request remains for the next PLAN batch

#### Scenario: Runtime resumes the same dedicated loop
- **WHEN** an actual runtime JEV task receives a valid answer or amendment after suspension
- **THEN** effective facts and real execution evidence reach the same PLAN, stale batches cannot execute, and actions still pass through the independent Gate and SDK request boundary

#### Scenario: User endpoint does not require all unrelated fields
- **WHEN** fresh PLAN review confirms the user's open-only or no-save endpoint
- **THEN** JEV may complete that request without requiring every visible required field or switching to ordinary Agent; the completion is not submission authorization


## ADDED Requirements

### Requirement: Preserve failed parameter trials before daily integration
Acceptance evidence SHALL retain the original native module and runtime attempts when a parameter defect is discovered. A revised serializer SHALL receive a complete runtime rerun with current source hashes before daily service restart is accepted.

#### Scenario: Null prepared content causes a route rejection
- **WHEN** a frozen native trial repeatedly returns an executable task to PLAN and omission of synthetic null improves the identical input
- **THEN** validation includes missing-content negative cases, explicit-empty-value contracts, and the complete actual runtime scenario set after the change
- **AND** original failures remain visible rather than being replaced by successful retries
