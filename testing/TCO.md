# Maycur AI Runtime 项目测试覆盖大纲

## 2026-10-20 普通 Agent 长任务效率 change（规划中）

当前先优化普通 Agent ReAct 的模型输入投影，JEV 自治填单与 Gate 仍按[归档索引](../openspec/changes/archive/README.md)暂挂。最新真实 trace 专项分析见[报告](../docs/validation/2026-10-20-agent-long-task-efficiency/trace-analysis.md)：session `b7fcee02-2c06-4e02-810f-c89a57ad0d7d` 的长 episode 有 57 次模型调用、累计 provider input tokens 1,760,197，投影累计序列化体积中 `agentHistory` 占 88%。这支持“重复历史是待验证成本来源”，但没有 run 终态或保存 oracle，不能当作完整任务失败根因。

OpenSpec 入口为 [`agent-long-task-efficiency`](../openspec/changes/agent-long-task-efficiency/proposal.md)，沿用 `TCON-PROJ-01`、`TCON-CTX-01..06` 和 `R-PROJ-01`。本 change 的采用门槛是实际 provider input tokens、每正确任务总耗时、完整任务正确率、对象/字段归属、额外副作用及保存结果的联合对照；单看 JSON bytes、schema、模型调用次数或单元测试不能关闭任务。

## 2026-10-14 Agent+Gate 主路径验证方向（已归档）

用户裁决：JEV 不再作为完整填单自治执行器继续优化，普通 Agent ReAct 回到通用主路径；当前验证组合为 `mode=agent, gateEnabled=true`。Gate 只判断已提出动作的重复、风险和授权，不规划、不生成内容、不选择控件；浏览器 SDK 保持机械观察、执行和读回。

原真实对照要求保留为历史验收标准，但本期不推进 Gate；四个 JEV/Gate change 已归档，详见[归档记录](../openspec/changes/archive/README.md)。先完成普通 Agent ReAct 的长任务速率与稳定性优化，后续再依据完整任务证据决定是否恢复 Gate 对照。

## 2026-10-12 当前 JEV 日常入口验收状态

沿TCON-JEV-01/02/04/05/06/08/09/10/11/12，本轮先更新两个原change，修复PLAN临时ID/限制/阶段合同，接入专用局部runtime，并从真实失败修复宿主合成null及接管后观察误归旧动作。原生模块72保留全部失败；日常首39中人工成果误删1次，修订后完整39/39业务通过。日常5173/8000已重新启动，实际服务3/3、原生节点和IIFE检查通过。[完整报告](../docs/validation/2026-10-12-jev-plan-runtime/REPORT.md)。

1338单元/契约、180浏览器、build通过，5/4跳过未隐藏。严格材料/理由仍非全绿（空value、阶段歧义、过度归因），PLAN专项15中1次正文超时；没有确认普遍提速/降本。Gate独立、普通Agent保持ReAct，Choice不恢复概率拦截。当前可交用户真实业务验收；历史全矩阵、R6及真实报销后台仍开放，旧文档/失败不覆盖，不归档。

## 测试使命

验证通用页内 IIFE、Runtime 协议与 AgentCore 在真实陌生页面上可安全协作：动作来自当前页面事实，用户可接管，运行可诊断，且长任务不会因上下文无限膨胀而失去可用性。

## 当前收口重点

2026-10-12 本轮修复与真实验证已执行：[报告](../docs/validation/2026-10-12-jev-page-plan-fix/REPORT.md)。新增/归属变化元素及祖先保留；PLAN改收关联动作回执和前后观察，不透传完成摘要，专用提示词及完成展示修订。1279单元/契约、4浏览器边界、build通过。最终PLAN复核24/24、历史假完成反例12/12拒绝、实际SDK终态复核12/12；原始说明仍4次无据历史断言，初始PLAN11/12。原生JEV两批实际循环均页面12/12、自主完成3/12，结果题unknown未解；223 JEV调用/272 PLAN响应。未切实时入口、未重启常用服务，不关闭原完整验收。


2026-10-10最近动作变化调查：[报告](../docs/validation/2026-10-10-jev-action-changes/REPORT.md)。136次博查调用未找到可采用候选；追加机械变化把重复执行变为弃权，未改善原入口。隔离结果题18次均unknown，路由并非唯一阻塞。独立审查纠正直接verify与完整自治口径，复合候选不做单因素归因；src/tests未改、未重启、不新增勾选。下一依赖先验证结果题可回答性，再验证允许中间观察的闭环。

2026-10-10用户授权路由阈值调整：[报告](../docs/validation/2026-10-10-jev-route-threshold/REPORT.md)。仅新局部tool_route由0.80→0.70，margin0.20及动作参数0.80保持，Noul/Gate不变。391定向检查/build通过；博查六次入口均打开，后轮静态入口重复点击提议、表单入口参数低置信，完整仍6/12。未切在线入口/重启，不勾完整任务。

2026-10-10独立结果条件续行：[报告](../docs/validation/2026-10-10-jev-result-conditions/REPORT.md)。主结果与逐项约束分别判定、完整聚合并校验题键；1244单元/契约、5跳过、build及受控SDK4/4通过。真实博查原违反条件3/3假完成变为unknown，正常保留3/3仍满足；留出9/15精确判断，SDK仍6/12，入口低置信及约束未知未解。仅局部候选，实验policy未默认启用；完整自然PLAN循环/R6/观测仍未完成，不新增勾选、未重启。

2026-10-10结果证据续行：[报告](../docs/validation/2026-10-10-jev-route-outcome/REPORT.md)。补首次静态文本及结果题执行前观察，增加真实可编辑入口和wire断言；1235单元/契约、5跳过，build及受控SDK4/4通过。最终真实博查6/12：输入/下拉6/6，两个入口6/6首次路由低置信（新增文本退化保留）。同后态不同前态的保留约束违反反例仍3/3假完成，独立限制题/变化对照仅unknown，候选不采用、policy不默认启用。普通Agent/SDK/Gate未改，实时入口及全链验收未完成、不新增勾选、未重启。

2026-10-10局部PLAN/工具循环实施：见[PLAN报告](../docs/validation/2026-10-10-jev-local-plan/REPORT.md)与[Dispatch续作报告](../docs/validation/2026-10-10-jev-local-dispatch/REPORT.md)。当前博查→SDK边界9/9只使用固定PLAN，完整自然语言链、十二类/R6未完成；保留候选退化和所有原始请求。沿TCON-JEV-02/04/06/08/09/10/12验证，不改变整体采用结论。

2026-09-29 JEV续作：[对象读回与PLAN覆盖报告](../docs/validation/2026-09-29-jev-entry-and-completion/REPORT.md)。新增推断点击摘要完成的真实SDK正反例、取消/DOM重建/stale恢复反例及独立对象值组评测。994单元/契约、20浏览器、构建通过；真实双对象两批分别2/3、1/3正确，PLAN漏名称造成假完成仍未解决。54次prompt对照不支持采用候选。沿TCON-JEV-02/03/04/06/08/09/10/12保留未验收项，不改变R6状态。

2026-09-28 参数优化补充：新增[业务价值追溯方案](../docs/superpowers/specs/2026-09-28-jev-parameter-business-value-optimization.md)，将对象目标、可信进度、近期结果、相关备值、管理字段移出、问题职责及覆盖分别连接到用户返工/停滞、独立判定与采用/撤回条件。沿用 N-001、JEV-R0～R6 和 TCON-JEV-01～12；[参数增量测试条件](./requirements/2026-09-21-jev-mode/2026-09-21-jev-mode-test-analysis.md#2026-09-28-参数优化的业务价值与验证增量)是本轮测试入口。当前仅完成方案，未新增产品执行通过证据，不改变已有推广结论。

2026-09-28 下一步按[恢复链修复与有效验收计划](../docs/superpowers/plans/2026-09-28-jev-recovery-acceptance-repair.md)推进既有 JEV-R1/R3/R4/R5/R6 工作，保留原编号。该计划规定“机制修复、本地完整任务验收、真实业务推广”三种不同出口；当前为设计完成、实施与验收未执行。

2026-09-28 复盘更新：TCON-JEV-04（分类恢复）、TCON-JEV-05（用户补充/恢复）、TCON-JEV-08（PLAN patch）存在已复现缺陷，相关行为复开，不再仅以“自动回归已有”表达信心。当前 264 项定向测试全绿仍可与回答误触发重规划、PLAN 错误穿透到 ReAct、无进展 patch 被接受共存；低置信直接 failed 还被既有测试固定为预期。详见[运行根因](../docs/validation/2026-09-28-jev-plan-resume-root-cause.md)与[开发及漏测复盘](../docs/validation/2026-09-28-jev-development-test-escape-analysis.md)。保留历史执行成绩与编号，真实业务推广门槛仍未满足；本次只完成分析，未修复运行代码。

2026-09-23 起，N-001 后续优化以[PLAN／Gate／Dispatch 新目标方案](../docs/superpowers/specs/2026-09-23-jev-plan-gate-dispatch-optimization.md)为准；下列 9 月 22 日设计、实施与验证记录保留历史里程碑和取证意义，冲突处不再作为新实现契约。9 月 24 日变更正在实施与分层补证，自动契约通过不代表真实 provider、浏览器或业务验收。

编号约定：JEV-S0～JEV-S6 是 N-001 专项实施步骤，原项目 M1～M5、I1/I2 的范围与验收门槛保留；专项测试通过不能替代真实 Web/H5 Spike 或保存草稿的人工时间指标。映射见[设计第 0 节](../docs/superpowers/specs/2026-09-22-shared-page-execution-jev-autonomy-design.md)。

| 顺序 | 本轮重点 | 为什么现在 | 关联 Spec | 启动条件 |
| --- | --- | --- | --- | --- |
| 1 | N-001 共享执行与 JEV 自主推进 | 先确认动态子目标能力，再把局部补充、gate 与三模式兼容串成完整闭环；仅 gate 无法解决 JEV 退化为字段匹配的问题 | [新设计](../docs/superpowers/specs/2026-09-22-shared-page-execution-jev-autonomy-design.md) | JEV-S0 冻结基线 → JEV-S1 通用执行 → JEV-S2 动态纵向验证；详细见实施计划 |
| 2 | TCON-ACT-01 / TCON-GATE-01～09 重试与授权 | 语义防重移出 SDK/派发签名规则，同时保留传输幂等、显式授权与未知结果核对 | 同上，JEV-S1 最小重试判断、JEV-S3/JEV-S4 完整链 | 服务端替代链和所有派发路径测试完成后，才删除 SDK 业务推断 |
| 3 | TCON-LOAD-01 页面加载等待 | 真实差旅页面曾出现“已到目标 URL 但表单未加载”的误判 | `2026-09-15-page-loading-wait` | 无 |
| 4 | TCON-UI-03 锚定问题与授权确认 | 问题层需独立于工作台并锚定相关页面组件 | `2026-09-15-anchored-user-question` | 无 |
| 5 | TCON-PROJ-01 有界模型上下文 | 自动回归已完成，tokenizer 级预算和真实长任务曲线仍待补证 | `2026-09-01-agent-context-projection-observability` | 无 |
| 6 | TCON-PROMPT-01 Agent Prompt 契约 | select、授权事实、动作结果和结构化输出曾存在 Prompt/Runtime 漂移 | `2026-09-17-agent-prompt-contract-hardening` | 无 |

## 项目级覆盖地图

| ID | 状态 | 内容 | Spec / 测试文档 |
| --- | --- | --- | --- |
| TCON-RUN-01 | 已有回归 | workspace 内连续 run、暂停、继续、取消及人工接管状态边界；来源路由由 `tests/server-routing.test.ts` 补充 | [workspace 测试 TCO](./workspace-run-controls/TCO.md) |
| TCON-UI-01 | 已有回归 | 协作时间线、活动标题模型用量与失败诊断显示 | [用量测试 TCO](./agent-usage-title-metadata/TCO.md) |
| TCON-UI-02 | 已有回归 | 首次运行收缩工作台、历史保留、终态与基础焦点/滚动边界 | [compact workbench 用例](./requirements/2026-09-08-compact-workbench/2026-09-08-compact-workbench-test-cases.md) |
| TCON-UI-03 | 已有回归 | 页面锚定问题层、多选项快速选择、过期锚点回退和高副作用授权确认 | `tests/anchored-user-question-prompt.test.ts`、`tests/question-anchor-layout.test.ts`、`tests/e2e/anchored-user-question.spec.ts` |
| TCON-DIAG-01 | 已有回归 | 服务端事件链能定位 runtime 终态并默认脱敏 | [observability 测试 TCO](./server-runtime-observability/TCO.md) |
| TCON-PROJ-01 | 基础回归已完成 | 受限 ContextProjection、checkpoint、recent tail 与一次长度恢复已有自动回归；tokenizer 级预算和 `withinBudget` 强制门禁仍待收敛 | [当前 Spec 测试](../docs/superpowers/specs/2026-09-01-agent-context-projection-observability-test.md) |
| TCON-LOAD-01 | 已有回归 | 初始空内容 3 秒有界重扫、`wait_page` 后重观察、扣除模型推理期间已流逝时间 | [页面加载等待计划](../docs/superpowers/plans/2026-09-15-page-loading-wait.md) |
| TCON-REQ-01 | 已有回归 | 原生 `required` / `aria-required` 进入页面事实；Agent 显式完成、自动完成和提交授权均不能越过当前可见的空必填项；scripted 不受影响 | `tests/agent.test.ts`、`tests/e2e/page-runtime.spec.ts` |
| TCON-ROUTE-01 | 已有回归 | `task.offered/accepted` 只路由到发起连接；取消、断线和迟到结果不串页 | `tests/server-routing.test.ts`、`tests/e2e/runtime-multi-page.spec.ts` |
| TCON-AUTH-01 | 已有回归 | 高副作用点击映射为业务化确认文案，且不能被 `ready_for_submit` 绕过 | `tests/agent.test.ts`、Agent E2E |
| TCON-ACT-01 | 服务端语义重试链已实施并通过自动回归；真实 Maycur 重复副作用复测待执行 | 相同动作、派发结果、相关语义进展、组件变化和用户回答作为判断证据；未知结果先重观察，已有满足证据不重发，合法重复由 gate 判断；请求幂等仍保留 | `tests/jev-action-gate.test.ts`、`tests/agent.test.ts`、[实施证据](../docs/validation/2026-09-22-shared-page-execution-jev-autonomy/jev-s2-s6-implementation.md) |
| TCON-PROMPT-01 | 确定性回归已完成；真实模型状态见验证记录 | 正式 Server 默认使用 AgentDecision；授权事实进入模型投影；页面文本隔离、select、动作结果和完成条件按性质验证，不依赖单一按钮文案 | `tests/agent.test.ts`、`tests/model-projection.test.ts`、`tests/agent-decision.test.ts`、`tests/agent-decision-invoker.test.ts`、[验证记录](../docs/validation/2026-09-17-agent-prompt-contract.md) |
| TCON-DOM-01 | 复合控件确定性回归已完成；真实 Maycur 复测待执行 | 虚拟列表可见代理只在唯一 owner/语义 option/可见点击证据同时成立时成为 owned option；选择后页面业务 state 与 SDK value 必须一致；祖先标题、相邻文字和同名干扰均有反例 | 既有 Runtime、E2E 与 P0 benchmark 测试；[复合控件与原子决策验证](../docs/validation/2026-09-21-agent-jev-composite-control-decision-contract.md)；[三条 trace 根因调查](../docs/validation/2026-09-21-agent-jev-traces-b8f-b055-4dcc-root-cause.md) |
| TCON-JEV-01～12 | R5 纯函数／契约和 controller 集成矩阵已建立；真实证据按下表保持开放 | TaskMaterial 主路径、模式隔离、完整候选、有界恢复、绑定、执行归属与真实收益；legacy slots 仅验证兼容 | [当前判定矩阵](./requirements/2026-09-21-jev-mode/2026-09-21-jev-mode-test-analysis.md#2026-09-25-当前契约与三层证据金字塔)、[首版验证](../docs/validation/2026-09-21-jev-mode.md)、[真实 trace 调查](../docs/validation/2026-09-21-jev-live-trace-diagnosis.md) |
| TCON-RAK-01～08 | 共享事实、typed plan、JEV staged continuation 与可观测性已完成；B/D、C/D 已取证，推广仍为 No-Go | Agent / JEV 共用完整动作索引、执行安全边界与执行结果关联；同材料 C/D 中确定性执行 13/36、plan-JEV 36/36，证明增量集中在动态分支覆盖。shared-agent 真实模型样本的 7 个执行请求关联完整。费用与真实业务页仍未验证，也不调整 `.8 / .2` 阈值 | [测试分析](./requirements/2026-09-21-agent-jev-shared-loop/2026-09-21-agent-jev-shared-loop-test-analysis.md)、[复合控件与原子决策验证](../docs/validation/2026-09-21-agent-jev-composite-control-decision-contract.md)、[实施证据](../docs/validation/2026-09-22-shared-page-execution-jev-autonomy/jev-s2-s6-implementation.md) |
| TCON-GATE-01～09 | 服务端 gate、通用授权和 SDK 去业务化已实施；真实双对象集成出口已通过，真实 Maycur 复测待执行 | 历史编号保留；新条件逐项映射契约、宿主授权、独立题合批、合法重试、局部恢复、gap/patch、完整证据复用、SDK 去业务化和真实观测 | [新分析及身份映射](./requirements/2026-09-22-shared-page-execution-jev-autonomy/2026-09-22-shared-page-execution-jev-autonomy-test-analysis.md)、[实施证据](../docs/validation/2026-09-22-shared-page-execution-jev-autonomy/jev-s2-s6-implementation.md) |
| N-001 | JEV-S0～S5 机制与自动回归完成；JEV-S6 已完成 12 类×3 B/D、C/D 配对、shared-agent 关联和 JEV 费用补证，推广仍为 No-Go | 三模式共享机械执行，JEV 自主推进动态子目标，LLM 局部补充，JevActionGate 与授权，独立正确性判定、执行关联和配对收益；JEV 已知成本可计算，待补内部主模型单价和真实 Maycur/App/H5 验收 | [当前目标提案，未实施](../docs/superpowers/specs/2026-09-24-jev-evidence-dispatch-options.md)、[9 月 23 日目标方案](../docs/superpowers/specs/2026-09-23-jev-plan-gate-dispatch-optimization.md)、[历史设计](../docs/superpowers/specs/2026-09-22-shared-page-execution-jev-autonomy-design.md)、[实施证据](../docs/validation/2026-09-22-shared-page-execution-jev-autonomy/jev-s2-s6-implementation.md) |

### JEV-R5 项目级证据索引

以下索引只汇总跨需求覆盖状态；每项行为、反例和 oracle 的完整定义以[当前 JEV 测试分析](./requirements/2026-09-21-jev-mode/2026-09-21-jev-mode-test-analysis.md#2026-09-25-当前契约与三层证据金字塔)为准。`TaskMaterial` 是当前主路径，`legacyPlanToTaskMaterial`／slots 只承担兼容。状态中的“自动”只表示对应契约层已有证据。

| TCON | 行为／code seam | 主要层与证据文件 | oracle | 状态／缺口 |
| --- | --- | --- | --- | --- |
| TCON-JEV-01 | 三模式隔离；`AgentCore` run 路由 | 单元＋集成：`tests/jev-agent.test.ts`、`tests/agent.test.ts` | run options、prompt hash、工具／模型用途序列 | 自动；本地浏览器 fixture 不等于真实业务 |
| TCON-JEV-02 | Dispatch 快循环；`JevFillController.nextMaterial` | controller：`tests/jev-fill-controller.test.ts`、`tests/jev-agent.test.ts` | 独立 DOM／应用状态和新 revision | 自动；真浏览器配对待补 |
| TCON-JEV-03 | 候选完整、owner 边界；action index/context | 纯函数＋浏览器：`tests/page-action-index.test.ts`、`tests/jev-context.test.ts`、`tests/e2e/jev-observation.spec.ts` | 可访问性树、DOM owner、完整索引 | 自动 fixture；真实 portal/虚拟列表待补 |
| TCON-JEV-04 | 分类恢复、sent-unknown；client/controller | 集成：`tests/jev-client.test.ts`、`tests/jev-fill-controller.test.ts`、`tests/jev-agent.test.ts` | provider 分类、requestId、dispatch/effect、DOM | 自动；浏览器故障注入待补 |
| TCON-JEV-05 | 暂停、材料修订、授权；AgentCore/material/Gate | 集成：`tests/jev-agent.test.ts`、`tests/task-material.test.ts`、`tests/jev-action-gate.test.ts` | task 状态、material diff、授权事件、页面状态 | 自动；真浏览器组合待补 |
| TCON-JEV-06 | Langfuse IO/归属；`ModelObserver` | 序列化：`tests/model-observer.test.ts`、`tests/jev-agent.test.ts` | trace purpose、correlation、input/output | 自动；当前版本真实 trace 待补 |
| TCON-JEV-07 | scope/投影无误删；action index/context | 纯函数＋浏览器：`tests/jev-context.test.ts`、`tests/jev-fill-controller.test.ts`、`tests/e2e/jev-observation.spec.ts` | 完整索引、候选、wire request、DOM 可达性 | 自动 fixture；真实大页待补 |
| TCON-JEV-08 | PLAN patch 后回 Dispatch；material/controller | 集成：`tests/task-material.test.ts`、`tests/jev-fill-controller.test.ts`、`tests/jev-agent.test.ts` | patch/version、随后派发与独立读回 | 自动；真实 provider 待补 |
| TCON-JEV-09 | 绑定复用与局部失效；journal/material | 集成＋浏览器：`tests/jev-fill-controller.test.ts`、`tests/e2e/jev-observation.spec.ts` | DOM instance/owner、value revision、对象读回 | 自动 fixture；动态列表真浏览器待补 |
| TCON-JEV-10 | code/JEV/LLM/user 归属；observer/metrics | 指标反例：`tests/benchmark/jev-autonomy-metrics.test.ts`、`tests/model-observer.test.ts` | 关联事件链与统计函数 | 自动；当前版本真实 trace 待补 |
| TCON-JEV-11 | provider/model/无 key 兼容；client/protocol | contract：`tests/jev-client.test.ts`、`tests/runtime-protocol.test.ts`、`tests/server-routing.test.ts` | HTTP/schema/reasonCode、零错误派发 | 自动；真实 smoke 待补 |
| TCON-JEV-12 | 冻结配对收益；benchmark metrics | 统计：`tests/benchmark/jev-autonomy-metrics.test.ts`、`scripts/benchmark-jev-browser.ts` | 独立业务结果、冻结 hash、失败分母、双方正确 pair | 统计契约自动；真实配对与业务 UAT 未满足 |

## 长期产品风险

JEV 9 月 22 日[历史设计与实施](../docs/superpowers/specs/2026-09-22-shared-page-execution-jev-autonomy-design.md)已完成 S0～S5 机制与自动回归。S6 隔离 Chrome＋真实模型完成 12 类×3 B/D 交叉配对：shared-agent 28/36 正确，plan-JEV 34/36 正确；双方均正确的 27 对中，plan-JEV 中位耗时下降 54.95%，主模型调用中位数下降 66.67%。同材料 C/D 中，确定性执行 13/36、plan-JEV 36/36，证明 JEV 的增量主要是动态分支覆盖；两组均正确的直填路径速度基本相同。费用和真实业务页面仍未验收，因此推广仍为 No-Go。详见[本轮实施证据](../docs/validation/2026-09-22-shared-page-execution-jev-autonomy/jev-s2-s6-implementation.md)。[原子填单方案](../docs/superpowers/specs/2026-09-21-jev-atomic-execution-design.md)继续作为历史基线保留。

| ID | 风险 | 跨 Spec 原因 |
| --- | --- | --- |
| R-PROJ-01 | 工具历史或 workspace 事实无边界进入模型输入 | 影响所有 Agent 页面协作与后续模型配置 |
| R-DIAG-01 | 多组件终态缺少关联证据 | 影响真实页 SDK、AgentCore、Run 控制和未来 Adapter 的排障 |
| R-PRIV-01 | 调试与摘要链泄露真实页面内容 | 横跨浏览器 debug、服务端 logging 与上下文管理 |
| R-RUN-01 | 旧 run/handle/人工接管状态泄漏到新 run | 横跨 workspace、工具 gateway 与 DOM 执行 |
| R-ACT-01 | 防重过严会阻断合法的同名后续动作，过松则可能重复产生副作用 | 横跨 DOM owner、页面 settle、Agent 规划和高副作用授权 |
| R-PROMPT-01 | 页面内容或 Prompt/schema/Runtime 契约漂移导致越权动作、错误完成或结构化输出失败 | 横跨页面投影、模型指令、决策 schema、工具编译和 Runtime 结果解释 |
| R-RAK-01 | 共用执行架构若把 JEV 的压缩和阈值强加给 Agent，会降低开放任务能力；若只共享名义接口而保留两套页面语义，又无法消除范围漂移 | 横跨 Agent/JEV 策略、页面投影、动作目录、执行循环、读回和观测 |
| R-RAK-02 | 本地 continuation、结构分层或 PageAdapter 若开始根据业务文案、URL、选择器或历史 badcase 选择目标，会越过 AgentCore/SDK 边界并产生不可推广的隐式规则 | 横跨 AgentCore 策略、动作索引、SDK Core、平台 Adapter 和回归资产 |
| R-GATE-01 | JEV 判断层若被绕过、复用过期证据或在低置信度时反复切换主模型，会同时造成误执行、误授权和成本回归 | 横跨 AgentCore、JEV controller、授权协调、SDK 派发和 Langfuse 观测 |

## Spec 索引

- [JEV 决策材料与 Dispatch 多方案](../docs/superpowers/specs/2026-09-24-jev-evidence-dispatch-options.md) → [现有 JEV 测试分析的 9 月 24 日多方案收敛](./requirements/2026-09-21-jev-mode/2026-09-21-jev-mode-test-analysis.md)。关联 N-001、R-PROJ-01、R-RUN-01、R-PROMPT-01、R-ACT-01、R-RAK-01、R-RAK-02、R-GATE-01；目标设计与实验安排，未实施、未新增通过证据；沿用 JEV-S0～S6 和既有 TCON 编号。

- [共享页面执行与 JEV 自主推进](../docs/superpowers/specs/2026-09-22-shared-page-execution-jev-autonomy-design.md) → [实施计划](../docs/superpowers/plans/2026-09-22-shared-page-execution-jev-autonomy.md) / [测试分析](./requirements/2026-09-22-shared-page-execution-jev-autonomy/2026-09-22-shared-page-execution-jev-autonomy-test-analysis.md) / [实施证据](../docs/validation/2026-09-22-shared-page-execution-jev-autonomy/jev-s2-s6-implementation.md)。关联 N-001；取代旧 gate 实施顺序，保留历史证据与编号；S0～S5 已实现，S6 推广门槛待补证。

- [执行浮条实施计划](../docs/superpowers/plans/2026-09-08-compact-collaboration-workbench.md) → [测试分析](./requirements/2026-09-08-compact-workbench/2026-09-08-compact-workbench-test-analysis.md) / [用例](./requirements/2026-09-08-compact-workbench/2026-09-08-compact-workbench-test-cases.md)。关联 TCON-UI-01、TCON-UI-02、TCON-RUN-01；核心自动化已执行，扩展视觉/探索验收见用例文件末尾覆盖限制。

## 协作 UI 的共享测试边界（2026-09-08 补充）

用户在宿主填单过程中通过 Overlay 控制 AI；Overlay 经 iife-entry/RuntimeClient 将暂停、继续、取消及人工交接连接到 AgentCore。视图变化与任务状态属于不同维度，UI 消息重渲染不得派发任务命令。核心交互已有单元和浏览器回归；200% 缩放、屏幕阅读器播报和完整探索章程仍未执行。

FakeElement 单测可验证公开事件、记录及回调次数，不能证明浏览器焦点、滚动、Shadow DOM 遮挡和移动端可操作性；这些由真实浏览器检查补齐。该限制同时适用于 TCON-UI-01 与 TCON-RUN-01。

## 既有 Spec

- [工作台会话、运行控制与热策略缓存](../docs/superpowers/specs/2026-08-31-workspace-session-and-run-controls-design.md)
- [AgentCore 上下文投影与服务端可观测性](../docs/superpowers/specs/2026-09-01-agent-context-projection-observability-design.md)

## 项目下一步

下一步补齐真实费用，并在真实 Maycur 复测法人选择、新建菜单、同日日期、连续两个同名对象、异步/级联、缺值补充和中途修改。Web 与 App/H5 证据分开记录，M4 另测含确认、接管和返工的人工保存草稿总时间。确认框优化按用户意见后置；fixture 或 DemoPageAdapter 通过仍不能替代真实业务验收。

## JEV PLAN角色与菜单机制继续验证（2026-09-29）

关联 TCON-JEV-02/06/09/10/12，恢复包2.2与参数包2.4。[报告及全部原始证据](../docs/validation/2026-09-29-jev-plan-role-and-menu/REPORT.md)：本地PLAN角色候选和无归属menuitem修复已接入；994单元/契约、22浏览器、构建通过。两批真实双对象2/3与3/3，菜单修复后0/6；完整任务、推广和成本收益未验收。新增精确值/完成终点评分暴露2次语义失败，case16验收依据矛盾独立标记；不将结构有效当语义通过。未统一重启开发服务，OpenSpec任务未提前勾选。


### 2026-09-29 下一步题意、状态与契约评测补证

[TCON-JEV-02/05/06/09/10/12 本轮证据](../docs/validation/2026-09-29-jev-criteria-and-contract/REPORT.md)：实际状态投影和题意候选已接本地，阈值、A默认、普通Agent/Gate不变。固定108有效调用39/54→51/54，另6条harness-invalid保留；真实A菜单0/6、现有B菜单0/6、双对象3/3，不能推广。全量1005单测、22浏览器回归与构建通过；此后仅评测数值oracle修正，定向18通过。开发PLAN71/72结构有效且另1语义失败，8例新留出20/24结构有效，完整人工语义/新盲测仍待补。Langfuse回读两个A/Gate Off会话2及4个JEV generation，wire输入一致、输出/endTime完整，未补齐所有分支。参数5/8、对象4/7、恢复0/10，不以单测或回放代替业务验收。未统一重启、部署或提交。


### 2026-09-29 约束流与共同 Gate 补证

[TCON-JEV-02/05/06/09/10/12、TCON-AUTH-01 本轮证据](../docs/validation/2026-09-29-jev-constraint-flow-and-gate/REPORT.md)：相反request约束仍可投影为相同JEV输入，patch后旧request保留；材料合同扩展待确认，未改PLAN/schema。修复共同Gate刷新动作/expectedEffect重绑、两次低置信授权、远端节点ID冲突与采集开关；普通Agent提示词逐字不变。1018单测（5跳过）、24浏览器、最终构建通过。真实provider最终为1PLAN+2Dispatch+5Gate，8/8唯一generation且I/O一致，但双对象保存前仍等待授权，不算正常任务成功；授权fixture被PLAN材料gap阻断。保留6次真实尝试、所有红测及构建失败；未统一重启。参数5/8、对象4/7、恢复0/10，原完整配对和业务出口未完成。


### 2026-09-29 PLAN动作契约及JEV授权续跑

[TCON-JEV-02/05/06/09/10/12、TCON-AUTH-01 后续证据](../docs/validation/2026-09-29-jev-plan-action-contract/REPORT.md)：48次真实PLAN对照候选更差（结构20/24，基线23/24），未采用；授权gap/约束coverage问题未解决。仅修复JEV授权回答误作taskInput新事实引发第二次PLAN的恢复路径；真实SDK新反例由PLAN=2变为1，材料不变、只写一次。1020单测（5跳过）、26浏览器、构建通过，仍不代表真实模型验收。真实授权3尝试中2次Dispatch低置信、1次Gate超时及总截止，末次缺最终oracle；Langfuse只读到该会话PLAN，异常分支未闭合。原始48+7次provider尝试全部保留，usage/成本未知不计零。材料合同扩展待确认，三个change仍5/8、4/7、0/10。


### 2026-09-29 显式进度参数增量验证

2026-09-29显式进度消融：84次固定请求两臂均42/42（39动作支持、3正确拒绝），删progress输入token少5.67%但无时延收益；真实SDK两臂各18场景行为相同，另12次JEV调用。四条路径无模型；保存实际成功但controller仍需观察。仅导出现有benchmark两个helper，生产参数/PLAN/Gate/阈值不变；单候选、受控材料不作完整业务验收，3.x保持开放。[证据](../docs/validation/2026-09-29-jev-progress-ablation/REPORT.md)。 对应TCON-JEV-02/05/06/09/10/12；96次真实JEV调用保留完整分母、实际费用unknown。2项CLI测试和类型检查通过；三个change仍5/8、4/7、0/10，未统一重启。


### 2026-09-29 拒选与异常观测修复

2026-09-29异常观测修复：高置信candidate_feasible=none不再误标LOW_CONFIDENCE，改NO_CANDIDATE；执行阈值不变。benchmark超时退出前等待遥测，独立2秒grace防拖延硬截止。真实子进程红绿、1024单测（5跳过）及构建通过；受控HTTP/真实SDK/Langfuse四分支8个generation逐项对账，非真实模型业务验收。材料合同扩展仍待确认，任务不提前勾选。[证据](../docs/validation/2026-09-29-jev-observation-recovery/REPORT.md)。 关联TCON-JEV-06/09/10；普通Agent/SDK/Gate/PLAN未改，三个change仍5/8、4/7、0/10；未统一重启。

## JEV 参数范围与 PLAN 上游审查（2026-09-29）

用户明确参数优化应从专用 PLAN 开始；原业务价值方案本已覆盖 PLAN→Dispatch。审查确认参数包的局部 PLAN 冻结被误用为整体范围排除，恢复包虽有 PLAN 2.2，但约束产出、局部更新、投影与消费缺少完整依赖。后续不再以“PLAN 不在参数范围”等待授权。按原 TCON-JEV-01/02/04/05/08/09/12，从原始用户需求建立独立语义与页面结果 oracle；普通 Agent、SDK 与独立 Gate 职责保持不变。

[审查及既有任务修订映射](../docs/validation/2026-09-29-jev-plan-scope-review/REPORT.md)区分已证实 PLAN 漏值、约束传递缺口与下游独立问题。本轮只读审查及文档维护；66项生产源码 hash 与上轮一致，没有新模型/浏览器通过证据，原任务勾选不变。下一步回写既有 design/tasks 后沿 PLAN→材料→Dispatch→真实页面结果修复，不把新增字段或提示词文字视为效果证明。


## JEV PLAN完整链路局部修复（2026-09-29）

关联TCON-JEV-01/02/04/05/08/09/12。[报告、根因与全部尝试](../docs/validation/2026-09-29-jev-plan-chain/REPORT.md)：任务范围已纠正为专用PLAN→材料/patch→Dispatch→SDK读回。当前约束承载/修订、同名候选、命令自身标签、局部结果核对已接通；普通Agent/SDK/Gate与采纳阈值不变。

最终真实PLAN+Typesafe+SDK三类初始任务9/9、范围修改3/3，1次PLAN首稿coverage错误通过原修复重试；独立页面对象/值/保存副作用oracle。114次离线PLAN开发对照及45次不同开发版本浏览器尝试全部保留，不混成最终成功率，不作新盲测。1046单测（5跳过）、27浏览器及构建通过；独立审查发现并关闭读回遗漏当前局部状态。参数2.5、对象2.3局部出口完成（6/9、5/8），恢复0/10；动态菜单、双form入口、新留出与完整配对/真实业务仍开放。未统一重启，不声称成本或速度收益。


## JEV 动态菜单参数与可读回fixture（2026-09-29）

关联TCON-JEV-06/09/10/12。[本轮证据](../docs/validation/2026-09-29-jev-menu-parameter-audit/REPORT.md)：81次固定输入调用，baseline17/27、两剪枝臂各19/27且拒选/保存邻例退化，均未采用。旧fixture与补齐可见保存结果的新fixture各真实0/6，仍卡第二步菜单，不能以fixture修正宣称业务修复。2项浏览器反例红→绿，整个观察文件28通过、fixture单位15通过、构建通过。生产代码/阈值不变，参数2.4保持开放；未统一重启，实际费用未知。


## JEV 多form入口与PLAN字段说明（2026-09-29）

关联TCON-JEV-01/02/06/09/12。2026-09-29多form入口修复：移除预算内多form数量前置拒绝，保留祖先/对象/阈值；真实链旧0/3，新9/9。coverage字段说明对照21/24→23/24结构有效；最终多form9/9，PLAN修复6/9→1/9，残留失败保留。最终菜单1/6；1047单测（5跳过）、29浏览器、构建通过。未通过完整矩阵/新留出/R6，不提前关闭任务。[报告与全部原始尝试](../docs/validation/2026-09-29-jev-multiform-plan-contract/REPORT.md)。范围限定controller+真实SDK，未冒充完整AgentCore会话/真实Maycur；首稿结构与业务完成分列。未统一重启。


## 2026-09-29 菜单时序与静态列表读回增量

2026-09-29菜单时序与列表读回闭环：固定输入48调用正确支持9/24→24/24，完成证据36调用6/18→18/18，反例均拒绝；真实菜单最终6/6、双对象3/3正常完成，均每次1 PLAN且无recover/fallback。首版SDK名称回归已修正，所有失败保留。1055单测（5跳过）、115浏览器及构建通过；参数2.4局部出口关闭，3.x与恢复完整验收继续开放。[证据](../docs/validation/2026-09-29-jev-transition-list-readback/REPORT.md)。

关联TCON-JEV-02/03/06/09/10/12；参数7/9、对象5/8、恢复0/10。SDK通用结构观察增量回归普通Agent；无业务词推断、无阈值修改。完整矩阵和用户业务验收不以局部6/6替代。


## 2026-09-29 完整场景与补值测试链路查漏

2026-09-29完整场景查漏：现有18项SDK冒烟全部通过，但debug真实PLAN/JEV/SDK仅5/15完整；原补值成功未触发真实gap回答，测试修正后独立3/3通过（真实问题ID→resume→fill_plan_patch）。已定位PLAN终点/虚构缺口、搜索input候选缺失、主动修改被gap校验拒绝等断点。产品src本轮未改；参数仍7/9、对象5/8、恢复0/10，完整矩阵保持开放。[报告](../docs/validation/2026-09-29-jev-matrix-audit/REPORT.md)。关联TCON-JEV-01/02/04/05/06/08/09/12。15次原始结果包含未命中的丢回包故障、零JEV的原生选择和提前注入答案；不得算成对应恢复、自主性或补值能力通过。


## 2026-09-29 可编辑搜索选择链路

2026-09-29搜索链路：修复editable combobox输入候选、query/选择读回、同值选项SDK提前跳过和收起后重展开；37浏览器、1055单元（5跳过）及构建通过。真实两变体各3次仅2/6完整，其余为1次PLAN虚构page_evidence gap与3次input/click概率分散；原阈值不变，全部任务状态保持。[证据](../docs/validation/2026-09-29-jev-editable-search/REPORT.md)。关联TCON-JEV-01/02/06/09/12。真实实体ID为独立oracle；自由输入组合框、真实宿主选择确认及完整矩阵仍开放，不以局部回归通过结题。


## 2026-09-29 JEV页面取证、动作入参与PLAN兼容增量

对应参数3.1/恢复2.2/对象完成读回；沿用TCON-JEV-01/02/05/08/09/12。报告：[gap-effect](../docs/validation/2026-09-29-jev-gap-effect/REPORT.md)。修复page_evidence调度自锁及独立目标饥饿、A直接推进题意、非取值click参数误导、thinking与named tool的HTTP400冲突（包括正式评测runner）。SDK、Gate、普通Agent提示词、默认模型/thinking和数值阈值未改。

独立证据：固定click值投影12例×3，33/36→36/36且无误采纳；完整真实PLAN/JEV/SDK搜索4/6、菜单6/6、双对象2/3，不是业务验收。参数效果对照与所有PLAN候选失败保留；提示词重组、effect字段、完成题澄清和模型配置探针不能作为已解决。thinking补值有一例PLAN遗漏金额真实需求导致错误完成，原始记录在报告，不能由单元绿灯抵消。

最终单元1066通过/5跳过、build通过；40条相关浏览器回归通过。参数7/9、对象5/8、恢复0/10保持，完整矩阵、新holdout、业务R6未关闭。逐候选独立二分类为待用户确认的范围变更，未实施；无重启/部署/提交。


## 2026-09-29 同向请求授权与测试预期审查

参数change已记录用户确认：可执行性、动作排序、完成判定分别请求；同批仅同类独立问题，Gate不混入。对应参数3.1与TCON-JEV-01/02/05/08/09/12。固定实验报告：[同向请求](../docs/validation/2026-09-29-jev-directional-requests/REPORT.md)。旧A39次请求/新54次；原oracle39/39与36/39只作原始统计，不能解释为真实正确率：search-followup-0的click推进预期有误，原fixture只有输入触发加载，须与另有onclick的受控重展开区分。原请求/评分保留，不为绿色结果改预期。

新增合法两字段例接受任意合法次序；新请求无完成/动作混合。尚未替换产品消费者，尚无新的完整浏览器/业务验收。本轮主要变更有效spec/design/tasks与固定实验，7/9、5/8、0/10未关闭，无重启/提交/部署。


## 2026-09-30 同向决策实施与完整链路反证

关联参数3.1/3.2、恢复2.2、TCON-JEV-01/02/05/06/08/09/10/12。用户要求的单provider请求同一决策目的已接入：独立可执行性→必要时排序，B能力→目标；完成判定独立。保留候选、分页和数值采纳门槛，PLAN实体值/选择读回描述作为本地候选。1071单测（5跳过）、40浏览器与build通过；独立审查的排序最终selection阈值记录不一致已红绿修复。

真实PLAN/JEV/SDK的debug15变体各3次仅20/45完整；即使搜索小样本6/6也不能外推。五字段终点误判、虚构创建缺口、保存/完成低置信仍存在；6次修改使用虚构questionId，6次丢回包邻例实际未到发送阶段，不能宣称触发覆盖。普通Agent同批对照另存报告，三臂、十二类差集、新留出与真实业务R6仍开放。

Langfuse按v2 observations回读4条synthetic trace，27/27 generation的ID/I/O/start/end逐项匹配；旧trace API在events_only部署不可用，404不是未上传证据。该核对仍不代表故障全分支闭合。无统一重启/部署/提交，费用未知，参数7/9、对象5/8、恢复0/10不变。[完整报告、所有失败与版本](../docs/validation/2026-09-30-jev-staged-requests/REPORT.md)。


## 2026-10-01 完成链路修复与不稳定性复验

沿参数3.1/3.2、恢复2.1/2.2及TCON-JEV-01/02/05/08/09/12：完成未知不阻断独立动作；同证据不重问、后页可达；当前goal已验证动作成为完成题事实，保留新鲜度/值revision反例。1081单测（5跳过）、40浏览器、build通过。PLAN短合同仍虚构gap，未采用。固定完成请求12/18→16/18、误肯定负例0；不能代替完整业务验收。

最终源码真实PLAN/JEV/SDK debug矩阵23/45完整，中间版本另批29/45，均保留；页面已填与协作结束分别检查。延迟搜索3/3排序click后POSTCONDITION_NOT_OBSERVED，保存弃权及补值旧限制仍存在；主动修改6次入口非法、一次创建/丢回执6次中5次未到发送，1次丢回执真实触发后重复创建并错误完成，不称已覆盖。普通Agent/Gate/SDK本轮未改，真实业务R6/三臂/留出/十二类差集仍开放。参数7/9、对象5/8、恢复0/10保持。

[完整结果、版本和原始证据](../docs/validation/2026-10-01-jev-completion-chain/REPORT.md)。无统一重启/部署/提交；不报告未经证实的提速和降本。


## 2026-10-09 未知回执恢复切片

沿TCON-JEV-08/09/10与恢复包2.1/2.3：未决派发独立保存，DOM重建、动态行读回和后续动作不擦除旧结果；具体字段/状态读回可对账，surface变化不能证明未执行。SDK保持通用，Gate及Agent ReAct不改。不同外层对象同名入口保持可执行。

最终1092单元/契约通过、5跳过，40项相关浏览器回归与构建通过；真实Chrome/SDK五组受控故障回放通过。自然语言真实模型6次均因PLAN虚构记录内容gap等待，0JEV调用、0执行、故障0命中；不计模型/恢复验收通过。原红测和两轮独立审查失败均保留。参数7/9、对象5/8、恢复0/10不变，完整矩阵、远端unknown观测分支及业务R6仍开放。

[源码、原始输入输出、边界及后续出口](../docs/validation/2026-10-09-jev-unknown-dispatch/REPORT.md)。未统一重启或部署用户服务。

## 2026-10-09 任务到决策问题首轮实施

沿恢复2.2、参数2.6/2.7及TCON-JEV-01/02/03/07/08/09/12：专用PLAN明确gap依据，候选旁展开字段含义、目标值和可信读回，保留题意/阈值/全部候选。新引用重排测试先红后绿，最终1094单元/契约、40浏览器及build通过。

两轮PLAN对照加新8例留出共168次；新留出候选显式检查21/24、基线19/24，残余结构错误与repair丢真实gap未闭合，不称语义全通过。9次自然语言真实浏览器全部waiting_user，0页面执行；创建6次PLAN已推进到JEV，实际provider返回不可用，独立核验HTTP451地区限制。补值回答和丢回执故障未命中，不能冒充覆盖。2.6决策价值、2.7问法对照、十二类/R6与收益均待验；参数7/11、对象5/8、恢复0/10保持。

[修改、失败分母、冻结版本及原始证据](../docs/validation/2026-10-09-jev-task-to-question/REPORT.md)。未统一重启/部署用户服务，未更改普通Agent/Gate/SDK或默认provider。

## 2026-10-09 PLAN 完整性与博查补值续行

证据：[报告](../docs/validation/2026-10-09-jev-plan-integrity/REPORT.md)。关联TCON-JEV-02/03/05/08/09/12、恢复2.2/2.1/1.2和参数2.6/2.7。354次离线PLAN、48次Dispatch固定请求、33轮真实模型/隔离Chrome全部保留。最终PLAN已见回归23/24；补值控制流修复后3/3真实问答、2/3完整。1098单元/契约、40浏览器及构建通过不是业务验收。PLAN仍漏名称/误备已有定位，丢回执完成、绑定冲突及完整矩阵未闭合；新Dispatch问法未采用。Bocha价格未知，不沿用Typesafe单价。原任务状态不变。

### 2026-10-09 未知回执完成链及绑定冲突反证

沿TCON-JEV-02/04/06/09/12修复Dispatch独立完成题入口、前后结果投影及宿主uncertain收口；保留传输未知事实，不改普通Agent/Gate/阈值。最后两批真实PLAN/博查/SDK各8/9完整，确认批原丢回执3/3（仅一次副作用），标签邻例一次动作低置信未触发故障；前批一次provider超时均保留。最终1107单元/契约、40浏览器及构建通过，异常慢并行批失败另存。绑定冲突追加字段/重问候选在真实博查上仍高置信错误且损伤纠正动作，已撤回，问题未解决。详见[完整报告](../docs/validation/2026-10-09-jev-result-reconciliation/REPORT.md)。十二类矩阵、普通Agent配对、Langfuse远端核对及业务R6仍未完成，原编号/验收门槛不变。


### 2026-10-09 字段绑定冲突与PLAN修订续行

沿TCON-JEV-02/03/05/08/09/12、参数2.6/2.7、恢复2.2：共同派发前将已读回的互斥字段终值交PLAN patch，合并器退役被显式撤销最后引用的旧值，保留其他goal/问题引用和新孤立值校验。实际错误PLAN/博查/Chrome回放3/3恢复，初次未触发故障的3/3另记；修正benchmark预置任务身份，历史shared-plan组需核对真实PLAN调用后复用。自然语言入口2/3，失败仍因PLAN漏名称而存空名称对象。1120单元/契约、40浏览器及build通过不是全量业务验收。新的JEV候选视图/问法因约束误采纳和保存弃权未采用。详见[本轮报告](../docs/validation/2026-10-09-jev-field-semantics/REPORT.md)，原任务进度及矩阵/R6保持开放，未统一重启或部署。


### 2026-10-09 PLAN备值角色对照及服务阻断

沿恢复2.2及TCON-JEV-02/03/05/08/09/12：工具value说明单因素21例交错各3轮，两臂均62/63结构/显式检查无失败，无已证实收益，未接入。新留出只29/48收到输出，且名称/类型歧义oracle单列；原失败精确重放24次全为服务错误，独立探针确认PLAN主模型HTTP402。博查JEV不是本次报错方。评测初批fixture冲突126次另存不计比较。仅保留离线评测HTTP状态/未发排期记账与配置错误停批修复，23项定向检查及tsc通过；无新业务验收、无重启。详见[报告](../docs/validation/2026-10-09-jev-plan-value-role/REPORT.md)，全部原任务状态保持。


### 2026-10-09 博查执行层独立续验

用户指定博查JEV，当前PLAN探针仍HTTP402。冻结既往真实PLAN材料，当前真实博查→Chrome/SDK共12/12：双对象3、普通创建3、丢回执3、有标签丢回执3；日志27次博查、0次主模型，6轮故障实际触发且副作用均1。仅执行层证据，不是自然语言PLAN验收或真实业务UAT；无源码/全局配置修改和服务重启。关联恢复2.1/2.2/2.3及TCON-JEV-02/04/08/09/12，原任务保持开放。见[完整报告](../docs/validation/2026-10-09-jev-bocha-acceptance/REPORT.md)。


### 2026-10-09 充值后真实链路与局部修复

PLAN接口恢复，博查JEV实测暴露单候选422、repair删除真实gap和初始PLAN错绑。已修单候选请求/422分类并采用受控对照的repair后缀；1127单元、40浏览器、build通过。自然语言双对象修后2/3、最终补值1/3；受控repair问答3/3填对但完整2/3，不能据此声称端到端通过。未知回执组8/9，其中6次实际丢回执正确完成。保留初始PLAN覆盖/备值错误与patch清绑定后误选label问题，关联TCON-JEV-02/03/04/05/08/09/12；原任务及R6未关闭、未统一重启。见[原始失败、版本与报告](../docs/validation/2026-10-09-jev-funded-acceptance/REPORT.md)。


### 2026-10-09 JEV目标续行局部证据

[报告](../docs/validation/2026-10-09-jev-goal-continuity/REPORT.md)：约束删减后读回、延期目标保留、编辑对象续行已实现。156次真实PLAN对照，结构/显式检查与语义通过分报；H07过窄oracle纠正保留原始记录。最终博查自然语言双对象2/3、补值3/3，此前补值1/3和冻结对象0/3不能忽略。1144单元/40浏览器及build通过不等于业务验收。TCON-JEV-02/03/04/05/08/09/12继续覆盖名称漏备值、回答后旧约束、排序弃权；完整矩阵/R6及远端观测未完成，原任务不关闭。


### 2026-10-09 补充回答后的条件更新

沿TCON-JEV-03/05/08/09、恢复2.2：仅专用patch后缀改为先逐goal核对条件、再选择changed goals。264次真实模型对照，原始错误初始PLAN+真实patch/博查/SDK4/6→6/6；自然语言补值页面3/3但完整2/3、双对象3/3。435定向检查、40浏览器/build通过。outcome改写导致字段绑定失效的真实停滞仍开放；未改initial名称提示词或阈值，历史失败保留，不关闭整体验收/R6。见[报告](../docs/validation/2026-10-09-jev-constraint-revision/REPORT.md)。


2026-10-09字段绑定复验：[报告](../docs/validation/2026-10-09-jev-binding-revalidation/REPORT.md)。patch与完整PLAN共用位置/完成证据失效入口，描述改写保留合格字段位置但需独立结果题复验；最终原失败回放3/3、自然语言补值3/3、冻结双对象保存反例3/3。1162单元、40浏览器及build通过。debug扫查10/16仍未完成；对象完成入口候选虽固定五字段0/6→4/6，却真实双对象0/3且两次假完成，已完整撤回，失败全部保留。PLAN漏名称/终点、排序与动作置信、中途修改夹具投递≠接纳、授权路径仍开放；不勾整任务，不统一重启。


### 2026-10-09 候选参数对照与输入接纳证据

[TCON-JEV-05/06/09/12报告](../docs/validation/2026-10-09-jev-candidate-relevance/REPORT.md)：108次博查固定请求三臂对照，引用裁剪无采纳收益；动作明文化虽减少弃权但新增错误肯定，均不采用。修复benchmark投递即应用的误计，接纳以真实RuntimeTaskChannel.resume为据，完整成功需预定输入已接纳。91定向检查及tsc通过；真实补值2/2完整，中途修改冻结PLAN4轮均失败，其中2轮未触发、2轮投递后被拒绝，均未误计correctedByUser。首次隔离脚本根路径构建失败保留。生产PLAN/Dispatch/Gate/SDK未改、未重启，参数7/11保持；完整矩阵和主动修改入口仍开放。


### 2026-10-09 主动任务修改入口

[TCON-JEV-05/08/09/12报告](../docs/validation/2026-10-09-jev-task-amendment/REPORT.md)：task.resume.amendment贯通浮层/SDK/server/AgentCore，JEV新观察后专用PLAN patch，失败保留待重试，普通ReAct提示词不变，修改不能替代授权。benchmark主动修改不再伪造gap。全量1166单元/5跳过、41浏览器契约及build通过；后补重试/脚本拒绝定向检查见报告。冻结历史PLAN真实6轮均未完整完成，4轮触发并接纳/patch、2轮未触发；其中1轮新增约束清绑定后JEV误把第一条值写到第二条，已冻结并停止扩大实测。入口机制通过不等于真实修改闭环，参数7/11、恢复0/10、对象5/8保持；未重启、未推广。


### 2026-10-10 局部工具原语与执行后核对

2026-10-10原语消费续作：[Score/Noul及操作后验证报告](../docs/validation/2026-10-10-jev-local-primitives/REPORT.md)。实现工具选择后的Score/Noul独立消费、同实例锚点续接、原生已选标签和跨对象结果证据；普通Agent/SDK/Gate不变。真实博查留出Noul21/24、Score9/12；冻结PLAN→真实SDK→结果确认最终6/9，入口仍3/3重复提议点击。全量1233单元/契约通过、5跳过，build通过；完整循环、实时入口、自然PLAN与R6未验，不新增勾选，显式实验policy未成为默认，未重启。所有390次实际原语/浏览器逻辑调用及失败保留。 TCON-JEV-01/02/04/06/09/10/12沿现有编号；最终6/9只覆盖冻结PLAN的三类两轮局部测试，不能代替原十二类/恢复八类或速度成本结论。


2026-10-10结果可观察性隔离：见[报告](../docs/validation/2026-10-10-jev-result-observables/REPORT.md)。46次博查/79484 input tokens；通用结果题及两个投影候选均2/6（仅unknown反例），具体名称事实诊断不作为任务验收；人工单题虽5/6但唯一完成正例仍unknown。69条历史双题响应离线重算，单正向政策使缺读回/仅回执/缺归属/无法读回共12条误判未完成，不采用。原留出已用于诊断不能再当新留出；无产品代码变更、无新的SDK闭环、未重启，不替代自然PLAN/R6。追加结果绑定10次调用也失败而撤回；沿TCON-JEV-01/02/04/06/09/10/12与参数2.7回到真实PLAN独立意图与可观察终点对照，任务勾选不变。


2026-10-10原生JEV路由复测：见[报告](../docs/validation/2026-10-10-jev-native-routing/REPORT.md)。用户授权451后走本机已有代理；直连1次451，代理30次200返回jev-1.13.0。冻结10例×3，同请求/题目/0.70采纳规则；真实表单后态原生3/3verify而博查历史3/3execute，静态标题/无变化/加载9次原生弃权。两方直接下一工具命中都是21/30但组成不同，不当完整准确率；无SDK执行/Noul/自然PLAN/在线观测。provider不可直接等同，confidence与所选概率单列，后续优先原生固定输入复验，再判断通用架构修改；TCON-JEV-01/02/04/06/09/10/12和原任务状态不变。产品代码/配置未改、未重启。


2026-10-10阿里云provider接入：见[报告](../docs/validation/2026-10-10-aliyun-decision/REPORT.md)。选择与独立凭据/端点/usage适配通过，1261单元契约、构建与UI选择2/2通过。60次真实调用、41300 input tokens；工具开发题9/30，冻结PLAN→SDK两轮0/12（输入后重复提议、下拉后低置信、入口首轮低置信）。不等于新工具循环在线或自然任务验收；不改阈值/默认模型。TCON-JEV-01/02/04/06/09/10/12与原完整验收缺口继续保留，仅provider集成4.4完成。


### 2026-10-12 结果题与PLAN多余任务续修

沿TCON-JEV-01/02/04/06/09/10/12，见[本轮完整报告](../docs/validation/2026-10-12-jev-result-plan-fix/REPORT.md)。结果输入采用同实例前后配对与显式observed/not_observed；SDK修正button.value不能当组合框当前选值。原39历史输入14→37/39，49已暴露诊断45/49不能当新场景通过；独立新4例12次6/12，SDK修后9/12但多行文本请求未变，不能把门槛附近波动归因修复，加载未知仍3/3错判。完整自然PLAN→原生JEV→实际SDK→PLAN正式36排期/35实跑：thinking+auto8/18、disabled+required11/18合同通过（自动12扣除一条多余保持任务），一次重复Add后下一条停跑；多批/保存均未全闭合。阈值未动、PLAN提示候选未采用；1282单元/契约、5跳过、124浏览器及构建通过。未接日常runtime、未重启、不关闭R6或原验收出口。完整失败、语义审计、源哈希分版本保留。


### 2026-10-12 PLAN任务与异步页面交接续修

沿TCON-JEV-01/02/04/06/09/10/12，见[修复和完整真实验证报告](../docs/validation/2026-10-12-jev-plan-handoff-fix/REPORT.md)。专用PLAN批次复核、显式约束数组；动作后独立JEV结果题，未知／低置信／参数拒绝回PLAN；异步页面新增观察等待及取消边界。共81真实模型／SDK流程、36固定观察PLAN评测，原始失败与配置分别保留。v3矩阵17/18页面闭环，严格任务／限制15/18；新页补批3/3，延迟保存0/3→3/3，普通保存补跑2/3，两次连接超时不算通过。12例开发回归11/12，后续限制前置及临时ID／理由精度仍未解决。1298单元契约、5跳过、124浏览器、构建通过；阈值／预算不变，未证明总成本更低。新模块日常runtime与业务后台、原完整矩阵及R6仍未验收，不重启／推广或关闭原出口。

## 2026-10-12 Dispatch取消概率否决对照（TCON-JEV-01/02/04/08/09/11/12）

按用户新授权更新现有两个change后，取消新局部Dispatch的Choice概率及领先差距拦截；结果题阈值、Gate、普通Agent/SDK/PLAN提示不变。72条真实自然PLAN→原生jev-1.13.0→Chrome SDK→PLAN完整模块对照和72条独立审计完成（71条进入原生JEV并执行SDK动作，1条止于PLAN_INVALID）。基线30/36正常正确结束，取消组28/36（页面正确29）；全部耗时618.11秒对609.34秒，含失败每正确任务20.60秒对21.76秒，尚无推广净收益证据。8次实际PLAN纠错与10次JEV自行恢复分报；错对象注入后重复检查不回PLAN、额外编辑区误判完成仍开放。

[报告](../docs/validation/2026-10-12-jev-dispatch-no-veto/REPORT.md)、[方法与TCON映射](../docs/validation/2026-10-12-jev-dispatch-no-veto/method.md)、[独立恢复审计](../docs/validation/2026-10-12-jev-dispatch-no-veto/recovery-audit.md)。工程1301单元/契约、180浏览器及build通过，跳过5/4分别列明。此处十二场景不是历史十二类/R6的替代；日常runtime接入和真实业务后台未验收，未重启/发布。DP活动勾选不关闭原产品出口；历史阈值不变记录保留为冻结基线，不覆盖旧失败。


## 2026-10-12 纠错交接与额外结果续修（TCON-JEV-01/02/04/08/09/11/12）

先更新现有两个change，修复限制违反/混合未知时交回PLAN；有效执行历史下统一PLAN系统、工具与复核对本次副作用纠偏的完成条件。无历史PLAN、普通Agent/Gate/SDK保持原合同，Choice无概率否决不回退，预算和结果阈值不变。三版216完整模型/SDK流程、90条PLAN邻例与3条冻结反例诊断全部保留，按版本分别评估。

[最终报告](../docs/validation/2026-10-12-jev-recovery-extra-results/REPORT.md)：原生jev-1.13.0＋真实PLAN＋Chrome SDK最终72条对照，正常业务正确31/36→35/36，业务且材料合同25/36→30/36；错对象1/3→3/3、多余编辑区0/3→3/3，假完成3→0，实际PLAN纠偏4→9。候选唯一全流程失败是纠正前原生连接超时；总耗时+7.8%，不称已提速/降本。数量/既有对象30条PLAN评测出口/目标9/15→15/15，严格全面语义6/15→11/15，另2歧义；提议未执行。临时ID、阶段/额外限制、无据历史说明及v2无进展回PLAN预算问题仍开放。

工程1307单元契约、180浏览器、build及2项产物通过；5/4跳过分报。两change严格校验、独立代码/逐条证据/报告审查及最终源hash一致。仅完成本轮实施验证活动，不替代历史全矩阵或R6；日常runtime接入、真实业务后台未验收，未重启用户服务或推广/归档。测试Vite已关闭。


## 2026-10-13 真实业务双调与故障恢复（TCON-JEV-04/08/10/12）

[本轮修复和验证报告](../docs/validation/2026-10-13-jev-runtime-recovery/REPORT.md)：按今天26条trace/297次调用与Langfuse527观察逐条关联，确认固定双PLAN、provider预算错误误分类、技术失败直接等待、同障碍反复规划及仅答日期后虚构金额。先更新jev-recovery-acceptance，再移除每批固定review、保留定向repair/批后核对；Dispatch失败fresh observe后回PLAN，已执行结果不重复派发；安全细分400/422输入超限。普通Agent/Gate/SDK业务规则及Dispatch无概率否决保持。

最终原生JEV+真实PLAN+HTTP/WS/SDK48行为检查：45业务正确完成、3持续故障正确等待，另有一次自然provider无响应经PLAN恢复；日常重启后入口3/3。历史PLAN15仅14返回、1超时，范围12分支符合；这些不能证明所有材料语义或真实业务已验收。严格问题包含阶段保存/额外限制、无据历史归因；同义改写会增加恢复次数，大页面超限和原生拒选仍开放。保留v1全部失败和被否决的投影实验，不以重跑覆盖。最终1360单元契约/180浏览器/build通过，分别5/4跳过。完成本轮修复与交付活动，不关闭原R6或真实业务整体验收，未归档。

## 2026-10-13 大型页面与 PLAN 阶段续修（本轮执行完成，行为缺口保留）

沿TCON-JEV-02/04/05/06/08/09/10/12，先更新两个现有change，再实施原生结果容量回退、PLAN旧限制输入投影、SDK真实可输入能力及同进度服务故障恢复。最终完整原生63首次尝试：业务57/60、预期行为60/63（另3次持续故障正确等待）；大页12/15对同轮旧6/15，假完成0、缺最终读回0。3条失败为大页下拉无执行空转超时、保存及未保存恢复前参数拒绝。128容量子请求全部HTTP200、身份与原问题完整映射，只计传输恢复。完整失败版本、睡眠异常和补验另存，不换分母。

[最终报告](../docs/validation/2026-10-13-jev-large-page-plan/REPORT.md)：PLAN来源48次对照支持有限投影，额外/阶段限制和回答误绑定压力例未全面解决；两个参数候选失败不采用。v4共704调用记录含12本地故障注入、692外部尝试；203次PLAN中93反馈重规划，仍不顺畅且不证明提速降本。服务故障每次给一次PLAN恢复后同故障等待，语义拒绝近义改写空转仍开放。普通Agent/Gate不变，共享SDK仅改机械能力，Choice无概率否决及结果阈值不变。

最终1396单元契约/182浏览器/build及2产物检查通过，分别5/4跳过；独立审查P2容量部分成功误清故障已红绿修复及复审。日常5173/8000重启后3/3真实模型入口通过。远端Langfuse18/18 JEV input/output逐一对应；1条PLAN上报1500ms超时缺失、容量metadata远端全链未在小页smoke覆盖，作为观测缺口保留。本轮工程/验证活动完成不关闭原R6、PLAN完整语义、真实业务后台验收；未归档。
