# Design

## Context

现有 `AgentCore.model()` 在未注入模型时使用 `OPENAI_API_KEY/OPENAI_BASE_URL` 构造 `ChatOpenAI`，并把 `modelKwargs.thinking.type` 按 UI checkbox 映射为 enabled/disabled。共享协议和两个 UI 入口均硬编码 DeepSeek 枚举。智谱官方 OpenAI 兼容地址为 `https://open.bigmodel.cn/api/paas/v4/`，GLM-5.3-FlashX 模型代码为 `glm-5.3-flashx`，文档说明 thinking 仅支持 enabled。

## Goals / Non-Goals

**Goals:**

- 让 agent/jev 主模型可选择 `glm-5.3-flashx`，并走服务端智谱密钥与端点。
- 保持模型选择、mode、Gate 三个维度独立，不影响既有 DeepSeek 行为。
- 用可重复测试证明白名单、provider 分流、thinking 形态和 UI 传输正确。
- 支持一次真实 GLM 连通性冒烟，业务成功率另行验证。

**Non-Goals:**

- 不修改 Agent 提示词、ReAct 循环、JEV PLAN/Dispatch 或 Gate 决策。
- 不接入智谱多模态、缓存、流式专属参数或计费统计。
- 不把 200 tokens/s 或低成本写成已实现收益；完整任务收益待对照。

## Decisions

1. **新增共享模型常量并在共享 schema 中使用。** 将 `deepseek-v4-pro`、`deepseek-v4-flash`、`glm-5.3-flashx`收敛为 `AgentModel` 枚举，HTTP Runtime 与 WebSocket Runtime 复用，避免两处白名单漂移。
2. **按模型做 provider 分流，而不是覆盖全局 OPENAI 配置。** `glm-5.3-flashx` 读取 `ZHIPU_API_KEY`，默认 base URL `https://open.bigmodel.cn/api/paas/v4/`，可由 `ZHIPU_BASE_URL` 覆盖；DeepSeek 模型继续沿用现有 OPENAI 配置。这样同一进程可保留两个 provider，回滚只需取消选择 GLM。
3. **GLM thinking 使用 enabled。** 官方文档说明该模型仅支持 enabled。即使 UI checkbox 仍传输 boolean，服务端构造 GLM 时固定 `thinking.type='enabled'`；测试断言不发送 disabled。UI 将该选项显示为高速模型说明，不在产品层面提供无法执行的关闭承诺。
   - 实测确认：`thinking.type=disabled` 对 `glm-5.3-flashx`、`glm-5.3-flash` 均返回 code 1210「该模型始终思考，不支持关闭思考；请使用 low、high 或 max」，`glm-5.2` 才接受 disabled，故不能按用户最初设想改 disabled。
4. **GLM 用 `reasoning_effort=low` 作为唯一可用的降开销手段。** 官方对 `glm-5.3*` 仅接受 `max|high|low`（`minimal|none` 同样报 1210），推荐值是 `max`。同一探针请求实测 reasoning tokens：不传字段 214、`high` 39、`low` 8，`low` 可压掉九成以上思考开销。按用户决定固定 `low` 以验证"高速"目标；该取值不进入 UI 开关，避免暴露未经对照的调参面。`ChatOpenAI` 需通过 `modelKwargs.reasoning_effort` 透传（顶层 `reasoningEffort` 亦可用但会走 SDK 自有类型，选用 `modelKwargs` 与既有 thinking 传参方式一致）。
5. **密钥只写 `.env`。** `.env.example` 只放占位；真实密钥写入本地 `.env`，日志与 Langfuse 均不输出密钥。
6. **不新增依赖。** 复用 `@langchain/openai` 的 `ChatOpenAI`，官方文档确认 OpenAI 兼容接口可复用 OpenAI SDK。

## Risks / Trade-offs

- [Risk] OpenAI 兼容层的 tool-call 或 thinking 响应存在差异 → 先做真实连通性和结构化决策冒烟；失败保持明确 provider 错误，不做响应静默修复。
- [Risk] GLM 语义质量未验证 → 机制接入与业务收益分开，真实任务对照前不替换默认模型。
- [Risk] thinking 始终开启增加延迟或费用 → 用 `reasoning_effort=low` 压低思考量；后续完整任务报告记录实际耗时与用量。
- [Risk] `low` 偏离官方推荐的 `max`，复杂字段判断准确率可能下降 → 只在 GLM 分支生效，默认模型仍是 DeepSeek；真实填单对照前不据此宣称收益，必要时切回 `max` 重测。

## Thinking 与强制 tool_choice 的 provider 兼容（2026-10-14 续修）

真实报错 `400 Thinking mode does not support this tool_choice` 出现在 `deepseek-v4-flash` + thinking enabled，来源是既有 `AgentDecisionInvoker` 构造期硬编码 `tool_choice: 'agent_decision'`，与本变更新增的 GLM 分支无关（GLM 分支只改自己的 provider 配置，DeepSeek 分支的 thinking 映射保持原样）。实测边界：

- `openai/gpt` 之外的 DeepSeek 兼容端点：thinking enabled + 强制指定函数 → HTTP 400；thinking enabled + `tool_choice='auto'` → 正常返回并带工具调用。
- 智谱 `glm-5.3-flashx`：thinking enabled 下强制指定函数与 `auto` 均可用，仍返回 `finish_reason=tool_calls`。

决定：沿用 JEV PLAN 路径已经验证过的同一条规则 `thinking ? 'auto' : 强制指定工具`，不引入 provider 名称判断，也不新增开关。绑定形态作为 `AgentDecisionInvoker` 的可选入参由调用方传入，默认保持强制 `agent_decision`，因此未走该分支的既有调用方行为不变。`invoke` 侧仍要求恰好一个 `agent_decision` 工具调用，缺失记为 `missing_tool_call` 并进入既有修复路径，最终仍无有效决策则抛错，所以放宽绑定不会放行无工具响应。

这属于修共同原因：同一强制绑定假设此前只在选择性启用结构化输出的路径暴露，勾选思考即必然 400；JEV PLAN 与评测脚本已各自修过，主 Agent 路径是漏网的第三个调用方。

## Migration Plan

1. 写入 `.env` 智谱密钥并重启 AgentCore。
2. 用户选择 `glm-5.3-flashx` 发起任务；若 provider 不兼容，切回 DeepSeek 即可，无数据迁移。
3. 真实验证通过后再讨论是否将其设为推荐项或默认项。

## Open Questions

无。
