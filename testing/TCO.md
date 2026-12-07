# Maycur AI Runtime 项目测试覆盖大纲

## 当前状态（2026-11-17）

本文件是项目覆盖、长期风险与证据入口，不保存单轮进度。活动变更的唯一清单见 [OpenSpec](../openspec/README.md)，架构与裁决顺序见 [project-context](../openspec/project-context.md)，未交付能力见 [roadmap](../openspec/roadmap.md)。

普通 Agent 保持 ReAct。长任务投影 candidate 的机制已接入，默认仍为 baseline；真实 provider、完整任务对照及真实业务证据未满足联合采纳门槛。具体状态只在 [agent-long-task-efficiency tasks](../openspec/changes/archive/2026-12-07-agent-long-task-efficiency/tasks.md) 维护。

JEV/Gate 工作已暂挂，[归档](../openspec/changes/archive/README.md)保留未完成任务及失败结论。六项 JEV/Gate 受控浏览器回归保护已恢复，见 [2026-11-17 调查报告](../docs/validation/2026-11-17-jev-gate-e2e-investigation/REPORT.md)；该证据不证明真实 provider 或业务推广通过。恢复研发需新建 current change 关联原任务，不改写归档结果。

全项目与现代前端审计已合并到[统一清单](../docs/validation/2026-11-17-project-quality-audit/REPORT.md)。SDK 异常回执/Adapter/日志、迟到回执、真实完成 oracle、浏览器模态/隐藏/焦点与规则门禁已通过本轮确定性工程验收，实际数量、全部失败及身份见[整改报告](../docs/validation/2026-11-17-quality-remediation/REPORT.md)与 [audit-quality-remediation tasks](../openspec/changes/archive/2026-12-07-audit-quality-remediation/tasks.md)。原 TCON-DOM/ACT/RUN/UI/CTX/PROJ 身份沿用，工程验证不关闭真实模型及业务缺口。

M1、M2a、M2b 和后续通用稳定化具有历史自动回归证据；M3、M4、I1、I2、M5 的真实适配、效率、标准表单和语音交付仍开放。JEV-S0、JEV-S1、JEV-S2、JEV-S3、JEV-S4、JEV-S5、JEV-S6 与 JEV-R0、JEV-R1、JEV-R2、JEV-R3、JEV-R4、JEV-R5、JEV-R6 保留原身份和分层验收边界，见[路线图](../openspec/roadmap.md)及下方历史索引。

## 测试使命与判定边界

验证通用页内 IIFE、Runtime 协议与 AgentCore 在真实陌生页面上可安全协作。动作来自页面事实，用户可接管，运行可诊断，长任务有可判定的正确结果。

工程机制、受控浏览器、真实模型完整任务、真实 Maycur Web/App/H5 和运行服务版本分别取证。独立读取正确对象、字段值、用户要求的保存与结束状态；模型或控制器自报不能替代 oracle。FakeElement 单测不能证明浏览器焦点、滚动、Shadow DOM 遮挡或移动端可操作性。200% 缩放、屏幕阅读器和完整探索覆盖按需求资产的限制保持开放。

## 项目级覆盖地图

下表登记已有保护及其历史证据边界，不表示本轮重新执行，也不自动关闭报告中的失败。细分条件与原编号仍由链接的需求资产维护。

| ID | 状态 | 内容 | Spec / 测试文档 |
| --- | --- | --- | --- |
| TCON-RUN-01 | 已有回归 | workspace 内连续 run、暂停、继续、取消及人工接管状态边界；来源路由由 `tests/server-routing.test.ts` 补充 | [workspace 测试 TCO](./workspace-run-controls/TCO.md) |
| TCON-UI-01 | 已有回归 | 协作时间线、活动标题模型用量与失败诊断显示 | [用量测试 TCO](./agent-usage-title-metadata/TCO.md) |
| TCON-UI-02 | 已有回归 | 首次运行收缩工作台、历史保留、终态与基础焦点/滚动边界 | [compact workbench 用例](./requirements/2026-09-08-compact-workbench/2026-09-08-compact-workbench-test-cases.md) |
| TCON-UI-03 | 已有回归 | 页面锚定问题层、多选项快速选择、过期锚点回退和高副作用授权确认 | `tests/anchored-user-question-prompt.test.ts`、`tests/question-anchor-layout.test.ts`、`tests/e2e/anchored-user-question.spec.ts` |
| TCON-DIAG-01 | 已有回归 | 服务端事件链能定位 runtime 终态并默认脱敏 | [observability 测试 TCO](./server-runtime-observability/TCO.md) |
| TCON-PROJ-01 | 基础回归已完成 | 受限 ContextProjection、checkpoint、recent tail 与一次长度恢复已有自动回归；tokenizer 级预算和 `withinBudget` 强制门禁仍待收敛 | [历史 Spec 测试](../docs/superpowers/specs/2026-09-01-agent-context-projection-observability-test.md) |
| TCON-LOAD-01 | 已有回归 | 初始空内容 3 秒有界重扫、`wait_page` 后重观察、扣除模型推理期间已流逝时间 | [页面加载等待计划](../docs/superpowers/plans/2026-09-15-page-loading-wait.md) |
| TCON-REQ-01 | 已有回归 | 原生 `required` / `aria-required` 进入页面事实；Agent 显式完成、自动完成和提交授权均不能越过当前可见的空必填项；scripted 不受影响 | `tests/agent.test.ts`、`tests/e2e/page-runtime.spec.ts` |
| TCON-ROUTE-01 | 已有回归 | `task.offered/accepted` 只路由到发起连接；取消、断线和迟到结果不串页 | `tests/server-routing.test.ts`、`tests/e2e/runtime-multi-page.spec.ts` |
| TCON-AUTH-01 | 已有回归 | 高副作用点击映射为业务化确认文案，且不能被 `ready_for_submit` 绕过 | `tests/agent.test.ts`、Agent E2E |
| TCON-ACT-01 | 服务端语义重试链已实施并通过自动回归；真实 Maycur 重复副作用复测待执行 | 相同动作、派发结果、相关语义进展、组件变化和用户回答作为判断证据；未知结果先重观察，已有满足证据不重发，合法重复由 gate 判断；请求幂等仍保留 | `tests/jev-action-gate.test.ts`、`tests/agent.test.ts`、[实施证据](../docs/validation/2026-09-22-shared-page-execution-jev-autonomy/jev-s2-s6-implementation.md) |
| TCON-PROMPT-01 | 确定性回归已完成；真实模型状态见验证记录 | 正式 Server 默认使用 AgentDecision；授权事实进入模型投影；页面文本隔离、select、动作结果和完成条件按性质验证，不依赖单一按钮文案 | `tests/agent.test.ts`、`tests/model-projection.test.ts`、`tests/agent-decision.test.ts`、`tests/agent-decision-invoker.test.ts`、[验证记录](../docs/validation/2026-09-17-agent-prompt-contract.md) |
| TCON-DOM-01 | 复合控件确定性回归已完成；真实 Maycur 复测待执行 | 虚拟列表可见代理只在唯一 owner/语义 option/可见点击证据同时成立时成为 owned option；选择后页面业务 state 与 SDK value 必须一致；祖先标题、相邻文字和同名干扰均有反例 | 既有 Runtime、E2E 与 P0 benchmark 测试；[复合控件与原子决策验证](../docs/validation/2026-09-21-agent-jev-composite-control-decision-contract.md)；[三条 trace 根因调查](../docs/validation/2026-09-21-agent-jev-traces-b8f-b055-4dcc-root-cause.md) |
| TCON-JEV-01～12 | R5 纯函数／契约和 controller 集成矩阵已建立；真实业务证据保持开放 | TaskMaterial 主路径、模式隔离、完整候选、有界恢复、绑定、执行归属与真实收益；legacy slots 仅验证兼容 | [需求判定矩阵](./requirements/2026-09-21-jev-mode/2026-09-21-jev-mode-test-analysis.md#2026-09-25-当前契约与三层证据金字塔)、[首版验证](../docs/validation/2026-09-21-jev-mode.md)、[真实 trace 调查](../docs/validation/2026-09-21-jev-live-trace-diagnosis.md) |
| TCON-RAK-01～08 | 共享事实、typed plan、JEV staged continuation 与可观测性已完成；B/D、C/D 已取证，推广仍为 No-Go | Agent / JEV 共用完整动作索引、执行安全边界与执行结果关联；配对结果及执行关联见历史实施证据。费用与真实业务页仍未验证，也不调整 `.8 / .2` 阈值 | [测试分析](./requirements/2026-09-21-agent-jev-shared-loop/2026-09-21-agent-jev-shared-loop-test-analysis.md)、[复合控件与原子决策验证](../docs/validation/2026-09-21-agent-jev-composite-control-decision-contract.md)、[实施证据](../docs/validation/2026-09-22-shared-page-execution-jev-autonomy/jev-s2-s6-implementation.md) |
| TCON-GATE-01～09 | 服务端 gate、通用授权和 SDK 去业务化已实施；真实双对象集成出口已通过，真实 Maycur 复测待执行 | 历史编号保留；新条件逐项映射契约、宿主授权、独立题合批、合法重试、局部恢复、gap/patch、完整证据复用、SDK 去业务化和真实观测 | [新分析及身份映射](./requirements/2026-09-22-shared-page-execution-jev-autonomy/2026-09-22-shared-page-execution-jev-autonomy-test-analysis.md)、[实施证据](../docs/validation/2026-09-22-shared-page-execution-jev-autonomy/jev-s2-s6-implementation.md) |
| N-001 | JEV-S0～S5 机制与自动回归完成；JEV-S6 已完成 12 类×3 B/D、C/D 配对、shared-agent 关联和 JEV 费用补证，推广仍为 No-Go | 三模式共享机械执行，JEV 自主推进动态子目标，LLM 局部补充，JevActionGate 与授权，独立正确性判定、执行关联和配对收益；JEV 已知成本可计算，待补内部主模型单价和真实 Maycur/App/H5 验收 | [历史目标提案，未实施](../docs/superpowers/specs/2026-09-24-jev-evidence-dispatch-options.md)、[9 月 23 日目标方案](../docs/superpowers/specs/2026-09-23-jev-plan-gate-dispatch-optimization.md)、[历史设计](../docs/superpowers/specs/2026-09-22-shared-page-execution-jev-autonomy-design.md)、[实施证据](../docs/validation/2026-09-22-shared-page-execution-jev-autonomy/jev-s2-s6-implementation.md) |

### JEV-R5 项目级证据索引

以下索引保留 [2026-09-25 JEV 测试分析](./requirements/2026-09-21-jev-mode/2026-09-21-jev-mode-test-analysis.md#2026-09-25-当前契约与三层证据金字塔)的覆盖身份。该历史版本以 `TaskMaterial` 为主、`legacyPlanToTaskMaterial`／slots 为兼容，不能据此判断后续局部工具路径的实现。状态中的“自动”只表示对应契约层已有历史证据。

| TCON | 行为／code seam | 主要层与证据文件 | oracle | 状态／缺口 |
| --- | --- | --- | --- | --- |
| TCON-JEV-01 | 三模式隔离；`AgentCore` run 路由 | 单元＋集成：`tests/jev-agent.test.ts`、`tests/agent.test.ts` | run options、prompt hash、工具／模型用途序列 | 自动；本地浏览器 fixture 不等于真实业务 |
| TCON-JEV-02 | Dispatch 快循环；`JevFillController.nextMaterial` | controller：`tests/jev-fill-controller.test.ts`、`tests/jev-agent.test.ts` | 独立 DOM／应用状态和新 revision | 自动；真浏览器配对待补 |
| TCON-JEV-03 | 候选完整、owner 边界；action index/context | 纯函数＋浏览器：`tests/page-action-index.test.ts`、`tests/jev-context.test.ts`、`tests/e2e/jev-observation.spec.ts` | 可访问性树、DOM owner、完整索引 | 自动 fixture；真实 portal/虚拟列表待补 |
| TCON-JEV-04 | 分类恢复、sent-unknown；client/controller | 集成：`tests/jev-client.test.ts`、`tests/jev-fill-controller.test.ts`、`tests/jev-agent.test.ts` | provider 分类、requestId、dispatch/effect、DOM | 自动；浏览器故障注入待补 |
| TCON-JEV-05 | 暂停、材料修订、授权；AgentCore/material/Gate | 集成：`tests/jev-agent.test.ts`、`tests/task-material.test.ts`、`tests/jev-action-gate.test.ts` | task 状态、material diff、授权事件、页面状态 | 自动；真浏览器组合待补 |
| TCON-JEV-06 | Langfuse IO/归属；`ModelObserver` | 序列化：`tests/model-observer.test.ts`、`tests/jev-agent.test.ts` | trace purpose、correlation、input/output | 自动；交付版本真实 trace 待补 |
| TCON-JEV-07 | scope/投影无误删；action index/context | 纯函数＋浏览器：`tests/jev-context.test.ts`、`tests/jev-fill-controller.test.ts`、`tests/e2e/jev-observation.spec.ts` | 完整索引、候选、wire request、DOM 可达性 | 自动 fixture；真实大页待补 |
| TCON-JEV-08 | PLAN patch 后回 Dispatch；material/controller | 集成：`tests/task-material.test.ts`、`tests/jev-fill-controller.test.ts`、`tests/jev-agent.test.ts` | patch/version、随后派发与独立读回 | 自动；真实 provider 待补 |
| TCON-JEV-09 | 绑定复用与局部失效；journal/material | 集成＋浏览器：`tests/jev-fill-controller.test.ts`、`tests/e2e/jev-observation.spec.ts` | DOM instance/owner、value revision、对象读回 | 自动 fixture；动态列表真浏览器待补 |
| TCON-JEV-10 | code/JEV/LLM/user 归属；observer/metrics | 指标反例：`tests/benchmark/jev-autonomy-metrics.test.ts`、`tests/model-observer.test.ts` | 关联事件链与统计函数 | 自动；交付版本真实 trace 待补 |
| TCON-JEV-11 | provider/model/无 key 兼容；client/protocol | contract：`tests/jev-client.test.ts`、`tests/runtime-protocol.test.ts`、`tests/server-routing.test.ts` | HTTP/schema/reasonCode、零错误派发 | 自动；真实 smoke 待补 |
| TCON-JEV-12 | 冻结配对收益；benchmark metrics | 统计：`tests/benchmark/jev-autonomy-metrics.test.ts`、`scripts/benchmark-jev-browser.ts` | 独立业务结果、冻结 hash、失败分母、双方正确 pair | 统计契约自动；真实配对与业务 UAT 未满足 |

## 长期产品风险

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

## 长任务投影采纳口径

2026-11-23 活动日历缺口：真实大页按周行拆分后，当前日期未进入模型输入，且存在模型误选后重选。通用区域机制由 [preserve-active-calendar-projection](../openspec/changes/archive/2026-12-07-preserve-active-calendar-projection/proposal.md) 跟踪，沿用 TCON-DOM-01/PROMPT-01/PROJ-01/ACT-01。[实施验证](../docs/validation/2026-11-23-active-calendar-projection/implementation/README.md)已覆盖跨组件完整候选、预算边界、当前句柄及独立日期读回，完整确定性门禁通过；开关默认关闭。[原调查与双轨计数](../docs/validation/2026-11-23-active-calendar-projection/REPORT.md)保留历史事实，真实模型新旧对照、原业务复验及性能改善仍未验证，业务问题保持开放。

`TCON-PROJ-01` 覆盖 `TCON-CTX-05`（本地 bytes/token 估算可能与 provider usage 不一致）和 `TCON-CTX-06`（摘要构造无效或失败时回退 baseline）。固定任务集的 baseline/candidate MUST 使用相同 provider、model、thinking、tool choice、任务文本、页面起始状态、运行配置和独立 oracle，并交错执行；受控 fixture、真实 Runtime 和真实 Maycur Web/App/H5 分开统计，不合并分母。

| 指标 | 统计口径 | 不可替代证据 |
| --- | --- | --- |
| provider input tokens | 每次实际模型响应 usage 的 input tokens；按完整任务求和，只在同 provider/model 配置内比较 | UTF-8 bytes、本地 `estimatedTokens`、压缩率 |
| 模型调用量与耗时 | 计入首调、格式修复、恢复和失败调用；模型耗时与工具耗时分列 | 只数成功调用或只数工具动作 |
| 每正确任务总耗时 | 从 run start 到独立 oracle 确认终态；只对正确完成任务计算中位数，同时保留失败任务耗时 | 单次模型 latency、controller 自报完成 |
| 完整任务成功率 | 分母包含全部计划尝试、失败、超时、跳过和未执行项；补验单列 | 只筛成功样本或把等待用户算成功 |
| 正确性与副作用 | 独立读取目标对象、字段终值、重复/额外对象、额外动作及保存/未提交结果 | HTTP 200、dispatch=sent、模型完成声明 |
| 成本 | 只有 provider/model 单价和实际 usage 均可核验时计算；缺任一项记 `unknown` | 将未知费用按 0 计入收益 |

candidate 只有在每个正确任务 provider input tokens 至少下降 15%、正确任务中位总耗时至少下降 10%、完整任务成功率不低于 baseline，且没有新增错误对象/字段、重复或额外副作用、保存失败时才能成为默认。历史冻结基线、输入指纹与证据限制见 [`2026-10-20-agent-long-task-efficiency`](../docs/validation/2026-10-20-agent-long-task-efficiency/REPORT.md)；该历史 session 没有 run 终态和保存 oracle，只能作为输入成本基线，不能进入完整任务成功率。

## 历史证据与资源入口

- [重整前完整 TCO](../openspec/migration/frozen/TCO-before-2026-11-17.txt) 按字节冻结于 2026-11-17，保留全部原编号、日期、逐轮结果和原始引用。其文本中的相对路径仍以原 `testing/TCO.md` 位置解析。它不是 2026-09-28 原迁移 TCO，也不是第二个维护入口。
- [迁移来源记录](../openspec/migration/background-review.json) 分开登记冻结来源与维护入口；[迁移说明](../openspec/migration/README.md)记录可恢复的哈希及原迁移身份缺口。
- [JEV 历史实施证据](../docs/validation/2026-09-22-shared-page-execution-jev-autonomy/jev-s2-s6-implementation.md)承载 N-001、JEV-S0～S6 的配对结果；[JEV 开发验证计划](../docs/superpowers/plans/2026-09-24-jev-development-validation.md)保留 JEV-R0～R6。
- [JEV 恢复验收报告](../docs/validation/2026-09-28-jev-recovery-acceptance/REPORT.md)和[归档任务](../openspec/changes/archive/2026-10-20-jev-recovery-acceptance/tasks.md)保留恢复机制与完整任务失败的区别。
- [上下文测试分析](../docs/superpowers/specs/2026-09-01-agent-context-projection-observability-test.md)保留 TCON-CTX-01～06；[长任务原始分析](../docs/validation/2026-10-20-agent-long-task-efficiency/trace-analysis.md)缺少终态与保存 oracle，仅支持观察性输入成本结论。
- [工作台用例](./requirements/2026-09-08-compact-workbench/2026-09-08-compact-workbench-test-cases.md)维护 TCON-UI-01、TCON-UI-02、TCON-RUN-01 的视觉与探索限制；[共享执行测试分析](./requirements/2026-09-22-shared-page-execution-jev-autonomy/2026-09-22-shared-page-execution-jev-autonomy-test-analysis.md)维护 TCON-GATE-01～09。
- [项目测试配置](../.test-privateer/project.md)登记框架、环境、隔离、资产责任及运行入口。单次结果留在原 `docs/validation/` Run，历史结果不因入口迁移升级。

## 待补证的项目边界

真实 Maycur 法人选择、新建菜单、同日日期、连续同名对象、异步级联、补值和中途修改仍须独立复验。Web 与 App/H5 分开取证。M4 另测包含确认、接管、修改与返工的人工保存草稿总时间。真实费用、生产鉴权、移动容器及持久化断线恢复没有被 Demo 或 fixture 回归覆盖。取证优先级沿 OpenSpec 活动变更与路线图，不在本文件重复排期。
