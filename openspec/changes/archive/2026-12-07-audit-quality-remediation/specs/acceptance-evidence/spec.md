# Spec Delta

## ADDED Requirements

### Requirement: Reproducible deterministic quality gate

项目 SHALL 提供一个本地和 CI 共用的确定性验证入口，包含类型与生产代码 unused 检查、单元、构建、默认浏览器回归、确定性 P0、OpenSpec 与当前文档/迁移身份检查。该入口 MUST 不依赖真实模型凭据、生产服务或日常已启动服务；任一步失败返回非零，保留失败记录。

#### Scenario: Default browser suite excludes P0
- **WHEN** 完整工程门禁执行
- **THEN** 默认 E2E 和确定性 P0 分别执行并记录，不把前者成功视为后者已执行。

#### Scenario: Historical source and maintained context differ
- **WHEN** 合法维护 TCO 等当前入口
- **THEN** 冻结迁移来源仍可独立校验，当前入口做链接/身份验证，不伪造原始历史 hash。

### Requirement: Browser evidence for interaction claims

隐藏、焦点、模态与 CSS 层叠的验收 SHALL 使用真实浏览器观察。模态夹具 MUST 验证其实际模态行为。真实模型完整任务测试 MUST 同时核对明确终态和独立页面结果，不能接受失败或等待作为完成。

#### Scenario: Hidden style overrides hidden attribute
- **WHEN** DOM hidden 为真但控件仍可见或可聚焦
- **THEN** 隐藏行为检查失败，不以属性断言成功替代。

#### Scenario: Fields are correct but run has failed
- **WHEN** 字段正确但任务为失败或等待用户
- **THEN** 完整任务完成 oracle 拒绝，报告保留该终态。

#### Scenario: Deterministic fixture protocol or presentation changes
- **WHEN** P0 的正式决策协议、紧凑状态提示或宿主表格展示已经变化
- **THEN** 替身使用当前协议，完成判断同时核对公开终态与正确对象的实际 DOM 值；不得用旧隐藏提示、私有状态或降低阈值替代。
