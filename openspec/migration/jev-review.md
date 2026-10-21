# JEV 逐文审阅与迁移

20份全文审阅；合同合并、替代原因及未验证项如下。hash/完整映射见 registry.json；本轮未执行产品或真实模型。

## 2026-09-21-agent-compact-action-space.md

来源：[原文](../../docs/superpowers/plans/2026-09-21-agent-compact-action-space.md)（23行）；处置：semantic-reviewed: retain contracts; preserve historical version and evidence limits。

去向：[jev-dispatch/spec.md](../../openspec/specs/jev-dispatch/spec.md), [agent-execution/spec.md](../../openspec/specs/agent-execution/spec.md)。

保留：

- 完整索引与Agent紧凑投影分离；inspect_scope本地扩展，观察别名一致，省略计数可查

替代及依据：

- Agent零JEV只适用于PLAN/Dispatch，不禁止独立Gate

未闭合：

- 复杂同名对象/大页投影复验

证据边界：

- page-action-index/model-projection；历史compact验证报告；非本轮业务运行

## 2026-09-21-agent-jev-composite-control-decision-contract.md

来源：[原文](../../docs/superpowers/plans/2026-09-21-agent-jev-composite-control-decision-contract.md)（175行）；处置：semantic-reviewed: retain contracts; preserve historical version and evidence limits。

去向：[jev-dispatch/spec.md](../../openspec/specs/jev-dispatch/spec.md), [page-observation-execution/spec.md](../../openspec/specs/page-observation-execution/spec.md), [acceptance-evidence/spec.md](../../openspec/specs/acceptance-evidence/spec.md), [jev-recovery-acceptance/tasks.md](../../openspec/changes/archive/2026-10-20-jev-recovery-acceptance/tasks.md)。

保留：

- generic owner/option/value证据、独立问题批量与依赖分阶段、完整索引损失对账、概率不等于正确
- 法人实体/级联/复合控件真实失败作为变形测试来源

替代及依据：

- 固定fill/choose/open操作计划与不支持add_row交LLM被TaskMaterial自治目标取代
- 旧采纳/性能数字只保留历史实验身份，不覆写R6门槛

未闭合：

- 真实实体选择读回和错表面恢复；目标完成不能仅看label/value

证据边界：

- b8f/b055/4dcc调查及同名composite validation；旧未勾选不能证明当前未实现

## 2026-09-21-agent-jev-shared-action-index.md

来源：[原文](../../docs/superpowers/plans/2026-09-21-agent-jev-shared-action-index.md)（103行）；处置：semantic-reviewed: retain contracts; preserve historical version and evidence limits。

去向：[jev-dispatch/spec.md](../../openspec/specs/jev-dispatch/spec.md), [agent-execution/spec.md](../../openspec/specs/agent-execution/spec.md)。

保留：

- ServerPageActionIndex完整targets/scopes/aliases、父子遍历顺序无关
- ContextBoundAgentLoop与模型策略职责分离

替代及依据：

- 共享loop内JEV fallback调用普通Agent不再作为当前JEV正常恢复

未闭合：

- 新scope/旧句柄与完整索引当前版本回归

证据边界：

- 同名shared-action-index验证记录；已勾选仅历史实现记录

## 2026-09-21-jev-atomic-execution.md

来源：[原文](../../docs/superpowers/plans/2026-09-21-jev-atomic-execution.md)（60行）；处置：semantic-reviewed: retain contracts; preserve historical version and evidence limits。

去向：[jev-dispatch/spec.md](../../openspec/specs/jev-dispatch/spec.md), [page-observation-execution/spec.md](../../openspec/specs/page-observation-execution/spec.md), [jev-recovery-acceptance/tasks.md](../../openspec/changes/archive/2026-10-20-jev-recovery-acceptance/tasks.md)。

保留：

- 排除隐藏CSS文本污染、目标实例身份独立于动态label、真实值读回、级联分阶段

替代及依据：

- 旧原子plan形状与统一LLM恢复/预算被后续材料和分类恢复取代

未闭合：

- value applied失败和复杂对象保存仍需真实组件验证

证据边界：

- 旧655单元/136E2E属于历史版本，非本次结果

## 2026-09-21-jev-local-recovery.md

来源：[原文](../../docs/superpowers/plans/2026-09-21-jev-local-recovery.md)（81行）；处置：semantic-reviewed: retain contracts; preserve historical version and evidence limits。

去向：[jev-dispatch/spec.md](../../openspec/specs/jev-dispatch/spec.md), [jev-recovery-acceptance/tasks.md](../../openspec/changes/archive/2026-10-20-jev-recovery-acceptance/tasks.md), [execution-observability/spec.md](../../openspec/specs/execution-observability/spec.md)。

保留：

- 持久controller进度、无关revision不算进展、pause/user变更/迟到结果边界、统计绝对快照

替代及依据：

- 任意失败一次LLM页面恢复被同PLAN内容修订/观察/技术错误分流取代
- 180候选/128KiB只是历史配置不写成永久业务门槛

未闭合：

- 未知效果对账及三模式恢复隔离验收

证据边界：

- 同名local-recovery validation与9/28恢复报告分层

## 2026-09-21-jev-mode.md

来源：[原文](../../docs/superpowers/plans/2026-09-21-jev-mode.md)（30行）；处置：semantic-reviewed: retain contracts; preserve historical version and evidence limits。

去向：[runtime-mode-isolation/spec.md](../../openspec/specs/runtime-mode-isolation/spec.md), [jev-dispatch/spec.md](../../openspec/specs/jev-dispatch/spec.md)。

保留：

- UI显式mode、protocol校验、配置不可用明确报告、模式保持

替代及依据：

- 早期JEV失败透明LLM接管不再允许冒充JEV自治

未闭合：

- 真实provider与全任务结果补证

证据边界：

- 533单元/127E2E为历史报告，不是此版本重测

## 2026-09-21-jev-scope-observability.md

来源：[原文](../../docs/superpowers/plans/2026-09-21-jev-scope-observability.md)（14行）；处置：semantic-reviewed: retain contracts; preserve historical version and evidence limits。

去向：[jev-dispatch/spec.md](../../openspec/specs/jev-dispatch/spec.md), [execution-observability/spec.md](../../openspec/specs/execution-observability/spec.md)。

保留：

- 大scope按结构缩小且覆盖可追踪、独立字段问题、一次请求一个generation及敏感capture控制

替代及依据：

- 固定scope预算不是当前规范阈值；start/completed非独立模型节点

未闭合：

- Langfuse真实input/output与请求数量对账

证据边界：

- 612单元/127E2E/7次API只支持对应技术层

## 2026-09-22-jev-action-judgment-gate.md

来源：[原文](../../docs/superpowers/plans/2026-09-22-jev-action-judgment-gate.md)（707行）；处置：semantic-reviewed: retain contracts; preserve historical version and evidence limits。

去向：[action-gate/spec.md](../../openspec/specs/action-gate/spec.md), [jev-dispatch/spec.md](../../openspec/specs/jev-dispatch/spec.md), [jev-recovery-acceptance/tasks.md](../../openspec/changes/archive/2026-10-20-jev-recovery-acceptance/tasks.md)。

保留：

- 动作签名降为历史证据、宿主显式授权下限、SDK去业务词、可解释单节点观测

替代及依据：

- 该计划自标停止；五类verdict、始终Gate且jev/agent开关、复用Dispatch概率/组合矩阵、provider失败LLM策略层均不照搬
- 按8个旧Task继续实施会重复旧设计，改用现行角色合同

未闭合：

- Gate跨模式/batch/授权恢复完整路径与误拦回归

证据边界：

- 本文全文707行；9/23角色分离明确覆盖，未勾选保留历史状态

## 2026-09-22-shared-page-execution-jev-autonomy.md

来源：[原文](../../docs/superpowers/plans/2026-09-22-shared-page-execution-jev-autonomy.md)（277行）；处置：JEV-S0～S6 历史实施与分层证据保全；保留共同约束，后续 R 阶段修订不重写旧完成记录。

去向：[jev-task-material/spec.md](../../openspec/specs/jev-task-material/spec.md), [jev-dispatch/spec.md](../../openspec/specs/jev-dispatch/spec.md), [action-gate/spec.md](../../openspec/specs/action-gate/spec.md), [openspec/roadmap.md](../../openspec/roadmap.md), [jev-recovery-acceptance/tasks.md](../../openspec/changes/archive/2026-10-20-jev-recovery-acceptance/tasks.md)。

保留：

- JEV-S0～S6 是原稿专项 M0～M6 一一对应重命名，不等于项目 M1～M5、I1/I2；JEV 调优完成不是 M3 前置门槛。
- 共享唯一页面索引、类型化动作编译/派发/读回；SDK 无业务规则、无任意 JavaScript；Agent/Scripted 不强制采用 JEV 策略。
- S0 冻结 HEAD+dirty/未跟踪文件 hash、SDK/模型/场景版本；独立页面状态作 oracle，不用 completed；失败/unsupported 留分母、未知成本不填零。
- S1 scope 与观察快照绑定、同名 owner 区分、菜单/虚拟 option 通用事实；批内同 target 拆分，跨轮同名操作不按签名 veto；sent-unknown 先重观察。
- S2 版本化目标/值/gap/coverage、对象身份及 journal 绑定；动态新增/搜索/保存由实时 JEV 推进，不靠预列业务 operation；缺值只阻塞相关目标，完整索引可扩展。
- S3 局部 baseVersion patch、稳定 ID upsert、依赖闭包失效、无关进度保留；撤销有明确用户证据；旧 patch 不覆盖新答案，格式修复与语义补充单独计量。
- S4 server 语义判断/通用授权准备不派发，一次 token 绑定动作/文档/当前证据；atomic/batch/authorized 共同边界；替代链完备后去 SDK 业务词。
- S5 一个真实请求一个 generation、一个动作一个 span、完整 input/output 与归属；跨 document 保留材料而清旧 handle/token，并明确重新注入前提。
- S6 A冻结Agent/B共享修正Agent/C同材料确定性/D同材料JEV；12类×3探索起点；双方正确 pair 比耗时/调用，全尝试费用÷正确数比成本；C unsupported/D成功只算能力差异。

替代及依据：

- 9/22 中把 gate 问题和动作选择一并复用的策略不能覆盖后续 PLAN/Dispatch/Gate 职责分离；独立 gateEnabled 可用于三种模式，以本轮用户约定及当前协议为准。
- S3 的“局部补充后回 JEV 已完成”仅保留当时证据，TCO 9/28 已复现回答误重规划、PLAN 穿透 ReAct、无进展 patch，TCON-JEV-04/05/08 复开。 补充裁决：9月28日恢复计划已报告机制修复及974/145自动回归；TCO的未实施措辞有漂移，仍开放的是完整真实任务与业务推广验收，不能把历史反例直接称为现存未修。
- S2 早期目标/值结构由 9/24 fieldIntents 与完整动作绑定加强；状态/控制结果不得混入下一动作候选，不能继续字段×值组合。
- 计划中费用 unknown 与尾部“JEV费用补证”须分层解释：JEV 已知小计不等于主模型价格齐全或端到端成本证明，不根据 x 勾选推广。

未闭合：

- 真实 Maycur 法人、同名保存、新建菜单、异步级联、日期、补值/修改 UAT 未完成；Web/App/H5 分开，M4 草稿人工时间至少下降30%另测。
- 内部主模型单价、完整真实费用、代表性任务扩量仍待；保留 No-Go，历史 B/D 28/36对34/36、C/D13/36对36/36仅为计划报告的合成证据。
- 后续恢复修复仍沿 JEV-R1/R3/R4/R5/R6；确认框快捷选项/焦点与任意站点自动跨文档注入独立后置。

证据边界：

- docs/superpowers/plans/2026-09-22-shared-page-execution-jev-autonomy.md
- docs/superpowers/specs/2026-09-22-shared-page-execution-jev-autonomy-design.md
- docs/superpowers/plans/2026-09-24-jev-development-validation.md
- testing/TCO.md
- src/shared/runtime-protocol.ts
- src/server/agent.ts
- docs/superpowers/plans/2026-09-28-jev-recovery-acceptance-repair.md

## 2026-09-24-jev-development-validation.md

来源：[原文](../../docs/superpowers/plans/2026-09-24-jev-development-validation.md)（435行）；处置：JEV-R0～R6 分项实施与验证记录；Task11及9月28日复开项进入明确未完成变更。

去向：[jev-task-material/spec.md](../../openspec/specs/jev-task-material/spec.md), [jev-dispatch/spec.md](../../openspec/specs/jev-dispatch/spec.md), [action-gate/spec.md](../../openspec/specs/action-gate/spec.md), [openspec/roadmap.md](../../openspec/roadmap.md), [jev-recovery-acceptance/tasks.md](../../openspec/changes/archive/2026-10-20-jev-recovery-acceptance/tasks.md), [jev-object-progress-evidence/tasks.md](../../openspec/changes/archive/2026-10-20-jev-object-progress-evidence/tasks.md)。

保留：

- JEV-R0 oracle/归属→R1 PLAN与模式→R2 Dispatch A→R3恢复/Gate/provider→R4投影/观测/B→R5分层测试→R6真实业务；保留TCON-JEV01～12及历史S编号。
- R0 autonomousCorrect要求独立correct、无用户修正、jevAccepted>0且llmRecoverCalls=0；纯确定性成功单列，PLAN/patch成本仍计入。
- menu-dialog按真实保存对象、async-search按稳定选中entity ID核验；variant必须实际改页面/传输，保存后丢结果需真副作用发生再丢回包；证据带源码/SDK/场景/userAnswers/provider/参数hash。
- R1 fieldIntents一意图一valueRef、引用存在且属goal，材料version是修订号；legacy仅机械归一化，无关系就MATERIAL_INTENT_MISSING，不hint猜值。
- R2先绑定对象/字段/值再完整动作候选；只有新鲜绑定+唯一当前目标+机械兼容才decisionOrigin=code；移除goal_state前置，完整响应后再采用。
- R3材料只回同一PLAN patch、stale/surface重观察、provider按401/403/422/429/5xx/timeout/abort/schema分类；sent-unknown重观察对账，低confidence不自动ReAct。
- Gate独立开关、关闭零Gate provider、开启公共派发入口；相同label不同对象/改值/未生效重试不能被签名误杀；低置信新观察仍不确定才询问用户。
- R4问题定向投影保owner/portal/必要约束及可展开省略，一个request一个generation；A/B同材料候选只变问题形状，C仅预算覆盖失败触发。
- R5三层证据矩阵/高置信错误与缺答反例；jev-mode E2E是UI协议mock，jev-observation是真浏览器SDK观察，均非完整provider任务证据。
- R6五至十真实任务、独立持久结果、连续两轮无新增严重回归；正确率不劣、双方正确paired时延、全量cost-per-correct、分类失败与Langfuse链决定推广。

替代及依据：

- Task1～10的勾选和950/145旧计数只保留当时证据；9/28恢复与补值缺陷已复开，不证明新反例通过。 补充裁决：9月28日恢复计划已报告机制修复及974/145自动回归；TCO的未实施措辞有漂移，仍开放的是完整真实任务与业务推广验收，不能把历史反例直接称为现存未修。
- Global Constraints写“项目M0～M6”与项目实际M1～M5/I1/I2身份冲突；按foundation及9/22编号映射保留真实项目编号，不新建M0/M6里程碑。
- “provider超时sent-unknown”须区分模型请求与页面派发：只有页面动作已发但效果未知才需要副作用对账，不能将模型超时等同页面动作已发生。
- R2相对概率近但适用性高可采用应按9/24设计细化为所选完整动作适用性及校准证据；集合存在性正答本身不够。

未闭合：

- Task11真实Maycur/UAT五项未完成；9/25本地复杂组件五字段trace不是生产业务页、不是M3完成。
- TCON-JEV04/05/08恢复/补充/PLANpatch缺陷复开，按9/28 JEV-R1/R3/R4/R5/R6修复，分别完成机制、本地任务和业务推广出口。 补充裁决：9月28日恢复计划已报告机制修复及974/145自动回归；TCO的未实施措辞有漂移，仍开放的是完整真实任务与业务推广验收，不能把历史反例直接称为现存未修。
- 方案B同口径增益、方案C触发条件、费用与全当前provider证据需按实际结果判定；不得仅凭任务勾选宣称胜过A。
- 9/28对象目标/可信进度/相关备值/管理信息外移/问题分责与覆盖增量继续独立追溯，不被旧fieldIntents工作覆盖为已完成。

证据边界：

- docs/superpowers/plans/2026-09-24-jev-development-validation.md
- docs/superpowers/specs/2026-09-24-jev-evidence-dispatch-options.md
- docs/superpowers/specs/2026-09-22-shared-page-execution-jev-autonomy-design.md
- testing/TCO.md
- docs/superpowers/plans/2026-09-28-jev-recovery-acceptance-repair.md

## 2026-09-28-jev-recovery-acceptance-repair.md

来源：[原文](../../docs/superpowers/plans/2026-09-28-jev-recovery-acceptance-repair.md)（233行）；处置：semantic-reviewed: retain contracts; preserve historical version and evidence limits。

去向：[jev-task-material/spec.md](../../openspec/specs/jev-task-material/spec.md), [jev-dispatch/spec.md](../../openspec/specs/jev-dispatch/spec.md), [acceptance-evidence/spec.md](../../openspec/specs/acceptance-evidence/spec.md), [jev-recovery-acceptance/tasks.md](../../openspec/changes/archive/2026-10-20-jev-recovery-acceptance/tasks.md)。

保留：

- 原始事实/包装分离，统一applyPatch；typed issue一次定向修复
- 同错误/事实/语义防空转，正常新事实不耗全局PLAN额度
- 8类完整任务24对、独立oracle、真实PLAN、未知效果/低置信正确分流

替代及依据：

- 旧264定向测试全绿不能作为回归可信证明；不重做已有runner/机制
- 历史未勾选需核代码和报告，不能自动标尚无实现或全部完成

未闭合：

- 原任务1～6未闭合项逐组进入recovery tasks；完整任务与真实业务R6未通过

证据边界：

- 974单元145浏览器历史回归；candidate8有语义失败，REPORT明确真实任务未通过

## 2026-09-21-jev-atomic-execution-design.md

来源：[原文](../../docs/superpowers/specs/2026-09-21-jev-atomic-execution-design.md)（268行）；处置：historical-baseline-retained; valid-invariants-merged; conflicting-control-flow-superseded。

去向：[jev-dispatch/spec.md](../../openspec/specs/jev-dispatch/spec.md), [page-observation-execution/spec.md](../../openspec/specs/page-observation-execution/spec.md), [jev-recovery-acceptance/tasks.md](../../openspec/changes/archive/2026-10-20-jev-recovery-acceptance/tasks.md)。

保留：

- 第3–4节：值来源、操作、依赖、完成证据分开；只采用当前候选句柄，批量独立问题不等于并行写页面。
- 名称去污染不得删除合法隐藏 aria-labelledby；身份与新鲜度分开，空字符串不同于未观察；行重挂载/重排必须重新绑定，不能按label/ordinal套旧完成。
- 每个原语后新观察；owner、readonly与具体动作能力分开判断；成功派发、变化、期望值满足、对象保存和任务覆盖分别核验。
- 第6/7/9节：完整性不由模型自称verified证明；已有值单列，采用/执行/读回与code/JEV来源分开；独立任务oracle、失败成本、未知用量与真实配对。

替代及依据：

- 第1/3节“代码选择固定操作+JEV字段匹配、移除所有next”的操作白名单不能限制当前Dispatch动态子目标；按9/22共享执行及9/23、9/28PLAN/Dispatch职责取代。
- 第5节局部bounded_actions、每操作一次/任务两次修复后锁Agent，以及所有异常临时交通用主模型，均不是当前恢复契约；9/28要求材料问题回同一PLAN、低置信补证据、provider故障技术恢复且不隐式ReAct。
- 第6节取消强制终审只保留“完成须独立证据”的原则，不把旧预算/免终审路径写成所有现任务保证。
- 第9节50%调用/30%耗时/30%成本、一百对等为旧拟议推广门槛；不覆盖现JEV-R6出口，不视为已达成。
- “由Runtime判断业务风险/防重”的表述按用户边界改为独立Gate；SDK只技术观察执行读回。

未闭合：

- JEV-R6真实业务推广仍未满足；9/28当前计划记录机制修复已落地但真实任务验收未通过，候选prompt不是已部署结论。
- 真实中文候选准确率、重复对象、日期/动态行与全成本需现版本独立验证；两条历史trace及早期合成变慢只作诊断，不补造因果或新成绩。

证据边界：

- 全文268行读取，含9/22历史化声明；第5节旧固定预算和第9节明确“拟执行设计”。
- docs/superpowers/plans/2026-09-28-jev-recovery-acceptance-repair.md:1–95 静态读取，含当前执行状态、三层出口与唯一恢复方向。
- openspec/specs/jev-dispatch/spec.md 当前草案；PageRuntime观察/机械边界已单独核代码；本次未跑产品/模型测试。

## 2026-09-21-jev-local-recovery-design.md

来源：[原文](../../docs/superpowers/specs/2026-09-21-jev-local-recovery-design.md)（186行）；处置：historical-diagnosis-retained; evidence-and-locality-invariants-merged; fallback-policy-superseded。

去向：[jev-dispatch/spec.md](../../openspec/specs/jev-dispatch/spec.md), [page-observation-execution/spec.md](../../openspec/specs/page-observation-execution/spec.md), [jev-recovery-acceptance/tasks.md](../../openspec/changes/archive/2026-10-20-jev-recovery-acceptance/tasks.md)。

保留：

- 第4节：完整观察保留、局部候选按owner/surface/真实分组，不能top-N裁剪后声称唯一；180候选/128KiB是资源上限而非token或能力证明。
- 第5节：任务材料与句柄分离；DOM revision不触发整单PLAN，用户补充只影响相关材料，恢复失效句柄和在途请求，旧完成证据重新核验。
- 第6节：仅相关候选/对象/用户事实变化可重新评估，动画/时间/revision波动不能刷新机会，独立字段不被全局退出拖累。
- 第7/10节：调用、采用、派发与确认分开，未知用量不填零；绝对统计快照、防迟到/双计、可读理由、真实配对与独立oracle保留。

替代及依据：

- 第3/6/8节“LLM沿原ReAct接手一个决策再交回JEV”由9/28分类恢复取代；只有内容问题回同一PLAN，观察问题补证据，服务故障不隐式ReAct。
- 同factsVersion两次备值、全run四次、连续两失败冷却30秒再关闭JEV，是历史首版可调策略，不照搬为现恢复总契约，也不得靠放大固定预算掩盖失败。
- 强制最终LLM核对、配置失败自动全程LLM与会话级禁用不是当前默认；明确用户选择Agent是新执行选择且不计JEV自主成功。
- 只存槽位fill_plan及verified不代替当前TaskMaterial主路径、patch baseVersion与真实进展校验。
- 旧建议25%时间/20%成本/60%贡献率是试用目标，不能取代当前R6门槛或被历史39次LLM当唯一基线。
- “Runtime保障业务必填/风险”按当前AgentCore+独立Gate分工收敛，SDK不得据业务语义判断。

未闭合：

- 源会话用户补充后第二次退出原因未记录，应保持未知，不能追写一个确定原因。
- 9/28计划已报告机制修复与部分provider/browser调查，但完整八类任务验收未全部通过，R6业务未执行。
- 真实scope覆盖、中文选择准确率、模型费用和App/H5仍需独立现版本证据；普通Agent ReAct保持原行为。

证据边界：

- 全文186行读取，含9/22历史化说明；第1节明确第二次退出原因未知，第6节是首版设计预算，第10节30对仅筛选。
- docs/superpowers/plans/2026-09-28-jev-recovery-acceptance-repair.md:1–95；testing/TCO.md中旧“尚未修复”与最新计划执行状态有漂移，采用最新具体报告入口并保留历史。
- openspec/specs/jev-dispatch/spec.md 与 openspec/changes/archive/2026-10-20-jev-recovery-acceptance/tasks.md 为迁移去向；未执行真实provider或产品验收。

## 2026-09-22-jev-action-judgment-gate-design.md

来源：[原文](../../docs/superpowers/specs/2026-09-22-jev-action-judgment-gate-design.md)（300行）；处置：semantic-reviewed: retain contracts; preserve historical version and evidence limits。

去向：[action-gate/spec.md](../../openspec/specs/action-gate/spec.md)。

保留：

- SDK机械职责、明确授权下限、动作证据/重复非黑名单、单请求可观测

替代及依据：

- 主模型Gate fallback、不可关闭、同轮Dispatch/gate矩阵复用被独立开关和人工授权取代

未闭合：

- Gate confidence校准与真实误拦/误放行

证据边界：

- 11runs/220观察为旧调查样本，非当前Gate表现

## 2026-09-22-shared-page-execution-jev-autonomy-design.md

来源：[原文](../../docs/superpowers/specs/2026-09-22-shared-page-execution-jev-autonomy-design.md)（284行）；处置：历史目标与架构依据；持续合同进入主规格，旧材料/混合策略按后续裁决收敛。

去向：[jev-task-material/spec.md](../../openspec/specs/jev-task-material/spec.md), [jev-dispatch/spec.md](../../openspec/specs/jev-dispatch/spec.md), [action-gate/spec.md](../../openspec/specs/action-gate/spec.md), [openspec/roadmap.md](../../openspec/roadmap.md), [jev-recovery-acceptance/tasks.md](../../openspec/changes/archive/2026-10-20-jev-recovery-acceptance/tasks.md)。

保留：

- 用户零散输入和中途修改由 AgentCore 持续管理材料，不把执行控制退回外部 Main Agent；任务材料通用且不搬入费用/法人字段。
- 三模式共享机械执行但决策策略独立；Scripted 保留确定性路径，Agent 不强制全计划，JEV 可选择初始计划未列出的实时操作。
- 产品/宿主明确禁止动作仍人工完成；允许的授权执行须满足政策与同意，置信度不能替代授权，M4 草稿终点不变。
- 对象绑定依创建事务、owner、可观察特征，重排/重建重绑定，不能拿行号/同名标签当永久身份；用户改值仅失效相关依赖证据。
- 候选完整索引、scope/游标扩展、原始/展示/省略覆盖；provider选项限制、本地投影、单请求超时与任务期限分开，相关证据驱动恢复，不能全会话 disabled。
- 请求幂等与批内冲突不是业务防重；未知效果先核对、合法重复由语义判断；不生成或运行任意 JavaScript。
- 授权 prepare 无副作用，用户同意与动作/目标/值/影响/范围绑定；等价证据才可重准备 token，拒绝/修改/跨文档不得沿旧 token。
- 完成需覆盖原请求、正确对象当前证据、无未决必需 gap/未知效果；SDK succeeded 不等于子目标满足，运行完成判断也不是测试 oracle。
- A/B/C/D 消融、全部调用分类/成本/等待、正确配对覆盖率、独立动作来源；发布目标50%主模型下降及20%自动耗时/成本下降，不变成运行时限次器。

替代及依据：

- 第2节“旧 planner三operation、SDK仍风险推断、gate未落地”是设计时基线，与同文页首S0～S5实现和后续TCO不同；不把历史问题一概当当前必现，也不抹去已复开缺陷。 补充裁决：9月28日恢复计划已报告机制修复及974/145自动回归；TCO的未实施措辞有漂移，仍开放的是完整真实任务与业务推广验收，不能把历史反例直接称为现存未修。
- JEV决定动作时联合gate、Agent可复用智能判断的策略由后续独立Gate和JEV专用Dispatch取代；gateEnabled关闭不追加替代业务词表。
- goal_state/控制选项前置及字段×值组合由9/24完整动作/fieldIntents合同替代；初始coverage只能防显式遗漏，9/28对象进度/相关备值增量不能降级为普通文案压缩。
- 固定255选项、64k/32k上下文等属于该文provider版本研究背景，本迁移未联网复核，不升级为跨provider通用限制或永久产品阈值。

未闭合：

- 页首仅三类合成结果与实施计划后补12类矩阵不一致：按各自报告时间/范围保留，尚无本次重新执行确认。
- 30个代表任务多次运行、置信区间/尾部证据、中文任务校准与主模型真实成本仍需验证；小样本P95不保证稳定性。
- 真实Maycur及App/H5、M4人工时间、第三方自动注入与确认UI均未由专项自动回归交付；No-Go继续。

证据边界：

- docs/superpowers/specs/2026-09-22-shared-page-execution-jev-autonomy-design.md
- docs/superpowers/plans/2026-09-22-shared-page-execution-jev-autonomy.md
- docs/superpowers/specs/2026-09-24-jev-evidence-dispatch-options.md
- testing/TCO.md
- src/shared/runtime-protocol.ts
- docs/superpowers/plans/2026-09-28-jev-recovery-acceptance-repair.md

## 2026-09-23-jev-dispatch-state-flow.md

来源：[原文](../../docs/superpowers/specs/2026-09-23-jev-dispatch-state-flow.md)（116行）；处置：semantic-reviewed: retain contracts; preserve historical version and evidence limits。

去向：[jev-dispatch/spec.md](../../openspec/specs/jev-dispatch/spec.md), [jev-decision-input-experiments/tasks.md](../../openspec/changes/archive/2026-10-20-jev-decision-input-experiments/tasks.md)。

保留：

- 当前子目标→状态确认→动作选择→SDK读回；JEV封闭选择不生成值
- 机械协议顺序不是业务词路由；不能宣称官方认证最佳架构

替代及依据：

- 每轮两次调用只是易测基线非永久要求；A/B及强读回跳过待实验
- 文末nextMaterial仍混选项是当日代码描述，不代表今天源码

未闭合：

- 状态频率/候选形状/超预算扩展成本实验

证据边界：

- 官方/jev-ultrafast链接为历史研究依据；当前nextMaterial复核为A/B现状

## 2026-09-23-jev-plan-gate-dispatch-optimization.md

来源：[原文](../../docs/superpowers/specs/2026-09-23-jev-plan-gate-dispatch-optimization.md)（189行）；处置：semantic-reviewed: retain contracts; preserve historical version and evidence limits。

去向：[jev-task-material/spec.md](../../openspec/specs/jev-task-material/spec.md), [jev-dispatch/spec.md](../../openspec/specs/jev-dispatch/spec.md), [action-gate/spec.md](../../openspec/specs/action-gate/spec.md), [acceptance-evidence/spec.md](../../openspec/specs/acceptance-evidence/spec.md), [jev-recovery-acceptance/tasks.md](../../openspec/changes/archive/2026-10-20-jev-recovery-acceptance/tasks.md), [jev-decision-input-experiments/tasks.md](../../openspec/changes/archive/2026-10-20-jev-decision-input-experiments/tasks.md)。

保留：

- PLAN去553样例、真实gap局部化与patch保留进度
- Gate独立On/Off三模式所有动作、断服/低置信交用户、拒绝回原提议者
- Dispatch状态/动作分离、含完整动作候选、单次真实请求generation
- 最终独立目标汇总，普通AgentReAct不改

替代及依据：

- 局部valueRefs×字段笛卡尔积被后续fieldIntent有依据绑定优化约束
- LLM局部页面recover保留条款被9/28禁止普通ReAct隐式恢复收紧

未闭合：

- E真实试点/置信校准/成本未闭合，普通Agent对照、GateOn/Off分组

证据边界：

- A～D有历史实现记录，E未闭合；34/36合成非Maycur推广

## 2026-09-24-jev-evidence-dispatch-options.md

来源：[原文](../../docs/superpowers/specs/2026-09-24-jev-evidence-dispatch-options.md)（283行）；处置：目标设计与A/B/C实验安排；保留实际行为契约，未证明收益及细化增量进入后续变更。

去向：[jev-task-material/spec.md](../../openspec/specs/jev-task-material/spec.md), [jev-dispatch/spec.md](../../openspec/specs/jev-dispatch/spec.md), [action-gate/spec.md](../../openspec/specs/action-gate/spec.md), [openspec/roadmap.md](../../openspec/roadmap.md), [jev-recovery-acceptance/tasks.md](../../openspec/changes/archive/2026-10-20-jev-recovery-acceptance/tasks.md), [jev-object-progress-evidence/tasks.md](../../openspec/changes/archive/2026-10-20-jev-object-progress-evidence/tasks.md)。

保留：

- PLAN只理解/备值，Dispatch仅JEV当前动作推进，Gate独立跨模式，Agent ReAct prompt与scripted保持；确认UI后置。
- A完整动作对象值+独立适用性为最小基线；B同state操作题及各操作完整候选题独立fan-out，返回后消费选中分支；C按结构区域检索并保扩展账本，只在预算/覆盖证据触发。
- PLAN values/valueRefs/fieldIntents显式关联，不outcome/hints偷值、不固定业务few-shot；授权生成值需来源，不用每次金额不同作正确性判据。
- 字段绑定首次需语义匹配与存在判断，唯一候选不自动匹配；已知绑定依document/object/intent/valueRevision复用，每次handle新取；重排/remount不按label续绑。
- 三层分离观察事实库/机械可执行动作/本次问题投影；遮挡、未展开、未观察、预算省略不同；保portal、owner、跨目标必要约束；语义裁剪先旁路测误删。
- 动作题不含complete/no_match；has_applicable_action只证明集合存在性，不能证明选中项正确；局部适用性复核针对所选完整动作并独立校准，不能删竞争项抬概率。
- 低置信按覆盖不足/多合理动作/材料缺失/协议缺答/provider限制或故障/已发效果未知分类；同证据不原样无限重问，独立目标继续，旧revision抖动不是进展。
- 完成独立于动作选择且不每轮阻塞；字段值不证明持久对象，复用同证据指纹，整单需覆盖+独立目标证据+无必要gap。
- 实验先60决策快照20开发40留出，模板/会话隔离近重复；12类×3浏览器探索，故障单列，中文单列；主效能先Gate关闭再各组同配置开启。
- 候选召回/后续可达、正确采用覆盖/采用准确/误采用/拒绝率分母固定；所有额外复核扩展/失败计成本；双方正确pair算时延和LLM，全部尝试费用÷正确数；0分母N/A、未知成本unknown。
- ≥50%主模型调用下降、≥20%自动耗时/成本下降、≥80%自主目标比例是未验证探索目标非硬限次；A达标B无可靠增益保A，C只推广获益大页范围，三者不达标保Agent默认/JEV实验。
- 一个provider请求一个generation、阶段/候选/概率/采用/派发/读回全链；切换实验先暂停读回，已发动作不重放，SDK通用修复另留对照版本。

替代及依据：

- 页首“未实施”只表明提案自身未提供本轮执行证明；后续实施计划已有R阶段分项与本地provider证据，不能将整份所有能力一概视为未实施，也不能反向宣称全部目标兑现。
- 9/24替代9/23的状态题阻动作、非材料失败普遍ReAct、字符串hint绑定目标；保留角色/Gate/模式隔离，当前用户约定一致。
- 设计提案未覆盖9/28新增对象可信进度、相关备值与覆盖职责全部验收；这些仍需新变更，不用旧spec当前目标状态掩盖。
- 源码调查中553历史样例与最新PLAN输入不含553分开：不能把生成值一概归固定运行常量，也不能随机改金额伪修复。

未闭合：

- 自动投影语义保留、中文同名绑定、B胜A、C预算增益及真实效能仍需冻结实验；19项目开源对照/外部作者演示不是本项目实测。
- 已知9/28恢复缺陷沿JEV-R修复；当前TaskMaterial为主路径，legacy slots只是兼容，不退回旧状态机。 补充裁决：9月28日恢复计划已报告机制修复及974/145自动回归；TCO的未实施措辞有漂移，仍开放的是完整真实任务与业务推广验收，不能把历史反例直接称为现存未修。
- 真实Maycur/App/H5、主模型费用、业务UAT与M4人工草稿时间未证明；有限样本零错对象不等于零风险，看过heldout调参须换新留出集。

证据边界：

- docs/superpowers/specs/2026-09-24-jev-evidence-dispatch-options.md
- docs/superpowers/plans/2026-09-24-jev-development-validation.md
- docs/superpowers/plans/2026-09-22-shared-page-execution-jev-autonomy.md
- testing/TCO.md
- docs/superpowers/plans/2026-09-28-jev-recovery-acceptance-repair.md

## 2026-09-28-jev-parameter-business-value-optimization.md

来源：[原文](../../docs/superpowers/specs/2026-09-28-jev-parameter-business-value-optimization.md)（178行）；处置：semantic-reviewed: retain contracts; preserve historical version and evidence limits。

去向：[jev-decision-input-experiments/tasks.md](../../openspec/changes/archive/2026-10-20-jev-decision-input-experiments/tasks.md), [jev-object-progress-evidence/tasks.md](../../openspec/changes/archive/2026-10-20-jev-object-progress-evidence/tasks.md), [jev-recovery-acceptance/tasks.md](../../openspec/changes/archive/2026-10-20-jev-recovery-acceptance/tasks.md), [acceptance-evidence/spec.md](../../openspec/specs/acceptance-evidence/spec.md)。

保留：

- 八项用户受阻→参数→行为→oracle→撤回价值链逐项保留
- 可信对象进度先于压缩；近期结果与问题相关值；纯管理信息宿主保留
- A/B/C与阈值分离，candidate_feasible不是Gate，分页/拒选消费一起测
- 60快照20/40、合法动作集合、全尝试成本与单项消融

替代及依据：

- 迁移不意味着方案的新改动/实验已执行；此前只迁JEV预览范围被本轮全项目迁移替代

未闭合：

- 每项收益仍假设；对象证据、输入实验、恢复验收三个change承接全部落地顺序

证据边界：

- 707c仅博查一例且无法确证两条明细保存状态；21项目对照不等于本系统收益

## 2026-09-28-jev-plan-prompt-evaluation.md

来源：[原文](../../docs/superpowers/specs/2026-09-28-jev-plan-prompt-evaluation.md)（117行）；处置：semantic-reviewed: retain contracts; preserve historical version and evidence limits。

去向：[jev-task-material/spec.md](../../openspec/specs/jev-task-material/spec.md), [acceptance-evidence/spec.md](../../openspec/specs/acceptance-evidence/spec.md), [jev-recovery-acceptance/tasks.md](../../openspec/changes/archive/2026-10-20-jev-recovery-acceptance/tasks.md)。

保留：

- 24条初始12/patch8/repair4开发集，语义判定不泄露expected
- 授权生成、对象归属、无依据值、gap真解除，先验证oracle
- 同配置A/B交错3次、8条未调参留出和三层验证

替代及依据：

- 文中runner/候选未实施状态已被后续实现和实验超越；不能照搬候选B为当前生产版

未闭合：

- 当前prompt真实留出质量及完整任务验证；新数据要避免留出污染

证据边界：

- 原数据完整性通过≠模型通过；结合9/28REPORT当前实验结论
