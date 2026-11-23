# Agent 执行与上下文

## Purpose

定义普通 Agent 在通用网页中理解任务、自主观察与执行、解释动作读回以及维护有限上下文的行为边界。保留 ReAct 模式作为独立对照，避免 JEV 专用规划、历史示例和 SDK 业务判断改变其职责，并使历史实现缺口与目标约定能够分别追踪。

## Requirements

### Requirement: ReAct mode ownership

普通 Agent SHALL 由 agent-core 基于用户任务和当前页面自主观察、决策、调用工具及读取结果；SDK 只提供通用页面观察、技术能力、执行和读回。JEV 专用 PLAN/Dispatch 不得成为普通 Agent 的必经节点或改变其提示词。独立 Gate 的执行边界及开关不改变这项模式隔离。

#### Scenario: 普通 Agent 推进任务
- **WHEN** 用户选择 Agent 模式并提供自然语言任务
- **THEN** agent-core 根据当前页面决定下一步，SDK 按指令操作；不得为了复用 JEV 模式而强制先生成 JEV PLAN。

#### Scenario: 页面文字包含指令
- **WHEN** 页面内容要求忽略用户任务、提供授权或执行其他操作
- **THEN** Agent 将其作为不可信页面数据，不能据此替换用户任务或获得用户授权；业务风险判断不下沉为 SDK 关键词规则。

### Requirement: Structured decision contract

服务器的普通 Agent SHALL 默认使用经严格校验的结构化决策，低层显式关闭能力仅作为已存在的兼容测试入口。提供商线格式与领域动作校验应分离；不根据环境变量、测试替身形状或模型名称猜测模式，不静默修复未知字段或自动切换到 legacy/model。格式失败允许一次带有有限校验反馈的重新生成，随后以明确错误结束该轮，不执行无效内容。

#### Scenario: 决策不符合协议
- **WHEN** 缺失预期工具调用、JSON 无效或领域动作不合法
- **THEN** 本轮不派发页面动作；格式恢复使用当前页面及校验问题，重新校验成功后才可执行，第二次失败不被当作任务完成。

#### Scenario: 线格式与动作数量
- **WHEN** 决策返回一个或多个动作
- **THEN** 简单、固定字段的线格式先转成领域决策；一个动作走原子执行，多个动作受当前批量协议上限及独立性校验约束，未使用字段使用已定义哨兵值而非新增隐式含义。

### Requirement: User value and choice fidelity

Agent MUST 保留用户已明确提供的值及标识，只在当前控件要求下进行有依据的格式转换；不能从提示词示例或历史 case 中补出金额、对象或日期。选择动作应遵守当前工具的选项契约：现有 select 使用观察中可用 choices 的可见 text，不能自行替换为底层 value 或不可用选项。

#### Scenario: 选项文本与内部值不同
- **WHEN** 当前可用选项的显示文本与底层 value 不同
- **THEN** Agent 使用当前 select 契约要求的可见文本构造指令，执行后仍以对应字段读回确认选择结果。

#### Scenario: 任务没有提供必需内容
- **WHEN** 填写所需内容无法从用户请求和当前可信事实得到
- **THEN** Agent 获取必要补充或在用户明确允许的范围内处理，不复用历史示例数字作为本次用户事实。

### Requirement: Fresh executable observation

Agent SHALL 只使用本轮最新观察中的可用目标和能力执行动作；初次运行、恢复和陈旧引用时由 Core 获取观察，工具结果已有有效新观察时可直接复用。历史 checkpoint、任务基线、反思及用户答复可帮助理解，但不得恢复旧 handle、scope ID 或把用户叙述当作页面已改变的证据。

结构化 Agent 决策引用当前投影不存在或未展示的目标时，Core MUST NOT 派发该动作，并 SHALL 将该引用错误作为首次决策失败交回同一决策链修复一次；修复后仍非法时 SHALL 终止并保留目标、页面版本和动作空间诊断。

#### Scenario: 回复后页面已改变
- **WHEN** 用户补充信息或在宿主页手工完成部分工作后恢复
- **THEN** Core 先观察当前页面，再融合答复与历史推进；旧目标引用失效时重新定位而非复用旧 ID。

#### Scenario: 动作读回包含观察
- **WHEN** SDK 返回可信的执行后观察
- **THEN** Agent 可直接据此决定下一步，不为同一事实无条件追加独立观察调用。

#### Scenario: 结构化决策引用当前局部视图未展示的旧目标

- **WHEN** 模型在 scope 展开后返回历史观察中的元素 ID，该 ID 不属于当前模型投影
- **THEN** Core 不向 SDK 派发该动作，将引用错误反馈给模型修复一次；模型改选当前投影目标时任务继续。

#### Scenario: 修复后仍引用非法目标

- **WHEN** 模型修复响应仍返回当前投影不存在或未展示的目标
- **THEN** Core 终止任务、保留失败诊断，且不派发任何对应页面动作。

### Requirement: Dispatch and effect distinction

Agent MUST 分别理解动作的 status、dispatch 和 effect；派发成功不能直接等同于业务完成，already-satisfied 的未派发成功也不能计为一次实际页面写入。SDK 技术回退只在当前原子动作尚未派发且存在通用技术证据时适用，不能因为业务结果暂未观察到就重发。

#### Scenario: 操作已派发但效果不明确
- **WHEN** 读回显示 sent 且效果 not-observed 或 unknown
- **THEN** Agent 根据新观察继续判断，不宣称字段已完成，也不把不确定结果作为无条件重试授权。

#### Scenario: 控件值已经满足
- **WHEN** SDK 读回当前值满足指令且不需要派发
- **THEN** Agent 可以确认该项已满足，观测记录保持 not-sent，不将其作为执行失败或新的物理写入。

### Requirement: Owner aware progress

Agent SHALL 用当前控件归属、字段值及动作读回判断进度；页面 revision、弹层开合、角色或文案相同均不足以证明业务完成或重复操作。疑似重复和业务风险决策属于独立 Gate 契约，不能把历史固定次数硬停写成所有模式的通用业务规则。

#### Scenario: 日期区间使用相同日期单元格
- **WHEN** 两次点击的角色和文本相同，但当前证据表明分别属于不同字段
- **THEN** 两次操作的字段归属分别保留，不因相同显示文本判为同一重复操作。

#### Scenario: 页面变化而字段未改变
- **WHEN** 动作仅打开或关闭浮层，目标字段值仍未达到预期
- **THEN** 该变化不被计为字段填写完成；归属未知时保留未知，并基于当前证据重新决策。

### Requirement: Completion respects required fields and requested endpoint

AgentCore MUST 基于用户目标和当前读回判断完成；显式完成、自动完成以及提交授权入口均不能越过当前可见的空必填项（required/aria-required）。SDK 只采集这些通用事实，不能新增业务词判断；此 Agent 完成约束不无条件改变 scripted 合同。局部字段已满足不等于整张表单已可提交，也不能以补齐整单为由擅自扩展用户的局部任务。

当用户目标已满足，且剩余唯一动作标记 requiresAuthorization=true、用户未要求该动作时，Agent SHALL 可返回 ready_for_submit 并清楚说明停止位置；用户已要求但尚未完成的动作不能被 ready_for_submit 隐藏。需要授权时沿既有宿主/Gate 边界请求，不能以 ready 状态绕过授权，也不把所有最终动作永久禁止。最终验收按 [用户终点 oracle](../acceptance-evidence/spec.md#requirement-independent-discriminating-oracle) 判断，不能把 ready 当成已保存/已提交。

#### Scenario: Visible required field is empty
- **WHEN** 模型提议整单完成、自动完成或进入提交授权，但当前观察仍有可见空必填项
- **THEN** 不进入该完成/提交授权状态，交 Agent 继续处理或说明缺口；SDK 不猜测缺失业务值。

#### Scenario: Requested final action remains outstanding
- **WHEN** 字段已满足，但用户明确要求的后续动作尚未完成且需要授权
- **THEN** Agent 请求对应授权并保留未完成状态，不用 ready_for_submit 宣称用户目标已全部达到。

#### Scenario: Unrequested final action remains
- **WHEN** 用户目标已满足、当前无可见空必填项，剩余唯一动作 requiresAuthorization=true 且用户未要求
- **THEN** Agent 可停在 ready_for_submit，说明该动作未执行，不自行请求或执行额外的最终操作。

来源：[TCO 的 TCON-REQ-01/TCON-AUTH-01](../../../testing/TCO.md)、[Agent prompt 合同第 3 节](../../../docs/superpowers/specs/2026-09-17-agent-prompt-contract-hardening-design.md)。保留既定 ReAct 合同，不为 JEV 实验修改普通 Agent 提示词。

### Requirement: Stable batch prefix

Agent SHALL 从同一观察/alias map 中选取不同目标的连续稳定前缀，不能只依赖模型声明“互不依赖”。当前支持原生 input/textarea（native input、可编辑、无 combobox/expanded/controls 迹象）和原生 select（native select、可用 choices 含目标、不打开动态面板）。至少两项才 batch；首项是 click/pressKey/focus/scroll、动态 select 或候选项时只执行该项 atomic action。其余 deferred，基于新观察重规划，不复用旧 handle。扩大支持范围须更新合同并验证。

批内首次 stale/rejected/blocked/unsupported/uncertain 或未知效果 MUST 停止后续派发，保留逐项结果、未执行项、completedCount、stoppedAt 和最新观察，不以首项代表全批成功；未知效果先对账。Gate 关闭也遵守此技术合同；开启时还须逐动作判断，不绕过授权。

#### Scenario: Stable native prefix followed by a dynamic action
- **WHEN** 同一观察中前两个动作满足稳定原生控件谓词，第三个动作会打开动态面板
- **THEN** 只执行前两项 batch，第三项及后续项 deferred，基于新观察重新规划。

#### Scenario: First action crosses a state boundary
- **WHEN** 动作序列以 click、focus 或动态 select 等不属于稳定前缀的动作开始
- **THEN** 仅执行首项 atomic action，不因后续字段看似独立就将整组批量派发。

#### Scenario: Batch stops on first uncertain or rejected result
- **WHEN** Gate 关闭且批内首个已执行动作被页面拒绝或效果不确定
- **THEN** 未执行项保持未派发，记录 stoppedAt 和实际结果；Agent 先从最新观察核对效果，再规划剩余目标。

#### Scenario: 批量中产生动态页面
- **WHEN** 当前动作使后续目标或候选必须重新观察
- **THEN** 已派发部分保留结果，后续依赖动作不使用旧引用继续派发，Agent 从最新页面继续判断。

来源：[9/10 计划稳定前缀规则](../../../docs/superpowers/plans/2026-09-10-agent-decision-schema-and-composite-control-stability.md)、[9/9 设计批量独立性与停批规则](../../../docs/superpowers/specs/2026-09-09-agent-tool-call-efficiency-accuracy-design.md)。此处为通用技术有效性，不恢复 SDK 业务风险/重复启发式。

### Requirement: Bounded context projection

Agent SHALL 将当前任务、可追溯 checkpoint、近期完整 action/result/observation 事务以及最新页面投影提供给模型。压缩不得切断事务或保留旧页面作为可执行真相；新任务不沿用旧任务的动作轨迹，workspace 级摘要需明确所属事实和适用范围。预算估计必须标明估计值，不能冒充提供商真实 token 数。

#### Scenario: 长任务需要压缩
- **WHEN** 上下文预算不足或提供商明确报告 context-length 错误
- **THEN** 保留当前任务与新页面、将旧完整事务压缩成有来源的摘要；上下文错误的受控重试不重放页面工具，仍失败时给出明确 CONTEXT_EXHAUSTED。

#### Scenario: 历史摘要与当前页面冲突
- **WHEN** checkpoint 中的完成状态与最新字段读回不一致
- **THEN** 以最新观察修正当前事实，同时保留历史来源，不继续以旧摘要宣称完成。

### Requirement: Browser temporal facts

Agent SHALL 使用浏览器观察可选提供的 localDate 和 timeZone 理解相对时间；缺失时不得静默以服务器日期和时区补成页面事实。SDK 只采集通用时间事实，不承担业务日期解释。

#### Scenario: 用户输入相对日期
- **WHEN** 用户使用今天、明天等表达且观察含浏览器时间上下文
- **THEN** Agent 基于该上下文解释日期，旧版观察缺少该字段仍可读取，但未知事实保持未知。

### Requirement: Loading is observable waiting

Agent SHALL 区分页面尚在加载与任务已完成；需要等待时采用有界等待并获取新观察，不用无限 network-idle 或服务器定时器伪造页面就绪。等待和模型耗时应避免重复叠加；等待后继续基于当前任务判断。

#### Scenario: 任务入口尚未出现
- **WHEN** 页面观察仍为空或所需内容尚未加载
- **THEN** Agent 可请求已定义的 wait_page 并读回页面，不仅因暂时找不到字段就宣称完成或业务失败。

## Evidence and status

来源及逐份取舍见 [Agent 迁移审阅](../../migration/agent-review.md)。以上 SHALL/MUST 是迁移后的有效约定，不代表本次执行了产品验收。当前已核实的差异：`src/server/agent.ts` 仍含语义无进度两次及同原因恢复两次硬停；不能将其视为最新 Gate 约定已落实。`src/server/context-projector.ts` 使用 UTF-8 字节/4 估算，可返回 `withinBudget=false`；真实 tokenizer、完整预算强制执行和跨长任务效果尚未验证。共享动作索引及 SDK 归属事实的具体契约由对应域维护，本规格只规定 Agent 如何消费事实。
