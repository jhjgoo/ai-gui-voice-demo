# Tasks：恢复与验收

2026-09-29搜索链路：修复editable combobox输入候选、query/选择读回、同值选项SDK提前跳过和收起后重展开；37浏览器、1055单元（5跳过）及构建通过。真实两变体各3次仅2/6完整，其余为1次PLAN虚构page_evidence gap与3次input/click概率分散；原阈值不变，全部任务状态保持。[报告与全部原始结果](../../../docs/validation/2026-09-29-jev-editable-search/REPORT.md)。

2026-09-29完整场景查漏：现有18项SDK冒烟全部通过，但debug真实PLAN/JEV/SDK仅5/15完整；原补值成功未触发真实gap回答，测试修正后独立3/3通过（真实问题ID→resume→fill_plan_patch）。已定位PLAN终点/虚构缺口、搜索input候选缺失、主动修改被gap校验拒绝等断点。产品src本轮未改；参数仍7/9、对象5/8、恢复0/10，完整矩阵保持开放。[证据](../../../docs/validation/2026-09-29-jev-matrix-audit/REPORT.md)，[覆盖差集](../../../docs/validation/2026-09-29-jev-matrix-audit/COVERAGE.md)。

2026-09-29多form入口修复：移除预算内多form数量前置拒绝，保留祖先/对象/阈值；真实链旧0/3，新9/9。coverage字段说明对照21/24→23/24结构有效；最终多form9/9，PLAN修复6/9→1/9，残留失败保留。最终菜单1/6；1047单测（5跳过）、29浏览器、构建通过。未通过完整矩阵/新留出/R6，不提前关闭任务。[证据](../../../docs/validation/2026-09-29-jev-multiform-plan-contract/REPORT.md)。

2026-09-29按用户授权完成PLAN→材料/patch→Dispatch→SDK局部约束链：专用提示词/约束合同、同名候选保留、命令标签、约束修订局部失效和当前结果核对。最终真实PLAN/Typesafe/SDK初始9/9、范围修改3/3，含1次初始PLAN格式修复；1046单测（5跳过）、27浏览器、构建通过。全部开发失败保留；完整矩阵/新留出/业务推广未通过，普通Agent/SDK/Gate/阈值不变。[证据](../../../docs/validation/2026-09-29-jev-plan-chain/REPORT.md)。

2026-09-29用户已确认按[范围审查](../../../docs/validation/2026-09-29-jev-plan-scope-review/REPORT.md)纠偏：参数优化覆盖专用PLAN→材料/patch→Dispatch→SDK读回。下方“材料扩展待确认”等执行记录仅是历史状态，不再是当前阻塞；普通Agent ReAct、SDK业务中立、独立Gate和采纳阈值保持不变。

2026-09-29异常观测修复：高置信candidate_feasible=none不再误标LOW_CONFIDENCE，改NO_CANDIDATE；执行阈值不变。benchmark超时退出前等待遥测，独立2秒grace防拖延硬截止。真实子进程红绿、1024单测（5跳过）及构建通过；受控HTTP/真实SDK/Langfuse四分支8个generation逐项对账，非真实模型业务验收。材料合同扩展仍待确认，任务不提前勾选。[证据](../../../docs/validation/2026-09-29-jev-observation-recovery/REPORT.md)。

2026-09-29显式进度消融：84次固定请求两臂均42/42（39动作支持、3正确拒绝），删progress输入token少5.67%但无时延收益；真实SDK两臂各18场景行为相同，另12次JEV调用。四条路径无模型；保存实际成功但controller仍需观察。仅导出现有benchmark两个helper，生产参数/PLAN/Gate/阈值不变；单候选、受控材料不作完整业务验收，3.x保持开放。[证据](../../../docs/validation/2026-09-29-jev-progress-ablation/REPORT.md)。

2026-09-29动作契约与续跑补证：48次PLAN对照中候选结构20/24、基线23/24，原授权任务候选3/3生成gap，未采用且生产prompt不变。评测修复按两臂配置追加repairSuffix、增加独立counts检查；JEV授权回答不再改变taskInput触发重建PLAN，旧真实SDK反例PLAN=2，新为1且material不变。1020单测、26浏览器和构建通过。真实授权3尝试：2次Dispatch低置信、1次Gate超时+总截止记录不完整；超时远端当前只见PLAN。材料扩展仍待确认，不提前勾选。[证据](../../../docs/validation/2026-09-29-jev-plan-action-contract/REPORT.md)。

2026-09-29约束取证与Gate修复：已证明相反request约束可生成相同Dispatch wire，旧request在patch后保留；goal.constraints材料扩展待用户确认，尚未修改PLAN/schema。修复Gate刷新句柄、低置信尝试key、Langfuse generation ID冲突及日志采集开关；1018单测、24浏览器与构建通过。真实Gate运行仍等待授权；授权fixture在PLAN层生成gap，未命中Gate。最终远端8/8唯一generation且I/O对账通过；不计完整业务验收、不提前勾选。详见[本轮证据](../../../docs/validation/2026-09-29-jev-constraint-flow-and-gate/REPORT.md)。

2026-09-29下一步题意/状态取证：本地候选使用实际expanded状态及下一次交互题意；固定输入39/54→51/54，但真实A菜单0/6、B菜单0/6，双对象3/3，2.4继续开放。PLAN开发71/72结构有效（另有1条语义失败）、新留出20/24，均未完整语义验收；观测回读仅闭合A/Gate Off正常与低置信两个样本。详见[本轮证据](../../../docs/validation/2026-09-29-jev-criteria-and-contract/REPORT.md)。

2026-09-29后续进展：PLAN 新建数据/已有定位的角色说明已作为本地候选接入；无归属 menuitem 不再被过滤。双对象两批 2/3、3/3，菜单修复后 0/6，完整验收仍未通过。994 单元/契约、22 浏览器回归及构建通过；原开发集补检查暴露精确值与终点错误，case16 测试依据冲突单列。保持 0/10，详见[后续证据](../../../docs/validation/2026-09-29-jev-plan-role-and-menu/REPORT.md)。

2026-09-29执行补充：2.2新增对象值组checker与9输入×2臂×3次真实PLAN对照；candidate仍漏名称，未采用、未结题。2.3实际读回正常1PLAN+4JEV generation，其他分支未补齐。保持0/10。[本轮证据](../../../docs/validation/2026-09-29-jev-entry-and-completion/REPORT.md)。

2026-09-28状态见[进度核对](design.md#progress-review)。原始29份证据与7项当前源码/构建hash已核验，机制并非全未实现；现有模型/完整任务证据仍不足。保留原10项ID、原任务1～6映射及JEV-R/TCON；以下命令/步骤是后续执行要求，本轮未跑。

## 1. 核对与宿主恢复

- [ ] 1.1 完成原任务1～6的实现/证据映射与运行冻结。（JEV-R0；两条新增Requirements）

  已完成历史报告/hash和主要controller源码核对。补齐每个修复分支→测试名称→实际run→当前文件版本→未测项；冻结整个受测依赖、prompt/schema、模型/thinking/provider、SDK bundle、Gate和环境，而非仅HEAD。**出口：** 可复现manifest及原始失败均保留；区分当前源码相符的历史证据和本版本新增验收，不重造已有runner。

- [ ] 1.2 验证真实user.answer/resume生命周期。（原任务1；JEV-R1/R3；TCON-JEV-05/08/09）

  1. 在 `tests/jev-agent.test.ts` 和 `tests/jev-fill-controller.test.ts` 核对已有三轮补充/选项/自由回答路径，缺项补反例；真实answer必须进入pendingAnswer→专用PLAN patch→apply→继续执行。
  2. 在现有 `tests/e2e/jev-mode.spec.ts` 或回答组件已有e2e入口验证取消/过期/重复回答、迟到patch、暂停后恢复。断言事实只接受一次、旧baseVersion不覆盖新事实、展示包装不变成内容。
  3. 复用对象包局部失效检查，只相关目标受影响；独立核对恢复后页面对象值及副作用数量。记录补充前/回答身份/patch/恢复动作链，不能用直接调用applyPatch替代真实resume。

  **出口：** 三轮真实协作能继续，取消和竞态不误写/重复派发；运行对应vitest/e2e并保存实际命中。

- [ ] 1.3 验证材料边界与语义进展。（原任务2/3；JEV-R1/R3；TCON-JEV-04/08/09；Explicit field intent and value provenance）

  1. 复用 `task-material.ts` 校验及 `patchMaterial/applyPatch`，在 `tests/task-material.test.ts`、controller/agent现有测试中覆盖非法引用、待写值只藏hints/outcome、跨对象intent/value错配。非法材料触发issue，修复前execute为0，修复后才继续。
  2. 覆盖同错误、revision-only、措辞变化、A→B→A无进展、第五次合法新事实；同时有真实相关字段修订的正常例。不得以递增版本算进展或按全会话次数拒绝正常用户信息。
  3. 记录每个issue、PLAN/patch调用角色和execute次数；普通ReAct不得执行性fallback。发现缺陷先让旧实现检查失败，再在共同入口修复。

  4. 增加并验证goal.constraints来源、边界及兼容合同：旧材料缺省可读，patch省略保留、[]显式清空、新数组替换；约束变化触发现有局部失效/语义进展，不被当成revision-only。该子项先提供给参数2.5和对象2.3。

  **入口：** `npx vitest run tests/task-material.test.ts tests/jev-fill-controller.test.ts tests/jev-agent.test.ts`。**出口：** 所有反例有触发证据及正常邻例；协议通过不等于PLAN语义评测通过。

## 2. 证据恢复与模型质量

- [ ] 2.1 验证可继续观察的恢复链。（原任务4；JEV-R2/R3/R4；Completion and action choices are separate）

  1. 使用真实组件复现表面/弹框错位、动态搜索、尾部“新建”入口、低置信后可消歧、全部候选不适用与高置信错误。fixture必须真的触发下拉加载/portal或所声称的分支，不用伪造最终observation替代全部路径。
  2. 对齐对象包读回修复后验证：完成未知但下一动作有据可推进，动作也无据则观察/等待；新证据恢复后可继续、没变化不忙循环。none分页仍可到后续正确候选，不降confidence凑通过。
  3. SDK动作发出后丢回执的故障组，用页面真实副作用计数证明先对账；已生效不得重发，未生效重新决策，未知等待。provider超时/协议错误按技术类别处理，不送PLAN生成内容。
  4. 修通用组件观察问题时记录共享SDK影响，交3.2回归；对象归属判断修复只由对象包做一次。

  **出口：** 每条失败有“实际命中→责任层→新证据→恢复/等待→独立结果”；正确等待不占正常任务成功数。

- [ ] 2.2 收敛PLAN语义并补新留出。（原任务1/2/6；JEV-R1/R5）

  1. 复用 `scripts/evaluate-jev-plan.ts`、`tests/jev-plan-eval.test.ts` 和24条开发输入（12initial/8patch/4repair）。先以null valueRef、遗漏用户需求、授权估值句入值、字数超限、混淆只填/保存验证checker会拒绝；合法不同拆法应接受，不锁定唯一PLAN JSON。
  2. 先对齐真实PLAN的initial/patch/repair输入、工具schema与消费者：约束进入当前goal.constraints，禁止只留在request；新建数据、已有定位、用户终点、授权生成、纯动作和真实gap分清。最小修改 `src/server/jev-plan-prompts.ts`，不得加入553/票据等case答案；仅改JEV PLAN。冻结候选后同模型/thinking/数据交错每条3次，报告结构、引用、覆盖、语义和原始失败分别的结果。
  3. 新增至少8条未参与调参的任务，按原dataset格式保存并hash；旧留出已见过，作为回归而非盲测。评估时expected不发送给模型，语义人工复核保存依据。
  4. 入口示例：`node --env-file-if-exists=.env --import tsx scripts/evaluate-jev-plan.ts --live --dataset <冻结数据路径> --arm candidate --repeats 3 --out <新的结果路径>`；实际candidate-key/model/thinking随记录明示。先不带live核对排程；dry-run不计模型验证。

  **出口：** 新留出及实际模型语义结果达到声明行为，所有失败保留；若仍有null引用/遗漏/终点错误不得因schema比例高而结题。与参数2.5共用原始用户需求/目标约束/实际wire/页面oracle对账；提示词、材料和消费各自记录贡献。相反约束和途中修改、两对象、授权生成及纯动作必须进入评测，新schema对照需兼容，不把旧prompt+不兼容schema当公平基线。

- [ ] 2.3 补齐实际调用及恢复观测证据。（原任务5；JEV-R0/R4/R5；TCON-JEV-06/10）

  1. 复用 `model-observer.ts`、controller诊断、agent展示；核对一次HTTP只有一个generation，input/output完整而去敏，started/completed为同生命周期而非两个“调用”。状态响应、controller采纳、SDK执行分开解释并可关联。
  2. 分别走PLAN initial/patch、Dispatch A/B、Gate开启/关闭以及技术失败/无provider调用分支，从Langfuse实际读取与原始请求逐项对账。内部确定性动作没有JEV调用应显示原因，不能造空generation。
  3. 运行 `npx vitest run tests/model-observer.test.ts tests/jev-agent.test.ts tests/jev-fill-controller.test.ts`；对重复结束/缺response/拒采纳做反例或局部变异检查，随后保存真实读回的trace/observation引用。

  **出口：** 人能回答“谁请求、看了什么、答了什么、为何采纳/拒绝、执行后如何”；历史1PLAN+2JEV样本不能替代所有新分支。

## 3. 完整任务与推广证据

- [ ] 3.1 完成原八类×3正常任务配对。（依赖1、2及对象共同机制；原任务6；JEV-R5/R6；TCON-JEV-12）

  1. 先按[验收条件](design.md#validation-and-dependencies)验证独立oracle：要求保存/只填不保存、只搜索未选实体、交换对象/重复创建/迟到覆盖均能区分。别用controller或模型自报完成作判定。
  2. 对照原恢复计划八类：完整两对象、缺值多轮补充、授权备值、修改、表面错位、动态搜索层级、对象重建及暂停恢复竞态。逐类映射当前runner/fixture，缺项先补真实交互，不把现有`--case all`冒充完整矩阵。
  3. 从自然语言和UI实际模型配置跑Agent/JEV同初态交错24对/48arms，记录真实PLAN、provider、SDK及用户补充。预声明哪些子目标需要JEV判断，核对实际采用；确定性成功单列、普通ReAct执行接管不计自主成功。
  4. 故障另组保留命中证据，等待不占24次正常完成。指定机制反例及当前JEV24/24符合用户终点才达到本地出口；修复后重跑受影响项及固定完整集，所有首次失败不删除。

  5. Typesafe完整矩阵与Bocha兼容证据分开：复用 `tests/jev-client.test.ts` 的协议/错误分类回归，对同一冻结输入做真实Bocha smoke并记录实际model/响应/费用；smoke只证明有限兼容，要声明业务等价须重复完整矩阵。未执行时明确保留缺口。

  **出口：** 24对原始记录、每次独立对象/终点证据、各类错误与实际JEV采用；把可复用run及差集供参数包十二类使用，不能八类代替十二类。

- [ ] 3.2 验证模式和共同执行边界未退化。（依赖3.1；TCON-JEV-01/06/09、TCON-REQ-01/TCON-AUTH-01）

  核对Agent prompt逐字hash与ReAct控制流、scripted无JEV PLAN、Gate On/Off。显式覆盖[审计F4～F6](../../migration/README.md#contract-enrichment-follow-up)：三模式授权拒绝返回原提议者；Agent空必填/用户终点/ready判断；稳定批量前缀和首异常停止（Gate关闭也有效）。复用现有测试，不足再补区分性反例；运行适用单元、`npm run build`和浏览器回归，记录实际SDK加载hash及跳过原因。**出口：** 共享变更影响已验证，不靠更改普通Agent prompt消除对照差异；重启只证明版本加载。

- [ ] 3.3 完成授权业务R6及两轮回归。（依赖3.2；JEV-R6）

  在明确授权的业务环境执行5～10条代表性任务和两轮回归，按[推广出口](design.md#rollout)对账正确性、自主性、端到端时延/每正确任务成本、错误分类、Gate授权与观测。Agent与JEV信息/终点相同，成本含失败和PLAN修订；价格未知或无实际JEV采用不能宣布收益。普通PLAN patch与执行性ReAct分别统计。**出口：** 各项业务证据满足才推广；无环境/授权或失败保持未验证，不用本地24/24代替。

- [ ] 3.4 更新事实与交付范围。（依赖3.3）

  对两条Requirements每个Scenario建立任务/run/实际断言映射，更新唯一TCO既有增量和实施报告，保留历史失败；运行 `openspec validate --all --strict --no-interactive`、`python openspec/migration/check.py`。只有本change行为与出口有证据才同步归档；部分机制可记录已交付，未验收的完整任务/业务出口继续active。**出口：** 状态、证据版本、主规格一致，不将“文档齐全”写成“产品完成”。

2.2本轮细化：按design的Gap contract follow-up比较gap工具说明与真实阻塞行为，保持系统prompt/阈值，真缺值和patch邻例不可退化；page_evidence调度冲突沿2.1补机制与真实任务验证，不把schema通过当业务完成。

2.2兼容修复子项：initial/repair/patch在已有thinking配置下采用provider支持的工具选择方式；源头runOptions→controller和benchmark必须对齐，auto仍强制验证输出，不修改默认模型/thinking。以HTTP400复现、替身红绿、真实provider/SDK、普通Agent隔离为出口，语义评测和完整矩阵继续单列。

2026-09-29本轮证据：[页面取证/候选参数/PLAN兼容](../../../docs/validation/2026-09-29-jev-gap-effect/REPORT.md)。未勾选额外任务；局部模型样本不能替代完整矩阵、语义审查与R6。


2026-09-30同向决策已接入，1071单测/40浏览器/build通过，实际debug全链仅20/45完整；仍有PLAN终点/虚构gap、保存/完成低置信等失败。Langfuse v2回读27/27 generation I/O匹配；所有原始失败与未采用prompt/model候选保留。[本轮证据](../../../docs/validation/2026-09-30-jev-staged-requests/REPORT.md)。3.1/3.2保持开放，不以工程通过或小样本6/6关闭；无重启/部署/提交。


2026-10-01继续实施：2.1先红绿修复完成题LOW_CONFIDENCE错误跳过当前目标，独立动作判断仍须通过原阈值，保留陈旧/拒绝/未知副作用反例。2.2冻结错误终点与虚构gap输入，先验checker再比较明确结果分类合同，模型与schema固定、原始失败保留；1.2核对真实修改入口与故障触发后再闭合3.x。详见design末节，整项状态不提前关闭。


2026-10-01续行证据：[完成链路修复与最终矩阵](../../../docs/validation/2026-10-01-jev-completion-chain/REPORT.md)。完成未知不再跳过独立动作；按实际证据抑制同题重问，后页候选仍可达；完成输入补当前goal最近已验证动作。1081单测/40浏览器/build通过。固定完成输入12/18→16/18，PLAN合同候选23/27→25/27但仍虚构gap，未采用。最终源码debug仅23/45完整（中间版本另批29/45），两批原始失败均保留，不声明稳定增益。延迟搜索排序选click后效果未出现、保存弃权、补值后旧约束及主动修改入口继续开放；不关闭本包任何额外任务、不重编号。

最终矩阵P1补证：丢回执变体第3次实际触发后再次派发相同点击，应用计数2却ready_for_submit；不能归入未触发。先由恢复2.1/2.3修复未决副作用重发及unknown误标not_sent，独立回归保护合法后续动作，不按业务名增加黑名单。完整证据见上述报告。
