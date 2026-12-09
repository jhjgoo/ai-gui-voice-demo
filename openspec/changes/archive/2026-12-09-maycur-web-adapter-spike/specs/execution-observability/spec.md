## ADDED Requirements

### Requirement: Opt in sanitized DOM skeleton trace correlation

执行观测 SHALL 支持默认关闭、显式开关控制的脱敏结构化 DOM 骨架快照采集通道；当客户端与服务端采集开关同时启用时，SDK 仅在关键帧（首帧、显著结构变化如 Modal/Drawer/Portal 打开或切换、动作失败帧）生成受控体积的脱敏 DOM 骨架（保留标签、类名、ARIA/data 结构属性、短标签及与 `PageObservation` 对应的元素索引，剔除脚本、样式、SVG 路径、长二进制与密码/敏感输入值），并通过独立诊断消息关联到同一活跃 `traceId` 与 `pageRevision` 的 Langfuse trace 事件中。该快照 MUST NOT 进入 LLM 提示词上下文，也 MUST NOT 写入普通 stdout 或 JSONL 诊断日志。

#### Scenario: Snapshot capture is disabled by default

- **WHEN** 未显式启用 DOM 快照采集开关运行普通 Agent 或 Scripted 任务
- **THEN** SDK SHALL 不序列化或发送 DOM 骨架快照，AgentCore 也不向 Langfuse 上报 `dom.snapshot` 事件，对既有协议、延迟与 token 零影响。

#### Scenario: Snapshot capture is enabled during baseline tuning

- **WHEN** 显式启用 DOM 快照采集并在真实页面执行 Generic 模式任务，触发首帧、打开弹窗或动作失败
- **THEN** AgentCore SHALL 在同一 `traceId` 的 Langfuse trace 中记录带 `pageRevision`、`triggerReason` 与脱敏 DOM 骨架的 `dom.snapshot` 事件，且该次 LLM 请求输入不包含原始 DOM 骨架，普通日志也不输出页面原文或 HTML。

#### Scenario: DOM contains sensitive inputs or oversized markup

- **WHEN** 待采集页面包含密码框、长文本字段、内联脚本/样式或超长节点树
- **THEN** 采集器 SHALL 剥离脚本/样式/SVG 路径并脱敏敏感值，按体积上限截断并显式标记 `truncated`，确保单帧快照受控且不阻塞正常任务执行。
