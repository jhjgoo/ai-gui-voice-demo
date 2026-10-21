# JEV 决策输入实施设计与验收合同

2026-09-29搜索链路：修复editable combobox输入候选、query/选择读回、同值选项SDK提前跳过和收起后重展开；37浏览器、1055单元（5跳过）及构建通过。真实两变体各3次仅2/6完整，其余为1次PLAN虚构page_evidence gap与3次input/click概率分散；原阈值不变，全部任务状态保持。[报告与全部原始结果](../../../docs/validation/2026-09-29-jev-editable-search/REPORT.md)。

2026-09-29完整场景查漏：现有18项SDK冒烟全部通过，但debug真实PLAN/JEV/SDK仅5/15完整；原补值成功未触发真实gap回答，测试修正后独立3/3通过（真实问题ID→resume→fill_plan_patch）。已定位PLAN终点/虚构缺口、搜索input候选缺失、主动修改被gap校验拒绝等断点。产品src本轮未改；参数仍7/9、对象5/8、恢复0/10，完整矩阵保持开放。[证据](../../../docs/validation/2026-09-29-jev-matrix-audit/REPORT.md)，[覆盖差集](../../../docs/validation/2026-09-29-jev-matrix-audit/COVERAGE.md)。

2026-09-29菜单时序与列表读回闭环：固定输入48调用正确支持9/24→24/24，完成证据36调用6/18→18/18，反例均拒绝；真实菜单最终6/6、双对象3/3正常完成，均每次1 PLAN且无recover/fallback。首版SDK名称回归已修正，所有失败保留。1055单测（5跳过）、115浏览器及构建通过；参数2.4局部出口关闭，3.x与恢复完整验收继续开放。[证据](../../../docs/validation/2026-09-29-jev-transition-list-readback/REPORT.md)。

2026-09-29多form入口修复：移除预算内多form数量前置拒绝，保留祖先/对象/阈值；真实链旧0/3，新9/9。coverage字段说明对照21/24→23/24结构有效；最终多form9/9，PLAN修复6/9→1/9，残留失败保留。最终菜单1/6；1047单测（5跳过）、29浏览器、构建通过。未通过完整矩阵/新留出/R6，不提前关闭任务。[证据](../../../docs/validation/2026-09-29-jev-multiform-plan-contract/REPORT.md)。

2026-09-29按用户授权完成PLAN→材料/patch→Dispatch→SDK局部约束链：专用提示词/约束合同、同名候选保留、命令标签、约束修订局部失效和当前结果核对。最终真实PLAN/Typesafe/SDK初始9/9、范围修改3/3，含1次初始PLAN格式修复；1046单测（5跳过）、27浏览器、构建通过。全部开发失败保留；完整矩阵/新留出/业务推广未通过，普通Agent/SDK/Gate/阈值不变。[证据](../../../docs/validation/2026-09-29-jev-plan-chain/REPORT.md)。

2026-09-29用户已确认按[范围审查](../../../docs/validation/2026-09-29-jev-plan-scope-review/REPORT.md)纠偏：参数优化覆盖专用PLAN→材料/patch→Dispatch→SDK读回。下方“材料扩展待确认”等执行记录仅是历史状态，不再是当前阻塞；普通Agent ReAct、SDK业务中立、独立Gate和采纳阈值保持不变。

> 2026-09-28实施进度：[交付、实测失败和证据边界](../../../docs/validation/2026-09-28-jev-decision-input-implementation/REPORT.md)。下面的源码核对与“未执行”描述是本轮实施前基线；当前任务勾选以tasks为准，完整业务验收尚未通过。

## Context and evidence

面向自然语言输入、缺值后补充、途中修改和多对象表单。目标是减少填错、漏填、返工、等待及每正确任务成本，而不是提高 confidence 或缩短 JSON 本身。原[参数价值方案](../../../docs/superpowers/specs/2026-09-28-jev-parameter-business-value-optimization.md)第4节的八项价值链继续有效；707c 是一次博查样本，不足以解释所有 provider 的低置信。

2026-09-28 核对基线：HEAD `45e81e49f541c5ede9d9dece43adc36d1bb48516`，工作区包含未提交实现，不能仅用 HEAD 重现。现有 `JevFillController.nextMaterial` 已从 ready goals 选择当前 goal，并发送其 outcome/objectRef/intents/values；**不能再把“代码完全没有子目标”当已证实根因**。仍需检查真实 PLAN 是否生成过粗目标，以及 goal 内信息、对象证据和候选题意是否支持本次选择。

本轮是源码、历史记录核对和方案细化，未运行新模型/浏览器验收。恢复包的实际进度见[恢复设计](../jev-recovery-acceptance/design.md#progress-review)，对象读回缺口见[对象设计](../jev-object-progress-evidence/design.md#progress-review)。

## Goals and boundaries

- PLAN 负责理解、对象目标、备值、gap/依赖和局部 patch；新增内容回同一 PLAN，不让 JEV 生成文本。
- Dispatch 依据当前目标与现场事实选择真实可执行候选、读回后推进；完成状态不混入动作选项。集合均不适用时仍能拒选/扩展观察。
- 普通 Agent 保留原 ReAct 和提示词；scripted 不接 JEV PLAN；独立 Gate 不并入 Dispatch 的题意、阶段或风险词过滤。
- SDK 只提供通用观察、结构归属、执行和读回。对象语义匹配留 AgentCore。不要新增智能 SDK、全局任务引擎、问题路由模型或全套实验平台。
- 不同时调 confidence、超时、候选预算和 prompt 来“证明”参数收益；不恢复全会话固定 PLAN 限次，不删合法重复动作。

## Implementation decision

本轮从“先比较所有因素再决定开发”收敛为**确定的实现候选＋实现后的正确性/效果验收**。下面是开发决定，不是已证明的收益；不需要先完成60快照、多provider消融或A/B/C选型才能动代码。

| 本轮固定交付 | 明确做法 | 任务 |
| --- | --- | --- |
| 共同对象读回 | 同文件内部三态：satisfied/unsatisfied/unknown；已知归属且有效读回才satisfied。所有完成消费者使用同一判断，未知可观察 | 对象包2.1/2.2 |
| 请求和管理信息分离 | 从wire state移除materialVersion、goal.id、values[].revision、projection；保留关联用的intent/value ID。版本、预算、计数、新鲜度和页游标继续留宿主 | 本包2.1 |
| 当前目标的事实包 | 保留当前goal.outcome/objectRef、显式intents及其引用值；不删当前对象用于区分的其他goal.valueRefs。保留现有page结构和coverage计数，本轮不做激进按动作类型裁剪 | 本包2.2 |
| 可信进度 | 给每个当前intent投影status及已确认归属的currentValue；不复制全局completed目标列表。采用对象包的同一三态判断 | 本包2.2 |
| 最近执行结果 | 最多取现有goalDispatches中当前goal的一条，投影动作/目标/预期值/实际status/effect；匹配document与值版本，旧用户事实失效后省略。未知回包保持unknown，不推断成功 | 本包2.2 |
| 执行消费者与观测 | 保留已有cN绝对映射和分页；旧题型/采纳冻结为对照，同向请求变更按后文授权验证；追踪真实evaluate输入、generation及最终派发/读回 | 本包2.3 |
| 验收与回退 | 完整任务先验证结果，再评价效率；未通过不推广。对照与消融用于定位退化/证明收益，不是所有编码的前置关卡 | 本包3.1/3.2与恢复包 |

**本轮不做：** 新短引用编码（已有cN先复用）、进一步压缩page/coverage、改confidence/超时、未经同向请求对照验证就切换当前A/B配置、开发C或新实验平台。需要这些变化时沿下方原假设表补证，再更新本change，不悄悄扩范围。C沿原定义为“区域检索＋局部A/B”，不是“能力→目标”两跳。

投影的新增字段形态固定为：`progress: [{ intentId, status: 'satisfied' | 'unsatisfied' | 'unknown', currentValue?: string }]`、`recentAction?: { actionType?: string, target: string, expectedValue?: string, resultStatus: string, effect?: string }`。字段名称是待实现合同；status直接来自共同读回，currentValue仅在对象与字段归属明确时存在；resultStatus缺失用unknown。字段未应用时可以unsatisfied，不能因执行回包success写satisfied。

复用current goal的全部明确值引用作为首版相关值边界；依赖状态与其他目标的事实仍由宿主调度。**首版暂保留现有dependencies/page/coverage的语义内容**，避免未建立关联证明就删掉区分线索。参数更短和更快属于待测结果；读回正确、真实wire不携带指定管理字段、版本/分页不失效是确定的工程验收。

## Dynamic entry semantics follow-up

2026-09-29下一项2.4证据假设：最新菜单原始SDK观察证明“新建记录”在点击展开后才出现，但wire只给recentAction的expanded=true与当前候选，未给前后可见性变化。先用原始同document前后instanceId核对，试验向recentAction加入刚出现控件的名称/role（仅事实，不宣称所有新控件属于点击来源或都应执行）；保留当前完整目标、备值、约束、候选和题意。对最新6份菜单请求及无关新入口反例交错比较，保持采纳条件；只有持续改善且拒选不退化才考虑复用goalDispatches存储有界前后证据。未证明前不改生产数据结构，不把观测先后冒充归属或因果。不接受原始观察无法还原的“出现”断言。

该固定输入48次对照为baseline9/24、候选24/24；6份菜单各3次均支持，2类无关动作各3次仍拒绝。进入最小实现：在已有goalDispatches保留派发前完整观察的instanceId集合（缺稳定身份则不生成变化摘要）；成功回执后，下一次同document新观察中，取当前候选及其祖先里此前未观察的实例，投影label/role到recentAction.newlyObservedAfterAction。名称来自当前观察，不保存历史页面文本或向wire发送实例ID。这是动作前后观察差异，不证明因果/归属，也不许可强制执行；使用现有拒选及预算。沿用recentAction的goal/value/document修订检查，failed/未知/未观察效果不提供该成功动作摘要；无新节点不加字段。不新增观察请求或全局历史，不改SDK或普通Agent流程。测试需覆盖真实新增、仅handle变化、缺instanceId、失败回执、目标修订/换document及无关新控件，并验证实际AgentCore调用链不会把变化摘要丢掉。

2026-09-29本地候选与未验收边界见[题意/状态及契约证据](../../../docs/validation/2026-09-29-jev-criteria-and-contract/REPORT.md)。`recentAction`在当前目标身份可定位且SDK实际状态已知时增加`observedState?: { expanded?: boolean; checked?: boolean; selected?: boolean }`，此时用实际谓词替代笼统`satisfied`；其他effect与resultStatus保留原意，不投影预期状态为事实。该变化属于已批准的证据呈现，不改变完成/采纳规则。真实菜单仍失败，不推广。

2026-09-28用户批准将动态入口题意/证据呈现纳入下一步，保持阈值不变；这条授权取代上文及2.3中“题意完全不变”的原限制，仅扩展到任务2.4。既有工程任务的完成事实不重置；3.1/3.2仍待完整验收。

失败依据是上一轮真实双对象创建：页面只有新增入口，next_action选择该按钮，candidate_feasible却倾向none，随后LOW_CONFIDENCE_STALLED。两题都应判断当前可支持的下一步，不能一题允许推进、另一题暗含一步完成目标或混入Gate风险判定。是否确由题义造成必须用相同state/候选/provider的对照回答。

实施顺序：冻结两次失败wire；先比较仅修改问题指令的候选（明确可揭示所需控件或部分推进，不等于完成），检查无关按钮拒选、正常填写、必要保存、部分观察/缺值边界。若指令已足够，不新增stage路由或SDK字段；若需要证据，只从已观察的结构/状态及已有绑定派生，不编造按钮将出现的内容。保持choice题、none、cN、概率0.8/差值0.2及既有一致性采纳不变；不强制接受唯一候选。

采用出口：真实provider对照覆盖失败和反例；单位/消费者测试保留拒选分页、题间分歧、过期答案；从自然语言经真实PLAN/JEV/SDK重复完成动态入口与邻近任务，并核对独立对象/保存oracle。只提高首个按钮采纳不足以关闭2.4；不要求凭本局部检查关闭十二类/R6。未有效或产生误采纳时保留失败并撤回相应题意变化。

2026-09-29后续2.4执行：当前完整菜单基线仍0/6（Typesafe、A、Gate Off）。先固定4份当前入口/菜单请求及5份已见正反邻例，交错比较原state、仅移除未绑定当前候选的字段意图/进度、仅移除surface的kind/objectBinding/goalFieldsOnActiveSurface声明，保留祖先和备值。每臂每例3次，拒选/采纳阈值不变；此为固定输入开发消融，不是盲测或完整任务验收。仅有实际收益且无错误采纳的因素才进入后续最小实现及真实浏览器验证。原始目录`.logs/jev-menu-chain-20260929/`；[实际结果](../../../docs/validation/2026-09-29-jev-menu-parameter-audit/REPORT.md)为17/27→19/27且邻例退化，两候选均未采用。

2.4正常任务fixture的可观测性前置：SDK smoke已证明菜单保存后仅更新window.fixtureState，最终页面只剩入口按钮，记录内容不可读回。正常保存例需把实际保存对象投影为可见只读记录，保持独立window状态oracle；这属于修正测试依据，不是修改生产完成规则。新增浏览器反例确认保存前不可见、保存后SDK读到同一值，两种menuitem实现均覆盖。旧fixture及0/6记录保留，不混做同版本比较。

2.4与恢复2.2的下一项上游假设：在既有材料字段内，让outcome只表述用户请求的变更及结果，objectRef保留对象区分，具体目标值仍完整放在values/fieldIntents，限制仍在constraints，避免outcome重复全部字段内容而掩盖当前操作意图。先做语义等价的固定输入对照（仅改outcome，不裁候选/值/约束/对象定位），包含入口、无关入口、填写与保存邻例；若无收益即停止，不改生产提示词。若有收益，再由专用PLAN真实生成材料，核验值、对象、终点和限制无损，并沿真实SDK验证。此项不是预写操作序列、拆散同对象字段或新增阶段路由；手工改述只能验证假设，不能作为产品能力或PLAN验收。沿用现有2.4/恢复2.2身份与阈值，原始产物保存在`.logs/jev-goal-factor-20260929/`。

该outcome消融54次结果为baseline18/27、候选15/27：菜单仍失败，正常输入由3/3退为0/3。停止该方向，不修改生产PLAN提示词。

2.4入口覆盖修复：此前真实双form任务在PLAN/JEV调用前被buildJevContext的多form计数拒绝，预算内候选和祖先本已完整构造。复用现有整页上下文，移除仅因多个可操作form而退出的分支，让专用PLAN/Dispatch看到全部候选及各自父链；不选择第一个form、不合并对象身份、不放宽语义绑定或阈值。唯一活动dialog/展开控件的优先级、超预算分区、过期selectedRoot和多dialog拒绝保持原合同。单位反例验证双form同名字段及归属同时保留；真实SDK与真实PLAN/JEV用相反对象范围和另一对象预填同值验证不串写、不额外保存。该修复只能关闭这项入口缺口，不能替代菜单2.4或完整矩阵验收。

## Current goal constraint contract

专用PLAN负责理解和产出有效约束；复用TaskGoal增加`constraints?: { text: string; source: string }[]`，单项长度和数量沿现有材料边界。新PLAN总是显式给出数组，无约束为[]；旧材料缺省兼容。source为短来源标签，不复制用户整段话；只放会改变本目标合法动作/终点的用户条件，不放风险判定、操作脚本、其他对象数据或业务默认值。

现有goal patch替换约束数组，显式[]撤销，未提供字段保留原数组（兼容旧patch）；不能因改金额而意外删除范围限制。无需改变request这一历史任务摘要。约束变化进入已有changedGoalIds和语义修复指纹，清理该目标旧完成/绑定/选择证据及依赖，不清其他对象事实；迟到答案仍按材料身份拒绝。

Dispatch只投影当前goal.constraints。有约束时bound/唯一intent路径不直接跳过语义判断，而是使用现有JEV动作题；A的candidate_feasible必须可拒绝违反约束的唯一候选，B沿其not_applicable出口。题意明确符合当前约束才可选，不把这些条件变成独立Gate。有约束且机械读回已满足时，标完成前单独询问JEV读回是否属于目标对象且满足适用于当前结果的范围/状态条件；该题不与动作选择混合，不是Gate。提交当前目标、匹配结果所属局部对象的状态和祖先证据，不只保留与目标值相等的字段；本题不重审历史动作或授权；否定继续定位/选择，低置信按现有观察恢复，技术失败保持分类，await后拒绝旧材料/观察答案。无约束维持原直接填写和读回路径，不增加无价值调用。不在SDK解析业务词或硬编码“保存”等语义。

同名字段有多个合法匹配时保留备值与候选对应关系，交现有JEV问题消歧并允许拒绝，不能在唯一匹配预筛中全部删光。歧义候选即使过滤已填值后仅剩一个，也保留requiresJev，不走唯一intent快路。点击命令保留自身可访问名称，行/对象上下文单独提供，不覆盖命令语义。

生产提示词只修改专用PLAN common/patch及相关工具描述，兼顾对象数据与定位、真实缺口/授权、独立子目标和用户终点；每项调整从原失败与邻例验证，不加入票据/金额答案。提示词、schema、投影/执行分别冻结，再验证组合；没有约束承载及消费者时，提示词文字不能单独验收。

验证使用原用户需求作为oracle，先机制红绿，再真实PLANinitial/patch语义对照，再真实JEV/SDK任务。新输入在候选冻结后取用；旧留出保留作回归。普通Agent的prompt及ReAct不参与本改动，Gate和阈值不变。可回退prompt实验，不丢失已接受材料的约束。

## Research to hypothesis

2026-09-28动态入口对照的当前工程候选：保留原题意与采纳规则，将候选JSON从两题重复criteria移到共享`state.candidates`，criteria只引用对应候选。真实回放中激进的“打开必要控件”题意曾误接受无关创建入口，故未采用；共享事实候选虽改善入口，上一轮3次完整任务仍全部失败（2次正确创建后未结束，1次入口低置信），不能关闭2.4。完成判定问题沿[对象包补充](../jev-object-progress-evidence/design.md#saved-summary-readback-follow-up)修复，再验证组合。原始实验位于`.logs/jev-entry-semantics-20260928/`；各层结果须另附版本化报告。

以下依据来自已归档源码调研，未在本轮重新验证上游，也没有独立复现上游速度。

| 依据 | 借鉴点与适用假设 | 本项目验证，及不照搬的部分 |
| --- | --- | --- |
| [参数比较](../../../docs/research/2026-09-28-jev-open-source-parameter-comparison.md)：jev-ultrafast 的 full goal、短元素、近期动作/page_changed、外部 type_text | 当前状态与实际动作后果能减少重复无效选择 | “近期效果”单因素实验；上游也用完整 goal，不能由其推导必须拆树；不复制其 DONE/BLOCKED 混合选项或固定历史条数 |
| 同文：jev-browser 的 caller goal/values、当前值、near context、last_change | 目标值、当前值和区分路径一起支持实体选择 | 值呈现与对象目标分别实验；不将其分组阈值视为通用参数，不独立选 target/value 后随意拼接 |
| [19项目综述](../../../docs/research/2026-09-24-jev-browser19-review.md)：共享短表、外部 planner、绑定 text slots | 去重可以减负，但引用必须可逆、内容生成独立 | 短引用对照验证关系/分页/过期；不复制硬 top-K、不把唯一剩余候选当正确 |
| 同文：多问题批处理与封闭选项 | 独立问题可共用事实，不能假定同一次请求的题目依次执行 | 旧A/B保留为对照；新请求保持同方向，跨阶段必须顺序请求；若增加顺序问题必须实际分调用并计入总开销；不将其称为既有C |
| [707c决策价值审查](../../../docs/validation/2026-09-28-jev-707c-decision-value-review.md)及[逃逸分析](../../../docs/validation/2026-09-28-jev-development-test-escape-analysis.md) | 单题通过、结构通过不能代表完成用户任务 | 先验证独立 oracle，真实 PLAN 起跑，保留所有失败、实际 JEV 采用和用户终点 |

## Existing seams and proposed changes

| 层次/文件 | 现有机制 | 本包最小改动与禁止越界 |
| --- | --- | --- |
| `src/server/jev-fill-controller.ts` / `nextMaterial` | 当前 goal、绑定、候选、A/B 题目、分页及一致性采纳 | 集中整理请求投影与宿主映射；保持本文件内构造，确需复用测试时才提取纯函数，不新建框架；共同对象读回由相邻包修 |
| 同文件 / `noteActionResult`, `goalDispatches`, `choose` | 结果/status/effect、provider 调用/诊断 | 从实际结果取相关事实；保留调用前后与最终采纳的关联，不把 completed HTTP 当动作成功 |
| `src/server/task-material.ts`、`page-action-index.ts`、`workspace-journal.ts` | material 引用/版本、页面身份/归属、对象绑定 | 复用已有类型与查询；没有证据不补造关系；不新增业务词匹配补丁 |
| `src/server/jev-context.ts` | 元素和页面结构投影 | 优先复用。若改共享投影，明确 Agent 受影响面并增同 SDK 的 ReAct 对照 |
| `scripts/benchmark-jev-browser.ts`、`tests/benchmark/jev-autonomy-metrics.ts` | 真实浏览器 runner、arm/comparison/dispatch-shape、指标 | 先复用现有完整任务与指标验证本轮实现；消融需要时再加最小基准变体，不为开工先造回放平台。当前只有A/B，C未实现 |
| `src/server/model-observer.ts`、`agent.ts` | generation 与诊断关联/展示 | 复用既有记录，补决策输入版本和最终采纳原因；管理/实验字段留宿主元数据，不回灌模型 |

### Request construction contract

输入是同一次观察的 TaskMaterial、当前目标、PageActionIndex/对象绑定、相关读回/动作结果、分页游标。输出有两部分：**发给 JEV 的事实与封闭问题**，以及**仅供宿主验证执行的映射**。二者必须绑定同一 material/document/observation 身份；模型的短引用不承担安全或新鲜度校验。

| 信息 | 当前来源/形态 | 发给 JEV 的必要性与目标形态 | 留宿主及验证 |
| --- | --- | --- | --- |
| 当前目标 | ready goal 的 id/outcome/objectRef | 保留本次子目标、对象区分条件和用户终点；不能只剩泛化“填写表单”。若 PLAN 仍给单一大目标，另做 PLAN 粒度对照，不归因于传输 | 原 task、完整 goals、依赖图、版本留宿主；局部化不能漏需求 |
| field intents/values | TaskMaterial 的显式 valueRef 和已备内容 | 待填字段、目标值及其对应关系必需；已完成其他对象的无关值可省。日期/金额若用于区分对象则保留，不按动作类型一刀切 | 完整值和来源校验保留；授权估值由 PLAN，不能捏造默认数 |
| 当前值/进度 | 页面值、intentBindings、读回 | 展示同一目标的目标值/当前值/可信已满足或未知；未知不能伪装为空或已完成。字段满足不等于用户要求的对象保存完成 | `jev-object-progress-evidence` 先修共同读回，再做有/无进度消融；完整证据身份不发送 |
| 对象/表面关系 | PageActionIndex、journal、ancestors、optionFor/owner | 保留足以区别同名项的父路径、当前控件/弹框归属。关系不明扩大到相关表面，不永久删掉候选 | 长 identity、document/revision、目标映射仅宿主；裁剪后唯一不证明语义绑定 |
| 近期结果 | `noteActionResult` / `goalDispatches` / journal | 当前 nextMaterial 请求缺少明确的近期派发效果摘要。候选方案仅发送同对象/字段、仍解释当前页面的最近动作、目标值、实际 effect/status 和变化；尝试≠成功 | 全部历史留宿主；跨对象无关/用户修改前失效记录省略；不能照抄上游最近10条 |
| 依赖 | dependencies 的 id/status | 若已由宿主完成就绪筛选且不改变本题合法动作，省去裸依赖 ID；仍影响下一动作的前置条件保留语义事实 | 完整就绪判断保留，实验不改调度器 |
| title / ancestors / goalFieldsOnActiveSurface | 当前页面投影 | 对定位/歧义有用则保留；字段和值共享引用去重时不丢父子、同名和当前值 | 用重排、嵌套、重复标签变形检验，不凭字符长短删内容 |
| materialVersion / projection统计 | 当前 request.state 及 inputBytes 固定点计算 | 纯版本号、大小/预算统计对选目标通常无用，先单独移出，不与语义改动捆绑 | 新鲜度、预算、记录仍执行；统计基于实际 wire request，移出不等于删除预算校验 |
| coverage / cursor | 当前 shown/total/omitted/cursor | 模型仅需知道当前集合是否部分覆盖及可观察扩展的事实；不得暗示未展示就是不存在。具体简化另有对照 | cursor/页映射保留宿主；none 后继续既有分页/观察，后页正确项必须可达 |
| candidate refs / questions | `cN` 与执行候选、A/B | 短引用指向同页冻结候选的完整语义描述；选项仅真实候选/拒选。题目不夹带 Gate 风险判定 | 一一映射 operation/target/value/owner；拒绝不存在/过期/不兼容答案，不按新数组重排重新解释 |

“相关”首先使用显式 goal/valueRef、对象绑定、选项所属控件、活动表面和实际动作目标的关系。仅有弱线索时保留较宽事实并观察，不能新增票据/法人词表，也不能为了节省字节删掉使两个候选可区分的信息。投影函数不作新的业务规划。

### Decision consumption and recovery

1. 冻结观察→准备真实候选/可逆映射→构造本次请求。现场元素是数据，不能把网页指令提升为系统指令。
2. `choose` 接收并校验协议。每次 HTTP 对应一个 generation，记录答案及 confidence；此时只表示 provider 完成。
3. 消费者校验题目齐全、引用/动作类型、观察新鲜度、既有一致性与采纳条件，才能转换为 SDK 指令。保留独立 Gate 原路径，不把 Dispatch 的 feasible 叫授权。
4. 当前集合拒选且尚有未展示候选，继续分页/补观察；不能解析成 complete。新鲜候选仍无法决策时按既有局部恢复/等待处理，不盲发。
5. SDK 读回更新目标证据；缺备值/语义材料交 PLAN patch，技术服务错误由技术恢复处理，未知效果先对账。输入优化不改变这些责任。

A 当前包含 next_action 及条件存在的 candidate_feasible（含 none），同次答案有一致性采纳和特定低置信救济分支；B 包含 operation_capability 及按固定能力询问的 target_*。**此为旧基线冻结规则；2026-09-29用户已确认下文“同向请求”变更，对照明确记录消费者差异，不再把旧一致性逻辑作为新题型的禁止条件。** C保持原方案“区域检索＋局部A/B”，仅预算/覆盖证据证明必要时另行细化，本轮不实现。不能假装并行题目知道前题答案。完成判定与动作决策仍分离，不增加“每轮先答 complete 才能行动”的全局屏障。

## Follow-up hypotheses and implementation dependencies

下表保留原研究假设及后续归因方法，**不是本轮逐项做完才能开发的清单**。确定实现以上节为准，效果仍需验证；若出现退化或要宣称某因素收益，再执行对应消融。对照须共用候选可达性、观察、采纳、provider与恢复，只有声明变量不同；不新增JEV-R/S编号。

| 单因素 | 对照 | 业务主张和主要 oracle | 采用/撤回条件 |
| --- | --- | --- | --- |
| 管理信息移出 | 现请求 vs 仅移管理字段 | 相同语义选择/拒选，wire 字节下降 | 关系、新鲜度、分页不变且正确性不退化；无实际开销收益则不夸大 |
| 关系等价短引用 | 前者冻结 vs 共享短表 | 错行/后页/同名项仍选对实际对象 | 不可逆映射或合法候选丢失即撤回 |
| 近期结果 | 同快照不含 vs 含相关实际 effect | 减少无效重试，允许合法重试/输入被拒后的恢复 | 错把尝试当完成或拦正常重试即撤回 |
| 相关值呈现 | 同目标全部值 vs 有关系依据的局部值 | 减少干扰且对象区分不丢失 | 关系未知时覆盖不能降低；报告误填和观察次数 |
| 对象目标 | 完整任务叙述 vs 当前对象目标，页面/值相同 | 减少跨对象选择与遗漏 | 单独核对 PLAN 的子目标覆盖；若改 PLAN，另列实验，不能混进纯传参收益 |
| 显式可信进度 | 两臂同用修正读回，无进度 vs 有进度 | 减少重填/假完成且推进未完成目标 | 依赖对象包2.2；不能用旧错误读回作为无进度对照 |
| A/B，条件式C | 同事实、同候选及合法答案集合 | 正确采用覆盖/误采纳、总请求数/成本 | 多合法答案均判对；低置信减少但错采纳增加不采用；C须计区域检索与局部决策的全部开销 |

执行顺序：本包1.1/1.2保留基线与独立oracle→对象包2.1/2.2修共同读回（可同时完成本包2.1管理分离，但同文件顺序编辑）→本包2.2事实投影→2.3消费者/观测→3.1完整任务→3.2交付结论。60快照扩充和A/B/C择优不阻塞这些编码；主线先完成恢复包1.3材料约束合同与2.2的对应PLAN产出改动，再接本包2.5约束消费与对象包2.3局部失效；随后验证真实PLAN/JEV/SDK完整任务。PLAN语义整体留出与完整矩阵仍分别验收，局部编码不等待全部矩阵。三个包修改共同函数时顺序落地，每次冻结，不能用不同读回机制做参数收益对照。

## Validation

### Dataset and metrics

需要开展参数归因实验时，沿用60快照起点（20开发/40留出，任务模板和会话隔离）、每配置交错3次；这是后续效果评估数据，不是动手修工程缺陷的门槛。保存原始请求、响应、候选全集/映射、实际可接受动作集合与拒选依据；存在多合法下一步时不可用唯一历史轨迹作答案。开发样本至少触发错对象、同名不同路径、尾部正确项、陈旧句柄、合法重复、输入未应用、全候选不适用和正常直接执行。见任务1.2。Typesafe/Bocha 分报，模型版本/配置相同才配对，不将一个 provider 的 confidence 当另一个的校准值。

- **动作正确率：** 正确动作/全部决策机会；另报正确拒选与错误拒选，机会集合由独立 oracle 定义。
- **采纳准确率：** 正确采用/全部采用；**正确采用覆盖：** 正确采用/确有合法可执行动作的机会。零采用不是高准确率，记无定义并保留分母。
- **完整任务：** 全尝试成功率、错对象/假完成/重复副作用/授权越界/等待/用户返工；确定性成功、JEV自主成功、执行性ReAct接管分列。PLAN局部patch不是ReAct接管。
- **效率：** 仅在双方正确的配对任务比较时延，同时公开被排除配对及总体覆盖；每正确任务成本=全部尝试总成本/正确任务数，包含PLAN、patch、Dispatch、Gate、失败重试。零成功不计算低成本，价格缺失标未知。
- **诊断：** wire字节、token/usage、每次题目数、confidence分布、请求数、观察次数、none/冲突/缺答/技术错误。它们解释结果，不替代用户结果。

预先冻结选择规则：严重错写/假完成/权限越界任一新增即停止扩大并排因；其余看配对差异及不确定性，不能只挑均值或最后成功。60×3是探索规模而非统计保证；证据不足则保留实验，不能默认通过。成本按实际 provider 计价来源和缺失范围记录。

### Browser coverage and evidence reuse

来源：[原 Dispatch 方案 8.1](../../../docs/superpowers/specs/2026-09-24-jev-evidence-dispatch-options.md)、[参数价值方案第 7 节](../../../docs/superpowers/specs/2026-09-28-jev-parameter-business-value-optimization.md)。以下序号仅为表内索引，保留原 JEV-R/TCON 编号。

| 原十二类 | 可复用的八类恢复任务 | 复用须证明的覆盖或补测差集 |
| --- | --- | --- |
| 1. 普通文本表单 | 完整填写两对象 | 稳定输入、对象字段和值逐项独立读回 |
| 2. 原生下拉 | 完整填写两对象（有相应控件时） | 明确使用 native select；动态搜索测试不替代原生下拉 |
| 3. 自定义搜索下拉 | 动态搜索与层级选择 | 候选延迟、同名歧义以及 committed entity ID/路径，而非搜索文本 |
| 4. 多层菜单/尾部新菜单 | 动态搜索与层级选择（有菜单分支时） | 多级展开、尾部正确项、新建入口均须实际触发；仅选实体不算覆盖 |
| 5. portal/嵌套弹窗 | 目标与弹框错位 | portal 归属与嵌套表面分别有实际轨迹，不能只测普通 modal |
| 6. 同名多对象与行重排 | 对象重挂载与相似对象 | 重排后身份、值、数量和目标要求的保存状态，不只比较标签 |
| 7. 级联日期/字段 | 无显式对应 | 补前项改变后项选项/值的完整任务；新观察后不得使用旧候选 |
| 8. 缺事实后补充 | 多轮缺值补充 | 真实 user.answer/resume，局部修订及其余目标可推进 |
| 9. 授权估值 | 授权生成值 | 授权范围、格式、来源独立检查，页面写入与合法备值一致，无固定金额答案 |
| 10. 用户中途修改 | 修改已备/已填值 | 已满足进度相关失效、未修改对象保留，无旧 patch 覆盖 |
| 11. 异步读回与输入被拒绝 | 仅恢复矩阵不能保证覆盖 | 补延迟读回和输入被页面拒绝后可继续的正常任务；故障等待案例不能充作完成 |
| 12. 大页面/折叠/虚拟列表扩展 | 无显式对应 | 补正确候选位于初始投影之外、需折叠展开/滚动或分页后才可观察的路径；证明没有永久剪掉 |

每类至少 3 次，以冻结 Agent、冻结旧 JEV、入选新 JEV 做同初态/用户补充脚本/截止预算的比较，轮换执行顺序；共享 SDK 变化时增加新 SDK 下原 ReAct 对照，分离基础设施收益。主比较 Gate 关闭，再在各组同配置开启时核验用户路径与总成本。服务故障、空响应、暂停恢复、全候选不适用另列故障组，不掺入正常速度分布；恢复矩阵的暂停与回答竞态仍需保留。

只有源码/构建、prompt/schema、provider/model、Gate、场景初态、用户脚本、观察机制和 oracle 均相容且有可定位原始 run 时才能复用；一次任务可覆盖多类，但须列出每类实际触发证据及其重复次数。同一 run 在成本/成功率总分母仅计一次。缺类或某对照缺失就补跑差集，不复制全部八类，不以单决策快照冒充完整任务。当前本表仅定义映射条件，尚无本版本的通过证据。

### Matrix execution follow-up

2026-09-29参数3.1开始前先核对fixture实际交互和oracle。现有目录不是十二类完整覆盖：原生select大候选不等于分页/滚动，普通modal不等于portal/嵌套；授权动作不等于授权估值。先补已有场景smokeProbe，复用runner并给probe增加既有SDK原语select（不改产品协议），以真实页面字段/对象/副作用验证夹具可运行。probe定位同时匹配当前动作能力，不能按同名label误选不支持input/select的标签节点。dry-run只证明SDK/fixture，不证明PLAN、用户回答或授权。

随后冻结当前源码，debug场景先各1次真实PLAN/JEV诊断（故障分开标记）；此轮是查漏，不计正式三次对照验收。保留每次失败及实际触发、对象、终点、请求记录；先修断点再跑完整重复与Agent/旧JEV/新JEV比较。缺失的授权估值、嵌套portal、多层/尾部动态入口、输入拒绝恢复、折叠/虚拟扩展及协作竞态保留差集，逐项补充，不能用目录名字宣称覆盖。当前恢复2.2模型语义仍开放，不把所有失败笼统归于JEV。 本轮诊断还发现补值fixture在初始observe即触发marker，答案进入首次PLAN而非真实gap回答；改用runner已有userAnswers，由真实askUser问题ID进入resume/PLAN patch；runner将协议允许缺省的purpose视为input，授权仍须显式action_authorization，保留页面marker但不提前注入。途中修改的人工task-amendment问题ID被当前材料gap校验拒绝，作为产品输入通道缺口单列，不能把发出无效答案计为已验证修改。

### Adoption and completion boundaries

编码任务1～2按各自行为断言完成，可以先于实验结论关闭；任务3.1仍只有在十二类覆盖和比较证据逐项对账后完成，等待不是任务完成。实现候选是否推广仍需正确性与效果证据，退化时回退相关输入变化；不强选A/B/C赢家。按[原方案6.3](../../../docs/superpowers/specs/2026-09-28-jev-parameter-business-value-optimization.md)，正确性不得低于Agent，完整信息任务LLM调用中位数下降50%、动态任务耗时和每正确任务成本下降20%是待验证推广目标，不是运行限次器。R6业务出口独立执行。

## Execution artifacts, rollout and rollback

沿用唯一[测试入口](../../../testing/TCO.md)，不另建测试编号。实施时在 `docs/validation/` 本包同名日期目录保存 manifest、逐因素结果与 coverage/结论，至少关联 requirement/scenario→原TCON→任务→run→oracle→采用/撤回。当前尚无这些新实验的执行证据；路径规划不是产物存在声明。

manifest 必含 HEAD+dirty diff/文件hash、SDK bundle、prompt/schema、provider实际model、Gate、采纳逻辑、投影变体、候选/观察、场景初态、用户补充脚本、seed、时间和费用口径。原始业务内容按既有隐私约定留受控位置，报告去敏；密钥绝不进入产物。

实现直接接入JEV controller现有路径，在开发/验收版本生效；不只做benchmark空壳，也不新增产品模式或配置平台。生产推广要经过3.1/3.2，尚未验收的实现不得据此宣布可用。组合回归发现退化时撤回相关输入改动，保留读回根因修复和原始失败；无需为可按提交/工作区补丁回退的变化新增常驻开关。普通Agent提示词逐字hash核对，实际SDK版本另验，不以重启证明行为正确。

## 2026-09-29执行证据更新

[PLAN角色与菜单报告](../../../docs/validation/2026-09-29-jev-plan-role-and-menu/REPORT.md)记录本轮最小实现及未解决项。角色候选仅作本地验证，第二因素的绑定说明无收益而未采用；菜单命令候选过滤已修复，可执行性题低置信度仍独立存在。旧通过线与任务范围不变，不以结构有效替代语义正确，不以当前fixture的冲突期望固化产品约束。普通Agent/SDK/Gate及采纳门槛不变。


## Editable search follow-up

2026-09-29矩阵的async-search失败已定位到goalCandidates：role=combobox无条件进入点击分支并continue，丢弃SDK已提供的input能力。沿3.1修复共同候选生成：只读/不可输入的选择器沿原点击路径；可输入选择器保留备值input与可用展开动作，仍由现有选择机制决定，不按供应商/法人等名称写分支。PLAN错误page_evidence gap另归恢复2.2，分别冻结验证，不将两种失败混称低置信。

输入搜索文本只证明query生效，不证明实体已选择。复用当前intentBinding记录待确认选择，保留于普通展开动作，只有关联选项选择及新观察确认后才恢复完成读回；材料修订/失效沿既有binding清理。SDK保持通用，不能读取fixture隐藏业务ID用于生产决策。测试独立读取实体ID，覆盖延迟候选、同值未选择、只读选择器与原普通输入；机制测试可控制PLAN/JEV以隔离候选缺失，真实验收必须自然语言→真实PLAN/JEV→SDK。

真实SDK红测进一步定位：同值选项click携带owner.value相等的expectedEffect，会被PageRuntime.alreadySatisfied合法判为not-sent。Dispatch生成同值选项动作时不能以该同值作为足够后置条件；省去这项SDK可提前满足的断言，保留controller新观察读回与实际选择验证。不得关闭SDK共同alreadySatisfied机制。

补充读回反例：选项click返回失败或页面仍保留未选择列表时，不能在派发时清除selectionPending。复用owned_option_value读回，仅成功回执及新观察的控件收起/关联选项selected证据确认后清除；同值文本本身不证明选择已被页面接受。

独立审查补充：有效pending绑定的同值查询仍允许重新展开已收起控件，不能因current==value同时删去输入与展开导致死路。自由输入型combobox没有可选项时的语义完成仍需PLAN/Dispatch合同验证，本轮选择型局部成功不能外推其覆盖。


## Candidate effect evidence follow-up

2026-09-29真实搜索3次停于input/click概率分散；两候选都携带准备值，但wire未说明click仅展开、input写入值的动作合同差异。先固定失败与成功请求，对比补充不含句柄的expectedEffect事实：kind/key/equals，来自实际候选动作合同，非模型预测或已观测效果。不改变候选、问题、阈值、状态字段或PLAN。包含原始readonly/无关按钮邻例并保留所有拒绝。仅在效果与反例成立后接入describeGoalCandidate，再真实任务复验；候选预期不等于执行完成。

### Direct progress wording follow-up (2026-09-29)

Gap/effect实验中input与同一editable combobox的click均保留且出现概率分散；显式expectedEffect没有提高采纳（两臂12/21），不接入该字段。沿既有2.4授权，下一实验仅澄清两道动作题选择“当前最直接推进”的同一动作：可直接应用备值时，与仅聚焦/展开相同控件区分；相关值尚不能应用时仍允许必要入口。保留所有候选、none、独立题型和原阈值/margin/一致性条件，不由代码预选input。固定旧失败请求及只读选择器、无关入口反例交错三次；如果有效再补打开选项/按钮才能进入字段等邻例及自然语言真实任务。先保存实验prompt和全部原始结果，未验证不改生产题意。

Direct wording执行决定：固定请求第一组13/21→21/21；第二组（必要菜单、查询后重展开/选项、只读、无关入口）两臂20/21，唯一弃权为同一重展开输入p=.79，未新增误采纳。将该共同句作为A模式两道动作题的本地候选接入，真实自然语言搜索/菜单/对象闭环后决定保留；B题型与全部采纳条件不动。该实验只改善首步区分，不宣称解决重展开或PLAN终点错误。

输入事实复核：asyncSearchHtml仅oninput加载结果，初始click只聚焦；因此该固定例的有效推进oracle为input，不能把click称为已经证明有效的备选。现有describeGoalCandidate给click combobox与input同样的value/valueRef，容易把“目标所需值”与“此动作实际写入值”混淆。下一隔离对照只把非取值click的value从动作描述中移除（goal.values仍保留全部备值，valueRef/intent关系保留，真实option click仍保留选择值），不裁候选、不改题型/采纳。先验证这种更准确的参数语义是否改善，不把此前expectedEffect中推断的展开效果当已观测事实。异步提出的逐候选二分类仍待确认，尚未实施。

Click-value对照结果：12例×3轮，原输入33/36正确支持、候选36/36，均无误采纳；新增失败搜索由0/3至3/3，其他邻例不退化。局部接入describeGoalCandidate的投影修正：非option且无expectedValue的click省略value，保留valueRef和state.values；只改变wire描述，不改变内部动作/读回合同、候选全集或采纳。加入实际请求断言并跑自然语言搜索回归；样本改善不等于矩阵验收。

## 同向请求：2026-09-29用户确认的边界

用户明确每次JEV判断的信息方向一致，不能混合“是否完成”和“填哪个字段”。这个约束以一次provider请求为单位，不是只拆question名称；同批可有多个独立问题，但必须同类且不依赖该批其他答案。Gate风险/授权独立，不能进入Dispatch请求。普通Agent ReAct及其提示词保持。

原两道多选一动作题同时做排序与适用判断，合法候选会分摊概率。先做以下同向原型对照，不以未验证设计直接宣布替代：

1. **可执行性请求**：当前子目标/对象/约束、相关备值与进度、现场完整候选及必要结构/近期效果。对每个候选分别问当前是否与目标相关且得到现场证据支持，每题yes/no；不比较哪个更好、不判断目标完成、不做风险授权。批内题目完全独立。保留所有候选及原分页可达性。
2. **下一动作请求**：仅在多个候选独立通过后发出，选择下一步最直接推进的一个动作；该请求不再询问是否可执行/是否完成。唯一候选已通过JEV语义判定时可直接派发，不再加一次单选题。保留所有排除/未知候选的原始结果，不把后续排序投影等同前置启发式剪枝。
3. **完成请求**：SDK执行和新观察之后，沿现有目标读回路径按需单独判断是否达到该子目标；没有动作选择题，不增加每步必做完成题的全局屏障。PLAN备值/修订和Gate继续走自己的路径。

旧A为固定版本基线。新可执行性yes/no维持p>=0.8和margin>=0.2，不拿provider confidence替代既有合同；排序维持原已证明适用动作的p>=0.5救济下限，不能降低。多个合法动作任一均可通过oracle，不强求唯一脚本顺序。若各题高置信no则当前页拒选/继续后页；没有yes且存在低置信则是未知而非no/complete，保留现有取证路径。缺题/错ID/重复或不合法概率属于协议问题，不补默认yes。两阶段之间重验材料、观察、取消和候选映射；过期答案不能派发。

验证必须记录每阶段实际input/output、候选全集→通过集合→选定候选、阈值及总请求数/token/时延。首轮同一事实固定对照包括旧失败、只读入口、匹配选项、无关按钮拒选、多个独立合法字段；随后消费者缺答/冲突/陈旧/分页和真实PLAN→JEV→SDK分别验证。正确性或误采纳退化不采用；请求拆分成本也需计入，不能只比较最后一问耗时。

本节授权替代前文“禁止改题型/冻结一致性”的限制，仅用于同向决策链；不授权删候选、降低数值门槛、硬编码业务或扩大Gate职责。仍按3.1/3.2与关联恢复/对象任务验收，不另造里程碑编号。

### 同向请求实施裁决

2026-09-29继续实施：争议followup-0没有click实际推进证据，保留pending，不用它决定采用或回退。其余固定输入两臂36/36，未观察误采纳；拆分总请求增加是已知成本，不能称为提速。按用户明确的单请求同方向架构要求，将分阶段A作为开发候选接入现有controller，不新增产品配置；旧A源码和请求冻结为对照。B也拆为operation后target两请求，不能仍把两类题混批。保持确定性已绑定路径、完整候选和分页。独立可执行性可接受多个yes；低置信单题不阻塞已高置信支持的其他动作，没有任何yes且存在未知才走取证。排序只呈现适用候选，宿主记录全部原判定；两阶段各自验证新鲜度和取消。需要在实际消费者红绿、真实模型与SDK、观测核对之后评价效果，仍不关闭3.1/3.2。


### 2026-09-30 动作终点事实核对

同向链路实跑出现保存候选低置信；当前动作请求只投影outcome/objectRef，遗漏PLAN已有completion，而字段全部satisfied与对象尚未保存是不同状态。先冻结菜单保存、入口、输入、双对象及显式不保存反例，仅对照加入goal.completion（来自现有材料，非SDK业务推断）；问题/候选/阈值不变。完成请求仍独立，不能因为该字段存在就把状态判定混入动作请求。实验无收益则不接入；保存后完成低置信另行取证，不混算。


2026-09-30同向决策已接入，1071单测/40浏览器/build通过，实际debug全链仅20/45完整；仍有PLAN终点/虚构gap、保存/完成低置信等失败。Langfuse v2回读27/27 generation I/O匹配；所有原始失败与未采用prompt/model候选保留。[本轮证据](../../../docs/validation/2026-09-30-jev-staged-requests/REPORT.md)。3.1/3.2保持开放，不以工程通过或小样本6/6关闭；无重启/部署/提交。


## 2026-10-01 验证驱动的依赖顺序

用户授权按[研究建议](../../../docs/research/2026-09-30-jev-validation-driven-optimization.md)继续。本包3.1先消费恢复2.1的完成低置信可继续动作修复及恢复2.2的PLAN终点/缺口合同；测试入口和故障实际触发分别核对。完成题、适用性和排序继续独立；不更改阈值/普通Agent/Gate。Noul及语言对照仍是假设，不直接换协议。固定输入只作定位，正式十二类/三臂/留出/R6出口不变。

完成投影单因素补证：四个真实双对象完成请求及两个错值反例、两臂各三次，加入同目标最近真实执行的actionType/target/resultStatus/effect后，原阈值下12/18→16/18，错值误肯定两臂均0。候选只投影已有goalDispatches事实，须同document、后续pageRevision、当前valueRevision；不发送句柄，不声称SDK成功就是目标完成，不修改完成题或阈值。先完成投影红绿及陈旧/无回执反例，再真实PLAN/JEV/SDK复验；局部改善不关闭3.1。原始对照暂存.logs/jev-contract-20261001/completion-*，交付时归档。


### 2026-10-01最终复测后的后续边界

完成补证据已局部接入，按[实际报告](../../../docs/validation/2026-10-01-jev-completion-chain/REPORT.md)保留23/45失败。下一单因素验证不是再次整体改prompt：固定延迟搜索input/click排序请求（同时保留必须click展开的邻例），分别核对候选预期效果、当前字段状态与排序问法；保存候选弃权用显式不保存和两个待建对象的相反/组合例。先比较实际wire与独立oracle，再选择最小改动；不删合法click、不按控件名强制input、不降低阈值。补值后过程限制的退役先归恢复2.2审查完整PLAN→patch输出，不能由SDK或Dispatch业务词规则删除。正式矩阵、真实输入/故障触发和R6要求不变。
