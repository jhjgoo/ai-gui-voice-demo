# JEV trace 2d46eece：任务停顿与后端退出调查

调查时间：2026-09-23 20:34–20:51（北京时间）。Trace ID：`2d46eece3fdfc3a8eff88627691467727f877d5c42feeb8530f288939230663e`。

## 已证实

- Langfuse 根 span 在 20:30:40.875 开始、20:30:44.856 结束，输出为 `outcome=waiting_user`，没有异常状态。执行统计为 `llmPlanCalls=2`、`jevCalls=0`、`jevActions=0`。因此该次任务没有进入 JEV Dispatch，也没有在 trace 内显示 Agent 异常。
- 初始 `jev.plan` 生成了阻塞报销单目标的 `gap_title` 和阻塞费用明细目标的 `gap_amounts`。`plan.patch` 给 `gap_title` 增加了问题和快捷选项，并移除了 `gap_amounts`；随后的控制器在没有可推进目标时按材料缺口发起 `ask_user`，与根 span 的 `waiting_user` 一致。标题快捷项是原任务中的“上海客户交流差旅报销”，因此标题缺口至少存在过度提问；明细金额、日期仍未由用户提供。
- 调查时前端 5173 端口正常，后端 8000 端口无监听。原 `npm run dev` 的后端 `node --watch` 监控进程仍在，但它的实际服务子进程已退出。触碰 `src/server/server.ts` 后，监控进程重新拉起子进程，8000 健康检查恢复为 `agentAvailable=true`、`jevAvailable=true`。
- 现有 `.logs/server.log` 仅记录到该 session 的首个页面观察结果（20:30:40.894）；没有记录后端子进程退出码、信号或异常堆栈。系统日志中在 20:30:44–20:34:00 未发现内核因内存压力杀死 `node` 的记录，DiagnosticReports 中也未找到 Node 崩溃报告。

## 因果判断与限制

PLAN 材料缺口直接解释了任务为何停在 `waiting_user`，且说明“JEV 模式没有实际调用 JEV”是本次可观察事实。后端服务进程确实另行退出，但现有证据不能证明由这次任务触发；不能把 `waiting_user` 当作进程崩溃原因。退出原因仍未闭合。

为保留下次故障的原始标准输出和错误输出，已重新用 `npm run dev >> .logs/dev-console.log 2>&1` 启动开发服务。恢复后 `/health` 与 `/runtime` 均可访问。再次出现 8000 端口掉线时，先读取该文件中子进程退出前后的堆栈和 `node --watch` 状态，再判断是否需要代码修复；不要仅凭当前 trace 修改退出路径。

## 20:55 再次发生后的补充结论

第二次故障的原始控制台日志已捕获明确堆栈：`user.answer` 进入 `AgentCore.resumeRuntimeTask`，`taskPatchForUserAnswer` 将回答对应的 `gap_title` 标记为已解决；`applyTaskPatch` 删除 coverage 行里的该 gap ID，却没有把原 gap 关联的目标 ID 转入该行。原计划的“报销标题文本” coverage 只引用这个 gap，于是 `validateTaskMaterial` 抛出 `Uncovered requirement: 报销标题文本`。WebSocket 回调对 `resumeRuntimeTask(...).finally(...)` 没有 rejection handler，未处理的 Promise 拒绝使 Node 23 服务子进程退出，`node --watch` 留在 `Failed running` 状态，8000 端口因此消失。这是第二次故障的直接原因；第一次退出没有原始堆栈，仍不能形式上证明是同一异常。

修复分两层：解决 gap 时，把它关联的 goal ID 纳入原 coverage 行，保持材料不变量；运行与恢复的异步失败统一落到当前任务的 `failed` 状态、清理会话，并记录堆栈，不再向进程顶层泄漏。两条回归先按故障复现为红，再修复为绿；Agent/JEV 相关测试 300 个通过，`tsc --noEmit` 与构建通过。开发服务热重载后 `/health` 与 `/runtime` 均可访问。真实业务页面的后续填单效果尚未在本轮复测。
