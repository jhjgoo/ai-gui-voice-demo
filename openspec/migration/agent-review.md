# Agent 域历史文档迁移审阅

本次逐份全文审阅分组清单的 **21/21 份** Agent 历史文档，包括 14 份实施计划和 7 份设计/测试规格；原文全部保留。没有执行产品、真实模型或宿主页测试，没有重写历史结果或创建伪 archive。四份 OpenSpec 表达有效约定；旧实现与约定不一致、历史未验证和未来能力另行标明，不能由 SHALL/MUST 推断已经实现。

背景依据：`CONTEXT.md`、`testing/TCO.md`、`docs/superpowers/CURRENT-BASELINE-2026-09.md`；补充读取 `docs/validation/2026-09-17-agent-prompt-contract.md`。源码按图谱优先查找；图谱行号出现陈旧偏移后按实际文件复核 `src/server/agent.ts`、`src/server/server.ts`、`src/server/model-projection.ts` 与 `src/server/context-projector.ts`。JSON 保存逐份来源、真实去向、取舍、未完项、来源指纹与原有编号，不重编 TCON/CH/R/MP/COLD。

## 合并后的职责

- [Agent 执行](../specs/agent-execution/spec.md)：普通 ReAct、结构化决策、动作读回/进度/批量、上下文与浏览器时间；JEV PLAN 不进入普通 Agent 必经路径。
- [协作界面](../specs/collaboration-interface/spec.md)：快捷选项、独立锚点问答、焦点、授权文案、工作台和人工接管。
- [任务生命周期](../specs/task-lifecycle/spec.md)：工作区/运行隔离、发起页面路由、启动、暂停/恢复/取消与迟到消息。
- [执行观测](../specs/execution-observability/spec.md)：关联记录、实际动作结果、内容通道、真实 usage 与验证结论范围。

## 已裁决冲突与尚未闭合的差异

1. **模式职责**：最新用户要求 SDK 纯观察/执行/读回，agent-core 承担智能；普通 Agent 保持 ReAct，独立 Gate 与 JEV Dispatch 分开。历史 SDK 按提交/删除/付款业务词分类、无条件禁止全部业务动作、固定重复限次，不作为新的通用规范迁入。宿主显式技术事实与动作授权身份仍需保留。JEV 决策细节由 JEV 域负责；主汇总要求将已采纳的 JEV 请求粒度与结果关联观测契约一并承接到 execution-observability。
2. **代码差异**：`src/server/agent.ts` 当前仍存在 `semanticNoProgress count >= 2` 与同失败原因 `failures >= 2` 等停机逻辑；规范保留事实与新边界，差异作为未完成改造，不能宣称已删除。
3. **上下文**：8 月 31 日不保留跨 run 摘要已被 9 月 1 日 checkpoint 修订。新任务不复用旧操作轨迹/handle。当前 bytes/4 估算和 `withinBudget=false` 返回不满足 tokenizer/最终预算强制保证，仍有实现与验证缺口。
4. **问答**：旧工作台内嵌问题被独立锚点问题取代；历史 E2E 不覆盖用户后来报告的宿主弹框焦点抢占，也不能保证所有有限问题已有有效快捷选项。
5. **验证**：9 月 17 日真实模型合成评估每模型每场景仅一次；三个 recovery raw-model 场景仍可能重复，且一个授权用例修改了刺激。不能宣称整体恢复修好、统计稳定或严格全项前后收益。
6. **未来能力**：真实 tokenizer、最终预算处理、摘要失败体验、长任务/弱网/移动/真实宿主 UAT、持久化工作区、Maycur Web/H5 Adapter 和语音不是本次迁移已经交付的能力；沿原资产与项目 TCO 继续跟踪。

## 逐份审阅

### 1. `docs/superpowers/plans/2026-08-31-interaction-fallback-human-handoff.md`

全文已读：674 行。处理：合并有效约定，明确取代历史条款，保留验证缺口。

**去向**：`openspec/specs/agent-execution/spec.md`、`openspec/specs/collaboration-interface/spec.md`、`openspec/specs/task-lifecycle/spec.md`。

**保留**
- SDK 只在有尚未派发的技术证据时对当前原子动作使用一次通用 fallback；不能在 sent 后因效果未知重发。
- status、dispatch、effect 分开解释；派发成功且效果未观察到不能等同业务完成。
- 可信用户交互触发接管和句柄失效；handoff journal 有界合并，避免逐键和密码内容，恢复消息冻结摘要并重新观察。
- 恢复以真实页面事实优先，用户可读活动说明兼容路径和接管情况；原计划的单测/浏览器职责和历史证据保留。

**取代与依据**
- 按同目标/同失败原因固定两次失败即停止的保护策略 → 最新用户明确要求避免重复保护误拦截、由独立 Gate 判断；agent.ts 仍有固定次数停机，记录差异，不视为已替换。
- 任意输入读回不符即可直接再走 fallback → 本计划进一步限定尚未派发证据；sent + not-observed 需新观察，不能隐含第二次写入。

**未完/未知**
- 真实宿主页受控输入框拒绝写入与用户接管恢复仍需复验；不得由历史 fallback 单测推断全控件成功。
- 历史固定限次停机尚在 Agent 源码，需后续改造并对真实需要重复的正常路径验证。

**证据入口**：`docs/superpowers/plans/2026-08-31-interaction-fallback-human-handoff.md`、`src/server/agent.ts`、`tests/user-handoff-journal.test.ts`、`CONTEXT.md`。

### 2. `docs/superpowers/plans/2026-09-01-agent-context-projection-observability.md`

全文已读：372 行。处理：合并有效约定，明确取代历史条款，保留验证缺口。

**去向**：`openspec/specs/agent-execution/spec.md`、`openspec/specs/execution-observability/spec.md`、`openspec/specs/task-lifecycle/spec.md`。

**保留**
- 每轮只投影 checkpoint、近期完整事务、最新页面，历史页面不可执行；新 run 取得工作区事实仍需重新观察。
- checkpoint 含任务/确认/完成/阻碍/待办/下一步等可溯源摘要，摘要 schema 失败不得静默当成有效任务材料。
- context-length 只压缩恢复一次且不重放工具；估算预算与 provider 实测 token 分开。
- 普通 logger 允许列表及内容最小化，模型/工具/连接/终态按真实 ID 关联，历史回归结果保持原范围。

**取代与依据**
- 完整 tokenizer 与 withinBudget 门禁可以按计划完成态理解 → CURRENT-BASELINE 明确未完成；context-projector.ts 当前仍 bytes/4 估算并可返回 withinBudget=false。
- 历史无压缩全链消息或 workspace 完全无摘要的前提 → 9 月 1 日工作区 checkpoint 设计替代早期 8 月 31 日无跨 run 摘要约定。

**未完/未知**
- 真实长任务压缩后输入曲线、usage 缺失时估算误差以及摘要网络/格式失败对用户的影响仍需证据。
- tokenizer 和最终投影仍超预算时的明确处理属于未完成能力，不能声称现有裁剪已经保证供应商接受。

**证据入口**：`docs/superpowers/plans/2026-09-01-agent-context-projection-observability.md`、`src/server/context-projector.ts`、`src/server/context-compactor.ts`、`src/server/context-bound-agent-loop.ts`、`docs/superpowers/CURRENT-BASELINE-2026-09.md`。

### 3. `docs/superpowers/plans/2026-09-01-agent-usage-title-metadata.md`

全文已读：89 行。处理：合并有效约定，明确取代历史条款，保留验证缺口。

**去向**：`openspec/specs/execution-observability/spec.md`。

**保留**
- 模型调用标题展示耗时和真实 input/output tokens；无 usage 时仅显示明确单位的字节信息。
- 失败标题可读且简短，详情保持已有活动结构；不修改非模型活动、Agent prompt 或 Runtime 协议。
- 已有结果/活动承载层扩展展示，不引入第二份成本数据来源。

**取代与依据**
- 把缺失 usage 的字节数折算后标成 tokens → 原设计明确禁止；迁移继续要求真实用量与估算分开。

**未完/未知**
- 不同提供商缺失/部分 usage、失败调用及长标题实际界面展示未在本次重跑。

**证据入口**：`docs/superpowers/plans/2026-09-01-agent-usage-title-metadata.md`、`docs/superpowers/specs/2026-09-01-agent-usage-title-metadata-design.md`、`src/server/model-observer.ts`。

### 4. `docs/superpowers/plans/2026-09-01-browser-temporal-context.md`

全文已读：92 行。处理：合并有效约定，明确取代历史条款，保留验证缺口。

**去向**：`openspec/specs/agent-execution/spec.md`。

**保留**
- PageObservation 可选携带浏览器 localDate 与 timeZone，来自 Date/Intl 的页面执行环境。
- 模型按浏览器时间解释相对日期；缺失事实不能由服务器时区静默补全。
- 旧观察无 temporalContext 仍兼容，SDK 不解析业务日期、不硬编码固定今天。

**取代与依据**
- 以服务端本地时间作为用户页面的默认今天 → 本计划明确 browser temporalContext 是事实来源；未知不伪造。

**未完/未知**
- 跨时区、午夜/DST 切换与观察更新时机的真实页面验证仍需补齐；不宣称已具备业务日历解释器。

**证据入口**：`docs/superpowers/plans/2026-09-01-browser-temporal-context.md`、`src/server/model-projection.ts`、`src/server/agent.ts`。

### 5. `docs/superpowers/plans/2026-09-08-compact-collaboration-workbench.md`

全文已读：198 行。处理：合并有效约定，明确取代历史条款，保留验证缺口。

**去向**：`openspec/specs/collaboration-interface/spec.md`、`openspec/specs/task-lifecycle/spec.md`。

**保留**
- 工作台 launcher/expanded/compact 与 TaskState 独立；每 run 首次 running 可收缩，随后尊重用户展开选择。
- compact 显示最新活动、expanded 保留历史；终态可见不自动重试，候选未答不能被继续绕过。
- 暂停/恢复/取消等待确认时禁重复点击；输入焦点不因重绘丢失，滚动只在原来跟随末尾时跟随。
- 窄屏、键盘、aria-live、reduced-motion 等交互预期保留，任务结束清理交互但保留日志。

**取代与依据**
- 用户问题随工作台内嵌候选区域统一承载 → 9 月 15 日 anchored-user-question 方案改为独立问题层，工作台只显示状态和历史。
- 一个 aside 的早期 DOM 实现细节必须冻结 → 后续实现允许 expanded 与 compact 分容器且只显示一个；有效约定是呈现/状态不互相污染。

**未完/未知**
- 真实宿主焦点、200% 缩放、读屏与移动端视觉可用性仍有未覆盖验证，合成 E2E 不代表全部通过。

**证据入口**：`docs/superpowers/plans/2026-09-08-compact-collaboration-workbench.md`、`docs/superpowers/plans/2026-09-15-anchored-user-question.md`、`tests/collaboration-overlay.test.ts`、`tests/e2e/collaboration.spec.ts`。

### 6. `docs/superpowers/plans/2026-09-09-agent-decision-structured-output-ask-user.md`

全文已读：266 行。处理：合并有效约定，明确取代历史条款，保留验证缺口。

**去向**：`openspec/specs/agent-execution/spec.md`、`openspec/specs/collaboration-interface/spec.md`、`openspec/specs/task-lifecycle/spec.md`。

**保留**
- AgentDecision 线协议简单、领域严格，1 个动作原子、2–12 个动作受批量合法性检查；不让 wrapper reason 混入 SDK 动作载荷。
- 一次格式恢复，不把 parsed=null 或缺动作当任务 ready；不静默 fallback legacy。
- ask_user 绑定 session/questionId，选项/自由输入/跳过/取消按问题能力处理；恢复先观察，脚本 waitForUser 保持原路。
- 模型原始内容捕获有显式配置，用户答复与页面事实分开。

**取代与依据**
- AGENT_STRUCTURED_OUTPUT 或测试注入模型形状决定正式默认 → 9 月 17 日方案及 server.ts 改为 structuredDecisions 默认 true；低层仅显式 opt-in。
- observe 决策作为每步额外模型工具以及早期 finish envelope → 后续 Core 观察闭环、wait_page 和当前领域决策替代；不能冻结旧线格式。
- 所有最终提交一律禁止和问题仅显示工作台内 → 最新独立 Gate/动作授权及 9 月 15 日锚点问答分别取代旧边界。

**未完/未知**
- 真实提供商工具参数、一次 repair 后不改变用户意图及宿主问答恢复需持续验证；旧未勾选任务不能据此推断当前未实现。

**证据入口**：`docs/superpowers/plans/2026-09-09-agent-decision-structured-output-ask-user.md`、`src/server/server.ts`、`src/server/agent.ts`、`src/server/agent-decision-invoker.ts`、`docs/superpowers/plans/2026-09-17-agent-prompt-contract-hardening.md`。

### 7. `docs/superpowers/plans/2026-09-09-page-agent-backed-agent-loop-stability.md`

全文已读：421 行。处理：合并有效约定，明确取代历史条款，保留验证缺口。

**去向**：`openspec/specs/agent-execution/spec.md`、`openspec/specs/execution-observability/spec.md`。

**保留**
- Core 在 initial/resume/stale 观察，执行结果已有新 observation 时不追加同义 observe。
- 任务基线、近期完整事务、步骤 evaluation/memory/nextGoal 与页面变化共同支持 ReAct；新任务不继承旧动作轨迹。
- 页面变化与字段业务进展分开；批量每项反馈完整入 journal。
- 一次格式恢复、有限可读反思，不能用模型自述成功替代字段读回。

**取代与依据**
- 同一动作重复、两次无进展、固定最多调用数等作为全局硬停门槛 → 最新用户将疑似重复交给独立 Gate，要求保障正常重复业务；源码仍有旧 count>=2，迁移标为未闭合差异。
- 删除所有 legacy seam 和使用 finish(success) 的旧步骤 → 9 月 17 日保留显式低层 legacy 测试 seam；当前 AgentDecision 终态协议为准。
- 单字段 smoke 的生成次数和输入字节目标当作通用效率保证 → 原证据只覆盖所测场景，不能外推真实长任务或多控件。

**未完/未知**
- 历史 real-model 单字段 smoke 不能证明长任务稳定；恢复重复和不同字段同名点击仍需反例与正常邻近案例。

**证据入口**：`docs/superpowers/plans/2026-09-09-page-agent-backed-agent-loop-stability.md`、`src/server/agent.ts`、`src/server/workspace-journal.ts`、`src/server/model-projection.ts`、`tests/e2e/agent-decision-stability.spec.ts`。

### 8. `docs/superpowers/plans/2026-09-10-agent-decision-schema-and-composite-control-stability.md`

全文已读：616 行。处理：合并有效约定，明确取代历史条款，保留验证缺口。

**去向**：`openspec/specs/agent-execution/spec.md`、`openspec/specs/execution-observability/spec.md`。

**保留**
- wire schema 固定字段、additionalProperties=false、简单类型/枚举与哨兵值，领域校验动作数量和约束；不做 JSON repair/coercion。
- invoker 区分 missing-call/invalid-json/wire/domain，读取实际工具参数反馈一次；无效 JSON 无法证明保留原意，恢复必须重校验。
- control/optionFor 由当前观察的通用证据给出，标签与变化值分离；批量仅稳定前缀，动态依赖延后。
- generation 使用稳定调用身份避免 catch 重复记录；有界 flush 区分未送达和迟到回调。

**取代与依据**
- 两次语义无进展一律停机及所有 succeeded 都算派发 → 最新 Gate 约定替代业务硬停；9 月 17 日及结果协议明确 succeeded/not-sent/already-satisfied 合法。
- 合成 composite owner 用例全绿可直接证明真实 Maycur → 原记录已发现 vacuous positive oracle 并修正；真实页面仍必须单独取证。

**未完/未知**
- 异步挂载/替换元素/归属未知的真实页面仍需验证；有限反馈体积和 flush 截止的单测不是远端观测完整性证明。

**证据入口**：`docs/superpowers/plans/2026-09-10-agent-decision-schema-and-composite-control-stability.md`、`src/server/agent-decision-invoker.ts`、`src/server/model-observer.ts`、`src/server/model-projection.ts`、`tests/agent-decision-invoker.test.ts`、`tests/model-observer.test.ts`。

### 9. `docs/superpowers/plans/2026-09-10-runtime-task-origin-routing.md`

全文已读：151 行。处理：合并有效约定，明确取代历史条款，保留验证缺口。

**去向**：`openspec/specs/task-lifecycle/spec.md`、`openspec/specs/execution-observability/spec.md`。

**保留**
- run.start 以服务端发起 socket 为 owner，offer/accepted/result 归属校验，不回退任意空闲 Runtime。
- 多连接并行、暂停/取消/断线相互隔离，新 run 不被旧回调清理；故障不自动重放任务。
- offer/首次状态分别有启动阶段截止，完成后清理；不能把模型慢算成启动失败。
- 保留 MP-01～MP-10、COLD-01/COLD-02 原用例刺激与页面/消息双 oracle，以及两种混合模式方向。

**取代与依据**
- code 1006 可直接解释为服务重启 → 原计划明确日志不足，根因未知；保留不可归因而非迁移错误因果。
- 历史 ws/E2E 次数等价于全并发矩阵通过 → 原记录有已跑与待补范围，不能提升证据等级。

**未完/未知**
- 真实弱网/首启 UAT、全部暂停/取消浏览器交错及远端 trace 关联完整性仍未由迁移验证。

**证据入口**：`docs/superpowers/plans/2026-09-10-runtime-task-origin-routing.md`、`src/server/server.ts`、`docs/superpowers/CURRENT-BASELINE-2026-09.md`、`testing/TCO.md`。

**原编号**：`COLD-01`, `COLD-02`, `MP-01`, `MP-02`, `MP-03`, `MP-04`, `MP-05`, `MP-06`, `MP-07`, `MP-08`, `MP-09`, `MP-10`, `TCON-DIAG-01`, `TCON-RUN-01`。

### 10. `docs/superpowers/plans/2026-09-11-date-range-gridcell-owner-fix.md`

全文已读：362 行。处理：合并有效约定，明确取代历史条款，保留验证缺口。

**去向**：`openspec/specs/agent-execution/spec.md`、`openspec/specs/execution-observability/spec.md`。

**保留**
- 相同日历、相同日期文本但不同日期字段 owner 的操作应区分；role/name 本身不是逻辑目标身份。
- owner 依赖通用语义/关联/唯一性证据，不能用日期控件私有 class 或业务字段词定向识别；未知保持未知。
- 归属应在异步浮层稳定后捕获，控件替换后不复用旧 owner；复合字段进展用对应字段值判断。
- 保留真实 trace 与同步 fixture 漏检、异步 fixture 修正的证据链，测试必须能区别不同 owner 的合法连续点击。

**取代与依据**
- 同 owner 固定两次/第三次点击门禁为全局产品规则 → 最新独立 Gate 及避免误拦截约定优先；保留 owner 事实，不迁移旧次数政策。
- 同步 fixture 通过可以结束归属问题验收 → 原计划记录真实异步宿主页击穿，需异步与真实页面证据。

**未完/未知**
- 修订后的 synthetic owner 正例不能证明真实 Maycur 日期区间已通过；保留现场复验缺口。
- SDK 归属解析的实现细节由 SDK 域负责，本域只迁移 Agent 消费事实与验证要求。

**证据入口**：`docs/superpowers/plans/2026-09-11-date-range-gridcell-owner-fix.md`、`src/server/model-projection.ts`、`src/server/agent.ts`、`docs/superpowers/plans/2026-09-10-agent-decision-schema-and-composite-control-stability.md`。

### 11. `docs/superpowers/plans/2026-09-15-action-authorization-user-copy.md`

全文已读：376 行。处理：合并有效约定，明确取代历史条款，保留验证缺口。

**去向**：`openspec/specs/collaboration-interface/spec.md`。

**保留**
- 授权问题描述实际动作/目标而非内部 click/pressKey；stable authorize/cancel ID 与展示文案分离。
- action_authorization 不给多余 skip，也不把自由文本当授权；推荐不代替用户批准。
- 普通补充问题保持独立能力，不因授权文案变更统一禁用自由输入。

**取代与依据**
- 对所有高副作用动作都使用暂不提交/确认提交 → 当前 agent.ts 使用确认执行等通用实际动作语义；不是每次授权都在提交。
- 旧 UserQuestionPrompt 工作台内展示 → 9 月 15 日 anchored-user-question 改为独立层；当前问题组件契约优先。
- SDK 按提交/删除/付款业务词决定授权 → 用户后续明确 SDK 纯观察执行，业务风险交给独立 Gate；历史触发词不能迁成通用 SDK 能力。

**未完/未知**
- 真实宿主授权弹层的焦点、快捷选项和授权与当前动作一致性尚需回归；迁移没有触发真实授权。

**证据入口**：`docs/superpowers/plans/2026-09-15-action-authorization-user-copy.md`、`src/server/agent.ts`、`docs/superpowers/plans/2026-09-15-anchored-user-question.md`、`tests/e2e/anchored-user-question.spec.ts`。

### 12. `docs/superpowers/plans/2026-09-15-anchored-user-question.md`

全文已读：1449 行。处理：合并有效约定，明确取代历史条款，保留验证缺口。

**去向**：`openspec/specs/collaboration-interface/spec.md`、`openspec/specs/task-lifecycle/spec.md`。

**保留**
- 问题从工作台独立，目标可选且失效时视口 fallback；文本安全插入，高亮和布局生命周期与当前问题绑定。
- 有效锚点跟随滚动/resize/布局变化，避开工作台并适配窄屏；不因重新渲染夺走输入焦点。
- 快捷选项可推荐一个，更多选项展开，开放问题允许自由输入；推荐不隐含作答，已有用户值不能被案例覆写。
- 回答只发一次；恢复/新问题/终态/runtime 销毁清理监听与异步任务，工作台保留活动不残留旧问题。

**取代与依据**
- 工作台成为问题的唯一显示位置 → 本计划明确替代该旧 UI 结构。
- 示例里的具体发票/最近 3 笔等可用作运行时默认内容 → 这些是演示/测试数据，用户后续明确禁止业务 case 硬编码；不作为生产事实。
- 锚点问题已实现就代表宿主模态框可输入 → 用户后续真实反馈焦点被占用；历史局部 E2E 的结论不能覆盖宿主 focus trap。

**未完/未知**
- 焦点被宿主弹框抢走和有限问题缺快捷选项是已报告待复验证据缺口，不能在本次迁移声称解决。
- 触屏/读屏/200% 缩放与过期锚点异步回调需要实际覆盖，保留既有测试入口。

**证据入口**：`docs/superpowers/plans/2026-09-15-anchored-user-question.md`、`tests/anchored-user-question-prompt.test.ts`、`tests/question-anchor-layout.test.ts`、`tests/e2e/anchored-user-question.spec.ts`。

### 13. `docs/superpowers/plans/2026-09-15-page-loading-wait.md`

全文已读：63 行。处理：合并有效约定，明确取代历史条款，保留验证缺口。

**去向**：`openspec/specs/agent-execution/spec.md`。

**保留**
- 初始空页面使用有界重扫，Agent 可显式 wait_page 后获取新观察；不是无限 network idle。
- 等待扣除推理已流逝时间，避免额外叠加；页面未加载不能直接解释为完成。
- SDK 提供加载/观察事实，不识别业务字段和专有页面。

**取代与依据**
- 一次等待的 3 秒/100ms/1 秒实现参数可外推任务累计等待安全预算 → 原计划未实现独立累计等待上限；数值保留历史实现证据，不虚构新全局硬停。

**未完/未知**
- 真实 Maycur 初始加载、慢响应及连续等待后的任务正确性仍待现场验证；累计等待治理为未完成项。

**证据入口**：`docs/superpowers/plans/2026-09-15-page-loading-wait.md`、`src/server/agent.ts`、`docs/superpowers/CURRENT-BASELINE-2026-09.md`。

### 14. `docs/superpowers/plans/2026-09-17-agent-prompt-contract-hardening.md`

全文已读：598 行。处理：合并有效约定，明确取代历史条款，保留验证缺口。

**去向**：`openspec/specs/agent-execution/spec.md`、`openspec/specs/collaboration-interface/spec.md`、`openspec/specs/execution-observability/spec.md`。

**保留**
- 页面文本不可信，不能升级为系统指令/授权；用户原值、浏览器时间和当前观察优先。
- 正式 server structured 默认开启、低层显式配置，测试验证实际绑定 schema 与描述哨兵值。
- select 使用当前契约要求的可用 choices 文本；不把底层 value 和可见 text 混用。
- status/dispatch/effect 明确、already-satisfied 不重写、未知结果不能等同完成；授权与具体动作关联。
- 测试同时覆盖攻击与正常邻近页面、解析与性质判定；原验证统计与缺口保留。

**取代与依据**
- Prompt 契约通过意味着重复恢复已经修复 → 验证记录 recovery raw-model 仍可能重复，后来移为观测项；独立 Gate 后必须重新验证正常重复与误拦截。
- 所有高副作用词由 Runtime 自行推导且永远用户手动 → 最新用户要求通用 SDK + 独立可开关 Gate，授权后具体动作执行边界由该新约定维护。
- 基线与 after 所有用例严格配对 → 验证记录明确一个授权用例修改了任务措辞，不能计算严格前后差值。

**未完/未知**
- 每模型每场景 5 次、thinking enabled、真实长任务和宿主页未完成；两模型各一次合成结果不能声称生产稳定。

**证据入口**：`docs/superpowers/plans/2026-09-17-agent-prompt-contract-hardening.md`、`docs/validation/2026-09-17-agent-prompt-contract.md`、`src/server/server.ts`、`src/server/agent.ts`、`src/server/model-projection.ts`。

**原编号**：`R-PROMPT-01`, `TCON-PROMPT-01`。

### 15. `docs/superpowers/specs/2026-08-31-interaction-fallback-human-handoff-design.md`

全文已读：175 行。处理：合并有效约定，明确取代历史条款，保留验证缺口。

**去向**：`openspec/specs/agent-execution/spec.md`、`openspec/specs/collaboration-interface/spec.md`、`openspec/specs/task-lifecycle/spec.md`。

**保留**
- 技术 fallback 与人类接管是两条通用路径：前者必须有尚未派发证据，后者明确暂停与恢复。
- 记录动作 dispatch/effect，sent 效果未知不能自动重发；执行验证属于真实 DOM 读回。
- 人工接管日志有界且摘要化、一次接管提示、恢复使旧句柄失效并观察当前页面；不引入框架类名或业务选择器。

**取代与依据**
- input 读回不符即可再次派发 → 同日详细实施计划进一步收紧为仅尚未派发的技术失败；已 sent 未确认需再观察。
- 固定两次失败强制等待用户作为永远有效业务边界 → 最新用户要求 Gate 判断风险/重复，旧阈值不能直接迁移。

**未完/未知**
- 固定失败计数仍在源码，最新 Gate 边界的迁移尚未实现；真实接管/受控输入恢复待验证。

**证据入口**：`docs/superpowers/specs/2026-08-31-interaction-fallback-human-handoff-design.md`、`docs/superpowers/plans/2026-08-31-interaction-fallback-human-handoff.md`、`src/server/agent.ts`。

### 16. `docs/superpowers/specs/2026-08-31-workspace-session-and-run-controls-design.md`

全文已读：125 行。处理：合并有效约定，明确取代历史条款，保留验证缺口。

**去向**：`openspec/specs/task-lifecycle/spec.md`、`openspec/specs/agent-execution/spec.md`、`openspec/specs/collaboration-interface/spec.md`。

**保留**
- workspace 生命周期与单次 run 分离；同工作区活动任务互斥，refresh/destroy 后不保留旧 handle。
- 策略缓存只能保存经实际派发验证的通用技术策略，不带旧 handle/selector/任务值，重新观察后使用，失败使策略失效。
- pause 等当前原子读回、resume 先观察、cancel 不回滚；迟到消息不恢复，主控件反映服务端状态。
- already-satisfied 为合法未派发成功，与执行计数和失败重试区分。

**取代与依据**
- 第 3.1 节无跨 run 上下文摘要 → 9 月 1 日 context projection 明确引入工作区 checkpoint；新 run 仍不沿用旧动作轨迹或旧句柄。
- 旧 Generic resume observe-only 解释为普通 Agent 不能继续决策 → 后续 handoff/structured ask_user 恢复契约支持新观察后继续；SDK 自身仍不得自动业务填值。

**未完/未知**
- 内存工作区不提供重启恢复、跨设备/账户持久化；语音/H5 后续阶段不能当成已实现。
- 技术策略缓存由 SDK 域追踪实现状态，本域迁移其跨 run 使用限制而非声称缓存覆盖所有控件。

**证据入口**：`docs/superpowers/specs/2026-08-31-workspace-session-and-run-controls-design.md`、`docs/superpowers/specs/2026-09-01-agent-context-projection-observability-design.md`、`CONTEXT.md`、`docs/superpowers/CURRENT-BASELINE-2026-09.md`。

### 17. `docs/superpowers/specs/2026-09-01-agent-context-projection-observability-design.md`

全文已读：188 行。处理：合并有效约定，明确取代历史条款，保留验证缺口。

**去向**：`openspec/specs/agent-execution/spec.md`、`openspec/specs/execution-observability/spec.md`、`openspec/specs/task-lifecycle/spec.md`。

**保留**
- workspace journal 事务保持 call/result/reobserve 完整，最新 observation 唯一可执行真相。
- checkpoint 为可验证任务事实的结构化摘要，旧内容不可覆盖新观察；分模型能力预算和预留量。
- 长度错误只 compact-and-retry 一次，不重放工具，失败给出明确 CONTEXT_EXHAUSTED。
- 生命周期日志内容允许列表和真实关联 ID；完整模型内容走独立受配置控制的观测通道。

**取代与依据**
- 有界估算投影等同 tokenizer 精确预算 → CURRENT-BASELINE 与 context-projector.ts 均显示估算和 withinBudget 强制边界仍有缺口。
- 历史清空跨 run 全部上下文 → 该设计引入 checkpoint，但不允许旧执行句柄越 run。

**未完/未知**
- 真实长表单 token 曲线、摘要失败用户体验、usage 缺失估算精度和真实内容脱敏复核尚待覆盖。

**证据入口**：`docs/superpowers/specs/2026-09-01-agent-context-projection-observability-design.md`、`src/server/context-projector.ts`、`src/server/context-compactor.ts`、`src/server/workspace-journal.ts`、`docs/superpowers/specs/2026-09-01-agent-context-projection-observability-test.md`。

### 18. `docs/superpowers/specs/2026-09-01-agent-context-projection-observability-test.md`

全文已读：140 行。处理：合并有效约定，明确取代历史条款，保留验证缺口。

**去向**：`openspec/specs/agent-execution/spec.md`、`openspec/specs/execution-observability/spec.md`。

**保留**
- 保留 TCON-CTX-01～04 的投影/完整事务/一次溢出恢复/跨 run 新观察、TCON-OBS-01 与 TCON-SEC-01 原定义及层级。
- TCON-CTX-05/06 是估算误差与 summarizer 失败的候选，不升级为已实现已执行。
- 保留 R-CTX/OBS/SEC 风险来源、CH-CTX-01/02、CH-OBS-01、CH-SEC-01 的真实任务、关联日志与内容最小化取证。
- 历史单测/E2E 总量只说明当时版本，真实页面 token 曲线和泄露检查独立待验。

**取代与依据**
- 文末旧下一步仍称建立基础 journal/projector → 文首已有基础回归及 CURRENT-BASELINE 已说明实现存在；保留为历史安排，不迁移为当前尚未开始任务。
- checkpoint 不含内容的要求被扩大成所有模型观测一律不准含输入输出 → 该测试定义限制普通日志/checkpoint 敏感页面内容，模型显式内容观测另有配置和范围。

**未完/未知**
- 原候选 TCON-CTX-05/06 与 CH 真实执行证据仍欠缺；不创建新编号或伪造新执行报告。

**证据入口**：`docs/superpowers/specs/2026-09-01-agent-context-projection-observability-test.md`、`testing/TCO.md`、`docs/superpowers/CURRENT-BASELINE-2026-09.md`、`tests/context-projector.test.ts`、`tests/context-bound-agent-loop.test.ts`。

**原编号**：`CH-CTX-01`, `CH-CTX-02`, `CH-OBS-01`, `CH-SEC-01`, `R-CTX-01`, `R-CTX-02`, `R-CTX-03`, `R-CTX-04`, `R-CTX-05`, `R-CTX-06`, `R-OBS-01`, `R-SEC-01`, `TCON-CTX-01`, `TCON-CTX-02`, `TCON-CTX-03`, `TCON-CTX-04`, `TCON-CTX-05`, `TCON-CTX-06`, `TCON-OBS-01`, `TCON-SEC-01`。

### 19. `docs/superpowers/specs/2026-09-01-agent-usage-title-metadata-design.md`

全文已读：21 行。处理：合并有效约定，明确取代历史条款，保留验证缺口。

**去向**：`openspec/specs/execution-observability/spec.md`。

**保留**
- 模型标题给出可读耗时和真实 token 用量，无 usage 回退字节并标单位。
- 失败以简短标题呈现，不改任务行为、prompt、Runtime 协议或非模型活动。

**取代与依据**
- 固定标题排版字符串作为必须逐字不变的协议 → 有效约定是可读准确的单位/失败语义，展示文字不等于协议字段。

**未完/未知**
- 跨提供商缺失 usage、失败消息和兼容活动的真实展示仍需现场确认。

**证据入口**：`docs/superpowers/specs/2026-09-01-agent-usage-title-metadata-design.md`、`docs/superpowers/plans/2026-09-01-agent-usage-title-metadata.md`、`src/server/model-observer.ts`。

### 20. `docs/superpowers/specs/2026-09-09-agent-tool-call-efficiency-accuracy-design.md`

全文已读：411 行。处理：合并有效约定，明确取代历史条款，保留验证缺口。

**去向**：`openspec/specs/agent-execution/spec.md`、`openspec/specs/collaboration-interface/spec.md`、`openspec/specs/execution-observability/spec.md`。

**保留**
- ReAct 周期由 Core 管理 current observation、AgentState 和近期完整事务，执行结果带观察避免冗余读取。
- 稳定 schema + 领域校验 + 一次格式恢复，不因结构错误自动切 legacy。
- 语义目标身份、field owner 与值进展优于 DOM revision/角色文本；批量结果完整，不跨动态页面执行旧目标。
- 用户问题属于当前会话且回答后重新观察；执行结果和读回支撑完成判断。

**取代与依据**
- 固定最大步数/两次重复无进展硬停和遍历所有同名元素的规则作为通用智能 → 最新用户强调减少误拦截并用 Gate 决策，保留事实/读回，不迁移旧阈值政策。
- 早期结构化决策类型和彻底移除 legacy 的实施顺序 → 9 月 10 日 schema 契约及 9 月 17 日正式默认/显式测试 seam 细化取代。
- 局部输入字节/调用数量收益直接作为真实用户效率达标 → 应按相同业务任务成功率、页面读回与完整耗时配对验证，原数据保留局部范围。

**未完/未知**
- 真实长任务、复合控件异步归属、修复后模型反复请求动作和 end-to-end 成功率仍未证明。

**证据入口**：`docs/superpowers/specs/2026-09-09-agent-tool-call-efficiency-accuracy-design.md`、`docs/superpowers/plans/2026-09-10-agent-decision-schema-and-composite-control-stability.md`、`docs/superpowers/plans/2026-09-17-agent-prompt-contract-hardening.md`、`src/server/agent.ts`。

### 21. `docs/superpowers/specs/2026-09-17-agent-prompt-contract-hardening-design.md`

全文已读：153 行。处理：合并有效约定，明确取代历史条款，保留验证缺口。

**去向**：`openspec/specs/agent-execution/spec.md`、`openspec/specs/collaboration-interface/spec.md`、`openspec/specs/execution-observability/spec.md`。

**保留**
- 页面注入内容仅数据，正常页面信息仍可使用，用户精确值保留，当前观察和浏览器日期有明确来源。
- 实际模型绑定 schema 的 description/哨兵值与 wire/domain 校验一致，server 默认 structured 而不受隐式环境开关影响。
- select 的可见文本契约、status/dispatch/effect 和已满足结果明确；授权来自具体问题答复而非页面文字。
- 保留攻击/正常邻近/解析/动作语义各评测族与逐模型证据边界，不以单测成功替代真实效果。

**取代与依据**
- 以 Runtime 确定性重复保护作为永久验收门禁 → 后续用户要求独立 Gate 并减少误拦截，必须重验而非把旧硬停当成最新正确预期。
- requiresAuthorization 的业务词启发式可作为通用 SDK 智能 → 用户最新 SDK 纯观察执行边界优先；已有技术/宿主显式事实可投影，业务判断交给独立 Gate。
- 单次 after 的最终解析全过证明稳定性 → 验证记录明确样本每场景一次、三个 recovery 仍重复、一例授权措辞修改及未做 thinking/长任务。

**未完/未知**
- 5 次重复评估、thinking enabled、真实 Maycur/H5 与長任务仍是未验证；无本次执行结果。

**证据入口**：`docs/superpowers/specs/2026-09-17-agent-prompt-contract-hardening-design.md`、`docs/validation/2026-09-17-agent-prompt-contract.md`、`src/server/server.ts`、`src/server/model-projection.ts`、`src/server/agent.ts`。

## 跨域观测交接

按主汇总交接，`execution-observability` 同时承接 9 月 23 日 PLAN/Gate/Dispatch 优化规格第 6 节与 9 月 28 日参数业务价值规格的“请求—结果可追溯”条款：实际 HTTP 请求（包括重试）各一条 generation，生命周期事件不拆调用；明确 PLAN/patch/状态/动作/Gate 的用途，`candidate_feasible` 不是 Gate；未调用 provider 只记原因事件；受控 input/output 与 selected/accepted/dispatched/readback 关联。两个源文档的全文 review 归属 JEV 域，本域仅核对并接收这些观测条款，不计入 Agent 21 份全文统计。

## 本次验证界限

仅检查来源覆盖、JSON 可解析、去向文件存在、规格的 Purpose/Requirement/Scenario 结构、文档链接与空白格式。未重跑源文档中的测试命令，未读取新的远端 trace，未变更旧 docs、src 或 tests。源文档中的通过数字、trace ID、测试环境与未执行项原样留在历史文件；新的有效规范并不替代这些证据。本迁移可供主汇总和后续差异实施使用，不能作为产品通过验收的证明。
