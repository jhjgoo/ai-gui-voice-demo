# JEV PLAN、恢复与验收任务

> **状态：暂挂（2026-10-20）**：用户决定先集中提升普通 Agent ReAct 的填单速率，再重新评估 JEV 模式。暂停本 change 的新增实现与验证；不归档、不调整现有复选框、失败记录或证据。恢复前须基于 Agent 提速结果重新评估 PLAN、恢复与完整验收工作的价值和范围。此状态只记录研发优先级，不改变当前运行时模式、Gate 开关或服务。

> 当前状态（2026-10-13）：本轮修复及完整验证已执行，正常业务57/60、大页12/15；日常重启后三条入口通过，仍有参数拒绝/阶段语义等缺口，旧39/39不代表当前大页已通过。以文末同日范围和[本轮报告](../../../../docs/validation/2026-10-13-jev-large-page-plan/REPORT.md)为准；原R6及总体验收保持开放。

> 历史验证快照（2026-10-12，仅代表当时版本）：PLAN临时ID/限制/阶段合同、空备值参数及人工接管归因修复已实现；原生真实runtime修订版39/39业务通过，重启实际服务3/3通过，已可交用户真实验收。严格材料仍有空value/阶段措辞/理由归因残留，原历史总体验收/R6不因此关闭。完整证据：[本轮报告](../../../../docs/validation/2026-10-12-jev-plan-runtime/REPORT.md)。

2026-10-12 本轮修复与真实验证已执行：[报告](../../../../docs/validation/2026-10-12-jev-page-plan-fix/REPORT.md)。新增/归属变化元素及祖先保留；PLAN改收关联动作回执和前后观察，不透传完成摘要，专用提示词及完成展示修订。1279单元/契约、4浏览器边界、build通过。最终PLAN复核24/24、历史假完成反例12/12拒绝、实际SDK终态复核12/12；原始说明仍4次无据历史断言，初始PLAN11/12。原生JEV两批实际循环均页面12/12、自主完成3/12，结果题unknown未解；223 JEV调用/272 PLAN响应。未切实时入口、未重启常用服务，不关闭原完整验收。


2026-10-12 连续验证补证：[报告](../../../../docs/validation/2026-10-12-jev-complete-verification/REPORT.md)。24次自然PLAN/SDK局部循环最终复核出现重复已完成任务及额外未请求任务；另对未完成观察注入错误完成历史，PLAN 4/8误报完成，移除声明后0/8。后者仅为输入诊断，未作为生产恢复修复。应将可核对执行事实和原需求范围保持纳入现有2.2/4.1，不新增里程碑；当前完整恢复/最终复核验收仍未关闭。

2026-10-10独立结果条件续行：[报告](../../../../docs/validation/2026-10-10-jev-result-conditions/REPORT.md)。主结果与逐项约束分别判定、完整聚合并校验题键；1244单元/契约、5跳过、build及受控SDK4/4通过。真实博查原违反条件3/3假完成变为unknown，正常保留3/3仍满足；留出9/15精确判断，SDK仍6/12，入口低置信及约束未知未解。仅局部候选，实验policy未默认启用；完整自然PLAN循环/R6/观测仍未完成，不新增勾选、未重启。

## Current execution map

2026-10-10：**0/12整项完成**，不否定已有机制子项；原1.1～3.4保留编号并按[新PLAN设计](design.md#local-plan-design)重订出口，新增4.1/4.2。旧三表/patch实现指令不再用于新会话。真实验收使用Bocha，不再以Typesafe可用为前提。历史失败/旧成绩见折叠记录，不能当新协议通过。

依赖：1.1冻结 → 1.3局部任务协议 → 2.2 PLAN与参数4.1 → 对象4.x/参数2.6/2.7 → 参数4.2与本包4.1 → 1.2/2.1/2.3/4.2联调 → 3.x。局部机制测试随实现提交，1.1证据映射可持续补，不先跑完完整矩阵才修代码。证据存于实施时新建的 `docs/validation/<执行日期>-jev-local-plan/`，同时链回[TCO](../../../../testing/TCO.md)；当前仅为计划路径。

2026-10-10实施记录：[局部PLAN及原语探针报告](../../../../docs/validation/2026-10-10-jev-local-plan/REPORT.md)、[执行记录](../../../../docs/validation/2026-10-10-jev-local-plan/LEDGER.md)。新任务schema/版本/repair/三个PLAN出口及Score适配已实现为模块；真实PLAN对照仍有约束语义失败，controller与新Dispatch尚未接入。普通Agent/SDK/Gate/Choice阈值不变，未重启；本次没有整项任务达到出口，checkbox保持原状态。

2026-10-10续作：[局部Dispatch与SDK边界报告](../../../../docs/validation/2026-10-10-jev-local-dispatch/REPORT.md)。controller新增先选工具再组装动作参数的入口，修复portal归属证据遗漏；最终开发描述的固定输入12/12、真实博查→SDK边界9/9，保留中间3/9退化。PLAN候选未采用，实时会话尚未切新入口，Score/Noul消费及完整循环未完成；没有新整项达到出口，完成数与checkbox不变，未重启。


2026-10-10原语消费续作：[Score/Noul及操作后验证报告](../../../../docs/validation/2026-10-10-jev-local-primitives/REPORT.md)。实现工具选择后的Score/Noul独立消费、同实例锚点续接、原生已选标签和跨对象结果证据；普通Agent/SDK/Gate不变。真实博查留出Noul21/24、Score9/12；冻结PLAN→真实SDK→结果确认最终6/9，入口仍3/3重复提议点击。全量1233单元/契约通过、5跳过，build通过；完整循环、实时入口、自然PLAN与R6未验，不新增勾选，显式实验policy未成为默认，未重启。所有390次实际原语/浏览器逻辑调用及失败保留。


2026-10-10结果证据续行：[报告](../../../../docs/validation/2026-10-10-jev-route-outcome/REPORT.md)。补首次静态文本及结果题执行前观察，增加真实可编辑入口和wire断言；1235单元/契约、5跳过，build及受控SDK4/4通过。最终真实博查6/12：输入/下拉6/6，两个入口6/6首次路由低置信（新增文本退化保留）。同后态不同前态的保留约束违反反例仍3/3假完成，独立限制题/变化对照仅unknown，候选不采用、policy不默认启用。普通Agent/SDK/Gate未改，实时入口及全链验收未完成、不新增勾选、未重启。


## 1. 基线、输入和局部任务协议

- [ ] 1.1 冻结原任务和新协议的可还原版本。（JEV-R0、TCON-JEV-06/09/10）

  保存dirty源码/SDK/prompt/schema/provider实际model/Gate/config及原始失败，不只HEAD。将旧1～6恢复行为映射到新initial/replan/repair/Dispatch位置；核对29份旧证据相容范围，不能以文件存在认证当前版本。产出逐场景旧证据可复用/需重跑表和实际命令。

- [ ] 1.2 接纳真实回答与主动修改并正确恢复。（依赖1.3、4.1；Explicit task amendments reach the dedicated planner、Versioned local revision；TCON-JEV-05/08/09）

  修改现有agent/controller的pendingAnswer/amendment/resume消费接新批次；真实问题快捷项/自由回答/主动修改分别处理，不能把amendment当授权。保留取消、过期、重复、三轮回答、迟到PLAN及暂停竞态，记录投递≠接纳≠已应用。对齐SDK已有协作入口，不做确认UI重设计。
  `npx vitest run tests/jev-agent.test.ts tests/jev-fill-controller.test.ts` 与对应e2e；真实Bocha/PLAN链证明回答接纳、旧批停止、新批实际写对对象，未修改对象独立oracle不变，未触发不能计通过。

- [ ] 1.3 实现最小局部任务批次schema及接纳/repair合同。（Dedicated semantic planning、Explicit field intent and value provenance、Typed validation before dispatch；JEV-R1/R3、TCON-JEV-02/04/08/09）

  在现有材料模块或紧邻小模块实现 `tasks[{target,intent,value?,constraints?}]`，批次/任务/用户事实/观察版本由宿主补。target只可引用本次观察，入口锚点可合法指向结构控件；不让模型输出ID/三表/全目标patch，不从intent猜value。schema/引用问题交同一PLAN定向repair，执行前检查版本。保留旧材料读取为4.2迁移使用，禁止暗中从新任务重建业务引用图。
  `tests/task-material.test.ts`、controller测试红绿：缺值输入/合法纯动作、目标不存在/入口合法、迟到旧批、两个对象同名异值、生成来源未知不能伪造、repair不删任务。命令 `npx vitest run tests/task-material.test.ts tests/jev-fill-controller.test.ts`。出口是协议可执行与禁止非法派发，语义完整性由2.2另验。

## 2. 模型语义、恢复和观测

- [ ] 2.1 实现新循环的可恢复失败归属。（依赖参数4.2、本包4.1、对象4.x；Recovery acceptance proves the triggered path；JEV-R2/R3/R4、TCON-JEV-04/09）

  低置信可补观察，补证仍无法语义判断回PLAN；网络/451/402/协议失败只走技术恢复；已发未知效果先对账。固定scope错位、尾部入口、异步搜索、同输入路由忙循环、完成未知但动作有据、丢回执的真实组件反例，再修共同控制流。合法重复/真实新事实可继续，不能业务词黑名单或固定次数止损。
  运行controller/client/e2e对应测试，并真实Bocha触发低置信→新证据或PLAN有效调整→实际继续；故障注入分组证明页面副作用计数不重复、确未执行时可再决策。保留所有错误/等待，不能计正常任务成功。

- [ ] 2.2 简化专用PLAN prompt/function schema并重建语义评测。（依赖1.3；Dedicated semantic planning、Values and gaps follow user intent、Natural-language task acceptance includes real planning；JEV-R1/R5、TCON-JEV-02/05/08/12）

  `jev-plan-prompts.ts`按设计四段职责重写，initial/replan/repair同一合同；工具参数只有局部任务，不要求PLAN选宿主判断工具。输入补原请求/有效修改/精简观察/实际前批结果和handoff，完整日志不盲灌。真实缺值才问，授权生成由PLAN备值且记录来源，无固定553等业务答案。普通Agent prompt逐字hash不变。
  复用 `scripts/evaluate-jev-plan.ts`、`tests/jev-plan-eval.test.ts`；保留24原始开发输入重标新合同，不拿旧prompt+新schema作不公平基线。checker先注入遗漏名称、错误target、跨对象串值、虚构缺口、错终点、授权句入value反例，接受合理不同拆法和滚动后续任务；schema/覆盖/语义分报。基线与候选同模型/配置交错各3次；≥8未参与调参留出各3次，人工可复核原需求，不让模型自报coverage当expected。
  先非live检查排程，再用现有runner `--live --dataset <冻结数据> --repeats 3 --out <新结果目录>`（执行前核对CLI）；保存全部调用与失败。真实自然语言→PLAN→Bocha→SDK至少包含纯动作、两对象、缺值续行、授权生成与局部新页面，未触发JEV明确列失败阶段。完整2.2语义要求未满足仍不勾选。

- [ ] 2.3 对账PLAN与工具循环观测及恢复责任。（依赖参数4.3；TCON-JEV-06/10、JEV-R0/R4/R5）

  复用observer，PLAN initial/replan/repair、JEV路由/参数/Score/Noul、SDK与Gate各自可定位；一次HTTP一个generation，started/completed合并生命周期，I/O去敏但可审查。错误、无实际调用、拒采纳和实际效果不可混同。单元缺响应/重复结束/过期回包后，再真实Langfuse回读与raw请求逐项对账，普通Agent无JEV PLAN/Dispatch，Gate on/off语义独立。与参数4.3共用证据，不重复造runner。

## 3. 完整任务与业务推广（原标准保留）

- [ ] 3.1 完成原八类×3正常任务配对与十二类差集。（依赖1、2、4及参数/对象新链；JEV-R5/R6、TCON-JEV-12）

  八类为完整两对象、缺值多轮补充、授权备值、修改、表面错位、动态搜索层级、对象重建、暂停恢复竞态。Agent/JEV同初态交错24对/48arms，JEV正常任务24/24符合各自独立oracle才达到本地出口；故障等待另组。实际触发及JEV语义决策采用有证据，纯确定性成功分列，普通ReAct代做不计自主成功。
  Bocha为真实主验收，provider/模型/阈值冻结；Typesafe兼容另列，不跨provider合并。参数十二类和旧JEV臂按相容证据复用、补差集，同run不重复计成本。固定正确PLAN仅隔离Dispatch，不能替自然语言；所有首次失败保留。

- [ ] 3.2 验证普通Agent、scripted与共同执行边界。（可提前跑受影响回归；完整出口依赖3.1；TCON-JEV-01/06/09、TCON-REQ-01/TCON-AUTH-01）

  Agent prompt与ReAct控制流不变、scripted无新PLAN；Gate On/Off、授权拒绝返回原提议者、低置信/不可用人工授权保持原合同。共用SDK空必填/终点/稳定前缀首异常停止等原F4～F6回归保留；不以“无业务风控”删除纯机械保护。运行适用unit、browser、`npm run build`，实际SDK hash与环境记录。重启不算行为通过。

- [ ] 3.3 完成授权业务R6及两轮回归。（依赖3.2；JEV-R6）

  原授权业务5～10条代表任务与两轮，Bocha/Agent同信息同终点。正确性不低于Agent、无假完成，自主须有真实JEV采用且无执行性ReAct；双方正确配对耗时更优，全尝试每正确任务成本不劣。PLAN重规划不计普通ReAct接管，但成本全计；Gate与真实观测有效。费用/环境证据缺失或失败保持实验，不能用本地24/24代替R6。参数50%/20%目标另报。

- [ ] 3.4 对账规格、证据与采用/回退。（依赖3.3；JEV-R6）

  Requirement/Scenario→任务→run→oracle逐项索引，更新TCO与验收记录，原始失败不删。OpenSpec strict、migration校验只报告文档结果；仅实际通过后同步/归档主规格。部分交付单列，未完成保持active。

## 4. 批次生命周期与兼容

- [ ] 4.1 实现批后全局复核和同一PLAN重规划。（依赖1.3/2.2，与参数4.2/对象4.1联调；Versioned local revision、Batch progress review、No semantic repair；TCON-JEV-02/05/08/09）

  controller/agent JEV分支接非空批次、现有ask-user、现有finish三个互斥出口；全批完成必须携带原需求、有效事实、实际结果和当前观察回PLAN，不能队列空即finish。下一批替代未执行旧指令，用户修改后停止消费旧响应，未知执行先对账。
  原恢复上下文记录障碍与输入/证据：字面相同由指纹识别，仅改措辞的进展由相关新事实/结果或JEV独立语义问题确认；无有效调整保留进度交用户。不建全会话固定次数/字符串相似业务规则。
  测试批内多动作只需一次PLAN、批后遗漏任务仍补下一批、同局部弹窗无需重规划、真实新任务面交PLAN、同字段不兼容终值回PLAN而合法顺序改值可继续、同问题无进展不无限往返、第五次真实新事实不受限、重复措辞和有效改义成对。运行controller/agent及真实e2e，记录完整角色链，独立核用户原始终点。无数据证明的“PLAN最终说完成”不能过oracle。

- [ ] 4.2 实现旧材料会话兼容与新协议回退边界。（依赖1.3/4.1；Legacy material lacks explicit binding intent、Late patch；TCON-JEV-04/05/09）

  显式区分旧TaskMaterial与新局部批次；旧记录可读/回放，恢复时未决效果对账后由新PLAN看原需求/当前页面重新规划。不直接将旧引用图猜译成新target；原需求丢失则保留现场请求补充。旧A/B仅冻结比较臂，不新增产品模式/常驻开关。
  旧会话含已完成项、待执行项、未决动作、迟到patch、新用户修改五种序列与新会话正常例；记录迁移后对象数量/值/无重复副作用和回退版本补丁。现有controller/agent材料测试通过且真实SDK兼容序列可复现才完成，不能只做JSON迁移测试。

<details>
<summary>原任务正文与全部证据（保留原编号/当时状态；实施以当前清单为准）</summary>

# Tasks：恢复与验收

2026-09-29搜索链路：修复editable combobox输入候选、query/选择读回、同值选项SDK提前跳过和收起后重展开；37浏览器、1055单元（5跳过）及构建通过。真实两变体各3次仅2/6完整，其余为1次PLAN虚构page_evidence gap与3次input/click概率分散；原阈值不变，全部任务状态保持。[报告与全部原始结果](../../../../docs/validation/2026-09-29-jev-editable-search/REPORT.md)。

2026-09-29完整场景查漏：现有18项SDK冒烟全部通过，但debug真实PLAN/JEV/SDK仅5/15完整；原补值成功未触发真实gap回答，测试修正后独立3/3通过（真实问题ID→resume→fill_plan_patch）。已定位PLAN终点/虚构缺口、搜索input候选缺失、主动修改被gap校验拒绝等断点。产品src本轮未改；参数仍7/9、对象5/8、恢复0/10，完整矩阵保持开放。[证据](../../../../docs/validation/2026-09-29-jev-matrix-audit/REPORT.md)，[覆盖差集](../../../../docs/validation/2026-09-29-jev-matrix-audit/COVERAGE.md)。

2026-09-29多form入口修复：移除预算内多form数量前置拒绝，保留祖先/对象/阈值；真实链旧0/3，新9/9。coverage字段说明对照21/24→23/24结构有效；最终多form9/9，PLAN修复6/9→1/9，残留失败保留。最终菜单1/6；1047单测（5跳过）、29浏览器、构建通过。未通过完整矩阵/新留出/R6，不提前关闭任务。[证据](../../../../docs/validation/2026-09-29-jev-multiform-plan-contract/REPORT.md)。

2026-09-29按用户授权完成PLAN→材料/patch→Dispatch→SDK局部约束链：专用提示词/约束合同、同名候选保留、命令标签、约束修订局部失效和当前结果核对。最终真实PLAN/Typesafe/SDK初始9/9、范围修改3/3，含1次初始PLAN格式修复；1046单测（5跳过）、27浏览器、构建通过。全部开发失败保留；完整矩阵/新留出/业务推广未通过，普通Agent/SDK/Gate/阈值不变。[证据](../../../../docs/validation/2026-09-29-jev-plan-chain/REPORT.md)。

2026-09-29用户已确认按[范围审查](../../../../docs/validation/2026-09-29-jev-plan-scope-review/REPORT.md)纠偏：参数优化覆盖专用PLAN→材料/patch→Dispatch→SDK读回。下方“材料扩展待确认”等执行记录仅是历史状态，不再是当前阻塞；普通Agent ReAct、SDK业务中立、独立Gate和采纳阈值保持不变。

2026-09-29异常观测修复：高置信candidate_feasible=none不再误标LOW_CONFIDENCE，改NO_CANDIDATE；执行阈值不变。benchmark超时退出前等待遥测，独立2秒grace防拖延硬截止。真实子进程红绿、1024单测（5跳过）及构建通过；受控HTTP/真实SDK/Langfuse四分支8个generation逐项对账，非真实模型业务验收。材料合同扩展仍待确认，任务不提前勾选。[证据](../../../../docs/validation/2026-09-29-jev-observation-recovery/REPORT.md)。

2026-09-29显式进度消融：84次固定请求两臂均42/42（39动作支持、3正确拒绝），删progress输入token少5.67%但无时延收益；真实SDK两臂各18场景行为相同，另12次JEV调用。四条路径无模型；保存实际成功但controller仍需观察。仅导出现有benchmark两个helper，生产参数/PLAN/Gate/阈值不变；单候选、受控材料不作完整业务验收，3.x保持开放。[证据](../../../../docs/validation/2026-09-29-jev-progress-ablation/REPORT.md)。

2026-09-29动作契约与续跑补证：48次PLAN对照中候选结构20/24、基线23/24，原授权任务候选3/3生成gap，未采用且生产prompt不变。评测修复按两臂配置追加repairSuffix、增加独立counts检查；JEV授权回答不再改变taskInput触发重建PLAN，旧真实SDK反例PLAN=2，新为1且material不变。1020单测、26浏览器和构建通过。真实授权3尝试：2次Dispatch低置信、1次Gate超时+总截止记录不完整；超时远端当前只见PLAN。材料扩展仍待确认，不提前勾选。[证据](../../../../docs/validation/2026-09-29-jev-plan-action-contract/REPORT.md)。

2026-09-29约束取证与Gate修复：已证明相反request约束可生成相同Dispatch wire，旧request在patch后保留；goal.constraints材料扩展待用户确认，尚未修改PLAN/schema。修复Gate刷新句柄、低置信尝试key、Langfuse generation ID冲突及日志采集开关；1018单测、24浏览器与构建通过。真实Gate运行仍等待授权；授权fixture在PLAN层生成gap，未命中Gate。最终远端8/8唯一generation且I/O对账通过；不计完整业务验收、不提前勾选。详见[本轮证据](../../../../docs/validation/2026-09-29-jev-constraint-flow-and-gate/REPORT.md)。

2026-09-29下一步题意/状态取证：本地候选使用实际expanded状态及下一次交互题意；固定输入39/54→51/54，但真实A菜单0/6、B菜单0/6，双对象3/3，2.4继续开放。PLAN开发71/72结构有效（另有1条语义失败）、新留出20/24，均未完整语义验收；观测回读仅闭合A/Gate Off正常与低置信两个样本。详见[本轮证据](../../../../docs/validation/2026-09-29-jev-criteria-and-contract/REPORT.md)。

2026-09-29后续进展：PLAN 新建数据/已有定位的角色说明已作为本地候选接入；无归属 menuitem 不再被过滤。双对象两批 2/3、3/3，菜单修复后 0/6，完整验收仍未通过。994 单元/契约、22 浏览器回归及构建通过；原开发集补检查暴露精确值与终点错误，case16 测试依据冲突单列。保持 0/10，详见[后续证据](../../../../docs/validation/2026-09-29-jev-plan-role-and-menu/REPORT.md)。

2026-09-29执行补充：2.2新增对象值组checker与9输入×2臂×3次真实PLAN对照；candidate仍漏名称，未采用、未结题。2.3实际读回正常1PLAN+4JEV generation，其他分支未补齐。保持0/10。[本轮证据](../../../../docs/validation/2026-09-29-jev-entry-and-completion/REPORT.md)。

2026-09-28状态见[进度核对](design.md#progress-review)。原始29份证据与7项当前源码/构建hash已核验，机制并非全未实现；现有模型/完整任务证据仍不足。保留原10项ID、原任务1～6映射及JEV-R/TCON；以下命令/步骤是后续执行要求，本轮未跑。

2026-10-09：2.1/2.3未知回执切片修复及审查反例已落实；SDK五组副作用回放通过，最终1092单元/契约（5跳过）、40浏览器回归及构建通过。真实模型6次全在PLAN追问处等待，JEV/丢回执分支0命中；未取得该故障的远端Langfuse读回。保持0/10，后续仍需2.2/3.1完整出口。[版本、失败与报告](../../../../docs/validation/2026-10-09-jev-unknown-dispatch/REPORT.md)。

## 1. 核对与宿主恢复

- 历史任务 1.1（当时未完成）：完成原任务1～6的实现/证据映射与运行冻结。（JEV-R0；两条新增Requirements）

  已完成历史报告/hash和主要controller源码核对。补齐每个修复分支→测试名称→实际run→当前文件版本→未测项；冻结整个受测依赖、prompt/schema、模型/thinking/provider、SDK bundle、Gate和环境，而非仅HEAD。**出口：** 可复现manifest及原始失败均保留；区分当前源码相符的历史证据和本版本新增验收，不重造已有runner。

- 历史任务 1.2（当时未完成）：验证真实user.answer/resume生命周期。（原任务1；JEV-R1/R3；TCON-JEV-05/08/09）

  1. 在 `tests/jev-agent.test.ts` 和 `tests/jev-fill-controller.test.ts` 核对已有三轮补充/选项/自由回答路径，缺项补反例；真实answer必须进入pendingAnswer→专用PLAN patch→apply→继续执行。
  2. 在现有 `tests/e2e/jev-mode.spec.ts` 或回答组件已有e2e入口验证取消/过期/重复回答、迟到patch、暂停后恢复。断言事实只接受一次、旧baseVersion不覆盖新事实、展示包装不变成内容。
  3. 复用对象包局部失效检查，只相关目标受影响；独立核对恢复后页面对象值及副作用数量。记录补充前/回答身份/patch/恢复动作链，不能用直接调用applyPatch替代真实resume。

  **出口：** 三轮真实协作能继续，取消和竞态不误写/重复派发；运行对应vitest/e2e并保存实际命中。

- 历史任务 1.3（当时未完成）：验证材料边界与语义进展。（原任务2/3；JEV-R1/R3；TCON-JEV-04/08/09；Explicit field intent and value provenance）

  1. 复用 `task-material.ts` 校验及 `patchMaterial/applyPatch`，在 `tests/task-material.test.ts`、controller/agent现有测试中覆盖非法引用、待写值只藏hints/outcome、跨对象intent/value错配。非法材料触发issue，修复前execute为0，修复后才继续。
  2. 覆盖同错误、revision-only、措辞变化、A→B→A无进展、第五次合法新事实；同时有真实相关字段修订的正常例。不得以递增版本算进展或按全会话次数拒绝正常用户信息。
  3. 记录每个issue、PLAN/patch调用角色和execute次数；普通ReAct不得执行性fallback。发现缺陷先让旧实现检查失败，再在共同入口修复。

  4. 增加并验证goal.constraints来源、边界及兼容合同：旧材料缺省可读，patch省略保留、[]显式清空、新数组替换；约束变化触发现有局部失效/语义进展，不被当成revision-only。该子项先提供给参数2.5和对象2.3。

  **入口：** `npx vitest run tests/task-material.test.ts tests/jev-fill-controller.test.ts tests/jev-agent.test.ts`。**出口：** 所有反例有触发证据及正常邻例；协议通过不等于PLAN语义评测通过。

## 2. 证据恢复与模型质量

- 历史任务 2.1（当时未完成）：验证可继续观察的恢复链。（原任务4；JEV-R2/R3/R4；Completion and action choices are separate）

  1. 使用真实组件复现表面/弹框错位、动态搜索、尾部“新建”入口、低置信后可消歧、全部候选不适用与高置信错误。fixture必须真的触发下拉加载/portal或所声称的分支，不用伪造最终observation替代全部路径。
  2. 对齐对象包读回修复后验证：完成未知但下一动作有据可推进，动作也无据则观察/等待；新证据恢复后可继续、没变化不忙循环。none分页仍可到后续正确候选，不降confidence凑通过。
  3. SDK动作发出后丢回执的故障组，用页面真实副作用计数证明先对账；已生效不得重发，未生效重新决策，未知等待。provider超时/协议错误按技术类别处理，不送PLAN生成内容。
  4. 修通用组件观察问题时记录共享SDK影响，交3.2回归；对象归属判断修复只由对象包做一次。

  **出口：** 每条失败有“实际命中→责任层→新证据→恢复/等待→独立结果”；正确等待不占正常任务成功数。

- 历史任务 2.2（当时未完成）：收敛PLAN语义并补新留出。（原任务1/2/6；JEV-R1/R5）

  2026-10-09执行：[首轮落地](../../../../docs/validation/2026-10-09-jev-task-to-question/REPORT.md)。两轮同输入prompt对照后采用第二候选进入开发验证；原创建6次真实浏览器均不再虚构gap并进入JEV，但provider451阻断全部执行。新增8例留出共24次候选显式检查21/24，仍有无值field_state与repair丢真gap；真实回答/patch续行未触发，不关闭本任务或完整语义验收。

  **2026-10-09下一切片：** 按[参数设计Step 1](../2026-10-20-jev-decision-input-experiments/design.md#step-1--plan交付什么什么不应成为gap)修正“任务→有据材料”接口。先固定最新6次失败实际payload/错误gap及相反样本，确认checker既拒无据追问又拒无依据清空真实gap。复用prepareOnce、专用initial/patch/repair和现有detail字段；相同输入对照指令/工具说明，必要页面事实缺失另立单因素，不把输入与prompt同时改变后归因给其中一个。将pure action、真实缺值、用户已给但页面未显示、授权备值和补充后旧约束消退纳入真实模型评测。局部出口需要自然语言经真实PLAN推进Dispatch的记录及真缺值正确询问/回答续行的独立反例；未触发JEV必须如实报告。该局部出口供参数2.6/2.7集成使用，不能提前勾选整个2.2、替代下述新留出或完整验收。

  1. 复用 `scripts/evaluate-jev-plan.ts`、`tests/jev-plan-eval.test.ts` 和24条开发输入（12initial/8patch/4repair）。先以null valueRef、遗漏用户需求、授权估值句入值、字数超限、混淆只填/保存验证checker会拒绝；合法不同拆法应接受，不锁定唯一PLAN JSON。
  2. 先对齐真实PLAN的initial/patch/repair输入、工具schema与消费者：约束进入当前goal.constraints，禁止只留在request；新建数据、已有定位、用户终点、授权生成、纯动作和真实gap分清。最小修改 `src/server/jev-plan-prompts.ts`，不得加入553/票据等case答案；仅改JEV PLAN。冻结候选后同模型/thinking/数据交错每条3次，报告结构、引用、覆盖、语义和原始失败分别的结果。
  3. 新增至少8条未参与调参的任务，按原dataset格式保存并hash；旧留出已见过，作为回归而非盲测。评估时expected不发送给模型，语义人工复核保存依据。
  4. 入口示例：`node --env-file-if-exists=.env --import tsx scripts/evaluate-jev-plan.ts --live --dataset <冻结数据路径> --arm candidate --repeats 3 --out <新的结果路径>`；实际candidate-key/model/thinking随记录明示。先不带live核对排程；dry-run不计模型验证。

  **出口：** 新留出及实际模型语义结果达到声明行为，所有失败保留；若仍有null引用/遗漏/终点错误不得因schema比例高而结题。与参数2.5共用原始用户需求/目标约束/实际wire/页面oracle对账；提示词、材料和消费各自记录贡献。相反约束和途中修改、两对象、授权生成及纯动作必须进入评测，新schema对照需兼容，不把旧prompt+不兼容schema当公平基线。

- 历史任务 2.3（当时未完成）：补齐实际调用及恢复观测证据。（原任务5；JEV-R0/R4/R5；TCON-JEV-06/10）

  1. 复用 `model-observer.ts`、controller诊断、agent展示；核对一次HTTP只有一个generation，input/output完整而去敏，started/completed为同生命周期而非两个“调用”。状态响应、controller采纳、SDK执行分开解释并可关联。
  2. 分别走PLAN initial/patch、Dispatch A/B、Gate开启/关闭以及技术失败/无provider调用分支，从Langfuse实际读取与原始请求逐项对账。内部确定性动作没有JEV调用应显示原因，不能造空generation。
  3. 运行 `npx vitest run tests/model-observer.test.ts tests/jev-agent.test.ts tests/jev-fill-controller.test.ts`；对重复结束/缺response/拒采纳做反例或局部变异检查，随后保存真实读回的trace/observation引用。

  **出口：** 人能回答“谁请求、看了什么、答了什么、为何采纳/拒绝、执行后如何”；历史1PLAN+2JEV样本不能替代所有新分支。

## 3. 完整任务与推广证据

- 历史任务 3.1（当时未完成）：完成原八类×3正常任务配对。（依赖1、2及对象共同机制；原任务6；JEV-R5/R6；TCON-JEV-12）

  1. 先按[验收条件](design.md#validation-and-dependencies)验证独立oracle：要求保存/只填不保存、只搜索未选实体、交换对象/重复创建/迟到覆盖均能区分。别用controller或模型自报完成作判定。
  2. 对照原恢复计划八类：完整两对象、缺值多轮补充、授权备值、修改、表面错位、动态搜索层级、对象重建及暂停恢复竞态。逐类映射当前runner/fixture，缺项先补真实交互，不把现有`--case all`冒充完整矩阵。
  3. 从自然语言和UI实际模型配置跑Agent/JEV同初态交错24对/48arms，记录真实PLAN、provider、SDK及用户补充。预声明哪些子目标需要JEV判断，核对实际采用；确定性成功单列、普通ReAct执行接管不计自主成功。
  4. 故障另组保留命中证据，等待不占24次正常完成。指定机制反例及当前JEV24/24符合用户终点才达到本地出口；修复后重跑受影响项及固定完整集，所有首次失败不删除。

  5. Typesafe完整矩阵与Bocha兼容证据分开：复用 `tests/jev-client.test.ts` 的协议/错误分类回归，对同一冻结输入做真实Bocha smoke并记录实际model/响应/费用；smoke只证明有限兼容，要声明业务等价须重复完整矩阵。未执行时明确保留缺口。

  **出口：** 24对原始记录、每次独立对象/终点证据、各类错误与实际JEV采用；把可复用run及差集供参数包十二类使用，不能八类代替十二类。

- 历史任务 3.2（当时未完成）：验证模式和共同执行边界未退化。（依赖3.1；TCON-JEV-01/06/09、TCON-REQ-01/TCON-AUTH-01）

  核对Agent prompt逐字hash与ReAct控制流、scripted无JEV PLAN、Gate On/Off。显式覆盖[审计F4～F6](../../../migration/README.md#contract-enrichment-follow-up)：三模式授权拒绝返回原提议者；Agent空必填/用户终点/ready判断；稳定批量前缀和首异常停止（Gate关闭也有效）。复用现有测试，不足再补区分性反例；运行适用单元、`npm run build`和浏览器回归，记录实际SDK加载hash及跳过原因。**出口：** 共享变更影响已验证，不靠更改普通Agent prompt消除对照差异；重启只证明版本加载。

- 历史任务 3.3（当时未完成）：完成授权业务R6及两轮回归。（依赖3.2；JEV-R6）

  在明确授权的业务环境执行5～10条代表性任务和两轮回归，按[推广出口](design.md#rollout)对账正确性、自主性、端到端时延/每正确任务成本、错误分类、Gate授权与观测。Agent与JEV信息/终点相同，成本含失败和PLAN修订；价格未知或无实际JEV采用不能宣布收益。普通PLAN patch与执行性ReAct分别统计。**出口：** 各项业务证据满足才推广；无环境/授权或失败保持未验证，不用本地24/24代替。

- 历史任务 3.4（当时未完成）：更新事实与交付范围。（依赖3.3）

  对两条Requirements每个Scenario建立任务/run/实际断言映射，更新唯一TCO既有增量和实施报告，保留历史失败；运行 `openspec validate --all --strict --no-interactive`、`python openspec/migration/check.py`。只有本change行为与出口有证据才同步归档；部分机制可记录已交付，未验收的完整任务/业务出口继续active。**出口：** 状态、证据版本、主规格一致，不将“文档齐全”写成“产品完成”。

2.2本轮细化：按design的Gap contract follow-up比较gap工具说明与真实阻塞行为，保持系统prompt/阈值，真缺值和patch邻例不可退化；page_evidence调度冲突沿2.1补机制与真实任务验证，不把schema通过当业务完成。

2.2兼容修复子项：initial/repair/patch在已有thinking配置下采用provider支持的工具选择方式；源头runOptions→controller和benchmark必须对齐，auto仍强制验证输出，不修改默认模型/thinking。以HTTP400复现、替身红绿、真实provider/SDK、普通Agent隔离为出口，语义评测和完整矩阵继续单列。

2026-09-29本轮证据：[页面取证/候选参数/PLAN兼容](../../../../docs/validation/2026-09-29-jev-gap-effect/REPORT.md)。未勾选额外任务；局部模型样本不能替代完整矩阵、语义审查与R6。


2026-09-30同向决策已接入，1071单测/40浏览器/build通过，实际debug全链仅20/45完整；仍有PLAN终点/虚构gap、保存/完成低置信等失败。Langfuse v2回读27/27 generation I/O匹配；所有原始失败与未采用prompt/model候选保留。[本轮证据](../../../../docs/validation/2026-09-30-jev-staged-requests/REPORT.md)。3.1/3.2保持开放，不以工程通过或小样本6/6关闭；无重启/部署/提交。


2026-10-01继续实施：2.1先红绿修复完成题LOW_CONFIDENCE错误跳过当前目标，独立动作判断仍须通过原阈值，保留陈旧/拒绝/未知副作用反例。2.2冻结错误终点与虚构gap输入，先验checker再比较明确结果分类合同，模型与schema固定、原始失败保留；1.2核对真实修改入口与故障触发后再闭合3.x。详见design末节，整项状态不提前关闭。


2026-10-01续行证据：[完成链路修复与最终矩阵](../../../../docs/validation/2026-10-01-jev-completion-chain/REPORT.md)。完成未知不再跳过独立动作；按实际证据抑制同题重问，后页候选仍可达；完成输入补当前goal最近已验证动作。1081单测/40浏览器/build通过。固定完成输入12/18→16/18，PLAN合同候选23/27→25/27但仍虚构gap，未采用。最终源码debug仅23/45完整（中间版本另批29/45），两批原始失败均保留，不声明稳定增益。延迟搜索排序选click后效果未出现、保存弃权、补值后旧约束及主动修改入口继续开放；不关闭本包任何额外任务、不重编号。

最终矩阵P1补证：丢回执变体第3次实际触发后再次派发相同点击，应用计数2却ready_for_submit；不能归入未触发。先由恢复2.1/2.3修复未决副作用重发及unknown误标not_sent，独立回归保护合法后续动作，不按业务名增加黑名单。完整证据见上述报告。

### 2026-10-09 博查复测后的 PLAN 完整性修复

用户已授权继续。沿本包2.2及参数2.6/2.7，不新增里程碑。博查12轮仅3轮完整，证据见[博查报告](../../../../docs/validation/2026-10-09-jev-task-to-question/BOCHA.md)。先对照现用与候选共用PLAN prompt：用户提供的新对象区分内容必须成为备值，已有对象的定位内容不生成额外编辑；未知页面不生成plan/user_fact占位gap。检查initial/patch/repair，候选先离线评测再接入，保持工具schema、主模型、采纳阈值和SDK不变。

本轮出口：真实双对象完整名称/金额，纯创建无虚构缺口，真缺值保留询问，真实回答经patch保持未改值并继续。显式值检查与结构通过分报；新留出至少8例，原始失败保留。局部通过不关闭完整2.2/矩阵/R6。后续完成确认与问法按原依赖继续，不把上游漏值归因于Bocha confidence。

2026-10-09继续实施：[PLAN完整性与博查补值证据](../../../../docs/validation/2026-10-09-jev-plan-integrity/REPORT.md)。最终PLAN已见回归23/24；真实控制流修复前6/12完整，修复后补值3/3实际问答、2/3完整。1098单元/契约、40浏览器及构建通过；四组Dispatch对照未证明推进收益，新问法不采用。漏名称、未知回执完成和绑定冲突仍开放；原任务状态不变，无重启/推广。

2.1/2.3续行（2026-10-09）：按design“未知回执的结构结果核对”落实独立完成题入口和前后观察证据；先红绿，再固定博查反例及真实正常/丢回执各3轮。变化只允许核对，不直接完成；原阈值/重发保护/普通Agent隔离不变。完整任务出口未满足前保持开放。

2026-10-09续行结果：[未知回执完成链](../../../../docs/validation/2026-10-09-jev-result-reconciliation/REPORT.md)。Dispatch结果题与宿主uncertain收口两处修复；最终两批各8/9，确认批原丢回执3/3，provider超时/动作低置信失败保留。最终1107单元/契约、40浏览器及构建通过；异常慢并行批原失败保留。绑定冲突候选未改善真实决策已撤回。完整矩阵/R6/远端观测未满足，0/10保持。

2.2续行：消费MATERIAL_INTENT_CONFLICT的need_material，把同一目标输入框互斥终值的实际绑定/读回事实交PLAN patch；复用现有版本校验、无进展及原材料保留。参数包2.6记录候选试验；本包验证实际修订可恢复，不转普通Agent。

2026-10-09本轮证据：[字段冲突及PLAN修订报告](../../../../docs/validation/2026-10-09-jev-field-semantics/REPORT.md)。错误PLAN真实回放3/3恢复、自然语言2/3，1120单元/40浏览器/build通过；原始PLAN仍漏名称。参数候选未采用；未触发故障的首次回放另列，benchmark身份已修正。仅局部恢复完成，不新增勾选、不替代十二类/R6。

2.2续行（2026-10-09）：按design“PLAN备值角色的工具说明对照”先冻结单字段候选与反例集；离线真实模型交错对照→新留出→接入→自然语言博查浏览器。保持未勾选，旧失败不覆盖。

2026-10-09服务失败证据补充：PLAN评测遇HTTP402仍继续全部排期，且只记录Error名称，无法区分服务阻断和模型错误。本轮仅改离线评测执行器：401/402/403停止新请求（已在途返回照常留存），保存status/code而不保存可能含敏感内容的异常message，记录计划/实发/未发数量及非零退出。429/5xx/超时仍按原无重试单请求记录，不伪造模型输出。以本地HTTP402端点验证真实LangChain/CLI行为，再跑checker回归；不改在线Agent恢复策略。

2026-10-09结果：[备值角色对照报告](../../../../docs/validation/2026-10-09-jev-plan-value-role/REPORT.md)。有效回归两臂均62/63无现有检查失败，候选未接入；新留出未完成且名称/类型oracle歧义单列。PLAN主模型HTTP402阻断，博查JEV配置不改。仅评测错误状态/未发记账修复通过23项定向检查及tsc；原2.2和业务矩阵保持开放。

2026-10-09用户指定真实验收使用博查JEV：本次每进程JEV_MODEL=bocha-jev-v1，不修改全局配置。PLAN独立探针仍HTTP402，先用冻结的历史真实PLAN材料做真实博查→Chrome/SDK执行层隔离验证，实际PLAN调用为零须从日志核对；若触发patch则保留失败，不能伪造补丁或当自然语言验收。恢复2.2/完整矩阵/R6不因此关闭。

2026-10-09博查续验结果：[报告](../../../../docs/validation/2026-10-09-jev-bocha-acceptance/REPORT.md)。冻结历史真实PLAN后真实博查/SDK12/12，27次博查调用；6轮丢回执实际触发且无重复副作用。当前PLAN探针仍402，未进行当前自然语言完整验收；恢复及矩阵任务不勾选，生产代码/全局配置不改。

2026-10-09充值后真实验收：双对象2/3、补值2/3。实际失败wire只有一个排序criteria，博查422正文明确至少2项，现有客户端却统一标INPUT_TOO_LARGE。先修当前页单候选复用独立yes/no可执行性题，拒绝后仍遍历后页，不增加complete/no_match混合排序选项、不降低阈值；422区分参数无效和明确长度超限。补红绿及真实失败输入/自然语言复测。另记录PLAN repair删除真实金额gap导致假完成，须用原始repair输入及反例评测，不能靠结构校验成功结题。

PLAN repair单因素细化：真实失败是UNKNOWN_GOAL_REF，当前repair允许“删除不支持的引用”，模型将引用缺目标误当作用户要求失效，删除真实gap及coverage。候选仅替换repair后缀，要求按原任务判断受支持的要求，补缺少的goal/纠正ID，延期未知事实仍保留gap；真正无依据的草稿内容仍删除。冻结原失败、既有repair回归及至少8个新repair反例（含多目标、未知值、无依据缺口/值、用户明确不填），两臂各3次；不增在线LLM审计、不用业务词强制保留gap。通过才接入原后缀，并真实补值/浏览器复测。


2026-10-09充值后续验：[报告](../../../../docs/validation/2026-10-09-jev-funded-acceptance/REPORT.md)。PLAN恢复；修复单候选非法排序请求、422错误分类，采用真实78次对照有局部收益的repair后缀（显式检查32/39→38/39，非全面语义通过）。自然语言双对象修后仍2/3，最终补值1/3；受控非法草稿repair+回答3/3值正确但完整2/3。1127单元、40浏览器及build通过；初始PLAN漏目标/名称错绑、patch清绑定后重复点击label仍未解决，不关闭任务或完整矩阵。


### 2026-10-09 约束解除后的字段读回续行

对应1.3/2.1及Versioned local revision、Changed semantic scope：最新真实repair第3轮只移除已解除约束，目标、对象、字段和值未变，却清空已验证字段绑定；无结构owner的页面不能重建绑定，已填字段退化成label点击题。实现前固定实际PLAN、patch、前后页面及失败wire。

本切片只处理可机械证明的纯约束删减：目标除constraints外完全相同，且新constraints每项已存在于旧集合。保留该目标intent到页面字段的绑定供新鲜观察重新读回；仍清空完成结论、旧dispatch及对象级绑定，剩余约束仍由独立JEV结果题确认。增加/替换约束、改变对象/字段/值/目标含义仍走原失效路径；不以旧绑定直接完成，不修改SDK/普通Agent/Gate/阈值。先固定失败反例与scope/值/meaning修改邻例做红绿，再原始错误计划/补值序列真实博查复放、自然语言补值与双对象各3轮。只证明这类约束解除续行，初始PLAN漏项/错绑另行评测，不以本切片关闭整任务。


2026-10-09目标续行验收：[完整报告](../../../../docs/validation/2026-10-09-jev-goal-continuity/REPORT.md)。落实纯约束删减后的字段读回、初始PLAN延期目标保留、未完成对象编辑归属续行；工程1144单元/40浏览器/build通过。最终自然语言博查双对象2/3、补值3/3；此前确认批补值1/3、冻结对象PLAN0/3仍保留。原始PLAN遗漏名称、patch残留跨字段约束及排序低置信未解决，完整矩阵/R6仍开放；本轮不新增勾选，不统一重启。


### 2026-10-09 回答后条件更新（实施前）

沿2.2和Effective goal constraints survive planning and revision：真实supplement-confirm第3轮的patch只改金额goal，说明goal仍含“金额稍后补充，暂不填写费用金额”，随后错误动作题无候选。完整材料和回答已提供，问题不是缺输入。当前patch后缀“仅值变化保留约束”与回答解除临时条件存在冲突，“only changed goals”也未提示条件涉及的其他目标同样受影响。

单因素候选只替换patch后缀中约束更新的三句：检查回答对全材料条件的影响，将仍有效与已满足/撤销的临时条件区分；仅修受影响goal，保留未撤销的范围、只填不保存等条件。不由合并器猜语义、不改schema/SDK/Gate/普通Agent/阈值，不修改initial名称备值提示词。使用原始两个失败patch输入、8个既有patch回归；固定候选后补8个新条件更新/持续约束/未知/无关目标反例，各臂3次。人工按合并材料判断条件语义，不能只看结构和缺口关闭。候选未见收益不接入；通过后原错误初始PLAN+真实patch+博查/SDK隔离及自然语言补值/双对象各3轮，保留失败。名称漏备值及排序弃权仍单独开放。


2026-10-09补充回答条件更新：[报告](../../../../docs/validation/2026-10-09-jev-constraint-revision/REPORT.md)。264次真实PLAN对照后局部采用patch候选2，原始错误材料+真实patch/博查/SDK从4/6到6/6；自然语言补值2/3（页面值3/3正确）、双对象3/3。435定向契约、40浏览器及build通过；初始名称遗漏、改写outcome后字段绑定被清空和排序弃权仍开放。不勾整任务，不宣称完整参数优化完成，未统一重启。


### 2026-10-09 描述修订后的字段位置复验（实施前）

沿1.3/2.1，原始supplement-natural失败的PLAN/patch固定为反例。字段位置与目标完成结论分别失效：objectRef、completion、dependsOn、valueRefs、fieldIntents及所引值不变，约束未新增/替换时，允许保留字段位置；outcome或hints改写不由代码猜测语义等价，而将这些位置标为需要新目标复验。始终清完成结论、旧dispatch与相关对象证据；按当前document/target/value revision与新鲜页面重新读值。描述改写后的完成必须经过已有独立readback_matches_goal题，拒绝、低置信、服务失败均不作完成；该题不能混入动作排序。

applyPatch与完整PLAN重建复用同一失效入口。对象/字段/值/依赖/完成类型或新增范围条件变化仍清位置；没有binding不制造binding，不降低confidence。红绿覆盖两个入口、描述与hint改写、新语义被拒、改值/换文档/消失target及连续修订；原始冻结PLAN+patch真实博查/SDK前后各3次，随后自然语言补值/双对象各3次。冻结组0次实际PLAN调用，不等同自然语言验收。普通Agent、SDK、Gate、提示词不改。此切片不关闭整任务。


### 2026-10-09 填值读回作为对象结果核对入口（实施前）

扩展debug矩阵10/16，其中five-field-owned-combobox实际五值全部正确，PLAN却将只填不提交标object_state。现controller只接受静态/持久对象证据作为该类型的完成入口，没有提出结果问题，而转向点击label。沿2.1复用现有独立readback_matches_goal：object_state目标所有显式字段均有有效新鲜读回时，允许提出结果核对；该事实只触发JEV判断，不直接标完成。新目标/outcome、completion与有效条件及当前对象读回决定是否已达到终点；创建/保存要求仅字段相等须返回no，然后继续独立动作决策。无字段、未全填或陈旧读回不能触发。

不按“不提交/保存”等业务词分支，不修改SDK/普通Agent/Gate/阈值或自动改PLAN。先红绿证明只填终点可核对、未保存对象拒绝后仍可执行下一步，原始五字段错误PLAN真实博查/SDK隔离各3次（无真实PLAN调用），补自然语言五字段与双对象回归及最终工程检查；记录新增结果题的实际次数与负例，不将16例一次扫查当完整矩阵通过。


第二切片真实反例否决：endpoint-before为0/6，候选固定PLAN为4/6（另1排序低置信、1provider不可用），自然语言五字段3/6。但随后自然语言双对象0/3，前两次独立oracle objects=[]而宿主ready_for_submit；JEV把未保存编辑器值以约0.98高置信判为创建完成。单元模拟no和40浏览器契约通过不能证明真实模型能区分终点。候选不接入：恢复object_state原完成入口，撤销本轮该切片3项测试及临时mock变动，全部失败及源码快照保存；撤销未采纳的新增规格场景。仅保留第一切片字段位置复验。后续先优化PLAN终点表达/结构化证据和独立反例，再考虑扩大结果题入口，不以提高confidence或业务词规则补救。


2026-10-09字段绑定复验：[报告](../../../../docs/validation/2026-10-09-jev-binding-revalidation/REPORT.md)。patch与完整PLAN共用位置/完成证据失效入口，描述改写保留合格字段位置但需独立结果题复验；最终原失败回放3/3、自然语言补值3/3、冻结双对象保存反例3/3。1162单元、40浏览器及build通过。debug扫查10/16仍未完成；对象完成入口候选虽固定五字段0/6→4/6，却真实双对象0/3且两次假完成，已完整撤回，失败全部保留。PLAN漏名称/终点、排序与动作置信、中途修改夹具投递≠接纳、授权路径仍开放；不勾整任务，不统一重启。


1.2/2.1续行：按design「主动任务修改与问答分离」，补task.resume.amendment→SDK浮层→server→AgentCore→专用PLAN patch；保留普通ReAct、过期答案/授权边界及脚本不生成内容。先机制红绿，再真实入口和博查完整任务；runner不再伪造questionId，失败保留，不以只接纳文本判任务完成。


2026-10-09主动修改入口证据：[报告](../../../../docs/validation/2026-10-09-jev-task-amendment/REPORT.md)。task.resume.amendment经浮层/SDK/server进入Core，JEV专用patch处理，失败保留；普通ReAct提示词不变，授权独立。1166全量单元/41浏览器契约/build通过，后补重试和脚本边界定向验证见报告。真实冻结PLAN6轮0完整，4轮接纳并patch、2轮未触发，其中1轮新约束清绑定后错对象写入，已停止扩大实测。下一切片先冻结位置线索与语义确认的相反例，不直接放宽绑定保留或降阈值。原任务不新增勾选，未重启/推广。

</details>


## 2026-10-12 本轮实施清单：PLAN按真实证据复核

属于现有任务的实施步骤，不替代原完整验收出口。

- [x] 更新proposal/design/spec与当前清单，冻结本轮输入及独立判定依据。
- [x] 增加能复现遗漏/误导事实的失败测试，再修复产品模块；记录红绿证据。
- [x] 运行定向、全量单元、适用浏览器测试和build；保留所有首次失败。
- [x] 用真实原生JEV、真实PLAN及真实SDK复验新增入口、输入、下拉、拒绝后重试；核对最终页面、错对象及额外修改。
- [ ] PLAN另测完整/未完整/错对象/未保存/额外未请求字段；历史错误完成摘要与实际观察相反时不得假完成，已满足限制不得变成独立任务。
- [x] 独立审阅证据与范围，更新报告及本包状态；未通过项如实保留，不用重试成功覆盖首次失败。

新证据目录：`docs/validation/2026-10-12-jev-page-plan-fix/`。真实验证必须直接导入产品模块；允许沿用已冻结的结果题实验表示，但须记录原始/最终请求，明确尚未接入实时会话的边界。

执行说明：上述勾选表示对应工程修复或验证活动已完成，不表示真实模型全通过。PLAN不得产生多余保持任务的完整出口仍不勾选，最终初始输入input#1失败；JEV自主循环原任务仍未通过。最终版本与全部失败见报告。


## 2026-10-12 续修执行步骤（沿原2.6/2.7/4.1与恢复2.2）

- [x] 冻结上一轮失败输入及当前版本，对照结果事实表示和PLAN生成位置，保存全部真实输出。
- [x] 最小产品实现及红绿回归；不改阈值，不以业务规则删除PLAN任务。
- [x] 原生结果正/反/未知、独立新结构及PLAN拆分/复核语义验证，逐例记录，不能只统计返回类型。
- [x] 完整自然PLAN→原生JEV→实际SDK循环：入口、下拉、指定对象填写、拒绝后重试、多批/保存终点；独立DOM及事件计数，原始请求不变换。
- [x] 全量工程回归、独立审查和报告回写；只勾实际达到出口的任务，其他失败保持开放。

证据：`docs/validation/2026-10-12-jev-result-plan-fix/`。本轮完整真实验证指新架构模块的完整模型/SDK链路；实时会话切换仍依现有集成出口，不以旧在线入口代验新链路。


续修执行活动已完成；以上勾选仅表示证据冻结、产品小修、真实测试与审查已执行，**不表示产品验收通过**。原2.6/2.7/4.1及恢复2.2的完整出口保持原未通过状态。报告：`docs/validation/2026-10-12-jev-result-plan-fix/REPORT.md`。

本轮保留的未完成出口：
- [ ] PLAN不产生独立保持任务，也不把额外/后续阶段限制变成当前结果条件；候选提示与额外复核尚无完整流程净收益证据，未进产品。
- [ ] 空串、多行文本及无法读到当前值的组合控件能在固定阈值下稳定判定；独立新例仍失败，不能由45/49历史诊断成绩关闭。
- [ ] 打开后回PLAN补批、填写保存后自行结束均真实闭合，无重复入口；两种配置均0/3，disabled一次重复Add触发停跑下一例。
- [ ] 新模块日常runtime接入、R6及真实业务后台验收（本轮未实施，不以本地模型/SDK夹具替代）。

实际工程证据：1282单元/契约通过、5跳过；124浏览器通过；构建通过。正式完整流程36排期/35实跑，enabled+auto8/18、disabled+required11/18合同通过；一条重复副作用后一条未跑，原始失败及人工语义扣除均保留。未改阈值/PLAN生产提示、未重启、未归档。SDK仅补通用button.value读回合同修复，普通Agent推理提示与Gate未改。


## 2026-10-12 PLAN与执行后交接续修步骤

以下为原任务实施步骤，不取代未通过的整体出口。
- [x] 先更新现有proposal/design及增量规格，记录原始失败与本轮边界。
- [x] PLAN草稿语义复核、执行后独立结果题、不确定返回PLAN；红绿证明保留用户限制、拒绝过期响应、禁止假完成。
- [x] 固定源码后六类×三次真实PLAN/原生JEV/Chrome SDK全链路，逐次审计多余任务、限制、新页补批及保存终点，保留失败和实际成本。
- [x] 独立反例及代码/证据审查，适用全量工程回归；报告回写，未通过原出口保持开放。

- [x] 延迟保存反例续修：PLAN观察等待出口、参数拒绝回PLAN、模型constraints显式数组；机制红绿后完整v3与三次延迟保存重验，独立语义审查。


本轮执行证据：[PLAN与执行后交接报告](../../../../docs/validation/2026-10-12-jev-plan-handoff-fix/REPORT.md)。上述为实施／验证活动完成，不表示全部模型语义验收通过。81次真实模型＋SDK流程、36次固定观察PLAN评测全部保留：v3普通矩阵17/18页面闭环（1连接超时），逐项任务／限制要求15/18；新页补批3/3；延迟保存由0/3修为3/3；普通保存补跑2/3，另一连接超时独立记录。12例PLAN开发回归11/12语义正确，入口限制前置、临时ID和原始理由失真仍开放。最终1298单元／契约通过、5跳过、124浏览器通过、build通过；阈值／预算未变，未切日常runtime、未重启用户服务、未归档。原完整出口保持未通过，不拿本轮活动勾选覆盖它。

## 2026-10-12 Dispatch取消概率否决（本轮有效合同）

用户明确授权：先更新现有change，再取消Dispatch概率阈值拦截，Gate独立、普通Agent不变，以原生JEV做完整对照。此节仅取代本轮局部工具循环中“低概率退回PLAN”及“阈值不变”的旧要求；历史证据、旧协议和其他未通过出口保留。结果题仍独立，正0.80/负0.20不变；不得把未知结果当完成。

- [x] DP-1 更新proposal/spec/design/tasks，冻结基线、原生provider配置及独立判据，旧记录不删除。
- [x] DP-2 红绿验证低概率/小差距可执行、显式拒选仍返回PLAN、非法/过期结果不执行、未知结果不算完成；最小修改产品Dispatch，Gate/Agent隔离。
- [x] DP-3 十二类×两组×三次72条完整真实模型/SDK对照，逐条记录首次失败、故障实际触发、PLAN纠错及最终独立结果；不以回放或mock代替。
- [x] DP-4 全量工程回归、代码与证据复查、逐类耗时/正确率/副作用报告和TCO回写；推广与未通过出口分开。


本轮 DP-1～DP-4 为实现和验证活动，已完成，不代表推广验收通过。证据：[取消Dispatch概率拦截完整对照](../../../../docs/validation/2026-10-12-jev-dispatch-no-veto/REPORT.md)。原生JEV+自然PLAN+ChromeSDK共72/72首次尝试：基线30/36正常正确结束，取消组28/36（页面正确29/36）；总耗时618.11秒对609.34秒，计入失败的每正确任务耗时20.60秒对21.76秒。错对象注入恢复2/3对0/3，重复编辑区双方各3/3假完成；独立审计8次真实PLAN纠错与10次JEV自行恢复分别记账。不能据少报LOW_CONFIDENCE称稳定。

工程：1301单元/契约通过、5跳过；180浏览器通过、4跳过；build及2项产物通过。产品仅变更局部Dispatch的Choice消费；PLAN/Gate/普通Agent/SDK版本未改。未切日常runtime、未重启用户服务、未归档，原整体验收出口仍开放。

后续未通过问题（保持原2.6/4.1及恢复2.2/4.1归属，不另立里程碑）：需要修正额外对象/约束时可靠返回PLAN；unknown与unsatisfied混合结果不能持续诱发无进展复核；PLAN必须辨别额外编辑对象；PLAN非法JSON/value:null结构修复成本与测试预算错误包装仍有失败。下一轮先明确交接语义及验证反例，不恢复概率作为语义恢复替代、不增SDK业务规则。


## 2026-10-12 纠错交接与额外结果续修（沿原任务，不新立里程碑）
- [x] 更新现有proposal/design/spec/tasks，冻结无概率否决基线及独立判据。
- [x] 增加混合结果、违反限制及普通可重试结果的红绿回归；最小修复交接与PLAN完成复核。
- [x] 原生JEV完整72条对照及数量/既有对象反例；冻结源码、保留全部首次结果并逐例审计。
- [x] 工程回归、独立代码和证据审查、报告与TCO回写；未通过产品出口保持开放。

- [x] 同轮收敛：以过滤后的execution有无控制效果复核提示；测试无历史/无效历史提示与基线一致，保留有效历史下复核；v1全保留，v2完整对照和独立新场景另存并审计。

- [x] 同轮第三次修订：统一有execution时system/tool/review的纠偏完成条件；冻结反例诊断、完整v3对照及邻近合法多对象验证，保留v1/v2全部失败与无进展交接缺陷。


本轮续修活动已完成（不等于全部产品出口通过）：[最终修复和完整验证报告](../../../../docs/validation/2026-10-12-jev-recovery-extra-results/REPORT.md)。先更新change后实施，保留v1/v2/v3全部216条真实模型/SDK流程及90条PLAN邻近评测；最终v3完整72条，业务正常正确结束31/36→35/36，业务且任务材料合同25/36→30/36；错对象1/3→3/3、多余编辑区0/3→3/3，假完成3→0。实际PLAN纠偏4→9，JEV自行恢复6→5（候选1条原生连接超时，未恢复）。总耗时897.81→967.43秒，+7.8%，不能宣称更快或降本。

最终30条PLAN邻例：出口/对象范围9/15→15/15，严格全面语义6/15→11/15，候选另2条表述歧义未判通过；提议未执行。候选仍有临时ID、额外/阶段不当限制、无据历史说明；v2无进展回PLAN耗尽预算缺陷保持开放。未以后一版好结果覆盖失败。

1307单元/契约通过、5跳过；180浏览器通过、4跳过；build及2项产物检查通过；两个change严格校验通过。Gate、普通Agent、SDK不变，Dispatch Choice仍无概率否决，结果题0.8/0.2及预算未改。原R6/日常runtime与真实业务后台、原整体验收出口继续未通过；未重启用户服务、未推广、未归档。证据含独立逐条语义审计、源码hash和报告审查。


## 2026-10-12 PLAN材料与日常runtime实施（沿原任务）
- [x] 先更新proposal/design/spec/tasks，冻结旧v3坏输入和当前源码；确认runtime实际入口及完成/恢复链。
- [x] 修复PLAN临时ID、额外限制、阶段条件共同生成合同及机械边界；红绿、真实坏输入与独立邻例评测，不误伤明确用户限制/字面值。
- [x] 新局部循环接入隔离runtime的JEV专用分支，覆盖问题回答/修改/授权/取消和可观测，普通Agent/Gate/SDK职责保持；代码与合同审查。证据：`runtime-review.md`、35项新入口测试、1329单元/契约、180浏览器通过，见本轮validation目录；实际原生模型日常入口仍以下项为准。
- [ ] 原生JEV完整72条模块对照、真实PLAN邻例、实际HTTP/WS+SDK集成；目标缺陷为零且保护行为通过，不选优覆盖失败。
- [x] 全量工程回归、独立证据审查通过后切日常runtime并重启；验证健康/bundle/provider/新循环trace，回写TCO及报告，将真实业务验收交用户。

- [x] 同轮诊断收敛：省略宿主合成的 `value:null`，保留空字符串/实际备值；缺内容负例不误执行。先冻结完整runtime首轮，实施后合同红绿、独立审查及全部39条原生真实入口回归；首轮失败不覆盖。

- [x] 同轮真实入口修复：接管后观察不冒充旧动作独占读回；PLAN/复核区分新增数量与全页总量，保留人工合法成果且纠正有证据的自动多余结果。冻结manual-add#3及相反场景、合同红绿、真实PLAN对照和完整39条runtime重验，首轮误删保持失败记录。

本轮执行与重启证据：原模块72业务34/36→35/36（保留候选保存前往返失败）；首runtime38/39暴露一次实际误删人工成果，修订后39/39业务通过，实际服务3/3通过。1338单元/契约、180浏览器、build通过；5/4跳过分别保留。详见本轮REPORT及runtime-revised-audit/daily-smoke-audit。

未勾选的“目标缺陷为零”综合出口继续保留：严格材料仍有行动型空value、阶段措辞及原始完成理由证据不足；新PLAN15有一条响应正文超时，严格9/15，不能以业务正确抹去。完成本轮实施和验收准备，不等于原项目所有验收通过或已归档。


## 2026-10-13 真实业务故障修复（沿TCON-JEV-04/08/10/12）
- [x] 核对今天全部Langfuse与本地trace，区分双调、无进展、provider分类和其他模式失败，保留复放与漏测依据。
- [x] 正常PLAN单次生成、错误定向修复和批后全局复核；先红后绿并核对现有人工成果/额外结果反例，不改普通Agent。
- [x] provider错误分类/非敏感详情修复；参数题冗余动作信息候选经原生/博查冻结请求复放仍失败，不采纳，保留全部候选、原始失败及超限未解说明。
- [x] Dispatch异常回PLAN、已执行结果对账、同障碍有限恢复与取消/接管保护；真实入口故障注入和独立结果验证，不把正确等待计业务完成。
- [x] 完整适用工程回归、原生完整场景验证与独立审查；通过后重启日常服务核验实际节点，回填报告/TCO，不关闭未满足的历史R6或真实业务整体验收。

- [x] 修复日期回答被当作金额估算授权，真实失败输入与明确估算/已有金额反例重复验证；确认未授权未知值转询问而授权生成不退化。

- [x] 交付前修正缺值提示范围：只填不保存不追问无关required字段，保存所需缺值须询问，明确授权可生成；保留v1并做真实SDK观察+PLAN四类正反例及最终版本全链验证。

本轮调查和实现证据：[REPORT](../../../../docs/validation/2026-10-13-jev-runtime-recovery/REPORT.md)、`today-trace-audit.md`、`provider-product-replay.json`、`plan-runtime-green-final.log`、`runtime-v1.jsonl`。v1完整48行为检查通过（45完成、3持续故障正确等待）；最终prompt边界小修后v2完整48行为通过（45完成、3正确等待），历史PLAN15返回14/超时1，范围12分支通过；工程1360/180及build通过，日常重启后3/3入口通过。勾选表示本轮修复和验证活动完成，不代表所有模型输出全面语义通过；输入超限、同义改写重复恢复、PLAN额外/阶段限制与无据归因、真实业务整体验收仍开放，原历史未满足出口不勾选。详见runtime-v2-audit、plan-replay-v2-audit、plan-scope-v2-audit及REPORT。


## 2026-10-13 大型页面与 PLAN 阶段续修（本轮执行完成，行为缺口保留）
- [x] 冻结原始失败、当前产品及完整prompt/tool基线；独立判据区分多余限制、合法保护、未来阶段、缺值与无历史解释（TCON-JEV-02/05/08/09/12）。证据：本轮 before/source manifests、plan-design-review、plan-v2-independent-audit 及 plan-source-diagnostic-report。
- [ ] 依本轮设计统一专用PLAN system/tool字段合同，红绿及至少三轮真实基线/候选/新邻例审计；多余限制与阶段目标通过才关闭，不改普通Agent或加入业务关键词。
- [x] 依参数包候选合并冻结，完整48与新增大型页面自然PLAN→原生JEV→真实SDK三轮验证；独立审全部输出和最终页面，所有失败保留。
- [x] 工程回归、独立代码/证据审查、报告/TCO及日常重启核验；真实业务未完成与原R6保持开放。

依赖、入口、原始证据及验收口径见design同日尾节；证据写入 `docs/validation/2026-10-13-jev-large-page-plan/`，未通过目标不能以活动完成关闭。

- [x] 按48次单因素证据采用仅省略PLAN模型输入内旧constraints的投影；保留宿主原batch/有效用户来源，合同红绿及最终完整运行验证。该项不能关闭未来阶段/跨字段回答残留。

- [x] 修复同服务故障因PLAN近义改写产生新请求key而反复恢复：不新增次数上限，保留输入相关错误的完整请求身份；红绿相反例、冻结新版本与完整63首次尝试验证。


本轮活动与证据见[最终报告](../../../../docs/validation/2026-10-13-jev-large-page-plan/REPORT.md)：最终v4完整63首次尝试，正常业务57/60、预期行为60/63；大页12/15对同轮旧6/15，3条参数拒绝/无进展重规划失败保留，假完成0。PLAN旧限制投影有限改善，未来阶段、额外限制与问答压力语义未全部通过；博查容量反例未通过、不启用。1396单元/契约与182浏览器通过（分别5/4跳过），build及2项产物检查通过。独立服务容量交互P2红绿后复审通过；日常重启及3/3实际入口通过，JEV远端18/18完整input/output对应。勾选仅覆盖所述实施/验证活动；未通过的综合行为任务、原R6和真实业务验收继续开放，无归档。

新增观测残余：日常保存流程一条PLAN草稿本地已执行，但Langfuse上报1500ms超时而远端缺失；18次JEV均到达，不能扩大成全部观测已验收。证据 daily-final-audit.json、langfuse-smoke-save.json 和 restart.log。本轮不修改观测重试机制；沿现有可观测验收缺口继续跟踪。


## 5. 参数拒选、阶段与回答归属续修（2026-10-13）

以下细分沿原1.2/2.1/2.2/4.1及参数2.6/4.2，不新增JEV里程碑。证据目录 `docs/validation/2026-10-13-jev-semantic-recovery/`；独立oracle、基线及全部失败保留。

- [ ] 5.1 冻结真实失败与本轮基线，复现近义PLAN仍反复恢复的红例；核对原D4/D7/D8来源，形成机制与真实模型分层判据。（TCON-JEV-05/08/09/12；出口：before哈希、红例及基线请求/响应，生产恢复案例与合成压力例分报）
- [ ] 5.2 修改agent.ts语义障碍身份与反馈，使同事实同锚点同备值近义重规划不获重复恢复；首次新观察回PLAN保留，真实换值/锚点/用户或页面事实可再推进。（依赖5.1；原2.1/4.1；出口：旧实现红、新实现绿的runtime行为测试，取消/部分成功/新事实相反例；`npx vitest run tests/jev-local-runtime.test.ts`）
- [ ] 5.3 对专用PLAN system/tool/schema实施当前阶段与未来终点一致表达，禁止揭示任务包含后续填写/停止条件，保留全程禁止与明确对象保护。（依赖5.1；原2.2；出口：三轮真实模型新旧对照逐条语义审计，原失败和合法邻例保留，不以字符串断言代替模型结果）
- [ ] 5.4 修改正式局部JEV恢复的答案包装，保留结构化问题/答案及历史，移除重复裸答案追加；修复server可回答状态与接收阶段不同步及旧run收尾覆盖新恢复，验证语义归属和用户授权生成。（依赖5.1；原1.2/2.2；出口：机制红绿及真实ask_user/resume全链；无关字段回答不冒用、对应字段值可填、多轮/主动修改/过期/Gate边界通过）
- [ ] 5.5 冻结最终版本跑前轮全部63条原生JEV真实流程及新增阶段/问答/无进展相反例，独立读取页面/保存/额外操作，审计全部失败与完整成本。（依赖5.2～5.4及参数配套；原3.1/4.1；出口：完整manifest、HTTP/WS/模型/DOM证据、目标三缺陷与邻例分别判定；未通过行为不勾选）
- [ ] 5.6 完成受影响工程回归/build/代码与证据审查，按授权接入日常runtime并核验健康、实际bundle与真实入口；回填活动与行为各层结果。（依赖5.5通过；原3.2/4.2；出口：运行身份及实际冒烟证据；R6/每刻业务UAT不由此关闭）

2026-10-13 v3审计后补充执行项（仍属5.1～5.6，不另建里程碑）：

- [x] 测试侧大页读取改为安全读取并记录页面URL、readyState、register/记录/event-store存在性与读回错误，避免runtime断链后的null读取掩盖故障顺序。
- [x] thinking/auto下单个合法plain JSON PLAN出口经协议兼容映射为等价tool call，仍受原schema、新鲜度与语义校验约束；红绿测试已覆盖原失败形态，非对象/多对象/未知kind不放宽。
- [ ] 冻结参数拒选原wire并验证巨型祖先聚合文本的结构摘要候选；未通过正常邻例和错误采纳反例不得产品化。
- [ ] 冻结保存unknown原wire并验证保存后disabled节点的前后配对/差分表示；Noul阈值和命题不变。

  补充结果：两轮各18次原生探针保留；首轮为探针读取答案形状错误，不计模型结果。修正后正例0/3（全unknown）、保存失败2/3 unsatisfied、错对象出现1次假satisfied，候选不采用。保存终点仍需独立持久化读回或明确失败事实，不得机械把removed当满足。
- [ ] 冻结大型PLAN history原wire并验证无损observation共享/差分；先证明可还原和模型语义，不删除用户限制、失败或保存结果。

  补充结果：observation级共享preflight关闭（7次观察形成4种业务状态，但每次出现保留本地target/parent身份，共享会丢句柄）；逐元素差分候选完成还原校验且真实PLAN基线3/3、候选3/3语义正确，但输入为基线2.725倍，成本目标失败，不进入最小修复。下一候选只能按决策价值剪枝并另做三轮真实对照。

- [ ] 决策价值剪枝候选探针（依赖上条冻结wire；出口见design“决策价值剪枝候选合同”）：新增`plan-history-decision-value-probe.ts`，先跑保护被改/读回行/消失元素/静态行不出现/字节小于基线五组反例断言，再基线与候选各三轮真实PLAN对照并经生产schema校验；不通过不采用、不改生产`localPlanInput`。

  补充结果：探针通过，但仍只作为候选证据，不改生产、不勾选。五组程序化断言全部通过；三次execution差分均可重建after元素集合，277个未变化元素未进入历史。候选输入99,605字节，为基线498,930字节的19.96%。基线3/3、候选3/3真实deepseek-v4-flash/thinking PLAN均经生产`acceptLocalPlanDecision`返回`ready_for_submit`；候选理由均覆盖AX-09、保存成功读回、KEEP-001和失败读回消失。证据见[decision-value-pruning-report.md](../../../../docs/validation/2026-10-13-jev-semantic-recovery/decision-value-pruning-report.md)。生产接入仍需完整runtime与反例验证。

- [x] 决策价值剪枝生产接入：先写旧行为红测（历史before/after全页进入PLAN输入），再在`localPlanInput`实施机械差分投影并覆盖保护变化、成功/失败读回、元素消失/新增、unknown无after、语义ID过滤与上下文不变性；跑定向/全量相关回归。（出口：design“生产接入与完整链路合同”；不改普通Agent、Gate、SDK）

  执行结果：生产接入和机械边界完成。定向红绿及回归131/131、`npx tsc --noEmit`、`npm run build`、两个active change严格校验通过。完整真实链路审计见[decision-value-pruning-report.md](../../../../docs/validation/2026-10-13-jev-semantic-recovery/decision-value-pruning-report.md)。
- [x] 决策价值剪枝完整真实验证：构建当前dist后运行真实PLAN+原生JEV+Chrome/IIFE SDK+HTTP/WS链路，`large-unsaved`三轮、`large-tail`/`large-protected`/`large-save`各至少一轮，独立DOM/storage/event判定最终结果，并审计PLAN wire确实使用剪枝历史且无完整历史大页。通过后按授权重启日常服务并做实际runtime冒烟；任一失败不勾选、不隐藏首次失败。

  执行结果：`decision-value-full-unsaved-fixed-r20-r22`三轮与`decision-value-full-neighbors-fixed-r2`三类邻例全部业务通过；后续PLAN均无完整历史请求。保存失败复核重试、保护对象、DOM/storage/event独立判据通过；日常5173/8000已重启且health显示agent/jev可用。历史r1–r19失败全部保留。

  执行结果：完整真实链路已跑完并保留全部失败。业务通过1/7（另1次环境失败不计业务）：`large-protected`通过；unsaved r1为既有参数拒选，r2/r3输入`AX-09`且后续PLAN全部使用剪枝历史但保存未执行；tail/save无execution即waiting_user。因此不勾选本项，不重启日常服务声明新版本；保存决策与入口拒选保持开放。

- [x] 入口拒选与保存路径共同修复：先冻结旧wire证明巨型祖先文本与action-only缺`valueRequired`均进入请求，再红绿实现机械祖先摘要和action-only路由事实；覆盖输入任务精确值、无值不派生、超长name保留定位摘要、目标/父链/choices不丢失。（出口：design“入口拒选与保存路径共同修复合同”；不改阈值/Gate/普通Agent/SDK）

  执行结果：r1–r6 保留旧失败与逐层根因；实现祖先摘要、`section` scope、局部候选、锚点聚焦、`valueRequired`、值任务 `anchorValue`、值承载动作唯一候选+Noul 可执行性、action-only Choice。定向190/190、TypeScript、build通过。
- [x] 入口拒选与保存路径完整真实验证：重跑unsaved三轮与tail/protected/save各至少一轮，保存按钮必须经Dispatch action-only路径执行，失败保存经新观察复核后重试，最终独立DOM/storage/event和保护判据全部通过；所有失败保留，通过后才重启日常runtime并冒烟。

  执行结果：`decision-value-full-unsaved-fixed-r20-r22` 三轮全部业务通过；`decision-value-full-neighbors-fixed-r2` 中tail/protected/save各一轮全部业务通过。保存失败复核重试、保护对象、DOM/storage/event、剪枝历史均通过；r7–r19失败保留，证据见[decision-value-pruning-report.md](../../../../docs/validation/2026-10-13-jev-semantic-recovery/decision-value-pruning-report.md)。
- [x] 只读复合控件值任务修复：冻结session `888c019d-f4fb-4b55-afc7-149e312aa0eb` 证明route选execute_action但值任务无input/select候选；先红测“click可推进值任务”，再让锚点唯一click进入同一Noul可执行性题，执行后新观察继续后续选择。验证输入任务仍不混入同元素click/focus、focus不成为唯一值任务候选、真实原生JEV/PLAN/SDK能打开下拉并继续。（入口：`jev-local-dispatch.ts`；不改阈值/Gate/普通Agent/SDK）

  执行结果：红测复现原 `NO_SUPPORTED_ARGUMENTS`，修复后定向191项、TypeScript、build与IIFE产物检查通过。真实原生JEV/PLAN/Chrome SDK五类大页全部业务通过，`large-portal`实际点击展开、选择Blue并一次完成；`large-unsaved`失败保存复核后重试一次。证据见[REPORT.md](../../../../docs/validation/2026-10-14-jev-route-empty-candidates/REPORT.md)。

- [x] PLAN漏value修复：冻结session `8e7db6df-bcd2-438f-9ddd-e9f0f653c282` 输入，红测提示/工具合同明确“最终字段/选中/存储值必须放value，打开复合控件只是执行第一步”；用真实PLAN至少三轮对照确认法人、部门、项目三项均带value，同时保留合法action-only打开任务不误增值。跑定向PLAN测试、TypeScript和build。（入口：`jev-plan-prompts.ts`、`jev-local-plan.ts`；不改Dispatch/Gate/普通Agent/SDK）
  执行结果：冻结输入与三轮对照保存在 `docs/validation/2026-10-14-jev-plan-value-result-loop/plan-value-*-r1-r3.jsonl`；值任务3/3带精确value，action-only打开3/3不增值。196定向测试、TypeScript、build及五类真实大页通过，见[REPORT.md](../../../../docs/validation/2026-10-14-jev-plan-value-result-loop/REPORT.md)。

- [x] RESULT_UNKNOWN与no-op无进展重复动作修复：冻结session `122cbe8d-9b54-4e5c-97c8-dc6fedf1e575` 的unknown重发形态，以及session `cf086733-4e02-4a08-972a-5d4885254036`/task `d1da915c-a5a9-4bba-9b93-b823ebb20ac9` 的select(targetValue)被组装为select(当前值)、SDK返回`succeeded + dispatch:not-sent`且页面前后零变化后仍反复重发形态。红测证明：值任务select只构造“表示目标选项”的唯一候选（优先value精确匹配，其次text精确匹配并派发value）；no-op尝试第二次被 `NO_PROGRESS_REPEAT` 拦回PLAN；页面真实变化、换值/换锚点仍允许执行；参数题携带拟执行动作。真实原生JEV/PLAN/SDK回归见`docs/validation/2026-10-13-jev-large-page-plan/native-select-noop-fix-r2.jsonl`（16/16与本修复相关入口通过；同轮`result-too-large`既有恢复反馈检查保持失败，不属本任务）。保持结果阈值/Gate/普通Agent/SDK不变。（入口：`jev-local-dispatch.ts`、`agent.ts`）
  执行结果：执行记录新增taskId，未派发新任务不再继承全局unknown；重复拦截按当前逻辑动作+前后页面零变化判定，页面真实变化后的retry放行。首轮save/unsaved失败保留，修复后五类大页5/5通过，见[REPORT.md](../../../../docs/validation/2026-10-14-jev-plan-value-result-loop/REPORT.md)。
