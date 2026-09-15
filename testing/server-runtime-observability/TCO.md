# 服务端运行时可观测性 TCO

> 已迁移：此文件保留首轮异常证据。后续测试条件、可执行测试和执行证据以 [AgentCore 上下文投影与服务端可观测性测试](../../docs/superpowers/specs/2026-09-01-agent-context-projection-observability-test.md) 为准；项目级风险见 [testing/TCO.md](../TCO.md)。

## 测试任务

确认新增的服务端结构化生命周期日志能将一次真实页面 Agent 运行串联起来，定位“执行到某一步后自动回到开始执行面板”的终止原因；日志与浏览器 SDK debug 日志独立，且不泄露页面正文或表单值。

## 当前收口重点

| 顺序 | 本轮重点 | 为什么现在 | 下一产物 | 启动条件 |
| --- | --- | --- | --- | --- |
| 1 | TCON-OBS-01：同一运行的关联链 | 已有 JSONL 自动回归；还需真实页面日志核对关联字段 | 真实 Maycur UAT 日志样本 | 无 |
| 2 | TCON-OBS-02：异常终态原因 | 工具超时与运行终态已回归；socket close、取消和 provider 异常的全矩阵仍可补 | 定向回归或 UAT 样本 | 无 |
| 3 | TCON-OBS-03：最小化与脱敏 | 已有 UNIQUE marker 不泄漏断言；真实页面样本仍需复核 | 真实 Maycur UAT 日志审查 | 无 |

## 业务与系统上下文

浏览器 IIFE 已提供 Console debug 日志；AgentCore、ExecutionChannel 和 WebSocket server 负责任务 offer、tool request/result、终态和 socket release。截图显示多轮 `tool.request → page.execute → tool.result` 后界面回到“开始执行”，但没有可判定的 `task.failed`、通道 release 或 socket close 原因。`releaseRuntimeSocket()` 会暂停同 socket 上的活跃任务，`AgentCore.runWith()` 和 `runLangChain()` 也可产生终态，因此需要服务端关联链路而不是猜测 Maycur 的下拉 warning 为根因。

## 测试覆盖大纲

| ID | 产物类型 | 状态 | 内容 | 关联风险 / 证据 |
| --- | --- | --- | --- | --- |
| TCON-OBS-01 | 测试条件 | 已有回归 | 同一任务的 run 开始、offer、accept、tool dispatch/result、终态使用同一 sessionId、taskId、pageId/requestId 串联 | R-OBS-01；用户截图；`tests/server-observability.test.ts` |
| TCON-OBS-02 | 测试条件 | 部分回归 | 工具超时与运行终态已区分 terminal reason；socket close、取消和 provider 异常的全矩阵仍待补证 | R-OBS-02；`tests/server-observability.test.ts` |
| TCON-OBS-03 | 测试条件 | 已有回归 | 默认日志不包含 task 原文、PageObservation.content、elements、outerHTML 或输入值 | R-OBS-03；`tests/server-observability.test.ts`、`tests/server-logger.test.ts` |
| TCON-OBS-04 | 测试条件 | 实现已有、专项测试待补 | `SERVER_LOG_LEVEL=error|info|debug|off` 的事件过滤符合约定 | R-OBS-04；`server-logger.ts` 已实现，尚无四档过滤专项回归 |

## 产品风险

| ID | 风险 | 影响 | 当前证据 |
| --- | --- | --- | --- |
| R-OBS-01 | 跨 SDK、WebSocket、AgentCore 的事件失去共同关联键 | 无法区分客户端重置、服务器失败和模型终态 | 自动回归已覆盖基础关联；真实页面样本待补 |
| R-OBS-02 | 服务端吞掉或仅转发笼统终态 | 用户只看到主面板，工程师只能猜测修复 | 工具超时已自动回归；socket close、取消和 provider 异常矩阵待补 |
| R-OBS-03 | 为排障打印完整 observation 或表单值 | 真实业务页面数据泄露到终端日志 | UNIQUE marker 自动回归通过；真实页面日志仍需审查 |
| R-OBS-04 | debug 日志无限量或默认过多 | 开发终端不可读、影响排障效率 | 四档过滤已实现但缺专项测试 |

## 已确认决策

默认级别为 `info`；真实排障时通过 `SERVER_LOG_LEVEL=debug` 增加动作元数据，安静模式使用 `error` 或 `off`。

## 当前测试轮次

第 1 轮：先建立可观测性 test basis，不修改运行逻辑、不根据截图猜测具体故障点。截图中的 Maycur `mkbs-select-dropdown` warning 是宿主前端 warning，尚不能作为 AgentCore 终止根因。

## 测试分析与设计

- TCON-OBS-01：构造一次接受任务、发送页面工具、收到工具成功结果并终态的运行；断言 JSON Lines 可按 `sessionId + taskId` 关联，工具事件携带 `requestId`。
- TCON-OBS-02：分别模拟 Agent runner 抛错与 runtime socket close；断言保留 `event`、`terminalReason`/`errorName`、`durationMs`、关联键，而非只输出裸字符串。
- TCON-OBS-03：传入含页面正文、元素和输入值的 observation；断言任何输出行均不包含这些数据，仅允许 `elementCount`、`pageRevision`、action type 与 handle id 等诊断元数据。
- TCON-OBS-04：后续仅在核心字段稳定后追加；不在首期增加文件落盘、查询 API、数据库或日志平台。

## 执行证据

- 2026-09-01 用户截图：客户端完成多轮 `tool.request → page.observe/page.execute → tool.result`，随后浮层回到“开始执行”；截图中未见可判断的服务器终态原因。
- 代码追踪：`src/server/server.ts:releaseRuntimeSocket()` 会释放 channel 并暂停对应任务；`src/server/server.ts:finishRuntimeTask()` 会完成任务并复位 phase；`src/server/agent.ts:AgentCore.runLangChain()` 负责页面工具循环。
- 2026-09-01 后已实现 `src/server/server-logger.ts` 与服务端 JSONL 生命周期事件；不再以“现有服务端没有结构化日志”描述当前状态。
- 2026-09-15：`tests/server-logger.test.ts`、`tests/server-observability.test.ts` 随全量 Vitest 478 passed / 2 skipped 通过；Playwright 123 passed / 4 skipped、build 和 `git diff --check` 通过。

## 下一步

用一次真实 Maycur 页面运行和一次人为 socket close 收集脱敏 JSONL 样本，核对跨进程关联键、终态 taxonomy 和日志级别过滤；不要把单测中的 Fake model 当作真实 provider 诊断证据。
