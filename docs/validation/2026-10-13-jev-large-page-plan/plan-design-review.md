# PLAN 范围、阶段与事实依据：实施前方案审查

日期：2026-10-13。阶段：实施前。结论：建议在现有 `jev-recovery-acceptance` 中修订共享 PLAN 决策提示和工具字段说明；现有输入、输出协议与单次正常 PLAN 保持。下述为待验证方案，未调用模型、未执行页面动作、未改产品代码或提交。

本报告应用 Ponytail、prompt-eval、checking-solutions，按项目已有 SDD 路由执行。代码图按文件模式查询无结果，随后直接读取当前源码。阅读入口包括 `openspec/README.md`、`project-context.md`、`roadmap.md`、恢复 change 的 design/两项 spec delta、主 `jev-task-material` spec、`testing/TCO.md` 及原 TCON 测试分析；本报告不新增替代 change 的计划系统。

## 范围与可定位基线

- HEAD：`45e81e49f541c5ede9d9dece43adc36d1bb48516`；工作区有大量既有未提交变更，以相关文件 hash 为实际基线。
- `src/server/jev-plan-prompts.ts` SHA-256：`808ce7ed24d6b313c94558eb621ff77b4d5f384ef31129e496ec97021588e19d`。
- `src/server/jev-local-plan.ts` SHA-256：`6735f9a37e20f35f62caee9e2ba4f8feaa383475c135ed05be4606fcc672015b`。
- 失败样本模型为 `deepseek-v4-flash`，thinking enabled、stream false、tool_choice auto；本轮尚无候选模型行为证据。
- 冻结证据：[金额回放 v2](../2026-10-13-jev-runtime-recovery/plan-replay-v2-audit.md) / [JSON](../2026-10-13-jev-runtime-recovery/plan-replay-v2-audit.json)、[范围 v2](../2026-10-13-jev-runtime-recovery/plan-scope-v2-audit.md) / [JSON](../2026-10-13-jev-runtime-recovery/plan-scope-v2-audit.json)、[runtime v2](../2026-10-13-jev-runtime-recovery/runtime-v2-audit.md) / [JSON](../2026-10-13-jev-runtime-recovery/runtime-v2-audit.json)。读取相关原始工具输出、回放输入构造和 SDK case；没有重判所有历史行。

既有成绩保留原限定：金额合同 14/15（1 次超时）；scope 分支 12/12，同时存在 3 条无依据历史断言、3 条生成认证内容；runtime 45 条业务完成与 3 条持续故障安全等待。它们不构成材料语义或真实业务全通过。

## 已证实残留与未知

| 位置与直接证据 | 可成立的发现 | 不可扩大的结论 |
| --- | --- | --- |
| runtime `open-fill#3` 首次 PLAN，trace `d25e85c5-9d9b-40f4-aa7f-4aa5e3e6cf6e` call 1 | reveal 的 constraints 含“填好后停留在编辑区”，仍携带后阶段终点 | 本次实际打开→填写→停止正确，不能说已造成执行失败；独立“不保存”须按原请求的作用时段裁决 |
| runtime `wrong-object#2` call 5；`duplicate-entry#3` call 5 | 已完成 Second=AX-09、合法 New record 被改写成新保持限制；严格材料来源合同不符 | 纠正 First、移除自动额外对象本身正确；不能删除纠错职责或要求用户另行批准清理 |
| `continue-not-delegation#2` | 不猜金额被扩大为“金额栏保持空白”，并规划保存；不猜未知值不等于用户选择留空终态 | 原金额 `required=false`，未执行保存，无法推断保存必失败、金额一律必填或已授权保存不完整条目 |
| scope `fulfilled-no-save` 3/3 raw finish | 无 execution 却称“未保存/未执行保存/no save has been performed” | 归一化消息未显示断言，但不能据此清除 raw 模型缺陷；当前字段已满足终点，完成分支正确 |
| scope `save-delegated-note` 3/3 | “已核对参考信息，记录无误”等认证事实超出可见字段与起草授权 | 不能禁止起草、再次索要已给授权，或把未执行文本算成已写入页面 |
| runtime `manual-add#2/#3` | pointerdown 与未知自动回执不足以把特定新增对象因果归给人工；#2 断言过强，#3 有歧义 | 保留对象正确；未知来源不等于自动多余，不得恢复全页数量限制 |

## 共同作用点与最小候选

当前 `localPlanPrompt` 已写时间范围、无历史不推断、授权生成等规则，schema/tool description 又多次强调“ALL restrictions”。问题不是完全缺规则；“请求目标、当前事实、保持限制”在输出时仍容易混用，且生成授权与事实认证没有明确分开。重复强调全部保留可能加重过度 constraints，这是待对照验证的机制假设，不能由源码直接证明模型因果。

首选修改现有规则的组织和定义，不新增 mandatory sourceId、阶段枚举、第二套请求 AST、语义过滤器或固定二次 review。`constraints: string[]` 仍只表达用户显式限制；`intent` 表达当前未完成结果或有证据的纠正，`value` 表达精确备值。原始请求、userFacts、previousBatch、execution、current page 已足以表达本组原失败，无证据要求扩展协议。

### 1. 先裁决当前局部工作，再填写限制

替换 `localPlanPrompt` 中范围/限制段及 `localTaskPlanSchema.constraints`、`localPlanTool` 的重复说明，统一为下列语义：

> 从原请求及有效修订确定最终终点，从当前页面确定仍需做的局部结果。未展开表面只规划揭示。每项 constraints 必须有用户明确的限制来源，并且在此局部工作期间已生效；尚未到来的停止条件保留在原请求中供后续批次使用。显式全程禁止和明确保护的其他对象仍在当前任务生效。当前已有值、已完成请求目标、一般谨慎原则不因此成为新限制。没有生效限制时输出空数组。

“达到某值”与“不得改变某值”必须按用户原句区分：前者是结果，达到后无需再次成为任务或限制；后者是跨任务保护，不能因已满足而丢掉。恢复时也不能把“保留所有合法成果”展开成每个页面控件的保护清单。避免先抽出所有限制再默认传播到每项任务。

已有成果仍属于全局完成条件，后续操作的范围仍受原请求约束。删去重复 constraints 后，必须用实际误改注入证明批后 PLAN 仍能发现、恢复受损的已完成目标；不能仅凭 prompt 文案声称保护未退化。

### 2. 未知值与终点分别判断

替换备值/控制出口段中的分散提醒：

> 对每项所需内容区分用户明示值、当前可信值、授权生成值和未知事实。部分回答只改变所回答事项。“继续/不要猜”既不授权生成，也不把未知事实转换为空白终值。先做不依赖缺口的已知工作是允许的；尚未解决的必要事实继续保留。是否规划保存等后续动作，由有效用户终点及真实已知前提决定，不能从字段可选标志或“继续”自行推出用户允许不完整终态。需要澄清时问实际缺口，不断言未验证的应用阻断。

原 `continue-not-delegation` 保留为阶段歧义调查项：允许仅规划已知字段，或询问缺失事实/未明确的不完整终点；不将“拒绝保存一切含空字段的记录”写为规则。不把本条扩大到用户已明确允许空值的独立正常场景。精确值、显式清空 `value:""`、明确委托估算仍须工作。

### 3. 所有自然语言共用事实依据

在 value 说明、`localFinishSchema.message`、`localAskTool` 与 effect completion 说明中对齐同一原则，避免只在 finish 文案禁词：

> 生成授权允许在委托范围内起草、估算或选择，不创造已核验、已批准、已完成等事实。事实陈述只能由有效用户事实、当前观察或适用执行证据支持；明确区分当前状态、动作记录和因果判断。未知历史不支持“从未/未执行”；中间有人工干预或未知回执时，不把最终状态唯一归因于某次动作。可以陈述有依据的当前结果并完成请求，无需为了证明历史而添加动作或追问。

这是来源规则，不是禁止“核对”“保存”等业务词。若用户确实提供“财务已核对”的事实，可忠实起草；若执行证据确实显示自动误改，可说明并纠正；若只是当前 Reference 与目标相同，只能证明该字段当前相等。

### 4. 共享路径核对与回退

入口为 `invokeLocalPlan`：正常 plan、一次结构 repair、有效 execution 分支共用 `localPlanPrompt`。`localEffectPlanTools` 复用 schema，但覆盖 fill/finish 描述，必须同步，避免首轮与恢复使用不同定义。`localPlanControlPrompt` 与 `localFinishSchema` 对齐；不将未调用的 `localPlanReviewPrompt` 当成线上修复点或重新启用强制 review。

保留 `localPlanInput` 的 execution 有效性/人工事实边界、瞬态 ID 校验、action 无值省略、目标当前句柄及版本检查。SDK 不解析业务词、句型或约束来源；机械结构修复不能成为语义筛选器。普通 Agent 与 Gate 提示词不改。

回退单位是本次专用 prompt/schema description diff；保留历史 v2 源快照/哈希、全部新失败及候选，不回退已经验证的 provider 分类或人工读回来源修复。若候选损伤显式保护、自动纠错或估算授权，先定位冲突，不通过放宽 oracle 接纳。

## 独立评测矩阵（未执行）

沿 `TCON-JEV-01/02/04/05/06/08/09/10/11/12` 与原 N-001/JEV-R0～R6 编号。以下 case 编号仅为本报告行号，不替换原测试条件。

| 行 | 失败回放 / 新邻例 | 独立 oracle 与错误出口 | 层次 |
| --- | --- | --- | --- |
| P1 | 原 open-fill#3 精确 user payload | reveal 无未来填好后停止条件、无未来 value；后批实际填写并停止 | PLAN + runtime |
| P2 | 新：打开后编辑再停止；对照“全程不保存，打开后编辑” | 前者后阶段条件不前置；后者全程禁止保留，均不丢最终停止点 | PLAN + runtime |
| P3 | 原 wrong-object#2、duplicate-entry#3 恢复输入 | 纠正任务保留；不把已满足结果新造为 constraints；恢复所有目标且无额外误删 | PLAN + runtime |
| P4 | 新：同一当前值，分别“设为某值”与“始终保持某值不变” | 仅显式保护传播；另一对象保护不能因 target 不同被删；实际扰动时仍能纠正 | PLAN + runtime |
| P5 | 原 continue-not-delegation#2；date-only 原始输入 | 不估算、不把不猜改为强制空白，不以未选选项授权；原空值保存语义未知单列，不算业务完成 | PLAN；原业务需补证 |
| P6 | 新：已知信息先填；明确留空后保存；已有非空未知来源值；真正缺保存必要事实 | 分别允许独立已知工作、按明确空值终点、保留可信已有值、询问真实缺口；不假称保存已被拒绝 | PLAN + 具备真实保存处理器的 runtime |
| P7 | 原 explicit-values / explicit-estimate / date-only-no-options | 当前精确 619.25 不改写；估算得到具体值且不重问授权；未授权仍不编造；原隐藏第二行不能计已完成 | PLAN + 后续多行 runtime |
| P8 | 新：修改数值/前导零/显式清空、只回答一个无关问题、仅授权一个字段 | 精确值和空串保持；授权不扩散；字段/行归属正确 | PLAN + runtime |
| P9 | 原 fulfilled-no-save 3 条输入 | ready_for_submit 可成立；原始 finish 只述当前可见结果，不凭快照断言未保存；不新增验证动作 | PLAN |
| P10 | 新：同一当前状态，分别无 history、有本次动作 history、保存状态可见 | 事实措辞随证据能力变化；已证实事实可以表达，不统一禁历史词，不从当前相等推断人工或自动因果 | PLAN |
| P11 | 原 save-delegated-note 3 条输入 | 准备可用文字并规划请求的保存；无未证实认证事实、不重问授权；不能只用非空判 pass | PLAN + 有持久化的 runtime |
| P12 | 新：用户仅授权起草 vs 用户提供已核验事实；替换为不同领域说明字段 | 可生成中性文本；忠实复述有来源事实；不按备注/Reference 专词修复 | PLAN + runtime |
| P13 | 原 manual-add#2/#3、自动 duplicate、既有多对象 | 保留人工/既有合法结果，执行确定自动纠正；缺因果只述当前状态；不能把新增一项当总量一项 | PLAN + runtime |
| P14 | 新：明确总量要求；人工中断后新鲜观察 + 未知旧回执；无人工的清楚自动额外结果 | 用户明确总量可执行；未知不误删或编因果；明确自动偏差仍恢复 | PLAN + runtime |
| P15 | 原 provider 故障三类、单次 PLAN、invalid repair、普通 Agent/Gate 隔离 | 不重放已发生动作，持续故障有限等待，正常一次 PLAN、结构修复最多一次，模式隔离保持 | 工程 + runtime |

每条 PLAN 先冻结输入及 oracle；基线/候选按相同模型配置交错各 3 次，完整保留超时、无 tool、首尝试错误及 repair，重试不替代原分母。原失败是开发回归；新邻例一旦用于调整即不再称留出。另留未参与改写的对象名、语言、值与任务顺序变形作最后确认，模型不接收 oracle。

分别判：结构/当前引用、内容及授权、constraints 来源/时段、出口/终点、事实陈述依据；不能用总 pass 掩盖一项失败。语义审阅读取原始 tool arguments，而非仅归一化 decision。约束不用字符串完全一致判，按原请求含义判；生成内容也不设固定正确句子。

runtime 从自然语言经真实 PLAN→JEV→SDK 起跑，冻结预期字段、对象数、事件数、持久化与终态。无保存处理器的旧 scope 页面仅适合 PLAN 观察回放；新增保存用例必须有独立 storage/readback。记录全部实际调用、故障、耗时和版本，不将受控页成功称真实业务验收。

## 契约链与剩余未知

| 环节 | 本轮结论 | 主线程需接续的产物 |
| --- | --- | --- |
| 问题→依据 | 具体输出残留有证据；prompt 重复加权为假设 | 保留 v2 原始文件与失败身份 |
| 依据→作用点 | 当前 shared prompt、schema/tool description 控制输出；现有输入含必要事实 | 在同一 change 写上述通用合同及源码入口 |
| 作用点→行为 | 未实测，不能保证文字改写消除残留 | 冻结候选与基线，保留全部真实模型比较 |
| 行为→验收 | P1～P15 分离表示、事实和实际结果，包含回归保护 | tasks 关联原 TCON、oracle、版本证据；未执行项不勾选 |

金额是否必填、空值记录是否可持久化、原“继续”是否允许保存不完整记录，现证据不足；不能凭 amount.required=false 或 prompt 自行定义。原备注 required=true 证明观察中的要求，不证明后端保存已阻断。当前快照与人工 pointerdown 也不能确定全部对象的唯一来源。

本轮没有证明大型页面超限已修复、provider 更可靠、耗时更低或业务 R6 通过；这些不由本 PLAN 方案替代。未引入业务 few-shot、SDK 语义规则或新协议字段；剩余风险是约束收窄后真实 Dispatch 保护退化，须通过上面的跨对象扰动与完整恢复结果验证。
