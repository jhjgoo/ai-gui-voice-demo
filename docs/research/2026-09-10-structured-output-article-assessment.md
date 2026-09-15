# 《LLM 应用中的 JSON 地狱》对本项目的参考价值评估

> **历史调研快照（2026-09-10）：** 文中“当前实现 / 当前项目”均指当日代码状态，用于支撑当天的 Schema 稳定化计划。后续实现已补入带错误信息的单次结构化修复和 provider 失败观测；当前事实见 [`docs/superpowers/CURRENT-BASELINE-2026-09.md`](../superpowers/CURRENT-BASELINE-2026-09.md)。

日期：2026-09-10
评估对象：[腾讯云开发者社区文章《LLM 应用中的 JSON 地狱：格式修复与转义处理的解决方案》](https://cloud.tencent.com/developer/article/2670417)

## 结论

有参考意义，但只能借鉴其中的**分层防御思路**，不宜直接采用文章给出的“正则修 JSON → 修复库 → 模型重试 → 换强模型”整条链路。

对当前问题最有价值的三点是：优先使用模型提供商原生的严格结构化能力；解析失败时把具体错误和原始输出反馈给模型做一次有信息的修复；完整记录原始 tool call、解析错误、`finish_reason` 和修复结果。当前项目恰好在后两点有缺口。

不建议把自动 JSON 修复放在页面动作执行前。修复库会补引号、逗号、括号，甚至修复截断 JSON；这能恢复语法，却不能证明动作目标、值和业务意图正确。对于会驱动真实页面的 Agent，语法修复后直接执行会把“明确失败”变成“可能执行错误动作”。

## 文章主张与一手来源核对

| 文章主张 | 一手来源核对 | 对本项目的判断 |
| --- | --- | --- |
| 只靠 Prompt 要求 JSON 仍可能出现非法 JSON、截断和转义错误 | DeepSeek 的 [Chat Completions API](https://api-docs.deepseek.com/api/create-chat-completion/) 明确说明：普通 tool-call `arguments` 不保证总是合法 JSON，也可能生成 schema 外参数；应用必须自行验证。`finish_reason="length"` 也表示输出或上下文达到长度限制，内容可能被截断。 | **成立。** 与最近 trace 中 `finish_reason=tool_calls` 但 LangChain 无法解析 arguments 的现象一致。 |
| 优先使用模型原生 JSON/结构化输出 | DeepSeek [JSON Output](https://api-docs.deepseek.com/guides/json_mode/) 只保证合法 JSON，不保证符合业务 schema；官方还提示可能返回空内容，并要求合理设置 `max_tokens`。DeepSeek [Tool Calls strict mode](https://api-docs.deepseek.com/guides/tool_calls/) 才声明按 function JSON Schema 约束输出，但要求 Beta URL、每个 function 都设置 `strict: true`，且只支持受限的 JSON Schema 子集。 | **方向成立，不能直接开开关。** 本项目需要的是 schema 约束的 tool call，不只是 JSON mode。启用 strict 前必须先做 schema 兼容性预检和真实模型验证。 |
| 解析失败后让模型自修复 | LangChain 官方 [Structured output](https://docs.langchain.com/oss/javascript/langchain/structured-output) 在 tool strategy 的 schema 校验失败时，会把具体校验错误作为 `ToolMessage` 反馈给模型再试；并允许通过 `handleError` 控制重试。 | **高度适用。** 有错误反馈的单次修复比原样重放同一请求更有依据。 |
| 用正则或 `jsonrepair` 修复常见 JSON 错误 | `jsonrepair` 的[官方仓库](https://github.com/josdejong/jsonrepair)确认它会补引号、转义、逗号、闭合括号，修复截断内容，并删除注释、代码围栏等。它只承诺返回可解析 JSON 或抛错，没有业务 schema 或动作语义保证。 | **不适合作为可执行动作的自动兜底。** 最多可用于诊断展示或离线分析；若未来实验，也必须在修复后重新做严格 schema、当前 observation 句柄和业务安全校验，且默认不得执行。 |
| 最后切换更强模型可做到“零业务降级” | 未找到文章为“零业务降级”、成功率或成本/时延结论提供的可复现实验、数据集或提供商 SLA。 | **证据不足。** 换模型会增加延迟、成本与行为差异，也可能破坏当前“一次格式修复后失败”的可预测边界，不应作为本轮默认方案。 |
| “标准化 Prompt 可降低 90% 基础错误”及修复库横向测评 | 文章没有给出可复现测试集、模型版本、采样参数、样本量和原始结果；相关数字无法由一手来源确认。 | **不能作为选型或验收指标。** 本项目应以固定 schema 失败样本和真实 DeepSeek 回归结果建立自己的基线。 |

## 与当时实现的对应关系

### 1. 已经采用了正确的基础方向

[agent.ts](../../src/server/agent.ts) 在 Agent 模式通过 LangChain `withStructuredOutput(..., { method: 'functionCalling', includeRaw: true })` 强制模型调用单一 `agent_decision` 工具；[agent-decision.ts](../../src/shared/agent-decision.ts) 再用 Zod 验证统一决策对象。脚本模式走独立分支，不依赖这套 structured decision，因此后续只调整 Agent 模型适配层可以保持脚本模式不受影响。

LangChain `@langchain/openai` 1.5.8 的实现会把 Zod schema 转成 function schema，并在 `includeRaw: true` 时返回 `{ raw, parsed }`；解析失败会保留 `raw`、把 `parsed` 设为 `null`。这与 LangChain Core 的[实现](https://github.com/langchain-ai/langchainjs/blob/main/libs/langchain-core/src/language_models/structured_output.ts)一致，也解释了为什么当前代码能识别“解析失败”，但仍需主动读取 raw 中的失败细节。

### 2. 当前“格式修复”实际上没有修复信息

[agent.ts](../../src/server/agent.ts) 首次解析失败后，用**完全相同的 `input`** 再次调用同一个 structured model。第二次请求没有包含第一次的原始 arguments、JSON 解析错误或 Zod issue，所以只是一次普通重采样，不具备文章和 LangChain 官方方案所说的“根据错误自修复”闭环。

可借鉴的最小改进是：保留最多一次修复，但修复请求明确包含“只修格式、不改变页面事实”的指令、可安全提取的原始 arguments 和具体解析/校验错误；修复结果仍必须通过同一 `agentDecisionSchema`，失败即终止。

### 3. 观测仍缺少决定性字段

[model-observer.ts](../../src/server/model-observer.ts) 对 structured response 会递归保存 `raw` 与 `parsed`，但处理 `AIMessage` 时仅保留 `content`、`tool_calls` 和 `response_metadata`。LangChain 把无法解析的调用放在 `invalid_tool_calls`，提供商原始调用通常还在 `additional_kwargs.tool_calls`；这两项目前没有进入 output 日志。于是最近 trace 只能看到 `parsed: null` 和空 `tool_calls`，无法确定具体坏 JSON。

文章提出“完整原始输出 + 解析异常 + 修复链路”的日志方向适用于这里。应增加以下观测字段，并对可能包含用户输入的内容沿用现有 Langfuse prompt capture 开关：

- `invalid_tool_calls`：原始 arguments、工具名和解析错误；
- `additional_kwargs.tool_calls`：提供商原始 tool-call 载荷；
- `finish_reason`、输入/输出 token、输出是否疑似截断；
- 第一次解析错误、修复输入摘要、修复解析结果。

### 4. DeepSeek strict mode 暂时不能直接启用

当时 [agent-decision.ts](../../src/shared/agent-decision.ts) 生成的 JSON Schema 含 `oneOf`、`minLength`、`maxLength` 和 `maxItems`。DeepSeek strict mode 文档列出的组合类型是 `anyOf`，并明确不支持 `minLength`、`maxLength`、`minItems`、`maxItems`；同时要求所有对象属性都在 `required` 中并设置 `additionalProperties: false`。当时顶层必填与 strict object 的方向一致，但完整 schema 不在其公开支持子集中。

另外，[agent.ts](../../src/server/agent.ts) 没有传 `strict: true`，[README.md](../../README.md#m1-harness-的模型调试可选) 配置的是标准 API 地址，而 DeepSeek strict 文档要求 Beta 地址。因此仅给 `withStructuredOutput` 增加 `strict: true` 既不完整，也可能直接被服务端拒绝。

若评估 strict mode，最小可落地顺序应是：

1. 单独生成一个 DeepSeek strict 兼容的 wire schema，并保留现有 Zod schema作为应用侧二次验证；不要改脚本模式协议。
2. 对 wire schema 做静态预检，拒绝 DeepSeek 未声明支持的关键字。
3. 在隔离配置下同时启用 Beta URL 和 `strict: true`，用固定失败样本跑真实模型测试。
4. 比较非法 JSON 率、schema 失败率、任务成功率、P95 延迟和 token；数据证明收益后再决定是否默认开启。

## 建议优先级

1. **P0：补全 raw/invalid tool-call 日志。** 先让下一次失败可以准确归因。
2. **P0：把原样重试改成带解析错误的单次修复。** 保持一次上限和失败终止，不引入 legacy fallback。
3. **P1：为现有 schema 建立失败样本回归集。** 至少覆盖非法 JSON、额外字段、缺字段、空 actions、错误 action 分支和输出截断。
4. **P1：隔离验证 DeepSeek strict Beta。** 先解决 wire schema 子集兼容，再做真实调用对照。
5. **暂不做：正则/`jsonrepair` 自动执行兜底、自动切换强模型。** 两者都缺少对页面动作语义正确性的保证。

## 资料来源

- 腾讯云开发者社区：[LLM 应用中的 JSON 地狱：格式修复与转义处理的解决方案](https://cloud.tencent.com/developer/article/2670417)
- DeepSeek API：[Chat Completions API](https://api-docs.deepseek.com/api/create-chat-completion/)
- DeepSeek API：[JSON Output](https://api-docs.deepseek.com/guides/json_mode/)
- DeepSeek API：[Tool Calls / strict mode](https://api-docs.deepseek.com/guides/tool_calls/)
- LangChain：[Structured output](https://docs.langchain.com/oss/javascript/langchain/structured-output)
- LangChainJS source：[structured_output.ts](https://github.com/langchain-ai/langchainjs/blob/main/libs/langchain-core/src/language_models/structured_output.ts)
- jsonrepair：[official repository and README](https://github.com/josdejong/jsonrepair)
