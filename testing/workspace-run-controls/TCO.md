# 测试任务

验证同一工作台连续任务、人工接管与协作控制按钮的状态边界。目标是：用户完成一项任务后，能继续在同一页面启动下一项任务；仅在存在活动任务时向 AgentCore 发送人工接管事件；用户能清楚暂停或结束协作。

## 当前测试重点

| 顺序 | 本轮重点 | 为什么现在 | 下一产物 | 启动条件 |
| --- | --- | --- | --- | --- |
| 1 | TCON-RUN-01：终态后连续启动 | P0 与服务端来源路由已回归；进入 M3 前需真实多标签 UAT | 真实浏览器 UAT 记录 | 无 |
| 2 | TCON-CTRL-01：可理解的结束入口 | P0 已回归；确认取消与请求中禁用仍未单独断言 | P1-UI-02 | 无 |
| 3 | TCON-TAKEOVER-01：人工接管状态边界 | ready 终态已有回归；failed/cancelled 后客户端复位仍需专门红测 | P1-RT-03 | 无 |

## 业务与系统上下文

- `RuntimeClient` 维护 WebSocket、当前技术会话 `sessionId` 与本次运行标记 `runStarted`。
- 服务端通过 `task.status` 通知 `executing`、`ready_for_submit`、`failed`、`cancelled` 等状态；终态后同一已注册页面可开始新 run。
- `CollaborationOverlay` 在运行中提供“暂停协作”，并应提供明确的“结束协作”；结束需要确认且不回滚已在宿主页发生的动作。
- 人工接管由可信用户 DOM 事件触发；它仅属于活动 run，不能从已完成任务泄漏到下一项任务。

## 测试覆盖大纲

| ID | 产物类型 | 状态 | 内容 | 关联风险 / 证据 |
| --- | --- | --- | --- | --- |
| TCON-RUN-01 | 测试条件 | 已有回归 | 同一 socket、同一 workspace 的终态 run 后可启动新 run | R-RUN-01；用户截图与运行日志 |
| TCON-TAKEOVER-01 | 测试条件 | 部分回归 | 接管仅在活动 `sessionId` 存在时发送；ready 终态已覆盖，failed/cancelled 后客户端复位见 P1-RT-03 | R-TAKEOVER-01；`unexpected message user.takeover during ready` |
| TCON-CTRL-01 | 测试条件 | 部分回归 | 运行中出现暂停和结束两个可发现操作；确认取消/禁用见 P1-UI-02 | R-UX-01；面板截图 |
| TCON-DIAG-01 | 测试条件 | 已有回归 | AgentCore 终态失败原因须在协作时间线可见 | R-DIAG-01；用户无法由“协作未完成”判断下一步 |
| P0-RT-01 | 可执行测试 | 已自动化 | `executing → ready_for_submit → startRun`：发送第二个 `run.start`，workspaceId 与首任务一致 | TCON-RUN-01 |
| P0-RT-02 | 可执行测试 | 已自动化 | `ready_for_submit` 后可信 `pointerdown`：不发送 `user.takeover` | TCON-RUN-01、TCON-TAKEOVER-01 |
| P0-UI-01 | 可执行测试 | 已自动化 | `running` 面板：显示“暂停协作”“结束协作”，不显示 `…`；结束二次确认后仅调用一次 cancel | TCON-CTRL-01 |
| P1-RT-03 | 可执行测试 | 待实现 | `failed` 与 `cancelled` 后同样清除技术会话并允许新 run | TCON-TAKEOVER-01 |
| P1-UI-02 | 可执行测试 | 待实现 | 结束确认取消时不调用 cancel；请求发出后按钮禁用，避免重复结束 | TCON-CTRL-01 |
| P1-SRV-01 | 可执行测试 | 已自动化 | 同一 socket 在 `ready` phase 接收第二个 `run.start` 后发出新的 `task.offered` | TCON-RUN-01；`tests/server-routing.test.ts` 连续 finish/second offer |
| P0-DIAG-01 | 可执行测试 | 已自动化 | 脚本运行抛出“页面工具调用超时”时，先发布含原始原因的活动，再发送 `failed` 状态 | TCON-DIAG-01 |

## 产品风险

| ID | 风险 | 影响 | 当前证据 |
| --- | --- | --- | --- |
| R-RUN-01 | 终态仅以 `task.status` 表达，客户端未复位 `runStarted` | 后续任务无反馈地不启动 | 失败测试与用户观察 |
| R-TAKEOVER-01 | 终态保留旧会话，任意页面操作被错发为接管 | 服务端关闭连接，工作台不可继续使用 | Console 的 1008 日志 |
| R-UX-01 | 结束入口使用省略号 | 用户无法理解、发现或安全终止协作 | 面板截图 |
| R-DIAG-01 | 运行时仅转发失败状态、丢弃 AgentCore 原始原因 | 无法区分模型、工具、观察与步数上限问题，导致猜测式修复 | 本次用户截图与代码追踪 |

## 待确认问题

- 无。P1-SRV-01 已由真实 WebSocket 集成回归覆盖；P1-RT-03 与 P1-UI-02 仍是明确测试缺口。

## 当前测试轮次

第 1 轮：先以 RuntimeClient 与 Overlay 单测锁定用户已报告的连续任务与可发现性行为；不将尚未运行的服务端集成测试伪装为已验证。

## 测试分析与设计

### P0-RT-01

- 前置状态：已注册页面，首 run 收到 `executing` 后收到 `ready_for_submit`。
- 动作：调用第二次 `startRun(agent)`。
- 观察位置：FakeSocket 出站帧。
- Oracle：第二个 `run.start` 存在，任务描述为新任务，且 `workspaceId` 与首任务相同。

### P0-RT-02

- 前置状态：同 P0-RT-01 的首任务终态，Runtime 配置可解析人工接管目标。
- 动作：报告可信 `pointerdown`。
- 观察位置：返回值与 FakeSocket 出站帧。
- Oracle：返回 `false`，无 `user.takeover` 帧。

### P0-UI-01

- 前置状态：Overlay 已开始任务并进入 `running`。
- 动作：点击“暂停协作”，再确认“结束协作”。
- 观察位置：渲染树与 mock 回调。
- Oracle：不存在 `…`，两个具名按钮均存在；pause 与 cancel 分别恰好调用一次；确认文本说明不回滚宿主页动作。

### P0-DIAG-01

- 前置状态：运行时任务已被 offer，runner 直接抛出 `页面工具调用超时`。
- 动作：执行该 runner。
- 观察位置：`RuntimeTaskChannel.sendActivity` 与 `sendStatus`。
- Oracle：活动文本精确保留异常原因，状态仍为 `failed`。

## 执行证据

- 2026-08-31：修复前运行 `tests/runtime-client.test.ts` 与 `tests/collaboration-overlay.test.ts`，P0-RT-01 因第二个出站消息不存在失败，说明终态状态未释放 `runStarted`；P0-UI-01 因没有“结束协作”按钮失败。
- 2026-08-31：P0-DIAG-01 修复前失败，证明 Runtime channel 丢弃 `task.failed.message`；现已改为通过现有活动通道透传。
- 2026-09-15：最新全量 Vitest 478 passed / 2 skipped、Playwright 123 passed / 4 skipped、build 和 `git diff --check` 通过；本 TCO 引用的定向能力包含在当前回归中。

## 下一步

补 P1-RT-03 与 P1-UI-02 的专门红测；进入 M3 前用真实多标签页面记录一次连续启动、暂停/取消和人工接管 UAT。
