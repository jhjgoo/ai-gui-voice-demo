# Proposal

## Why

用户希望在现有 Agent 主路径中增加阿里云百炼 `qwen3.8-flash`，用于与 DeepSeek、GLM 和 MiMo 做真实页面任务对照。百炼官方为该模型提供 OpenAI 兼容 Chat Completions 接口，并明确支持 Function Calling、结构化输出和可开关思考，具备接入当前 AgentCore 的条件。

## What Changes

- Agent 模型白名单新增 `qwen3.8-flash`，Runtime 和 M1 Harness 可选择。
- AgentCore 仅在选中该模型时使用百炼 API Key 和 OpenAI 兼容端点；现有 DeepSeek、GLM、MiMo provider 配置保持不变。
- Qwen 的 `thinking` 选项映射为百炼兼容的 `enable_thinking` 请求参数，不把 Qwen 专用参数扩散到其他模型。
- 复用现有 `ChatOpenAI`、结构化 AgentDecision、Langfuse 观测和错误处理，不修改普通 Agent ReAct、JEV PLAN/Dispatch 或独立 Gate 的职责。
- `.env.example` 增加百炼通用端点占位；真实密钥只写入本地 `.env`，不进入源码、测试 fixture、日志或文档。
- 增加 provider 构造、协议白名单、UI 传输和最小真实连通性验证；不把官方能力声明当成页面填单正确率。

## Capabilities

### New Capabilities

_无。_

### Modified Capabilities

- `runtime-mode-isolation`: 运行模型白名单、每次运行的 thinking 映射和服务端 provider 密钥隔离扩展到 `qwen3.8-flash`。

## Impact

- 共享协议：`src/shared/protocol.ts`、运行时协议及对应测试。
- AgentCore provider 构造：`src/server/agent.ts`。
- 用户入口：`src/web/sdk-runtime/ExecutionSettings.ts`、`src/web/m1-harness/AgentPanel.tsx`。
- 配置样例与本地环境：`.env.example`、`.env`。
- 测试和验证：provider 构造、协议白名单、UI 传输、真实 API 最小工具调用/结构化输出冒烟。

