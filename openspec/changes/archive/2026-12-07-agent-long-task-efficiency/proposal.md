# Proposal

## Why

2026-10-20 下午普通 Agent 的两条真实 episode 记录显示，较长 episode 的 57 次模型调用累计消耗 1,760,197 input tokens，单次输入从 11,022 增至 46,660 tokens。输入投影中 `agentHistory` 占累计序列化体积 88%；当前已经使用紧凑 `JSON.stringify`，因此应验证历史与页面事实的按需投影及格式表示，而不是假定 JSON 空白压缩会降低模型成本。现有日志没有 run 终态和独立保存结果，本变更把这些数字作为问题证据与待验证假设，不作为根因定论。

## What Changes

- 为普通 AgentCore ReAct 的模型输入建立可测的基线和候选对照，区分序列化格式节省与决策事实剪枝的收益。
- 在不改变普通 Agent 的 ReAct 角色、工具语义、执行循环和 SDK/Runtime 契约的前提下，验证如何减少逐轮重复带入的历史，同时保留用户要求、回答与修改、对象归属、未完成工作、动作派发/结果因果及必要的当前页面事实。若候选格式需要简短格式说明，说明文本必须计入输入成本。
- 若 compact representation 或历史投影通过语义、模型与完整任务验收，再实现被证据支持的最小方案；否则保留现有表示并记录不采纳依据。
- 建立完整任务效率验收：记录实际 provider/model input tokens、模型调用数、模型与工具耗时、每个正确任务总耗时、错误对象/字段、额外操作及保存结果；保留所有失败与未执行项。

## Capabilities

### New Capabilities

无。

### Modified Capabilities

- `agent-execution`: 明确普通 Agent 的模型输入可在 AgentCore 按决策需要做有界投影或紧凑表示，但不得改变原始用户要求、当前有效事实和 ReAct 行为语义；输入效率必须按 provider 实际 token 与独立完整任务结果验证。

## Impact

- 主要代码入口：`src/server/context-projector.ts`、`src/server/model-projection.ts`、`src/server/workspace-journal.ts`、`src/server/context-bound-agent-loop.ts`、`src/server/agent.ts`；调用观测复用 `src/server/model-observer.ts`。
- 主要回归：`tests/context-projector.test.ts`、`tests/model-projection.test.ts`、`tests/workspace-journal.test.ts`、`tests/context-bound-agent-loop.test.ts`、`tests/agent.test.ts` 及真实 Runtime/E2E 任务。
- 证据入口：本 change 的 [2026-10-20 trace 专项分析](../../../../docs/validation/2026-10-20-agent-long-task-efficiency/trace-analysis.md)，以及 `testing/TCO.md` 中既有 `TCON-PROJ-01`、`TCON-CTX-01..06` 和 `R-PROJ-01`。
- 非目标：不恢复或实施 JEV PLAN/Dispatch，不推进独立 Gate，不改变普通 Agent 模式选择、ReAct 决策/工具语义、SDK 页面观察/执行能力、动作协议、批量执行策略、阈值、provider 默认值或产品业务流程；不新增工作流引擎、模型自执行代码或新的压缩依赖。
- 阶段关系：这是 M2 后普通 Agent 稳定化的性能优化，不改变 M3 真实平台适配、M4 业务效率验收及后续 M5 的范围或验收门槛。
