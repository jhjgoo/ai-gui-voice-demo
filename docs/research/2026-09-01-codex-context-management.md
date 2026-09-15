# OpenAI Codex：Agent Harness 上下文管理调研

调研范围：仅 OpenAI 官方 `openai/codex` 仓库源码与其版本库内 prompt；源码固定于 `e017e93aceafb2fe04bed1c926e448a5fb4f913d`（2026-09-01 获取）。

## 结论摘要

Codex 将“可长期保存的完整历史”和“下一次送入模型的活动上下文”分开处理。每个工具结果写入活动历史时先按 token 策略截断；当活动上下文达到预设预算或模型可用窗口上限时，Codex 以一次专门的 checkpoint 生成摘要，并将活动历史替换为：有限的近期用户消息 + 一条摘要（必要时再注入当前基线上下文）。工具调用配对关系、当前世界状态和压缩窗口元数据均被显式维护，而不是依靠把所有原始 tool output 持续追加到 prompt。

## 1. 工具调用历史与输出裁剪

- `ContextManager::record_items_with_metadata` 只把 API 可见的非 system item 写入活动 history；其中包含用户/助手消息、推理、function/custom tool call 与其 output 等。见 [`context_manager/history.rs:200-258`](https://github.com/openai/codex/blob/e017e93aceafb2fe04bed1c926e448a5fb4f913d/codex-rs/core/src/context_manager/history.rs#L200-L258) 与 [`:602-624`](https://github.com/openai/codex/blob/e017e93aceafb2fe04bed1c926e448a5fb4f913d/codex-rs/core/src/context_manager/history.rs#L602-L624)。
- 对每一个 `FunctionCallOutput` / `CustomToolCallOutput`，写入前调用 `truncate_function_output_payload`；默认使用当前截断策略的 `1.2` 倍，工具条目也可用其 metadata 的 `fallback_token_limit_override` 指定 token 上限。即，它在“入历史”时限长，而不是等超窗后才处理。见 [`context_manager/history.rs:223-247`](https://github.com/openai/codex/blob/e017e93aceafb2fe04bed1c926e448a5fb4f913d/codex-rs/core/src/context_manager/history.rs#L223-L247)。
- 生成 prompt 前会规范化 history：补足缺失的 call/output 对、移除孤儿 output，并按模型能力剥离不支持的图片/音频。见 [`context_manager/history.rs:261-278`](https://github.com/openai/codex/blob/e017e93aceafb2fe04bed1c926e448a5fb4f913d/codex-rs/core/src/context_manager/history.rs#L261-L278) 与 [`:534-551`](https://github.com/openai/codex/blob/e017e93aceafb2fe04bed1c926e448a5fb4f913d/codex-rs/core/src/context_manager/history.rs#L534-L551)。
- 若压缩请求本身仍超窗，Codex 从最旧 history item 开始移除，并同时移除其 call/output 对应项以保持协议不变量；这条分支优先保留较新的消息。见 [`compact.rs:184-231`](https://github.com/openai/codex/blob/e017e93aceafb2fe04bed1c926e448a5fb4f913d/codex-rs/core/src/compact.rs#L184-L231) 与 [`context_manager/history.rs:339-350`](https://github.com/openai/codex/blob/e017e93aceafb2fe04bed1c926e448a5fb4f913d/codex-rs/core/src/context_manager/history.rs#L339-L350)。

## 2. 压缩触发与窗口预算

- Codex 同时计算两类界限：配置的 auto-compact token budget，及模型 context window 乘 `effective_context_window_percent` 后的硬上限。预算范围可配置为完整活动上下文（`Total`），或相对于当前窗口“初始前缀”后的 body（`BodyAfterPrefix`）。见 [`session/context_window.rs:37-94`](https://github.com/openai/codex/blob/e017e93aceafb2fe04bed1c926e448a5fb4f913d/codex-rs/core/src/session/context_window.rs#L37-L94)。
- 达到预算或硬上限时，压缩可发生在下一轮采样前；在本轮模型仍需 tool follow-up 或有 pending user input 时，也可在采样后进行 inline compaction，再继续该轮。见 [`session/turn.rs:167-191`](https://github.com/openai/codex/blob/e017e93aceafb2fe04bed1c926e448a5fb4f913d/codex-rs/core/src/session/turn.rs#L167-L191)、[` :413-492`](https://github.com/openai/codex/blob/e017e93aceafb2fe04bed1c926e448a5fb4f913d/codex-rs/core/src/session/turn.rs#L413-L492)、[` :1031-1060`](https://github.com/openai/codex/blob/e017e93aceafb2fe04bed1c926e448a5fb4f913d/codex-rs/core/src/session/turn.rs#L1031-L1060)。
- 切换到 context window 更小的模型，或模型间的 compaction compatibility hash 变化时，也会在新回合采样前进行压缩。见 [`session/turn.rs:1063-1190`](https://github.com/openai/codex/blob/e017e93aceafb2fe04bed1c926e448a5fb4f913d/codex-rs/core/src/session/turn.rs#L1063-L1190)。
- 自动压缩窗口记录 window number、UUID 链、初始前缀 token 基线；压缩后会换一个 window ID、重置“已投递提醒/回退”标记。服务端真实 usage 一旦可得，会替换估算的 prefill 基线。见 [`state/auto_compact_window.rs`](https://github.com/openai/codex/blob/e017e93aceafb2fe04bed1c926e448a5fb4f913d/codex-rs/core/src/state/auto_compact_window.rs)。

## 3. 摘要内容、保留信息与恢复

- 内置 checkpoint prompt 只要求摘要覆盖：当前进度与关键决策、重要约束/偏好、未完成的清晰下一步、继续所需的关键数据/示例/引用；并要求简洁、结构化。见 [`prompts/templates/compact/prompt.md`](https://github.com/openai/codex/blob/e017e93aceafb2fe04bed1c926e448a5fb4f913d/codex-rs/prompts/templates/compact/prompt.md)。
- 本地摘要成功后，Codex 重建活动 history：从最新用户消息向前选择，最多保留 `20,000` token（边界消息可截断），再附加一条带 `SUMMARY_PREFIX` 的摘要。旧 tool output 不被逐条保留在新的活动 history。见 [`compact.rs:66`](https://github.com/openai/codex/blob/e017e93aceafb2fe04bed1c926e448a5fb4f913d/codex-rs/core/src/compact.rs#L66)、[` :251-297`](https://github.com/openai/codex/blob/e017e93aceafb2fe04bed1c926e448a5fb4f913d/codex-rs/core/src/compact.rs#L251-L297)、[` :420-498`](https://github.com/openai/codex/blob/e017e93aceafb2fe04bed1c926e448a5fb4f913d/codex-rs/core/src/compact.rs#L420-L498)。
- mid-turn 压缩会在最后一条真实用户消息前重新注入当前 canonical initial context，并保存对应 `WorldState` baseline，使工具延续时继续看到当前会话环境，而不是仅依赖摘要。pre-turn/manual 压缩不把这段 initial context 塞进替换 history，而是让下一正常回合完整重注入。见 [`compact.rs:72-115`](https://github.com/openai/codex/blob/e017e93aceafb2fe04bed1c926e448a5fb4f913d/codex-rs/core/src/compact.rs#L72-L115)、[` :313-418`](https://github.com/openai/codex/blob/e017e93aceafb2fe04bed1c926e448a5fb4f913d/codex-rs/core/src/compact.rs#L313-L418)。
- 压缩替换活动 history 时，若尚无 review history，Codex 会保留一份非 contextual-user-message 的 transcript 用于 review；因此“模型活动上下文收缩”与“可审阅的历史记录”不是同一份数据。见 [`context_manager/history.rs:371-386`](https://github.com/openai/codex/blob/e017e93aceafb2fe04bed1c926e448a5fb4f913d/codex-rs/core/src/context_manager/history.rs#L371-L386)。

## 4. 失败处理与遥测

- 压缩请求会重用同一个 `ModelClientSession`，以保持 sticky routing 和 websocket 增量请求状态；流错误按 provider 的最大重试次数退避重连。context-window error 则优先裁掉最旧 item；若无可裁历史则记录满窗并向上返回错误。见 [`compact.rs:143-231`](https://github.com/openai/codex/blob/e017e93aceafb2fe04bed1c926e448a5fb4f913d/codex-rs/core/src/compact.rs#L143-L231)。
- 每次 compaction 都会发出 telemetry：thread ID、turn ID、自动/手动触发、原因、实现方式、阶段、成功/失败/中断、错误类型/HTTP 状态、压缩前后活动 token、保留图片数、摘要 token、缓存 input token、起止时间与耗时。见 [`compact.rs:499-586`](https://github.com/openai/codex/blob/e017e93aceafb2fe04bed1c926e448a5fb4f913d/codex-rs/core/src/compact.rs#L499-L586)。
- 成功压缩后，Codex 会向用户界面发送警告：长线程和多次压缩可能降低模型准确性，建议尽量创建小而聚焦的新线程。见 [`compact.rs:298-311`](https://github.com/openai/codex/blob/e017e93aceafb2fe04bed1c926e448a5fb4f913d/codex-rs/core/src/compact.rs#L298-L311)。
