## MODIFIED Requirements

### Requirement: Per run model thinking and capability privacy

模型选择 SHALL 限于运行协议允许的模型，`thinking` SHALL 精确映射为所选 provider 支持的请求选项。对于 `qwen3.8-flash`，服务端 MUST 将 boolean `thinking` 映射为百炼兼容的 `enable_thinking`；不得将该 provider 专用字段发送给其他模型。密钥与端点 SHALL 留在服务端；健康响应只公开 `agentAvailable`、`jevAvailable` 等非秘密配置状态。SDK 输入模式不赋予浏览器模型调用职责。

#### Scenario: Qwen 选择思考模式

- **WHEN** 用户选择 `qwen3.8-flash` 并开启 thinking
- **THEN** AgentCore 使用百炼 provider、服务端 `DASHSCOPE_API_KEY` 和 `enable_thinking=true` 构造请求；DeepSeek、GLM、MiMo 的请求形态不改变。

#### Scenario: Qwen 关闭思考

- **WHEN** 用户选择 `qwen3.8-flash` 并关闭 thinking
- **THEN** AgentCore 使用同一 provider 发送 `enable_thinking=false`；不因 Qwen 的 provider 参数缺失而静默切换模型。

#### Scenario: Qwen provider key missing

- **WHEN** 用户选择 `qwen3.8-flash` 且服务端没有 `DASHSCOPE_API_KEY`
- **THEN** 本次运行明确报告 provider 配置不可用，不暴露 key，不回退到其他模型。

#### Scenario: Harness 选择思考模式

- **WHEN** M1 Harness 为本次 Agent 运行选择模型及 thinking
- **THEN** 服务端使用本次选项构造 provider 请求；脚本生成动作不使用这些推理设置。

