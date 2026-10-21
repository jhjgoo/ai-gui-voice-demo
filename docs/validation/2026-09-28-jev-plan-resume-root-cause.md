# 2026-09-28 JEV 真实运行根因分析

取证截至北京时间 2026-09-28 10:29。结论状态：已复现关键代码缺陷，尚未修复、尚未重新验收。

## 结论

本次主要故障发生在 JEV 之前的 PLAN、用户回答恢复和失败路由，不能归因于 JEV 模型本身不稳定。今天 3 个 JEV session 合计只有 1 次真实 JEV 请求，0 次被采用；2 个失败，1 个最终由 ReAct 接管完成。没有一个满足 JEV 自主完成标准。

核心链路是：语义无效的 PLAN 没有回到 PLAN 修复；用户回答被直接当作字段值，恢复时又因任务文本格式不一致触发全量重规划；session 累计规划额度耗尽后，每轮继续尝试同一个失败入口，再交给普通 ReAct。恢复动作改变了页面，却没有让当前目标、任务材料和页面范围重新对齐。

Langfuse 并未丢失那唯一一次 JEV 请求，其 GENERATION 节点及 input/output 均存在。多数 trace 没有 JEV 节点，是因为根本没有请求 JEV。不过未调用原因、语义校验错误和预算错误的展示确实不充分。

## 取证范围与边界

- 北京时间今天 00:00 至取证时；查询 UTC 区间为 `2026-09-27T16:00:00Z` 至 `2026-09-28T16:00:00Z`，未来时段无记录。
- 本地 `.logs/model-calls.jsonl`：4 个 session、10 段 trace；恢复一次用户回答会形成新的 trace，不能把 10 段当成 10 次独立任务。
- Langfuse observations API：HTTP 200，112 个 observation、10 个根节点，与本地运行对应；返回数量小于 1000，meta 无后续游标。
- `.logs/server.log`：102 条当日日志，2 条 error 均为显式 `run.terminal`。最新记录为 10:21:41 的连接关闭。
- 当前 `/health` 返回 `agentAvailable=true`、`jevAvailable=true`。没有找到与本次失败对应的进程崩溃记录；不能把任务终止等同于后端挂掉。
- `.logs/dev-console.log` 最后修改于 9 月 23 日，其中旧的 esbuild 异常不是今天的证据。
- 本轮没有执行浏览器写操作、真实模型重跑、服务重启或生产代码修改。故障复现使用今天的模型响应和当前生产函数，不请求 provider。
- 今天 trace 的页面证据包含本地 Runtime 表单及复杂组件页；未用后台持久化查询验证业务完成。下文 `ready_for_submit` 指系统报告的结果。

## 今天全部运行

| Session（前缀） | 模式 / trace 段数 | PLAN / patch | ReAct 调用 | JEV 请求 / 采用 | 结果 |
| --- | --- | ---: | ---: | ---: | --- |
| `610afa2b` | JEV / 2 | 2 / 1 | 0 | 0 / 0 | 估值补充后材料仍阻塞，`JEV_MATERIAL_UNRESOLVED` |
| `775df823` | Agent / 3 | 0 / 0 | 10 | 不适用 | 两轮询问后 `ready_for_submit` |
| `8771993b` | JEV / 4 | 4 / 0 | 21 | 0 / 0 | PLAN 额度耗尽后由 ReAct 推进，最终 `ready_for_submit` |
| `b5c4cf4e` | JEV / 1 | 2 / 0 | 1 | 1 / 0 | PLAN_INVALID → ReAct 打开弹框 → JEV LOW_CONFIDENCE → `JEV_PROTOCOL_ERROR` |

计数由单条模型调用汇总。`agent.run.finished` 的 execution 是 session 累计值，不可跨恢复 trace 求和。`610afa2b` 中的一次 `jevActions` 是代码依据 PLAN 执行的动作，不代表 JEV provider 曾被调用。

### 全部 trace 索引

| 北京时间开始 | Session | 本地 trace | Langfuse trace | 本段结果 |
| --- | --- | --- | --- | --- |
| 09:58:04 | 610afa2b | ee974a31-f0fb-45df-86af-f7eecddbfe43 | 19b00f2f7378fb345f546d4ca51796b0ecace380a716ef85202736ef573c8faa | waiting_user |
| 09:58:14 | 610afa2b | 549689aa-7569-4691-b823-7b15d55111d7 | 08ddd304d8a1411429532311518a5dd244ba5f2896792e2485b99bcb58c38891 | failed |
| 09:58:44 | 775df823 | c9e65c40-5c92-4a9d-875b-d9bc57aae59a | 0fb22a5072ead01e2b1df74b8df40e8ea96f7a2fd0014645a5d2e839f134f36e | waiting_user |
| 09:58:54 | 775df823 | 0363df36-79cf-4c48-95f4-9f53042579eb | 8600f6a582e5d98cc836411fbbb3ea07529ffe4f51d0ecb8be611dc82e601d18 | waiting_user |
| 09:59:27 | 775df823 | 9a184d8f-fd09-424f-8b5b-47360ae64653 | bd67e2bcba387ffcf59f1b7325fa8113ee3be5964b7977b945c39a52bb39480d | ready_for_submit |
| 09:59:56 | 8771993b | 353a5097-1ab3-4dff-a9e6-e5b44b7e243c | 2f949bb9e4b423bd332a3cc65ad1468eb3506b790d94d96aab9cbff26998998b | waiting_user |
| 10:00:10 | 8771993b | 31a94fa7-06a0-46dc-82cd-834fb13a2ef2 | 82bdc67234ca145dd0fea959219952dc15d5a32e219f2588e1274f2c08a6d1e0 | waiting_user |
| 10:00:28 | 8771993b | c7e29604-bf98-4608-bc9f-09cd2c5f7ed2 | d49d3bd324511bd59602bc32325fb9d46144d8fa3d1bd7501b009a2fcd069b61 | waiting_user |
| 10:00:38 | 8771993b | fabff134-d426-4ddc-a0b5-d28c7847894b | c11a224e58a2dd3dba66679456919c0e4647bdf38dce5fa6d73888f85a91d975 | ready_for_submit，经 20 次 recover |
| 10:05:46 | b5c4cf4e | 69078d62-6198-49c1-8ea8-1e9477b1b58f | a2bb80a86ecb54055781df680100264e6d4d5737dac345471ed31ecf23eda0f8 | failed |

## 根因一：PLAN 的引用关系无效，诊断丢失，恢复交错

回放全部 8 份原始 PLAN：8 份均通过结构 schema，2 份被生产函数 `validateTaskMaterial` 拒绝。

| trace / 调用 | 实际错误 | 问题 |
| --- | --- | --- |
| 31a94fa7 / 1 | `Unknown question value reference in gap_currency` | 选项引用 `v_currency_cny`、`v_currency_usd`，但 values 不存在对应项 |
| 69078d62 / 1 | `Unknown question value reference in gap_title` | 选项引用 `v_title`，但 values 不存在该项 |

校验拒绝本身合理，放过悬空引用会污染后续填值。实现缺陷在恢复过程：

1. `jev-fill-controller.ts:546` 的诊断仅覆盖结构 schema 失败；`:571` 的语义校验抛出普通 Error。
2. `:2173` 把普通异常统一压成 `PLAN_INVALID`，丢掉具体引用错误，今天也没有 `jev.plan.invalid` 事件。
3. `agent.ts:2502` 的异常路由没有把 PLAN_INVALID 送回 PLAN 修复；它落入 `agentPolicy()`，开始页面 ReAct。
4. 在最后一条 trace 中，ReAct 打开费用弹框。下一轮才再次全量 PLAN，此时页面已变，与原任务材料修复混在一起。

所以“交由主模型”不等于“PLAN 节点修复”。当前实现只有 `MATERIAL_GAP`、`MATERIAL_VALUE_MISSING`、`MATERIAL_INTENT_MISSING` 走 `patchMaterial`；PLAN_INVALID 和 PLAN_BUDGET_EXHAUSTED 会进入普通 ReAct。

## 根因二：用户回答恢复改变了 factsVersion，触发意外全量重规划

确定性复现：

1. `agent.ts:924` 拼接原始任务与用户回答。
2. `:936` 把没有前缀的 `resumedTaskInput` 存进 `jevState.taskInput`，同时设置 `planFactsVersion=factsVersion`，本意是保留刚完成的局部 patch。
3. `:2213` 创建 controller 时却传入 `agentTaskMessage(...)`，多出 `用户任务：` 前缀，也可能附加人工接管摘要。
4. controller 构造器 `jev-fill-controller.ts:311` 按字符串不等判断新事实，增加 factsVersion。
5. `:1975` 看到 factsVersion 与 planFactsVersion 不同，重跑全量 PLAN。

回放状态从 factsVersion=2、planFactsVersion=2 变成 3、2，即使业务内容没有新增变化。这是跨层表示不一致，不是 JEV 不够聪明。

## 根因三：全 session 固定规划额度与恢复入口形成循环

`jev-fill-controller.ts:533` 规定同一 factsVersion 最多 2 次、整个 session 最多 4 次规划。用户正常多轮补充和无效 PLAN 重试共用这个额度。

`8771993b` 的实际顺序：初次 PLAN 1 次；第一次用户回答后 PLAN 无效、ReAct 一轮、重新 PLAN，累计 3 次；第二次回答后累计 4 次；第三次回答再次触发 PLAN，立即超额。

此后 20 个决策回合，每轮都先遇到相同的 `PLAN_BUDGET_EXHAUSTED`，然后调用 ReAct。由于失败发生在具体 operation 形成之前，没有 recovery context，基于 operation 的局部恢复限制不能约束这条分支。20 次是 20 次 ReAct 恢复，不是 20 次 provider 规划重试；ReAct 也确实推进了页面，不是 20 次相同页面动作。

该 trace 持续约 56.0 秒，其中 ReAct 请求耗时合计 48.105 秒；整个 session 共 21 次 recover，JEV 请求为 0。最后显示完成不能作为 JEV 有效的证据。

Langfuse 的英文 `Decision could not be applied safely` 来自 `model-observer.ts:501` 的通用 warning 文案；这里实际是本地规划次数上限，与危险动作判定、Gate 拦截或 provider 额度无关。

## 根因四：把“帮我估”当字段值，patch 又接受了没有解决缺口的变化

`task-material.ts:216` 的 `taskPatchForUserAnswer` 把任何非空自由回答直接写成 `TaskValue`，并移除对应 gap。生产函数回放确认“你帮我随便写”被写成 `answer_gap_title.value`，来源标为 user-answer。

自由回答可能是具体值、生成指令、澄清或修改；不能统一当 literal。这次 trace 中它进入了后续 PLAN 的 previousMaterial。尚无证据说明这句指令最终被输入页面，不能扩大结论。

`610afa2b` 中，PLAN 已生成 350.00 和 400.00，却又建立 generated_value 类型的“需确认估值”缺口。patch 再次返回相同金额，仅增加 revision，保留同样的缺口且 `resolvedGapIds=[]`。`applyTaskPatch` 把 revision 或重复 goal/gap 的变化算作 changedGoalIds；controller 便记录 patch 成功，但 Dispatch 仍然没有 ready goal。

随后 `agent.ts:2490` 只尝试一次 patch，下一次仍是 need_material 就调用 fail，产生 `JEV_MATERIAL_UNRESOLVED`。后面的日期 user_fact 问题也没有机会进入询问阶段。

这说明“patch 合法且有结构变化”不能作为“当前阻塞已解决”的判断标准。

## 根因五：恢复后目标与弹框未对齐，唯一一次 JEV 请求缺少导航语境

最后一条 trace 的 JEV 请求：

- goal：填写报销单法人、部门、项目；values 包含“每刻科技”“华东销售部”“项目客户 A”。
- 页面：ReAct 刚打开的费用明细弹框。
- 候选：只有 `取消`、`保存明细`；两者都被标上表头 goalId。
- state 只有通用页面标题，没有让决策器理解“当前费用弹框挡住了表头”的语境。候选有 objectIdentity，但缺乏可解释的对象与导航关系。
- `next_action` 选择保存，概率 0.99、provider confidence 0.97；独立 `candidate_feasible` 对保存仅 0.62，none 为 0.37、confidence 为 0.43，未达到采用阈值 0.8。

`goalCandidates` 对非字段 clickable 通用地加入候选（`:903`），字段候选则依赖 intent 匹配；结果能够产生“表头目标 + 弹框保存”的不协调决策包。新 PLAN 还把原先基于页面得到的“客户 A 交付项目”改写成“项目客户 A”，增加后续精确绑定失败的风险。

这里应修复候选语境与恢复对齐，而不是单纯降低 confidence 阈值。低置信只是最后暴露问题的位置。`agent.ts:2505` 当前把 LOW_CONFIDENCE 直接判为终止性协议错误，因此最后立刻结束协作。

## Langfuse：调用存在，但未调用与失败原因不清楚

真实节点：

- trace：`a2bb80a86ecb54055781df680100264e6d4d5737dac345471ed31ecf23eda0f8`
- observation：`76811b4bb58c5ebc`
- 名称：`jev.dispatch.action`
- 类型：`GENERATION`
- 模型：`jev-1.13.0`
- 开始 / 结束：北京时间 10:05:56.352 / 10:05:57.746。
- 远端 input 含 state、questions、criteria；output 含 answers、概率分布、confidence、selections 与拒绝原因。本次通过 observations API 直接读回确认。

可从 [Langfuse trace](https://langfuse-uat.maycur.com/project/cmttirxma0219jx07xra4hild/traces/a2bb80a86ecb54055781df680100264e6d4d5737dac345471ed31ecf23eda0f8) 查找该节点。

其他 JEV session 没有调用 provider；`jev.plan` 实际使用主模型 deepseek-v4-flash。不能为了“看起来有 JEV”而生成假的 generation。应在根节点增加真实 provider 调用数、实际采用数、代码绑定动作数、未调用阶段与原因，并保留 PLAN 语义错误、预算计数、恢复去向。

## 其他观察

- Agent session 对用户回答“随便”再次询问同样日期金额，直到用户明确说“帮我估”；说明生成授权的理解体验也需覆盖，但这一点应单独评估，不能为修 JEV 改写 Agent 对照组 prompt。
- Agent 最终估值为 553，较早提问中模型自行举例 553.5；今天恢复 session 中也出现 553.5。扫描当前 src 下 ts/tsx/json 没有该数字硬编码。模型自生示例可能形成锚定，是线索，不是已证明因果；不要把它宣称为固定代码常量。
- `8771993b` 有一次批次结果 partial / sent=0，下一轮继续剩余字段，最终保存；本次不能把该条等同于重复操作误拦截根因。
- 两个 ready_for_submit 均有页面执行/读回记录，但没有独立重开对象或后台持久化核验，仍不应直接当作业务正确率。

## 为什么之前测试通过，真实运行仍失败

1. `tests/jev-agent.test.ts:683` 的暂停恢复测试不传 userAnswer，覆盖不到 raw task 与 prefixed task 不一致。
2. `:345` 的 generated_value 测试使用 FakeToolCallingModel，预设 patch 正确返回 resolvedGapIds；没有覆盖“同值改 revision、缺口仍在”的真实输出。
3. controller 测试可以证明结构和路由分支，却无法单独发现 Agent resume、controller 状态与 session 累计额度之间的交互。
4. A/B benchmark 注入相同 presetMaterial 是隔离 Dispatch 变量的合理实验，但不能证明真实 PLAN、用户多轮回答和规划恢复可靠。
5. 上次最终真实模型验收明确只填 5 个表头字段、不新增费用；使用 deepseek-v4-pro。今天是 deepseek-v4-flash、缺失信息、多轮生成指令、两条费用，测试分布与模型配置均不同。尚未做同条件对比，不能断言换模型就能解决。
6. 上次报告本已标注“保持实验”，TypeSafe A 为 4/15、Bocha A 为 3/15，没有充分推广证据。单元测试数量和一个样本成功不能弥补端到端覆盖缺失。

## 可落地修复顺序与验证标准

以下是本次 RCA 的修复建议，未新增或重用旧里程碑编号，尚未实施。

| 优先级 | 修复 | 必须验证 |
| --- | --- | --- |
| P0 | 统一任务原文、展示消息与事实版本；补充回答局部更新后不因格式触发全量 PLAN | 真实 AgentCore + userAnswer 恢复；2～3 轮回答/修改；仅展示包装变化时规划次数不增加 |
| P0 | PLAN 结构/语义错误统一携带路径、引用和值缺失信息，返回 PLAN 修复；不通过页面 ReAct 处理材料协议错误 | 回放今天两份无效 PLAN；修复成功前不派发页面动作；错误原文可观测 |
| P0 | 将同版本无进展重试预算与用户新事实分开；终止同一失败入口循环，失败有明确恢复/等待状态 | 连续多轮正常补充可继续；同材料同错误不能出现 20 次 recover；不靠无限加预算通过 |
| P0 | 自由回答先由 PLAN 解释为值/生成请求/修改；patch 验证目标阻塞是否解除，而非仅 revision 变化 | “帮我估”生成字段兼容值；复现空转 patch 后明确修复或询问；不能直接写入指令文本或误报成功 |
| P1 | 恢复后先对齐目标、材料和当前页面；JEV 导航候选保留当前对象、弹框关系、返回路径等必要证据 | 表头目标遇到明细弹框能恢复上下文；不把保存当成填表头；不硬编码按钮名称与业务类型 |
| P1 | 区分 provider 返回合法但置信不足与协议损坏；允许基于新证据重新决策，无法推进再明确等待 | LOW_CONFIDENCE 不立即按协议损坏退出，也不盲目降低阈值或无变化重试 |
| P1 | 补齐根节点调用归因、PLAN 校验细节和预算/恢复去向；单次 JEV 保持一个 generation | 本地调用日志与远端 generation 一一核对；0 调用有解释；input/output 和采用结论可读 |

责任边界保持既定约定：PLAN 负责理解/备值/修材料，Dispatch 根据实时页面决策推进，SDK 只观察执行，Gate 独立；不在 SDK 加入报销、提交、付款等业务判断。普通 Agent 仍保持原 ReAct 对照路径。

验证分三层推进：

1. 先把本次可复现缺陷做成跨模块回归，覆盖非法引用、用户自由回答、连续恢复、无进展 patch、恢复后弹框语境。不能仅断言函数返回了预设结构。
2. 用真实浏览器 + 当前实际配置的 PLAN/JEV 模型，从用户自然语言开始跑完整单据，不注入 presetMaterial。至少覆盖完整输入、缺值生成、多轮修改、两个相似明细、弹框返回及异常恢复；每条独立重开对象核对。
3. Agent/JEV 相同初态、同模型配置配对并重复运行。分别统计业务正确率、JEV 自主完成率、PLAN/patch/recover 次数、延迟、每正确任务成本；依靠 ReAct 救回不得算 JEV 自主成功。只有已有推广门槛真正满足，才宣称可推广。

## 本轮复现产物

- `.logs/jev-20260928/replay.ts`：调用生产 schema/controller/material 函数，使用今天的原始响应；无 provider 请求。
- `.logs/jev-20260928/replay-results.json`：8 份 PLAN 校验、错误诊断丢失、事实版本误增、预算重复失败、生成指令被当值、无进展 patch 被接受。
- 同目录 `traces.json`、`server-today.json`、`langfuse-observations-final.json`、`langfuse-last-trace.json`：原始本地证据，仅保留工作区，不提交。
- 回放命令：`rtk npx tsx .logs/jev-20260928/replay.ts`，退出码 0。断言通过表示成功复现缺陷，不表示功能修复。

本轮新增报告和本地取证/回放材料，没有改动运行代码，也没有把诊断回放替代为真实业务验收。
