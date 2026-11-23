# Spec Delta

## ADDED Requirements

### Requirement: Terminal batch evidence

每个已接受的批工具请求 MUST 在连接仍可发送时返回一次同 requestId 结果。批执行与恢复观察均失败时 MUST 返回不确定结果，observation 允许为 null，不得伪造新观察或重放动作。stoppedAt SHALL 表示零基停止动作索引：动作失败时指失败项，下一项未发送时指该未发送项；完整完成时省略。

#### Scenario: Execution and recovery observation fail
- **WHEN** 批执行抛错且恢复观察也抛错
- **THEN** 返回一次不确定批结果及 null observation，上层保留未知派发事实并要求新观察。

#### Scenario: Second action fails
- **WHEN** 第一项成功而第二项失败
- **THEN** stoppedAt 为1，用户文案显示第2项，已有结果保留且后续项不执行。

#### Scenario: Gate stops the next action
- **WHEN** 第一项成功后 Gate 阻止第二项
- **THEN** stoppedAt 为1，第二项保持未派发，不能重放第一项。

#### Scenario: A later batch action throws
- **WHEN** 已有动作成功，后续动作在执行或读回中抛错
- **THEN** 批结果保留成功前缀及当前项的不确定结果，停止索引指向当前项，不能退化为从第一项开始的全批未知结果。

#### Scenario: Batch arrives during user takeover
- **WHEN** 接管期间收到批请求，且恢复观察成功或失败
- **THEN** 均返回一次匹配批请求类型的结果；观察失败使用 null，不执行批动作或丢失 requestId。

#### Scenario: Resume after a missing batch readback
- **WHEN** 批回执包含成功前缀及未知结果，但没有最终观察，随后同一任务恢复
- **THEN** journal 保留独立的不完整事务和本批统计，不污染上一事务；恢复不得清除这些事实或伪造观察。候选投影必须保留其未知派发与缺失读回信息。

### Requirement: Adapter failure isolation

单动作与批动作 SHALL 共用受信 Adapter 的原语计划语义；Adapter 补充观察失败不得丢失已获取的 Generic 页面事实。计划异常仅在未派发时可回退 Generic，部分派发后 MUST 保留进展且不得重放。

#### Scenario: Batch needs an adapter plan
- **WHEN** 批中的动作由 Adapter 提供有效原语计划
- **THEN** 按单动作相同路径执行、读回和失败处理。

#### Scenario: Supplement fails
- **WHEN** Adapter 补充观察抛错
- **THEN** 本实例后续采用安全 Generic 观察，返回真实页面事实而非整轮失败。

#### Scenario: Adapter dispatch is uncertain
- **WHEN** Adapter 原语返回 uncertain，无法证明未派发
- **THEN** 保留该不确定结果，不进入 Generic fallback 或重放动作。
