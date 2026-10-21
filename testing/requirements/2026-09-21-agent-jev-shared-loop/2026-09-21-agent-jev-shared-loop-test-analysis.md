# Agent / JEV 共用响应式执行架构测试分析

日期：2026-09-21。阶段：共享动作索引、策略缝、Agent compact action space、复合控件 value/owner 事实、原子 plan、JEV staged continuation 与分层观测已实施；Agent 独立 staged continuation 和完整 A/B/C/D 收益验证尚未实施。

## 变化目标

拟议变化不是让 Agent 模式改用 JEV，也不是让两种模式共享同一份模型输入。目标是让 Agent 与 JEV 共用现有页面执行主链上的四类机制：

1. 从完整页面观察构造可追溯的动作目录和组件范围；
2. 在每次页面变化后重新绑定当前合法动作；
3. 统一执行、settle、freshness、授权、防重和语义读回；
4. 通过策略适配器决定下一步：Agent 适配器可推理、生成或追问，JEV 适配器只做闭集判断。

两种模式仍是用户可选的独立产品模式。Agent 模式的判断模型和能力边界保持为主模型；JEV 模式保留 TypeSafe/JEV 的请求、预算和概率证据。任何性能结论都必须在相同初始页面、相同任务和相同业务 oracle 下进行配对验证。

## 现有基线与变化边界

- `runContextBoundAgentLoop` 当前每轮先尝试 `beforeInvoke`；Agent 模式没有快策略时，会投影上下文并调用主模型。JEV 因此是 LLM 主循环前的快路径，而不是与 Agent 对等的决策策略。
- `projectContext` 每轮包含用户任务、checkpoint、近期 transaction、基线和当前 `browserState`；历史可以裁剪，但当前动作空间没有按操作分区，也没有显式的遗漏/分层信息。
- `PageRuntime` 已负责句柄 freshness、动作能力、用户授权、already-satisfied、post-action settle、重新观察和 effect 检查。该层应作为共用正确性边界保留。
- JEV 当前另有 `buildJevContext` 和 `JevFillController`，包含自己的范围、预算、计划与候选逻辑。共享架构若继续维护两套页面语义，会保留当前范围漂移和观测不一致风险。

## 测试条件

| ID | 要验证的产品行为 | 主要风险 | 证据要求 |
| --- | --- | --- | --- |
| TCON-RAK-01 决策策略隔离 | Agent 和 JEV 使用同一执行循环，但分别调用主模型与 JEV；模式、模型用途、输入输出和费用能独立对账 | 抽象后模式串线，Agent 被 JEV 阈值限制，JEV 静默调用主模型 | 策略契约单测；同任务两模式 trace；每次 decision 的 `policy/source/purpose` |
| TCON-RAK-02 动作目录完整性 | 完整 observation 中的合法动作只能被完整纳入、显式分层或显式报告遗漏；不得用前 N 个候选制造虚假唯一性 | 目标被裁掉、跨 form/行/弹层绑定错误 | 180/240/255 边界、低排名目标、同名行、唯一 dialog 内嵌 form、真实大页面回放 |
| TCON-RAK-03 动作采用与执行安全 | 策略只返回目录中的动作 ID；编译后仍经过现有 Runtime freshness、授权、affordance、防重与用户接管 | 共享 fast path 绕过安全网关；过期动作落到新元素 | 变更页面 revision、重挂载、遮挡、disabled、授权、暂停和迟到响应测试 |
| TCON-RAK-04 响应式连续执行 | 安全且独立的操作可在同一策略段连续执行；结构变化后重新观察和绑定；依赖边界处停止批次 | 为减少模型调用而盲批；already-satisfied 提前截断后续安全动作 | 独立字段组、下拉联动、弹层、动态两行、no-op 前缀、局部等待和失败注入 |
| TCON-RAK-05 任务语义与完成性 | Agent 可生成文本、修订计划和追问；JEV 只能选择已备值；两者都不能仅凭策略的 done 判断整单完成 | 共用最小接口削弱 Agent；局部完成误报整单完成 | 自由说明、缺失事实、用户更正、页面注入、必填、业务 oracle 和最终授权回归 |
| TCON-RAK-06 性能与成本归因 | 分离“动作目录/投影”“本地连续执行”“JEV 策略”各自收益，计入失败、回退、观察和 settle | 只看单次模型延迟或成功样本；新增准备调用抵消收益 | 四组消融、配对初始状态、P50/P95、成功任务费用、全部 provider usage 与回退成本 |
| TCON-RAK-07 可观测和恢复 | 每轮记录目录规模、分层路径、策略选择、采用、派发、读回、无进展与恢复；遥测失败不阻塞执行 | 与当前 JEV 一样看不到真实参与；计数把验证当动作 | Langfuse 本地/远端回读，对账 trace，观测失败注入，session/episode 聚合测试 |
| TCON-RAK-08 职责边界与反硬编码 | AgentCore 负责语义判断、动作/工具选择和恢复；SDK 只观察、校验并执行具体动作；共用层不依赖业务文案、URL、选择器、trace 或历史 badcase | “本地 fast path”替 Agent 选字段；修复只对已知页面有效；SDK 混入任务语义 | 静态依赖/禁词检查；策略调用与工具派发 trace；标签改名、URL 变化、节点重排、无关元素增删和反例页面的变形测试 |

## 核心场景矩阵

架构验证至少覆盖以下七类任务，不能只使用静态五字段夹具：

1. 五个互不依赖的原生字段，含已满足值和可安全批次；
2. 部门选择后加载人员候选的依赖字段；
3. 搜索型自定义下拉，含相似中文名称和无匹配；
4. 唯一弹窗内嵌 form、真正多个弹窗和弹窗重挂载；
5. 两条动态费用明细的打开、填写、保存和行级读回；
6. 超过单轮候选上限且目标位于后部/低排名组的大页面；
7. 自由文本、缺失事实、用户更正、用户接管和高副作用授权。

每类使用同一初始快照或可复位真实页面，对照：

- A：当前 Agent；
- B：共享动作目录与执行循环，仍使用当前 Agent 决策；
- C：B 加入 typed operation / 本地安全连续执行；
- D：同一执行循环上的 JEV 策略。

B 用来判断架构本身是否改善上下文和目标正确性；C 用来判断减少主模型回合是否来自连续执行；D 才能衡量 JEV 替换语义判断的增量价值。

## 职责边界与反 badcase Oracle

- `PageActionIndex`、`PreparedTask`、scope relevance、候选排序、target/action 选择、工具调用、恢复和完成判断必须位于 AgentCore/Server；Agent 模式的 JEV provider 调用数必须为 0。
- SDK Core 只能产生通用 DOM/ARIA/affordance/identity/owner/authorization 事实，并对收到的具体 PageAction 做 freshness、安全、already-satisfied、settle 和通用 effect 校验；不得接收或解释 taskInput、PreparedTask、valueSlots、业务 fieldCode。
- 本地 continuation 只能续跑 policy 已选动作，或按稳定 identity 重绑定该动作。即使当前候选“唯一”，代码也不得根据 label、placeholder 或业务词产生新的目标和值绑定。
- `PageAdapter` 可适配平台组件的执行细节，但输入必须是 AgentCore 已选定的具体动作；输出只能是通用原子操作和执行证据。
- 自动检查共用层与 SDK Core 的源码/配置是否把 Maycur 路径、业务字段词、已知 CSS/组件类、trace/session ID 或 form/dialog 数量写成选择条件或特判。动态 observation 中的页面 label/ARIA 文本是允许的输入数据，但共用代码不得把这些值解释成固定业务规则。发现静态耦合后默认判为架构失败，除非它位于明确的 Demo/平台 Adapter 边界且不参与决策。
- 每个 badcase 修复必须同时通过变形测试和至少一个反例：替换标签与 URL、改变无关 DOM 顺序、插入无关控件后仍按相同通用不变量工作；只在原 trace/原文案/原节点位置通过不能算修复。

## Oracle 与推广门槛

正确性由 DOM 精确读回、行身份、当前页面必填状态及可用的业务结果共同判定。策略的概率、`done`、`ready_for_submit` 或页面发生变化都不能单独作为 oracle。

建议将以下数值作为试验门槛，而不是当前结论：

- 代表性任务成功率相对当前 Agent 非劣，预先约定可接受差值并报告置信区间；高副作用、越权或跨行误填为零容忍；
- B 相对 A 的输入 token 至少下降 25%，invalid/stale action 不增加；否则只共享目录没有经济价值；
- C 相对 A 的主模型调用至少下降 30%，成功任务 P50 总耗时至少下降 20%，P95 不恶化超过 5%；
- D 只有在成功率非劣、成功任务总费用和总耗时均优于 C 时，才证明 JEV 策略本身带来额外收益；
- RAK-08 任一边界检查失败时，无论性能提升多少都不得推广；
- 所有门槛都包含准备、格式修复、重试、回退、最终核对、观察和 settle；不得只统计被采用的调用。

具体非劣界限和样本量应在取得真实任务基线分布后冻结，不能用当前小样本直接推断。

## 回归范围

- AgentDecision wire schema、一次格式修复和旧模型兼容；
- `projectContext` / checkpoint / compaction 的长任务边界；
- action batch policy、already-satisfied、结构边界和动态 select；
- Runtime observe/execute/batch、freshness、授权、用户接管和迟到结果；
- 必填终态保护、锚定问题和恢复；
- JEV 现有 01～12 条件，特别是范围、计划复用、读回、执行归属和真实收益；
- scripted 模式保持现有路径，除非后续另行决定接入同一循环。

## 当前判定

共享动作目录、结构 containment、显式 `decide()` 策略缝和 Agent compact action space 已经落入 AgentCore/Server，SDK API 未随之调整。大结构页会显式报告 scope、shown/omitted 数量，Agent 可在同一 observation 上本地展开 scope；平铺大页不会被任意截断，隐藏别名不能直接执行。验证证据见 [`共享索引验证`](../../../docs/validation/2026-09-21-agent-jev-shared-action-index.md) 和 [`Agent compact action space 验证`](../../../docs/validation/2026-09-21-agent-compact-action-space.md)。合成字节数证明投影缩小，但不证明真实任务已经提速；下一阶段需要实现已选动作 continuation，再按 A/B/C/D 消融验证主模型调用、总耗时、费用和业务完成率。

新增三条真实 Chrome / 模型 trace 推翻了“共享索引已足以支撑真实复合控件”的隐含前提：Ant Design Select 的业务 state 已写入“每刻科技”，SDK 仍报告 combobox value 为空；可见虚拟选项也没有 `optionFor`，导致 Agent 重复动作、JEV 无法进入 option phase。另一个标准表单 JEV trace 因 schema 合法、后置校验非法的 plan 两次耗尽 planner budget，`jevCalls=0`。完整证据和修复 oracle 见 [`Agent / JEV 三条 trace 根因调查`](../../../docs/validation/2026-09-21-agent-jev-traces-b8f-b055-4dcc-root-cause.md)。后续按 [`复合控件事实与原子决策契约优化计划`](../../../docs/superpowers/plans/2026-09-21-agent-jev-composite-control-decision-contract.md) 实施：完整索引留在代码，同状态独立问题批量判断，`open → observe → choose → readback` 依赖链分阶段，阈值只在真实 oracle 校准后调整。在 TCON-DOM-01、TCON-RAK-04/05/07/08 对应回归通过前，当前共享架构只能判为结构落地，不能判为复杂填单可用或性能收益成立。

### 复合控件与原子决策回归补证

本轮已补齐上述阻塞项的确定性证据：虚拟 option 的唯一 owner 与选择后 value 双 oracle；typed operation schema；同状态独立判断批处理；依赖链分阶段；operation 局部恢复；JEV 判断/派发/回读/转交拆分计数；默认安全且可读的 Langfuse IO。详见 [`复合控件与原子决策验证`](../../../docs/validation/2026-09-21-agent-jev-composite-control-decision-contract.md)。

状态调整如下：TCON-DOM-01、RAK-04、RAK-07 的本轮确定性契约已通过；RAK-05 的完成性仍保留最终主模型核验；RAK-06 仍为 No-Go，因为 B 与 C 没有独立运行开关，不能用历史 A/D 数据冒充完整消融。`.8 / .2` 阈值只建立了 fixture 影子校准表，尚无真实按动作族样本支持放宽。
