# JEV 参数与工具循环实施任务

> **状态：暂挂（2026-10-20）**：用户决定先集中提升普通 Agent ReAct 的填单速率，再重新评估 JEV 模式。暂停本 change 的新增实现与验证；不归档、不调整现有复选框、失败记录或证据。恢复前须基于 Agent 提速结果重新评估 JEV 自治填单的价值与范围。此状态只记录研发优先级，不改变当前运行时模式、Gate 开关或服务。

> 当前状态（2026-10-13）：本轮修复及完整验证已执行，正常业务57/60、大页12/15；日常重启后三条入口通过，仍有参数拒绝/阶段语义等缺口，旧39/39不代表当前大页已通过。以文末同日范围和[本轮报告](../../../../docs/validation/2026-10-13-jev-large-page-plan/REPORT.md)为准；原R6及总体验收保持开放。

> 历史验证快照（2026-10-12，仅代表当时版本）：PLAN临时ID/限制/阶段合同、空备值参数及人工接管归因修复已实现；原生真实runtime修订版39/39业务通过，重启实际服务3/3通过，已可交用户真实验收。严格材料仍有空value/阶段措辞/理由归因残留，原历史总体验收/R6不因此关闭。完整证据：[本轮报告](../../../../docs/validation/2026-10-12-jev-plan-runtime/REPORT.md)。

2026-10-12 本轮修复与真实验证已执行：[报告](../../../../docs/validation/2026-10-12-jev-page-plan-fix/REPORT.md)。新增/归属变化元素及祖先保留；PLAN改收关联动作回执和前后观察，不透传完成摘要，专用提示词及完成展示修订。1279单元/契约、4浏览器边界、build通过。最终PLAN复核24/24、历史假完成反例12/12拒绝、实际SDK终态复核12/12；原始说明仍4次无据历史断言，初始PLAN11/12。原生JEV两批实际循环均页面12/12、自主完成3/12，结果题unknown未解；223 JEV调用/272 PLAN响应。未切实时入口、未重启常用服务，不关闭原完整验收。


2026-10-12 连续验证已完成：[报告](../../../../docs/validation/2026-10-12-jev-complete-verification/REPORT.md)。383次原生JEV均HTTP200、50次真实PLAN、24次SDK局部循环。新增编辑区结构补全固定路由0/3→3/3、自然入口2/3→3/3；但两种实现局部均11/12、加最终PLAN均10/12，无整体通过。27状态增加路径/分条件请求均未改善；新8状态原表示20/24、路径18/24，候选不采用。PLAN错误完成历史反例4/8误完成，移除声明0/8，但未作为生产修复。下一工作转为相关新观察完整性与PLAN真实执行事实/请求范围修复；不再扩大无益输入排列、B/C结果前置不满足。原完整验收与线上集成仍开放，保持8/15，未改src/未重启常用服务。

2026-10-12 空值与自然PLAN续验：[报告](../../../../docs/validation/2026-10-12-jev-explicit-readback/REPORT.md)。181次原生JEV（179 HTTP200、2传输超时）及6次真实PLAN。生产题8例筛查总结果8/8但全条件仅6/8；扩大17例回归42/51、全条件35/51，新10任务留出26/30，无观察到假完成但仍有unknown。三态标记不采用。真实SDK下拉收口0/3→3/3，入口1/3→1/3、均实际打开，旧锚点路由遗漏新表单结构；结果题投影无法修复路由前阻塞。下一步机械保留新增结构与祖先、主结果/限制独立题分开对照；门槛不变，已见集降级回归。候选未采用、生产未改、临时服务已停，仍8/15。


2026-10-12 原生优先续验：[报告](../../../../docs/validation/2026-10-12-jev-native-followup/REPORT.md)。用户最新要求原生作为主验证provider。198次原生HTTP200：并排加可用性标记开发15/15，独立结构留出33/36、无观察到假完成，但第一行清空三次unknown；仅并排有一次历史值冒充当前结果。生产原题SDK初版揭露undefined标记矛盾，保留旧证据并修实验v2，重跑0/3→3/3收口、两臂页面均正确；未增在线PLAN/复杂schema。候选未采用，下一步明确空值表达和新结构/自然PLAN链验证，当前未见集后续调试须降级开发；仍8/15，生产未改、临时服务已停。

2026-10-12 前后证据呈现续验：[报告](../../../../docs/validation/2026-10-12-jev-evidence-pairs/REPORT.md)。228次真实JEV全部HTTP200：原生108、博查60、阿里60。按SDK已知实例并排before/current且保持全部事实，原生冻结复测3/15→13/15，缺读回仍两次误判未满足；原生真实SDK自由循环0/3→3/3收口、页面两臂均3/3正确。博查无增益，阿里错误完成未消失，不扩大这两家浏览器。可用性标记原生单次4/5→5/5仅诊断，未与SDK版本混算。候选未采用，下一依赖为缺读回标记重复、独立对象/前态反例及新留出，之后自然PLAN全链；线上未改、临时测试服务已停止，仍8/15。

2.6/2.7续行：按design「Before/current evidence experiment」进行60次三家开发诊断，只改变recentResult是否出现及before/current节点是否按SDK已知实例并排。冻结题目与policy；逐条件审证据充分性，不把终态一致宣称过程中未修改。语义收益和信息守恒共同成立后才能进入SDK，未执行项目/旧失败继续保留。

2026-10-12 结果题生成续验：[报告](../../../../docs/validation/2026-10-12-jev-generated-checks/REPORT.md)。3次真实规划模型备题、120次三家JEV（119 HTTP200、1博查503）。自动生成题仍遗漏错误编辑器反命题；部分正例改善伴随假完成/缺读回误判，去除criteria亦未解决，不采用。审查区分fixture真值与观察可证明的判断，补记宽约束覆盖及独立反例缺口；2.6/2.7仍待验证，先完善证据边界再验证按问题组织当前/比较事实。未改产品、未重启，仍8/15。

2.6/2.7续行：按design「PLAN-generated result question experiment」，冻结三族执行前证据，让原规划LLM生成独立主结果/约束题，先审语义再三家同state实测。线上schema/门槛不变，开发反例不冒充留出；不充分命题或新增假完成时停止采用，保留生成与下游原始结果。

2026-10-12 三家同步实测：[报告](../../../../docs/validation/2026-10-12-jev-local-tools/REPORT.md)。原生/博查/阿里四批同测，498次JEV HTTP全部有效，12次真实PLAN。固定工具题历史预期21/30、21/30、9/30；六结果题9/18、6/18、6/18且原生1次假完成。真实PLAN+SDK局部循环三家页面各6/6正确，收口仅0/6、1/6、0/6，不含全局PLAN复核；博查唯一收口仍有PLAN冗余保持任务，不算整体验收。终点prompt候选未采用；人工明确事实原生18/18仅为诊断上界。2.6/2.7下一切片先验证局部命题/约束可回答性，再进入B/C改序；三家每批同输入对照持续有效。新留出、后续SDK原始观察全链对账、在线循环/恢复/Langfuse/十二类/R6未完成，无产品改动/重启，仍8/15。

2026-10-12 验证设计增量：[验证方案](verification-plan.md)。沿用 2.6/2.7/4.1～4.3/3.1/3.2 与恢复、对象包依赖：先 PLAN 语义和观察证据对账，再分开验证结果题、判断顺序与候选表达，最后自由循环及原完整矩阵。新增准备项为自由循环 runner、独立 oracle 反向注错及新留出；未执行，不新增勾选，当前仍 8/15。B/C 是实验臂，采纳前需同步对应合同，普通 Agent、SDK/Gate 边界不变。

2026-10-10用户授权原生复测：[报告](../../../../docs/validation/2026-10-10-jev-native-routing/REPORT.md)。直连451，已有本机代理30/30 HTTP200，实际jev-1.13.0。同一10例×3的工具题，真实表单后态3/3改选verify并采纳，博查历史3/3为execute；静态标题/无变化/加载9次仍弃权。直接下一工具命中仍21/30且不能代表业务成功率。下一依赖固定原生provider复测结果题/动作参数及SDK闭环，不将博查结论直接泛化到原生；在线配置未切、未重启，不新增勾选。

2026-10-10结果可观察性隔离：[报告](../../../../docs/validation/2026-10-10-jev-result-observables/REPORT.md)。46次博查调用、69条历史消费审计；精简state/改句式未解决明确完成正例，单正向消费使12条旧未知场景误判未完成，追加结果对象绑定10次调用同样失败，不采用。2.7下一依赖回到自然PLAN任务意图与可观察终点对照，真实PLAN语义保真/新留出与SDK闭环缺一不可；不新增复杂schema或已失败绑定层。2.6/2.7/4.1仍未完成；src/tests未改，未重启，不新增勾选。

2026-10-10最近动作变化调查：[报告](../../../../docs/validation/2026-10-10-jev-action-changes/REPORT.md)。136次博查调用未找到可采用候选；追加机械变化把重复执行变为弃权，未改善原入口。隔离结果题18次均unknown，路由并非唯一阻塞。独立审查纠正直接verify与完整自治口径，复合候选不做单因素归因；src/tests未改、未重启、不新增勾选。下一依赖先验证结果题可回答性，再验证允许中间观察的闭环。

2.6/4.1续行：固定最近动作与前后事实变化的表示对照，保护合法重试/加载/错误对象，不新增重复禁令。依据design「Recent action and observed changes experiment」；采用前须真实SDK生产投影红绿及实测，不勾整体验收。

2026-10-10用户授权路由阈值调整：[报告](../../../../docs/validation/2026-10-10-jev-route-threshold/REPORT.md)。仅新局部tool_route由0.80→0.70，margin0.20及动作参数0.80保持，Noul/Gate不变。391定向检查/build通过；博查六次入口均打开，后轮静态入口重复点击提议、表单入口参数低置信，完整仍6/12。未切在线入口/重启，不勾完整任务。

用户授权的4.1切片：仅工具路由概率门槛调整为0.70（差值0.20），动作参数/Noul/Gate不变；边界、阶段隔离及四类真实SDK复验见design「Tool route threshold adjustment」。不以首路由放行勾选完整循环任务。

2026-10-10独立结果条件续行：[报告](../../../../docs/validation/2026-10-10-jev-result-conditions/REPORT.md)。主结果与逐项约束分别判定、完整聚合并校验题键；1244单元/契约、5跳过、build及受控SDK4/4通过。真实博查原违反条件3/3假完成变为unknown，正常保留3/3仍满足；留出9/15精确判断，SDK仍6/12，入口低置信及约束未知未解。仅局部候选，实验policy未默认启用；完整自然PLAN循环/R6/观测仍未完成，不新增勾选、未重启。

## Current execution map

2026-10-10 provider扩展后当前 **8/15**：新增4.4集成与对比出口已达成，其余7项仍为历史工程证据。见[阿里云报告](../../../../docs/validation/2026-10-10-aliyun-decision/REPORT.md)：真实路由9/30、SDK两轮0/12不通过，未关闭完整循环与自然PLAN验收。下述7/14为扩展前历史快照。

2026-10-10 文档修订：**7/14**，7项为旧版本工程证据；新增4.1～4.3及修订2.6/2.7均未验，原3.1/3.2未关闭。编号属于本change，不新增JEV里程碑。旧A/B强制阶段/不增路由约束被[当前设计](design.md#local-tool-design)取代；历史记录不作为新循环通过证明。

执行依赖：恢复1.3 → 恢复2.2与本包4.1 → 本包2.6及对象4.1 → 本包2.7及对象4.2 → 本包4.2与恢复4.1 → 本包4.3/恢复4.2 → 原3.x。原语能力探针可提前，避免集成后才发现Bocha不支持；不将所有真实付费验收放在最后。

所有任务使用既有controller/agent/client/index/observer/runner；测试由独立对象/字段/保存/副作用oracle判，不调用生产完成函数当expected。新证据写入实施时新建的 `docs/validation/<执行日期>-jev-local-tools/`，记录文件hash、环境、provider实际model、输入/输出及全部失败；以下路径规划不代表已产出。唯一测试入口为[TCO](../../../../testing/TCO.md)。

2026-10-10实施记录：[局部PLAN及原语探针报告](../../../../docs/validation/2026-10-10-jev-local-plan/REPORT.md)、[执行记录](../../../../docs/validation/2026-10-10-jev-local-plan/LEDGER.md)。新任务schema/版本/repair/三个PLAN出口及Score适配已实现为模块；真实PLAN对照仍有约束语义失败，controller与新Dispatch尚未接入。普通Agent/SDK/Gate/Choice阈值不变，未重启；本次没有整项任务达到出口，checkbox保持原状态。

2026-10-10续作：[局部Dispatch与SDK边界报告](../../../../docs/validation/2026-10-10-jev-local-dispatch/REPORT.md)。controller新增先选工具再组装动作参数的入口，修复portal归属证据遗漏；最终开发描述的固定输入12/12、真实博查→SDK边界9/9，保留中间3/9退化。PLAN候选未采用，实时会话尚未切新入口，Score/Noul消费及完整循环未完成；没有新整项达到出口，完成数与checkbox不变，未重启。


2026-10-10原语消费续作：[Score/Noul及操作后验证报告](../../../../docs/validation/2026-10-10-jev-local-primitives/REPORT.md)。实现工具选择后的Score/Noul独立消费、同实例锚点续接、原生已选标签和跨对象结果证据；普通Agent/SDK/Gate不变。真实博查留出Noul21/24、Score9/12；冻结PLAN→真实SDK→结果确认最终6/9，入口仍3/3重复提议点击。全量1233单元/契约通过、5跳过，build通过；完整循环、实时入口、自然PLAN与R6未验，不新增勾选，显式实验policy未成为默认，未重启。所有390次实际原语/浏览器逻辑调用及失败保留。


2026-10-10结果证据续行：[报告](../../../../docs/validation/2026-10-10-jev-route-outcome/REPORT.md)。补首次静态文本及结果题执行前观察，增加真实可编辑入口和wire断言；1235单元/契约、5跳过，build及受控SDK4/4通过。最终真实博查6/12：输入/下拉6/6，两个入口6/6首次路由低置信（新增文本退化保留）。同后态不同前态的保留约束违反反例仍3/3假完成，独立限制题/变化对照仅unknown，候选不采用、policy不默认启用。普通Agent/SDK/Gate未改，实时入口及全链验收未完成、不新增勾选、未重启。


## 1. 已完成基线（原版本）

- [x] 1.1 固定受影响链和可还原基线。原实现/证据保留；新循环仍须在4.1重新冻结版本。（JEV-R0/R5、TCON-JEV-06/09/10）
- [x] 1.2 补独立对象/终点oracle区分性回归。已有oracle复用，新工具错误路径由各实现任务补反例。（TCON-JEV-02/03/09/12）

## 2. 参数合同与消费

- [x] 2.1 管理信息移至宿主诊断。旧最终wire/非突变检查已交付，新工具请求在2.6复验。（TCON-JEV-06/09/10）
- [x] 2.2 当前目标可信进度/最近结果投影。旧证据保留，新批次语义由对象4.x及本包2.6接入。（TCON-JEV-02/05/06/09）
- [x] 2.3 完整候选映射、新鲜度及消费观测。新工具分阶段覆盖由4.1～4.3复验。（TCON-JEV-04/06/09/10）
- [x] 2.4 动态入口题意与结构证据的局部出口。历史完成不保证新路由端到端通过。（TCON-JEV-01/04/12）
- [x] 2.5 有效目标约束的执行消费。原合同已交付，新任务constraints按2.6/对象4.1接入，不沿用旧三表作为模型要求。（TCON-JEV-05/08/09）

- [ ] 2.6 为所选工具构造最小相关参数与语义消歧。（依赖恢复1.3、本包4.1；Tool choice precedes semantic argument construction、Decision facts have traceable relevance；TCON-JEV-02/04/06/09）

  修改 `jev-context.ts`、`jev-fill-controller.ts` 的局部投影/候选解析。输入为当前task、选中工具、当前观察与近期结果；输出仅该工具的参数候选及宿主映射。结构引用/已确认备值机械解析，语义歧义交独立Choice，可合并相关参数但不跨工具笛卡尔积；缺新内容回PLAN。保留覆盖扩展及必要父链，管理ID/统计不回流wire。
  先在 `tests/jev-context.test.ts`、`tests/jev-fill-controller.test.ts` 捕获最终provider实参：仅收到当前工具事实；同名异值/唯一错误项/后页目标/相反约束/旧响应迟到均能区分；明确绑定正常例不加无意义重问。固定真实失败输入做Bocha对照，记录召回、错采纳/弃权及最终SDK目标/value；这证明局部输入，不关闭3.1。验证命令：`npx vitest run tests/jev-context.test.ts tests/jev-fill-controller.test.ts`。证据逐字段列来源、删除后的区分反例和实际收益/无收益。

- [ ] 2.7 实现Choice/Score/Noul区别消费，并完成Bocha能力与阈值校准。（可先做能力探针；集成依赖2.6；Decision primitives preserve their own result meaning、Each provider request has one decision purpose；TCON-JEV-06/09/10/12）

  在 `jev-client.ts` 及controller扩展现有适配器，明确三种typed结果、缺答/错题/非法概率/HTTP/取消。冻结旧Choice阈值；Score只提供单维度比较，不能最高即执行；Noul记录命题肯定概率及独立的肯定/否定/不确定消费。先用现有client测试验证原始响应→消费者，再真实Bocha最小请求确认支持，不能用Typesafe协议推定支持。
  同事实冻结旧题与新题，开发/留出分开；保留全不适用、同分/多合法、近中间概率、高分错项、查询未选择、未保存反例。提交每种原语具体采纳区间、证据及失败出口后再启用消费者，不把同一数值门槛跨原语照搬或降低Choice门槛。运行 `npx vitest run tests/jev-client.test.ts tests/jev-fill-controller.test.ts`，并保存真实provider全部wire/响应/耗时/费用未知项。不支持则记录能力阻塞，停止该模式上线，不伪造兼容成功。

2.7当前切片补充：依design「Independent result conditions」拆主结果/逐项constraints并按全部条件聚合；红绿覆盖否定、未知、冲突、缺答与多个约束，真实博查固定前后态及SDK读回复测另列。协议通过不等于模型判断正确，policy仍不默认启用，整项保持未完成。

## 3. 完整验收与采用（保留原出口）

- [ ] 3.1 完成十二类矩阵及独立全链验收。（依赖2.6/2.7、4.x、恢复PLAN与对象新链；Question improvements are attributable to actual task outcomes、Browser experiments preserve the historical coverage matrix；JEV-R5/R6、TCON-JEV-01～12）

  沿[原十二类覆盖表](design.md#browser-coverage-and-evidence-reuse)每类至少3次，Agent/冻结旧JEV/新JEV同初态、同模型配置、同终点及用户回答脚本交错执行；真实验收使用Bocha，Typesafe分报。恢复八类可按实际触发复用但同run不重复计分；共享SDK改变须另有同SDK原Agent对照。先fixture smoke与oracle反向注错，再自然语言真实初始PLAN→JEV→SDK，冻结正确PLAN仅作隔离实验。
  新增工具路由错误/弃权与额外调用、批内自治/批后重规划、同局部新弹窗/真实新任务、授权备值/真实缺值、错对象/只填与保存、用户修改/迟到结果、未知回执对账、无进展往返。所有失败与未触发场景保留，正确等待不计任务完成。runner用既有 `scripts/benchmark-jev-browser.ts` 与fixture，不新增平台；执行前核对 `--help` 和实际排程，不能把 `--case all` 当已覆盖。
  出口：独立对象与终点、全部分母、每正确任务全成本、正确配对耗时、LLM/JEV各类调用和可复现manifest；保留原正确性不低于Agent、LLM中位调用下降50%、动态耗时/每正确任务成本下降20%的待验证推广目标，失败不宣布收益。

- [ ] 3.2 对账采用/回退及交付范围。（依赖3.1和恢复3.3的R6；JEV-R6、TCON-JEV-12）

  Requirement/Scenario→任务→原TCON→run→oracle逐项映射，说明新循环采用版本和仍失败项，参数无收益则有依据撤回，不强行选赢家。保留已证实必要的读回修复。更新唯一TCO与报告；运行OpenSpec strict及migration检查。仅实现/本地验收可分层记录，R6不足不得推广或归档。

## 4. 新增工具循环（全部待实施）

- [ ] 4.1 接入JEV先选工具的固定入口。（依赖恢复1.3；Tool choice precedes semantic argument construction；JEV-R2、TCON-JEV-04/06/09）

  在controller复用现有choose/evaluate与provider adapter；定义小型通用用途目录和路由题，只读当前task、相关观察、最近结果。工具选中后才调用对应参数构造器；禁止业务词/弹窗类别决定工具。schema/能力/取消等纯机械失败可先处理，但不得用“唯一”替代语义。
  controller红绿：未选工具不构造其他工具参数；工具路由候选不含页面字段/complete；多合法工具允许不同路径；unknown工具/低置信/旧观察不得执行。运行controller/client定向检查，并用至少正常/歧义/需内容三类真实Bocha冻结输入各3次记录选工具行为。产出工具用途、参数边界及原始错误记录，不用单测宣称路由准确率。

- [ ] 4.2 接入观察—工具执行—读回的局部自治循环。（依赖2.6/2.7、对象4.1/4.2；与恢复4.1联调；Bounded autonomous action selection、Readback governs progress；TCON-JEV-01/02/04/05/09）

  改controller现有next/结果回调与agent JEV分支，工具结果写journal并提供下轮局部事实。observe支持结构扩展，执行复用SDK原语；批内确认后下一项无需PLAN，需新理解/内容及批结束交PLAN。未知发送效果走对账，不盲重发；同输入路由循环交恢复无进展合同。正常一次动作不强制Score/Noul齐跑。
  `tests/jev-fill-controller.test.ts`、`tests/jev-agent.test.ts` 验证真实调用角色/次数与没有普通ReAct代做；`tests/e2e/jev-mode.spec.ts`、`tests/e2e/jev-observation.spec.ts` 用真实控件验证弹窗内搜索选实体连续推进、缺内容返回PLAN、读回失败仍可纠正。自然语言真实Bocha每条3次，独立实体ID/字段/保存oracle与完整trace对账，失败保留；此局部出口不替代3.1。

- [ ] 4.3 为工具循环提供精简但完整的真实观测。（依赖4.2；与恢复2.3共用验收；TCON-JEV-06/10）

  在现有observer/diagnostic加tool_route/tool_arguments/candidate_score/result_check与批次/任务/观察/SDK动作关联；每次HTTP只有一个generation并更新结束，故障/拒采纳保留I/O，界面概览只显示任务、工具、采纳与实际结果，细节展开。Gate仍独立节点，没调用provider不能造generation。
  运行 `npx vitest run tests/model-observer.test.ts tests/jev-agent.test.ts`，再从Langfuse回读实际Bocha路由/参数/结果、PLAN重规划、技术失败及Gate on/off，逐条对账原始wire和节点数量。输出从用户阻塞追到责任层的实证，所有请求成本计入3.1。

<details>
<summary>原任务正文与全部证据（保留原编号/当时状态；实施以当前清单为准）</summary>

# JEV 决策输入实施任务

> **当前进度（2026-10-09）：7/11。** 本轮仅规划，新增未完成2.6/2.7，不撤销旧7项完成记录；原3.1/3.2继续开放。入口为[任务到问题设计](design.md#task-to-question-design)。顺序：恢复2.2的PLAN局部出口→本包2.6→2.7→3.1/3.2；固定请求分析可提前做，真实全链不能跳过PLAN。历史日期段落中的7/9属于当时范围。

2026-10-09实施续行：[首轮落地报告](../../../../docs/validation/2026-10-09-jev-task-to-question/REPORT.md)。专用PLAN缺口依据及2.6候选直接语义已接入开发工作区，1094单元/契约、40浏览器和build通过；新留出显式检查21/24但残余结构/repair语义未闭合。9次真实浏览器尝试均因JEV provider不可用等待；独立HTTP核验451地区不可用。2.6真实决策对照、2.7、3.1/3.2未完成，故仍7/11；无统一服务重启或推广，不把工程检查当模型验收。

2026-10-09临时博查调试：[独立记录](../../../../docs/validation/2026-10-09-jev-task-to-question/BOCHA.md)。用户授权后测试进程使用bocha-jev-v1，30次真实JEV调用、12轮浏览器任务仅3轮完整；复现PLAN漏名称、无据gap和完成/补值停滞。暂时解除调试连通性阻塞，不视为功能恢复；未改默认provider/阈值或重启服务，任务仍7/11。runner中的Typesafe价格不用于博查费用结论。

2026-09-29搜索链路：修复editable combobox输入候选、query/选择读回、同值选项SDK提前跳过和收起后重展开；37浏览器、1055单元（5跳过）及构建通过。真实两变体各3次仅2/6完整，其余为1次PLAN虚构page_evidence gap与3次input/click概率分散；原阈值不变，全部任务状态保持。[报告与全部原始结果](../../../../docs/validation/2026-09-29-jev-editable-search/REPORT.md)。

2026-09-29完整场景查漏：现有18项SDK冒烟全部通过，但debug真实PLAN/JEV/SDK仅5/15完整；原补值成功未触发真实gap回答，测试修正后独立3/3通过（真实问题ID→resume→fill_plan_patch）。已定位PLAN终点/虚构缺口、搜索input候选缺失、主动修改被gap校验拒绝等断点。产品src本轮未改；参数仍7/9、对象5/8、恢复0/10，完整矩阵保持开放。[证据](../../../../docs/validation/2026-09-29-jev-matrix-audit/REPORT.md)，[覆盖差集](../../../../docs/validation/2026-09-29-jev-matrix-audit/COVERAGE.md)。

2026-09-29菜单时序与列表读回闭环：固定输入48调用正确支持9/24→24/24，完成证据36调用6/18→18/18，反例均拒绝；真实菜单最终6/6、双对象3/3正常完成，均每次1 PLAN且无recover/fallback。首版SDK名称回归已修正，所有失败保留。1055单测（5跳过）、115浏览器及构建通过；参数2.4局部出口关闭，3.x与恢复完整验收继续开放。[证据](../../../../docs/validation/2026-09-29-jev-transition-list-readback/REPORT.md)。

2026-09-29多form入口修复：移除预算内多form数量前置拒绝，保留祖先/对象/阈值；真实链旧0/3，新9/9。coverage字段说明对照21/24→23/24结构有效；最终多form9/9，PLAN修复6/9→1/9，残留失败保留。最终菜单1/6；1047单测（5跳过）、29浏览器、构建通过。未通过完整矩阵/新留出/R6，不提前关闭任务。[证据](../../../../docs/validation/2026-09-29-jev-multiform-plan-contract/REPORT.md)。

2026-09-29动态菜单继续取证：固定输入剪枝17/27→19/27但邻例退化，两候选均未采用。保存fixture补可见结果且独立oracle不变；真实菜单旧/新fixture各0/6，28项浏览器回归和构建通过，2.4仍开放。[证据](../../../../docs/validation/2026-09-29-jev-menu-parameter-audit/REPORT.md)。

2026-09-29按用户授权完成PLAN→材料/patch→Dispatch→SDK局部约束链：专用提示词/约束合同、同名候选保留、命令标签、约束修订局部失效和当前结果核对。最终真实PLAN/Typesafe/SDK初始9/9、范围修改3/3，含1次初始PLAN格式修复；1046单测（5跳过）、27浏览器、构建通过。全部开发失败保留；完整矩阵/新留出/业务推广未通过，普通Agent/SDK/Gate/阈值不变。[证据](../../../../docs/validation/2026-09-29-jev-plan-chain/REPORT.md)。

2026-09-29用户已确认按[范围审查](../../../../docs/validation/2026-09-29-jev-plan-scope-review/REPORT.md)纠偏：参数优化覆盖专用PLAN→材料/patch→Dispatch→SDK读回。下方“材料扩展待确认”等执行记录仅是历史状态，不再是当前阻塞；普通Agent ReAct、SDK业务中立、独立Gate和采纳阈值保持不变。

2026-09-29异常观测修复：高置信candidate_feasible=none不再误标LOW_CONFIDENCE，改NO_CANDIDATE；执行阈值不变。benchmark超时退出前等待遥测，独立2秒grace防拖延硬截止。真实子进程红绿、1024单测（5跳过）及构建通过；受控HTTP/真实SDK/Langfuse四分支8个generation逐项对账，非真实模型业务验收。材料合同扩展仍待确认，任务不提前勾选。[证据](../../../../docs/validation/2026-09-29-jev-observation-recovery/REPORT.md)。

2026-09-29显式进度消融：84次固定请求两臂均42/42（39动作支持、3正确拒绝），删progress输入token少5.67%但无时延收益；真实SDK两臂各18场景行为相同，另12次JEV调用。四条路径无模型；保存实际成功但controller仍需观察。仅导出现有benchmark两个helper，生产参数/PLAN/Gate/阈值不变；单候选、受控材料不作完整业务验收，3.x保持开放。[证据](../../../../docs/validation/2026-09-29-jev-progress-ablation/REPORT.md)。

2026-09-29动作契约与续跑补证：48次PLAN对照中候选结构20/24、基线23/24，原授权任务候选3/3生成gap，未采用且生产prompt不变。评测修复按两臂配置追加repairSuffix、增加独立counts检查；JEV授权回答不再改变taskInput触发重建PLAN，旧真实SDK反例PLAN=2，新为1且material不变。1020单测、26浏览器和构建通过。真实授权3尝试：2次Dispatch低置信、1次Gate超时+总截止记录不完整；超时远端当前只见PLAN。材料扩展仍待确认，不提前勾选。[证据](../../../../docs/validation/2026-09-29-jev-plan-action-contract/REPORT.md)。

2026-09-29约束取证与Gate修复：已证明相反request约束可生成相同Dispatch wire，旧request在patch后保留；goal.constraints材料扩展待用户确认，尚未修改PLAN/schema。修复Gate刷新句柄、低置信尝试key、Langfuse generation ID冲突及日志采集开关；1018单测、24浏览器与构建通过。真实Gate运行仍等待授权；授权fixture在PLAN层生成gap，未命中Gate。最终远端8/8唯一generation且I/O对账通过；不计完整业务验收、不提前勾选。详见[本轮证据](../../../../docs/validation/2026-09-29-jev-constraint-flow-and-gate/REPORT.md)。

2026-09-29下一步题意/状态取证：本地候选使用实际expanded状态及下一次交互题意；固定输入39/54→51/54，但真实A菜单0/6、B菜单0/6，双对象3/3，2.4继续开放。PLAN开发71/72结构有效（另有1条语义失败）、新留出20/24，均未完整语义验收；观测回读仅闭合A/Gate Off正常与低置信两个样本。详见[本轮证据](../../../../docs/validation/2026-09-29-jev-criteria-and-contract/REPORT.md)。

2026-09-29后续进展：PLAN 新建数据/已有定位的角色说明已作为本地候选接入；无归属 menuitem 不再被过滤。双对象两批 2/3、3/3，菜单修复后 0/6，完整验收仍未通过。994 单元/契约、22 浏览器回归及构建通过；原开发集补检查暴露精确值与终点错误，case16 测试依据冲突单列。保持 5/8，详见[后续证据](../../../../docs/validation/2026-09-29-jev-plan-role-and-menu/REPORT.md)。

2026-09-29继续验证：候选事实共享和读回修复已接入；真实两批双对象分别2/3、1/3正确，剩余失败是PLAN漏名称并误报完成。2.4、3.1、3.2继续未验收；保持5/8，不以JEV四次全采纳代替业务正确。[本轮证据](../../../../docs/validation/2026-09-29-jev-entry-and-completion/REPORT.md)。

**Goal：** 在现有JEV运行链交付当前目标事实、可信进度和最近执行效果，剥离管理字段，保留正确候选映射与执行闭环。
**Architecture：** 专用PLAN备值/修订，现有Dispatch选择，SDK观察/执行/读回；对象包负责共同读回修复，本包消费其结果。普通Agent保留ReAct，Gate独立。
**Tech Stack：** 现有TypeScript、Vitest、Playwright、provider adapter和Langfuse，不增加依赖。
**Spec：** [本包增量规格](specs/jev-dispatch/spec.md)与[明确实施决定](design.md#implementation-decision)。实施沿Superpowers executing-plans逐项推进，不另起计划。

2026-09-28范围修订：保留原7个ID，1～2改为具体开发交付，3保留完整验收。旧2.1/2.2的单因素比较、2.3的A/B/C择优移至design后续假设，不再阻塞编码，也不宣称已经执行。**实施更新：1.1、1.2、2.1～2.3已完成；3.1/3.2未完成，真实双对象任务仍被LOW_CONFIDENCE卡住。** 当前证据和版本边界见[实施记录](../../../../docs/validation/2026-09-28-jev-decision-input-implementation/REPORT.md)。

## Global constraints

旧dispatchShape和采纳作为冻结对照；用户已授权按design“同向请求”验证分阶段消费者，验证通过才替换。数值confidence门槛、超时和普通Agent prompt不变。不加入业务词表/固定金额，不重新发明状态机、短引用编码、runner或常驻开关。保留dirty工作区，按当前文件hash冻结；原JEV-R/S/TCON不重编号。测试先证明旧行为/新缺口，再最小修改和回归；有实证的工程项可以先关闭，不必等效率收益证明。

## Review focus

- projection在请求构造后被`choose→projectionFor`重新写入：2.1直接检查evaluate最终实参。
- 缺owner唯一同值误判完成：对象包2.1修复，本包2.2不能复制旧布尔结果。
- 用户修改后旧动作结果仍当新进度：2.2检查文档/值版本及无关对象保留。
- 后页cN、重排/过期答案执行到错误对象：2.3验证冻结映射和新鲜度。
- 模型/generation completed被当页面成功：2.3关联拒采纳与实际effect，3.1独立对象oracle。

## 1. 开发基线与回归保护

- 历史任务 1.1（当时已完成）：固定受影响链和可还原基线。（JEV-R0/R5；全部Requirements）

  **文件：** `src/server/jev-fill-controller.ts`、`tests/jev-fill-controller.test.ts`；复用既有验证记录目录记录本轮文件hash及实际命令。
  1. 保存当前源码/SDK/prompt/schema/实际provider与dispatchShape，记录旧请求、答案、最终采用及读回的对应关系；不重新要求先采齐60快照。
  2. 在现有controller测试固定一条真实结构的material/observation与evaluate捕获器，确认运行到`nextMaterial→choose→evaluate`；保留正常明确绑定可直接执行的邻例。
  3. 运行 `npx vitest run tests/jev-fill-controller.test.ts`，原有失败单列；不要先改prompt、采纳或预算配置消除失败。

  **交付：** 后续任务复用的请求捕获测试与基线身份。**完成断言：** 可定位发给provider的最终state/questions和选中候选，无须完成收益实验。（TCON-JEV-06/09/10）

- 历史任务 1.2（当时已完成）：补独立对象/终点oracle的区分性回归。（依赖1.1；TCON-JEV-02/03/09/12）

  **文件：** `tests/fixtures/jev-autonomy-scenarios.ts`、`tests/benchmark/jev-autonomy-metrics.ts`及其现有测试。已有断言满足时复用，不重复建checker。
  1. 用真实fixture对象键/实体ID、字段值和用户终点判断；禁止调用controller完成布尔值生成expected。
  2. 检查错误产物必失败：交换两个同名对象、搜索未提交实体、要求保存却仅填值、只填任务被额外保存。合法不同顺序、明确绑定机械执行应通过。
  3. 运行 `npx vitest run tests/benchmark/jev-autonomy-metrics.test.ts tests/benchmark/jev-autonomy-scenarios.test.ts tests/fixtures/jev-autonomy-scenarios.test.ts`，保存新增反例修改前/后结果。

  **交付：** 能区分真实结果的现有oracle。**完成断言：** 错产物拒绝、正常邻例接受；不把收集60快照或provider付费回放作为本项出口。

## 2. 具体实现

- 历史任务 2.1（当时已完成）：将管理信息从真实JEV请求移至宿主诊断。（依赖1.1；Compact references preserve execution meaning；TCON-JEV-06/09/10）

  **修改：** `src/server/jev-fill-controller.ts::nextMaterial/projectionFor/choose`；必要时调整`src/server/agent.ts`的诊断显示消费者。**测试：** `tests/jev-fill-controller.test.ts`、`tests/jev-agent.test.ts`。
  **输入/输出：** 输入仍为现有`JevRequest`；`projectionFor(request: JevRequest): JevProjectionSummary`保留签名，但改为不写入request的统计计算。`choose`使用宿主summary记录诊断，evaluate只收到wire请求。预算以最终wire JSON计数。
  1. 增加`dispatch wire excludes management metadata after choose`检查：捕获evaluate实参，state没有materialVersion/projection、goal没有id、values无revision；仍有value ID和完整目标值，questions候选不变。旧实现应失败。
  2. 在`nextMaterial`移除上述管理字段及自包含inputBytes固定点循环；material版本/候选映射/page cursor留宿主。将projection summary交给现有诊断，不通过state绕回模型。
  3. `projectionFor`去掉`state.projection = ...`及写回循环，`choose`不再让统计污染wire；将已有summary中的included/omitted/observation身份保留到宿主诊断。不得丢预算、采纳、新鲜度校验；其他controller请求路径按同一非突变约定回归，Gate请求不经过本次改造。
  4. 补`projection summary does not mutate request`、`stale decision remains rejected without wire revision`、`request budget measures actual wire bytes`；断言诊断仍可关联观察、统计仍存在，实际发送内容不含统计。
  5. 运行 `npx vitest run tests/jev-fill-controller.test.ts tests/jev-agent.test.ts`。

  **交付/出口：** provider最终实参符合指定字段合同，宿主校验与诊断完整。没有短引用重编码、模型择优或JEV成功率提升的前置条件。

- 历史任务 2.2（当时已完成）：接入当前目标的可信进度和最近实际结果。（依赖2.1、对象包2.1/2.2；Decision facts have traceable relevance；TCON-JEV-02/05/06/09）

  **修改：** `src/server/jev-fill-controller.ts::nextMaterial/noteActionResult`，复用`goalDispatches`和对象包共同读回。**测试：** `tests/jev-fill-controller.test.ts`、`tests/task-material.test.ts`、`tests/jev-agent.test.ts`。
  **输入：** 当前ready goal、TaskMaterial、观察、PageActionIndex、该goal的goalDispatches；不新增历史存储。**输出：** design固定的`progress[]/recentAction?`，保留原goal.outcome/objectRef、intents、goal.valueRefs对应值、page/coverage/dependencies。
  1. 先补`progress does not satisfy another owner with equal value`、`unknown progress still permits observation`；期望status来自对象包三态共同判断，不再独立用label/value计算completed。
  2. 为当前goal每个intent写入intentId/status，只有归属明确才带currentValue。对象目标、绑定身份、所需值仍可关联；不发送全局completed清单。没有fieldIntents时不捏造进度。
  3. 从该goal的现有goalDispatches投影最近一条动作、targetLabel、expectedValue、resultStatus/effect；字段身份、document及相关valueRevision不相容时省略。不从success或expectedValue推导页面已应用；缺resultStatus用unknown。缺可解释targetLabel时省略该摘要，不拿内部handle当目标语义。
  4. 保留当前goal的显式值引用全集用于区分对象；当前未能证明更窄关系时不再删值。只对当前目标投影，不把其他对象金额/整段会话全部追加。
  5. 补`rejected input stays unsatisfied despite successful receipt`、`changed second object drops its stale action but retains first object facts`、`click keeps values needed to distinguish owners`、`filled fields do not imply required save`及明确绑定正常推进例。
  6. 运行 `npx vitest run tests/jev-fill-controller.test.ts tests/task-material.test.ts tests/jev-agent.test.ts`。

  **交付/出口：** 实际wire含同对象可信进度和未伪造的近期效果；修改/未知/未保存均不假完成。此任务直接交付JEV运行代码，无须先证明有/无进度哪组更快；收益由3验证。

- 历史任务 2.3（当时已完成）：完成候选消费、分页与观测集成。（依赖2.2；Input experiments preserve refusal and coverage；TCON-JEV-06/09/10）

  **修改：** `src/server/jev-fill-controller.ts`消费者及必要的`src/server/model-observer.ts`/`agent.ts`诊断映射。**测试：** controller/agent/model-observer现有测试。
  **固定决定：** 不切换当前有效A/B、不新增C；A的next_action/candidate_feasible、B的operation_capability/target_*保留现行语义和整套采纳规则。本任务交付新state与旧消费者兼容，不交付选型实验。
  1. 先补后页cN、none后翻页、末页拒选、两题冲突/缺答、B能力与目标不匹配、重排/观察过期、同页多个合法候选的集成断言；已有覆盖则直接复用并指明测试位置。
  2. 修本轮投影变更引出的映射或日志依赖，继续用`c{cursor+index}`及冻结候选解析，不把局部数组下标当全局序号。未知/none继续观察，不变成complete/普通ReAct接管。
  3. 捕获同一调用的wire输入、原始答案、最终采纳理由和SDK effect；诊断元数据不再依赖state.projection，generation仍一次HTTP一条。provider completed但未采纳的例子必须能解释为未执行。
  4. 运行 `npx vitest run tests/jev-fill-controller.test.ts tests/jev-agent.test.ts tests/model-observer.test.ts` 和 `npm run build`；真实Langfuse覆盖按恢复包2.3共用，不造空节点凑观测。

  **交付/出口：** 新输入可端到端解析并派发、分页可达、不接受过期答案、日志无管理信息回灌。A/B优劣与C区域扩展保持后续项，不阻塞本任务关闭。

- 历史任务 2.4（当时已完成）：优化动态入口的下一步题意与证据呈现。（2026-09-28用户追加授权；Input experiments preserve refusal and coverage；TCON-JEV-06/09/10/12）

  最新证据：观察差分固定请求9/24→24/24，真实菜单6/6保存但2/6完整结束。完成题缺静态列表结构由对象包3.2先补通用SDK观察，参数题意实现仍限controller；沿对象包design记录共享SDK影响及回归，不把该修复归因于题意。

  1. 冻结本轮前源码/请求/答案；相同state、候选、provider下比较原题与明确“下一步/局部推进”的题义，轮换顺序、保留每次响应与费用；不调整阈值、margin、none或强制选唯一候选。
  2. 验证目标入口、无关入口、正常填写/选择、需要保存的终点与只填不保存边界；不把未知控件当不存在、不推断未观察的未来效果。对照未支持时不得宣称根因已解决。
  3. 将有效最小变化落在controller共同问题构造处，不新增业务词表、例题数据、阶段路由模型或模式开关；SDK/普通Agent/Gate不变。固定PLAN仅适用于本条题意单因素对照；上游合同与提示词改动由恢复1.3/2.2承担，不是全包排除项。
  4. 加入消费者回归，沿现有真实浏览器runner从自然语言起跑，至少三次目标任务与邻例，独立核对对象数量/字段/用户终点、JEV真实采纳；保留失败。运行适用单测/构建并验证观测仍解释最终采纳。
  5. 修复已复现的预算内多form前置误拒绝：保留全部候选与祖先供PLAN/Dispatch判断，不自动选第一个form；唯一活动dialog/控件、超预算分区及新鲜度校验不变。用相反范围和错对象预填同值检查真实SDK结果；这项通过不代替菜单任务完成。
  **出口：** 局部决策改进和真实动态任务可验证，拒选与原采纳条件仍有效；工程/完整业务/效率收益分列。更新design与报告后可关闭本项，不自动关闭3.1/3.2。

- 历史任务 2.5（当时已完成）：接通当前目标约束的投影和执行消费。（依赖恢复1.3约束合同及2.2对应提示词改动；Decision facts have traceable relevance；TCON-JEV-01/05/08/09/12）

  在controller当前goal投影加入有效constraints，不发送过期整段request或其他目标约束。相反约束必须改变有效wire；值/约束修改后沿现有patch重读。检查bound和唯一intent两条直接执行路径：有语义约束时使用现有JEV问题及拒选，不新增Gate/模型路由；无约束正常直填保留。A模式为受约束候选保留feasibility拒选，B模式沿其原拒选消费者；阈值不变。同名字段匹配不唯一时保留合法候选供JEV消歧，唯一剩余的歧义候选仍不走直接快路；命令自身名称不能被rowContext覆盖。候选映射与旧回包有效性保护必须通过。机械读回满足但有语义约束时，独立JEV核对实际对象/结果范围及当前状态条件，保留对象局部状态，肯定才标完成；不将执行历史审计混入本题；否定/低置信/服务错误/过期结果不得误报完成，且不为核对重写已有值。

  **出口：** 反向作用范围、有效替换、无关目标隔离、两条直填路径拒绝/允许、A/B及迟到答案反例均有红绿证据；真实PLAN→provider→SDK任务独立检查对象及副作用。机制通过可记录子项，任务业务出口未达不勾选。

- 历史任务 2.6（当时未完成）：将显式任务关联展开为可直接理解的候选视图。（Decision candidates expose resolved task meaning；TCON-JEV-02/03/07/09；依赖既有2.2/2.3，真实链路依赖恢复2.2的本轮局部出口）

  1. 按design Step 2固定真实失败wire、材料、候选全集与独立合法动作集合；先证明字段/对象/值交换及候选乱序可检测串值，不把当前模型答案当oracle。保留旧视图为冻结对照。
  2. 只在`describeGoalCandidate`、`nextMaterial`现有构造中解析intent/value/读回关系，呈现字段含义、精确值、实际归属与unknown；共同事实共享，候选语义直接描述。宿主cN映射、版本、分页、绑定和约束仍完整。第一步不删旧表和合法候选、不改题意阈值、不加SDK语义判断。
  3. 复用`tests/jev-fill-controller.test.ts`、`tests/jev-context.test.ts`及真实wire回放检查最终evaluate参数，而非仅helper输出。验证搜索/实体区别、同名对象、值修订、后页正确项、未知回执；有明确替代关系才单独评估重复项删除。
  4. 固定输入对照后，用真实PLAN/JEV/SDK在正常邻例与原失败任务检验动作和页面结果，记录全部失败。PLAN尚阻塞时只能记视图局部证据，不将手工材料测试写成完整成功。

  **出口：** 参数来源和替代关系可逐项追溯；视图没有捏造语义/损失可达性/串值，独立反例与真实调用记录齐全。不能仅凭JSON合法或更短勾选；对收益无证据时保留未完成及实际局部结果。

- 历史任务 2.7（当时未完成）：校准同向问题及回答消费，并形成可归因证据。（Each provider request has one decision purpose；Question improvements are attributable to actual task outcomes；TCON-JEV-02/04/06/10/12；依赖2.6及恢复2.2本轮局部出口）

  1. 沿design Step 3现有A控制流，不增加路由模型或业务阶段表。保留基线、只改视图、只改指令、组合四臂；共用当前候选全集与合法答案集合，固定采纳规则。B兼容不切默认，完成和Gate不入动作题。
  2. 开发集覆盖必须展开/可直接输入、同名实体、保存/禁止保存、多个合法动作/全不适用；冻结候选后使用未参与调参的输入。每臂交错重复，缺答、陈旧、分页拒选及无关信息变形必须能暴露错误；不反复问到某次高置信才计成功。
  3. 在已有controller/observer中核对实际purpose、wire、原始输出、选中概率/margin/providerConfidence、采纳或拒绝原因及SDK结果的关联；不增造没有HTTP请求的generation。复用现有测试及真实Langfuse回读，缺失分支标未验证。
  4. 沿原benchmark自然语言入口验证当前局部任务及反例；报告PLAN无据追问、候选召回、错误采纳/拒选、自主完成、调用数与总耗时/成本。只视图有效则不合入无收益的prompt改动；有错对象、假完成或重复副作用即回退相应因素。

  **出口：** 给出实际采用或撤回因素及对应版本、全部结果和独立oracle；改善未成立时不能宣称优化完成。局部出口不关闭十二类/R6。条件扇出与分层检索仅按design后续进入条件另行设计。

## 3. 组合与交付

- 历史任务 3.1（当时未完成）：验证组合交互和十二类完整任务。（依赖2.1～2.7实现与检查通过、恢复2.2语义及对象/恢复机制就绪；Browser experiments preserve the historical coverage matrix；TCON-JEV-01/02/05/08/09/12）

  本轮确定修复：按design的Editable search follow-up，修复可输入combobox候选遗漏，并防止query同值被当作实体选择完成。先真实SDK机制红绿（延迟/同值未选择/只读邻例），再原async-search两变体各3次真实PLAN/JEV/SDK。原始gap失败保留并交恢复2.2；不得改oracle、阈值或用完美PLAN计真实成功。

  执行前置：按design的Matrix execution follow-up补已有fixture的通用select冒烟并固定十二类差集；debug各1次仅作诊断，不替代正式三次对照。

  1. 按[覆盖表](design.md#browser-coverage-and-evidence-reuse)把原八类恢复证据逐条映射：版本、初态、真实触发、oracle和比较组相容才复用；至少补级联、异步拒绝后恢复、大页面/折叠/虚拟列表等差集，不把当前 `--case all` 当十二类证明。
  2. 冻结Agent/旧JEV/本轮新JEV，同初态/同用户补充脚本、轮换顺序、每类至少3次；共享SDK改动时增加新SDK下原ReAct组。先Gate Off，再同配置Gate On复核授权路径/总成本。
  3. 使用现成入口，例如 `node --env-file-if-exists=.env --import tsx scripts/benchmark-jev-browser.ts --live --suite autonomy --arm plan-jev --case two-object-create --repeats 3 --dispatch-shape A --out <新的结果路径>`；该单案例命令仅示例入口，不证明矩阵。先执行runner已有dry-run检查排程，再保存实际完整命令、模型配置和输出。端到端不能注入完美material。
  4. 故障/等待另组，明确命中；normal失败保留在分母，组合失败需拆因素复现。覆盖表记录“场景类→任务/run→实际触发→最终oracle→各臂结果”，复用run不重复计费/计成功。

  **出口：** 十二类/对照/重复数逐项闭合，所有失败/弃权/确定性成功/JEV自主采用可审计。等待或纯确定性通过不伪装JEV能力提升；有缺类或不可解释退化不勾选。

- 历史任务 3.2（当时未完成）：形成采用、回退及验收结论。（依赖3.1；全部Requirements；JEV-R6）

  1. 按[采用边界](design.md#adoption-and-completion-boundaries)给已实现版本列推广/保留实验/回退决定；需要归因时再跑对应单因素消融，分别报告正确性、LLM调用50%/动态耗时与每正确任务成本20%的目标及不确定性。价格未知不写降本，无JEV实际采用不写自主提升。
  2. 更新既有 `testing/TCO.md` 对应增量、requirements/实验记录，并把requirements/scenarios逐条链接任务和真实run。不要回写抹掉历史报告。
  3. 执行适用产品测试/构建并核对Agent prompt及scripted/Gate隔离，再运行 `openspec validate --all --strict --no-interactive` 与 `python openspec/migration/check.py`。文档通过单列，不能代替业务通过。
  4. 实现已接入开发验收版本；满足采用条件后记录推广版本与回退补丁，同时保留已证明必要的读回修复。R6依[恢复包3.3](../2026-10-20-jev-recovery-acceptance/tasks.md)授权业务实测，未满足时保持active/实验，不归档为已推广。

  **出口：** 新会话可定位“采用了什么、为什么、哪些仍失败、如何回退”；生产效果结论不超过证据。

3.1本轮补证：按Candidate effect evidence follow-up做固定请求单因素对照，并验证投影来源/无句柄/实际动作等价；效果不成立则不接入，原低置信原始请求和全部结果保留。

3.1本轮继续：同一editable控件的input/click竞争按design的Direct progress wording follow-up做固定输入对照；不删候选、不调整阈值，负例和必要入口不得退化，真实闭环后才采用。

2026-09-29本轮证据：[页面取证/候选参数/PLAN兼容](../../../../docs/validation/2026-09-29-jev-gap-effect/REPORT.md)。未勾选额外任务；局部模型样本不能替代完整矩阵、语义审查与R6。

3.1同向决策追加（用户已确认，先文档再代码）：固定旧A版本为基线，按design“同向请求”完成逐候选yes/no可执行性→独立下一动作→独立完成判定的对照。先保存失败与多合法/拒选邻例、两阶段全部请求和成本；通过后修改共同消费者并红绿验证陈旧/缺答/拒选分页、普通Agent/Gate隔离及实际provider请求类别。再真实自然语言闭环，未通过不替换旧实现或勾选3.1。原末尾“二分类待确认”记录已由本次用户回复解除，原历史报告保持原样。

3.1当前实施片段：同向A（独立适用→独立排序）、B（能力→对应目标）分别请求，完成仍单独按需调用；更新真实请求级回归和Langfuse目的/采纳事实，避免provider完成被误报页面完成。采用/回退以新证据记录，不按争议followup-0计分。


2026-09-30同向决策已接入，1071单测/40浏览器/build通过，实际debug全链仅20/45完整；仍有PLAN终点/虚构gap、保存/完成低置信等失败。Langfuse v2回读27/27 generation I/O匹配；所有原始失败与未采用prompt/model候选保留。[本轮证据](../../../../docs/validation/2026-09-30-jev-staged-requests/REPORT.md)。3.1/3.2保持开放，不以工程通过或小样本6/6关闭；无重启/部署/提交。


3.1续行（2026-10-01，用户已授权）：先落实恢复2.1“完成未知仍可独立决策动作”的共同控制流修复，恢复2.2完成PLAN结果合同对照；随后验证当前子目标终点/完成证据与真实输入路径。各因素分开冻结，不重编号、不删历史失败、不以局部通过关闭3.1/3.2。


2026-10-01续行证据：[完成链路修复与最终矩阵](../../../../docs/validation/2026-10-01-jev-completion-chain/REPORT.md)。完成未知不再跳过独立动作；按实际证据抑制同题重问，后页候选仍可达；完成输入补当前goal最近已验证动作。1081单测/40浏览器/build通过。固定完成输入12/18→16/18，PLAN合同候选23/27→25/27但仍虚构gap，未采用。最终源码debug仅23/45完整（中间版本另批29/45），两批原始失败均保留，不声明稳定增益。延迟搜索排序选click后效果未出现、保存弃权、补值后旧约束及主动修改入口继续开放；不关闭本包任何额外任务、不重编号。

最终矩阵P1补证：丢回执变体第3次实际触发后再次派发相同点击，应用计数2却ready_for_submit；不能归入未触发。先由恢复2.1/2.3修复未决副作用重发及unknown误标not_sent，独立回归保护合法后续动作，不按业务名增加黑名单。完整证据见上述报告。

2026-10-09继续实施：[PLAN完整性与博查补值证据](../../../../docs/validation/2026-10-09-jev-plan-integrity/REPORT.md)。最终PLAN已见回归23/24；真实控制流修复前6/12完整，修复后补值3/3实际问答、2/3完整。1098单元/契约、40浏览器及构建通过；四组Dispatch对照未证明推进收益，新问法不采用。漏名称、未知回执完成和绑定冲突仍开放；原任务状态不变，无重启/推广。

2.6续行（2026-10-09）：同一页面目标的不同值意图发生绑定冲突时，两个确定性捷径均回到已有JEV可执行性题；仅提供相关冲突意图作为候选证据，不加SDK业务规则/重复禁令。须通过旧实现红测、同值/不同目标邻例、真实博查wire对照及双对象回归，保持本项完整出口未验收。

2.6上述绑定冲突候选的真实对照失败，生产改动已撤回；代码与测试仅保存在本轮实验记录，既有任务继续未完成。不能将“模型多判断一次”写成正确性提升。

2026-10-09证据：[结果决策聚焦及绑定冲突反证](../../../../docs/validation/2026-10-09-jev-result-reconciliation/REPORT.md)。未知结构完成题去掉动作/传输字段并补前后结果，真实完成还依赖宿主收口修复；不能只归因于参数。最终两批各8/9，未通过完整矩阵。otherIntentsAtTarget候选未采用，7/11保持。

2.6/2.7续行：按design「字段语义映射续行」核对召回、首次适用性与绑定复用的边界；先冻结四臂输入及独立反例，再决定最小生产修复。保留全部弃权/误采纳；无收益撤回，不能以局部通过关闭完整矩阵。

2.6本轮修复入口：四臂投影因约束误采纳不采用；沿design的互斥终值合同，在共同派发前转PLAN patch。须验证宿主消费、修订恢复、拒绝空patch和合法改值邻例；不以防止交替覆盖宣称参数/业务全量验收。

2026-10-09本轮证据：[字段冲突及PLAN修订报告](../../../../docs/validation/2026-10-09-jev-field-semantics/REPORT.md)。错误PLAN真实回放3/3恢复、自然语言2/3，1120单元/40浏览器/build通过；原始PLAN仍漏名称。参数候选未采用；未触发故障的首次回放另列，benchmark身份已修正。仅局部恢复完成，不新增勾选、不替代十二类/R6。


2026-10-09充值后续验：[报告](../../../../docs/validation/2026-10-09-jev-funded-acceptance/REPORT.md)。PLAN恢复；修复单候选非法排序请求、422错误分类，采用真实78次对照有局部收益的repair后缀（显式检查32/39→38/39，非全面语义通过）。自然语言双对象修后仍2/3，最终补值1/3；受控非法草稿repair+回答3/3值正确但完整2/3。1127单元、40浏览器及build通过；初始PLAN漏目标/名称错绑、patch清绑定后重复点击label仍未解决，不关闭任务或完整矩阵。


2026-10-09目标续行验收：[完整报告](../../../../docs/validation/2026-10-09-jev-goal-continuity/REPORT.md)。落实纯约束删减后的字段读回、初始PLAN延期目标保留、未完成对象编辑归属续行；工程1144单元/40浏览器/build通过。最终自然语言博查双对象2/3、补值3/3；此前确认批补值1/3、冻结对象PLAN0/3仍保留。原始PLAN遗漏名称、patch残留跨字段约束及排序低置信未解决，完整矩阵/R6仍开放；本轮不新增勾选，不统一重启。


2026-10-09补充回答条件更新：[报告](../../../../docs/validation/2026-10-09-jev-constraint-revision/REPORT.md)。264次真实PLAN对照后局部采用patch候选2，原始错误材料+真实patch/博查/SDK从4/6到6/6；自然语言补值2/3（页面值3/3正确）、双对象3/3。435定向契约、40浏览器及build通过；初始名称遗漏、改写outcome后字段绑定被清空和排序弃权仍开放。不勾整任务，不宣称完整参数优化完成，未统一重启。


2026-10-09字段绑定复验：[报告](../../../../docs/validation/2026-10-09-jev-binding-revalidation/REPORT.md)。patch与完整PLAN共用位置/完成证据失效入口，描述改写保留合格字段位置但需独立结果题复验；最终原失败回放3/3、自然语言补值3/3、冻结双对象保存反例3/3。1162单元、40浏览器及build通过。debug扫查10/16仍未完成；对象完成入口候选虽固定五字段0/6→4/6，却真实双对象0/3且两次假完成，已完整撤回，失败全部保留。PLAN漏名称/终点、排序与动作置信、中途修改夹具投递≠接纳、授权路径仍开放；不勾整任务，不统一重启。


2.6/2.7续行：按design「候选关联信息与明确动作选项对照」冻结真实输入和独立反例，分别验证局部引用投影与明确动作选项。无明确收益或错误肯定退化则不接入；保留失败与完整验收出口，不新增勾选。

3.1输入覆盖补证：落实design「验收输入接纳证据修正」，真实恢复回调区分投递/接纳，correctedByUser及完整成功不能把拒绝或未触发输入算通过；保留历史原报告。主动修改产品入口仍单列缺口，不能以改runner假装实现。


2026-10-09本轮证据：[候选参数与输入接纳报告](../../../../docs/validation/2026-10-09-jev-candidate-relevance/REPORT.md)。108次博查对照：原始/引用裁剪均39/66正确采纳，直接动作选项48/66但错误肯定6→9，均未采用。仅修验收输入的投递/接纳误计，91定向检查和tsc通过；自然语言补值2/2完整，冻结中途修改4轮仍失败（2轮未触发、2轮拒绝），不再误算用户修改已生效。首次harness构建失败保留；参数7/11及全部完整验收出口仍开放，生产决策与全局配置不变，未重启。

3.1本轮依赖：恢复包1.2/2.1补明确amendment入口；之后以真实PLAN patch、新JEV动作和未改对象oracle复验中途修改，不用报告字段修复替代产品闭环。


2026-10-09主动修改入口证据：[报告](../../../../docs/validation/2026-10-09-jev-task-amendment/REPORT.md)。task.resume.amendment经浮层/SDK/server进入Core，JEV专用patch处理，失败保留；普通ReAct提示词不变，授权独立。1166全量单元/41浏览器契约/build通过，后补重试和脚本边界定向验证见报告。真实冻结PLAN6轮0完整，4轮接纳并patch、2轮未触发，其中1轮新约束清绑定后错对象写入，已停止扩大实测。下一切片先冻结位置线索与语义确认的相反例，不直接放宽绑定保留或降阈值。原任务不新增勾选，未重启/推广。

</details>

## Provider comparison extension

- [x] 4.4 接入阿里云decision-model-preview：共享枚举/Runtime选择→AgentCore独立凭据与端点→Choice/Noul/Score验证与观测/未知费用；保护Typesafe与博查。出口：定向回归与build、真实API三原语及同输入10例×3路由报告，真实业务/完整循环不随此勾选。设计见「Aliyun provider integration」，证据目录docs/validation/2026-10-10-aliyun-decision。


## 2026-10-12 本轮实施清单：新增页面信息完整性修复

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


## 2026-10-13 大型页面与 PLAN 阶段续修（本轮执行完成，行为缺口保留）
- [x] 冻结原生结果超限/博查参数超限请求，按单命题、可逆表示、节点与动作拆题顺序诊断，选择最小真实有效候选并记录不采用者（TCON-JEV-04/06/09/10）。证据：本轮 input-probe-manifest、input-implementation-v2、large-input-independent-audit，共324实际HTTP，原生有限采用、博查语义退化及参数候选不采用均保留。
- [x] 实施经验证的容量与候选表示，红绿保护全部条件/完整候选可达、拒选/新鲜度/取消/模式隔离；不得以技术200或缩范围替代正确决策。
- [ ] 原生与博查冻结请求及大页邻例至少三轮，完整大页SDK任务与恢复包联验，确认超限解除且最终正确，统计全部请求耗时/用量；未通过行为保持开放。
- [x] 完善真实子请求观测与采用记录，最终工程/独立审查和TCO回写，保留原R6及失败证据。

依赖、入口、原始证据及验收口径见design同日尾节；证据写入 `docs/validation/2026-10-13-jev-large-page-plan/`，未通过目标不能以活动完成关闭。

本轮容量候选的实施判据补充：仅明确超限后触发无损结果表示和逐命题请求；以独立反例无假完成及完整SDK任务正确恢复评估采用，局部unknown和额外PLAN成本另列。原始参数题节点拆分语义未通过，不随该候选上线。详见design“完整诊断后的采用判据与最小实施路径”。

- [x] 修复真实大页基线揭示的SDK能力声明与执行不一致：ARIA角色本身不声明input；真实可编辑与只读点击相反例、完整浏览器回归及原生全链验证。普通Agent循环/提示词及Gate不变，SDK机械观察变更的共同影响单列。


本轮活动与证据见[最终报告](../../../../docs/validation/2026-10-13-jev-large-page-plan/REPORT.md)：最终v4完整63首次尝试，正常业务57/60、预期行为60/63；大页12/15对同轮旧6/15，3条参数拒绝/无进展重规划失败保留，假完成0。PLAN旧限制投影有限改善，未来阶段、额外限制与问答压力语义未全部通过；博查容量反例未通过、不启用。1396单元/契约与182浏览器通过（分别5/4跳过），build及2项产物检查通过。独立服务容量交互P2红绿后复审通过；日常重启及3/3实际入口通过，JEV远端18/18完整input/output对应。勾选仅覆盖所述实施/验证活动；未通过的综合行为任务、原R6和真实业务验收继续开放，无归档。

新增观测残余：日常保存流程一条PLAN草稿本地已执行，但Langfuse上报1500ms超时而远端缺失；18次JEV均到达，不能扩大成全部观测已验收。证据 daily-final-audit.json、langfuse-smoke-save.json 和 restart.log。本轮不修改观测重试机制；沿现有可观测验收缺口继续跟踪。


## 5. 参数拒选反馈与恢复联验（2026-10-13）

- [ ] 5.1 核对Dispatch参数拒选的明确原因与阶段传入PLAN，配合恢复5.2无进展机制；不得靠概率门槛/强制选择/SDK业务分支放行。（原2.6/4.2；TCON-JEV-04/06/09；出口：最终wire与runtime行为回归，合法动作及新备值相反例）
- [ ] 5.2 与恢复5.5共用冻结版本完成原63条及新增阶段/真实恢复问答全链，核对每次JEV及PLAN反馈、最终页面和完整成本；原失败保留，未通过场景不关闭原3.1/3.2。（依赖5.1；TCON-JEV-01～12；出口：原生provider实际请求、独立oracle和同版报告）

2026-10-13 v3审计后补充：5.1先冻结原拒选wire并验证“巨型祖先聚合文本→有界结构摘要”表示候选；必须保留目标、值、动作、保护与父链，并配正常邻例、全decline、disabled/只读、同名跨对象和换值反例。候选通过前不修改产品Dispatch。

补充结果：该摘要候选18次原生探针已完成；摘要正例0/3，合法跨对象/换值均0/3，错误目标与disabled反例各3/3继续拒选。候选不采用，产品Dispatch未修改。证据：`../docs/validation/2026-10-13-jev-semantic-recovery/argument-ancestor-summary-probe.jsonl` 与summary。

### 2026-10-13 冻结探针续验：保存结果与 PLAN history

- [ ] 保存结果 unknown 的 disabled 节点前后表示：冻结 `large-save` repeat 2 的原始 wire，只增加机械 before-only 节点表和当前 readback，保持 Noul 命题及 `0.8/0.2` 阈值。保存成功正例 `0/3`，保存失败反例 `2/3`，错对象 `0/3` 且出现 `1/3` 误判 satisfied；错值、无保存文本、保护字段被改各 `0/3`。候选不采用，不修改 `projectLocalResultEvidence`/`compactLocalResultEvidence`。有效证据：`../docs/validation/2026-10-13-jev-semantic-recovery/result-saved-disabled-pairing-probe-v2.jsonl`、`result-saved-disabled-pairing-summary-v2.json`、`frozen-probes-report.md`；首个脚本失败及原结果另保留。
- [ ] PLAN history 共享观察表示：冻结 `large-unsaved` sequence 30 的 7 份 page，按业务事实归一为 4 个状态，保留每次 observation 的 target/parent 身份、失败、保护字段、动作及保存结果。候选 wire `498930→417247` bytes，3 次真实 PLAN 为 `2/3` 完成、`1/3` 60 秒超时；无稳定无退化证据，不修改 `localPlanInput`。有效证据：`../docs/validation/2026-10-13-jev-semantic-recovery/plan-history-shared-observations-{baseline,candidate}.jsonl`、对应 manifest 与 `frozen-probes-report.md`。

上述两项均保持未完成：探针只证明候选尚不足以进入产品修复，不能勾选为实现完成。
