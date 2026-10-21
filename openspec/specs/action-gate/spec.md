# action-gate

## Purpose

定义跨脚本、Agent 与 JEV 模式的可选语义执行判断边界，将重复与风险判断从通用 SDK 中分离，并以动作身份和新鲜页面证据约束人工授权，保证开关语义与观测记录一致。

以 2026-09-23 角色分离方案及本会话确认覆盖 2026-09-22 的旧 Gate 方案：不复用 Dispatch 选中概率作为许可、不低置信自动放行、不默认主模型兜底。具体完成与证据见历史实施记录；本轮只迁移合同。

## Requirements

### Requirement: Independent cross-mode switch

Gate SHALL 作为独立于执行模式的开关存在。当前试验阶段新运行默认关闭，由用户显式开启，与 runtime-mode-isolation 的 gateEnabled 默认值一致。开启时三模式每条可派发动作经过统一 Gate 边界；关闭时不做 JEV 语义风控，但 SDK 机械有效性、传输幂等和宿主显式授权约束仍生效。

#### Scenario: Enabled batch
- **WHEN** Agent 在 Gate 开启时提出批量动作
- **THEN** 逐条判断、执行并读回，页面变化使尚未执行动作 deferred 重新提议；不得以 batch 绕过判断。

#### Scenario: Disabled gate
- **WHEN** 任一模式关闭 Gate
- **THEN** 不产生 Gate provider 调用；JEV 模式自身 Dispatch 调用不受此开关替代。

### Requirement: Judge proposed action without replanning

Gate SHALL 接受已生成的完整动作、目标与页面证据、近期派发/读回和授权上下文，判断重复与风险；不选择控件或生成 PLAN。SDK 不按提交、删除、付款等业务词推断结论。

#### Scenario: Meaningful repeated operation
- **WHEN** 同动作被再次提出且页面、用户事实或读回已变化
- **THEN** 把相关事实交 Gate 判断，不能仅相同签名在 SDK 永久阻断。

#### Scenario: Dispatch selected candidate
- **WHEN** Dispatch 高置信选中了一个候选
- **THEN** 仅目标选择置信度不构成 Gate 许可，也不得将 candidate_feasible 当成 Gate 节点。

### Requirement: Uncertainty routes to human authorization

Gate MUST 对低置信、uncertain 或服务失败说明不确定原因，由用户决定是否一次放行，不能伪称高风险或重复，也不能自动放行。可信不当重复先退回原提议者重新决策。

组合顺序 SHALL 为：可信 redundant 先退回；否则宿主强制授权或可信 authorization_needed 暂停并请求授权；否则任一问题低置信、uncertain 或服务失败请求用户决定。只有 repeat=needed 与 risk=ordinary 均达到经验证的采纳标准、且无宿主强制授权时才可自动放行。阈值需按 provider 校准，不将 confidence 当业务正确率保证。

#### Scenario: Confident risk without host declaration
- **WHEN** 宿主没有声明 requiresUserAuthorization，但 Gate 可信判断当前动作需要授权
- **THEN** 当前动作暂停并请求一次性授权，不能因为 confidence 高而自动执行

#### Scenario: Both judgments support ordinary execution
- **WHEN** 同一新鲜动作的重复与风险判断均可信，分别为 needed 与 ordinary，且无宿主强制授权
- **THEN** Gate 可放行该动作并等待 SDK 读回，不能将批准用于其他动作

#### Scenario: Unavailable gate service
- **WHEN** Gate 开启但服务不可用
- **THEN** 用户看到当前单条动作和故障原因，可授权或拒绝；拒绝后退回原提议者。

#### Scenario: Redundant action
- **WHEN** Gate 可信判断当前动作是不当重复
- **THEN** 该动作不派发，理由交回 Agent、Dispatch 或脚本控制器；新证据下允许重新提出。

### Requirement: Authorization refusal returns to the proposer

系统 MUST 对所有 Gate 授权拒绝使用同一出口，包括可信风险、低置信/uncertain、服务不可用及宿主强制授权：不派发被拒动作，携带拒绝事实、动作身份和当前证据回到原 Agent、Dispatch 或脚本控制器。Gate 不自行改写动作、生成 PLAN 或切换模式。原提议者重新决策；没有可行替代时明确等待/阻塞，不能将一次拒绝直接等同整单失败，也不能原样循环请求同一授权或绕过拒绝。

#### Scenario: Risk or uncertainty authorization declined
- **WHEN** 用户拒绝因可信风险或低置信/uncertain 发起的当前动作授权
- **THEN** 该动作执行次数保持为零，拒绝回到原提议者；其可基于当前事实提出不同方案，无替代时说明等待原因。

#### Scenario: Service failure authorization declined
- **WHEN** 用户拒绝 Gate 服务不可用时的一次放行请求
- **THEN** 使用相同的返回出口；不因服务故障强制普通 ReAct 接管，不在后台派发被拒动作。

来源：[PLAN/Gate/Dispatch 方案](../../../docs/superpowers/specs/2026-09-23-jev-plan-gate-dispatch-optimization.md) 的人工拒绝流转及 [Dispatch 方案第 6 节](../../../docs/superpowers/specs/2026-09-24-jev-evidence-dispatch-options.md)；与本会话“先退回重新决策”一致。

### Requirement: Single-use fresh authorization

系统 MUST 将人工批准或可复用 Gate 决定绑定完整动作身份与页面证据，宿主强制授权不能被模型降低；批准不得跨动作或过期复用。

#### Scenario: Page changes during confirmation
- **WHEN** 用户确认前对象或页面证据变化
- **THEN** 废弃旧批准，重新观察并提议，不能执行旧动作。

#### Scenario: Same approved action
- **WHEN** 用户同意且动作证据仍有效
- **THEN** 只消费一次批准，按宿主要求附加 SDK 授权；不重复问同一 Gate，不伪造无 target 动作的 SDK token。
