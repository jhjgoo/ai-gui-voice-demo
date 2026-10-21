# JEV 恢复链修复与有效验收实施计划

> **For agentic workers:** Use `superpowers:executing-plans` to implement this plan task-by-task; use `superpowers:test-driven-development` for changed behavior and `superpowers:verification-before-completion` for completion claims. Steps use checkbox (`- [ ]`) syntax. 2026-09-28 已执行机制修复、真实 PLAN 评测及浏览器配对调查；任务级验收未通过，详细证据见下文。

**Goal:** 修复自然语言填单、多轮补充与估值中的 PLAN/恢复缺陷，使 JEV 能持续推进；以独立页面结果、真实 provider 和完整恢复轨迹验证效果。

**Architecture:** 复用现有 AgentCore、TaskMaterial、JevFillController、PageActionIndex、SDK、benchmark 和 ModelObserver。PLAN 负责理解/备值/修材料，Dispatch 根据实时页面选择动作并读回推进；SDK 观察执行，Gate 独立。修复现有状态所有权和恢复分支，不重建执行引擎。

**Tech Stack:** TypeScript、Zod、LangChain、Vitest、Playwright、现有 Typesafe/Bocha adapter、Langfuse；不新增依赖。

**Spec:** [9 月 24 日有效目标设计](../specs/2026-09-24-jev-evidence-dispatch-options.md)、[运行根因](../../validation/2026-09-28-jev-plan-resume-root-cause.md)、[开发与漏测复盘](../../validation/2026-09-28-jev-development-test-escape-analysis.md)。本文细化其修复与验收，不替代既定职责边界。

## Global Constraints

- 沿用 M 系列、JEV-S0～S6、JEV-R0～R6 和 TCON-JEV-01～12，不重新编号。本文“任务”仅为本文件执行顺序，映射到已有 R 工作包。
- 普通 Agent 保持原 ReAct agent、prompt 和控制流；脚本模式不进入 JEV PLAN/Dispatch。共享错误处理修改必须证明模式隔离。
- Gate 保持独立开关与现有授权契约，本轮不重做 Gate，也不将 Dispatch 低置信等同于 Gate 风控。
- 禁止按票据、法人、金额、按钮名称、站点、trace ID 写运行分支；具体样例只进入测试。
- 不降低 confidence 阈值、不扩大固定规划次数、不通过普通 ReAct 隐式完成任务掩盖修复失败。
- 正常用户补充不是失败重试；展示消息、DOM revision、revision-only patch 不自动构成新的语义事实或恢复进展。
- 保留输入校验、句柄有效性、请求幂等、授权边界和未知执行效果对账。不得为畅通而跳过这些机械约束。
- 保留脏工作区；本轮不自动提交、不重置文件。全部 shell 命令以 `rtk` 开头。
- 范围包含已有失败的修复、回归与验收设计；不重新比较 A/B/C，不新做平台，不因缺业务 UAT 而跳过本地可复现缺陷。

## Review Focus

- 同一回答通过不同入口/消息包装进入，不能重复计事实或重复 PLAN（任务 1）。
- schema 合法但引用非法，必须保留错误详情并修材料，不能先点击页面（任务 2）。
- patch 改了 revision 却仍有同一缺口，不能算有效修复（任务 3）。
- 顶层目标被弹框遮挡，必须理解当前表面与目标关系，不能只剩无语境的保存/取消（任务 4）。
- 测试未触发目标故障、零 JEV 采纳或依赖 ReAct，不能被“最终完成”掩盖（任务 5、6）。

## 2026-09-28 执行状态

机制修复及回归已落地；真实模型任务验收 **未通过**，不得将本计划或 JEV-R6 标记完成。见[本轮执行报告](../../validation/2026-09-28-jev-recovery-acceptance/REPORT.md)。

- 已修复：用户回答统一 PLAN patch、取消/过期/重复回答、typed PLAN 校验及一次纠错、相关材料无进展识别、全局 gap 覆盖转移、低置信重观察与独立问题优先、观测去敏与具体错误。
- 测试：974 项单元/集成通过，5 跳过；构建通过；145 项浏览器回归通过，4 跳过。回归不等于真实模型任务通过。
- PLAN：完成多版真实请求与留出任务；candidate8 仍有格式及语义失败，只是本地实验版本。结构合法不代表语义通过。
- 真实任务：candidate6 的 45 对特性调查未达到任务完成标准；candidate8 五字段复测 5/6；新增对象与菜单等定向复测仍受阻。原定 8 类完整验收矩阵没有全部建成/通过，业务 R6 未执行。

## 当前证据与出口

9 月 28 日的 264 项定向测试全绿，但生产函数回放仍复现缺陷。因此先修改错误的测试预期并添加跨模块反例，再改运行逻辑。历史成绩保留，不作为本版通过证据。

修复完成分三种结论，不混用：

| 结论 | 必须取得的证据 |
| --- | --- |
| 机制修复完成 | 本次反例先红后绿；完整 AgentCore 恢复与 SDK 集成通过；模式隔离通过 |
| 本地完整任务可验收 | 本地真实组件 + 实际 PLAN/JEV provider 从自然语言起跑，完整任务独立读回通过 |
| 可推广且提速降本 | 授权业务环境独立验收、同配置 Agent/JEV 配对、成本可计算，达到原 R6 门槛 |

缺少业务环境只阻塞第三项；不得以本地通过声称第三项完成。

## 恢复行为契约

```mermaid
flowchart LR
 U[任务或用户补充] --> P[PLAN 初始备值或局部修订]
 P -->|结构与语义校验通过| D[Dispatch 当前目标与页面]
 P -->|材料无效| R[带具体错误修材料]
 R --> P
 D -->|动作可采用| X[SDK 执行与读回]
 X --> D
 D -->|观察不足或低置信| O[补充相关观察并对齐表面]
 O -->|证据变化| D
 D -->|缺内容| P
 O -->|仍无解且无独立目标可推进| W[保留进度并等待用户]
 R -->|同一错误未解除| W
 D -->|目标读回满足| N[下一目标或完成]
```

此图只表达 JEV 模式恢复，不把 Gate 放进 Dispatch 内部。

| 输入或故障 | 唯一处理方向 | 终止/恢复边界 |
| --- | --- | --- |
| 初始 PLAN 结构或引用关系无效 | 将原响应、字段路径、缺失引用交同一 PLAN 定向修复 | 首次失败允许一次自动修复；同事实、同错误再次失败则保留任务、说明原因并等待，不能页面 ReAct |
| 已有材料缺值/意图，用户回答或修改 | 同一 PLAN 生成最小 TaskPatch；已解析的结构化选项可机械引用已有值 | baseVersion 不符则不应用；保留最新用户输入重新基于当前材料处理 |
| 同一 patch 未解除阻塞 | 返回未解决的具体阻塞，不计有效进展 | 不原样重发；若已有可回答的用户事实缺口则询问，其他独立目标可继续，否则等待 |
| Dispatch 合法响应但低置信 | 先补当前表面/对象关系或未覆盖区域的证据；保持既有采用标准 | 同一证据请求不重复；证据仍不足且无其他目标可推进时等待，不标协议损坏 |
| provider 缺答/非法 ID/错误分布 | 协议诊断并按已有有界重建/重试契约处理 | 持续失败明确等待；不选首项、不调用 PLAN 修网络 |
| provider 配置/服务/限流 | 保留既有技术分类、退避和取消能力 | 自动重试结束仍失败则等待；明确重试或重新发起 Agent 任务，不后台来回切换 |
| 动作已发、结果未知 | SDK 重新观察和对账 | 效果成立不重放；不能靠切模式绕过未知结果 |

“等待”使用现有 waiting_user/继续/取消能力，不新增交互框架。只有不可恢复的运行内部错误才进入 failed，并保留异常类别。用户主动选择 Agent 属于明确的新执行选择，不计 JEV 自主；未知动作先对账。

## 文件范围

| 文件 | 本轮修改职责 |
| --- | --- |
| `src/server/agent.ts` | 原始任务/用户回答入口、JEV 专用恢复路由、等待与模式隔离 |
| `src/server/task-material.ts` | 结构化选项补丁、语义校验错误、patch 的实际进展 |
| `src/server/jev-fill-controller.ts` | 材料状态唯一更新入口、错误分类、同证据去重、观察恢复、目标/表面对齐 |
| `src/server/jev-context.ts`、`page-action-index.ts` | 仅在现有事实不足时补充通用 owner、surface、遮挡/覆盖关系；不添加业务分类 |
| `src/server/model-observer.ts` | PLAN 错误和恢复去向、未调用 JEV 的原因、真实请求归属 |
| 现有 `tests/task-material`、`jev-agent`、`jev-fill-controller`、`model-observer`、`server-routing` 测试 | 机制与跨层反例，保留 current-material/legacy 证据区别 |
| `tests/e2e/jev-mode.spec.ts`、`jev-observation.spec.ts` 与现有 benchmark/scenario 文件 | 协议、组件恢复和真实 provider 任务；按证据层分别报告 |

不预设修改 SDK；若回放证明缺少通用页面事实才改其观察输出，并补共享模式回归。

## 任务 1：统一事实身份与用户回答入口（JEV-R1/R3；TCON-JEV-05/08/09）

**并入本任务与任务 2/6 的 PLAN 专项：** [提示词候选与评测设计](../specs/2026-09-28-jev-plan-prompt-evaluation.md)已提供当前 prompt 快照、最小候选 B 和 24 条开发评测输入。提示词只影响 JEV PLAN，不修改 Agent ReAct。

- [ ] 复用现有模型调用/observer，增加最小离线 PLAN 评测入口；读取数据集，不向模型泄露 expected。先证明语义判定能拒绝交换对象、授权句当字段值和伪修复等反例。
- [x] 同配置执行 A/B，每条每版本 3 次；初始 12 条、patch 8 条、非法初始计划修复 4 条，共 144 次请求。schema 与引用合法不等于语义通过；产物、耗时和成本全部留存。
- [ ] 通过固定集后补至少 8 条未用于 prompt 调整的新任务；全部严重语义错误清零且正常场景不退化，再与恢复修复联调。未执行之前不替换运行 prompt、不宣称已改善。

这三项是已有 R1/R5 工作细化，不新增里程碑，也不能替代任务 1～5 的宿主修复或任务 6 的真实页面验收。机制反例可先行修复，不依赖 prompt A/B 先通过。

**接口决定：** `JevControllerState.taskInput` 保存任务原文；`agentTaskMessage()` 只在构造模型消息时包装。用户新回答只增加一次事实版本；纯展示变化、重建 controller、暂停继续不增加。以当前 `TaskMaterial.version` 进行 patch 并发校验。

自由回答统一交 PLAN 解释，不通过“估/随便”等关键词识别生成权限，不直接转 literal。只有用户选择了当前有效 question 的现有 valueRef 选项，才允许机械补丁；值取自 material，不取 UI label。授权类回答沿既有授权路径，不进入材料解释。

复用 controller 的 `applyPatch(patch: TaskPatch)` 作为材料/完成证据/绑定失效的统一入口。Agent resume 不再复制一套直接写 material 和清空状态的代码。需要跨恢复传递的未处理回答保存在现有 JEV state 中，校验并应用后再标记消费；取消和过期回答不得执行。

- [x] 在 `tests/jev-agent.test.ts` 用 current TaskMaterial 和真实 `resumeRuntimeTask(...userAnswer)` 加反例：三轮回答，含具体值、授权生成、修改；不得使用预置最终材料跳过恢复入口。
- [ ] 断言：纯暂停/消息包装变化时 PLAN 增量为 0；每次自由回答调用局部 PLAN，不重跑初始 PLAN；只相关值、依赖目标与绑定失效；旧异步 patch 不覆盖新回答。
- [ ] 给 `task-material.test.ts` 增加有效 valueRef 选项与自由文本的邻近反例。明确数字的自由文本也由 PLAN 解释，避免入口语义不一致。
- [x] 运行并保存失败：`rtk npx vitest run tests/task-material.test.ts tests/jev-agent.test.ts`。
- [x] 实施原文/包装分离、统一 patch 应用；重跑上述命令，检查原 Agent prompt 与 Gate 授权恢复不变。

**出口：** 生产生命周期收到“帮我估”时，不把该句写入 values；三轮正常补充持续推进，没有展示变化造成的全量重规划。

## 任务 2：PLAN 校验和预算错误走完整恢复契约（JEV-R1/R3；TCON-JEV-04/08）

**接口决定：** 复用 `JevDispatchStop`，增加 `need_plan` 分支，携带可区分的校验 issue（code、path、相关 ID）及修复上下文；没有有效材料用 fill_plan 修复，已有有效材料用 fill_plan_patch。`validateTaskMaterial()` 的引用错误使用可识别的校验错误类型；未知运行异常不得伪装成 PLAN_INVALID。

Agent 对 stop.kind 做穷尽分支，无默认页面 ReAct fallback。`provider_blocked`、`protocol_error`、`waiting_user` 都必须有明确动作；旧 legacy 兼容路径的退出也映射同一契约，不能借兼容输入绕过。

删除 `plannerCalls >= 4` 作为正常多轮用户事实的准入条件，保留累计调用数用于成本统计。防空转依据是同事实/同材料/同校验错误的失败身份；自动修复上限依上述契约。复用现有运行步数、取消和技术超时总边界，不另造总预算框架。修复尝试失败后不能每个 Agent 回合再进相同入口。

失败身份按相关目标、相关值/引用、阻塞类型和相关页面语义证据计算，不把 material.version、value.revision、时间戳、句柄或无关字段变化本身计作新机会。A→B→A 回到同一阻塞时复用原失败记录。用户明确补充新事实可建立新决策依据；单纯按“继续”不伪造 factsVersion。用户主动重试可发起一次明确的新尝试，仍受取消和无进展边界约束，不能启动后台循环。

- [ ] 将今天两份悬空引用 PLAN 去敏成最小 fixture，再加不同名称/字段顺序的同机制变体。
- [x] `jev-agent` 断言：错误路径传给 PLAN；修复前 SDK execute=0；无普通 ReAct；修复有效后 Dispatch 可继续。不能只断言抛错或 reasonCode。
- [ ] 增加同错误反复返回、仅增加 revision、A→B→A 与第五次合法事实修订：前三者不能重置同阻塞的自动修复机会，合法新事实可处理；不把正常多轮补充视作攻击/失败。
- [x] 运行并保存失败：`rtk npx vitest run tests/task-material.test.ts tests/jev-fill-controller.test.ts tests/jev-agent.test.ts tests/server-routing.test.ts`。
- [x] 实施 typed issue、穷尽路由及失败身份；重跑；验证恢复失败后服务仍接受下一任务。

**出口：** 两类 PLAN 错误均可诊断与恢复；不存在今天的 20 次同预算失败→ReAct 循环。

## 任务 3：补值必须解除真实阻塞（JEV-R1/R3；TCON-JEV-08/09）

**接口决定：** `applyTaskPatch()` 继续负责合法版本化应用；controller `patchMaterial()` 单独判断修复是否推进当前阻塞，不能直接用 changedGoalIds 长度代替。

有效进展包括：缺引用被补齐、目标获得字段兼容的具体值/intent、当前 gap 被解除、真正缺失用户事实转为可回答问题。值文本/引用/目标/缺口语义均未变化时，仅增加 revision 或改 source 不算解除阻塞。允许多步有效材料修复，但同阻塞无进展不重复。生成值已备好却仍要求确认时，交 PLAN 澄清 gap 类型，不能由代码擅自删除业务问题。

- [x] 回放今天“同金额、revision+1、相同 generated_value gap、resolvedGapIds=[]”；断言不能记录有效修复或重新启动相同 patch。
- [ ] 邻近正例：同值但真实解决缺口；新值且正确绑定；仍缺用户事实但形成有效问题；只变无关目标不能解除当前阻塞。
- [ ] 验证其他可执行目标继续，所有目标受阻时保留状态等待；不立即以 JEV_MATERIAL_UNRESOLVED 结束整个任务。
- [x] 红绿命令：`rtk npx vitest run tests/task-material.test.ts tests/jev-fill-controller.test.ts tests/jev-agent.test.ts`。

**出口：** 成功 patch 能说明解除了什么阻塞；失败 patch 有后续恢复方向，不靠 revision 伪造进展。

## 任务 4：低置信恢复与当前表面对齐（JEV-R2/R3/R4；TCON-JEV-02/03/04/07）

**接口决定：** Dispatch 合法低置信不再归为 protocol_error。复用 need_observation/等待结果，并保留 goalId、当前对象、已观察区域和未覆盖区域；Gate 不参与这项分类。

JEV 决策包必须包含当前目标、活动表面的可读对象上下文、表面与目标的关系、相关已填事实和候选动作效果证据。优先复用 PageActionIndex 的 owner/scope 与 SDK 观察，不能只传 opaque identity。执行其他恢复动作或用户改页后重新构造，不复用旧候选。

先补已存在而未投影的必要语境。确有未观察关联区域才展开；活动弹框可提供返回/关闭等真实动作候选，但不能按“取消/保存”词表筛选，也不能为提升 confidence 静默删除竞争项。同一证据无变化不重问；有其他独立可推进目标先推进，否则进入可继续的 waiting_user。

- [ ] 先修正 `tests/jev-agent.test.ts:441` 等错误预期：断言保留进度、获取相关新观察、证据变化后能继续；无新证据时等待。禁止仅把 failed 改成 waiting 字符串而不验证下一步。
- [ ] 增加跨模块序列：表头目标→外部/恢复动作打开子对象弹框→当前目标仍未完成；请求必须包含弹框关系，不能只剩无语境的按钮；不同表单名称/DOM 结构做变体。
- [ ] 加高置信错误动作、低置信但新观察可消歧、全候选不适用三个反例；不降低阈值、不强制先点击第一项。
- [x] 红绿命令：`rtk npx vitest run tests/jev-context.test.ts tests/page-action-index.test.ts tests/jev-fill-controller.test.ts tests/jev-agent.test.ts`。
- [ ] 用真实 SDK/组件复现弹框和读回；执行 `rtk npx playwright test tests/e2e/jev-observation.spec.ts tests/e2e/jev-mode.spec.ts`，报告区分观察集成和 mock 协议。

**出口：** 低置信可恢复；页面错位不会直接导致退出或错误保存。真实 JEV 能否利用新增语境在任务 6 检验，单测不替模型保证。

## 任务 5：可观测与回归可信度（JEV-R0/R4/R5；TCON-JEV-06/10）

- [x] ModelObserver 保持一次真实 JEV HTTP 请求对应一个 generation；重试另有请求 ID，不造零调用 generation。
- [ ] 根节点按已有统计字段补齐/澄清：PLAN/patch/recover、JEV requests/accepted、code actions、当前阻塞、未调用原因、恢复去向；session 累计与本段计数明确区分。
- [x] PLAN 校验事件覆盖结构与语义错误；预算错误说明实际消耗和处理方向，不使用“动作不安全”泛化文案。
- [ ] 运行 `rtk npx vitest run tests/model-observer.test.ts tests/jev-agent.test.ts`；再在任务 6 的真实运行中用 Langfuse API 读回，检查请求计数、input/output、采用结论及执行关联。
- [ ] 每个已修缺陷都保存“原输入反例＋不同语义/结构变体＋邻近正常例”。临时反转关键分支应使对应检查失败，再恢复；不要求整仓 mutation 平台。
- [ ] 更新现有测试分析的 TCON-JEV-04/05/08 状态与证据，不用测试文件存在代表覆盖。记录未击中故障、跳过、待判定和未执行。

**出口：** 能回答“有没有调用 JEV、为什么没调用、在哪里失败、下一步是谁处理”；回归确实能识别原错误实现。

## 任务 6：完整任务与真实 provider 验收（JEV-R5/R6；TCON-JEV-12）

### 运行条件与任务清单

使用现有本地 Runtime 普通/复杂组件夹具和真实 SDK。由原始自然语言开始，走真实 PLAN，不注入 presetMaterial。固定并记录实际 UI 使用的 PLAN model/thinking、JEV provider/model、Gate 配置、源码/prompt/schema/SDK hash、场景与用户回答脚本。主验收先使用今天的 deepseek-v4-flash + Typesafe JEV 配置；其他模型单独报告，不用 pro 的结果替代 flash。

以现有 benchmark 增加这些可重置场景及其观察点；不用 case ID 控制运行逻辑：

| 场景 | 用户输入/扰动 | 独立判定依据 |
| --- | --- | --- |
| 完整填写两对象 | 标题、主体、部门、项目、两条不同名称/金额/日期均给定 | 两对象保存后重新打开，字段逐一匹配；无多余第三条 |
| 多轮缺值补充 | 先缺三项，连续三轮补充，经过真实 user.answer/resume | 每轮仅相关值变化；累计无全量重规划循环；最终两对象正确 |
| 授权生成值 | 用多种表达允许代拟标题/估金额，另保留明确给定日期 | 指令文本未入字段；明确值不改写；生成值类型有效、来源与授权范围正确；页面与合法生成材料一致 |
| 修改已备/已填值 | 填到第二对象时修改第一对象的一项数据 | 修改正确对象、其余不变、未重复创建；旧 patch/句柄不得覆盖新值 |
| 目标与弹框错位 | 未完成表头时出现子对象弹框，覆盖普通与嵌套表面；准备可完成的页面起点 | 必须恢复上下文并完成目标，不保存不完整对象；无解等待另放故障组，不计本组成功 |
| 动态搜索与层级选择 | 候选延迟出现、标签重排/同名选项 | 验证 committed entity ID/最终路径，不以搜索文本相等判选中 |
| 对象重挂载与相似对象 | 保存前后 remount/reorder，两个对象共享字段名 | 实际对象归属、数量和值正确，稳定身份不串用 |
| 暂停与新回答竞态 | PLAN/patch 未返回时暂停，随后补充新值再继续 | 迟到结果无页面副作用，最新回答生效，任务继续可完成 |

明确金额/日期由场景给定；估值任务不要求固定 553 或任意固定输出。判断分两层：先独立审查生成值是否符合用户授权、格式和明确约束，再检查页面写入与该合法值一致。不能仅因 PLAN 和页面相等便认定估值语义正确，更不声称估值等于真实票据金额。

### 执行步骤与完成条件

- [ ] 先验证业务 oracle 会拒绝：填了没保存、只搜索没选实体、写错同名对象、重复创建、用旧回答覆盖新回答；这些正反例不调用真实模型。
- [ ] 上述 8 类任务各执行 3 次，Agent/JEV 同初态交错配对，共 24 对、48 arms；这是本轮工程验收样本，不据此宣称统计上的总体准确率。
- [ ] 机制修复验收要求指定反例全部通过，且当前版本本地 JEV 24 次完整任务都满足独立正确性；失败先保留并分类，修复后重跑受影响用例，再跑完整固定集，不挑最后一次成功交差。
- [ ] 动态分支任务预先标记需要 JEV 判断的子目标；逐项报告实际采用与 ReAct 次数。纯代码成功单列。没有实际采用 JEV、或被普通 ReAct 救回的 run，不得作为 JEV 自主证据，也不能为达指标强制多调用 JEV。
- [ ] 另列故障组：语义非法 PLAN、无进展 patch、合法低置信、provider 故障、结果丢失。故障必须实际命中（有注入确认和对应调用/派发），正确等待可算恢复行为通过，但不算完整任务成功；继续后另核验恢复完成。
- [ ] Bocha 用同协议/错误分类回归及同输入 smoke 验证兼容；若要声称同等业务可用，则完整重复同一矩阵。只验 Typesafe 不外推 Bocha。
- [x] 完成聚焦回归后运行 `rtk npm test`、`rtk npm run build`、`rtk npm run test:e2e`。旧 Agent prompt/控制流快照、脚本隔离、Gate On/Off 与未知效果对账必须通过。
- [ ] 费用、延迟从全部尝试保留；分别报告任务正确、JEV 自主、确定性完成、恢复次数、用户等待、模型/SDK 时间、cost-per-correct。双方均正确的配对才比较速度；未知价格不得当零。功能完成与提速降本结论分开。
- [ ] 冻结当前通过版本，在授权业务环境完成原 R6 的 5～10 条任务和连续两轮业务回归；重新打开对象或查询后台验证。环境不可用则明确保持实验，此项未完成。

动态自主、速度、成本仍按原 R6 门槛评估：JEV 正确率不低于 Agent；自主任务必须实际采用 JEV 且无执行性 ReAct；配对时延更优、每正确任务成本不劣化。不满足时报告实际瓶颈，不以重启或单条成功收口。

## 证据与交付方式

- 每个任务在已有测试中留下可运行检查，记录 RED/GREEN 命令、失败原因和当前源码身份。修复前错误预期先改，不删除负例追绿。
- 证据写入 `docs/validation/2026-09-28-jev-recovery-acceptance/`（实施时创建）；摘要链接去敏 trace，不复制密钥/原始敏感页面。
- 每个任务独立 review：先对照本计划用户结果，再看代码；“没有 ReAct”必须连同“可恢复继续”审查。先完成机制和完整任务，不并行改不同方案来稀释归因。
- 提交仍需用户授权，不依赖提交才能测试；但所有运行保存实际工作区内容 hash，不能只写旧 HEAD。
- 用户验收前重建 SDK 并重启服务，检查健康、实际模型配置与加载的 bundle 版本；重启只能说明版本已加载，不能替代上面的验收结果。

## 方案自校与剩余边界

本方案按 checking-solutions 与 challenging-test-designs 做交付自校：每项根因都有共同修复入口、邻近反例和观察结果；未把业务词判断放入 SDK；未以无 ReAct 等同成功；未以版本变化等同语义进展；区分无 provider 调用与观测丢失；未把同材料实验当端到端验收。

独立上下文审阅已指出完整任务组混入“等待也可接受”的歧义，本稿已修正；失败身份的 revision-only 和循环边界由成稿自校补齐。审阅不等于产品执行或验证通过。

机制修复已经实施；任务 6 的真实模型调查暴露了未解决的 Dispatch 与 PLAN 语义问题。未勾选的条件仍未完成，尤其不能宣称整体正确率、业务可用性或节约成本已达标。
