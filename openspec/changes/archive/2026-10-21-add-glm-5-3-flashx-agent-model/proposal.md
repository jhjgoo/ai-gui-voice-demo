# Proposal

## Why

用户需要在现有 Agent 主路径中接入智谱 GLM-5.3-FlashX 高速模型，用于验证高速低价推理能否降低填单时延和成本；当前 Runtime 只允许 `deepseek-v4-pro`、`deepseek-v4-flash`，无法发起对照实验。智谱官方提供 OpenAI 兼容 Chat Completion 接口，模型代码为 `glm-5.3-flashx`，当前项目已使用 `ChatOpenAI`，具备最小接入条件。

## What Changes

- Agent/JEV 主模型白名单新增 `glm-5.3-flashx`，Runtime 与 M1 Harness 用户可选择该模型。
- AgentCore 仅在选中该模型时使用智谱 OpenAI 兼容端点和独立服务端密钥，不改变现有 DeepSeek 请求配置。
- GLM-5.3-FlashX 官方不支持关闭 thinking（`thinking.type=disabled` 被服务端拒绝）；选择该模型时服务端 SHALL 发送可执行的 thinking 请求形态，且 UI 不向用户暗示可关闭。
- 该模型唯一可用的降开销手段是 `reasoning_effort`，官方对 `glm-5.3*` 仅接受 `max|high|low`。本次按用户决定固定使用 `low`，用于验证轻度推理能否兑现"高速"目标；准确率影响由真实任务对照判定。
- 保留普通 Agent ReAct、JEV 模式隔离和 Gate 独立开关；新增模型只影响主模型 provider 配置。
- `.env.example` 增加智谱密钥和端点占位；本地 `.env` 由运维写入真实密钥，不进入源码。
- 不宣称速度、成本或准确率收益；这些必须通过完整任务对照验证得出。
- 修正既有缺陷：普通 Agent 的结构化决策绑定强制指定 `tool_choice`，DeepSeek 在 thinking 开启时拒绝该形态（HTTP 400）。服务端 SHALL 按 provider 能力选择强制或 auto，使“勾选思考”不再必然失败。

## Capabilities

### New Capabilities

_无。_

### Modified Capabilities

- `runtime-mode-isolation`: 运行模型白名单、thinking 映射和服务端 provider 密钥隔离要求扩展到智谱 GLM-5.3-FlashX。

## Impact

- 共享协议：`src/shared/protocol.ts`、`src/shared/runtime-protocol.ts`。
- AgentCore provider 构造：`src/server/agent.ts`。
- 用户入口：`src/web/sdk-runtime/ExecutionSettings.ts`、`src/web/m1-harness/AgentPanel.tsx`、`src/web/sdk-runtime/RuntimeClient.ts`。
- 配置样例：`.env.example` 与本地 `.env`。
- 测试：协议白名单、AgentCore provider 构造、Runtime 设置/传输，以及现有 Agent 模式隔离回归。
