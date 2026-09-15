# LangChain JS 多 Tool Call 与当前 Agent Loop 研究

日期：2026-09-09

## 结论

1. `bindTools()` 只把工具定义和调用参数绑定到 Chat Model；它不会把一次模型调用拆成多次，也不会要求模型返回多个工具调用。多工具调用是否产生，首先取决于 provider/model 在该次响应中是否生成多个 tool calls。
2. 在 LangChain 的消息模型里，一次 AI 响应可以通过 `AIMessage.tool_calls` 暴露多个调用。当前项目的 `runContextBoundAgentLoop` 已经读取 `response.tool_calls` 数组，并按数组顺序执行；因此 SDK 侧具备“一个响应多个调用”的形状，但无法凭空制造模型没有返回的第二、第三个调用。
3. 当前项目没有把上一次 AI 响应、tool call、tool result 作为 LangChain `AIMessage`/`ToolMessage` 追加回下一次 `model.invoke`。每一轮都重新构造 `SystemMessage + HumanMessage(JSON.stringify(projectContext(...)))`。这使模型只能依赖投影的 journal/checkpoint/最新观察来推断下一步，而不是看到标准的 tool-call 对话链；它可能降低连续规划和一次返回多个调用的概率。
4. 当前项目的 `modelUsageTracker` 只保存每次调用的消息数量、输入/输出字节、时长和 token 用量，未保存完整输入消息或模型输出内容。因此现有 `.logs/server.log` 不能回答“模型这次到底返回了几个 tool call、返回了什么参数”；必须增加脱敏后的 model request/response 记录或使用 tracing。
5. “多个 tool call”不等于“并行执行”。当前 loop 明确 `for (const call of calls) await execute(call)`，是按返回顺序串行执行；这符合用户要求的顺序执行，但模型/provider 是否返回多个调用仍不保证。若动作之间依赖页面变化，模型也不应在同一响应中批量返回。

## 一手资料与源码证据

### LangChain JS `ChatOpenAI.bindTools`

本项目安装的 `@langchain/openai@1.0.0` 源码：

- `node_modules/@langchain/openai/dist/chat_models/base.js:340`
- `node_modules/@langchain/openai/dist/chat_models/index.js:25-38`

`bindTools(tools, kwargs)` 的实现要点是把工具转换成 OpenAI tool definitions，并通过 `withConfig({ tools, ...kwargs })` 绑定；它没有生成/合并 tool calls 的逻辑。调用参数（例如 `tool_choice: "auto"`）可以作为 `bindTools` 第二参数传入。

官方 API 文档入口：

- https://api.js.langchain.com/classes/langchain_openai.ChatOpenAI.html
- https://js.langchain.com/docs/concepts/tool_calling/
- https://docs.langchain.com/oss/javascript/langchain/agents

### LangChain 消息中的多调用形状

本项目安装的 `@langchain/core` 消息类型/实现包含 `AIMessage.tool_calls`、`invalid_tool_calls` 和 tool-call chunks；可在以下源码中核对：

- `node_modules/@langchain/core/dist/messages/ai.js`
- `node_modules/@langchain/core/dist/messages/base.js`
- `node_modules/@langchain/core/CHANGELOG.md`（tool-call chunk 合并与 `tool_calls` 相关条目）

LangChain 的 tool-calling 概念文档说明：模型响应会包含 tool calls，应用执行后再把结果回传模型；一个响应可以含多个调用，具体能力依赖模型/provider：

- https://js.langchain.com/docs/concepts/tool_calling/

### OpenAI Chat Completions 的 provider 参数

OpenAI API 的 Chat Completions 请求参数包含 `parallel_tool_calls`，用于控制是否允许模型在一次响应中并行调用多个工具；这不是 LangChain `bindTools` 自动保证的结果。OpenAI API 参考：

- https://platform.openai.com/docs/api-reference/chat/create#chat-create-parallel-tool-calls

在 LangChain OpenAI integration 中，`bindTools` 会把第二参数的配置透传到模型调用配置（见上述 `base.js` 实现）。因此若要显式控制 provider 行为，应确认当前模型/兼容网关是否支持并正确透传 `parallel_tool_calls`；启用该参数也只是允许，不保证每次返回多个调用。

### LangChain `createAgent` 基本循环

LangChain JS v1 的 release notes 描述 `createAgent` 是基于模型调用→工具执行→将结果回传模型的基本 agent loop，并在无 tool calls 时结束：

- `node_modules/langchain/CHANGELOG.md:796-825`
- https://docs.langchain.com/oss/javascript/langchain/agents

该标准 loop 与本项目自定义 loop 的关键差异是：标准 loop 保留消息历史并把 AI tool calls 与 ToolMessage 结果交回模型；本项目通过 `projectContext()` 重新投影状态，不保留标准消息序列。

## 当前项目事实

### 工具绑定与调用

`src/server/agent.ts:947-961`：

```ts
const model = baseModel.bindTools!([observePage, executePageAction])
await runContextBoundAgentLoop({
  project: () => [
    new SystemMessage(systemPrompt),
    new HumanMessage(JSON.stringify(projectContext({ ... }))),
  ],
  model: {
    invoke: async (input) => model.invoke(input, { callbacks: [...] }),
  },
  execute: async (call) => { ... },
})
```

`src/server/context-bound-agent-loop.ts:40-58`：

```ts
const calls = response.tool_calls ?? []
for (const call of calls) await execute(call)
```

这证明：SDK 可以按返回数组串行执行；但此次模型若只返回一个 `execute_page_action`，就只会执行一个，也必然产生下一次模型调用。

### 输入/输出是否有日志

`src/server/agent.ts` 中 `modelUsageTracker()` 的 callback 只记录：

- `messageCount`
- `inputBytes`
- `outputBytes`
- `durationMs`
- token usage
- failure label

它不会记录 `messages`、AIMessage 内容、`tool_calls` 参数或 provider 原始响应。服务器 JSONL 日志中的 `tool.dispatched`/`tool.result` 只反映已经进入 Runtime Gateway 的调用，不能反推出模型原始输出。

### 为什么当前无法证明模型没发多个调用

目前日志只能看到 SDK 执行后的工具事件。除非记录 `response.tool_calls.length` 和每个 call 的 name/args（脱敏），否则无法区分：

- 模型本来只返回一个调用；
- 模型返回多个，但 adapter/解析层丢失；
- 模型返回多个，loop 执行了，但前端活动把每轮模型调用显示成多条。

这也是当前调试的首要观测缺口。

## 对效率和准确性的含义

- **模型能力下降的直接候选原因**：每轮输入被重建为一条大 JSON HumanMessage，而不是标准 AI/tool 消息链；模型看不到自己上一轮的 tool call 与对应 result 的原始结构，只看到被 journal 摘要后的状态。需要通过记录真实输入/输出验证，不能仅凭页面活动推断。
- **一次观察多次执行的必要条件**：同一轮模型必须返回 `tool_calls.length > 1`，且 provider/model 允许多工具调用；prompt 只能提高概率，不能保证。
- **当前 `parallel_tool_calls` 不存在于项目显式配置**：`new ChatOpenAI(...)` 只设置 apiKey、model、`modelKwargs.thinking`；`bindTools` 只绑定两个工具，没有传 `parallel_tool_calls` 或 `tool_choice`。是否由兼容 provider 默认支持，需要看实际请求/响应。
- **动作串行不等于模型串行**：即使模型一次返回多个调用，loop 仍会顺序 `await` 执行，正好满足“按序执行，批次结束再观察”；但动作之间必须在同一观察下互不依赖。

## 建议的下一步（仅研究建议，未修改产品代码）

1. 在 model adapter 边界增加脱敏结构化诊断：每次调用记录 `modelCallId`、输入 message 类型/大小、`tool_calls.length`、工具名、参数摘要、finish reason、provider 原始 usage；不要默认落盘完整用户数据。
2. 使用一次真实任务日志确认模型是否返回多个 tool calls；先区分“模型没返回”与“解析/适配丢失”。
3. 若确认模型只返回一个，比较两种 loop：
   - 保留当前 journal projection；
   - 维护标准 `BaseMessage[]`（AIMessage + ToolMessage）并同步页面 observation。
   以相同任务、相同模型和 token 预算做 A/B，衡量多-call 比例、完成率、总模型时延。
4. 仅在 provider 文档确认支持时，显式传递 `parallel_tool_calls`；它是允许开关，不是批量行为保证。
5. 表单 fixture 应恢复为“整张表单初始化为空/无业务默认值”，而不是只清空费用明细；测试数据可以通过任务输入或独立 fixture 注入。
