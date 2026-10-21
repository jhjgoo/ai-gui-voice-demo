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
