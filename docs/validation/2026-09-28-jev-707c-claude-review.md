# JEV 参数决策价值表独立审查（Claude Code）

日期：2026-09-28。审查对象：[决策价值审查](./2026-09-28-jev-707c-decision-value-review.md)，承接 [入参审计](./2026-09-28-jev-707c-input-audit.md)。方法：test-privateer 的 checking-solutions（对症链质检）+ prompt-eval（决策契约审查）。本轮只审查，不修改生产代码与原审计文档，不重启，不做页面操作，不调用付费模型。

## 审查范围与证据

- 主审文档逐行核对；代码核对 `src/server/jev-fill-controller.ts`（全文）、`jev-context.ts`、`jev-plan-prompts.ts`、`task-material.ts`、`jev-client.ts`（接口形状）。
- Trace 核对：`.logs/jev-707c-investigation.json`、`jev-707c-session.json`、`jev-707c-langfuse.json`、`jev-relevance-check.json`，trace 707c5497b7dc200dfe48d3a155f3dc46dd73ba9e995efc5e10bcd851b69b9025。
- 独立复算确认的事实：state 与两份文档逐字段一致（materialVersion=2、9 intents、9 values、dependencies=[]、5 候选、coverage 0/5/5/0、projection 5913 bytes）；两题压缩 JSON 分别 1564 / 1591 bytes，与审计"约 1564/1591"精确一致；next_action 选 c1（标准表单）p=0.2868、candidate_feasible 同选 c1 p=0.2291，均低于 0.8/0.2 门槛；随后 LOW_CONFIDENCE → 重观察被 lowConfidence 证据过滤 → LOW_CONFIDENCE_STALLED → waiting_user，无第二次 provider 调用；Langfuse latency 0.222s；relevance-check 5/5 不匹配。初始 PLAN 单一 g_expense（object_state，7 值 7 意图），用户原话"项目客户 A"被改写为"客户 A 交付项目"（source=user-request），币种人民币标 user-request 而用户未指定，patch 依"都帮我随便预估一下"生成 553/480（agent-estimate）——均与审计一致。
- 边界：本审查全部为代码与 trace 的静态核对，不是模型效果实测；对模型行为的推断均标注为静态推断。

## Findings（按严重程度排序）

### F1（高）candidate_feasible 的机制分析不完整，处置建议遗漏其四项现行控制流职责

- 位置：主审"候选与问题"表 candidate_feasible.instructions / criteria / none 三行（文档 61–63 行）。
- 直接证据（代码，均已在 trace 侧面印证）：
  - `jev-fill-controller.ts:1813-1818`：`requiresCandidateFeasibility` 为 false 时（全部候选唯一 intent 绑定），**任何问题都不携带 none 选项**——拒选通道是条件存在的，不是常设能力；
  - `jev-fill-controller.ts:1947-1951`（A 形）与 `1926-1931`（B 形）：candidate_feasible 返回 none 且 omittedCount>0 时推进游标翻页——它是**分页触发器**；
  - `jev-fill-controller.ts:1963`：`applicableChoice !== choice` 直接抛 LOW_CONFIDENCE——它是**交叉校验**；
  - `jev-fill-controller.ts:1954-1962`：next_action 低置信但 candidate_feasible 同选且概率 ≥0.5 时**放行该选择**——它实际参与验收门槛，等效于在 0.8/0.2 之外开辟了一条 0.5 救援路径。本 trace 中救援未触发（0.2291 < 0.5），但机制存在。
- 断开的连接：主审称其为"第二遍近似选动作"并建议"重新定义拒选/适用性职责……决策结构明确后消除重复候选描述"，未提及删除或重构该题会同时移走：唯一拒选入口（next_action 无 none）、翻页触发、交叉校验、0.5 救援。删除后验收语义实际收紧，LOW_CONFIDENCE 停机可能增多；这与"Gate 和 Dispatch 独立"的架构约束相关——现状是 candidate_feasible 已部分承担 Gate 职责（救援放行），主审主张"不把它当独立 Gate"时未指出这一点。
- 建议修改表述：在三行中补齐"该题现行承担：条件性唯一拒选通道、none→游标推进、与 next_action 交叉校验、≥0.5 同选救援放行"；处置建议改为"重构前必须先迁移拒选与翻页触发，并决定救援语义去留（保留则显式化为宿主规则，移除则预期拒选率上升）"。
- 必要验证反例：(a) 构造 next_action 概率落在 0.5–0.8 且 candidate_feasible 同选 ≥0.5 的场景——现行放行、删题后拒绝，行为差异可直接观测；(b) 候选数 >250 且首页全不相关的分页场景——验证 none→翻页路径迁移后仍可达。

### F2（高）验证设计只能证明"不劣化与边界未破坏"，不足以证明"改进"

- 位置：主审"必要验证，尚未执行"（文档 87–89 行）。
- 直接证据：验证设计 = 固定基线单变量消融 + 反例集（表头已填、一个明细已完成、同名不同对象、无适用候选、当前值被用户修改）+ 重复采样。反例集全部是边界/失败向场景，**没有一条当前已能成功走通的场景作回归臂**；也没有各臂预期方向、采样量与通过判据。而本 trace 本身是失败案例，且其失败主导因素（目标粒度过大、5 个候选 0 个通过相关性包含匹配、候选集混入页面容器与导航链接——审计"组装机制"1–3 条）不在"移出统计/版本元数据"消融臂的作用点上。
- 断开的连接：在该设计下，若元数据移出臂执行后本 trace 仍 LOW_CONFIDENCE（静态预期如此），无法区分"字段无决策价值"与"改动无效"；只有"目标与进度"臂可能翻转本 trace。没有成功基线，也无法排除"改动让原本成功的场景退化"。
- 建议修改表述：验证目标从"证明改进"改为分层表述——元数据移出臂的合格标准是"成功基线不退化 + 反例不破坏"；只有目标/进度臂允许声称翻转失败案例；每臂预登记预期方向与采样次数；判定以实际动作与下游读回为准，同时记录概率分布作诊断信号（不作为合格判据）。
- 必要验证反例：(a) 当前能成功的单字段/单对象任务作回归臂；(b) F1 的分页场景；(c) 第一条明细完成后第二条不覆盖第一条（审计已有，建议并入本表显式列出）。

### F3（中）goalFieldsOnActiveSurface 行遗漏该投影自身的匹配松散性与对象归属缺失

- 位置：主审"页面事实"表 goalFieldsOnActiveSurface 行（文档 38 行）。
- 直接证据：`jev-fill-controller.ts:1887-1889` 的筛选是 `semanticContains(intent.meaning, semanticLabel(element))` 双向包含。静态复算：fi_item1 的 meaning"第一条费用明细的费用类型/项目"去标点后包含"项目"，会命中表头"项目"字段——与 fi_project（meaning="项目"）命中同一元素；投影条目只有 label/value，无对象/区域标识。本 trace 五项恰好与预期值相等，"表头五项已满足"的结论成立，但机制上同名跨对象字段无法区分是哪个意图、哪个对象的满足。
- 断开的连接：主审核心问题之一是"删除或改写是否丢失对象/值/区域关联"，但该行只讨论了"整组丢掉 vs 重做跨数组比较"，未指出此投影**现在就已经**丢失对象关联，且包含匹配会把明细意图映射到表头同名字段。"读回确认后投影为相关已满足项"的建议若不加对象归属，会把误匹配固化为错误的"已满足"信号（模型后果未实测，属静态推断）。
- 建议修改表述：该行补一条："投影条目须携带所属对象/区域引用，且满足判定按 intent→对象绑定核对，不能靠双向标签包含"；验证反例：表头与明细弹框各有一个"项目"（或两行各有一个"金额"）时，检查投影是否把明细意图的满足错标到表头条目。

### F4（低）dependencies 行的论证可升级为结构性结论

- 位置：主审"任务上下文"表 dependencies 行（文档 24 行）。
- 直接证据：`task-material.ts:142-144`（readyTaskGoals 要求 dependsOn 全 completed 才可选入）+ `jev-fill-controller.ts:1510、1882`。对被派发的 goal，请求内 dependencies 恒为全 completed 列表，不只是"本次为空"。
- 影响：结论（留宿主）不变，但论据从单 trace 事实升级为结构不变量，表述更稳。

### F5（低）ancestors 投影字段枚举不全（control/rowContext）

- 位置：主审"页面事实"表 ancestors 各行（文档 33–36 行）。
- 直接证据：`jev-context.ts:95-104` 的 describe 还输出 `control`（去掉 label/value 后的剩余字段）与 `rowContext`；本 trace 中均为 undefined 被 JSON 省略，故表中未列。
- 影响：未来节点带这些字段时按表现行规则会漏评估；建议在表中补注"ancestors 另含 control 元数据与 rowContext，本次为空"。

### F6（低）criteria 键改名建议未提示键名是绝对下标编码且被答案解析依赖

- 位置：主审"候选与问题"表 criteria 键行（文档 44 行）。
- 直接证据：`jev-fill-controller.ts:1791`（`c${cursor + index}`）、`1933` 与 `1966`（`Number(choice.slice(1))` 直接作 `evidenceCandidates` 绝对下标，A/B 两形各一处）。
- 影响：换任意短 ID 必须同步改两处解析与游标编码，否则作用点错位；属实施提醒，不改变"保留短候选 ID"的结论。

## 同意且无需改动的结论（经独立核对）

以下均与代码/trace 一致，维持原判：

1. goal.outcome / goal.objectRef 必须保留且需语义子目标化；不能预写正确按钮、不能全删目标（trace：outcome 整单长目标）。
2. intents[].meaning 是关键证据；状态应由可验证读回提供（宿主已有 intentHasReadback/nextIntent 但未序列化，判断正确）。
3. intents[].valueRef + values[].id 的关系关键，"展开为对象+字段+值或短引用二选一"成立。
4. values[].revision、materialVersion、coverage.*、projection.*、model 移出模型输入、留宿主——逐一核对均为纯宿主用途（绑定失效校验、版本、分页、统计、路由），无隐藏模型效用。
5. values[].source 的处置（留备值审计、冲突交 PLAN）与"Dispatch 无内容生成/授权权限"的架构事实一致（`dispatchMaterialCandidate` 不让模型生成内容）。
6. 候选 label 必须保留、role 保留语义角色不写业务黑名单、ownerContext 只保留增量信息——trace 中 c0/c1/c2 ownerContext 与 label 逐字重复、c3/c4 缺失，核实无误。
7. 候选 id=eN 不能孤立删除（trace 中 n0.parent="e0" 引用该别名，核实无误）；ancestors[].identity / targetIdentity 长哈希留宿主、需要时短别名。
8. objectIdentity 的评价（可分组但无目标语义）与 trace 分组（c0/c1/c2 同组、c3/c4 同组）一致。
9. next_action.type=choice、问题名为协议字段须保留。
10. 单条 bocha trace 不外推 Typesafe/全部任务；"删除字段 ≠ 实测正确率提升"的边界声明成立，本审查同样未做任何模型实测。
11. 架构约束全部满足：建议未引入业务关键词硬编码（relevance 过滤为通用包含匹配）、未合并 Gate 与 Dispatch、SDK 仍只观察执行、改动面限于 JEV/PLAN（jev-plan-prompts.ts 自述 JEV-only，不触及普通 ReAct 提示词）。
12. "真正缺少的决策依据"清单（当前子目标、对象身份、已满足/剩余项、最近动作结果、区域与候选关系）与代码中"宿主已知但未投影"的信息集合吻合。

## 未验证事项

- 全部"决策价值"判断（含本审查的同意项）都是语义契约静态判断，未做任何消融或模型实测；bocha-jev-v1 对各字段的实际注意力/概率响应未知。
- F1 中 0.5 救援路径、F3 中误匹配的实际模型后果均未实测，仅为代码路径推断。
- 未审查 provider 侧（博查）日志与 Langfuse 之外的记录；未核对 SDK 现场重建（与审计同边界）。
- 主审对 candidate_feasible "原意"的归因（避免强制乱选）无法从代码验证，属意图推测。

## 路线状态

路径：项目（现有 JEV 测试分析的补充调查，不重编号里程碑）｜产物：本文件｜用例设计：未授权｜产品执行：未授权（本轮仅审查）｜下一动作：由用户决定是否按 F1–F3 修订主审表述并设计含成功基线的消融实验。
