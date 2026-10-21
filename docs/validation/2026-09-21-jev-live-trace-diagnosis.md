# JEV 真实接管、低置信与预算退出调查

日期：2026-09-21。调查对象：用户指定的 `8b706f7b2fe1c0246fd56408c60c6cec6c70e7a38091fe4c879519da7551b9cd`、`398d88efb739899087dcabba7b9a2dce4430e17680ecc57079cbc44679b7830f`，当前服务代码与官方／开源源码。沿用 TCON-JEV-07/09/10/12。

本轮完成原因调查、只读远端回读与局部机制复现；没有修改运行代码、阈值或预算，没有操作业务页面、提交单据，也没有重新调用计费模型。下一阶段是修复和同任务对照；本报告不把建议写成已实现。

## 直接回答

真实运行确实几乎仍由主模型完成。但慢的机制并不是切换函数本身，而是 **JEV 没有替代大部分 LLM 决策，反而在完整 LLM 流程上增加了备值和尝试成本**。两条 trace 中的 JEV 请求均正常返回；低置信主要集中于开放式全局 next；所谓预算问题是本地次数／字节策略，不是供应商额度或超时。

上一轮共享祖先去重有效，但只覆盖“多个字段重复携带祖先”，没有解决“一个祖先／容器名称本身包含大量 CSS”、自定义控件缺少执行路径及动态身份。此前合成测试不能支撑这些真实复杂组件的效率结论。

## Trace 计时与行为

| 给定 trace | 墙钟时间 | JEV 调用／累计耗时 | LLM 备值 | LLM recover 调用／累计耗时 | 终态 |
| --- | ---: | ---: | ---: | ---: | --- |
| `8b706f7b…` | 75.046s | 2 / 1.467s | 1 / 6.879s | 22 / 57.541s | waiting_user |
| `398d88ef…` | 57.245s | 9 / 6.126s | 1 / 3.327s | 20 / 40.832s | ready_for_submit |

这些是指定 trace 的 generation 总计，不是供应商 GPU 推理时间。剩余墙钟还包括页面观察、执行、编排和观测收尾；没有将 parent span 重复加到调用耗时。

第一条属于恢复后的 episode。其 session `f928c56a-20f8-4884-bc84-00a0239b223f` 还包含此前 `ae575a3e…` episode：3 个 JEV、1 个备值、3 个 recover；因此 root 的累计 5 个 JEV／2 个备值／25 个 recover 与本表并不矛盾。第二条 session 是 `331c273e-b6dd-4d8b-a081-bc5a98f852f3`。第二条 20 个 recover 含一次主模型结构化 JSON 解析失败后的修复，不等于 20 次不同障碍或 JEV/LLM 切换。

第一条是每刻 UAT 页面，第二条为本地复杂组件演示页。ready_for_submit 是系统报告的终态，本轮没有独立验收业务正确性。

| 回退原因 | `8b…` | `398…` | 含义 |
| --- | ---: | ---: | --- |
| LOW_CONFIDENCE | 2 | 8 | next 的最高选项概率未达本地门槛 |
| RECOVERY_BUDGET_EXHAUSTED | 9 | 6 | 同范围失败次数已满，本轮未调用 JEV |
| ACTION_NO_PROGRESS | 1 | 3 | 本地防重复尝试，本轮未调用 JEV |
| SCOPE_TOO_LARGE | 10 | 0 | 全部为 projection 字节上限，本轮未调用 JEV |
| NO_CANDIDATE | 0 | 2 | 没有可执行的候选／动作 |

没有 PROVIDER_TIMEOUT、429 或供应商错误；11 次 JEV generation 全部成功。计数以 `jev.route` 为准，未把同一次 projection 诊断重复算成第二个失败。[脱敏统计证据](2026-09-21-jev-live-trace-diagnosis.json)。

## 已定位的机制

### 1. 字节超限：一个名称已经约 840 KB，去重不能解决

第一条最后 10 次 projection 的 payload 为 843,964～862,073 字节。第一次超限只有 19 个动作候选：elements 3,498 字节，nodes 840,797 字节；最大节点 n1 为 840,654 字节，label 字段合计 840,841 字节。后续该巨型容器又以 e0 动作候选出现，所以只清理 ancestors 还会漏掉候选本身。

同一时刻 LLM 输入的 e1.name 前缀是 `/* stylelint-disable no-duplicate-selectors */`。`DomObservation.accessibleName` 最后直接取 `element.textContent`，compact 只去空白，不排除 style/script（`src/web/sdk-runtime/DomObservation.ts:249`、`:867`）。LLM 路径把 name 截到 160 字符（`src/server/model-projection.ts:49`），JEV 路径保留整段 label，因此两条路径表现不同。

做了本地浏览器区分性复现：声明可点击的容器内放一个不可见 style 和正常表单，只有 4 候选，payload 888,781 字节并触发超限；仅删除 style，仍为 4 候选，payload 781 字节通过。无可执行声明的容器没有进入候选，作为阴性对照保留。[复现证据](2026-09-21-jev-css-label-reproduction.json)。这确认 CSS 经 textContent 进入名称的机制；历史最大节点的完整原文未导出，不能把其全部字节都声称已逐段分类。

**作用点：** 名称提取和投影语义，而不是提高 128 KiB 上限。可见业务名称／值、结构身份、页面正文应分开；去掉非可见脚本样式污染，并保留歧义所需结构。不能用截断业务字段值或随意丢候选替代。

### 2. 高概率 no_match 是正确回答：真正控件根本不在候选里

第二条首个请求中，`slot_legal_entity`、`slot_expense_dept`、`slot_project`、`slot_expense_tab` 的候选全部只有 `c0 -> e5`（报销标题输入框）和 no_match。对应正确控件明明在 state 中，但没有成为这些问题的合法候选。

`candidates()` 只支持可写 input 和原生 select，`allowed()` 又对所有动作统一排除 readOnly。业务页面的法人／部门／项目是通过点击打开的只读 combobox；只读输入不等于控件不能点击。首请求中这几个 combobox 的 state.readOnly=true、affordances 含 click，但它们也被排除在 next 的点击候选之外；问题不只是值选择不支持。程序没提供“打开该控件→选其候选→读回”的路径，转而让全局 next 自行规划。第二条所有字段答案中有 29 个高概率 no_match、2 个高概率匹配；它们不是低质量乱猜。

同时计划把“费用明细页签”作为值槽，两个明细类型依赖该槽；该槽既不是 input 也不是原生 select，不能按现有字段完成规则解锁。第一条计划还把整个行程与日期说明组合成一个字符串槽，并把保存操作写成值。备值 prompt/schema 没有真正保证“一槽对应一个可写字段”。

**作用点：** 计划类型和组件执行覆盖。分开字段写入、打开控件、候选选择、导航及多行明细实例；按具体动作判定可执行性。保持原文事实，不能以补全未知值换取通过。

### 3. 真正低置信的是全局 next；题目把多步规划塞进了一个 Choice

两条 trace 共 11 个 next 答案，全部低于 top probability 0.8。第二条 9 个 next 的最大概率为 0.33、0.52、0.33、0.50、0.46、0.46、0.37、0.38、0.39；首个 next 因独立标题动作可用而被忽略，故只有 8 次 LOW_CONFIDENCE 路由。

其 instruction 是从整页 18～33 个候选中选“推进原任务”的下一次安全点击。它同时需要判断当前子目标、哪些槽已完成、打开哪个组件、选择哪个值，以及会不会产生业务副作用。state 没有清晰 activeSlot/currentOperation，也没有与 LLM 一样的执行历史；候选还包括多层重复容器／文字和实际控件。第二条一次 next 对“费用明细”真实 tab 分配 0.52，对同名外层 div 分配 0.12，同时给 no_match 0.23；这不是给单一已指定目标做局部选择。只可在证据表明同属一个交互目标时归并包装节点，不能合并不同业务行的同名字段。在第二条进入明细弹窗后，pending 仍在问标题、法人、部门、项目和页签，而不是当前明细的具体输入。

[官方设计指南](https://docs.typesafe.ai/concepts/how-to-build-with-system-one) 建议代码管理流程、模型只判断原子问题。[1.13 已知弱点](https://docs.typesafe.ai/model-jaggedness/jev-1.13) 明确提示多跳、无关大 state 和隐含多重判断会降准确率。当前 `cN→eN→parent` 描述方式与这些弱点相符，但缺少单变量消融，**不能断言 opaque ID 本身就是根因**；其他成功项目也使用 opaque refs。中文能力差异也只有官方风险提示，本轮未量化语言造成的比例。

当前门槛实际比较 `probabilities[choice] >= .8` 和 margin >= .2，并没有比较返回的 confidence。官方允许自定义统计，但门槛应由场景数据校准，不是 API 强制规则。合法分布下 top≥.8 本身已保证较大 margin，这两条 trace 的拒绝不能归咎于额外 margin 门槛。[Confidence 文档](https://docs.typesafe.ai/confidence)。

**作用点：** 代码选择当前可推进的原子操作；一次并行问目标、选项匹配等独立问题，仅消费实际操作需要的答案。先修候选和粒度，再评估直接描述与索引描述，最后按可逆输入／导航／授权动作校准阈值。

### 4. 恢复预算按整范围计数，LLM 推进后旧失败仍锁住 JEV

failureKey 是 factsVersion+scopeIdentity；同一范围累计两次非供应商失败后直接退出（controller `:324`、`:328`、`:456`）。它不是“已花费多长时间”。LLM 每完成一个步骤仍会进入 JEV 检查，但 `noteActionResult` 只有 awaitingActionResult 为 true 才处理，普通 LLM 进度不清除这两次旧失败。于是第一条连续 9 轮、第二条连续 6 轮仅报告预算耗尽，再交 LLM，并没有真的重新调用 JEV。

**作用点：** 以具体字段／操作／失败证据标识障碍；相关观察变化后允许有限再试，同时保留任务总上限。不能每个 revision 无条件重置，也不应把局部目标的两次失败扩散成整个表单长期禁用。此处症状是“持续由 LLM 执行”，不能把所有 recover 文案都计作实际模型来回切换。

### 5. 身份把祖先文本变化算成目标变化，已经填过的字段重新 pending

第二条标题写入后，identity 为 `761c885fff0aed92a8564bb1`；选中法人后，标题值不变，但 identity 变为 `50bafc7ec6de93230d116061`，title 重新出现在 pending。`jevIdentity` 把祖先 label 纳入身份；根容器 textContent 又随兄弟控件的展示文本变化。这会清除绑定完成状态，也会扩大恢复和重复匹配。

**作用点：** 控件语义身份、行／表单实例身份、用于新鲜度校验的可变文本分开。稳定身份不能只取 label，也不能继续以整段祖先动态正文作身份。身份更改必须保留重复行与跨文档隔离测试。

### 6. “JEV 确认动作 0”还有统计漏记

第二条确实有一次 JEV 标题动作 adopted=1、sent=1；下一请求已经读到所填标题，控制器也短暂将 title 视为完成，但 execution.result.confirmed 与 root.jevActions 为 0。原因是 DOM 对空 control.value 使用 truthy 条件省略该属性；semantic progress 又要求前后 control.value 都存在，未回退到原始 element.value，结果为 unknown。

局部复现：before.value=''、before.control.value 缺失，after.control.value='filled'，得到 unknown；只补显式空串便得到 changed。[计数复现](2026-09-21-jev-readback-counter-reproduction.json)。它不解释整体慢，却会使“是否走了 JEV”的观测失真。正确计数还应核验期望值，而非任何变化都算完成。

## 为什么上次合成对照慢 18.1%

[七类矩阵](2026-09-21-jev-scope-matrix.json) 中 Agent 总计 16 次主模型；JEV 路径为 7 次备值+7 次恢复+3 次核对=17 次主模型，另加 8 次 JEV。**主模型调用量没有下降**。连没有回退的独立字段，也从 Agent 的 2 次 LLM 变成“1 次 LLM 备值+1 次 JEV+1 次 LLM 核对”。

因此接管是部分开销来源，但不能把 18.1% 全归因于频繁切换；固定备值／最终核对和额外 JEV 往返同样重要。总墙钟 25,978 对 30,690ms 只有每类一对，网络、缓存、输出长度影响尚未剥离；未做禁用某阶段的随机交错重复对照，不能给精确因果贡献比例。新两条 trace 的主模型 recover 输入量分别约 386k 与 232k tokens，说明重复大上下文是成本风险；缓存计价和真实账单未核对，不按 token 总量推导费用。

## 其他项目实际借鉴点

完整源码与 commit 见 [官方／开源精读](../research/2026-09-21-jev-confidence-efficiency-primary.md)。

| 项目 | 实际设计 | 对本系统的价值／边界 |
| --- | --- | --- |
| jev-ultrafast | operation+各动作target同请求，兼容动作候选；仅填文字时调小LLM；稳定DOM id与guard分离 | 减少串行决策和身份漂移；它没有通用0.8门槛，不能照搬安全策略 |
| jev-browser | 调用者给局部goal和values；有限多步执行；歧义返回，分组缩小大页面 | 将LLM输出改成局部可执行子任务；默认0.3目标门槛、摘要截断不能直接复制 |
| blink | 只问当前目录的直属候选，概率分散时保留多条只读探索路径，无LLM恢复 | 用于只读发现和范围查找；不能并行试写业务单据 |
| jev-mcp | 代码提取候选，单请求多字段，逐字段auto/review，阈值比我们更保守 | 证明速度不等于放宽阈值；关键是有效候选与原子问题 |
| jev-codex-router | 为本来就要执行的LLM选择模型档位 | 与替代UI执行不同，不拿路由收益冒充填单执行收益 |

官方实际限制是总 state+questions 64k tokens、state+最长问题32k、Choice≤255选项；本地180候选／128KiB／两次恢复是自己的保护策略。[Models](https://docs.typesafe.ai/models)、[API](https://docs.typesafe.ai/api)。增加本地上限不能使CSS或错误候选变有用。

## 建议的最小修复顺序与判定

1. **观察与身份先修。** 去掉非可见样式脚本正文污染，稳定控件／行身份，修空值回读计数。判定：CSS体量变化不改变业务名称／payload量级；兄弟字段变化不使已填字段失忆；同名行仍能区分；确认数与实际期望值读回一致。
2. **补通组件的执行路径与计划类型。** 一槽一字段；导航／打开／选项选择作为明确操作；复用现有SDK的owner、句柄、授权和执行器，不按页面名称硬编码。判定：readonly combobox可打开但不能直接input；弹层出现后正确目标在合法候选里；明细依赖随已观察到的页签／保存结果解锁。
3. **收窄模型问题和恢复范围。** 原子操作+兼容候选+直接局部目标，批量独立问题；只针对具体障碍请求LLM补充具体子任务。相关进展释放局部预算，任务全局仍有界。判定：正确候选不缺失；无进展不重试；成功恢复后JEV能连续完成该组件，主模型调用数真正减少。
4. **再证明收益。** 相同中文任务／初始DOM交错重复运行Agent与JEV，含自定义下拉、日期、明细多行和缺事实。分开比较候选覆盖、错误写入、JEV采用、实际读回、各引擎调用量／耗时与端到端耗时。criteria表达和门槛分别做单变量消融，不以降低门槛掩盖错误候选。

方案已按 checking-solutions 自校：未建议按当前页面词语硬编码、未放宽授权／歧义校验、未把来源指引当性能实测。改善幅度、中文模型误差的独立贡献、网络占比与完整业务正确性仍未验证。本轮停在已完成调查与修复设计，不声称这些新发现已修复。
