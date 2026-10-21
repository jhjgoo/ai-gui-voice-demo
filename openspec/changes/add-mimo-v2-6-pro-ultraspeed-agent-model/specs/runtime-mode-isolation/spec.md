# Spec Delta

## MODIFIED Requirements

### Requirement: Mode specific input boundary

`scripted` SHALL 接受用户显式提供的完整 JSON，经服务端 Demo 编译入口换取 `runRef`；Runtime `run.start` 只携带此不透明引用及运行配置。`agent` 和 `jev` SHALL 接受必填 `taskInput`、白名单模型及 boolean `thinking`，MUST NOT 接受脚本材料替代自然语言输入。SDK SHALL 仅收集并转发配置，不解析业务 FormSession 或保持模型状态。

白名单 SHALL 包含 `deepseek-v4-pro`、`deepseek-v4-flash`、`glm-5.3-flashx` 和 `mimo-v2.6-pro-ultraspeed`；模型标识 MUST 经共享协议校验后逐字传给对应 provider，MUST NOT 由 SDK 或浏览器改写。

#### Scenario: 用户选择 MiMo 高速模型

- **WHEN** Runtime 以 `agent` 或 `jev` 模式提交 `model=mimo-v2.6-pro-ultraspeed`
- **THEN** 服务端接受该白名单模型并按 MiMo provider 配置构造本次请求，不改变用户选择的 mode。

#### Scenario: 脚本与任务混传

- **WHEN** Runtime run.start 同时携带 scripted 的 runRef 和 Agent/JEV 的 taskInput，或缺少所属模式必填输入
- **THEN** 严格 schema 拒绝请求，不猜测用户希望的模式。

#### Scenario: 未知模型被拒绝

- **WHEN** Runtime 提交不在白名单中的模型 ID
- **THEN** 共享协议拒绝请求，服务端不得猜测或替换成其他模型。

### Requirement: Per run model thinking and capability privacy

模型选择 SHALL 限于运行协议允许的模型，`thinking` SHALL 精确映射为 provider 可接受的 enabled/disabled 请求选项；MiMo SHALL 使用 `thinking.type=enabled|disabled`，MUST NOT 继承 GLM 的 `reasoning_effort`。MiMo 的服务端密钥和端点 SHALL 留在 AgentCore；健康响应只公开非秘密配置状态。SDK 输入模式不赋予浏览器模型调用职责。

`mimo-v2.6-pro-ultraspeed` MUST 使用 `MIMO_API_KEY` 和 `MIMO_BASE_URL`，并在结构化 AgentDecision 请求中使用 `tool_choice=auto`；调用方仍 MUST 要求且仅接受 `agent_decision` 工具调用（默认 `https://api.xiaomimimo.com/v1`）；缺少 MiMo 密钥时 SHALL 明确报告配置缺失，MUST NOT 回退到其他 provider。

#### Scenario: MiMo thinking 开关

- **WHEN** 用户选择 MiMo 并分别提交 `thinking=true` 或 `thinking=false`
- **THEN** AgentCore 分别发送 `thinking.type=enabled` 或 `thinking.type=disabled`，请求不携带 GLM 专用 `reasoning_effort`。

#### Scenario: MiMo provider 密钥缺失

- **WHEN** 用户选择 MiMo 且 AgentCore 没有 `MIMO_API_KEY`
- **THEN** 本次运行明确失败，且不暴露密钥、不借用其他模型的密钥或端点。

#### Scenario: Harness 选择思考模式

- **WHEN** M1 Harness 为本次 Agent 运行选择模型及 thinking
- **THEN** 服务端使用本次选项构造 provider 请求；脚本生成动作不使用这些推理设置。

## ADDED Requirements

### Requirement: Structured agent history remains provider neutral

Agent 多轮上下文 SHALL 继续由服务端从结构化观察、动作结果和用户输入投影生成；除非某个模型调用链显式回放上一轮 assistant 工具消息，否则 MUST NOT 为其伪造或改写 reasoning 字段。若未来引入原生 assistant/tool 消息回放，该实现 SHALL 按对应 provider 的要求保留 reasoning 元数据，并用回归验证第二轮调用不因历史字段缺失失败。

#### Scenario: MiMo 思考模式进入下一轮 Agent 决策

- **WHEN** MiMo thinking 开启且上一轮产生页面动作结果
- **THEN** 下一轮模型输入来自服务端结构化历史投影，不依赖丢失的上一轮 assistant 原文；模型可基于新观察继续决策。

#### Scenario: 无工具的普通回答

- **WHEN** MiMo 返回不含工具调用的普通 assistant 消息
- **THEN** 系统按既有 Agent 结果处理，不伪造 reasoning_content 或工具调用。

### Requirement: Optional recommendation does not invalidate a question

Agent 工具响应中的问答选项 SHALL 在省略 recommended 时按 false 解析；该默认仅表示不突出显示推荐，MUST NOT 补充选项标签、用户值或授权。显式非法类型 SHALL 仍被拒绝。

#### Scenario: MiMo omits non-recommended markers

- **WHEN** 有效 agent_decision 问答的非推荐选项未携带 recommended
- **THEN** 直接进入原用户问答流程，不因该字段启动 repair；显式推荐和选项内容保持。

#### Scenario: Invalid marker or ordinary text

- **WHEN** recommended 是字符串/null，或 provider 仅返回普通文本
- **THEN** 原结构校验或缺工具错误仍生效，系统不得将它们猜测为用户授权或页面指令。

### Requirement: Model observations correlate with local calls

Langfuse generation metadata SHALL 携带 localTraceId 和 callIndex；成功与失败的调用 SHALL 沿同一上报路径保留原始输入输出（按 capture 配置）、模型和失败阶段。验收 SHALL 使用部署支持的查询接口核对实收。

#### Scenario: Repair follows a rejected tool call

- **WHEN** 一次决策格式失败后发生 repair
- **THEN** 两次调用保留不同 callIndex/spanId 和各自输入输出，可与本地记录一一核对，不将 repair 计成重复上报。
