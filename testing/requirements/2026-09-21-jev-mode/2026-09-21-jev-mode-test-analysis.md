# JEV 模式测试分析

2026-10-12 原生空值/真实PLAN续验：[报告](../../../docs/validation/2026-10-12-jev-explicit-readback/REPORT.md)。沿TCON-JEV-02/07/09/11/12：181次原生JEV及6次PLAN、12次SDK局部循环。新增条件级验收揭露总结果匹配掩盖主结果unknown：生产原题回归42/51总体、35/51全条件；新留出26/30。下拉收口0/3→3/3，入口两臂1/3，实际效果均正确；路由输入遗漏SDK已观察新表单结构。三态标记无采用依据；新旧留出独立性、超时、冻结版本及未覆盖R6均保留，不新增产品通过项。

2026-10-12 原生优先验证：[报告](../../../docs/validation/2026-10-12-jev-native-followup/REPORT.md)。TCON-JEV-02/06/09/12：开发复测15/15、结构留出33/36，明确空串约束unknown保留；JS undefined可用性在真实SDK接线审计暴露并仅修实验候选，v2生产原题局部循环0/3→3/3。独立oracle/实际wire/全部198次调用保存；未接生产、未新PLAN、未关闭原矩阵/R6。后续修改候选须将本轮已暴露留出降级回归并另建未见集。

2026-10-12 实例事实并排诊断：[报告](../../../docs/validation/2026-10-12-jev-evidence-pairs/REPORT.md)。TCON-JEV-02/06/09/12：228次三家调用和六轮原生SDK局部循环；原生冻结复测3/15→13/15，SDK0/3→3/3收口但同一开发场景。缺读回标记另版单次改善，未复测/未SDK；博查无益、阿里误完成保留。需新留出、前态互换/错对象同值/过程轨迹和自然PLAN全链；不新增验收通过或改变推广结论。

2026-10-12 备题与criteria对照：[报告](../../../docs/validation/2026-10-12-jev-generated-checks/REPORT.md)。TCON-JEV-02/08/09/12：3次规划模型备题、三家120次JEV（119有效、1博查503）；候选不采用。保留原真值，另区分观察是否充分，不能把局部不见/宽约束未知一律算模型错误。追加只改第二行、缺读回、前态互换、轨迹与终态区分的测试缺口；新留出/真实SDK自由循环/R6未完成，不新增通过项。

2026-10-12 三provider实测证据：[报告](../../../docs/validation/2026-10-12-jev-local-tools/REPORT.md)。沿TCON-JEV-02/04/08/09/10/11/12完成开发输入重放、真实PLAN终点候选、真实SDK局部循环及明确事实诊断。三家页面值均正确而循环多数不能收口，原生存在结果假完成；不采纳prompt候选，不将字面事实18/18替代任务完成。补齐后续原始SDK观察存档再做投影归因；新留出、全局PLAN回接、模式隔离、远端观测和原矩阵/R6仍待验。历史证据保留。

2026-10-12 验证设计入口：[局部任务与决策循环验证方案](../../../openspec/changes/archive/2026-10-20-jev-decision-input-experiments/verification-plan.md)。沿用 TCON-JEV-01～12；十族相反状态覆盖任务表达、同对象读回、实体提交、动态入口、保存、合法重试、未知副作用、补值/修改、批次与候选覆盖；模式隔离、provider、观测和收益仍走原完整出口。该方案随暂停 change 归档，尚未执行；历史通过数和原十二类/八类/R6要求不变。

参数优化的最新候选设计与测试增量见下节“2026-09-28 参数优化的业务价值与验证增量”；其余架构与边界沿用“2026-09-24 多方案收敛”和9月28日恢复方案。设计、阶段实现和真实实验分别保留历史时点，不自动代表当前版本通过。TCON-JEV-01～12 沿用，不另建编号体系。

项目任务；用户已授权新增可选模式并完成实现验证。项目地图沿用 [TCO](../../TCO.md)，需求依据为 [实施记录](../../../docs/superpowers/plans/2026-09-21-jev-mode.md) 和 [接入设计](../../../docs/research/2026-09-21-jev-fast-form-agent-design.md)。

## 2026-09-28 参数优化的业务价值与验证增量

依据：[业务价值追溯方案](../../../docs/superpowers/specs/2026-09-28-jev-parameter-business-value-optimization.md)、[707c参数审计](../../../docs/validation/2026-09-28-jev-707c-input-audit.md)、[21项目源码对照](../../../docs/research/2026-09-28-jev-open-source-parameter-comparison.md)。本节只定义本轮增量，不把开源发送方式当成效果证据，不将新设计写成已实施。产品执行未授权（本轮仅出方案）；旧执行记录不改变。

| 既有测试条件 | 本轮新增判断与业务后果 | 判定依据 / 安排 |
| --- | --- | --- |
| TCON-JEV-01 模式隔离 | 参数专用投影不得改变原Agent ReAct或scripted；Gate不被Dispatch适用性题替代 | 复用prompt/控制流、模式及Gate同配置回归；实施后执行 |
| TCON-JEV-02 自主推进、TCON-JEV-09 对象绑定 | 目标与相关进度须避免漏第二对象、覆盖第一对象；不能把模糊label匹配直接升级为完成事实 | 同名/同值、表头与明细同字段、重排/重建；独立对象状态与新读回。先修共同依据，再比较进度投影 |
| TCON-JEV-03 候选边界、TCON-JEV-07 投影覆盖 | 相关值/历史/候选裁剪不能丢掉辨认对象或到达尾部目标的必要证据 | 完整索引、wire候选、真实DOM逐层对账；无合适动作、正确项在后页与正常首批命中均测。短引用须同步解析映射 |
| TCON-JEV-04 分类恢复 | 近期结果应区分尝试、已生效、未知；无适用动作不误当任务完成，缺观察不反复重规划 | 搜索未选、输入被拒绝、回包丢失、none分页、provider异常；实际页面效果与后续继续分别判断 |
| TCON-JEV-05 用户修订、TCON-JEV-08 PLAN patch | 分对象计划不吞用户需求；新回答/手改只失效相关进度；生成授权不写成字段内容 | 原始自然语言进入真实PLAN/patch，不预置完美材料；未知事实仍未知，估值不按固定金额判定 |
| TCON-JEV-06 观测、TCON-JEV-10 归属 | 管理字段移出模型后仍能追查何种版本、哪次选择、是否采用及真实效果 | 单generation输入/输出与宿主metadata/动作/读回关联；未调用provider不得伪造调用节点 |
| TCON-JEV-11 provider契约 | 缩短state不删除model/type/questions等协议项；两供应商不能互代验收 | 原adapter序列化与缺答/错误契约，实际wire smoke；Typesafe/博查分组，未运行不声称兼容效果 |
| TCON-JEV-12 真实收益 | 输入减少、confidence提高、mock通过都不等于业务提升 | 同版本同证据单因素配对，成功正常例和留出任务；正确采用覆盖、错误率、返工/介入、墙钟与每正确任务成本共同判断 |

测试模型：任务/值由PLAN提供；对象绑定和新读回支持进度；历史只表示实际尝试和效果；JEV选动作；宿主机械校验后由SDK执行；材料缺失回PLAN，观察缺失扩展观察，provider故障走技术恢复。未确认允许继续定位/观察，不能变成所有动作的阻断门槛。已发未知效果先对账，用户新值使相关旧决策失效。完成独立于动作题和模型概率。

风险优先沿用TCO的 R-ACT-01、R-PROMPT-01、R-RAK-01、R-RAK-02、R-GATE-01、R-DIAG-01；本轮贡献是把错对象/错误进度、误剪召回、近似重复问题的采纳联动和诊断断链纳入参数实验，不另复制风险状态。

实验顺序、样本、控制变量及采用/撤回条件以方案第6节为准。管理字段移出只要求输入下降且业务不退化；进度/历史/目标臂才检验对应停滞减少；题型与候选变化分开。底层读回修复与参数投影不能混为一个因果实验。原始707c与当前工作区基线分别冻结，缺失的进度不得由评分答案补造。

现有60快照开发/留出安排与12类×3浏览器探索规模继续适用；数量不是统计充分性证明。新用例尚未实现/执行；实施阶段在既有用例与runner补齐准备、重置、操作和独立oracle，再执行。零错误有限样本不等于零风险，等待也不计任务完成。阶段交接：项目地图足够支持本次影响判断；变化/风险/状态模型已补充；成稿自校完成；下一动作是R0冻结可重现样本和判定，产品执行仍停在设计边界。

## 2026-09-28 修复与验收安排（历史设计，执行进度见下方记录）

PLAN 专项补充：[提示词候选与评测设计](../../../docs/superpowers/specs/2026-09-28-jev-plan-prompt-evaluation.md)、[24 条机器可读开发评测输入](./2026-09-28-jev-plan-eval.json)。覆盖初始备值、自然语言回答 patch 和非法计划修复，关联 TCON-JEV-04/05/08/09；真实 A/B、恢复集成与浏览器配对已执行，但整体模型验收未通过；见[9 月 28 日执行报告](../../../docs/validation/2026-09-28-jev-recovery-acceptance/REPORT.md)。结构自检不构成模型或产品质量通过证据。

当前补充依据为[运行根因](../../../docs/validation/2026-09-28-jev-plan-resume-root-cause.md)与[开发/漏测复盘](../../../docs/validation/2026-09-28-jev-development-test-escape-analysis.md)。按[修复与验收计划](../../../docs/superpowers/plans/2026-09-28-jev-recovery-acceptance-repair.md)复开 TCON-JEV-04/05/08，并联动 02/03/06/07/09/10/12；保留旧编号与运行成绩，不将下列历史“自动已有”解释为新缺陷已修复。

本轮设计补齐三类关键区分：低置信的可恢复等待与协议损坏；用户新事实与展示格式变化；patch 结构变化与真实阻塞解除。计划任务 1～5 指定跨 AgentCore/TaskMaterial/Dispatch 的反例、相邻正常例和 RED/GREEN 命令；任务 6 指定独立保存结果、真实 provider、未预置 PLAN 的完整任务与故障命中证据。当前仅完成设计，未产生新的产品测试通过证据。

## 2026-09-25 当前契约与三层证据金字塔

当前实现以 `TaskMaterial.values/goals/gaps/coverage` 为规划和修订主路径。旧 `goal_state → next_action` 是已被替换的历史行为，不再规定实现顺序，也不能作为当前需求或判定依据。`legacyPlanToTaskMaterial` 对 `operations/slots` 的转换只用于旧输入兼容；legacy slots 不能获得新能力的主路径覆盖结论。该兼容边界由 `tests/task-material.test.ts` 单独验证。

三层证据按强度使用：第一层是纯函数／契约测试，验证 schema、投影、候选、指标和序列化；第二层是 controller／AgentCore 集成，验证状态迁移、Gate、PLAN patch、派发、读回和暂停；第三层是真浏览器、真实 provider、真实 trace 或业务 UAT，验证 DOM 生命周期、provider 行为和真实收益。上一层通过不能替代下一层。`mock` 驱动的 AgentCore 集成仍是受控集成；Playwright 本地 fixture 是真浏览器但不是生产业务 E2E；真实 provider 也不自动等于真实业务页面。

Task 3 的前置 ruling 继续有效：仓库当前 Agent prompt/control-flow 是比较基线，JEV 工作不得顺带改写。`tests/jev-agent.test.ts` 以 prompt SHA-256 固定完整文本，并以 `page.observe → page.execute × 3` 及 `jev_plan → jev × 2 → llm_verify` 的精确序列保护控制流。任何有意的 Agent prompt/control-flow 变化必须先更新该 ruling 和独立基线，不能把快照更新当作普通绿测修复。

| TCON | 当前行为与 code seam | 主要证据层与证据文件 | 判定依据（oracle） | 当前状态与高风险补证 |
| --- | --- | --- | --- | --- |
| TCON-JEV-01 模式隔离 | `AgentCore.createRun/run/runScripted/runLangChain` 固定 Agent/JEV/scripted 路由；协议与 RuntimeClient 传递模式；JEV 不改 Agent prompt/control-flow | 单元＋集成：`tests/jev-agent.test.ts`、`tests/agent.test.ts`、`tests/runtime-protocol.test.ts`、`tests/server-routing.test.ts`；浏览器：`tests/e2e/jev-mode.spec.ts` | 固定 run options、协议事件、完整 prompt hash、工具请求与模型用途精确序列 | 自动契约已有；本轮增加 prompt 精确快照。浏览器用例仍是本地 fixture，不证明真实业务隔离 |
| TCON-JEV-02 快循环自主推进 | `JevFillController.next/nextMaterial` 只在独立证据满足时连续派发，并在每次动作后取新观察 | controller 集成：`tests/jev-fill-controller.test.ts`、`tests/jev-agent.test.ts`；浏览器入口：`scripts/benchmark-jev-browser.ts` | 页面独立 DOM／应用状态、预期动作 ID、SDK 新 revision；禁止用 controller 的 `completed` 自证 | 集成契约已有；**高风险**真浏览器当前版本配对仍待 Task 10 执行 |
| TCON-JEV-03 候选完整与边界 | `buildPageActionIndex`、`buildJevContext`、candidate/owner 绑定只提供当前句柄和完整可达动作，不以相对第一项兜底 | 纯函数＋controller：`tests/page-action-index.test.ts`、`tests/jev-context.test.ts`、`tests/jev-fill-controller.test.ts`；浏览器：`tests/e2e/jev-observation.spec.ts` | 可访问性树／DOM owner、optionFor、句柄 document/revision 与完整索引对账 | portal/owner、重复同名及超 255 候选有受控证据；**高风险**真实组件 portal/虚拟列表仍待浏览器扩样 |
| TCON-JEV-04 分类恢复与 sent-unknown | controller 将 provider、协议、材料、surface、低置信和已发送结果未知分开；未知效果先重观察再决定是否重发 | 集成：`tests/jev-client.test.ts`、`tests/jev-fill-controller.test.ts`、`tests/jev-agent.test.ts` | provider 返回／错误分类、requestId、SDK dispatch/effect、新 DOM 状态 | 错误注入、缺答、timeout 和 sent-unknown 契约已有；**高风险**浏览器故障注入未在当前版本执行 |
| TCON-JEV-05 暂停、补充、修改与授权 | `AgentCore` 取消迟到结果；TaskMaterial patch 只改相关值/goal；`JevActionGate` 保留授权和接管边界 | 集成：`tests/jev-agent.test.ts`、`tests/task-material.test.ts`、`tests/jev-action-gate.test.ts`、`tests/jev-common-gate.test.ts` | runtime task 状态、无迟到 execute、material revision/diff、授权事件及页面状态 | 受控集成已有；**高风险**暂停中 provider 返回、用户手改和授权弹层的真浏览器组合待执行 |
| TCON-JEV-06 Langfuse 输入输出与归属 | `ModelObserver` 序列化 JEV input/output、purpose、decision/action/readback 关联且单 generation 不重复 | 序列化：`tests/model-observer.test.ts`、`tests/jev-agent.test.ts` | trace 的 purpose、correlation ID、可回读 input/output 与 observation 数量 | 本地序列化已有、历史 trace 可参考；**高风险**当前版本真实 trace 回读待 Task 10，历史 trace 不作当前通过 |
| TCON-JEV-07 局部 scope／投影无误删 | `buildPageActionIndex/buildJevContext` 分离完整索引、局部投影和分页扩展；超限不制造虚假唯一 | 纯函数：`tests/page-action-index.test.ts`、`tests/jev-context.test.ts`、`tests/jev-fill-controller.test.ts`；浏览器：`tests/e2e/jev-observation.spec.ts` | 完整动作索引与 wire candidates 三层对账、目标在真实 DOM 是否可达 | 大 CSS、tail candidate、重复 scope 有自动契约；**高风险**真实大页面、折叠和虚拟列表组合待执行 |
| TCON-JEV-08 PLAN patch 后回 Dispatch | `patchMaterial/applyTaskPatch` 按 gap/goal 更新 TaskMaterial，保留无关完成与绑定，随后回到 Dispatch 而非无界 ReAct | 集成：`tests/task-material.test.ts`、`tests/jev-fill-controller.test.ts`、`tests/jev-agent.test.ts` | provider 的结构化 patch、material version/diff、随后派发与独立页面读回 | plan/generated_value patch 集成已有；**高风险**真实 provider 对缺值/修订的返回与恢复仍待执行 |
| TCON-JEV-09 绑定复用与局部失效 | intent/object journal 在同对象重排时换新句柄，remount、值 revision 或用户修改时局部失效 | 集成：`tests/jev-fill-controller.test.ts`、`tests/task-material.test.ts`；浏览器：`tests/e2e/jev-observation.spec.ts` | DOM instance/owner identity、TaskMaterial value revision、目标对象自身读回 | 重排/remount 受控测试已有；**高风险**真实动态列表和用户中途改值浏览器证据待执行 |
| TCON-JEV-10 code/JEV/LLM/user 归属 | observer/metrics 分开 selected、adopted、dispatched、readback、confirmed、user correction 与各 LLM purpose | 指标反例＋序列化：`tests/benchmark/jev-autonomy-metrics.test.ts`、`tests/model-observer.test.ts`、`tests/jev-agent.test.ts` | 事件关联链和独立统计函数；provider 成功、调用次数或 controller `completed` 均不是完成 oracle | 失败分母和未知成本契约已有；**高风险**当前版本真实 trace 逐项对账待执行 |
| TCON-JEV-11 provider/model/无 key 兼容 | `jev-client` 分类 provider/model/config；Agent/JEV/scripted 和新旧 runtime schema 保持兼容 | client contract＋smoke：`tests/jev-client.test.ts`、`tests/jev-agent.test.ts`、`tests/runtime-protocol.test.ts`、`tests/server-routing.test.ts` | HTTP/schema 返回、公开 reasonCode、零页面派发、协议解析结果 | 自动 contract 有证据；真实 smoke 尚待 Task 10，缺 key 用例只证明 fail-fast |
| TCON-JEV-12 真实准确率、速度与成本 | benchmark 以冻结 manifest/evidence identity 配对版本，失败进入分母，只在双方独立正确时比较耗时 | 统计函数：`tests/benchmark/jev-autonomy-metrics.test.ts`；执行入口：`scripts/benchmark-jev-browser.ts` | 页面／业务独立 oracle、冻结 hash、全尝试成功率与成本、双方正确 pair 的耗时 | 统计契约有自动证据；**高风险**冻结版本真实 provider＋浏览器配对和 Maycur 业务 UAT 均未满足，不得声称真实收益 |

### 核心替身与反例要求

公共 JEV evaluator 使用一个最小 typed scenario，调用方必须显式提供选择函数或明确选择缺答／timeout；helper 没有从候选顺序推导答案的默认分支。候选重排测试以固定 oracle ID 验证选择不变。相同 helper 驱动四类响应：错误但高置信、正确但接近、缺答和 timeout；其中缺答与 timeout 已接入 AgentCore 集成，错误高置信与正确接近的生产行为分别由 `jev-fill-controller.test.ts` 的 applicability 反例和接近 choice 采用测试验证，benchmark 再用独立 oracle 把错误保留在失败分母。helper 场景测试只证明替身输入形状，不单独证明生产行为。

已修真实 bad case 采用“最小反例＋通用机制＋异构页面变体”保留，不复制原 trace 文案：

| 失效机制 | 最小合成反例与通用断言 | 不同页面结构变体／证据 |
| --- | --- | --- |
| CSS／祖先文本污染候选 | 一个控件附大段无关样式；投影不超预算且语义不混入 | 多共享祖先、大页面 tail candidate；`tests/jev-context.test.ts`、`tests/e2e/jev-observation.spec.ts` |
| 值正确但对象错误 | 两个同名对象分别持有不同值；目标对象自身读回才可完成 | 行重排与其中一行 remount；`tests/jev-fill-controller.test.ts`、`tests/e2e/jev-observation.spec.ts` |
| option 与 owner 跨域 | 一个 readonly owner＋一个同名外部 option；只允许唯一 `optionFor` | document 主树与 shadow root 各有同名 popup；`tests/jev-fill-controller.test.ts`、`tests/e2e/jev-observation.spec.ts` |
| 已发送结果未知 | 单次 input 回包丢失；先观察，效果已发生不重发、未发生才用新 requestId 重试 | 延迟读回与 dropdown 打开后 options 暂缺；`tests/jev-agent.test.ts`、`tests/jev-fill-controller.test.ts` |
| 候选截断／虚假唯一 | 正确动作位于第 256 项之后；分页必须最终包含它 | 误导 relevance 命中后扩展剩余候选；`tests/jev-fill-controller.test.ts` |
| 局部 patch 误伤独立进展 | 一个 gap 被修订、另一个 goal 已完成；完成与绑定不得被清空 | 用户修改已备值与同名行换序；`tests/task-material.test.ts`、`tests/jev-fill-controller.test.ts` |
| 完成状态自证 | 页面出现相同值但目标对象未满足；controller 内部 `completed` 不得作为期望 | 已填未保存、值在另一对象、未选择 option；controller 测试用 DOM／应用状态判定，benchmark 用独立 oracle |

挑战式自校结果：关键路径测试断言生产输出和外部状态，删除候选绑定、freshness、失败计数或 prompt/control-flow 会使对应断言失败；本轮没有用调用次数单独证明行为。`tests/benchmark/jev-autonomy-metrics.test.ts` 明确把失败、缺 arm、用户修正和 unsupported deterministic 执行保留在分母，并只对双方正确 pair 比较耗时。所有 mock、受控 AgentCore 和本地 Playwright fixture 均按证据层标注；真实 provider、真实 trace 与业务 UAT 缺口保持未满足。

## 变化与判定依据

执行设置 → RuntimeClient → `run.start` → Server → AgentCore 必须保持 `mode=jev`。JEV 在一次主模型备值后，直接驱动现有动作编译与 SDK；Agent 和脚本模式保持原路径。正确填值及当前页面回读是进度依据，概率不能证明整单完成。

| 测试条件 | 主要风险与判定 | 已落地证据 |
| --- | --- | --- |
| TCON-JEV-01 模式隔离 | UI 可选三种模式；自然语言任务及模型配置正确传递；当前运行模式固定，下一次可以重选 | `protocol`、`runtime-protocol`、`runtime-client`、`collaboration-overlay`、`server-routing` 单测；`e2e/jev-mode.spec.ts` |
| TCON-JEV-02 快循环 | 连续两个快速决策只规划一次；独立字段批量执行，依赖字段经回读后执行；最终由主模型核对 | `jev-agent.test.ts` 的三个字段集成场景及 `context-bound-agent-loop.test.ts` |
| TCON-JEV-03 候选与边界 | 只使用当前句柄；不同已有值、重复语义身份、原生选项重复底层值、过期绑定及上下文超限均不冒险填值 | `jev-fill-controller.test.ts` |
| TCON-JEV-04 故障恢复 | API 超时／异常、无效概率、无候选、动作无进展等转交原流程；缺少配置在页面操作前明确失败 | `jev-client.test.ts`、`jev-fill-controller.test.ts`、`jev-agent.test.ts` |
| TCON-JEV-05 用户控制 | 暂停后取消推理；迟到结果不能再派发；恢复保留模式并重新观察；必填／授权沿用现有检查 | 暂停迟到结果、必填项守卫集成测试；既有运行控制和授权回归；恢复路径源码独立审查 |
| TCON-JEV-06 观测完整 | 规划、Jev 与主模型核对都计入调用记录，避免低估调用成本 | `jev-agent.test.ts` 验证 `jev_plan → jev → jev → agent`；失败记录源码审查 |

## 审查与限制

独立审查发现并修复两项问题：原生下拉的重复 `value`（含禁用首项）会选错；首次规划漏记调用。前者新增先失败后通过测试，后者在真实 AgentCore 的受控模型集成测试中检查日志顺序。

自动化使用受控模型与 HTTP 响应。浏览器测试证明模式选择与协议传递，不能证明真实 Jev 理解能力；速度、费用、中文复杂单据成功率及真实 Maycur 页面表现尚待真实模型对照验证。恢复模式检查是源码证据，不冒充新增端到端恢复测试。

最终运行结果见 [验证记录](../../../docs/validation/2026-09-21-jev-mode.md)。变化分析、风险聚焦、测试建模和独立审查已完成；本地验证属于当前实现授权，未执行生产页面或真实模型计费测试。

## 真实会话暴露的缺口与优化设计

上述为首版受控验证范围。后续 [session 调查](../../../docs/validation/2026-09-21-jev-session-1953afa3-investigation.md) 确认真实任务有 39 次 LLM 调用、0 次 Jev 调用，首屏超限和整轮退出机制使原测试无法支撑真实场景的加速判断。第二次退出的具体原因未记录，保持未知。

优化依据：[局部执行、恢复与观测设计](../../../docs/superpowers/specs/2026-09-21-jev-local-recovery-design.md)。以下为后续优化条件，已在用户批准后实施；前文保留首版历史证据，最新结果以文末记录为准。

| 测试条件 | 判定依据与风险 | 计划证据／设计批次 |
| --- | --- | --- |
| TCON-JEV-07 局部范围 | 在大首页→小弹窗／表单转换后允许快速执行；被省略的候选不能造成虚假唯一性；跨同名行／弹窗不混填 | 变形夹具：增加无关首页元素、改变真实目标位置及同名重复行；B |
| TCON-JEV-08 有界重返 | 局部障碍交 LLM 后，相关进展可以恢复 Jev；仅 revision／时钟变动不得增加尝试；恢复不重置防重和总预算 | 受控循环轨迹、无进展与 provider 熔断模拟；B |
| TCON-JEV-09 计划复用与局部阻塞 | DOM 重绘不重规划；缺事实只阻塞相关分支；用户修正只更新受影响槽位，旧值／旧句柄不得复用 | 备值调用计数、槽位依赖图、暂停恢复和手改场景；B、C |
| TCON-JEV-10 可解释执行归属 | 调用前退出有 reasonCode；提供商成功不等于计划可用；采用、派发、回读分开，session 跨 episode 聚合不重复 | 本地事件、协议与 UI 对账，Langfuse 采集端到端；A、C |
| TCON-JEV-11 兼容与不退化 | Agent／脚本路径不改变；旧 SDK 不收到无法解析的新字段；暂停、必填、授权继续有效 | 既有回归与旧／新 SDK 组合；A、B、C |
| TCON-JEV-12 真实收益 | 正确率优先，计入备值／回退／失败成本；使用配对初始状态，不能用 API 占比冒充提速 | 六类任务、初始每类五对，记录置信边界及未知用量；D |

## 优化实现证据（2026-09-21）

- TCON-JEV-07/08：`jev-context`、`jev-fill-controller` 验证完整局部投影、重复范围、不相关 revision／排序不刷新尝试、冷却探测、超大范围退出后缩小重返；AgentCore 集成验证 LLM 恢复一轮后 Jev 连续执行。
- TCON-JEV-09：控制器测试增量计划及独立已知字段；真实 AgentCore 的暂停／恢复测试验证同一计划只备值一次，取消中请求不污染下一次尝试。
- TCON-JEV-10：observer 用途、关联 ID、非模型路由；无效果不计确认、暂停时已回读动作仍计数；UI 绝对快照乱序／重复／新任务清理、未知统计及终态保留。
- TCON-JEV-11：真实 WebSocket 新旧 SDK 兼容测试，原 Agent／脚本／授权回归。独立审查修正 LLM 编译归属漏记、暂停瞬间漏计、授权动作事件、遥测阻塞和采用／尝试统计混淆。
- TCON-JEV-12：新增 `scripts/benchmark-jev.ts`，使用真实提供商与合成运行时配对；包含明确模拟的服务异常。合成运行时不能代表真实 DOM、组件等待或 Maycur 成功率；统计 token 不等于账单金额。

最新执行结果、对照数据与限制见 [优化验证记录](../../../docs/validation/2026-09-21-jev-local-recovery.md)。


## 后续真实反馈：局部字节超限与 Langfuse 展示

[调查及优化方案](../../../docs/validation/2026-09-21-jev-scope-langfuse-investigation.md) 记录最新真实 session 的 28 次投影超限（1 次数量、27 次字节）及远端 Jev IO 实际存在。风险归入 TCON-JEV-07（投影预算）、10（可读观测）、12（真实执行收益）；调查时新增的分层范围选择和独立槽位采用尚无实施验证；现已按下文实施。历史合成通过不覆盖此次真实字节膨胀。


## 范围与观测优化实施（用户已授权）

本轮按已确认调查进入实现与回归。保持 TCON-JEV-07/09/10/12 归属，不另建项目地图。核心判定：完整观察仍负责身份、依赖和授权；传输去重不改变原始值；调用与采用不混淆；根节点按 episode 唯一，input/output 在远端可回读。

- 07：重复祖先导致旧描述超过 128 KiB，新共享节点结构应保留语义且不超限；无法安全分区时仍回退；区域选择最多一次。
- 09：单槽位低置信不能阻止独立可靠字段；依赖、重复目标、别名与原生选项歧义继续阻塞。
- 10：投影／备值／最终请求超限必须带 stage/limitKind/actual/limit；关闭内容采集只保留安全摘要；一轮只发一个 root；选择结果与实际采用分别呈现。
- 12：使用合成共享祖先和既有任务真实 API 验证，再回读 Langfuse；不把合成收益推广到真实业务单据。

实施记录：[范围与观测计划](../../../docs/superpowers/plans/2026-09-21-jev-scope-observability.md)。最终实现与远端回读见 [范围与观测验证](../../../docs/validation/2026-09-21-jev-scope-observability.md)。07/09/10 获得共享祖先复现、独立槽位安全回归、远端 IO 与单 root 证据；12 的七类合成真实 API 对照两模式各 7/7 达到预期，JEV 共确认 19 动作，但此次总耗时仍慢约 18.1%，不得标记整体提速／降本通过。127 项浏览器回归通过（4 项既有跳过），最终单元和构建计数以验证记录为准。真实 Maycur 业务场景尚未重跑。


## 新两条真实 trace 调查（2026-09-21，实施后反馈）

[调查报告](../../../docs/validation/2026-09-21-jev-live-trace-diagnosis.md) 及 [官方／源码精读](../../../docs/research/2026-09-21-jev-confidence-efficiency-primary.md) 更新 TCON-JEV-07/09/10/12 的证据边界：

- 07：4 候选也能因不可见 style 经 textContent 混入名称而超过 128 KiB；共享祖先去重不足以覆盖单节点污染。已本地浏览器复现，尚未修复。
- 09：readonly combobox 同时被排除于字段与 click 候选；页签被当作值槽阻塞依赖；动态祖先文本使已填 title 身份漂移；局部失败预算未随有效 LLM 进展释放。源码与 trace 对齐，尚未修复。
- 10：第二条 title 有实际 JEV 写入后读回，confirmed 仍为 0；空值属性省略和语义回读规则不一致已局部复现。不要把该计数解释成没有执行。
- 12：给定两 trace 主模型 recover 分别 22/20 次，JEV 2/9 次；JEV API 无失败。先前慢约18.1%的合成矩阵中主模型总量16→17、另加8次JEV，不支持“仅切换开销导致”或已达降本结论。

本轮执行仅限Langfuse只读回读与隔离合成浏览器／纯函数机制复现，没有操作业务页面或修改运行代码。建议修复与判定见调查报告；当前不更新为缺陷已修复。

## 原子执行优化方案（设计，未实施）

[优化方案](../../../docs/superpowers/specs/2026-09-21-jev-atomic-execution-design.md) 根据上述调查收敛到“代码编排、JEV 匹配字段与选项、主模型局部修复”。首批验证连续文本和自定义下拉，其后才扩大到日期、多行明细。

- TCON-JEV-02/09：计划拆开值与操作，取消全局 next；批量独立判断不等于并行写页面。现有“最终必须主模型核对”是历史实现行为，拟改为：仅完整可验证任务走确定性完成，不足以覆盖用户要求时保留主模型核对。此变化尚未实现。
- TCON-JEV-03/07：名称去污染保留合法无障碍标签；身份与 freshness 分离；行重排、重挂载不能继承错误绑定；readonly 只限制不兼容动作。
- TCON-JEV-08：按具体障碍有界恢复，以相关进展允许重入，同时保留任务总上限；不将 revision 更新当成新机会。
- TCON-JEV-10：期望值确认与一般 changed 分开；已有正确值不算新写入；IO、采用、派发和回读有一条可对账的证据链。
- TCON-JEV-12：三组真实配对、独立任务 oracle、失败成本及所有模型用途纳入统计。耗时下降 30%、主模型调用下降 50%、成功任务费用下降 30% 是拟定推广目标，不是测得结论；成功率非劣界限和样本不足处理见方案第 9 节。

本阶段方案与同轮对症自校已完成；没有新增运行测试或覆盖通过声明。下一动作是实施方案 A→B 切片，再做对应真实对照。项目长期风险与历史证据保持原状态。


## 原子执行首批实施证据（最新）

以上调查与设计“尚未实施”保留为历史状态。用户授权后已完成A/B/C，当前以[原子执行验证](../../../docs/validation/2026-09-21-jev-atomic-execution.md)为准。

- 02/09：typed facts/operations、独立字段批量JEV判断、绑定复用、文本＋3下拉连续执行；当前自然语言任务仍保留最终一次主模型核对，未声称具备可信完整性契约。
- 03/07：真实DOM清理CSS污染、readonly可点击、明确owner与空值、稳定instanceId、span/gridcell业务行身份和隐藏结构检查先红后绿。无法获得可靠值证据的自定义控件保守退出。
- 08：局部恢复目标来自实际未完成操作；每操作1次、任务2次局部修复上限，相关证据有界重入。单动作/批量/效果及语义改写后的范围检查，空tool回复不能从局部视图结束整单。
- 10：期望值精确确认、延迟读回去重与行身份对齐；远端42条observation核验真实问题/答案/逐项采用及8次SDK动作来源。
- 12：真实Chrome＋真实主模型/JEV，1个5字段夹具3对重复，两模式各3/3正确。耗时中位16.325→6.391秒，主模型8→2次/轮，中途恢复0。只支撑该任务的描述性收益，不代表真实Maycur成功率、尾延迟或账单成本；此前7类模拟运行时慢18.1%的证据不撤销。

最终单元655通过/5跳过、构建与产物测试通过、完整E2E136通过/4跳过；最终代码另1对真实模型均正确且JEV恢复0，未并入性能统计。加载检查发现Vite旧SDK缓存并完整重启，HTTP代码与新产物一致，见验证记录末尾。日期与动态多行扩展及真实业务推广仍待执行，TCON-JEV-12不标记整体完成。

## 双明细真实任务根因调查（trace 515bcc08）

[根因调查](../../../docs/validation/2026-09-21-jev-trace-515bcc08-root-cause.md) 对 TCON-JEV-07/08/09/10/12 增补以下证据：

- 07：唯一 dialog 内嵌 form 会被整页 `forms.length > 1` 误判为 `SCOPE_AMBIGUOUS`；现有测试只有双 dialog 拒绝，没有该合法结构的正向用例。
- 08：范围失败发生在候选和 recovery target 生成前，五次失败均退回全页主模型；不是有界局部恢复。
- 09：规划与候选生成明确把动态 `add_row/commit_row` 留给主模型，DOM 结构变化也不会触发增量计划；修复范围判断后仍不足以完成两条明细。
- 10：JEV 实际成功打开弹窗，但结构变化未满足当前 click 确认条件，最终显示 `jevActions: 0`；已有值验证、派发和确认需要分栏。
- 12：该轮主模型 8 次、JEV 1 次，主模型 token 占 91.9%，7 次 `llm.recover`；静态五字段夹具不能作为动态明细的收益证据。

另发现批处理遇到 `succeeded/not-sent/satisfied` 的已有默认值就停止，造成一个可避免的主模型恢复调用。当前记录为调查证据，尚未更新为已修复或通过。

## 开源大页面机制对照补充

[开源源码对照](../../../docs/research/2026-09-21-jev-open-source-element-handling.md) 表明，候选预算和执行安全需要分开验证。TypeSafe 单 Choice 的 255 项是接口边界，但 `jev-browser` 用 240 项单阶段和两阶段分组继续执行；`jev-ultrafast` 采用当前视口与前 250 个动作的有损快路径。当前项目的 180 项整体退出、多 form 全局歧义、统一 0.8/0.2 门槛和动态行禁用均不是 JEV 硬约束。

后续实现若进入验证，应在 TCON-JEV-07/08/09/12 增加：180/240/255 边界和超限分层选择；目标位于低排名组、重复表单和唯一 dialog 内嵌 form；导航、字段、值选择按风险分别校准阈值；多行明细在一个小目标循环内连续执行；截断/分组路径、候选总数与入选数可观测。闭集动作、freshness/遮挡、非幂等不重放、不可逆授权、敏感值外发和独立结果验收继续作为不可回退条件。

## 2026-09-24 上午五条真实 trace 调查

[逐条证据与根因](../../../docs/validation/2026-09-24-jev-morning-five-traces-root-cause.md) 更新 TCON-JEV-07/08/09/10/12 的现状：两份 PLAN 因多余 `temporalContext` 无效导致 JEV 零调用；博查状态请求同入参复放触发 checkpoint 输入上限 422，而历史日志仅有 `PROVIDER_UNAVAILABLE`，继而跨续跑冷却；JEV 对未完成目标四次高置信误判 `done`，动作候选 24–27 个且包含无关控件与值交叉，四次低置信转主模型；随后代码确定性路径在同一「说明」字段交替写入两种值，40 次 SDK 成功读回却无目标进展，触发执行步数上限。五条均未采纳 JEV 选择，后四条属于同一任务的连续轮次。调查未修改运行代码，上述风险仍未关闭。

## 2026-09-24 TypeSafe 低置信度隔离实验

[真实请求与 36 次 API 实验](../../../docs/validation/2026-09-24-typesafe-jev-confidence-root-cause.md) 增补 TCON-JEV-07/08/09/10/12：同会话两轮 7 次调用全部为完成状态题，0 次动作选择；statusElements 过滤掉入口和收尾动作，PLAN 缺少说明文本等备值。基线 7/7 不过现有门槛，仅补事实 2/7 通过；改问具体添加/保存动作得到 .99/1.00，但仅强化“保存才完成”也出现提前保存倾向。人工补齐字段目标后，局部字段判断 .97/.96，而两种可行下一步竞争使相对选择仍仅 .79。新实验支持修复输入契约与问题拆解，不支持单独降低阈值或宣称生产已修复。LOW_CONFIDENCE 当前仍调用 ReAct recover，并不自动回 PLAN patch；缺观察/缺材料/多项可行应分别验证。运行代码未修改，端到端与跨页面泛化尚待验证。

## 2026-09-24 估值来源与 state 相关性补充

[553 来源及定向输入对照](../../../docs/validation/2026-09-24-jev-estimate-and-state-relevance.md)：历史27次PLAN提示词含553业务示例，当前源码及最近两次首次生成553的实际PLAN输入不含该数；由主模型生成后经previousMaterial传播。不能把最新重复输出直接归因旧few-shot或认为应随机生成金额。新增12次TypeSafe API诊断实验，在两个局部案例中保持问题不变，定向state使input_tokens从1699降至585、1431降至979，选中动作保持正确。案例与裁剪均为离线人工构造，尚未验证生产自动投影；需补无关信息扰动、关键证据删除和同值多对象控制。运行逻辑未修改。

## 2026-09-24 开源剪枝研究：新增验证要求，未实施

[剪枝讨论稿与来源](../../../docs/research/2026-09-24-jev-pruning-design-discussion.md) 增补 TCON-JEV-07/08/09/10/12。此次为源码及官方资料研究，没有新增真实模型或浏览器测试，不更新缺陷关闭状态或通过计数。

- 07/09：同时测候选保留和必要证据保留；至少一个可接受下一步应仍可选，所有必要后续动作应可达。正确项被裁掉后，剩余错误项的高置信不得作为通过证据。
- 07：增加DOM顺序扰动、正确项位于第251动作后、不同对象同名字段；250是被研究项目的动作截断值，不成为本项目默认上限。
- 08：正确目标位于暂未入选组、portal、视口外或折叠内容时，应能重新观察并扩展；不得把局部缺失判为全局NO_MATCH，也不得执行缓存的旧handle。
- 09：全部候选不适用与多个候选均可推进分别验收；不能将两种合法填写顺序的概率分散等同于失败。字段与备值跨对象错配必须单列负例。
- 10：可回溯硬排除、暂缓区域、证据来源、扩展、采用及执行读回；诊断metadata不必进入模型state。
- 12：固定模型/问题/任务分别比较候选去重、证据定向、按需扩展的增量效果；统计所有JEV与主模型调用成本及端到端成功任务耗时。不能以LLM读取token减少冒充总输入/总成本减少。

先冻结真实失败trace做离线对照，再进入动态浏览器验证。语义删除先以只记录不生效的对照方式评估误删；观察刷新、对象绑定、虚拟列表及恢复仍需真实页面证据。第三方demo或模型自标的“零误剪”不能替代独立验收。

## 2026-09-24 指定19个浏览器/桌面项目：源码证据补充

[完整对照及固定版本来源](../../../docs/research/2026-09-24-jev-browser19-review.md)：18项核对核心源码，jev-mac-voice当前直接访问404，仅缓存文档级证据；fast-browser-use使用本地Qwen而非TypeSafe，内容筛选/缓存项目不作页面执行成功证据。本轮未执行外部项目或模型测试，不新增通过数或关闭缺陷。

- TCON-JEV-07/09：ultrafast-mcp作者注释记录195候选中的第189目标被前120截断；增加“动态尾部菜单仍可达”变形。先比较共享元素表/兼容head的无损去重，再比较语义裁剪；单候选免target题不得变成免适用性判断。
- TCON-JEV-03/08/09：system1保留遮挡元素作证据而不提供动作；需验证先决状态变化后目标可恢复。同label重复点击退休不能作为通用策略，应覆盖不同对象同label与合法再次操作。
- TCON-JEV-02/09：arc-cua字段与input_key同批独立预测，jev-desktop由caller预配对；比较自动语义关联后的成对候选，确保低概率并非由错误组合制造，缺材料才返回PLAN。
- TCON-JEV-08/10：分别覆盖HTTP失败、明确请求过大、HTTP成功单题缺答、模型否定、动作已发效果未知；不得将缺答视作不相关、不得选第一个option兜底。
- TCON-JEV-12：观察往返/稳定等待/备值模型常占显著成本，应分别计时；动作与读回合并不能跳过句柄同一性验证；一次MCP委托不等于一次模型调用。

下一动作仍是按报告中的机制排序选择受控实验，真实页面正确性与总收益未闭合。Gate独立、Agent ReAct对照基线、SDK业务中立的原边界不变。

## 2026-09-24 多方案收敛：目标规则与验证安排，未实施

需求来源：用户要求统一吸收开源项目经验，结合真实问题，提供可落地、起效可验证的多方案。有效目标依据：[决策材料、剪枝与自主执行方案](../../../docs/superpowers/specs/2026-09-24-jev-evidence-dispatch-options.md)。这不是新的运行测试或通过记录；旧规则若与以下目标冲突，旧文仅描述其当时版本，不能继续当作新实现的 oracle。

共同基础是 PLAN 字段意图与值引用、当前对象绑定、按问题取证、分类恢复和独立完成；方案 A 选完整动作，B 按能力分头，C 按需分区域。Gate 的风险／重复语义判断保持独立，SDK 只处理机械协议与页面事实，Agent 原 ReAct 及提示词不变。

### 变化与产品风险

- R-PROJ-01：全量历史与 workspace 事实无边界进入 state 增加成本和干扰；缩减又可能删掉必要证据。此次同时测动作召回、必要后续动作可达性、证据缺失后的行为，不仅看 token 和置信度。
- R-RUN-01、R-PROMPT-01：字段和值配错、同名不同对象误绑或旧句柄串用，比多一次模型请求更影响可用性。必须检查中间状态和实际对象身份。
- R-ACT-01：效果未知后直接重放和按 label 永久拦截分别造成副作用与合法业务阻塞，需正反例配对。
- R-RAK-01、R-RAK-02：不能把 JEV 压缩／阈值强加给 Agent；语义判断若下沉到 SDK 关键词／固定场景，容易只修当前 case。通过模式对照、业务名称、DOM 顺序和对象数量变形检验。
- R-GATE-01：新 Dispatch 不能绕过或冒充 Gate。Gate 故障后的用户授权，与 Dispatch 服务故障后的暂停／重试，是不同状态与不同 oracle。
- JEV 自主与收益风险：总拒绝、隐藏 ReAct 恢复、只挑成功任务、只算 JEV tokens 都会虚增效果；用采用覆盖、全部尝试结果、所有模型成本及双方正确配对共同判定。

### 模型与身份

测试主体是一个 run 内的当前子目标，材料修订、document、对象实例、字段意图和值修订决定绑定有效范围；DOM revision 单独变化不等于对象改变或语义进展。状态建模为：可推进、缺页面证据、缺任务材料、动作已发待对账、子目标已确认、技术阻塞、用户暂停／终止。允许可推进与局部阻塞目标共存；不能由一个 gap 宣告整单完成或永久禁用整个 run。

决策表分开覆盖：适用候选数 0／1／多；选择题低／高置信；必要证据已知／未知／省略；目标句柄新鲜／失效；材料完整／缺失／修订。不是全笛卡尔积，优先覆盖下面高风险交互。多题是同 state 独立判断，不能在测试中伪造后一题读取同批前一题结果的能力。

### 有区分力的条件与执行去向

以下为现有 TCON 的细化测试点，不把每一行包装成已可执行用例。真实模型样本、业务 reset 和独立 oracle 需在实施切片 1 准备；受控 seam 与已有回归入口已定位。

| 测试点／归属 | 前置与刺激 | 需要观察的结果和反例 | 层级与已有落点 |
| --- | --- | --- | --- |
| 多合法下一步，TCON-JEV-02/09 | 同对象两个独立待填字段，两种顺序都有效，排序题概率分散 | 合法动作集合任一顺序可通过；若局部适用性也不确定则不盲动。不能强制唯一正确顺序或仅降门槛 | 真实 API 留出样本＋`jev-fill-controller.test.ts` 消费规则 |
| 全部不适用，TCON-JEV-03/07 | 当前只有与子目标无关的可点击按钮，Choice 仍会给相对第一 | 不派发；集合正答不单独证明被选动作可用；单候选不免语义判断 | API 反例＋controller；对照多个合法场景防“全拒绝” |
| 配对与对象归属，TCON-JEV-03/09 | 两个同名对象、不同备值，行重排／一个重建；把字段文字改为同义表达 | 绑定、write 和读回保持同一对象；字符串包含不能获得确定性执行资格；不同字段值不能交替覆盖同一字段 | `task-material`、`page-action-index`、controller＋真实 DOM |
| 覆盖与扩展，TCON-JEV-07 | 无关首页元素增多；正确项置于第 251 个动作之后；关联 portal／折叠／虚拟列表尚未观察 | 正确动作当前可选或可通过扩展到达；区分未观察和不存在；字段、候选、wire request 三层对账 | `jev-context`、`page-runtime`＋浏览器；增加元素不能使任务虚假完成 |
| 关键证据删除，TCON-JEV-07/09 | 对同快照删除对象归属或必要前提；另加等量无关信息 | 缺关键证据不能保持原样盲执行；加无关信息不应改变正确绑定。未完成证据与动作适用性分开判断 | 自动投影变形＋真实 API；手工裁剪成功不代替该项 |
| 缺值与用户修订，TCON-JEV-08/09 | 一个目标缺值，另一个可推进；用户授权估值／中途更改已备值 | 只 patch 必要材料，保留独立进展；修订后旧值失效，重新观察后继续；不要求随机金额 | `task-material`、`jev-agent`＋浏览器；检查 PLAN 输入输出来源 |
| 完成与重入，TCON-JEV-02/09 | 正确字段已满足；对象仅填写但未形成要求的结果；同值出现在其他对象 | 前者不重复写；后两者不能凭值出现或保存按钮完成；没有完成证据不把一切动作挡住 | controller 完成规则＋独立应用状态核验 |
| 服务与协议故障，TCON-JEV-04/08/10 | 明确超限、网络异常、HTTP 200 缺一题、非法 ID／概率；patch 返回 schema 多余字段 | 分原因恢复、无首项兜底、无假成功、服务不退出；技术失败不调用 PLAN；必要题缺答不能当否定 | `jev-client`、`jev-agent`、observer；故障单列不混正常延迟 |
| 已发效果未知与合法重试，TCON-JEV-03/08 | SDK 请求已发送但回包中断；延迟写入；用户清空后再次要求同值 | 先对账，再决定是否操作；相同传输 ID 不重发，新语义尝试不按 label 封禁；中间错误写入也判失败 | `page-runtime`、controller＋真实 DOM 延迟夹具 |
| 模式和运行控制，TCON-JEV-01/05/11 | Agent／脚本／JEV，Gate 开／关，推理中暂停，跨 document 恢复，新旧 SDK | Agent ReAct/prompt 不变；Gate 规则一致；迟到结果不派发；旧句柄不复用；实验配置不随 run 中途漂移 | `jev-agent`、`jev-common-gate`、runtime 及 E2E 回归 |
| 决策与执行对账，TCON-JEV-06/10 | JEV 正答未采用、代码直接编译、SDK 拒绝、patch 与 ReAct 恢复分别出现 | 请求/采用/派发/读回/确认可区分；单请求单 generation；IO 可远端回读；缺用量价格仍 unknown | `model-observer`、`jev-agent`、`jev-autonomy-metrics`＋Langfuse 回读 |
| 效能与适用范围，TCON-JEV-12 | 同材料 A/B，按需 C；同初态 Agent／旧 JEV／新 JEV；共享 SDK 修复独立对照 | 见方案第 8 节：正确率先行，全部尝试成本与双方正确配对耗时，无隐藏 LLM；失败、介入与无收益场景保留 | 现有 browser benchmark 扩充＋授权测试环境 UAT |

覆盖依据：以上包含主要状态迁移、选择结果的 0/1/多分区、核心失效和恢复分支、对象身份／值修订／freshness 的高风险组合。仍未覆盖真实环境全部组件族、所有中文表述及 provider 变更；需要代表性采样扩充，不能以这张表声称已覆盖全部业务。

### 实验准备、证据与停止规则

按方案第 8 节冻结至少 60 个离线决策快照的开发／留出分组，随后至少 12 类×3 次真实浏览器探索。数据数量是起点，当前未声明已收齐。完整页面和用户需求定义合法动作集合，单模型自评不作唯一 oracle；遇到人工判定有争议的样本单列并补依据，不调模型输出反向定义答案。

实施后必须在旧失败 fixture 看到预期缺陷，再验证新路径，补相邻正常及变形条件；无需重复跑与更改无关的全量评测。候选误删、跨对象写入、服务退出或不可恢复循环出现时停止该变体扩量，保留 trace 后定位；不能用临时业务词补丁继续凑绿。局部修复完成后重跑受影响模型与独立留出，不覆盖历史失败记录。

本轮交付为设计与测试分析；没有新增 Case 可执行完成声明，没有运行回归、真实 API、业务页面或性能测试。下一动作是方案中的切片 1：冻结可比基线、清点样本与独立判定，再实施共同基础和 A。真实效果及选型需之后的数据决定。


## 2026-09-28 修复证据更新（保留历史成绩）

- TCON-JEV-04：schema/ref 无效先在 PLAN 带 issue 修复一次；持续失败保留任务等待；low confidence 真正命中 JEV 后重观察，新观察可推进；没有执行性 ReAct 接管。通过受控集成，真实 Dispatch 任务仍失败。
- TCON-JEV-05：三轮真实 resume 入口包括具体值与生成授权；同问题同值换 free_text/option 来源不重复记事实，迟到 patch 不覆盖新回答。当前源码 974 项单元/集成通过；复杂真实用户竞态的完整任务仍待验收。
- TCON-JEV-08：revision/source/gap 文案不算进展；全局缺口通过显式 goalIds 转移 coverage。真实 PLAN global-gap patch 3 次中首答 2 次合法、1 次缺关联；不能以 mock 通过声称真实 PLAN 稳定。
- TCON-JEV-06/10：Langfuse API 读回实际 generation input/output；无 JEV 请求不创建虚假 generation。原低置信测试未调用 evaluator 的盲区已修正，新增调用次数与故障实际命中断言。
- TCON-JEV-12：真实 paired browser 已记录失败，不能勾选完成。candidate6 45 对含故障场景，只作本轮特性调查；不替代 8 类完整验收及授权业务 UAT。

- PLAN 停留约束新反例：禁止把只填不保存任务误判为 object_state。candidate8 同请求离线 3/3 field_state，真实浏览器五字段 5/6；成功均为确定性执行，JEV accepted=0，不计 JEV 自主。
