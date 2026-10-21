# JEV 决策输入实施任务

2026-09-29搜索链路：修复editable combobox输入候选、query/选择读回、同值选项SDK提前跳过和收起后重展开；37浏览器、1055单元（5跳过）及构建通过。真实两变体各3次仅2/6完整，其余为1次PLAN虚构page_evidence gap与3次input/click概率分散；原阈值不变，全部任务状态保持。[报告与全部原始结果](../../../docs/validation/2026-09-29-jev-editable-search/REPORT.md)。

2026-09-29完整场景查漏：现有18项SDK冒烟全部通过，但debug真实PLAN/JEV/SDK仅5/15完整；原补值成功未触发真实gap回答，测试修正后独立3/3通过（真实问题ID→resume→fill_plan_patch）。已定位PLAN终点/虚构缺口、搜索input候选缺失、主动修改被gap校验拒绝等断点。产品src本轮未改；参数仍7/9、对象5/8、恢复0/10，完整矩阵保持开放。[证据](../../../docs/validation/2026-09-29-jev-matrix-audit/REPORT.md)，[覆盖差集](../../../docs/validation/2026-09-29-jev-matrix-audit/COVERAGE.md)。

2026-09-29菜单时序与列表读回闭环：固定输入48调用正确支持9/24→24/24，完成证据36调用6/18→18/18，反例均拒绝；真实菜单最终6/6、双对象3/3正常完成，均每次1 PLAN且无recover/fallback。首版SDK名称回归已修正，所有失败保留。1055单测（5跳过）、115浏览器及构建通过；参数2.4局部出口关闭，3.x与恢复完整验收继续开放。[证据](../../../docs/validation/2026-09-29-jev-transition-list-readback/REPORT.md)。

2026-09-29多form入口修复：移除预算内多form数量前置拒绝，保留祖先/对象/阈值；真实链旧0/3，新9/9。coverage字段说明对照21/24→23/24结构有效；最终多form9/9，PLAN修复6/9→1/9，残留失败保留。最终菜单1/6；1047单测（5跳过）、29浏览器、构建通过。未通过完整矩阵/新留出/R6，不提前关闭任务。[证据](../../../docs/validation/2026-09-29-jev-multiform-plan-contract/REPORT.md)。

2026-09-29动态菜单继续取证：固定输入剪枝17/27→19/27但邻例退化，两候选均未采用。保存fixture补可见结果且独立oracle不变；真实菜单旧/新fixture各0/6，28项浏览器回归和构建通过，2.4仍开放。[证据](../../../docs/validation/2026-09-29-jev-menu-parameter-audit/REPORT.md)。

2026-09-29按用户授权完成PLAN→材料/patch→Dispatch→SDK局部约束链：专用提示词/约束合同、同名候选保留、命令标签、约束修订局部失效和当前结果核对。最终真实PLAN/Typesafe/SDK初始9/9、范围修改3/3，含1次初始PLAN格式修复；1046单测（5跳过）、27浏览器、构建通过。全部开发失败保留；完整矩阵/新留出/业务推广未通过，普通Agent/SDK/Gate/阈值不变。[证据](../../../docs/validation/2026-09-29-jev-plan-chain/REPORT.md)。

2026-09-29用户已确认按[范围审查](../../../docs/validation/2026-09-29-jev-plan-scope-review/REPORT.md)纠偏：参数优化覆盖专用PLAN→材料/patch→Dispatch→SDK读回。下方“材料扩展待确认”等执行记录仅是历史状态，不再是当前阻塞；普通Agent ReAct、SDK业务中立、独立Gate和采纳阈值保持不变。

2026-09-29异常观测修复：高置信candidate_feasible=none不再误标LOW_CONFIDENCE，改NO_CANDIDATE；执行阈值不变。benchmark超时退出前等待遥测，独立2秒grace防拖延硬截止。真实子进程红绿、1024单测（5跳过）及构建通过；受控HTTP/真实SDK/Langfuse四分支8个generation逐项对账，非真实模型业务验收。材料合同扩展仍待确认，任务不提前勾选。[证据](../../../docs/validation/2026-09-29-jev-observation-recovery/REPORT.md)。

2026-09-29显式进度消融：84次固定请求两臂均42/42（39动作支持、3正确拒绝），删progress输入token少5.67%但无时延收益；真实SDK两臂各18场景行为相同，另12次JEV调用。四条路径无模型；保存实际成功但controller仍需观察。仅导出现有benchmark两个helper，生产参数/PLAN/Gate/阈值不变；单候选、受控材料不作完整业务验收，3.x保持开放。[证据](../../../docs/validation/2026-09-29-jev-progress-ablation/REPORT.md)。

2026-09-29动作契约与续跑补证：48次PLAN对照中候选结构20/24、基线23/24，原授权任务候选3/3生成gap，未采用且生产prompt不变。评测修复按两臂配置追加repairSuffix、增加独立counts检查；JEV授权回答不再改变taskInput触发重建PLAN，旧真实SDK反例PLAN=2，新为1且material不变。1020单测、26浏览器和构建通过。真实授权3尝试：2次Dispatch低置信、1次Gate超时+总截止记录不完整；超时远端当前只见PLAN。材料扩展仍待确认，不提前勾选。[证据](../../../docs/validation/2026-09-29-jev-plan-action-contract/REPORT.md)。

2026-09-29约束取证与Gate修复：已证明相反request约束可生成相同Dispatch wire，旧request在patch后保留；goal.constraints材料扩展待用户确认，尚未修改PLAN/schema。修复Gate刷新句柄、低置信尝试key、Langfuse generation ID冲突及日志采集开关；1018单测、24浏览器与构建通过。真实Gate运行仍等待授权；授权fixture在PLAN层生成gap，未命中Gate。最终远端8/8唯一generation且I/O对账通过；不计完整业务验收、不提前勾选。详见[本轮证据](../../../docs/validation/2026-09-29-jev-constraint-flow-and-gate/REPORT.md)。

2026-09-29下一步题意/状态取证：本地候选使用实际expanded状态及下一次交互题意；固定输入39/54→51/54，但真实A菜单0/6、B菜单0/6，双对象3/3，2.4继续开放。PLAN开发71/72结构有效（另有1条语义失败）、新留出20/24，均未完整语义验收；观测回读仅闭合A/Gate Off正常与低置信两个样本。详见[本轮证据](../../../docs/validation/2026-09-29-jev-criteria-and-contract/REPORT.md)。

2026-09-29后续进展：PLAN 新建数据/已有定位的角色说明已作为本地候选接入；无归属 menuitem 不再被过滤。双对象两批 2/3、3/3，菜单修复后 0/6，完整验收仍未通过。994 单元/契约、22 浏览器回归及构建通过；原开发集补检查暴露精确值与终点错误，case16 测试依据冲突单列。保持 5/8，详见[后续证据](../../../docs/validation/2026-09-29-jev-plan-role-and-menu/REPORT.md)。

2026-09-29继续验证：候选事实共享和读回修复已接入；真实两批双对象分别2/3、1/3正确，剩余失败是PLAN漏名称并误报完成。2.4、3.1、3.2继续未验收；保持5/8，不以JEV四次全采纳代替业务正确。[本轮证据](../../../docs/validation/2026-09-29-jev-entry-and-completion/REPORT.md)。

**Goal：** 在现有JEV运行链交付当前目标事实、可信进度和最近执行效果，剥离管理字段，保留正确候选映射与执行闭环。
**Architecture：** 专用PLAN备值/修订，现有Dispatch选择，SDK观察/执行/读回；对象包负责共同读回修复，本包消费其结果。普通Agent保留ReAct，Gate独立。
**Tech Stack：** 现有TypeScript、Vitest、Playwright、provider adapter和Langfuse，不增加依赖。
**Spec：** [本包增量规格](specs/jev-dispatch/spec.md)与[明确实施决定](design.md#implementation-decision)。实施沿Superpowers executing-plans逐项推进，不另起计划。

2026-09-28范围修订：保留原7个ID，1～2改为具体开发交付，3保留完整验收。旧2.1/2.2的单因素比较、2.3的A/B/C择优移至design后续假设，不再阻塞编码，也不宣称已经执行。**实施更新：1.1、1.2、2.1～2.3已完成；3.1/3.2未完成，真实双对象任务仍被LOW_CONFIDENCE卡住。** 当前证据和版本边界见[实施记录](../../../docs/validation/2026-09-28-jev-decision-input-implementation/REPORT.md)。

## Global constraints

旧dispatchShape和采纳作为冻结对照；用户已授权按design“同向请求”验证分阶段消费者，验证通过才替换。数值confidence门槛、超时和普通Agent prompt不变。不加入业务词表/固定金额，不重新发明状态机、短引用编码、runner或常驻开关。保留dirty工作区，按当前文件hash冻结；原JEV-R/S/TCON不重编号。测试先证明旧行为/新缺口，再最小修改和回归；有实证的工程项可以先关闭，不必等效率收益证明。

## Review focus

- projection在请求构造后被`choose→projectionFor`重新写入：2.1直接检查evaluate最终实参。
- 缺owner唯一同值误判完成：对象包2.1修复，本包2.2不能复制旧布尔结果。
- 用户修改后旧动作结果仍当新进度：2.2检查文档/值版本及无关对象保留。
- 后页cN、重排/过期答案执行到错误对象：2.3验证冻结映射和新鲜度。
- 模型/generation completed被当页面成功：2.3关联拒采纳与实际effect，3.1独立对象oracle。

## 1. 开发基线与回归保护

- [x] 1.1 固定受影响链和可还原基线。（JEV-R0/R5；全部Requirements）

  **文件：** `src/server/jev-fill-controller.ts`、`tests/jev-fill-controller.test.ts`；复用既有验证记录目录记录本轮文件hash及实际命令。
  1. 保存当前源码/SDK/prompt/schema/实际provider与dispatchShape，记录旧请求、答案、最终采用及读回的对应关系；不重新要求先采齐60快照。
  2. 在现有controller测试固定一条真实结构的material/observation与evaluate捕获器，确认运行到`nextMaterial→choose→evaluate`；保留正常明确绑定可直接执行的邻例。
  3. 运行 `npx vitest run tests/jev-fill-controller.test.ts`，原有失败单列；不要先改prompt、采纳或预算配置消除失败。

  **交付：** 后续任务复用的请求捕获测试与基线身份。**完成断言：** 可定位发给provider的最终state/questions和选中候选，无须完成收益实验。（TCON-JEV-06/09/10）

- [x] 1.2 补独立对象/终点oracle的区分性回归。（依赖1.1；TCON-JEV-02/03/09/12）

  **文件：** `tests/fixtures/jev-autonomy-scenarios.ts`、`tests/benchmark/jev-autonomy-metrics.ts`及其现有测试。已有断言满足时复用，不重复建checker。
  1. 用真实fixture对象键/实体ID、字段值和用户终点判断；禁止调用controller完成布尔值生成expected。
  2. 检查错误产物必失败：交换两个同名对象、搜索未提交实体、要求保存却仅填值、只填任务被额外保存。合法不同顺序、明确绑定机械执行应通过。
  3. 运行 `npx vitest run tests/benchmark/jev-autonomy-metrics.test.ts tests/benchmark/jev-autonomy-scenarios.test.ts tests/fixtures/jev-autonomy-scenarios.test.ts`，保存新增反例修改前/后结果。

  **交付：** 能区分真实结果的现有oracle。**完成断言：** 错产物拒绝、正常邻例接受；不把收集60快照或provider付费回放作为本项出口。

## 2. 具体实现

- [x] 2.1 将管理信息从真实JEV请求移至宿主诊断。（依赖1.1；Compact references preserve execution meaning；TCON-JEV-06/09/10）

  **修改：** `src/server/jev-fill-controller.ts::nextMaterial/projectionFor/choose`；必要时调整`src/server/agent.ts`的诊断显示消费者。**测试：** `tests/jev-fill-controller.test.ts`、`tests/jev-agent.test.ts`。
  **输入/输出：** 输入仍为现有`JevRequest`；`projectionFor(request: JevRequest): JevProjectionSummary`保留签名，但改为不写入request的统计计算。`choose`使用宿主summary记录诊断，evaluate只收到wire请求。预算以最终wire JSON计数。
  1. 增加`dispatch wire excludes management metadata after choose`检查：捕获evaluate实参，state没有materialVersion/projection、goal没有id、values无revision；仍有value ID和完整目标值，questions候选不变。旧实现应失败。
  2. 在`nextMaterial`移除上述管理字段及自包含inputBytes固定点循环；material版本/候选映射/page cursor留宿主。将projection summary交给现有诊断，不通过state绕回模型。
  3. `projectionFor`去掉`state.projection = ...`及写回循环，`choose`不再让统计污染wire；将已有summary中的included/omitted/observation身份保留到宿主诊断。不得丢预算、采纳、新鲜度校验；其他controller请求路径按同一非突变约定回归，Gate请求不经过本次改造。
  4. 补`projection summary does not mutate request`、`stale decision remains rejected without wire revision`、`request budget measures actual wire bytes`；断言诊断仍可关联观察、统计仍存在，实际发送内容不含统计。
  5. 运行 `npx vitest run tests/jev-fill-controller.test.ts tests/jev-agent.test.ts`。

  **交付/出口：** provider最终实参符合指定字段合同，宿主校验与诊断完整。没有短引用重编码、模型择优或JEV成功率提升的前置条件。

- [x] 2.2 接入当前目标的可信进度和最近实际结果。（依赖2.1、对象包2.1/2.2；Decision facts have traceable relevance；TCON-JEV-02/05/06/09）

  **修改：** `src/server/jev-fill-controller.ts::nextMaterial/noteActionResult`，复用`goalDispatches`和对象包共同读回。**测试：** `tests/jev-fill-controller.test.ts`、`tests/task-material.test.ts`、`tests/jev-agent.test.ts`。
  **输入：** 当前ready goal、TaskMaterial、观察、PageActionIndex、该goal的goalDispatches；不新增历史存储。**输出：** design固定的`progress[]/recentAction?`，保留原goal.outcome/objectRef、intents、goal.valueRefs对应值、page/coverage/dependencies。
  1. 先补`progress does not satisfy another owner with equal value`、`unknown progress still permits observation`；期望status来自对象包三态共同判断，不再独立用label/value计算completed。
  2. 为当前goal每个intent写入intentId/status，只有归属明确才带currentValue。对象目标、绑定身份、所需值仍可关联；不发送全局completed清单。没有fieldIntents时不捏造进度。
  3. 从该goal的现有goalDispatches投影最近一条动作、targetLabel、expectedValue、resultStatus/effect；字段身份、document及相关valueRevision不相容时省略。不从success或expectedValue推导页面已应用；缺resultStatus用unknown。缺可解释targetLabel时省略该摘要，不拿内部handle当目标语义。
  4. 保留当前goal的显式值引用全集用于区分对象；当前未能证明更窄关系时不再删值。只对当前目标投影，不把其他对象金额/整段会话全部追加。
  5. 补`rejected input stays unsatisfied despite successful receipt`、`changed second object drops its stale action but retains first object facts`、`click keeps values needed to distinguish owners`、`filled fields do not imply required save`及明确绑定正常推进例。
  6. 运行 `npx vitest run tests/jev-fill-controller.test.ts tests/task-material.test.ts tests/jev-agent.test.ts`。

  **交付/出口：** 实际wire含同对象可信进度和未伪造的近期效果；修改/未知/未保存均不假完成。此任务直接交付JEV运行代码，无须先证明有/无进度哪组更快；收益由3验证。

- [x] 2.3 完成候选消费、分页与观测集成。（依赖2.2；Input experiments preserve refusal and coverage；TCON-JEV-06/09/10）

  **修改：** `src/server/jev-fill-controller.ts`消费者及必要的`src/server/model-observer.ts`/`agent.ts`诊断映射。**测试：** controller/agent/model-observer现有测试。
  **固定决定：** 不切换当前有效A/B、不新增C；A的next_action/candidate_feasible、B的operation_capability/target_*保留现行语义和整套采纳规则。本任务交付新state与旧消费者兼容，不交付选型实验。
  1. 先补后页cN、none后翻页、末页拒选、两题冲突/缺答、B能力与目标不匹配、重排/观察过期、同页多个合法候选的集成断言；已有覆盖则直接复用并指明测试位置。
  2. 修本轮投影变更引出的映射或日志依赖，继续用`c{cursor+index}`及冻结候选解析，不把局部数组下标当全局序号。未知/none继续观察，不变成complete/普通ReAct接管。
  3. 捕获同一调用的wire输入、原始答案、最终采纳理由和SDK effect；诊断元数据不再依赖state.projection，generation仍一次HTTP一条。provider completed但未采纳的例子必须能解释为未执行。
  4. 运行 `npx vitest run tests/jev-fill-controller.test.ts tests/jev-agent.test.ts tests/model-observer.test.ts` 和 `npm run build`；真实Langfuse覆盖按恢复包2.3共用，不造空节点凑观测。

  **交付/出口：** 新输入可端到端解析并派发、分页可达、不接受过期答案、日志无管理信息回灌。A/B优劣与C区域扩展保持后续项，不阻塞本任务关闭。

- [x] 2.4 优化动态入口的下一步题意与证据呈现。（2026-09-28用户追加授权；Input experiments preserve refusal and coverage；TCON-JEV-06/09/10/12）

  最新证据：观察差分固定请求9/24→24/24，真实菜单6/6保存但2/6完整结束。完成题缺静态列表结构由对象包3.2先补通用SDK观察，参数题意实现仍限controller；沿对象包design记录共享SDK影响及回归，不把该修复归因于题意。

  1. 冻结本轮前源码/请求/答案；相同state、候选、provider下比较原题与明确“下一步/局部推进”的题义，轮换顺序、保留每次响应与费用；不调整阈值、margin、none或强制选唯一候选。
  2. 验证目标入口、无关入口、正常填写/选择、需要保存的终点与只填不保存边界；不把未知控件当不存在、不推断未观察的未来效果。对照未支持时不得宣称根因已解决。
  3. 将有效最小变化落在controller共同问题构造处，不新增业务词表、例题数据、阶段路由模型或模式开关；SDK/普通Agent/Gate不变。固定PLAN仅适用于本条题意单因素对照；上游合同与提示词改动由恢复1.3/2.2承担，不是全包排除项。
  4. 加入消费者回归，沿现有真实浏览器runner从自然语言起跑，至少三次目标任务与邻例，独立核对对象数量/字段/用户终点、JEV真实采纳；保留失败。运行适用单测/构建并验证观测仍解释最终采纳。
  5. 修复已复现的预算内多form前置误拒绝：保留全部候选与祖先供PLAN/Dispatch判断，不自动选第一个form；唯一活动dialog/控件、超预算分区及新鲜度校验不变。用相反范围和错对象预填同值检查真实SDK结果；这项通过不代替菜单任务完成。
  **出口：** 局部决策改进和真实动态任务可验证，拒选与原采纳条件仍有效；工程/完整业务/效率收益分列。更新design与报告后可关闭本项，不自动关闭3.1/3.2。

- [x] 2.5 接通当前目标约束的投影和执行消费。（依赖恢复1.3约束合同及2.2对应提示词改动；Decision facts have traceable relevance；TCON-JEV-01/05/08/09/12）

  在controller当前goal投影加入有效constraints，不发送过期整段request或其他目标约束。相反约束必须改变有效wire；值/约束修改后沿现有patch重读。检查bound和唯一intent两条直接执行路径：有语义约束时使用现有JEV问题及拒选，不新增Gate/模型路由；无约束正常直填保留。A模式为受约束候选保留feasibility拒选，B模式沿其原拒选消费者；阈值不变。同名字段匹配不唯一时保留合法候选供JEV消歧，唯一剩余的歧义候选仍不走直接快路；命令自身名称不能被rowContext覆盖。候选映射与旧回包有效性保护必须通过。机械读回满足但有语义约束时，独立JEV核对实际对象/结果范围及当前状态条件，保留对象局部状态，肯定才标完成；不将执行历史审计混入本题；否定/低置信/服务错误/过期结果不得误报完成，且不为核对重写已有值。

  **出口：** 反向作用范围、有效替换、无关目标隔离、两条直填路径拒绝/允许、A/B及迟到答案反例均有红绿证据；真实PLAN→provider→SDK任务独立检查对象及副作用。机制通过可记录子项，任务业务出口未达不勾选。

## 3. 组合与交付

- [ ] 3.1 验证组合交互和十二类完整任务。（依赖2.1～2.5实现与检查通过、对象/恢复机制就绪；Browser experiments preserve the historical coverage matrix；TCON-JEV-01/02/05/08/09/12）

  本轮确定修复：按design的Editable search follow-up，修复可输入combobox候选遗漏，并防止query同值被当作实体选择完成。先真实SDK机制红绿（延迟/同值未选择/只读邻例），再原async-search两变体各3次真实PLAN/JEV/SDK。原始gap失败保留并交恢复2.2；不得改oracle、阈值或用完美PLAN计真实成功。

  执行前置：按design的Matrix execution follow-up补已有fixture的通用select冒烟并固定十二类差集；debug各1次仅作诊断，不替代正式三次对照。

  1. 按[覆盖表](design.md#browser-coverage-and-evidence-reuse)把原八类恢复证据逐条映射：版本、初态、真实触发、oracle和比较组相容才复用；至少补级联、异步拒绝后恢复、大页面/折叠/虚拟列表等差集，不把当前 `--case all` 当十二类证明。
  2. 冻结Agent/旧JEV/本轮新JEV，同初态/同用户补充脚本、轮换顺序、每类至少3次；共享SDK改动时增加新SDK下原ReAct组。先Gate Off，再同配置Gate On复核授权路径/总成本。
  3. 使用现成入口，例如 `node --env-file-if-exists=.env --import tsx scripts/benchmark-jev-browser.ts --live --suite autonomy --arm plan-jev --case two-object-create --repeats 3 --dispatch-shape A --out <新的结果路径>`；该单案例命令仅示例入口，不证明矩阵。先执行runner已有dry-run检查排程，再保存实际完整命令、模型配置和输出。端到端不能注入完美material。
  4. 故障/等待另组，明确命中；normal失败保留在分母，组合失败需拆因素复现。覆盖表记录“场景类→任务/run→实际触发→最终oracle→各臂结果”，复用run不重复计费/计成功。

  **出口：** 十二类/对照/重复数逐项闭合，所有失败/弃权/确定性成功/JEV自主采用可审计。等待或纯确定性通过不伪装JEV能力提升；有缺类或不可解释退化不勾选。

- [ ] 3.2 形成采用、回退及验收结论。（依赖3.1；全部Requirements；JEV-R6）

  1. 按[采用边界](design.md#adoption-and-completion-boundaries)给已实现版本列推广/保留实验/回退决定；需要归因时再跑对应单因素消融，分别报告正确性、LLM调用50%/动态耗时与每正确任务成本20%的目标及不确定性。价格未知不写降本，无JEV实际采用不写自主提升。
  2. 更新既有 `testing/TCO.md` 对应增量、requirements/实验记录，并把requirements/scenarios逐条链接任务和真实run。不要回写抹掉历史报告。
  3. 执行适用产品测试/构建并核对Agent prompt及scripted/Gate隔离，再运行 `openspec validate --all --strict --no-interactive` 与 `python openspec/migration/check.py`。文档通过单列，不能代替业务通过。
  4. 实现已接入开发验收版本；满足采用条件后记录推广版本与回退补丁，同时保留已证明必要的读回修复。R6依[恢复包3.3](../jev-recovery-acceptance/tasks.md)授权业务实测，未满足时保持active/实验，不归档为已推广。

  **出口：** 新会话可定位“采用了什么、为什么、哪些仍失败、如何回退”；生产效果结论不超过证据。

3.1本轮补证：按Candidate effect evidence follow-up做固定请求单因素对照，并验证投影来源/无句柄/实际动作等价；效果不成立则不接入，原低置信原始请求和全部结果保留。

3.1本轮继续：同一editable控件的input/click竞争按design的Direct progress wording follow-up做固定输入对照；不删候选、不调整阈值，负例和必要入口不得退化，真实闭环后才采用。

2026-09-29本轮证据：[页面取证/候选参数/PLAN兼容](../../../docs/validation/2026-09-29-jev-gap-effect/REPORT.md)。未勾选额外任务；局部模型样本不能替代完整矩阵、语义审查与R6。

3.1同向决策追加（用户已确认，先文档再代码）：固定旧A版本为基线，按design“同向请求”完成逐候选yes/no可执行性→独立下一动作→独立完成判定的对照。先保存失败与多合法/拒选邻例、两阶段全部请求和成本；通过后修改共同消费者并红绿验证陈旧/缺答/拒选分页、普通Agent/Gate隔离及实际provider请求类别。再真实自然语言闭环，未通过不替换旧实现或勾选3.1。原末尾“二分类待确认”记录已由本次用户回复解除，原历史报告保持原样。

3.1当前实施片段：同向A（独立适用→独立排序）、B（能力→对应目标）分别请求，完成仍单独按需调用；更新真实请求级回归和Langfuse目的/采纳事实，避免provider完成被误报页面完成。采用/回退以新证据记录，不按争议followup-0计分。


2026-09-30同向决策已接入，1071单测/40浏览器/build通过，实际debug全链仅20/45完整；仍有PLAN终点/虚构gap、保存/完成低置信等失败。Langfuse v2回读27/27 generation I/O匹配；所有原始失败与未采用prompt/model候选保留。[本轮证据](../../../docs/validation/2026-09-30-jev-staged-requests/REPORT.md)。3.1/3.2保持开放，不以工程通过或小样本6/6关闭；无重启/部署/提交。


3.1续行（2026-10-01，用户已授权）：先落实恢复2.1“完成未知仍可独立决策动作”的共同控制流修复，恢复2.2完成PLAN结果合同对照；随后验证当前子目标终点/完成证据与真实输入路径。各因素分开冻结，不重编号、不删历史失败、不以局部通过关闭3.1/3.2。


2026-10-01续行证据：[完成链路修复与最终矩阵](../../../docs/validation/2026-10-01-jev-completion-chain/REPORT.md)。完成未知不再跳过独立动作；按实际证据抑制同题重问，后页候选仍可达；完成输入补当前goal最近已验证动作。1081单测/40浏览器/build通过。固定完成输入12/18→16/18，PLAN合同候选23/27→25/27但仍虚构gap，未采用。最终源码debug仅23/45完整（中间版本另批29/45），两批原始失败均保留，不声明稳定增益。延迟搜索排序选click后效果未出现、保存弃权、补值后旧约束及主动修改入口继续开放；不关闭本包任何额外任务、不重编号。

最终矩阵P1补证：丢回执变体第3次实际触发后再次派发相同点击，应用计数2却ready_for_submit；不能归入未触发。先由恢复2.1/2.3修复未决副作用重发及unknown误标not_sent，独立回归保护合法后续动作，不按业务名增加黑名单。完整证据见上述报告。
