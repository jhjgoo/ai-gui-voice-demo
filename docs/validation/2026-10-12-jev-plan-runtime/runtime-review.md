# 日常 JEV runtime 独立代码审查

审查基准是本轮 `agent.ts-before.txt`、`model-observer.ts-before.txt` 与当前文件；未使用仓库全量 diff 归属旧改动。仅只读产品与测试；本报告不把假模型、单元绿灯、编译或服务重启当作真实业务验收。

## 已确认 seam

`AgentCore.runLangChain` 的 JEV 早返回进入 `runLocalJev`，调用专用 `planLocalDecision` / `decideLocalTool`。普通 Agent ReAct 不进入新循环。公共执行仍通过 `request` 的独立 Gate，并保留单次授权；没有把 Choice confidence 变成出动作阈值。新 result-check 使用既有局部结果 policy。专用 PLAN 完成不再使用全页面必填项拦截，避免给未请求字段加业务义务。

observer 新增 tool_route / tool_arguments / result_check / candidate_score 代际分类，Score只作为后续路由材料，不直接执行。记录 `pending_validation` 而非把HTTP返回直接称为已应用。SDK继续负责机械观察/执行，没有业务词规则移入SDK。

## 发现与修复复核

1. **P1，授权恢复中人工接管可能复活旧上下文；已定位并推动修复。** 原 host-authorized 分支 await 回执前未冻结 factsVersion；takeover只终止task.context，没有终止活动task.recovery；迟到回执可能将旧恢复重新赋回task.context。实现者补活动 recovery abort/转交、派发时版本、迟到所有权检查，并加入 hostAuthorization+holdReceipt+takeover+amendment 红转绿。Gate-only fresh-observe和派发await后的迟到parkRecovery也要求同等屏障；当前parkRecovery已有local终止/所有权guard，已复核代码中的所有权检查。Gate-only观察/派发两窗口的接管测试已通过；合法Gate授权后再遇SDK授权的等待恢复也单独红转绿，避免防迟到guard丢失当前有效授权。

2. **P2，人工接管摘要未进入新 PLAN，已修复复核。** resume保留context.humanHandoff，旧agentTaskMessage会传其entries为“仅作路径提示，当前观察优先”；runLocalJev仅传taskInput和local userFacts/execution。没有amendment的人工恢复还不增加factsVersion。用户主动添加合法对象/修改字段的因果信息因此丢失，效果复核可能误归因为自动执行的不良效果。当前已将非空handoff.entries作为userFacts.humanHandoff传入，标明user_manual_actions及非SDK证据，factsVersion递增且同次amend/answer不双加；空handoff不改变版本。实际新测试验证手工改变字段/新增合法对象、旧execution.currentUserFacts=false及迟到响应隔离。

3. **已修正的 wire 对齐缺口。** 主线发现recentResult漏actual action/target/name/row/requestedValue/beforeContent，observe_local丢观察marker，换batch或task成功后未重置expanded/previousObservation。当前代码已补齐，使用Gate重新绑定后的真实派发动作，避免把旧候选对象描述写入JEV材料。实现者提供5项红灯及30项绿灯；我逐处复核了实现，真实模型仍待native/day-to-day运行验收。

## 必须保留的证据边界

运行测试覆盖恢复、取消、超时、未知回执、问题回答、独立Gate、两种授权、延迟保存和Score接线；大多是FakeToolCallingModel/JEV stub，只证明接线和事件顺序。新runtime必须另取真实页面、真实PLAN、原生JEV的完整执行证据，不能挪用纯PLAN的48条提议。

本轮邻近材料审计发现候选仍有阶段表述残留、空value和完成措辞歧义，见`plan-neighbors-audit-v2.*`；这些不能由目标正确、单元通过或daily服务可用覆盖。

## 最终本地复核

独立重新运行 `npx vitest run tests/jev-local-runtime.test.ts`，35通过、0失败。已检查授权版本、活动recovery取消、park所有权屏障、二次SDK授权保留，以及humanHandoff的实际PLAN wire。当前未保留阻塞性代码发现；该结论限于本轮最小diff与本地测试，不代表远程模型业务稳定或日常runtime真实验收完成。
