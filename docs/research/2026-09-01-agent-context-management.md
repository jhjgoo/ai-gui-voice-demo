# AgentCore 上下文管理：Codex 与 Pi 调研结论

调研日期：2026-09-01
范围：OpenAI Codex 与 Pi 的官方开源源码；结合本项目的 AgentCore ReAct loop。本文只沉淀通用 agent harness 机制，不引入 Maycur 字段、CSS selector 或业务规则。

## 触发证据

真实页面协作截图中，同一 Agent run 的输入用量依次达到约 54k、79k、99k、118k、137k、187k、205k、222k、239k，最后一次为约 520k tokens。当前 `src/server/agent.ts` 用 LangChain `createAgent(...).invoke(...)` 执行 ReAct；页面 observation 与工具结果会被放入本轮 tool history。截图尚不能单独证明每一项的精确贡献，但足以证明“完整 ReAct 历史直接作为下一轮输入”不可持续。

## 一手源码结论

详细逐条引用见：

- [Codex 调研](./2026-09-01-codex-context-management.md)
- [Pi 调研](./2026-09-01-pi-context-management.md)

| 机制 | Codex | Pi | 对 AgentCore 的结论 |
| --- | --- | --- | --- |
| 历史与模型输入 | 审阅历史与活动 history 分离 | JSONL 完整历史与 provider context 投影分离 | 必须分离 `WorkspaceJournal` 与 `ContextProjection` |
| 工具结果 | 入 history 时即按 token 策略截断，压缩时保持 call/output 配对 | 压缩摘要时 tool result 限至 2,000 字符，不在 call/result 中间切开 | 工具事务必须整体保留或整体摘要，不能只保留半个调用 |
| 压缩触发 | token budget 或模型有效窗口阈值 | `contextWindow - reserveTokens`，provider usage 优先 | 以真实 provider usage 为主，估算仅作缺失值兜底；不能等报 overflow |
| 压缩产物 | 最近用户消息 + checkpoint summary + 必要 world state | checkpoint summary + 原始 recent tail；后续更新同一摘要 | 保留最近原始事务和一份可更新 checkpoint，不建立摘要链 |
| overflow | 裁最旧 paired 项；记录 telemetry | compact-and-retry 最多一次，第二次明确失败 | 只允许一次压缩后重试，避免无限循环 |
| 审计与遥测 | 记录压缩原因、前后 token、耗时和结果 | 保存 compaction usage、会话分支 | 需要加入服务端日志，但日志和输入上下文是两条独立链路 |

关键官方源码：

- Codex 的工具输出入 history 截断与配对规范化：[`history.rs`](https://github.com/openai/codex/blob/e017e93aceafb2fe04bed1c926e448a5fb4f913d/codex-rs/core/src/context_manager/history.rs#L200-L278)。
- Codex 的压缩阈值与窗口计算：[`context_window.rs`](https://github.com/openai/codex/blob/e017e93aceafb2fe04bed1c926e448a5fb4f913d/codex-rs/core/src/session/context_window.rs#L37-L94)。
- Codex 的 checkpoint 重建和 20k 最近用户消息上限：[`compact.rs`](https://github.com/openai/codex/blob/e017e93aceafb2fe04bed1c926e448a5fb4f913d/codex-rs/core/src/compact.rs#L251-L498)。
- Pi 的预算/真实 usage 估算：[`compaction.ts`](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/src/core/compaction/compaction.ts#L124-L237)。
- Pi 的 safe cut、checkpoint 与尾部保留：[`compaction.ts`](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/src/core/compaction/compaction.ts#L300-L566)。
- Pi 的一次 overflow compact-and-retry：[`agent-session.ts`](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/src/core/agent-session.ts#L2107-L2396)。

## 适用于通用页面 Agent 的目标模型

```text
SDK 工具结果 ──> WorkspaceJournal（完整审计、不可直接送模型）
                       │
                       └──> ContextProjection（唯一的模型输入）
                               = 固定系统约束
                               + 当前任务 / 人工接管事实
                               + ContextCheckpoint
                               + 最近完整 ReAct 事务
                               + 最新页面观察投影
```

### 1. `WorkspaceJournal`：完整但不进入 prompt

按 `workspaceId` 存储原始的任务、工具调用、工具结果、人工接管及终态，服务于审计、UI 时间线和后续诊断。它不是模型消息数组；历史增长不会直接增加下一轮模型输入。

对于页面工具，原 observation 可以保留在运行时 `latestObservation` 以校验句柄和执行动作，但不应自动累积为 LLM history。是否长期持久化原始 DOM 另由安全/合规策略决定，不是上下文压缩的前提。

### 2. `ContextProjection`：模型看到的受控投影

每个 ReAct 事务以 `observe → action → result`（或 `observe → result`）为完整边界。投影只保留：

- 最新页面的紧凑可操作元素列表及 `pageRevision`；
- 已确认的动作类型、目标 handle、结果状态、effect、错误码与耗时；
- 人工接管发生的动作摘要与接管后的最新观察；
- 当前任务目标、明确约束、已经完成/阻塞/待做事项。

不保留旧 observation 正文、所有元素数组、outerHTML 或已经失效的 choices。这个选择由通用协议的生命周期字段驱动，不依赖业务关键词。

### 3. `ContextCheckpoint`：可更新、而非摘要链

当投影预算达到阈值时，在完整事务边界生成一条结构化摘要：

```text
任务目标
已确认页面状态
已完成动作及证据
当前可用选择与待办
失败/阻塞及禁止重试的动作
下一步
```

下一次压缩用“上一 checkpoint + 新增事务”更新为同一 checkpoint。摘要模型的输入使用已经脱敏、限长的工具摘要，而非完整 DOM；recent tail 原样保留，保证模型仍能看到最近的 tool call / result 因果关系。

### 4. 预算、失败与遥测

- 预算：以 provider 返回的 usage 为主；无 usage 时才基于序列化后的投影作保守估算。阈值为模型有效上下文窗口减去固定的输出/压缩 reserve，具体数值由模型能力配置决定，不能写死为某个 provider 的 token 数。
- 安全切点：只在工具结果和对应 re-observe 完成后压缩；call/result 不能被拆开。
- overflow：首次长度错误时压缩并重建投影后只重试一次；再次溢出发送带关联 ID 的明确失败终态。
- 遥测：为每次投影与压缩记录 `workspaceId`、run/turn、触发原因、前后 token、tail token、摘要 token、耗时、是否 retry 与结果。与服务端生命周期日志共用关联 ID，但不把内容本身打到日志。

## 不应照搬的部分

- Codex/Rust 的完整 `ContextManager`、review transcript、模型路由和图片兼容层；当前 Demo 不需要。
- Pi 对 read/write/edit 工具提取文件路径的专项知识；页面 Agent 不应把 DOM 文本、class 或业务字段变成同类索引。
- 通过机械关键词规则决定哪些页面信息“重要”；摘要结构应由通用工具协议和模型生成，不伪装为业务智能。
- 仅为降低 tokens 而删除审计历史；压缩只改变 `ContextProjection`，不等于删除 `WorkspaceJournal`。

## 建议的落地顺序

1. 先完成服务端结构化日志，并新增每次 LLM 调用的 projection token、turn 与失败原因，确认输入膨胀的来源比例。
2. 把当前单轮 ReAct 的输入构造抽到 `ContextProjection` seam；先限长工具结果和只保留最新观察投影。
3. 添加 checkpoint + recent-tail 压缩与真实 usage 触发；补 token 前后、call/result 配对、人工接管恢复的红测。
4. 最后增加一次 overflow compact-and-retry；若仍失败，明确终态而不是继续堆叠上下文。

第 1 步不会改变模型行为；第 2 至 4 步会改变 agent harness 的输入构造，必须在独立设计、TCO 和 TDD 流程中实施。
