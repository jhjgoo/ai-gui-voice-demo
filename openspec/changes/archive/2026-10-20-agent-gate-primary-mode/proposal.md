# Proposal

## Why

2026-10-14 复盘确认：JEV 不能可靠承担完整填单自治执行。它无法生成内容、维护长任务状态，也不能在候选缺失时自救；继续扩展 PLAN→Dispatch 微决策链路会继续放大上游语义错误和动态页面状态问题。普通 Agent ReAct 更适合作为通用填单主路径，JEV 应收缩到独立 Gate 和后续可验证的窄判断工具。

本变更将当前产品方向从“继续优化 JEV 自治填单”调整为“Agent 主路径 + 独立 JEV Gate”，并把用户接下来的真实验证目标固定为：同一批真实任务在 Agent Gate-off 与 Agent Gate-on 下比较正确率、耗时、调用量、误拦和人工授权。

## What Changes

- **BREAKING（产品推荐路径）**：`agent` 恢复为通用填单推荐主路径；`jev` 保留为实验入口，不再作为默认推广或后续优化主线。
- **BREAKING（JEV 职责收缩）**：停止继续扩展 JEV PLAN/Dispatch 的完整填单自治链路；历史开放任务保留证据与状态，不因本决策删除或改写。
- 保留独立 `JevActionGate`，并作为 Agent 模式的可选逐动作判断层：只判断已提出动作的重复与风险，不规划、不生成内容、不选择控件。
- 明确 Gate 位于 AgentCore 服务端执行边界：Agent 决策 → Gate → ToolGateway → SDK 机械执行；不得把 JEV provider、密钥或智能判断移入浏览器 SDK。
- 保持普通 Agent ReAct 提示词和控制流不变；Gate 对 Agent 透明，Agent 不主动调用 Gate。
- 后续仅允许基于真实 trace 评估两个窄工具候选：`rank_candidates`（封闭候选排序）与 `verify_observation`（局部结果核验）；未经验证不进入产品。
- 真实验收必须比较 Agent Gate-off 与 Gate-on 的完整任务结果，不能用 Gate 单题准确率、HTTP 200 或局部拦截成功替代。

## Capabilities

### New Capabilities

- `agent-gate-primary`: 定义 Agent ReAct 作为通用填单主路径、JEV 自治模式降级为实验路径，以及 Agent+Gate 组合的验证与回退边界。

### Modified Capabilities

- `action-gate`: 补充 Gate 在 Agent 主路径中的推荐用途、验证指标和“不进入 SDK”的架构约束。
- `runtime-mode-isolation`: 更新模式推荐状态：agent 为主路径，jev 为实验路径；普通 Agent 不接 JEV PLAN/Dispatch，但可使用独立 Gate。

## Impact

- 产品入口与验证：`src/web/sdk-runtime/ExecutionSettings.ts`、`RuntimeClient.ts`、`src/server/server.ts`。
- 执行边界：`src/server/agent.ts` 的 `gateExecution()` 与 `request()`，`src/server/jev-action-gate.ts`。
- 不修改：SDK 观察和机械执行职责、普通 Agent 提示词、scripted 确定性路径、Gate 低置信/断服人工授权策略、历史 JEV 变更的任务状态。
- 后续验证需要真实页面、真实 Agent 模型、真实 JEV provider、Langfuse/本地观测和独立页面结果 oracle。

来源：[JEV 复盘报告](../../../../docs/reports/2026-10-14-jev-mode-decision-report.md)、[10/13 大页验证](../../../../docs/validation/2026-10-13-jev-large-page-plan/REPORT.md)、[10/14 最新局部修复](../../../../docs/validation/2026-10-14-jev-select-noop-loop/REPORT.md)，以及用户 2026-10-14 决策：回到 Agent+Gate，先真实验证。
