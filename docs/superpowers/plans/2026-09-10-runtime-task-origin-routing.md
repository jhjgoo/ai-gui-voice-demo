# Runtime 与书签跨页面任务路由修复计划

> **当前状态（2026-09-15）：** 已实施并纳入自动回归。`task.offered/accepted` 绑定发起 `run.start` 的 socket；同时、续起、取消和断线任务不串到其它页面。证据见 `tests/execution-channel.test.ts`、`tests/server-routing.test.ts`、`tests/e2e/runtime-multi-page.spec.ts` 与文末实施记录。真实多标签业务 UAT 可在进入 M3 前补证；当前事实以 `docs/superpowers/CURRENT-BASELINE-2026-09.md` 为准。
>
> 执行方式：使用 superpowers:executing-plans，在当前任务中按顺序实施，每项独立验证。

**Goal:** 用户先后或同时在不同页面发起任务时，任务、页面操作和结果始终属于发起该任务的连接；启动失败应有明确反馈。

**Architecture:** 保留当前 WebSocket、ExecutionChannel 和 AgentCore 架构，为任务分配增加必填的来源 socketId，取消“第一个空闲连接”选择。连接占用与 session 隔离继续由现有 Map 管理，不增加全局锁、自动跨页转交或模型重试。

**Tech Stack:** TypeScript、ws、Vitest、Playwright，复用现有日志。

**Spec:** 本文的行为契约；已有设计参见 `docs/superpowers/specs/2026-08-31-workspace-session-and-run-controls-design.md`；项目测试上下文为 `testing/TCO.md`，关联 TCON-RUN-01 和 TCON-DIAG-01。

## 1. 证据与范围

已确认：`ExecutionChannel.offer()` 遍历 connections，选首个空闲 socket；`server.ts` 却将任务归属记录为发送 run.start 的 socket。A 完成后连接保留，B 发起任务时，task.offered 会错投 A。

现有代码最小复现输出：

```json
{"runtimeReceived":["task-a","task-b"],"bookmarkReceived":[],"bookmarkCanAccept":false}
```

截图显示 B 在 page.registered 后发出 run.start，没有收到 task.offered，随后异常关闭 1006。这与启动阶段未完成一致，但上述复现未证明该 1006 的具体来源；保留为独立取证项。

“重启后第一次调用也卡住”尚未确认，必须用单连接冷启动和双连接实验区分。历史消息持久化不在本计划范围。

## 2. 行为契约

1. B 发起 run.start，只能向 B 发 task.offered，不允许投给 A；来源由服务器收到消息的 socket 决定，不信任客户端自行指定 socket。
2. 同一连接最多一个待接受或执行中的任务。来源忙、已关闭或未注册时明确失败，不能改投其他连接。
3. 不同连接可分别执行任务；A 的接受、结果、暂停、取消、断开不能改变 B。
4. 任务被接受后，taskId/sessionId/socketId/pageId 归属必须一致；非 owner 的接受和结果不得推进任务。
5. 任务完成后释放占用但保留连接；该连接可开始下一个自己的任务。
6. Agent 与 scripted 共用定向路由，脚本 runRef 的一次性语义保持；错误信息应区分无效脚本与任务无法分配。
7. 启动失败不得产生 ready，不得启动模型，不得自动重放 run.start。

## 3. Task 1：定向任务分配与双连接 RED/GREEN

**文件：** `src/server/execution-channel.ts`、`src/server/agent.ts`、`src/server/server.ts`；测试 `tests/execution-channel.test.ts`、`tests/agent.test.ts`。

**接口：**

```ts
// socketId 必填，无默认选择或 fallback。
ExecutionChannel.offer(socketId: string, sessionId: string, taskId: string, summary: string): boolean
// AgentCore 的入口新增首个必填参数，其余参数保持当前顺序。
AgentCore.offerRuntimeTask(socketId: string, sessionId: string, runOptions: RunOptions,
  channel: RuntimeTaskChannel, taskInput?: string, workspaceId?: string): RuntimeTask | null
```

`RuntimeTaskChannel` 当前通过 Pick 引用 offer，随接口统一更新；遍历全部调用点与测试 mock。server.ts 传入实际请求 socketId，AgentCore 将其传给 channel.offer。

- [ ] 写红测：注册 A；A 发起并完成 task-a；保留 A；注册 B；调用 B 的 offer。断言 A 只收到 task-a、B 只收到 task-b。
- [ ] 确認旧代码失败原因是 task-b 收件人错误，而不是测试加载失败。
- [ ] 将 offer 的遍历替换成 `connections.get(socketId)`；先检查来源存在、session 未占用、该 socket 无 pending offer/active session；失败返回 false。
- [ ] 仅向查到的连接 send；发送失败只释放该连接的资源；禁止尝试其他连接。只有发送成功后登记 offer。
- [ ] 同步 AgentCore/server 的来源传递与所有调用点。
- [ ] 用真实 ws + 注入可控模型补集成测试：A/B 注册、A 完成、B 发起；验证 B 获得 task.offered/首个 tool.request，A 不收到 B 的任何任务内容。
- [ ] 验证以下矩阵所有定向/隔离用例。

```sh
rtk npx vitest run tests/execution-channel.test.ts tests/agent.test.ts
rtk npx tsc --noEmit
rtk git diff --check
```

**完成证据：** 红测原始输出、修复后通过输出、ws 消息收件人断言。仅此项通过不能宣称 1006/冷启动问题全部解决。

## 4. Task 2：启动失败可诊断且不会无限等待

**文件：** `src/server/server.ts`、`src/web/sdk-runtime/RuntimeClient.ts`、`src/web/sdk-runtime/iife-entry.ts`；复用 `src/server/server-logger.ts`；测试 `tests/server-observability.test.ts`、`tests/runtime-client.test.ts`、`tests/e2e/runtime-injection.spec.ts`。

- [ ] 日志加入 `run.start.received`，包含 run.start 的 messageId、socketId、pageId、workspaceId、mode；不记录任务正文或凭据。
- [ ] `run.offered`、`run.accepted` 补齐相同连接归属及 taskId/sessionId；`run.offer.failed` 区分 INVALID_SCRIPT_RUN、SOURCE_UNAVAILABLE、OFFER_FAILED。
- [ ] reject() 在关闭前记录 `runtime.protocol.rejected`，包含 socketId、phase、reason。保留实际 closeCode/closeReason；不要把 1006 改写为“重启”。
- [ ] Agent 分配失败不再统一展示“无效或已使用的脚本任务”；向来源页面发送 `page.rejected` 的正确错误文案并释放该失败启动资源。
- [ ] RuntimeClient 从成功发送 run.start 到收到 task.offered 设置 10 秒启动等待期限；从发送 task.accepted 到首次 task.status 再设置 10 秒期限。这是本次新增的启动反馈期限，不是模型请求超时。
- [ ] 收到对应消息、page.rejected、断开、destroy 时清理定时器；回调检查 connection generation，旧连接定时器不能影响新任务。
- [ ] 超时终止本次启动，关闭该连接，显示“任务启动未得到服务响应，请重新开始”；由用户重试，不自动重新发送任务。仅调整启动失败反馈，不实现历史存储。
- [ ] 模拟无 task.offered、无首个 task.status、正常响应、先失败后重试、旧定时器晚到；使用 fake timers 检查边界，不用真实 10 秒 sleep。
- [ ] 浏览器检查错误提示实际可见、开始入口可重新操作、没有 ready；不能仅检查回调执行。

```sh
rtk npx vitest run tests/runtime-client.test.ts tests/server-observability.test.ts
rtk npx playwright test tests/e2e/runtime-injection.spec.ts --project=chrome
rtk npx tsc --noEmit
```

**完成证据：** 失败必须能定位在“收到启动→发出 offer→收到接受→开始运行”的具体边界；正常模型计算超过 10 秒不得误触发启动超时。

## 5. Task 3：多页面、模式组合与冷启动验收

**新增测试：** `tests/e2e/runtime-multi-page.spec.ts`。使用项目现有 createAgentServer 注入模型方式，不操作用户真实业务单据。

建立 A/B 两个 Page，共享同一个 AgentCore；A 走 runtime 页面，B 在另一 origin 的受控测试表单注入相同 IIFE，模拟书签。保留两页连接，不通过关闭 A 来规避缺陷。任务分别填写不同标记 `OWNER-A`/`OWNER-B`，断言页面字段和消息归属。

| ID | 前置/刺激 | 必须观察到的结果 | 层级 |
| --- | --- | --- | --- |
| MP-01 | A 完成且保持连接，B 开始；交换 A/B 顺序再测 | 任务只投来源；B 开始不改 A | ws + 浏览器 |
| MP-02 | A 在等待模型结果，B 开始 | B 能接受任务、获得 observe；无全局串行占用 | ws |
| MP-03 | 两连接通过屏障同时发送 run.start | 各自仅收到自己的任务，两个 session 独立 | ws |
| MP-04 | A 尚未接受 offer，B 开始 | B 正常获得自身 offer；不复用 A offer | channel + ws |
| MP-05 | A 暂停或 waiting_user，B 开始 | B 不被占用阻塞；A 的继续仍回 A | ws |
| MP-06 | A/B 已各自接受，A 关闭或取消 | B 仍能完成；A 的迟到结果不写入 B | ws |
| MP-07 | A 尝试接受 B 的 taskId 或返回 B 的结果 | 不启动/推进 B 模型及动作；归属错误可诊断 | ws |
| MP-08 | 来源未注册、已关闭、已有 pending/active | 明确失败，其他空闲页不收到任务 | channel |
| MP-09 | Agent→Agent、scripted→Agent、Agent→scripted、scripted→scripted | 四种组合都遵守来源归属；有效脚本内容正确执行一次 | ws；浏览器覆盖两个混合方向 |
| MP-10 | B 获得失败反馈后由用户重新开始 | 新连接任务正常启动；旧回调不清理新任务 | client + 浏览器 |
| COLD-01 | 启动隔离的新服务，仅连接一页，首个任务立即开始 | received/offered/accepted/observe 完整；无启动超时 | 进程 + ws |
| COLD-02 | 新服务上两页先注册，仅后注册页面发首个任务 | 首次调用不受注册顺序影响 | 进程 + ws |

冷启动独立运行 5 次，每次新进程并记录 PID/start time。双页面关键顺序 MP-01 重复 10 次，两个顺序各 5 次；失败保留所有结果，不通过重跑替换失败。次数用于探测时序缺陷，不宣称统计稳定性。

启动链使用可控模型；真实 LLM smoke 再执行 runtime→书签、书签→runtime 各一次。明确任务只填写一个带唯一标记的标题，不提交；必须观察到各自真实 generation 与页面结果。用 sessionId 关联本地模型日志和 Langfuse trace；模型自述完成不能替代页面断言。

**证据包：** 每次测试记录 caseId、连接来源、socketId/pageId、messageId、taskId/sessionId、服务 PID、关键消息序列；浏览器失败保留 Playwright trace、截图及 console。模型调用前失败允许没有 Langfuse generation，但必须有启动阶段失败日志。不得按“最新一条 trace”关联。

```sh
rtk npx playwright test tests/e2e/runtime-multi-page.spec.ts --project=chrome
rtk npm test
rtk npm run build
rtk npm run test:e2e
rtk git diff --check
```

## 6. 每项交付与最终门槛

- 每项完成后记录其独立测试输出，再执行 `rtk npm run dev` 重启本项目服务，并验证 5173 首页和 8000/health 均为 200、agentAvailable=true。仅在实施阶段执行重启；计划交付不触碰服务。
- 不修改 schema/prompt、模型参数、业务表单或历史持久化；不引入依赖，不提交或推送已有脏工作区改动。
- 所有定向路由断言必须 100% 通过，错投和跨页修改必须为 0，脚本回归通过，启动失败可见且可重试。
- 冷启动若仍失败：按 PID、phase、closeCode 和消息序列单独报告原因；不得宣布本次路由修复解决了尚未定位的 1006。
- 自校覆盖：来源必填、无 fallback、占用释放、拒绝与重试、Agent/scripted 四组合、两页不同 origin、冷启动与多连接分开、Langfuse 无记录的阶段解释。

**初始阶段交接（历史快照）：** 计划及测试设计已完成，尚未修改应用代码。该状态已被文末“2026-09-10 实施记录”取代，不能作为当前事实引用。

## 2026-09-10 实施记录（替代上面的初始阶段状态）

- 定向 offer 已实现：socketId 从 server 入口经 AgentCore 到 ExecutionChannel，来源必须已注册且空闲，无 fallback。重复 task/session offer 被拒绝。
- 启动日志已增加 received、offer failed、protocol rejected，并关联 socket、message、workspace、page；Agent 分配失败不再误报为脚本错误。
- SDK 已增加等待 task.offered 和首个 task.status 的两段 10 秒超时，收到启动状态后清除；断线、destroy 清理定时器；超时断开后输出错误，不自动重发。
- 通道/Agent 回归通过；新增真实 ws 集成验证四种 Agent/scripted 组合的完成后启动及同时启动。此层 stub 执行体，只证明路由；脚本真实执行由全量浏览器回归覆盖。
- MP-05/06/07 已补齐真实 WebSocket 集成：A 暂停后 B 独立完成且 A resume 回 A；A 取消或断开后 B 独立完成；A 用 B 的 taskId accept 被 1008 拒绝，A 的迟到 tool.result 不推进 B。`tests/server-routing.test.ts` 8 项通过。
- 新增真实浏览器启动超时 E2E：raw gateway 对首次 run.start 不响应，SDK 10 秒断开并在面板显示“任务启动未得到服务响应，请重新开始”；用户开始新任务后，第二次 run.start 获得响应并到达 ready_for_submit。用例位置：`tests/e2e/runtime-startup-timeout.spec.ts`。
- 修复新增路由集成用例的 TypeScript 可选连接变量类型告警；仅改为 definite assignment，未改运行逻辑。专项路由回归 8 项通过。
- 完整 Vitest 最终结果：446 passed / 2 skipped。构建、`tsc --noEmit`、`git diff --check` 通过。
- 完整 Playwright 最终结果：107 passed / 4 skipped。新增两页面来自不同 origin，共享 AgentCore 与 IIFE，实测页面标记不串写；两个顺序各重复 5 次，共 10 passed。
- 真实模型 smoke：两个方向 2 passed，共四次标题任务、8 次成功结构化 generation。traceId：9fb8f4f5-183d-4f1c-b6be-e3d5a347f11e、0908560d-d848-46d8-819d-81f8c535ae99、6729f5c5-69d3-4109-8fc0-f9c528d0736b、29bd24c9-d849-4a7f-93f7-4781748a7f9e。ID 来自本地模型日志，尚未另行核对远端入库。
- 隔离冷启动 5 次均收到首个 observe，PID：78193、78205、78280、78309、78394；2 次先注册另一空闲连接。启动后不返回观察结果，不调用模型，不改页面。
- 证据范围：新双页面 E2E 为受控表单 IIFE 注入，非用户 UAT 单据。MP-05/06/07 已覆盖真实 ws 核心路径，浏览器启动超时重试已覆盖；真实浏览器中完整暂停/取消/迟到结果矩阵未全部逐项声明。1006 的历史来源未确认。
