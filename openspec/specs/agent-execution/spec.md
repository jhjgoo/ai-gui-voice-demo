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

Agent SHALL 将当前任务、可追溯 checkpoint、近期完整 action/result/observation 事务以及最新页面投影提供给模型，并在 AgentCore 内对长历史进行有界投影。投影 MUST 保留仍有效的用户原始要求、已接纳的补充与修改、明确约束和用户值、对象归属、尚未完成工作、未结动作结果，以及作出下一步决策所需的最新页面事实。历史信息可以采用紧凑表示或带来源的摘要，但不得将模型推断升级为用户要求、将未核验派发写成完成、拆散 action/result/observation 事务，或让旧页面句柄成为可执行目标。SDK 观察和 journal 原始记录保持完整；投影仅控制送入模型的内容。预算估算必须与 provider 实际 usage 区分，估算/采集字段只有在决策需要时才进入模型输入。

比较或采用候选表示时，验证 MUST 固定 provider、model、运行参数、页面起始状态与任务输入，统计 provider 实际 input tokens、调用次数和完整任务总耗时；只比较字节、压缩率或模型自报完成不构成收益证据。候选只有在固定完整任务集中使每个正确任务的 provider input tokens 至少下降 15%、正确完成任务的中位总耗时至少下降 10%，且完整任务成功率不低于基线、没有新增错误对象/字段/额外副作用/保存失败时，才能成为默认投影。若没有候选达到该门槛，系统 SHALL 保留当前投影，不得为追求节省而丢弃必需事实。长度错误的既有有界恢复仍不得重放页面工具。

#### Scenario: 长任务需要压缩

- **WHEN** 上下文预算不足或提供商明确报告 context-length 错误
- **THEN** 保留当前任务与新页面，将旧完整事务压缩成有来源的摘要；上下文错误的受控重试不重放页面工具，仍失败时给出明确 `CONTEXT_EXHAUSTED`。

#### Scenario: 长历史被紧凑投影

- **WHEN** 普通 Agent 在长任务中需要继续作出页面决策，且历史事务重复占用模型输入
- **THEN** AgentCore 可以缩短或改变历史表示，但仍向模型提供当前用户要求与有效修改、尚未完成目标、必要的近期完整事务和最新页面投影；被省略的旧事务不改变当前目标或动作结果含义。

#### Scenario: 用户中途补充或修改任务

- **WHEN** 长任务经历上下文投影后，用户补充、修改或撤回了要求
- **THEN** 下一次模型输入必须保留当前有效的用户变更及其适用对象；不得用早期 checkpoint 或更旧的模型推断覆盖该变更。

#### Scenario: 多个对象有相同字段名称

- **WHEN** 多个页面对象包含相同名称的字段，而历史中已有不同值或动作结果
- **THEN** 投影仍清楚保留各事实的对象归属，未核验或未知结果不得合并为已完成；模型不能把一个对象的值应用到另一个对象。

#### Scenario: 页面更新后历史包含旧句柄

- **WHEN** 页面 revision 更新，而被压缩的历史中有先前 observation 的临时句柄
- **THEN** 投影必须将旧句柄标为历史/不可执行或不提供它；当前可执行目标只来自最新 observation，执行循环仍按原 ReAct 路径重新判断。

#### Scenario: 用户回答恢复后旧目标失效

- **WHEN** 用户回答触发任务恢复，首个动作目标无效且结构化 repair 仍重试历史中的旧目标
- **THEN** 系统 MUST 不派发该目标，先取得新的页面观察，并向下一轮模型决策提供完整可执行 action space；若新观察后仍没有可执行目标，MUST 保持失败/等待用户，不得生成或派发不存在目标。

#### Scenario: 投影格式节省字节但未节省模型 tokens

- **WHEN** 候选格式减少 UTF-8 字节数，但同配置 provider 的实际 input tokens 未减少，或完整任务正确性/耗时不满足采用门槛
- **THEN** 候选不得成为默认投影，并保留当前表示及完整失败记录。

#### Scenario: 长任务仍超过模型上下文

- **WHEN** 保留必需事实后仍发生 provider context-length 错误
- **THEN** Agent 按既有合同仅执行一次有界压缩与重试，不重放页面工具；仍失败时明确返回 `CONTEXT_EXHAUSTED`，不得静默丢掉有效要求或伪装完成。

#### Scenario: 历史摘要与当前页面冲突

- **WHEN** checkpoint 或历史摘要中的完成状态与最新字段读回不一致
- **THEN** 以最新观察修正当前事实，同时保留历史来源，不继续以旧摘要宣称完成。

### Requirement: Complete bounded interaction region projection

普通 Agent SHALL 在大页面紧凑投影中，将当前有可验证活动依据且符合已声明区域预算的交互区域作为完整展示单元。日期区域的当前可观察日期格、月份/年份上下文、导航、输入、确认入口及禁用状态 MUST 同时可见，不要求先逐周 inspect。区域选择 MUST 依据当前结构、关系和活动事实，不依赖网站、业务名称、固定日期或组件库标记；grid 本身不等于日期。

完整性 SHALL 相对于当前可观察区域声明，不等于全年、隐藏节点或虚拟化内容可见；无动作能力的上下文 MUST NOT 因纳入区域而获得执行能力。区域归属未知 SHALL 保持未知，不能以展开某区域作为用户授权或字段已完成。

#### Scenario: Large page opens a bounded calendar
- **WHEN** 大页面打开一个有活动依据、全部区域内容在预算内的六周日历
- **THEN** 下一次模型输入包含全部当前日期格及关联导航和上下文，不经逐周 inspect 也能看到目标候选；背景大表单仍按原范围投影。

#### Scenario: Independent implementations expose equivalent regions
- **WHEN** 同一交互分别用语义 dialog、Portal 双面板和内联 grid 呈现，且具有合同要求的区域及活动证据
- **THEN** 区域完整性以各页面当前可观察成员判断；域名、class、语言及业务标签变换不改变纳入规则，双面板不得只显示一半。

#### Scenario: Disabled or ambiguous date remains context
- **WHEN** 区域包含禁用日、跨月同号日或尚无唯一 owner 的控件
- **THEN** 模型可见实际状态及已有消歧事实，系统不生成禁用动作、不补造月份或 owner，也不以执行成功替代正确字段日期读回。

### Requirement: Explicit region budget and inspection fallback

自动展开 SHALL 对所有候选区域累计计算可执行目标数量和序列化字节预算，完整纳入或明确延后；不得按日期排序截取或静默丢弃某周。系统 MUST 广告当前区域的检查入口、数量和省略原因，区分区域完整、部分可见与关系未知。单区域超限时 SHALL 提供有真实结构依据的子范围或明确退出，不反复声称已完整。

区域预算 SHALL 与完整模型输入预算分开记录。既有整页回退不得被记为满足局部字节上限；普通业务 grid 不因角色而无限展开。

#### Scenario: Multiple regions exceed the combined budget
- **WHEN** 多个同优先级区域分别符合单区域预算，但合计超过自动展开预算
- **THEN** 系统保留各区域目录及延后原因，允许显式检查，不凭 DOM 顺序认定某个 owner 或截断其中一个区域冒充完整。

#### Scenario: One region exceeds its budget
- **WHEN** 单区域目标数或包含必要上下文的字节数超过预算
- **THEN** 系统明确标记非完整并提供当前可检查子范围；不能为了显示 complete 截掉长名称、禁用状态或消歧信息。

#### Scenario: Large data grid and unrelated inputs coexist
- **WHEN** 巨型业务 grid、普通输入与一个预算内的活动选择区域同时存在
- **THEN** 活动区域按预算展示，业务 grid 保留有界检查入口，仍可达背景目标不因区域优化变为不可达或取得额外动作能力。

### Requirement: Fresh region reconstruction without identity changes

区域投影 MUST 每次由最新观察重建，不复用旧 scope、区域 ID 或执行句柄；展示区域不得改变共享执行对象身份和其他模式的决策归属。普通 Agent SHALL 保持 ReAct，SDK 继续机械执行与读回。

#### Scenario: Range selection advances to its second endpoint
- **WHEN** 选择开始日期后，新观察仍有活动日历并进入结束日期选择
- **THEN** 从新观察重新展示预算内完整区域并使用当前别名，不要求重新逐周查找，也不延长旧观察引用的有效期。

#### Scenario: Calendar changes month or closes
- **WHEN** 区域切月、关闭重开或发生用户接管
- **THEN** 新输入仅含当前区域事实，旧引用零派发；失效处理不能按同名日期悄悄改选当前节点。

#### Scenario: SDK succeeds on a wrong date
- **WHEN** 模型选择的日期与用户目标不同，SDK 返回执行成功而正确字段读回显示错误日期
- **THEN** 任务不得以执行成功判满足；验收记录保留误选与纠正，投影完整通过不能关闭真实任务正确性缺口。

#### Scenario: Old observation or another execution mode
- **WHEN** 观察缺少区域扩展字段，或运行 JEV、scripted、独立 Gate
- **THEN** 旧观察保持可解析，未知活动事实不伪造；区域投影不改变其他模式的共享动作身份、授权和执行合同。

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

### Requirement: Pluggable Agent loop and mid-run steering

普通 Agent 的 ReAct 决策循环 SHALL 支持由标准化有状态 Agent 引擎驱动，采用原生多工具调用（`execute_page_actions`、`inspect_scope`、`ask_user`、`wait_page`、`finish_task`、`load_skill`），不再强迫模型每轮重复输出 `memory`、`evaluationPreviousGoal`、`nextGoal` 及无关空哨兵字段；同时保持与现有 `AgentCore` 外部协议（WebSocket Runtime 消息、工具参数严格校验、投影预算、安全批执行、宿主授权边界与 Langfuse 观测）行为一致。当用户在任务等待或运行边界提交补充/修改指令（`amendment`）时，运行时 SHALL 通过结构化转向队列将新意图注入当前上下文，而非要求用户重建全新会话。

#### Scenario: 引擎切换保持原生多工具边界与行为一致
- **WHEN** 普通 Agent 通过新引擎执行多步页面操作（含 `execute_page_actions`、`inspect_scope`、`ask_user`、`wait_page`、`finish_task`、`load_skill`）
- **THEN** 每轮模型请求均经过现有上下文投影与活动区域投影，每个工具参数经过对应领域 schema 严格校验（不再要求输出 `memory` 或空哨兵字段），且工具结果、批执行边界与宿主 `requiresUserAuthorization` 授权语义与迁移前保持一致。

#### Scenario: 运行中补充或修改任务
- **WHEN** 用户在协作过程中提交补充说明或修改字段值
- **THEN** 运行时将新指令以用户转向消息注入当前会话并重新观察页面，保留已有有效进度且不覆盖用户明确修改后的新要求。

#### Scenario: 模型提供商凭证与缓存观测透传
- **WHEN** 普通 Agent 使用已配置的任意白名单模型（DeepSeek / GLM / MiMo / Qwen）执行任务
- **THEN** 新引擎按对应提供商的 OpenAI 兼容端点与思考开关发起调用，并将 `inputTokens`、`cachedInputTokens`、`outputTokens` 及失败原因完整透传给 `ModelObserver` 与 Langfuse。

## Evidence and status

来源及逐份取舍见 [Agent 迁移审阅](../../migration/agent-review.md)。以上 SHALL/MUST 是迁移后的有效约定，不代表本次执行了产品验收。当前已核实的差异：`src/server/agent.ts` 仍含语义无进度两次及同原因恢复两次硬停；不能将其视为最新 Gate 约定已落实。`src/server/context-projector.ts` 使用 UTF-8 字节/4 估算，可返回 `withinBudget=false`；真实 tokenizer、完整预算强制执行和跨长任务效果尚未验证。共享动作索引及 SDK 归属事实的具体契约由对应域维护，本规格只规定 Agent 如何消费事实。
