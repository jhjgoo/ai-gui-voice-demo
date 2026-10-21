# JEV 对象进度与跨批次证据任务

> **状态：暂挂（2026-10-20）**：用户决定先集中提升普通 Agent ReAct 的填单速率，再重新评估 JEV 模式。暂停本 change 的新增实现与验证；不归档、不调整现有复选框、失败记录或证据。恢复前须基于 Agent 提速结果重新评估该进度证据能力的价值与范围。此状态只记录研发优先级，不改变当前运行时模式、Gate 开关或服务。

2026-10-10独立结果条件续行：[报告](../../../../docs/validation/2026-10-10-jev-result-conditions/REPORT.md)。主结果与逐项约束分别判定、完整聚合并校验题键；1244单元/契约、5跳过、build及受控SDK4/4通过。真实博查原违反条件3/3假完成变为unknown，正常保留3/3仍满足；留出9/15精确判断，SDK仍6/12，入口低置信及约束未知未解。仅局部候选，实验policy未默认启用；完整自然PLAN循环/R6/观测仍未完成，不新增勾选、未重启。

## Current execution map

2026-10-10：**5/10**。原5项工程结果属于旧版本，保留不倒改；新增4.1/4.2与原3.x未完成。实施依据[当前设计](design.md#batch-evidence-design)，旧“约束变化一律清绑定”的机制不得未经语义审查搬到新批次。证据写实施时新建的 `docs/validation/<执行日期>-jev-batch-evidence/`，链接[TCO](../../../../testing/TCO.md)，不创建重复测试框架。

2026-10-10实施记录：[局部PLAN及原语探针报告](../../../../docs/validation/2026-10-10-jev-local-plan/REPORT.md)、[执行记录](../../../../docs/validation/2026-10-10-jev-local-plan/LEDGER.md)。新任务schema/版本/repair/三个PLAN出口及Score适配已实现为模块；真实PLAN对照仍有约束语义失败，controller与新Dispatch尚未接入。普通Agent/SDK/Gate/Choice阈值不变，未重启；本次没有整项任务达到出口，checkbox保持原状态。

2026-10-10续作：[局部Dispatch与SDK边界报告](../../../../docs/validation/2026-10-10-jev-local-dispatch/REPORT.md)。controller新增先选工具再组装动作参数的入口，修复portal归属证据遗漏；最终开发描述的固定输入12/12、真实博查→SDK边界9/9，保留中间3/9退化。PLAN候选未采用，实时会话尚未切新入口，Score/Noul消费及完整循环未完成；没有新整项达到出口，完成数与checkbox不变，未重启。


2026-10-10原语消费续作：[Score/Noul及操作后验证报告](../../../../docs/validation/2026-10-10-jev-local-primitives/REPORT.md)。实现工具选择后的Score/Noul独立消费、同实例锚点续接、原生已选标签和跨对象结果证据；普通Agent/SDK/Gate不变。真实博查留出Noul21/24、Score9/12；冻结PLAN→真实SDK→结果确认最终6/9，入口仍3/3重复提议点击。全量1233单元/契约通过、5跳过，build通过；完整循环、实时入口、自然PLAN与R6未验，不新增勾选，显式实验policy未成为默认，未重启。所有390次实际原语/浏览器逻辑调用及失败保留。


2026-10-10结果证据续行：[报告](../../../../docs/validation/2026-10-10-jev-route-outcome/REPORT.md)。补首次静态文本及结果题执行前观察，增加真实可编辑入口和wire断言；1235单元/契约、5跳过，build及受控SDK4/4通过。最终真实博查6/12：输入/下拉6/6，两个入口6/6首次路由低置信（新增文本退化保留）。同后态不同前态的保留约束违反反例仍3/3假完成，独立限制题/变化对照仅unknown，候选不采用、policy不默认启用。普通Agent/SDK/Gate未改，实时入口及全链验收未完成、不新增勾选、未重启。


## 1. 已完成基线（原版本）

- [x] 1.1 冻结原实现/证据映射；新协议版本由恢复1.1统一冻结。（JEV-R0、TCON-JEV-02/09）
- [x] 1.2 建立独立对象oracle；对象键/终点/副作用判据继续复用，4.x新增序列反例。（TCON-JEV-02/03/05/09）

## 2. 已完成对象机制（原版本）

- [x] 2.1 共同读回三态与未知出口；新局部任务消费者需4.2接入重验。（TCON-JEV-02/03/09）
- [x] 2.2 局部失效与真实页面生命周期机制；跨批次连续性未据此验收。（TCON-JEV-01/04/05/09）
- [x] 2.3 旧目标约束修订局部失效；历史测试成立范围保留，新“位置/适用性/完成分离”由4.1取代原直接清理策略。（TCON-JEV-05/08/09）

## 3. 效果与真实任务验收

- [ ] 3.1 比较新循环有/无显式进度投影。（依赖4.1/4.2、参数2.6；JEV-R4/R5、TCON-JEV-06/10/12）

  同provider/同任务/同候选/同正确读回，仅改进度呈现；覆盖部分完成、第二对象改值、未知归属、已填未保存、正常例。保存全部请求和实际结果，误完成/重复/覆盖/总成本分报，无收益可撤该投影。不能将读回机制修复归为参数收益；与参数3.1共用相容证据。

- [ ] 3.2 真实PLAN/Bocha/SDK多对象验收。（依赖4.1/4.2、恢复2.2/4.1、参数4.2；TCON-JEV-02/05/08/09/12）

  自然语言起跑，补值/修改真实投递并接纳，不预置完美PLAN。两对象同名/不同值、重排重建、真实范围修改与“第一项不变”、保存/只填终点、未知回执均按独立对象ID/值/数量/副作用核验；实际命中证据不可缺。复用八类/十二类矩阵相容run，缺类补跑，不重复计费计分；冻结PLAN回放与真正初始PLAN结果分开报告，失败继续开放。

- [ ] 3.3 对账实际交付范围与回退。（依赖3.1/3.2；JEV-R6独立）

  每个对象Requirement/Scenario链接版本、机械/模型/完整任务证据、参数采用或撤回。更新TCO与报告，执行OpenSpec strict/migration检查；真实业务推广仍由恢复3.3验，不因文档通过归档产品完成。

## 4. 新批次证据适配

- [ ] 4.1 分离位置线索、当前适用性、当前完成证据。（依赖恢复1.3，与参数2.6/恢复4.1联调；Task batches preserve facts without inheriting conclusions、Changed facts invalidate only affected progress；JEV-R2/R4、TCON-JEV-02/04/05/09）

  复用controller共同失效/绑定、journal、PageActionIndex。新批次替换未执行指令但保留真实操作历史与结构位置；观察/user事实过期禁止旧响应消费，语义范围变化由JEV确认，不用字符串包含/唯一项判断归属。新batch ID本身不清所有事实；旧结论也不能自动有效。
  固定主动修改报告的原序列作为红例：改第二值并声明第一不变不能清丢第一位置后串写；相反例真正换范围必须重绑。同值revision、行重排、DOM重建、旧结果迟到、未决操作跨批次均覆盖，独立第一对象值/实际副作用oracle判。运行 `npx vitest run tests/jev-fill-controller.test.ts tests/workspace-journal.test.ts tests/page-action-index.test.ts`，随后真实SDK序列与Bocha语义分支各自留证，不能仅以更多unknown算修复成功。

- [ ] 4.2 将局部结果工具接到共同对象读回。（依赖4.1、参数2.7；Local verification distinguishes mechanical facts and semantic outcomes、Progress belongs to the intended object；JEV-R2/R4、TCON-JEV-02/03/09）

  controller共同读回消费者换当前task与新证据，归属/值/选择态已证实且无语义条件才机械满足；其余提供单一结果命题给JEV，不混待执行字段。局部完成交批内调度，批后整体完成由PLAN。未知结果保持可补证，不能阻断有据的独立下一步。
  反例：查询文本未选实体、编辑字段全有值但未保存、取消后旧摘要、同值异owner、跨对象拼凑、provider高概率但假完成；正常绑定读回、真实保存、只填不保存分别接受。运行controller以及 `npx playwright test tests/e2e/jev-mode.spec.ts tests/e2e/jev-observation.spec.ts`，Bocha结果题真实对照后自然语言全链；实际保存对象/副作用oracle拒假完成。生产SDK不得读取fixture隐藏oracle，测试模拟provider仅证明消费机制。

<details>
<summary>原任务正文与全部证据（保留原编号/当时状态；实施以当前清单为准）</summary>

# Tasks：对象进度证据

2026-09-29搜索链路：修复editable combobox输入候选、query/选择读回、同值选项SDK提前跳过和收起后重展开；37浏览器、1055单元（5跳过）及构建通过。真实两变体各3次仅2/6完整，其余为1次PLAN虚构page_evidence gap与3次input/click概率分散；原阈值不变，全部任务状态保持。[报告与全部原始结果](../../../../docs/validation/2026-09-29-jev-editable-search/REPORT.md)。

2026-09-29菜单时序与列表读回闭环：固定输入48调用正确支持9/24→24/24，完成证据36调用6/18→18/18，反例均拒绝；真实菜单最终6/6、双对象3/3正常完成，均每次1 PLAN且无recover/fallback。首版SDK名称回归已修正，所有失败保留。1055单测（5跳过）、115浏览器及构建通过；参数2.4局部出口关闭，3.x与恢复完整验收继续开放。[证据](../../../../docs/validation/2026-09-29-jev-transition-list-readback/REPORT.md)。

2026-09-29按用户授权完成PLAN→材料/patch→Dispatch→SDK局部约束链：专用提示词/约束合同、同名候选保留、命令标签、约束修订局部失效和当前结果核对。最终真实PLAN/Typesafe/SDK初始9/9、范围修改3/3，含1次初始PLAN格式修复；1046单测（5跳过）、27浏览器、构建通过。全部开发失败保留；完整矩阵/新留出/业务推广未通过，普通Agent/SDK/Gate/阈值不变。[证据](../../../../docs/validation/2026-09-29-jev-plan-chain/REPORT.md)。

2026-09-29用户已确认按[范围审查](../../../../docs/validation/2026-09-29-jev-plan-scope-review/REPORT.md)纠偏：参数优化覆盖专用PLAN→材料/patch→Dispatch→SDK读回。下方“材料扩展待确认”等执行记录仅是历史状态，不再是当前阻塞；普通Agent ReAct、SDK业务中立、独立Gate和采纳阈值保持不变。

2026-09-29异常观测修复：高置信candidate_feasible=none不再误标LOW_CONFIDENCE，改NO_CANDIDATE；执行阈值不变。benchmark超时退出前等待遥测，独立2秒grace防拖延硬截止。真实子进程红绿、1024单测（5跳过）及构建通过；受控HTTP/真实SDK/Langfuse四分支8个generation逐项对账，非真实模型业务验收。材料合同扩展仍待确认，任务不提前勾选。[证据](../../../../docs/validation/2026-09-29-jev-observation-recovery/REPORT.md)。

2026-09-29显式进度消融：84次固定请求两臂均42/42（39动作支持、3正确拒绝），删progress输入token少5.67%但无时延收益；真实SDK两臂各18场景行为相同，另12次JEV调用。四条路径无模型；保存实际成功但controller仍需观察。仅导出现有benchmark两个helper，生产参数/PLAN/Gate/阈值不变；单候选、受控材料不作完整业务验收，3.x保持开放。[证据](../../../../docs/validation/2026-09-29-jev-progress-ablation/REPORT.md)。

2026-09-29动作契约与续跑补证：48次PLAN对照中候选结构20/24、基线23/24，原授权任务候选3/3生成gap，未采用且生产prompt不变。评测修复按两臂配置追加repairSuffix、增加独立counts检查；JEV授权回答不再改变taskInput触发重建PLAN，旧真实SDK反例PLAN=2，新为1且material不变。1020单测、26浏览器和构建通过。真实授权3尝试：2次Dispatch低置信、1次Gate超时+总截止记录不完整；超时远端当前只见PLAN。材料扩展仍待确认，不提前勾选。[证据](../../../../docs/validation/2026-09-29-jev-plan-action-contract/REPORT.md)。

2026-09-29约束取证与Gate修复：已证明相反request约束可生成相同Dispatch wire，旧request在patch后保留；goal.constraints材料扩展待用户确认，尚未修改PLAN/schema。修复Gate刷新句柄、低置信尝试key、Langfuse generation ID冲突及日志采集开关；1018单测、24浏览器与构建通过。真实Gate运行仍等待授权；授权fixture在PLAN层生成gap，未命中Gate。最终远端8/8唯一generation且I/O对账通过；不计完整业务验收、不提前勾选。详见[本轮证据](../../../../docs/validation/2026-09-29-jev-constraint-flow-and-gate/REPORT.md)。

2026-09-29下一步题意/状态取证：本地候选使用实际expanded状态及下一次交互题意；固定输入39/54→51/54，但真实A菜单0/6、B菜单0/6，双对象3/3，2.4继续开放。PLAN开发71/72结构有效（另有1条语义失败）、新留出20/24，均未完整语义验收；观测回读仅闭合A/Gate Off正常与低置信两个样本。详见[本轮证据](../../../../docs/validation/2026-09-29-jev-criteria-and-contract/REPORT.md)。

2026-09-29后续进展：PLAN 新建数据/已有定位的角色说明已作为本地候选接入；无归属 menuitem 不再被过滤。双对象两批 2/3、3/3，菜单修复后 0/6，完整验收仍未通过。994 单元/契约、22 浏览器回归及构建通过；原开发集补检查暴露精确值与终点错误，case16 测试依据冲突单列。保持 4/7，详见[后续证据](../../../../docs/validation/2026-09-29-jev-plan-role-and-menu/REPORT.md)。

2026-09-29补充：沿2.1/2.2修复保存摘要被推断点击排除的问题，补取消、DOM重建、stale重试反例；最终机制回归通过，完整任务仍有PLAN漏值。保持4/7，3.x不关闭。[本轮证据](../../../../docs/validation/2026-09-29-jev-entry-and-completion/REPORT.md)。

2026-09-28实施更新：1.1、1.2、2.1、2.2的共同读回、独立oracle和页面生命周期机制检查完成；3.x真实效果/业务验收未完成。详见[实施记录](../../../../docs/validation/2026-09-28-jev-decision-input-implementation/REPORT.md)；原[design核对](design.md#progress-review)保留为实施前基线。保留原7个ID和原JEV-R/TCON，任务内分步不另编号为里程碑。

## 1. 依据与判定

- 历史任务 1.1（当时已完成）：冻结实现/证据映射。（JEV-R0；TCON-JEV-02/09）

  输入三条Requirement、controller读回/绑定/patch链及恢复manifest。源码核对部分已完成；补当前workspace/SDK/prompt/provider/采纳配置和一条真实对象观察/动作/读回链。记录哪些旧证据能复用、哪些版本不相容，给每Scenario关联实际入口和缺口。**出口：** 不是“文件存在”清单，而是可重现版本及三合同逐项已实现/待修/待验表；未冻结真实运行不得勾选。

- 历史任务 1.2（当时已完成）：建立独立对象oracle。（依赖1.1；TCON-JEV-02/03/05/09）

  复用 `tests/fixtures/jev-autonomy-scenarios.ts`、现有benchmark指标/fixture测试。定义真实对象键、当前字段值、持久化及用户终点，不能引用controller完成判定。至少包含：错行同名同值、唯一无owner、正常绑定、多个可能owner、只改第二对象、重排、要求保存/只填不保存。向oracle注入交换对象/假保存产物必须失败，正常不同顺序必须通过。**出口：** 保存oracle自测与反例结果；断言对象/副作用，不只断言出现某工具名。

## 2. 对象证据闭环

- 历史任务 2.1（当时已完成）：修共同读回依据与未知出口。（依赖1.2；前两条Requirements；TCON-JEV-02/03/09）

  1. `tests/jev-fill-controller.test.ts`先复现“绑定失效/缺owner→标签值唯一→错误满足”，同时有新鲜明确绑定/正常单对象通过例；验证反例在旧实现失败。
  2. 修改 `src/server/jev-fill-controller.ts::intentHasReadback/intentReadback`共同判断，按design新增同文件`assessIntentReadback`返回三态证据，原布尔入口作兼容包装；沿`nextMaterial`所有完成消费者检查，不能只删请求中的completed。
  3. 明确未满足与未知的不同原因；未知可继续定位/观察，已有足够下一动作证据不受全局屏障。复用PageActionIndex/journal，不加业务名/金额常量、不额外每字段问PLAN。
  4. 运行 `npx vitest run tests/jev-fill-controller.test.ts tests/task-material.test.ts tests/jev-agent.test.ts`；只有涉及index/journal时补相应现有测试。记录修复前失败、修复后通过和正常邻例。

  **出口：** 错对象不满足、明确绑定仍推进、未知仍能取证；如某分支无需改动，用具体代码及可运行检查解释，不重复造机制。

- 历史任务 2.2（当时已完成）：验证局部失效和真实页面生命周期。（依赖2.1；第三条Requirement；TCON-JEV-01/04/05/09）

  1. 复用`applyPatch/clearChangedGoalState`，补第二对象值修改、objectRef变化、文档切换、重挂载/重排、迟到旧回包的序列检查；跨目标依赖按真实引用传播，无关对象不得清空重填。
  2. 在 `tests/e2e/jev-mode.spec.ts` / `tests/e2e/jev-observation.spec.ts` 及现有fixture增加能实际触发DOM重建/异步读回的最小场景，独立核对对象ID/值/数量/终点。页面未应用输入时，不以success回包关闭目标。
  3. 执行 `npx playwright test tests/e2e/jev-mode.spec.ts tests/e2e/jev-observation.spec.ts`，按受影响共享代码补Agent/scripted/Gate现有回归；由恢复包3.2汇总隔离证据，不重复另一套套件。

  **出口：** 当前版本的对象证据机制可被两个参数实验臂共同复用；记录用户修改不误伤其他对象、未知可继续的真实轨迹。测试需证明分支实际命中。

- 历史任务 2.3（当时已完成）：验证当前目标约束修订的局部失效。（依赖恢复1.3约束子合同，与参数2.5联调；Changed facts invalidate only affected progress；TCON-JEV-05/08/09）

  使用现有applyPatch/完整PLAN替换/clearChangedGoalState；约束替换/清空后清除本目标旧绑定与完成证据，复用真实dependsOn传播，无关目标保留。补旧JEV回包迟到、仅改范围不改值、兼容patch省略字段、真实SDK重读的区分反例。**出口：** 机制红绿及真实SDK状态/动作证据，用户的新对象范围不会被旧绑定覆盖；不由schema通过推断语义完成。

## 3. 参数收益与交付

- 历史任务 3.1（当时未完成）：比较有/无显式进度投影。（依赖2.2；JEV-R4/R5；TCON-JEV-06/10/12）

  参数包2.2先交付进度投影，此处与参数包3的效果评估共用证据，不阻塞对象包2.1/2.2或参数包编码，不重跑重复收费。两臂同修正读回、同材料/候选/采纳/provider，只改变进度呈现；至少覆盖部分完成、第二对象修改、未知归属、已填未保存和正常成功邻例。记录全请求/响应、JEV实际采用、错完成/重填/覆盖/费用。**出口：** 可证明收益或有依据撤回；不能把机制修复的收益归给进度参数。

- 历史任务 3.2（当时未完成）：真实PLAN/JEV/SDK多对象验收。（依赖2.3、恢复2.2对应PLAN合同及参数2.5；TCON-JEV-02/05/08/09/12）

  当前前置：按design的Static list readback follow-up修复静态列表证据缺失；先SDK真实浏览器红绿与同值不同owner反例，再完整菜单重复及多对象邻例。共用SDK回归普通Agent，不能将保存成功但未结束计为完整通过。

  从自然语言起跑，不预置完美材料。复用恢复八类/参数十二类中版本相容的多对象、补值、修改、重建案例；独立核对字段、对象数量和各用户终点，同一run只计一次。固定用户回答脚本、记录actual model和真实JEV采用，纯确定性成功单列。**出口：** 有实际任务结果及失败分母，而不是model completed；缺场景/错误仍保留未完成。

- 历史任务 3.3（当时未完成）：对账并决定交付范围。（依赖3.2；三条Requirements；JEV-R6另验）

  为每Scenario链接机制检查、完整任务run、版本及参数采用/撤回；更新既有TCO增量入口与实施报告，原报告不改写。运行 `openspec validate --all --strict --no-interactive`、`python openspec/migration/check.py`。**出口：** 只同步实际交付并有证据的行为；部分实验/业务验收未闭合保持active，不以文档验证宣称R6完成。

2026-09-29本轮证据：[页面取证/候选参数/PLAN兼容](../../../../docs/validation/2026-09-29-jev-gap-effect/REPORT.md)。未勾选额外任务；局部模型样本不能替代完整矩阵、语义审查与R6。


2026-10-09充值后续验：[报告](../../../../docs/validation/2026-10-09-jev-funded-acceptance/REPORT.md)。PLAN恢复；修复单候选非法排序请求、422错误分类，采用真实78次对照有局部收益的repair后缀（显式检查32/39→38/39，非全面语义通过）。自然语言双对象修后仍2/3，最终补值1/3；受控非法草稿repair+回答3/3值正确但完整2/3。1127单元、40浏览器及build通过；初始PLAN漏目标/名称错绑、patch清绑定后重复点击label仍未解决，不关闭任务或完整矩阵。


2026-10-09目标续行验收：[完整报告](../../../../docs/validation/2026-10-09-jev-goal-continuity/REPORT.md)。落实纯约束删减后的字段读回、初始PLAN延期目标保留、未完成对象编辑归属续行；工程1144单元/40浏览器/build通过。最终自然语言博查双对象2/3、补值3/3；此前确认批补值1/3、冻结对象PLAN0/3仍保留。原始PLAN遗漏名称、patch残留跨字段约束及排序低置信未解决，完整矩阵/R6仍开放；本轮不新增勾选，不统一重启。


2026-10-09补充回答条件更新：[报告](../../../../docs/validation/2026-10-09-jev-constraint-revision/REPORT.md)。264次真实PLAN对照后局部采用patch候选2，原始错误材料+真实patch/博查/SDK从4/6到6/6；自然语言补值2/3（页面值3/3正确）、双对象3/3。435定向契约、40浏览器及build通过；初始名称遗漏、改写outcome后字段绑定被清空和排序弃权仍开放。不勾整任务，不宣称完整参数优化完成，未统一重启。


2026-10-09字段绑定复验：[报告](../../../../docs/validation/2026-10-09-jev-binding-revalidation/REPORT.md)。patch与完整PLAN共用位置/完成证据失效入口，描述改写保留合格字段位置但需独立结果题复验；最终原失败回放3/3、自然语言补值3/3、冻结双对象保存反例3/3。1162单元、40浏览器及build通过。debug扫查10/16仍未完成；对象完成入口候选虽固定五字段0/6→4/6，却真实双对象0/3且两次假完成，已完整撤回，失败全部保留。PLAN漏名称/终点、排序与动作置信、中途修改夹具投递≠接纳、授权路径仍开放；不勾整任务，不统一重启。

</details>
