# Design

## Context

当前 `AgentCore.model()` 默认通过 `ChatOpenAI` 使用 `OPENAI_API_KEY`/`OPENAI_BASE_URL`。GLM 和 MiMo 已有独立 provider 分支，模型白名单位于共享协议，Runtime 与 M1 Harness 各有一个模型选择入口。

百炼官方模型页面将模型调用 ID 定义为 `qwen3.8-flash`，并声明该模型支持 Function Calling、结构化输出和多模态输入。百炼 OpenAI 兼容 Chat API 的通用域名仍可用；当前没有用户业务空间 ID，因此默认使用 `https://dashscope.aliyuncs.com/compatible-mode/v1`，并允许通过环境变量切换到业务空间专属域名。研究来源为：

- `https://docs.bailian.console.aliyun.com/zh/model-studio/qwen3-8-flash.md`
- `https://docs.bailian.console.aliyun.com/zh/model-studio/qwen-api-via-openai-chat-completions.md`
- `https://docs.bailian.console.aliyun.com/zh/model-studio/qwen-structured-output.md`
- `https://docs.bailian.console.aliyun.com/zh/model-studio/qwen-function-calling.md`
- `https://docs.bailian.console.aliyun.com/zh/model-studio/deep-thinking.md`

## Goals

- 在不改变既有模式边界的前提下增加一个可选 Agent 模型。
- 使用服务端 `DASHSCOPE_API_KEY` 和独立 `DASHSCOPE_BASE_URL`，不复用浏览器配置，不覆盖 Aliyun JEV 的专用端点。
- 将 UI 的 thinking 开关准确映射为 Qwen 请求的 `enable_thinking`。
- 用本地测试证明 provider 分流和配置隔离，用一次真实 API 冒烟证明端点、模型 ID、工具调用和观测链路可用。

## Non-Goals

- 不修改 Agent prompt、JEV PLAN/Dispatch、Gate、SDK 页面观察或动作执行。
- 不新增 DashScope SDK 或其他依赖；继续使用已安装的 `@langchain/openai`。
- 不把模型页面上的上下文长度、速度、价格或 Agent 能力宣传写成项目收益。
- 不把真实最小连通性冒烟当成完整页面填单验收。
- 不把 Qwen 专用 `enable_thinking`、`thinking_budget` 或 JSON Schema 参数加到共享请求合同。

## Decisions

1. **共享白名单新增精确模型 ID。** `agentModelSchema` 增加 `qwen3.8-flash`，Runtime 和 M1 Harness 使用同一枚举，避免入口漂移。
2. **provider 独立分流。** `qwen3.8-flash` 使用 `DASHSCOPE_API_KEY` 和 `DASHSCOPE_BASE_URL`；默认端点为百炼兼容模式通用域名。现有 `ALIYUN_JEV_BASE_URL` 仍只服务 JEV，不被替换。
3. **思考参数按 provider 映射。** Qwen 3.8 Flash 是混合思考模型；服务端以 `modelKwargs.enable_thinking` 传递 boolean。UI 仍显示统一的“启用思考”，不暴露 provider 专用字段。
4. **保留结构化 AgentDecision 路径。** 百炼文档声明支持 Function Calling；本次只验证现有工具调用协议能否连通，不为 Qwen 增加 content-only fallback，也不修改共享 invoker。
5. **密钥安全。** `.env.example` 仅放空值和端点示例；用户提供的真实 key 写入本地 `.env` 的 `DASHSCOPE_API_KEY`，不出现在源码、测试和报告中。
6. **真实验证分层。** 先执行 provider 连通性和单轮工具调用冒烟，再决定是否进行页面任务对照；失败时记录原始 provider 错误，不静默切回其他模型。

## Implementation Surface

- `src/shared/protocol.ts`: 模型白名单。
- `src/server/agent.ts`: provider 分流和 Qwen `enable_thinking` 参数。
- `src/web/sdk-runtime/ExecutionSettings.ts`、`src/web/m1-harness/AgentPanel.tsx`: 模型选项。
- `tests/agent-model-provider.test.ts`、`tests/protocol.test.ts`、Runtime/UI 传输测试：合同回归。
- `.env.example` 和本地 `.env`：配置。

## Risks and Recovery

- 百炼通用域名可用但业务空间专属域名可能有更好的稳定性；如果真实请求被地域或业务空间限制，优先只调整 `DASHSCOPE_BASE_URL`，不改模型合同。
- OpenAI 兼容层可能在工具调用字段或 thinking 字段上存在差异；真实冒烟必须核对 `finish_reason`、`tool_calls`、provider/model 和 Langfuse 节点。
- 真实冒烟失败时保持模型可选但不设为默认，不把失败转换成 DeepSeek 成功。

