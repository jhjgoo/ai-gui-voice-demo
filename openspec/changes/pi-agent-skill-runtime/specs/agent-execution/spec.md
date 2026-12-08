# Agent Execution Delta

## ADDED Requirements

### Requirement: Pluggable Agent loop and mid-run steering

普通 Agent 的 ReAct 决策循环 SHALL 支持由标准化有状态 Agent 引擎驱动，采用原生多工具调用（`execute_page_actions`、`inspect_scope`、`ask_user`、`wait_page`、`finish_task`、`load_skill`），不再强迫模型每轮重复输出 `memory`、`evaluationPreviousGoal`、`nextGoal` 及无关空哨兵字段；同时保持与现有 `AgentCore` 外部协议（WebSocket Runtime 消息、工具参数严格校验、投影预算、安全批执行、宿主授权边界与 Langfuse 观测）行为一致。当用户在任务等待或运行边界提交补充/修改指令（`amendment`）时，运行时 SHALL 通过结构化转向队列将新意图注入当前上下文，而非要求用户重建全新会话。

#### Scenario: 引擎切换保持原生多工具边界与行为一致
- **WHEN** 普通 Agent 通过新引擎执行多步页面操作（含 `execute_page_actions`、`inspect_scope`、`ask_user`、`wait_page`、`finish_task`、`load_skill`）
- **THEN** 每轮模型请求均经过现有上下文投影与活动区域投影，每个工具参数经过对应领域 schema 严格校验（不再要求输出 `memory` 或空哨兵字段），且工具结果、批执行边界与宿主 `requiresUserAuthorization` 授权语义与迁移前保持一致。

#### Scenario: 运行中补充或修改任务
- **WHEN** 用户在协作过程中提交补充说明或修改字段值
- **THEN** 运行时将新指令以用户转向消息注入当前会话并重新观察页面，保留已有有效进度且不覆盖用户明确修改后的新要求。

#### Scenario: 模型提供商凭证与缓存观测透传
- **WHEN** 普通 Agent 使用已配置的任意白名单模型（DeepSeek / GLM / MiMo / Qwen）执行任务
- **THEN** 新引擎按对应提供商的 OpenAI 兼容端点与思考开关发起调用，并将 `inputTokens`、`cachedInputTokens`、`outputTokens` 及失败原因完整透传给 `ModelObserver` 与 Langfuse。
