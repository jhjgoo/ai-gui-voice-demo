# 执行可观测性与使用量呈现

## Purpose

定义模型调用、动作执行、上下文压缩和任务协作的关联与展示方式，使使用者能区分模型决策、实际派发、页面读回和等待原因，同时控制普通日志中的内容泄露。观测记录必须反映实际调用与实际证据，历史测试结果和估算数据不能替代当前运行的真实成功或成本。

## Requirements

### Requirement: Correlated execution records

执行观测 SHALL 以真实存在的 workspace、task、session、page、turn 和 request 身份关联模型与工具事件；缺失身份应明确缺失，不补造关联。每个模型调用具有稳定唯一身份，start/completed/error 归属同一逻辑调用，错误处理不得重复创建 generation。

#### Scenario: 模型调用异常
- **WHEN** 模型调用在解析或网络阶段抛错
- **THEN** 原调用记录以失败结束并保留关联和耗时，不出现一个开始节点与另一个无法关联的失败调用。

### Requirement: Observable action outcome

动作记录 SHALL 区分提议、实际派发、技术回退、读回与目标效果；批量结果记录 attempted/executed/deferred 等实际分项。任务状态与可读活动保持一致，页面点击被接受不能被展示为业务已完成。

#### Scenario: 批量只执行一部分
- **WHEN** 中途停止、页面陈旧或后续动作被延后
- **THEN** 观测可识别已执行和未执行项目，活动不把未执行部分报告为完成。

### Requirement: Content controlled diagnostic logging

普通 JSONL/控制台诊断 SHALL 使用允许的结构化字段，不记录用户任务、完整提示词或响应、页面文本与字段值、outerHTML、选项内容、密码或密钥。受配置控制的模型内容捕获与普通诊断日志是不同通道，其启用状态应可辨别；不得因普通日志受限而假称模型观测没有输入输出。

#### Scenario: 记录失败原因
- **WHEN** 需要诊断结构错误或动作失败
- **THEN** 普通日志包含有限错误类别、状态及关联 ID；如需完整模型输入输出，应通过已配置的内容观测通道而非无条件写到 stdout。

### Requirement: Honest usage display

用户可见调用标题 SHALL 汇总耗时与可得的真实输入/输出 token 用量；提供商未返回 token 时，字节数或估计值必须明确标识并保持单位，不换算为已测得 token。请求失败以简短失败说明呈现，非模型活动不因使用量增强而改变原有语义。

#### Scenario: 提供商没有 token usage
- **WHEN** 调用完成但只有请求/响应字节或本地预算估计
- **THEN** 界面不得将这些值标为真实 input/output tokens 或据此宣称真实成本降低。

### Requirement: Bounded observer shutdown

模型观测 SHALL 对待发送记录做有界 flush，并区分已经送达、失败和仍未送达的记录；截止后迟到回调不能篡改既定关闭结果。flush 超时不等于产品动作失败，也不允许无限阻塞关闭。

#### Scenario: 服务关闭时远端不可达
- **WHEN** 观测后端在关闭期限内未响应
- **THEN** 关闭按既定界限结束并明确未送达状态，不声称远端 trace 已完整，也不复制生成节点来掩盖失败。

### Requirement: JEV request and outcome traceability

每次真实发往提供商的 JEV HTTP 请求 MUST 对应一个 generation，包括实际发生的重试请求；该次请求的 start/completed/error 是同一调用的生命周期。观测必须明确区分 `jev.plan` 规划、`plan.patch` 补规划、`jev.dispatch.status` 状态判断、`jev.dispatch.action` 动作选择及 `jev.gate` 执行判断的用途，不能将 Dispatch 的 `candidate_feasible` 问题标成 Gate。没有调用提供商的缓存命中、机械拒绝或 Gate 关闭只记录 event 和原因，不能创建空 generation。

#### Scenario: 真实请求发生重试
- **WHEN** 同一决策因提供商故障实际发送第二次 HTTP 请求
- **THEN** 两次请求各有一个可关联的 generation，分别记录耗时和结果；不能把一次调用拆成开始/完成两个 generation，也不能把两次真实请求藏成一次。

#### Scenario: 提供商未被调用
- **WHEN** 缓存复用、机械校验拒绝或 Gate 开关关闭使本次没有实际请求
- **THEN** 以简短 event 记录原因及任务/决策关联，不伪造模型输入输出或空调用。

#### Scenario: 判断调用的业务作用
- **WHEN** 一次 JEV 请求实际完成或失败
- **THEN** 在受控内容捕获开启且满足现有敏感数据策略时，能回读该次实际请求 input/output；同时通过 session/episode/decision、目标/对象、任务版本和页面版本关联 selected、accepted、dispatched 与 SDK readback，明确“模型选了什么、是否采纳、是否派发、页面如何变化”。

此项承接 [9 月 23 日观测契约](../../../docs/superpowers/specs/2026-09-23-jev-plan-gate-dispatch-optimization.md)及 [9 月 28 日请求—结果可追溯约定](../../../docs/superpowers/specs/2026-09-28-jev-parameter-business-value-optimization.md)。新参数精简、问题拆分及采纳校准仍由对应 active change 实验验证，不由观测节点是否存在推断效果。

### Requirement: Evidence scoped completion claims

验证结论 MUST 指明版本、环境、提供商、测试层级和证据范围；格式单测、合成页面或一次模型运行不能证明真实宿主页成功率。上下文压缩的 token 改善、恢复后不重复、问题焦点和端到端正确率分别需要对应可观察结果。

#### Scenario: 历史测试全绿但真实页面失败
- **WHEN** 历史测试记录通过，而当前宿主出现焦点、重复操作或模型恢复问题
- **THEN** 保留历史结果的原范围并登记当前验证缺口，不以总测试数否定用户问题或声称已修复。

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

## Evidence and status

来源见 [Agent 迁移审阅](../../migration/agent-review.md)。保留 TCON-CTX-01～06、TCON-OBS-01、TCON-SEC-01 与 CH-CTX-01/02、CH-OBS-01、CH-SEC-01 的原定义及历史证据入口，不创建替代编号。本规格同时承接 JEV 的真实请求粒度、用途区分及请求到读回的观测契约；JEV 决策内容与参数精简实验由对应域维护。本次仅做文档迁移和静态核验，未连接 Langfuse 验证远端完整性、未执行模型或宿主页验收。
