# Spec Delta

## MODIFIED Requirements

### Requirement: Mode specific input boundary

`scripted` SHALL 接受用户显式提供的完整 JSON，经服务端 Demo 编译入口换取 `runRef`；Runtime `run.start` 只携带此不透明引用及运行配置。`agent` 和 `jev` SHALL 接受必填 `taskInput`、白名单模型及 boolean `thinking`，MUST NOT 接受脚本材料替代自然语言输入。SDK SHALL 仅收集并转发配置，不解析业务 FormSession 或保持模型状态。

白名单 SHALL 包含 `deepseek-v4-pro`、`deepseek-v4-flash` 和智谱 `glm-5.3-flashx`；模型标识 MUST 经共享协议校验后逐字传给对应 provider，MUST NOT 由 SDK 或浏览器改写。

#### Scenario: 脚本与任务混传

- **WHEN** Runtime run.start 同时携带 scripted 的 runRef 和 Agent/JEV 的 taskInput，或缺少所属模式必填输入
- **THEN** 严格 schema 拒绝请求，不猜测用户希望的模式。

#### Scenario: 用户选择智谱高速模型

- **WHEN** Runtime 以 agent 或 jev 模式提交 `model=glm-5.3-flashx`
- **THEN** 服务端接受该白名单模型并按智谱 provider 配置构造本次请求，不改变用户选择的 mode。

### Requirement: Per run model thinking and capability privacy

模型选择 SHALL 限于运行协议允许的模型，`thinking` SHALL 精确映射为 provider 的 enabled/disabled 请求选项；对不支持关闭 thinking 的模型，服务端 SHALL 使用该模型可接受的 enabled 形态并保留这一模型能力事实。对官方声明可调节推理程度的模型，服务端 SHALL 使用该 provider 明确接受的 `reasoning_effort` 取值，MUST NOT 发送会被拒绝的取值。密钥与端点 SHALL 留在服务端；健康响应只公开 `agentAvailable`、`jevAvailable` 等非秘密配置状态。SDK 输入模式不赋予浏览器模型调用职责。

`glm-5.3-flashx` MUST 使用智谱 OpenAI 兼容端点和独立服务端密钥；缺少智谱密钥时 SHALL 在该次运行明确失败或标记不可用，MUST NOT 回退到其他模型或借用其他 provider 密钥。

#### Scenario: Harness 选择思考模式

- **WHEN** M1 Harness 为本次 Agent 运行选择模型及 thinking
- **THEN** 服务端使用本次选项构造 provider 请求；脚本生成动作不使用这些推理设置。

#### Scenario: 选择 GLM-5.3-FlashX 但缺少智谱密钥

- **WHEN** 用户选择 `glm-5.3-flashx` 且服务端没有智谱密钥
- **THEN** 该运行明确报告配置缺失，不静默改用 DeepSeek，也不把密钥暴露给浏览器。

#### Scenario: GLM-5.3-FlashX thinking 请求

- **WHEN** 用户选择 `glm-5.3-flashx`
- **THEN** 服务端发送该模型可接受的 enabled thinking 配置，请求不携带 disabled 形态。

#### Scenario: GLM-5.3-FlashX 使用轻度推理

- **WHEN** 用户选择 `glm-5.3-flashx`
- **THEN** 服务端请求携带 `reasoning_effort=low`，且 thinking 仍为 enabled；其他模型的请求形态不受影响。

### Requirement: Thinking compatible tool binding

当本次运行开启思考模式，服务端 SHALL 使用 `auto` 绑定结构化工具，MUST NOT 发送 provider 在思考模式下拒绝的强制指定工具形态；关闭思考时 SHALL 保持强制指定工具。放宽绑定 MUST NOT 放宽结果要求：响应仍须包含恰好一个正确工具调用，否则按决策失败处理并走既有修复路径。

#### Scenario: 开启思考发起 Agent 运行

- **WHEN** 用户开启思考并发起 Agent 运行
- **THEN** Agent 决策请求使用 `auto` 绑定，运行不因 HTTP 400 失败；缺少正确工具调用的响应仍按决策失败处理。

#### Scenario: 关闭思考保持强制绑定

- **WHEN** 用户关闭思考并发起 Agent 运行
- **THEN** Agent 决策请求仍强制指定 `agent_decision` 工具，行为与本变更前一致。
