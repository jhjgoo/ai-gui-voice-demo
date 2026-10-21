# 日常 JEV runtime 接入实施记录

日期：2026-10-12。范围：AgentCore 日常模式入口、局部 PLAN/Dispatch 编排、公共执行与恢复边界、ModelObserver。此记录只证明实现和 mock-contract 工程验证，不代表真实模型、HTTP/WS+Chrome SDK 或真实业务验收。

## 实际修改

- `src/server/agent.ts`：在 `runLangChain` 模式边界将 JEV 接到 `runLocalJev`。直接调用 `planLocalDecision`、`decideLocalTool`、`observeLocalPageChange`；动作经过公共 `execute → request → Gate → SDK`，不经过旧 ReAct 动作归一化。普通 Agent 原 ReAct prompt/工具/循环保留。
- `RunContext.localJevState`：局部批次及宿主版本、用户事实版本、有效问题、用户回答/修改、previousBatch、局部结果和真实 execution before/action/result/after。批后及 return_plan 都新观察后交回同一 PLAN。Choice 不增加概率否决；结果 Noul 为 0.80/0.20，并绑定实际配置模型名。
- 公共 request 记录真实执行，包括 Gate 阻止未发送的结果；收到未知回执或接管中止后保留 unknown 证据，恢复观察补齐 after。开始派发时冻结事实版本，不能把旧动作归到后来的用户修改。观察或原生模型技术失败保留进度进入 waiting_user。
- 恢复分支区分新局部状态与旧材料 patch。合法回答/修改使旧批次失效；取消/暂停和迟到模型/Gate 响应不能发送动作或显示过期授权。授权拒绝携用户拒绝事实回 PLAN。Gate 与 SDK 授权的实际执行均进入历史，未知授权回执先观察而不重放。
- 局部 PLAN 完成尊重当前用户任务终点；不再用全页面无关必填项覆盖“只填指定字段、不保存”的终点。普通 Agent 必填项检查保留。
- `src/server/model-observer.ts`：独立 `jev.plan`、`jev.tool_route`、`jev.tool_arguments`、`jev.result_check`、`jev.candidate_score` generations。保留 input/output、timing、usage；generation 本身显示等待校验，实际采用和执行分别记录事件，低 Choice 概率不被旧 readableJevOutput 标成拒绝。
- `tests/jev-local-runtime.test.ts`：新增 25 项真实 AgentCore 入口契约测试，模型与 SDK transport 为模拟边界，生产编排未被替换。其他旧 runtime 测试的协议迁移由独立测试任务处理。

未修改 PLAN/Dispatch/SDK 源码、模型阈值或服务配置；未重启服务、未提交 Git。旧材料模块仍保留，fresh daily JEV 不会进入旧材料控制器或 ReAct fallback。

## 验证与可证伪依据

1. `runtime-red.log`：新增入口测试先在原代码失败；旧 runtime 不能消费 tasks/新问题协议。
2. `runtime-observer-red.log`：新阶段未分类；另一个错误为测试漏真实暂停前置，修正夹具而非改变 resume 状态机。
3. `runtime-authorization-late-red.log`：迟到 Gate 会显示过期授权、错误问题回答可丢失授权、授权未知回执未恢复；SDK authorization 夹具初版缺协议字段，随后按实际 schema 修正。
4. `runtime-takeover-red.log`：观察技术失败终结成 failed；takeover 中已派发动作丢失执行历史。公共边界修复后同例通过。
5. `runtime-green.log`：25/25。包含任务终点、unknown receipts、ask/resume、amend/stale response、Gate on/off、Gate 与 SDK 一次授权和拒绝、迟到授权、异步观察取消、未知动作技术失败后恢复、原事实版本、两批输入/保存和 pending 保存读回、独立 candidate_score。
6. `runtime-isolation-green.log`：当时 24 项新 runtime + 普通 Agent/结构化决策/action-space/observer，共 5 文件 232 项通过。后增 candidate_score 为第25项，单文件再次通过。
7. `runtime-typecheck.log`：`tsc --noEmit` 退出0（空日志为无错误）。
8. `build-runtime.log`：`npm run build` 退出0，包含 TS/Vite/IIFE/2 项产物检查。
9. `unit-runtime-initial.log`：全量首次 1274 passed / 45 failed / 5 skipped，失败均为 `tests/jev-agent.test.ts` 的旧材料 runtime 断言。已明确交独立测试迁移任务；不把这份初次全量写成通过。

对应现有范围：JEV-R1/R2/R3/R4、TCON-JEV-04/05/08/09 的 runtime 机械及模式隔离部分。真实 HTTP/WS+SDK、原生模型自然 PLAN 语义与用户业务产物由主任务继续验证；本文件不勾选完整验收任务，不覆盖之前真实失败。

## 实施后审查增量：wire 与授权恢复窗口

对照冻结模块 `loop.ts` 发现日常 runtime 的 recentResult 缺操作描述，且切换任务仍带前一任务 before 观察。已补实际 action type、target name/row、requestedValue、beforeContent；证据在公共 request 使用 Gate 重绑定后的最终动作构造。observe_local 保留“新观察、无页面修改”的回执；新 batch 与任务 satisfied 后将 expanded=false、previousObservation=当前观察。

新增实际 request wire、Gate 重绑定、next_task/new_batch 前事实断言。独立审查另发现 SDK 授权直连 gateway 分支漏冻结事实版本、takeover 未取消活动 recovery，已在派发前冻结版本，并取消活动恢复的 gateway/signal；迟到授权回执不能转交旧 context 或复活旧任务。hostAuthorization+holdReceipt+takeover+amendment 用例验证旧事实版本1、新任务文本保留、显式迟到成功回执拒收。

`runtime-wire-alignment-red.log` 为5项预期失败；`runtime-wire-alignment-green.log` 为30/30通过。`runtime-wire-isolation-green.log` 为包含普通 Agent 的5文件238项通过。`runtime-typecheck.log` 为最新TypeScript检查。该增量仅修改 agent.ts 与新runtime测试，冻结 PLAN/Dispatch/SDK 未改；仍未重启服务或提交。

## 第二轮独立审查修复

- Gate-only授权在fresh观察中/已派发等待回执中被接管，再amendment恢复：两窗口的迟到工作均不覆盖新context；`runtime-late-approval-green.log` 32项通过。
- Gate批准后SDK仍要求单次授权属于有效的新waiting_user状态；不能被取消屏障当作过期丢弃。`runtime-sdk-second-approval-red.log` 先复现pendingAuthorization丢失，guard改为仅abort/owner过期no-op，并避免对已等待用户的协调器重复finishResume；对应green为33项通过。普通Agent不受此分支影响。
- 非空humanHandoff.entries作为独立userFacts.humanHandoff传入PLAN，注明source=user_manual_actions、非SDK执行证明与非页面文本指令；一次恢复有amendment/answer/handoff只推进一个factsVersion，空handoff不造版本。`runtime-handoff-red.log`复现字段丢失，green为35项通过。wire测试含手工修改字段、合法新增对象、fresh snapshot、旧execution.currentUserFacts=false以及迟到旧result_check不得动作。
- 最新 `runtime-reviewed-isolation.log`：5文件243项通过（新runtime35项+普通Agent/结构化决策/action-space/observer）；`runtime-typecheck.log`无错误。

最新全量（独立测试迁移完成后的共享工作区）：`unit-runtime-reviewed.log` 为63文件通过、1文件跳过，1329 passed / 5 skipped；`build-runtime-reviewed.log` 为npm run build通过，包含2项产物检查。此为本轮真实执行记录，旧45项失败日志仍保留。对应源码指纹见 `runtime-source-hashes.txt`。
