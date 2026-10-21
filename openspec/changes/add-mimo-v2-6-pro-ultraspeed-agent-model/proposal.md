# Proposal

## Why

Runtime 目前只能选择 DeepSeek 或 GLM 主模型，无法对照小米 MiMo `mimo-v2.6-pro-ultraspeed` 在页面 Agent 场景中的延迟、工具调用稳定性和任务结果。MiMo 提供 OpenAI 兼容接口，但有独立端点、思考参数和多轮工具调用约束，需要在服务端隔离接入后再做真实任务比较。

## What Changes

- Agent 主模型白名单新增 `mimo-v2.6-pro-ultraspeed`，Runtime 和 M1 Harness 可选择。
- 选中 MiMo 时，AgentCore 使用 `MIMO_API_KEY` 与 `MIMO_BASE_URL`，默认端点为 `https://api.xiaomimimo.com/v1`；DeepSeek、GLM 和 Gate/JEV 路径保持原有 provider 隔离。
- MiMo 的 `thinking` 按用户选择映射为 `thinking.type=enabled|disabled`；不发送未经官方确认的 `reasoning_effort`。
- 当前普通 Agent 每轮重新投影观察与结构化历史，不回放上一轮 assistant 工具消息；接入时验证这一架构事实不触发 MiMo 对 `reasoning_content` 回传的要求，不为不存在的消息链新增保存逻辑。
- `.env.example` 增加 MiMo 配置占位；真实 API key 只写本地 `.env`。
- 增加 provider、协议、UI 传输和真实工具调用探针；不把一次连通性成功写成业务填单成功。

## Capabilities

### New Capabilities

_无。_

### Modified Capabilities

- `runtime-mode-isolation`: 扩展 Agent 模型白名单、MiMo provider 隔离、思考参数映射和多轮工具调用兼容要求。

## Impact

- 共享协议：`src/shared/protocol.ts`、Runtime 协议测试。
- 服务端 provider：`src/server/agent.ts` 及真实调用链核对。
- 用户入口：`src/web/sdk-runtime/ExecutionSettings.ts`、`src/web/m1-harness/AgentPanel.tsx`。
- 配置与证据：`.env.example`、本地 `.env`、`docs/validation/2026-10-15-mimo-agent-model/`。
- 测试：provider、协议、UI 传输和真实 MiMo 工具调用回归。

## Runtime follow-up

修复真实问答选项省略非推荐标记导致的结构拒绝；核对本地与 Langfuse v4 实际调用，增加调用身份定位。保留工具调用边界，不以文本补造工具，不改其他 provider 参数。补充真正启动并处理问答的 Runtime 验证。
