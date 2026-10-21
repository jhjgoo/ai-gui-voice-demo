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
