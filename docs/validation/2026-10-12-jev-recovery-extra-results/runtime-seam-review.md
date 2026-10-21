# 日常 JEV runtime 接入只读审查

审查时点：2026-10-12。产品未修改，graph transport closed 后回退文件读取。以下行号对应当前接入前 agent.ts；这是实现前接口审查，不能当接入验证通过。

## 最小接入边界

日常链路为 offerRuntimeTask（agent.ts:888）→createRun（844）→run（1207）→runWith（1245）→runLangChain（1623）。JEV仍在2268构造JevFillController，2545调用next；这与已验证的planLocalDecision/decideLocalTool是两套循环。

建议在runLangChain的mode边界分出专用JEV执行方法（也可由run的execute闭包按mode分支），复用runWith/ModelObserver生命周期、this.model、observe/request/execute、coordinator与channel；普通Agent完整保留现有ReAct路径。无需新建另一套传输、SDK或Gate。不能仅把2268构造换成另一对象后保留旧need_patch/fallback→agentPolicy分支；新合同有batch/ask_user/observe/complete/waiting_user与local dispatch决策，必须显式编排。

专用状态应绑定RunContext并在resume继承：factsVersion、单调batchVersion、当前batch/task游标、previousBatch、execution事实、pendingQuestion/已消费回答、recentResult/previousObservation、预算/统计。当前唯一JEV持久状态是旧jevState（50、864、1007），local模块并不拥有运行级编排状态。planLocalDecision:124-142要求current回调核对事实版本和页面新鲜度；decideLocalTool:92-105另外核对batchVersion。不能用捕获的snapshot冒充current；用户修改/导航/暂停期间模型迟到必须失效。

局部task satisfied只能推进游标；批次结束后取得新鲜页面并回PLAN全局核对。unsatisfied且限制满足留给JEV恢复；return_plan清当前批/局部结果并传有效reason、previousBatch、真实execution；不能因为某次unknown/reobserve/比较完成就宣告整单完成。比较结果仅作为下一轮事实，不可直接选最高score执行；必须接通evaluateScore（local-dispatch:165），生产createJevEvaluator支持PrimitiveRequest，当前AgentCore注入项窄JevEvaluator需兼容处理。resultPolicy必须显式传入已验证模型与.80/.20，不能缺省后把RESULT_POLICY_UNAVAILABLE当完成。

## 必须防止的接线错误

1. **复用普通Agent工具会改写已决定动作。** agent.ts:1698 executePageAction在1710附近根据taskNamedOption替换combobox动作目标，随后还有semanticNoProgress终止与失败次数策略。专用local action应走1619 execute→1402 request，保留SDK机械校验和可选Gate，不再经ReAct动作规范化。原普通Agent路径不改。
2. **完成终点被页面所有必填项覆盖。** 1917 finishTask和1533 ready都调用1543 stopForIncompleteRequiredFields；仅打开空必填编辑区、填部分后不保存本可完成，却会变waiting_user。runWith:1253正常return也会触发同一guard。应提供仅JEV使用的显式完成路径，由PLAN判用户终点，不能放宽普通Agent guard或依靠函数自然return假完成。
3. **resume仍绑定旧material gaps。** 949-996拒绝过期/重复回答依赖旧material.gaps与pendingAnswer；新ask_user生成local-plan:<version>:question（local-plan:240），不会自动进入旧gap验证。新状态须登记待答问题，只接受对应问题的一次有效option/free_text；cancel/skip/过期/重复不更新事实、不执行。amendment更新有效任务事实并使旧batch失效，不能写用户指令原文到value；不要同时走旧patch与新PLAN。
4. **履历不能在每次run重新置空。** resume的recovery对象在1000-1027重建，且takeover会取消未完成调用（926-940）。需继承真实已完成动作及不确定回执，人工hand-off作为独立来源事实，不伪造成AI执行。localPlanInput:100保留旧事实版本execution并标currentUserFacts；修改任务后旧动作确实发生过，不能全丢，也不能称其符合新任务。跨文档通过localPlanInput机械过滤，保留事实而不使用旧handle派发。
5. **授权恢复动作遗漏execution。** Gate-only授权在1079经request执行；host授权1093直接gateway派发，并在1112附近仅写journal。两者均发生在runLangChain:2103安装observeToolResult之前。若新history只在专用循环里捕获，这次授权动作会丢失，PLAN看不到其额外效果/未知结果。应在共同实际派发/回执边界记录事实，并覆盖两授权路径；host授权不可额外先观察导致原授权token过期（现有tests/agent.test.ts:4315）。授权回答不变成任务事实（agent.ts:982）。
6. **Gate仍引用旧版本。** 1295 gateExecution是现有正确单动作入口，1408 request统一调用。1340-1352从旧material取版本，没有local material就一直1；接入需为可选Gate提供当前有效事实/批版本，防止用户修改后证据复用，但不改Gate阈值/风控语义。重复历史还依赖lastDispatchedAtomicSignature，原设置在普通动作工具1800附近，绕过该工具后要在实际执行边界补机械记录，不能所有重试都伪报not-sent。Gate重观察会重绑动作，local history要记录真正发出的action和before，而非Gate前候选。
7. **不确定回执不能吞掉。** request:1431将ToolRequestTimeout转换uncertain，1487默认waiting_user；原JEV靠observeToolResult:2163的keepActiveOnUncertain留活。新分支需明确保留同等协议：sent-unknown先观察，保存效果已发生不重做、未发生才依据模型恢复；无回执不伪造succeeded或丢execution。授权-required、blocked、unsupported仍由共享request协调；terminal后不得再调用模型或派发。
8. **统计仍在用旧概率否决。** readableJevOutput:463-484按.8/.2把Choice标adopted/rejected，不能复用于新Dispatch判定。model-observer.ts:59/68的题名分类只识别旧goal_state/next_action，local tool/arguments/satisfied/score会落到默认分类。应按LocalDispatchMetadata.decisionStage和真实消费结果记录；Choice合法且新鲜即可采用，结果noul才有.8/.2。保留原始回答概率诊断，但不能称低概率合法Choice rejected。
9. **observer生命周期和因果关系不能丢。** run:1207-1223完成flush；planner回调2168-2198按实际HTTP次数计llmPlanCalls（含draft review/repair）；JEV包装2198记录失败和token。新循环需保存taskId/sessionId、episode/decision/request/batch/task版本；动作attempted/sent/readback分开，未知动作和延迟readback只确认一次，恢复后统计累积。挂钩清理位于2662，专用分支也要finally清理。旧metrics.jevAccepted来自2276的selection诊断，新模块不会产生该事件，不能漏计或改成“每HTTP成功都是采纳”。

## 最小覆盖集合

- 真实日常入口：通过offer/resume与真实channel的tool.request/result跑原生PLAN+JEV，不只导入函数跑fixture；打开必填空编辑区/明确不保存必须可完成，正常保存需持久化证据。
- 全局纠偏：protected-object违反回PLAN→修复执行→核对；多余编辑区清理并保留既有合法对象；outcome-only失败仍由JEV恢复。Gate开与关均可到达相同SDK执行入口。
- 协作：ask→有效答案、重复/过期/取消、amendment、pause/continue、人接管后resume、socket断线、迟到模型答复、导航后旧handle；旧事实与新有效任务分别保留。
- 授权：Gate-only/host两种一次性授权都记录真实before/action/receipt/after；授权取消不派发，页面变化不复用授权；不能授权回答当业务补充，不能漏一次执行后再保存。
- 异步：sent-unknown作用已发生/未发生、保存中observe、回执迟到、观察没变预算结束；不得把预算/异常返回变成功。v2无进展PLAN/JEV往返仍列独立风险，不能用此次接线掩盖。
- 观测：低概率合法Choice仍记录采用；constraint unsatisfied/unknown分类准确；score不会误作choice；PLAN review/repair调用、JEV模型请求、SDK派发与读回计数可从原始日志重算，Gate消耗独立。
- 隔离：普通Agent prompt、动作工具与ReAct路径、scripted流程、Gate阈值原样回归。新分支不回落agentPolicy用普通Agent代替PLAN纠偏。

现有tests/jev-agent.test.ts:314/325/340覆盖未知结果，416覆盖迟到取消，565/590/615/715覆盖统计，686覆盖resume，847/986覆盖回答。接线后需要更新到新合同而不是删除这些保证。436的全页面必填guard、448的Dispatch低置信度拒绝、290的旧批映射/最终LLM复核属于旧架构断言，不能为维持绿灯把旧策略移植回新链路。tests/agent.test.ts的普通Agent对应行为仍保留；tests/jev-common-gate.test.ts与5198授权重绑覆盖应继续执行。

本次只读审查无产品改动、无模型执行、无服务重启。行号为实现前快照，后续diff审查需对应冻结基线重定位。
