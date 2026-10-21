# 跨局部任务批次的对象证据设计

## Batch evidence design

**2026-10-10 当前增量，待实施。** 保留原5项历史工程成绩，不将新协议算作已验。旧“约束一改就清所有绑定”与旧三表字段失效逻辑不能机械搬进新批次。

### Evidence ownership

| 事实 | 所有者及有效性 | 消费规则 |
| --- | --- | --- |
| 原始需求、有效补充、批次指令 | PLAN理解；宿主按接纳时序存储 | 新批次取代未执行指令，历史保留；不由SDK解释业务变更 |
| target/document/snapshot与结构关系 | SDK/index实际观察，宿主管版本 | 句柄过期不能执行；位置可作重新定位线索，不是已确认业务身份 |
| 语义目标与页面对象/字段的对应 | JEV判断/有效历史语义绑定 | 仅有相同label/value或过滤后唯一不能确认；新范围条件须重判适用性 |
| 操作发送、回执、未知效果 | journal/SDK实际结果 | 分开记录；回执未知先对账，不能盲重发/直接记未执行 |
| 局部满足与当前结果 | 关联当前任务的新读回，必要时JEV独立结果题 | 已确认归属才机械比较；查询文本≠选定实体，填字段≠保存对象 |

局部观察以任务target和结构关联扩展，portal等关系不明时扩大观察交JEV判断，不以DOM不相邻删除全部候选。宿主只检验结构与时序；业务归属/任务是否相同不通过字符串包含或“只剩一个”做出。

实施补充（2026-10-10）：局部任务接纳时宿主保留SDK提供的anchorInstanceId，执行句柄轮换后仅在同document、唯一相同SDK实例时续接观察锚点；实例重建、缺失或歧义则扩展观察交JEV，不按同名/同行继承。该定位线索不自动证明业务身份或完成，不进入PLAN输出schema或模型wire。

### Batch transition

宿主保存 `旧位置线索 / 当前适用性 / 当前结果证据` 三种不同信息，而非一个完成布尔值。可复用现有journal/index/controller状态，不新增数据库/工作流平台。每条证据关联用户事实版本、批次任务、实际动作、文档观察及建立依据，模型只见当前题需要的事实。

用户只改第二对象时：旧响应失效；第一对象的操作/结果历史不删，若当前页面仍支持可继续利用；第二对象用新值/新条件核对。新增加“第一项不变”不能导致丢第一项位置后把它值写进第二项。反面：真正换对象范围，即使目标值相同也不能直接沿用旧语义绑定。两种情况必须成对测试，不能以“总保留”或“总清空”修复。

DOM重建/重排按当前观察重定位，禁止旧行号继承；无法确认则JEV选择对象或补观察。新批仅清理未执行指令，不把批ID变化作为所有业务证据失效。旧结果迟到可存入历史，但不得覆盖新要求或授权新动作。

### Result verification

`verify_result`仅消费当前独立任务期望和真实结果。机械检查已经确认对象与字段、值/选择态匹配且无待判断语义条件时可直接返回该事实；其余由JEV Noul判断命题，低置信保持未知。Noul返回由参数2.7的独立消费合同处理，不直接借Choice的confidence/margin。

局部完成后不要求PLAN复查每个字段；批结束由PLAN依据原请求和当前总览核全局。保存证据需区分原来就存在的同值摘要、取消编辑后重现、新增持久对象及未知回执，不能把多个对象分散值拼成一条完成记录。正常只填不保存任务应直接接受字段终点，不能强迫产生保存动作。

### Seams, tests and rollout

改动落在controller当前共同读回/状态失效、journal/index关联处；按新任务协议替换旧goal/intent引用，不重写SDK业务判断。对象4.1与恢复1.3/4.1、参数2.6共同接入；对象4.2与参数2.7/4.2接入结果消费者。原3.1有/无进度实验与新循环同版本再比，旧单候选对照不能证明新工具选择收益。

独立oracle用fixture真实对象键、提交实体ID、保存状态及副作用计数，只在测试读隐藏业务状态；生产SDK不可读取这些测试oracle。先重放[修改错写](../../../../docs/validation/2026-10-09-jev-task-amendment/REPORT.md)，再测真范围变化的反例，最后自然语言真实PLAN/Bocha/SDK。保留对象乱序、同名同值、未知owner、已填未保存、取消后同摘要、丢回执与合法重试；证明实际触发而不只构造一个最终snapshot。

回退仅撤新实验因素，保留实际证据和已证实需要的读回保护。原3.2/3.3与R6仍开放，5/8历史比例不再代表新范围完成率。

<details>
<summary>2026-10-09 及以前的设计与证据（保留溯源；冲突的实现决定已被上文取代）</summary>

# 对象进度证据设计

2026-09-29搜索链路：修复editable combobox输入候选、query/选择读回、同值选项SDK提前跳过和收起后重展开；37浏览器、1055单元（5跳过）及构建通过。真实两变体各3次仅2/6完整，其余为1次PLAN虚构page_evidence gap与3次input/click概率分散；原阈值不变，全部任务状态保持。[报告与全部原始结果](../../../../docs/validation/2026-09-29-jev-editable-search/REPORT.md)。

2026-09-29菜单时序与列表读回闭环：固定输入48调用正确支持9/24→24/24，完成证据36调用6/18→18/18，反例均拒绝；真实菜单最终6/6、双对象3/3正常完成，均每次1 PLAN且无recover/fallback。首版SDK名称回归已修正，所有失败保留。1055单测（5跳过）、115浏览器及构建通过；参数2.4局部出口关闭，3.x与恢复完整验收继续开放。[证据](../../../../docs/validation/2026-09-29-jev-transition-list-readback/REPORT.md)。

2026-09-29按用户授权完成PLAN→材料/patch→Dispatch→SDK局部约束链：专用提示词/约束合同、同名候选保留、命令标签、约束修订局部失效和当前结果核对。最终真实PLAN/Typesafe/SDK初始9/9、范围修改3/3，含1次初始PLAN格式修复；1046单测（5跳过）、27浏览器、构建通过。全部开发失败保留；完整矩阵/新留出/业务推广未通过，普通Agent/SDK/Gate/阈值不变。[证据](../../../../docs/validation/2026-09-29-jev-plan-chain/REPORT.md)。

2026-09-29用户已确认按[范围审查](../../../../docs/validation/2026-09-29-jev-plan-scope-review/REPORT.md)纠偏：参数优化覆盖专用PLAN→材料/patch→Dispatch→SDK读回。下方“材料扩展待确认”等执行记录仅是历史状态，不再是当前阻塞；普通Agent ReAct、SDK业务中立、独立Gate和采纳阈值保持不变。

> 2026-09-28实施进度：[交付、实测失败和证据边界](../../../../docs/validation/2026-09-28-jev-decision-input-implementation/REPORT.md)。下面的源码核对与“未执行”描述是本轮实施前基线；当前任务勾选以tasks为准，完整业务验收尚未通过。

## Context and boundaries

业务动机见proposal；三条规范行为见spec delta。复用现有TaskMaterial、intentBindings、goalDispatches、WorkspaceJournal和PageActionIndex，不创建第二套进度引擎。AgentCore管理语义和进度，SDK提供通用观察/机械读回。不改普通Agent提示词、scripted、Gate职责或JEV采纳阈值。

## Saved summary readback follow-up

2026-09-28继续实施：真实两对象任务在第二条保存后未结束。SDK在重复兄弟元素出现时为两条结果摘要提供 inferred click；controller 将任何可点击内容排除出静态/正文完成证据，第一条可由正文完成，第二条却回到动作选择。前轮浏览器机制用例没有覆盖“新增第二条使第一条与第二条同时出现推断动作”的观察变化。

本次沿2.1共同读回修复和2.2真实生命周期回归处理：SDK候选发现不变；在 AgentCore 使用既有 objectJournal 绑定，只有同document新观察、前一步点击/按键成功且预期页面变化已读回、原编辑owner消失、绑定anchors含全部当前目标值、唯一重绑定摘要在同一scope含全部值，才允许纯inferred click的数据摘要作为完成证据。沿独立的objectSummaryHistory保留该目标执行前是否已经出现完整非编辑匹配摘要；存在则本新增推断分支不证明新建完成。该负证据不因旧摘要DOM重挂载或文案变化而失效，避免取消编辑后回到既存同值记录被误判；输入值本身不算摘要。技术stale/uncertain恢复不清除该历史，相关材料变化才沿clearChangedGoalState失效。显式交互/选项、可编辑值、跨scope拼值、歧义匹配仍不能走此路径。模型阈值、普通Agent与Gate不变；后续PLAN语义缺失在恢复包单独处理，不算此修复收益。

先用真实Chrome+SDK+controller固定失败，受控模型仅选择观察到的输入/入口/保存动作，不作为真实模型验收。随后用现有runner从自然语言经真实PLAN/JEV/SDK复测；最终任务结果和所有失败单列。该修复不自动关闭3.x或参数包2.4。

## Static list readback follow-up

2026-09-29菜单前后观察证据修复后，真实PLAN/JEV/SDK六次均完成实际新增/填写/保存，但仅2/6正常结束。其余4次的约束完成题readback.elements/nodes为空；SDK仅在content保留结果值，DOM中可见的role=list/listitem及其所属列表名称未进入结构化观察。这是对象3.2完整链路发现的通用观察缺口，沿已授权PLAN→SDK读回范围修复，不把真实保存等同于任务完成。

最小修复复用DomObservation既有结构节点过滤/名称/parent关系：纳入ARIA list/listitem及原生ul/ol/li，沿现有可见、inert、活动surface、runtime排除规则，不为角色新增动作，不解析业务名称。controller现有structuralOwner已识别listitem/li，复用现有完成投影，不另造结果解析器。普通Agent共用SDK受影响，因此补原ReAct/SDK回归，不改其prompt。题意、阈值、Gate和PLAN保持冻结。 收集节点条件与nameText的命名遍历边界分开：现有structuralRoles也参与名称提取，直接扩充会清空listitem自身文本；保持原名称行为，仅扩充observe的结构节点准入。补已有可点击listitem名称及动作的回归。

先补真实浏览器红例（保存结果具有文本与父列表归属）、原生/ARIA等价、隐藏/inert/SDK UI排除、同值两对象各自父关系；再跑自然语言六次菜单和邻例，独立核对持久化值/数量/正常结束。候选若仍失败，保留原始请求与失败，不通过更换fixture角色或降低阈值绕过。源码/命令/所有尝试保存在本轮验证报告，3.2未整体通过前不勾选。

## Progress review

核对日期2026-09-28；HEAD `45e81e49f541c5ede9d9dece43adc36d1bb48516`，包含未提交实现。本轮为静态核对与历史证据核验，未运行新产品测试。controller当前hash与[恢复证据manifest](../../../../docs/validation/2026-09-28-jev-recovery-acceptance/evidence-manifest.json)记录一致；这只证明文件一致，不证明新对象合同通过。

| 合同/任务 | 已有机制与直接依据 | 仍需修复或验证 | 验收状态 |
| --- | --- | --- | --- |
| Progress belongs to the intended object；1.1/2.1 | `src/server/jev-fill-controller.ts::intentHasReadback`核对valueRevision/documentId，绑定时通过`targetByIdentity`找目标；`intentReadback`用于`nextMaterial` | 无有效绑定时，标签/值唯一匹配且owner或ownerText缺失的分支直接返回true。绑定失效后也可能进入该兜底。唯一匹配本身不足以证明属于目标对象 | **有明确静态缺口；未修、未验收**。不是已证明所有线上错误都源于此 |
| Unknown progress permits evidence gathering；1.2/2.1/2.2 | `boundElements`已有none/bound/missing/ambiguous；nextMaterial有observe/reconcile/need_patch路径 | 当前布尔读回无法直接表达“未知”与“确定未满足”；修正后必须验证可继续定位/观察，不能全局拦动作 | **机制部分存在；正反例闭环未完成** |
| Changed facts invalidate only affected progress；2.2 | `applyPatch`根据changedGoalIds调用`clearChangedGoalState`，清completed/goalEvidence/goalDispatches/cursor/intentBindings；objectRef变化可清journal binding | 同值revision、第二对象修改、对象重建/重排、依赖影响范围及异步旧回包需实测；不能只因代码有清理就宣布局部失效正确 | **已有实现可复用；新合同证据不足** |
| 保存终点；1.2/3.2 | material、readback、goalDispatches已有不同层数据 | 字段读回不等于保存结果；用户只填不保存时不得额外保存，要求保存时须独立持久化证据 | **待验证** |
| 显式进度输入；3.1/3.2 | 现有controller状态可作为投影来源 | 尚无同一正确读回机制下“有/无进度”真实JEV对照和完整多对象验收 | **实验未执行** |

当前7个任务均保留未勾选：1.1已做源码/历史核对，但完整运行冻结与映射尚未交付；其他项没有足够的新合同证据。不能写成“全未开发”，也不能把历史单测数当完成比例。

## Decisions and implementation seams

### One shared readback assessment

修改入口在controller的`intentHasReadback`/`intentReadback`及其`nextMaterial`消费者；先沿调用链覆盖全部读回/完成分支，不能只修面向模型的summary。`boundElements`、`recordObjectBinding`和PageActionIndex作为对象归属来源复用。

本轮在同文件内部新增`assessIntentReadback`，把读回判断细化为“已满足 / 已确认不满足 / 未知”的结果及必要原因，旧布尔消费者仅把已满足映射true；不改变公共SDK协议、不另起状态机。内部结果最少携带用于核验的goal/intent/valueRevision、document/观察身份及目标/owner绑定。模型只看语义事实，宿主保留完整身份。内部接口沿用`intentHasReadback`的goal/intent/material/observation/allElements/index参数，返回`{ status: 'satisfied' | 'unsatisfied' | 'unknown', currentValue?: string }`；旧`intentHasReadback`只返回`assessment.status === 'satisfied'`，参数包直接复用该结果，不再复制完成判断。

| 证据条件 | 读回结论 | 允许的下一步 |
| --- | --- | --- |
| 目标对象/字段绑定有效，当前读回符合目标值 | 已满足 | 跳过重复填值并推进其他未完成意图，不要求PLAN逐字段复核 |
| 归属明确且新读回不符合 | 已确认不满足 | 正常选择纠正动作；并不自动判重复/风险 |
| 仅标签和值相同、缺owner、多个owner可能、绑定/观察失效 | 未知 | 保留候选与相关结构，重新定位/观察；不能标完成，也不阻断已有充分证据的其他动作 |
| 执行回包success但页面未应用或结果未知 | 未满足或未知，取决于读回 | 记录实际effect，按既有恢复/对账路径继续，不以回包当完成 |
| 字段满足但用户要求保存且无保存证据 | 字段可满足，对象保存目标仍未完成 | 继续用户要求的对象操作或观察；不跨层冒充完成 |

没有owner文本不必永久无法操作：新的明确语义绑定、页面结构关系或读回可建立归属；只禁止把“唯一的标签/值”本身当归属证明。清晰单对象正例必须能完成，不用“全部未知”获得零误报。

### Constraint update dependency

新增约束合同来自恢复1.3，消费来自参数2.5。本包2.3验证约束变化使该目标旧绑定/完成/候选失效，真正依赖目标随现有传播处理，独立目标证据保留。未改值也可能改变合法对象，不能仅比较objectRef。无约束→有约束、撤销、替换、迟到答案均覆盖；不得把清掉所有对象状态作为修复。完整自然语言任务不再等待进度消融完成；3.1仍单独验收其收益，不作为3.2的前置。

### Invalidation and freshness

| 变化 | 应失效/重读 | 应保留 |
| --- | --- | --- |
| 用户只改第二对象某值 | 第二对象相关intent的满足证据，及真实受其影响的目标；继续复用现有changedGoalIds传播 | 第一对象仍有效的证据；无依据不得重做 |
| objectRef变化 | 该目标的intent与对象绑定 | 无关目标 |
| 同对象DOM重建/重排 | 失效的元素句柄和该对象需重新确认的绑定；以新观察重新定位 | 用户内容/备值、未受影响对象，不按行号误继承 |
| document改变 | 旧文档绑定不得用于当前动作/完成 | material中用户事实，需在新文档重观察的状态不可伪装继续有效 |
| 迟到动作结果/PLAN patch | 不属于当前材料/动作身份的结果不能覆盖新事实 | 已接受的最新用户修改和当前有效进度 |
| 仅revision变化而语义事实相同 | 不由计数器单独判定业务新进展；具体证据仍检查新鲜度 | 可验证的语义状态，不触发无意义全量重做 |

本包负责共同读回与进度有效性；用户回答生命周期/patch去重属于恢复包。修复顺序先共同机制，再接入同版本参数投影，效果消融放在实现后，避免两个包并行修改同一分支或将修复收益误算为prompt收益。

## Validation and oracle

独立oracle来自可重置fixture的真实对象键/实体提交值/字段状态与用户要求的终点；不调用`intentHasReadback`作期望答案，不用模型completed。错行同值、已填未保存、交换对象、重复创建、只搜索不选择应被拒；不同合法操作顺序、明确绑定和只填不保存应接受。

验证分层：controller机制反例→真实SDK重排/重建与局部修改→同证据的真实JEV有/无进度→自然语言真实PLAN多对象完整任务。纯确定性通过能证明读回机制，但不能证明进度让JEV决策更好。普通Agent/scripted/Gate受共享代码影响时须回归；不改普通Agent prompt来消除差异。

参数收益沿[参数包指标](../2026-10-20-jev-decision-input-experiments/design.md#dataset-and-metrics)，至少报告错对象/假完成、正常成功、无谓重填、正确采用覆盖、全尝试成本和观察次数。不确定性增加但降低误完成，须同时评价正常任务损失；不能仅看字节或confidence。

## Migration and rollback

先冻结当前dirty源码/SDK/prompt与oracle，再补失败反例，修共享入口并检查正常例。若无需改某条已有机制，以具体检查和run证明，禁止重复开发。参数无收益可以不采用；不回滚已由反例证明错误的读回修复。完整记录保存在本包实施记录并链接唯一TCO，未验证条目保留active；业务R6仍独立，不用文档校验或本地多对象通过替代。

### Field completion responsibility follow-up (2026-09-29)

最新真实搜索已选中正确实体仍在完成题p=.61停住：completionReadback的机械值/选项读回已通过，随后有constraints时的JEV又被问完整历史“搜索并选择”，但输入是当前字段状态。沿现有完成合同先做题意单因素实验：只对field_state说明机械字段读回已通过，JEV仍必须判断当前对象/范围/语义约束；不要求历史动作日志或保存记录，不把机械通过等同约束通过。object_state仍核对完整对象结果。保持当前问题ID、yes/no、阈值、已有state与普通Agent/Gate不变。固定已选实体的失败输入，补相反范围、当前状态不符和object_state邻例；先不改生产，若受支持再用真实闭环及控制器反例验证。

</details>
