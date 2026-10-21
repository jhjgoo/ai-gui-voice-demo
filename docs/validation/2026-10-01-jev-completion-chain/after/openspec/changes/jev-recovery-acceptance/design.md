# 恢复与验收设计

2026-09-29搜索链路：修复editable combobox输入候选、query/选择读回、同值选项SDK提前跳过和收起后重展开；37浏览器、1055单元（5跳过）及构建通过。真实两变体各3次仅2/6完整，其余为1次PLAN虚构page_evidence gap与3次input/click概率分散；原阈值不变，全部任务状态保持。[报告与全部原始结果](../../../docs/validation/2026-09-29-jev-editable-search/REPORT.md)。

2026-09-29完整场景查漏：现有18项SDK冒烟全部通过，但debug真实PLAN/JEV/SDK仅5/15完整；原补值成功未触发真实gap回答，测试修正后独立3/3通过（真实问题ID→resume→fill_plan_patch）。已定位PLAN终点/虚构缺口、搜索input候选缺失、主动修改被gap校验拒绝等断点。产品src本轮未改；参数仍7/9、对象5/8、恢复0/10，完整矩阵保持开放。[证据](../../../docs/validation/2026-09-29-jev-matrix-audit/REPORT.md)，[覆盖差集](../../../docs/validation/2026-09-29-jev-matrix-audit/COVERAGE.md)。

2026-09-29多form入口修复：移除预算内多form数量前置拒绝，保留祖先/对象/阈值；真实链旧0/3，新9/9。coverage字段说明对照21/24→23/24结构有效；最终多form9/9，PLAN修复6/9→1/9，残留失败保留。最终菜单1/6；1047单测（5跳过）、29浏览器、构建通过。未通过完整矩阵/新留出/R6，不提前关闭任务。[证据](../../../docs/validation/2026-09-29-jev-multiform-plan-contract/REPORT.md)。

2026-09-29恢复2.2追加实证：多form入口修复后的9次真实任务有6次首稿PLAN将禁止操作写成goalIds/gapIds皆空的coverage，触发结构修复；修复后业务可完成，但额外LLM成本真实存在。现有system已说明正向覆盖，工具schema的coverage节点却无就地说明。先保持system、验证器、题型与阈值不变，仅比较coverage工具字段说明（正向结果、至少一条已有goal/gap引用、限制仍放goal.constraints）；冻结实际失败payload及正常/缺值邻例，同模型交错重复。无语义遗漏与退化且减少该错误才采用，不通过删coverage或放宽引用校验“修复”。原始证据`.logs/jev-coverage-contract-20260929/`，不计新留出。

2026-09-29按用户授权完成PLAN→材料/patch→Dispatch→SDK局部约束链：专用提示词/约束合同、同名候选保留、命令标签、约束修订局部失效和当前结果核对。最终真实PLAN/Typesafe/SDK初始9/9、范围修改3/3，含1次初始PLAN格式修复；1046单测（5跳过）、27浏览器、构建通过。全部开发失败保留；完整矩阵/新留出/业务推广未通过，普通Agent/SDK/Gate/阈值不变。[证据](../../../docs/validation/2026-09-29-jev-plan-chain/REPORT.md)。

2026-09-29用户已确认按[范围审查](../../../docs/validation/2026-09-29-jev-plan-scope-review/REPORT.md)纠偏：参数优化覆盖专用PLAN→材料/patch→Dispatch→SDK读回。下方“材料扩展待确认”等执行记录仅是历史状态，不再是当前阻塞；普通Agent ReAct、SDK业务中立、独立Gate和采纳阈值保持不变。

2026-09-29单因素记录：沿既有2.2比较通用对象数据备值说明，生产prompt未改，54请求中candidate仍出现遗漏；控制器结构校验不能证明用户语义覆盖。新增独立valueGroups检查是评测工具，不把oracle注入产品。详见[本轮证据](../../../docs/validation/2026-09-29-jev-entry-and-completion/REPORT.md)，不将此实验算作参数包收益。

## Context

历史修复包括 typed validation、统一 patch、用户回答去重与去敏观测；报告保留974单元/145浏览器等历史成绩，但 candidate8 与完整任务仍失败。首项核对工作区，避免照旧文“未实施”重复造 runner 或覆盖已有提示词。

## Progress review

核对日期2026-09-28；HEAD `45e81e49f541c5ede9d9dece43adc36d1bb48516`，dirty workspace。直接核对controller的`applyPatch/patchMaterial/clearChangedGoalState/noteActionResult/nextMaterial/choose`，以及现有runner参数与记录；未重新运行产品验收。

[历史报告](../../../docs/validation/2026-09-28-jev-recovery-acceptance/REPORT.md)与[evidence-manifest](../../../docs/validation/2026-09-28-jev-recovery-acceptance/evidence-manifest.json)的**29份rawEvidence均存在且SHA-256一致，7项finalSourceHashes与当前文件一致**：agent、controller、task-material、PLAN prompt、model-observer、evaluate-jev-plan及SDK bundle。说明这些证据和对应文件仍可追溯，不能推断全部源码、运行环境和新增合同均已验证。

| 范围/任务 | 已实现或已记录证据 | 当前验收结论与剩余工作 |
| --- | --- | --- |
| 基线1.1 | 原报告/原始证据/7文件hash本轮核验完成；既有runner可用 | 还需完整运行manifest与原任务1～6逐路径映射；**部分核对完成**，不整项勾选 |
| user.answer/patch 1.2 | 已有pendingAnswer、patch baseVersion/answer身份校验、消费/去重及changedGoalIds局部清理；报告记录修复 | 真实resume三轮、取消/过期/迟到竞态完整证据不足；不能称全部未实现，也不能任务级关闭 |
| 材料/无进展1.3 | typed issues、repair、语义无进展检查、同一PLAN patch路径已有 | 非法引用/跨对象错配、revision-only与合法新事实等须逐条核对实际命中和边界；PLAN语义仍有失败 |
| 观察恢复2.1 | controller有observe/reconcile、lowConfidenceEvidence轮换其他goal、未观察到后置效果等分支 | 动态搜索/新对象/菜单仍阻塞；对象读回弱归属缺口交对象包。不能靠放低阈值或提示词隐藏 |
| PLAN质量2.2 | runner、24开发样本和多轮候选已存在；candidate8结构71/72、原留出回归24/24 | 原留出用于调参，**不是新盲测**；null valueRef和文本长度语义仍失败；需新留出≥8条 |
| 可观测2.3 | 原报告有1次PLAN+2次真实JEV generation的Langfuse读回，可见input/output；并非完全没观测实现 | 补当前PLAN/patch/Dispatch/Gate/采用/执行、技术异常全链关联；不得把provider完成当controller采用 |
| 回归3.2 | 历史974通过/5跳过、145浏览器通过/4跳过，构建通过 | 历史记录，不是本轮重跑；145浏览器在candidate8 prompt/checker最终变更前，不能认证最终模型语义或新增合同 |
| 完整任务3.1 | candidate8五字段6对：JEV5/6，Agent6/6；JEV成功5次accepted均0 | **本地完整验收未通过**；只能称PLAN+确定性成功，原8类×3固定矩阵未闭合。旧candidate6混合故障实验不替代正常矩阵 |
| Provider/业务3.3 | Typesafe局部实测记录可追溯 | Bocha smoke、授权业务5～10条及两轮回归尚不完整；**R6未通过** |
| 交付3.4 | 历史失败保留，OpenSpec合同已建 | 不能因文件齐全/哈希吻合而同步成“全面可用”；仍active |

因此10项均保留未勾选，同时承认已实现子项；任务完成需该条全部断言和对应版本证据，不用checkbox数量推断代码开发百分比。

## PLAN chain dependency

恢复1.3先交付目标约束schema/patch合同，恢复2.2同步initial/patch/repair提示词与工具描述；精确合同见[参数设计](../jev-decision-input-experiments/design.md#current-goal-constraint-contract)。再接参数2.5消费与对象2.3失效回归，随后从自然语言验证组合。真实模型评测与完整任务均是出口，但不要求先跑完昂贵矩阵才修复已知合同断点。不得把未知原因的所有LOW_CONFIDENCE送PLAN重写。

## Decisions

沿用原修复计划任务1～6的精确恢复表：材料/内容交PLAN，证据不足交观察，服务/协议错误走技术分类，未知执行效果先对账；不隐式ReAct救回。失败身份按相关语义而非 revision，正常用户补充不受全会话固定规划次数限制。新的对象读回工作归相邻 change，避免两个包同时改同一函数。

### Failure ownership and execution seams

| 实际问题 | 处理角色/既有seam | 必须观察到的行为及禁止替代 |
| --- | --- | --- |
| 缺值、非法引用、材料不能覆盖用户需求 | `task-material.ts`校验，controller `patchMaterial/applyPatch`与专用PLAN提示词 | 具体issue和相关材料进入原PLAN修订；非法材料修复前execute为0。授权句不直接写字段，不转普通ReAct代做 |
| 低置信、none、表面错位/候选未覆盖 | controller `nextMaterial` + SDK观察/index | 记录当前候选/新观察与重试理由，允许其他可推进目标；不能将未知完成当全局动作屏障，也不能把none当完成 |
| SDK发出但效果未知 | `noteActionResult`、journal与读回 | 先对账真实对象/副作用；确认已执行不重发，确认未执行可重新决策，仍未知则明确等待 |
| provider超时/断服/协议/限流 | `choose`、`jev-client.ts`技术分类 | 区分未请求、请求失败、已响应未采纳；保留进度。PLAN不修网络，不用技术错误触发内容重写 |
| 同一语义错误反复patch | 材料语义进展判定 | 重复revision/措辞不能算进展；第五次真实新事实不能因固定次数被拒 |
| Gate拒绝或低置信/服务异常 | 独立Gate/授权与原动作提议者 | 开启时按现行人工授权合同；拒绝退回原提议者重新决策，三模式保持角色；关闭不做语义风控 |

修改优先复用现有controller、TaskMaterial、observer和runner。PLAN prompt的语义修复与参数投影实验分开冻结，普通Agent prompt不修改；SDK层只修通用观察/执行事实问题，不写法人、费用、提交等业务分支。对象归属共同读回由[对象包](../jev-object-progress-evidence/design.md)负责，未知证据的路由/继续执行由本包验证。

### Existing validation entry points

- `scripts/evaluate-jev-plan.ts`使用生产schema/校验与patch函数；默认数据位于 `testing/requirements/2026-09-21-jev-mode/2026-09-28-jev-plan-eval.json`，支持`--dataset/--candidate-key/--cases/--repeats/--arm/--live/--out`。expected只进判定器，不进请求。
- `scripts/benchmark-jev-browser.ts`复用真实browser/SDK，支持`--suite autonomy/--case/--arm/--comparison/--dispatch-shape/--repeats/--live/--out`及dry-run；实际场景是否覆盖要求必须逐条列出，不能看到`all`就认为八类全覆盖。
- `tests/jev-agent.test.ts`、`tests/jev-fill-controller.test.ts`、`tests/task-material.test.ts`验证宿主机制；`tests/jev-plan-eval.test.ts`验证判定器；`tests/model-observer.test.ts`验证观测结构。它们不证明真实模型质量。
- 复用现有e2e与autonomy fixtures验证真实UI生命周期。新留出按原dataset格式扩展独立文件并记录hash，不再新造runner或复制生产校验实现。

## Validation and dependencies

先依据用户终点验证 oracle：要求保存时能拒绝已填未保存；只填不保存时应接受正确字段状态并拒绝额外保存。另拒绝只搜索未选实体、交换对象、重复创建、迟到回答覆盖。不能把保存统一作为所有任务的终点，详见[主规格 oracle](../../specs/acceptance-evidence/spec.md#requirement-independent-discriminating-oracle)。

再按[原恢复计划“运行条件与任务清单”及“执行步骤与完成条件”](../../../docs/superpowers/plans/2026-09-28-jev-recovery-acceptance-repair.md)执行8类各3次，共24对/48 arms，以实际UI模型配置从自然语言运行。本地出口为指定机制反例通过且当前版本 JEV 24/24 完整任务符合各自独立 oracle；失败先保留分类，修复后重跑受影响项及完整固定集，不选最后一次成功交差。需要 JEV 判断的子目标预先声明并核对真实采用，无采用或被普通 ReAct 救回不算自主成功；纯确定性成功单列，不强制无价值调用。

故障组单列，须证明注入/分支实际命中，正确等待只算恢复行为通过，不占24次正常完成。Bocha 仅smoke不外推业务等价。PLAN 的24条开发任务和至少8条新留出按既有评测入口复用，所有模型调用记录实际版本而非文档候选名。参数实验还须按[十二类映射](../jev-decision-input-experiments/design.md#browser-coverage-and-evidence-reuse)补充差集，八类完整通过不能替代十二类覆盖。

## Rollout

机制修复、完整任务正确性、提速降本分别结论；历史失败不删除。真实业务 R6 的授权5～10条任务与连续两轮回归未完成时保持实验。重建SDK/重启/健康与bundle核对只是版本加载证明。

推广出口沿用[原 JEV-R6 Task 11](../../../docs/superpowers/plans/2026-09-24-jev-development-validation.md)：正确率不低于同版本 Agent，动态选择/保存终点无假完成；自主成功须实际采用 JEV 且没有执行性 ReAct 接管；双方正确配对的中位端到端耗时更优、全尝试每正确任务成本不劣化；保留各类错误计数，Gate 开关及授权/合法重复路径有效，Langfuse 可关联真实请求和派发读回。PLAN 局部内容修订不等于普通 ReAct 接管，指标名称含 recover 时须按实际调用角色核对，不仅按名称计数。成本未知、缺业务证据或不满足上述条件时保持实验，不能仅凭24/24本地结果完成 R6。参数方案的50%/20%收益目标另按其 design 分报，不用降低本包通过线换取收益结论。

## Evidence closure and rollback

新增验收记录沿既有TCO入口保存，manifest注明运行命令、原始结果、首次失败与每次修复后的版本、模型/价格、SDK、prompt/schema、场景初态/用户脚本、oracle和实际命中证据。每条Requirement/Scenario链接任务/run/断言，不把报告中的“修复”段落替代结果。

新复现若与已有报告冲突，先比较身份/环境再下根因结论。候选prompt/参数失败回到可重現基线；保留已证明必要的校验和读回修复，不回滚成自动ReAct接管来换成功率。发生错对象写入、假完成或授权越界时停止扩大实测，保留记录并修根因。授权业务实测只在已有明确环境和范围内执行；未取得环境或实际费用数据则将对应出口保持未验证，不阻塞可独立完成的本地机制工作。

## 2026-09-29执行证据更新

[PLAN角色与菜单报告](../../../docs/validation/2026-09-29-jev-plan-role-and-menu/REPORT.md)记录本轮最小实现及未解决项。角色候选仅作本地验证，第二因素的绑定说明无收益而未采用；菜单命令候选过滤已修复，可执行性题低置信度仍独立存在。旧通过线与任务范围不变，不以结构有效替代语义正确，不以当前fixture的冲突期望固化产品约束。普通Agent/SDK/Gate及采纳门槛不变。


## Gap contract follow-up

2026-09-29搜索原始失败仍含“已给实体名但未见候选”的page_evidence gap；当前系统prompt已禁止此做法，工具gap对象却未描述缺口与执行阻塞的区别。沿恢复2.2做单因素：保持系统prompt/schema类型/消费者/模型不变，仅在工具gap说明解释真实内容缺口与后续页面观察的区别。固定原始任务及缺值、授权生成、动作型、只读选择、patch邻例，各臂3次；单列结构/语义/误删真缺口，结果不支持则不采用。

同时核对现有readyTaskGoals允许page_evidence、controller却完全拒绝关联goal的冲突。既有Hidden option is not missing user fact合同要求Dispatch可取得证据，不能把展开/搜索能力换成无限原地observe。先固定带page_evidence的失败材料，验证可用动作、无候选、真缺值、全局/局部gap、完成后gap生命周期，再决定最小共同调度修复；不按gap文字或业务实体词判定。

上述工具说明48次试验：结构两臂24/24，声明checker通过19/24→21/24，但动作型创建两臂0/3，候选还出现额外gap/终点遗漏，未采用。参数expectedEffect 42次两臂各12/21，无增益，未接入生产。

确认的共同调度修复：readyTaskGoals已经允许page_evidence，但nextMaterial二次过滤把目标全排除。移除该矛盾过滤，让已有合法材料与现有候选/拒选机制支持取证动作；没有动作继续原boundedObservation，不能凭gap产生任意点击。page_evidence只在关联目标全部由真实读回完成后按原goal身份解除，全局gap需所有目标；不修改user_fact/generated_value/plan阻塞、阈值、预算、提示词或普通Agent。机制以局部/全局gap、成功读回前后、无候选与真缺值反例验证，再原始自然语言真实跑；这不是把错误PLAN声明为正确。

PLAN第二项独立候选只替换原gap段首句：缺失内容须来自用户明确要求但未提供的属性，或当前已观察到的必填字段；不能从“创建/记录”推断未观察的必填对象schema。后续揭示真实必填再回PLAN。保持工具/schema/其余prompt，复用8例×双臂×3次，重点保护真实缺值、授权估值、新建已给属性和patch；候选未通过则不采用。

独立审查补充多目标出口：同次next内，取证目标零候选或JEV明确拒选且还有其他独立ready目标时，临时暂缓该目标并尝试其余目标；分页先遍历完再暂缓。全部无法推进才沿原原因重观测，暂缓不持久化、不记作LOW_CONFIDENCE、不解除gap，也不跨真实依赖执行。

Gap调度复审补充：无候选/拒选之外，历史对象绑定当前missing/ambiguous也会提前退出。该分支沿同一临时defer规则先尝试独立ready目标，保留OBJECT_BINDING_*与原观察原因；依赖目标不能越过。先以WorkspaceJournal旧绑定、当前仅独立输入的真实状态结构补失败回归，不放松重绑定规则。

PLAN第三个候选实验（尚未采用）：前两候选仍出现结构引用错误、将完整名称弱化为分类及为纯动作虚构缺口。接下来保持工具schema和initial/patch后缀，按职责重组专用公共提示词为“任务事实→目标/终点→未知内容→引用检查”，删除重复表述但保留现有合同。仅实验文件，固定同8输入两臂各三次；若见改善再跑原开发/新留出及真实任务，不以8输入通过直接采用。不修改普通Agent提示词、不加入金额/名称等few-shot答案。

PLAN模型配置诊断：重组候选在扩展集69/72结构有效，旧提示词71/72；独立审查另发现从名称虚构城市值/字段、只选既有实体却建议新建，故不采用。下一项仅诊断现用deepseek-v4-flash关闭/开启thinking的差异，用原生产prompt+相同工具schema+固定8输入各3次，不修改UI默认或普通Agent配置、不把跨配置结果算参数单因素收益。保留真实耗时/用量；若需要改变生产模型策略，先回到现有design记录决定及全链验证。

Thinking诊断前置结果：24请求均HTTP400，不是语义失败；独立最小复核错误为“Thinking mode does not support this tool_choice”。[DeepSeek官方Chat Completions文档](https://api-docs.deepseek.com/api/create-chat-completion/)亦明确思考模式不支持强制指定工具。先在隔离runner改为auto（仍校验恰好一个正确工具和完整材料）取8输入单轮，再决定扩展。该实验不修改生产工具绑定或默认thinking；不能把400当模型准确率0%。

### PLAN thinking/tool-choice compatibility repair (2026-09-29)

已定位真实provider兼容缺陷而非提示词问题：产品UI支持thinking，但JEV initial/repair/patch强制named tool，导致该配置HTTP400。修复沿已有runOptions.thinking传递至JevFillController（benchmark共享PLAN同步），仅thinking开启用tool_choice=auto，关闭保持named。普通Agent的模型绑定/提示词和所有默认配置不变；不自动开启thinking，不因本轮21/24检查通过而宣称语义稳定。auto下仍必须恰好一个正确工具调用、引用/值/schema检查和原修复界限；无工具/错工具不得执行。测试用拒绝thinking+named的provider替身复现initial/repair/patch、真实provider+SDK确认能够运行，再回归配置关闭和普通Agent。

兼容复审补充：同样的named-tool假设还存在于正式 `scripts/evaluate-jev-plan.ts --thinking`。同步该入口采用相同thinking→auto规则并在manifest记录策略，避免评测继续400而误判产品配置；评测auto不跳过原checker。

配置诊断补充：既有UI也支持deepseek-v4-pro。用相同生产prompt/schema、thinking+auto先做8输入单轮探针，均结构/已有checker通过但尚未完整语义验收，耗时明显增加；再做搜索及补值各单轮真实SDK取证，不修改默认配置。该结果只用于判断能力/时延取舍，不代替同配置参数对照或三次验收。

### PLAN实体赋值语义对照（2026-09-29）

分阶段Dispatch实跑4/6；失败均在PLAN将明确实体名称当作占位词或仅用于定位而删除备值。复核common现有“EXISTING object定位文本留objectRef”可能被套到“把字段设为已有实体”上。先单因素澄清：编辑宿主对象的定位文本不同于向字段赋予被选择实体；后者保留用户指定的完整名称/标识值，不能缩成检索词，不能仅因名字看似示例而询问。无候选是否存在仍由现场核实，不假造匹配结果。8份原始初始/patch/授权生成/真实缺口/纯动作邻例各3次对照，schema与其他提示词不变；保留所有语义及结构失败，再决定采用。

实体角色prompt追加的固定实验仅18/24→19/24 checker无失败，搜索仍1/3误删值，不采用。另发现tool completion描述为“exact field value alone”，与当前搜索控件需要值+选择态读回的合同不一致；下一单因素对照仅澄清工具字段描述（赋值实体是目标值、field_state包括控件选择证据），保持prompt/运行schema验证不变。若未改善保留未采用，不把结构有效当语义通过。

工具描述对照：24条两臂均结构合法，原19/24、候选21/24通过现有checker；候选搜索和指定实体分别3/3，纯动作生成缺口仍3/3失败。按合同纠偏先局部采用value与completion描述，不修改schema的字段/校验、不更换PLAN prompt。明确这不是恢复2.2或完整语义验收；需自然语言搜索和邻例复验，剩余纯动作及需求遗漏继续开放。


### 2026-09-30 多字段填写终点回归

当前广场景实跑发现PLAN将仅填五项后停在待提交状态误写为object_state，与专用提示词已规定的field_state冲突。字段描述候选的既有8例未覆盖该组合，先补实际五字段请求到同一评测，比较仅completion描述澄清：字段数/表单是对象不改变填值终点；待复核/不提交是执行约束，不是创建结果。保留当前备值描述、全部结构校验与其他提示词，所有失败留存。通过局部回归后仍需全链验证，不以schema通过替代正确终点。

completion描述单因素54次：baseline23/27、候选22/27现有语义检查无失败，均27结构有效；候选五字段改善但实体邻例退化，不采用。继续定位common中“exact field readback / non-value structural result”与选择读回、停在待提交约束的歧义；下一对照只替换这两句，明确多字段仍是field_state、object_state须用户要求保存/创建或填值之外结构结果，工具字段描述保持当前版。

common终点两句替换对照54次：两臂均24/27现有语义检查无失败，未证明改善，未采用。45次全链回归中纯动作创建6/6被凭空缺口挡住：页面仅有可执行入口，并无要求缺失字段的证据。下一单因素替换gap定义，要求缺口源于用户请求的具体待填字段或已观察required字段；无备值且无实际required证据的创建任务允许空values/gaps，后续现场揭示的信息再回PLAN。它不授权猜测缺失事实；金额未授权、用户已给值、授权生成、同名实体等邻例保留对照。

gap定义54次两臂均22/27无现有检查失败，候选纯动作仍0/3且五字段退化，不采用。连续文字候选未解决已知语义错误，下一诊断固定当前prompt/schema/9例，比较已支持的flash与pro（均thinking off），判断PLAN模型配置敏感性；不改默认模型、不改普通Agent、不把更强模型单例成功当参数收益，成本未知单列。


## 2026-10-01 验证驱动的实施顺序

用户已授权继续落实[研究建议](../../../docs/research/2026-09-30-jev-validation-driven-optimization.md)。沿原1.2/1.3/2.1/2.2推进，不新建里程碑。先核对独立oracle和实际触发，再修专用PLAN合同、完成证据/动作继续，最后正式矩阵；参数7/9、对象5/8、恢复0/10保持。

已定位的控制流断点：nextMaterial完成题LOW_CONFIDENCE的catch直接continue，跳过当前目标的独立动作决策。最小修复保留目标未完成，再走原候选可执行性判断；动作支持才推进，拒绝/未知仍观察，过期回答/服务错误/未知执行效果仍沿原保护路径。先测完成低置信+动作支持、动作拒绝、陈旧材料、已有不确定副作用，再修共同catch；不将完成未知当动作适用证据。本项落实既有Completion unknown but next action supported，不改变spec或阈值。

PLAN先冻结实际错误终点/虚构gap及邻例，验证checker，再比较明确三类结果（字段、保存对象、纯结构）的短合同候选。保留schema/模型；initial/patch/repair共同定义，不加业务few-shot。此前重组/两句改写的失败保留；本轮须有不同假设，不反复试同一改法。无语义及完整链改善不接入，不改普通Agent。

完成证据补全、过程约束与当前状态的分离须各自验证；不能按业务词删约束。材料字段变化先同步delta。主动修改测试对齐真实UI入口，故障测试保存发送/注入证据，各层分别归因。

审查落实：完成未知按实际completion请求内容缓存，复用blockedEvidence，不使用会过滤整个goal的lowConfidenceEvidence。观察ID/版本空转不重问；有效证据变化、goal patch或用户明确retry可重评。缓存仅抑制相同完成题，独立动作判断及后页候选继续可达。

最终矩阵新增P1：lost-result第3次首次执行效果已发生，回执丢失；观察内容计数1后再次派发click，计数2却完成。2.1须把“通用页面变化”与“当前目标已满足/该未决动作可否重发”分开核实，不按业务词判断；2.3不得将uncertain推为not_sent。先冻结当前及修复前同输入，独立检查请求次数、应用计数、终止状态；保护合法不同后续动作和明确未派发的重试。现有完成补证据修复不覆盖该缺陷，保持恢复包开放。
