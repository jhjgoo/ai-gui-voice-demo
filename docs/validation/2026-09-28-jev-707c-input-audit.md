# JEV Dispatch 入参审计：707c5497

日期：2026-09-28。范围：指定 trace、同 session 的初始 PLAN、当前组装代码；只读调查，未修改运行代码或重启服务。

## 证据与结论

Langfuse trace：707c5497b7dc200dfe48d3a155f3dc46dd73ba9e995efc5e10bcd851b69b9025。
本地 trace：db8de754-1995-4776-a248-ae66f634a01d；session：e59935c6-abb4-4da6-bcaf-0f6e9fb5aa19。
通过 Langfuse CLI 读取 observations，HTTP 200；jev.dispatch.action 的 input 与本地记录逐对象相等。

本轮只有一次真实 JEV 调用：bocha-jev-v1，222ms，2455 input tokens，记录的 state/questions 大小 5913 bytes。不是 Typesafe 超时。
PLAN patch 在 16:09:06 开始，补两个估算金额并关闭两个 gap；16:09:09 JEV 选中“标准表单”，next_action 概率 0.2867788，candidate_feasible 概率 0.2291054，两者均低于采用门槛 0.8 / margin 0.2。未派发该动作。随后重观察，因同一材料/页面证据已低置信，被过滤，不再调用 JEV，最终 LOW_CONFIDENCE_STALLED → waiting_user。该 trace 没有 PLAN recover。

## 目标与进度问题

初始 PLAN 和 patch 都只有一个 g_expense/object_state，把表头、第一条高铁票、第二条工作餐归到“上海客户交流差旅报销单”。共有九个 fieldIntents，但没有三个独立子任务，没有明细对象的独立 objectRef、完成状态及当前任务指针。

当前提示词 src/server/jev-plan-prompts.ts:6 明确要求一个创建/保存对象只有一个 object_state goal，并禁止拆字段和保存。该约束本意是避免字段已填就误报对象已保存，但缺少父子对象/局部进度的表示，使这次 PLAN 将整张单合并；字段意图不等于可调度子目标。

代码并非完全不认进度：goalCandidates 会跳过已相等字段，intentHasReadback / nextIntent 会读取字段状态，completed 保存已完成 goal。但本次请求没有序列化 intent 的 satisfied/pending、当前子目标、已验证进度或上一步效果。dependencies 仅含当前 goal 的依赖，当前为 []，不是全部任务进度。五个表头字段当前值已与预期一致，但仍把它们的 intents/values 一并送入。它们在本轮初始 PLAN 前已存在于页面，不能声称是本轮 JEV 填完的。

## 实际入参字典

HTTP body 是 {state, questions, model}；state/questions 由 agent-core 的 JevFillController.nextMaterial 组装，model 由 jev-client 添加，SDK 提供页面观察与执行结果。

| 路径 | 本次内容 | 来源 | 用途与问题 |
|---|---|---|---|
| model | bocha-jev-v1 | 模式选择传入 evaluator | 选择供应商模型 |
| state.materialVersion | 2 | applyTaskPatch 后的材料版本 | 版本关联；主要用于宿主校验，不是业务决策证据 |
| state.goal.id | g_expense | PLAN | 引用当前目标 |
| state.goal.outcome | 创建并保存整张报销单及两条明细 | PLAN 原稿及 patch | 决策目标；本次过大，且用户“填写”被扩展成“创建并保存” |
| state.goal.objectRef | 上海客户交流差旅报销单 | PLAN | 语义对象；两条明细没有独立对象身份 |
| state.intents[] | 九项 id/meaning/valueRef | PLAN.fieldIntents | 字段语义和值的关联；没有每项进度 |
| state.values[] | 标题、法人、部门、项目、币种、两条名称、两个金额 | PLAN.values 按 goal.valueRefs 取值 | 可写入页面的备值；本次全 goal 发送，没有按剩余工作收窄 |
| values[].id / revision | v_* / 1 | PLAN，宿主验证 | 引用与失效检查；主要是控制信息 |
| values[].value / source | 553、480 / agent-estimate 等 | PLAN 生成，source 也是模型声明 | source 不是经过独立认证的事实；人民币标 user-request 与原始用户输入不符 |
| state.dependencies[] | [] | PLAN.dependsOn + 宿主 completed 集合 | 前置目标状态，不是完整子任务或完成清单 |
| state.page.title | 书签 Runtime 验收 | SDK observation.page.title | 页面定位背景 |
| state.page.surface.kind | form | 页面观察经 context 归类 | 当前交互区域类型 |
| state.page.surface.ancestors[] | n0 form，identity、parent=e0、relation 等 | SDK 父子关系经 projectJevElements 投影 | 结构背景；本次匿名 form 信息弱，未明确每个候选属于哪个区域 |
| state.page.surface.objectBinding | none | boundElements / journal | 尚未建立对象绑定；不是没有目标对象，也不是无匹配结论 |
| state.page.surface.goalFieldsOnActiveSurface[] | 五项表头 label/value | SDK 读值，按 intent 语义筛选 | 提供当前字段值，但未标记它们已满足目标 |
| state.coverage | cursor=0, shownCount=5, totalCount=5, omittedCount=0 | 候选分页器 | 候选展示覆盖，不是业务需求完成度；与 PLAN.coverage 不同 |
| state.projection | dispatch、observation-2、5元素/5候选/9值、无省略、5913bytes | 投影器统计 | 主要是日志/调试信息，当前也发送给模型 |
| questions.next_action.type | choice | 固定代码 | 请求选择一个候选 |
| questions.next_action.instructions | 选推进当前 goal 的动作，不判断完成 | 固定代码 | 任务说明；当前 goal 太大且没有当前子任务 |
| questions.next_action.criteria | c0～c4，每项为候选 JSON 字符串 | SDK 观察 + goalCandidates + describeGoalCandidate | 真实可执行候选；不是 PLAN 生成动作 |
| questions.candidate_feasible | 相同候选加 none，独立选安全适用候选 | 固定代码，未绑定 intent/value 的候选触发 | 额外适用性问题；不是 JevActionGate，但措辞混入 safely，重复同一候选表 |

候选内容：c0 页面容器；c1 标准表单；c2 复杂组件；c3 添加费用明细；c4 提交报销单。

| criteria 内字段 | 内容来源和用途 |
|---|---|
| id=eN | 当前 allElements 下标别名，用于定位；非稳定业务 ID |
| goalId | 当前 PLAN goal ID，所有候选本次相同 |
| action | 由 SDK 动作能力和备值生成，本次全部 click |
| objectIdentity / targetIdentity | action index 生成后 fingerprint，供对象/目标身份关联；哈希本身不表达业务语义 |
| label / role | SDK 标签与角色经过 semanticLabel 处理 |
| rowContext / ownerContext | SDK 行/父对象上下文；本次导航的 ownerContext 基本重复 label |
| intentId / valueRef / value / expectedValue | 字段候选绑定的意图、备值及实际选项值；本次五个 click 候选都没有 |
| currentValue / scope / expanded | SDK 当前值、control.groupId、展开状态；undefined 不进入 JSON，本次未出现 |

trace 外层 taskRevision、goalId、valueRevisions、projectionCoverage、projectionSummary、requestId、episodeId 等属于观测关联数据；不能把整个 Langfuse 节点都理解为 provider 的 body。相反 state.projection 确实进入了本次 provider 请求。

## 组装机制与影响

1. src/server/jev-fill-controller.ts:1066：无 dialog/menu/listbox 时 activeMaterialElements 返回全部元素。当前没有对象绑定，因此导航和页面容器也进入候选基础集。
2. goalCandidates（约 983）：支持 click 且不是字段就可成为通用 click 候选，并未证明它推进当前目标。
3. nextMaterial（约 1759）：相关性是字符串包含匹配；没有相关候选时回退到全候选。本次五个标签均未匹配大目标及 hints 的包含关系，简单回放为 false。该检查只复核记录中的标签/ownerContext，不冒充完整 SDK 现场重建。
4. nextMaterial:1876：发送全 goal 的 intents 和 values，缺少下一子目标及每项读回状态。
5. 两个 question 分别约 1564 / 1591 bytes；候选重复。重复问题与日志信息增加负担，但尚未用单变量真实模型对照量化它们对概率的贡献。

可确认的缺陷是目标粒度、进度投影、候选相关性与问题职责不清；不能据此断言任何一个字段单独造成低置信，不能推导降低阈值就能修复。本次 JEV 最高概率选的是导航，而不是添加明细。

## 进一步数据质量问题

用户原话只有“项目客户 A”，PLAN 写入“客户 A 交付项目”且 source=user-request；页面确有该项目，但来源应保留用户原词与页面映射关系。用户没有指定币种，PLAN 却给人民币 user-request；初始同时产生币种 gap，patch 再依页面关闭它。

本次 553/480 明确来自 PLAN patch 输出，不是 JEV 生成；这不能单独证明代码硬编码，也不能排除模型惯性或更早污染，须另作输入溯源/对照。初始金额 gap detail 涉及日期等字段，但提问只问金额，patch 关闭整 gap 并要求日期保持未填；日期是否必填需明细弹框实际证据，不能凭本轮表头观察判定。

## 下一步与验证边界

先明确任务材料应支持可独立推进的语义子目标及对象归属，Dispatch 输入表达当前子目标、相关已满足项和剩余项，而非仅改 outcome 文案。不在 SDK 按报销/提交等业务词硬编码，不把 Gate 合并到 Dispatch。

后续修复验证应从本次原始用户输入出发，保留已有表头、两条新明细、页面导航噪声；验证 PLAN 分解、备值来源和对象隔离，再验证真实 JEV 选择与 SDK 读回，尤其第一条完成后第二条不能覆盖第一条。换字段命名/对象个数作迁移反例，防止定向样例通过。

本轮仅完成证据审计与字段说明。未运行改参后的真实 JEV A/B、未修改生产提示词和执行逻辑，未宣称业务修复。项目测试上下文沿用 testing/TCO.md；本次为现有 JEV 测试分析的补充调查，不重编号里程碑。

原始证据（本地 .logs，含任务内容，不上传）：jev-707c-investigation.json、jev-707c-session.json、jev-707c-langfuse.json、jev-707c-relevance-check.json。
