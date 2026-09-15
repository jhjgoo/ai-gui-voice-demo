# Pi Harness 的上下文管理调研

调研日期：2026-09-01
范围：仅 [`earendil-works/pi`](https://github.com/earendil-works/pi) 的一手源码与仓库文档；本文描述当前 `packages/coding-agent` 的实际实现。仓库中另有 `packages/agent/docs/harness.md` 的耐久 harness 设计稿，不能把其中尚未落地的恢复语义当作 coding-agent 的既有能力。

## 结论速览

Pi 的核心不是把每轮消息“剪短”后继续累计，而是把**完整历史持久化**、把**给模型的上下文投影**独立开：达到预算时，以一份结构化 checkpoint summary 替换旧前缀，同时原样保留最近一段消息。下一次压缩会将上一轮留下的 tail 与新增消息重新纳入摘要，因此摘要是迭代更新而非摘要链堆叠。

对本项目最有价值的做法有四个：以最近一次真实 provider usage 为基准的上下文计量、保留 tail 的边界算法、tool result 的摘要专用截断、以及一次 overflow 后“压缩并只重试一次”的恢复路径。Pi 并没有使用复杂的、按业务语义分片的工具结果算法；它的通用策略是结构化 LLM 摘要 + 2,000 字符的单条 tool result 截断。

## 1. 触发时机与 token 预算

- 默认设置为 `reserveTokens: 16384`、`keepRecentTokens: 20000`；自动触发条件为 `contextTokens > contextWindow - reserveTokens`。这为摘要请求和下一次模型输出留出 reserve，而不是等到窗口已经满了才处理。
  - 实现：[`packages/coding-agent/src/core/compaction/compaction.ts:124-137`](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/src/core/compaction/compaction.ts#L124-L137)、[`#L230-L237`](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/src/core/compaction/compaction.ts#L230-L237)。
- token 计量优先使用最近一条有效 assistant usage 的 `totalTokens`（否则为 input/output/cache 分量之和），然后只用 `chars / 4` 估算该 usage 后新增的消息；没有可用 usage 时才为全部消息估算。异常、取消和零 usage 的 assistant 消息不作为基准。
  - 实现：[`compaction.ts:146-229`](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/src/core/compaction/compaction.ts#L146-L229)。
- `AgentSession._checkCompaction()` 在 agent run 结束/新 prompt 前检查三种情形：上下文溢出或可恢复的 `length` 截断、完成响应后的 overflow、常规阈值超限。它避开已被最近 compaction 覆盖的旧 usage，以防刚压缩完又被旧计数错误触发。
  - 实现：[`packages/coding-agent/src/core/agent-session.ts:2107-2231`](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/src/core/agent-session.ts#L2107-L2231)。
- 会话 UI 的上下文比例也刻意不在压缩后马上虚报一个数：若尚没有压缩后产生的有效 assistant usage，则返回 `tokens: null`，等待下一次真实 provider 回报。
  - 实现：[`agent-session.ts:3373-3419`](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/src/core/agent-session.ts#L3373-L3419)。

## 2. 压缩算法与上下文投影

1. 从会话末尾向前累计估算 token，直到达到 `keepRecentTokens`；只在 user/assistant/bash/custom/summary 类消息处切断，**绝不在 tool result 前切**，以保证 tool call 与结果保持同一侧。
   - 实现：[`compaction.ts:300-457`](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/src/core/compaction/compaction.ts#L300-L457)。
2. 正常情况下切在 turn 边界；单个超长 turn 超过预算时，Pi 会额外为被切开的前缀生成一个 “Turn Context (split turn)” 摘要，再与旧历史摘要合并，保留末尾 suffix。
   - 实现：[`compaction.ts:750-840`](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/src/core/compaction/compaction.ts#L750-L840)、[`#L858-L1008`](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/src/core/compaction/compaction.ts#L858-L1008)。
3. 摘要提示词固定为 Goal、Constraints、Done/In Progress/Blocked、Key Decisions、Next Steps、Critical Context；第二次以后不是“摘要旧摘要”，而是用 `previous-summary` 加本轮新历史让模型**更新同一个 checkpoint**。
   - 实现：[`compaction.ts:462-566`](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/src/core/compaction/compaction.ts#L462-L566)。
4. `CompactionEntry` 保存 summary、`firstKeptEntryId`、压缩前 token 和摘要调用 usage；重建 provider context 时，旧前缀不再发送，模型只见 `system + summary + firstKeptEntryId` 后的原消息。
   - 文档及结构：[`docs/compaction.md`](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/docs/compaction.md#compaction)、[`src/core/session-manager.ts:1098-1124`](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/src/core/session-manager.ts#L1098-L1124)。

## 3. Tool call / tool result 如何进入摘要

- 正常执行期间，工具调用和结果都是原始 `AgentMessage`，会随当前 tail 进入下一次 provider 请求；压缩时才转为供摘要模型使用的纯文本记录。
- 序列化会保留 assistant thinking、可见文本和 `name(arguments)` 形式的 tool call；tool result 只保留开头 **2,000 characters**，其余使用明确的截断标记。这是 Pi 针对大工具输出的唯一固定削减规则。
  - 实现：[`packages/coding-agent/src/core/compaction/utils.ts:69-134`](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/src/core/compaction/utils.ts#L69-L134)。
- Pi 同时从 `read`、`write`、`edit` tool call 的 `path` 参数提取读/改文件集合，附在 summary 的 `<read-files>` 与 `<modified-files>` 标签中；该集合会跨多次 compaction 和 branch summary 累积。
  - 实现：[`utils.ts:13-65`](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/src/core/compaction/utils.ts#L13-L65)、[`compaction.ts:29-76`](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/src/core/compaction/compaction.ts#L29-L76)。

**边界：** 文件路径提取是 coding-agent 为文件工具做的专项 metadata，不是通用工具结果理解算法。因此我们不能照抄为页面业务字段；通用 SDK/AgentCore 应只引入与工具 schema 无关的动作摘要、结果状态、错误码、页面 revision 等压缩素材。

## 4. Overflow 与恢复

- 识别到 overflow/可恢复 length 后，Pi 从即将重试的 provider context 移除失败 assistant 消息，执行压缩，并**只允许一次** `compact-and-retry`；第二次仍 overflow 则产出明确失败，而不是无限重试。
  - 实现：[`agent-session.ts:2152-2197`](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/src/core/agent-session.ts#L2152-L2197)。
- 压缩成功后重建 agent state；为重试会再次去掉末尾 error/length assistant，保证 `agent.continue()` 收到合法的上下文。阈值压缩不重试已完成的响应。
  - 实现：[`agent-session.ts:2290-2396`](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/src/core/agent-session.ts#L2290-L2396)。
- 摘要调用本身禁用 prompt-cache 写入（`cacheRetention: "none"`），使用独立或现有 routing sessionId，并经 `retryAssistantCall` 对瞬时 socket/stream 错误重试；不完整的 `length` 摘要不会写入 session checkpoint。
  - 实现：[`compaction.ts:548-598`](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/src/core/compaction/compaction.ts#L548-L598)、[`#L574-L598`](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/src/core/compaction/compaction.ts#L574-L598)。

## 5. 会话续接与分支

- 会话是按工作目录保存的 JSONL entry tree；`/resume` 加载同一会话，`/tree` 在同一树上切换分支，`/fork`/`/clone` 建立新的 session 文件。
  - 文档：[`packages/coding-agent/docs/sessions.md`](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/docs/sessions.md)、[`docs/session-format.md`](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/docs/session-format.md)。
- 切换分支时可以将离开分支的差异压缩为 `BranchSummaryEntry` 并注入目标分支；它先找到共同祖先，再从旧 leaf 回收消息，并在 `contextWindow - reserveTokens` 内从最新消息向前选取。
  - 实现：[`packages/coding-agent/src/core/compaction/branch-summarization.ts:83-171`](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/src/core/compaction/branch-summarization.ts#L83-L171)、[`#L210-L276`](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/src/core/compaction/branch-summarization.ts#L210-L276)。

## 可借鉴与不应照搬

| 可直接借鉴的通用机制 | 不应直接照搬 |
| --- | --- |
| Provider usage 优先、局部估算兜底、保留 reserve 的触发线 | 把 `chars/4` 当精确 tokenizer；它只是 fallback |
| summary + 原始 recent tail 的上下文投影 | 将完整 DOM observation/tool result 一直留在 tail |
| tool call/结果不被切开、split-turn 的专门处理 | Pi 的 read/write/edit 文件路径 schema 或任何业务字段 |
| 一次 overflow compact-and-retry、明确终态与 telemetry | 靠无限重试掩盖摘要或模型错误 |
| 完整历史保留在会话存储，压缩仅改变 provider context | 以压缩为数据删除；Pi 也明确不把它当删除 |

## 对 M2 的最小设计启示（非实现方案）

1. 将 `Workspace` 的完整事件历史与每轮 LLM 的 `ContextProjection` 分开；后者有可验证的 token estimate、摘要 checkpoint 和 recent tail。
2. 摘要输入不应包含完整 observation；按工具调用产出稳定的、脱敏的 action/result 记录，限制每条 tool result 字符数，并保留错误码、页面 revision、handle/operation id 等继续执行所需事实。
3. 先实现阈值压缩 + 一次 overflow recovery + summary usage telemetry；分支总结、专项知识索引、复杂 retrieval 作为后续独立增量，避免为 Demo 过度工程。
