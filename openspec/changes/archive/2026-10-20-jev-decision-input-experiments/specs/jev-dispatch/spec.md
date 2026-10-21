## ADDED Requirements

### Requirement: Decision candidates expose resolved task meaning

Dispatch SHALL 从当前有效材料的显式关联和当前观察构造可直接理解的候选事实，将字段含义、拟用精确值、实际目标归属和可信读回呈现给JEV；不要求JEV依据不透明身份推断这些含义。期望对象、实际观察和未验证效果 MUST 可区分。内部引用、版本和完整候选映射仍由宿主校验；表示优化不能变成内容生成或永久候选剪枝。

#### Scenario: Equal field names have different prepared values
- **WHEN** 两个对象具有同名字段且其明确备值不同
- **THEN** 每个拟写候选可直接追溯到所属字段意图和值，候选或对象重排不改变实际写入关系；没有已确认绑定的关系仍可被JEV拒绝。

#### Scenario: Search text does not prove entity commitment
- **WHEN** 当前控件已显示拟用查询文本，但没有实体选定的读回
- **THEN** 输入查询和选择已观察实体作为不同动作语义呈现；不把查询同值或候选预期效果写成目标已满足。

#### Scenario: Presentation cannot invent a future effect
- **WHEN** 当前页面只提供一个结构入口，后续控件和执行结果尚未被观察
- **THEN** 候选呈现真实名称、能力和必要上下文，不断言点击必然创建或保存对象；JEV仍可依据当前证据选择推进或拒选。

#### Scenario: Compact presentation loses distinguishing evidence
- **WHEN** 删除一项父路径或关联值会使原本可区分的目标变得相同
- **THEN** 保留该证据或恢复更宽上下文，不能以输入更短或置信度更高作为采用理由。

### Requirement: Question improvements are attributable to actual task outcomes

决策视图与问题指令的优化 SHALL 分别保留冻结输入对照及组合验证，并区分PLAN未交付材料、候选未召回、JEV拒采纳、消费失败和页面未达成结果。最终采用 MUST 使用自然语言经真实PLAN/JEV/SDK的独立业务结果，不能用预制正确材料、提高的confidence或未触发分支证明全链改善。

#### Scenario: PLAN blocks before a decision request
- **WHEN** PLAN提出无依据的信息缺口，尚无JEV调用
- **THEN** 该次计为全链失败并归因于上游材料阻塞，不计入JEV分类正确率或以调整JEV阈值解决。

#### Scenario: More accepted decisions but wrong object
- **WHEN** 新表示提高动作采纳数量，却引入错对象或假完成
- **THEN** 不采用该因素并保留全部失败证据；不能用平均confidence或局部成功抵消错误。

### Requirement: Decision facts have traceable relevance

JEV 输入 SHALL 保留会改变当前合法下一动作的目标、对象关系、相关值、当前值、必要约束和近期执行效果。纯管理字段移到宿主；关系未知时允许较宽上下文，不按业务词永久剪枝。

#### Scenario: Selecting an opened dropdown
- **WHEN** 当前目标是匹配已打开控件的选项，存在同名候选
- **THEN** 请求保留该字段目标值、当前值、选项和区分父路径，其他无关对象金额可不发送

#### Scenario: Distinguishing similar rows
- **WHEN** 日期或金额是区分两个对象所必需的事实
- **THEN** 即使下一动作是 click 也保留这些值，不按操作类型一律删除

#### Scenario: Opposite goal constraints reach the decision
- **WHEN** 两个任务字段值和页面相同但允许操作的对象范围相反
- **THEN** 当前决策获得各自有效条件，不得仅因范围保存在原始request而丢失；决策及最终页面结果按各自用户要求验收。

#### Scenario: Bound input still obeys constraints
- **WHEN** 一个目标存在语义约束且字段已唯一绑定
- **THEN** 唯一绑定不替代语义判断，违反约束的动作仍可被拒绝；无约束正常直填不增加额外模型判断。

#### Scenario: Equal values outside the permitted scope
- **WHEN** 页面字段已显示目标值，但其对象不符合当前目标的范围约束或范围尚未确认
- **THEN** 系统不能仅凭同值宣布完成，核对实际对象与约束后才推进完成状态；否定、低置信和过期回答保留未完成。

#### Scenario: Local state changes constrained completion
- **WHEN** 同对象目标字段值正确，但当前状态条件从符合变为不符合
- **THEN** 读回问题包含可区分该变化的局部状态证据，不能发送相同输入并把目标值相等当成完成；历史动作审计不混入本题。

#### Scenario: Ambiguous fields remain decision candidates
- **WHEN** 多个同名字段匹配当前备值意图，代码无法唯一定位对象
- **THEN** 保留候选交JEV消歧或拒绝，而非将字段全部裁掉；过滤后仅剩一个候选也不能绕过语义判断。命令名称与rowContext分别呈现。

### Requirement: Compact references preserve execution meaning

参数精简 MUST 同时保持候选映射、对象关系、观察新鲜度及分页解析语义，不因短 ID 或去重而改变实际执行对象。

#### Scenario: Candidate on a later page
- **WHEN** 正确候选在后续分页且其长身份被短引用替换
- **THEN** 选中结果解析回该页真实候选，过期版本仍被宿主拒绝，不能将局部下标当全局下标

### Requirement: Input experiments preserve refusal and coverage

题意和题型改动 SHALL 保留当前集合均不适用时拒选与继续观察的能力，并同时测试正确采用覆盖、误采纳和所有候选可达性；不能靠删竞争项制造提升；本轮取消Choice概率否决的授权对照按下述专用Requirement执行，必须同时核对最终正确率与副作用。

#### Scenario: Equivalent valid choices
- **WHEN** 两个独立字段均可以先填
- **THEN** 评测接受任一合法动作，单列因概率分散的弃权，不强制唯一脚本顺序

#### Scenario: Candidate feasibility consumed by pagination
- **WHEN** 改动 candidate_feasible 或 A/B 题型
- **THEN** 同时验证拒选后分页、缺答、阶段间引用冲突、对应版本的采纳合同及错误高置信路径，不仅检查请求 JSON

#### Scenario: A visible entry can reveal the required controls
- **WHEN** 当前目标字段尚未显示，页面有与该目标相关的真实入口候选
- **THEN** 动作选择与可执行性问题都判断它是否是有证据支持的下一步，不要求该动作一次完成目标，也不编造点击后的控件；最终完成仍须新观察确认

#### Scenario: The only visible action is unrelated
- **WHEN** 当前候选集合中只有一个与目标无关的按钮
- **THEN** 系统仍能拒选并保持分页或取证出口，不因单候选或降低阈值而强制执行

#### Scenario: Multiple forms remain available for semantic selection
- **WHEN** 同页多个可操作form的完整候选在预算内，且没有应优先处理的唯一活动dialog或展开控件
- **THEN** 以候选和各自祖先事实交PLAN/Dispatch定位目标，不在模型调用前仅凭form数量拒绝，不自动选择第一个form或因另一对象同值误报完成。

### Requirement: Browser experiments preserve the historical coverage matrix

完整任务实验 SHALL 保留原十二类场景、每类至少三次及版本冻结的 Agent/旧 JEV/新 JEV 对照；覆盖清单和复用条件见本 change design 的 Browser coverage and evidence reuse。恢复 change 八类运行只能按实际触发证据逐类映射，未覆盖或缺比较组必须补测；单决策快照不能替代浏览器完整任务，同一 run 不重复计入总成功率或成本分母。

#### Scenario: Recovery suite lacks cascading or offscreen candidates
- **WHEN** 八类恢复记录没有实际触发级联字段或大页面/折叠/虚拟列表扩展
- **THEN** 将这些项保留为未覆盖并补跑差集，不能仅凭八类通过就宣称参数实验完整验收。

#### Scenario: Compatible evidence covers several classes
- **WHEN** 一个版本和初态相容的完整任务实际触发多个场景类，且各类有独立观察证据
- **THEN** 可在覆盖表复用该 run，分别核对每类重复次数；总成本和任务结果分母只计一次。

### Requirement: Each provider request has one decision purpose

Dispatch SHALL 按当前工具目的分别请求工具路由、所选工具的语义参数选择、候选比较及按需局部结果判定；在自由推进阶段，工具由JEV先选择，宿主再构造该工具的参数，不能强制每轮依次执行全部题型。页面动作执行后的读回阶段按本包「执行动作后独立判断结果并可返回PLAN」直接提出独立结果题；这是协议阶段切换，不是宿主判定完成。单次请求可以批量处理同类独立问题，但 MUST NOT 混入另一决策阶段，也不能假设同次其他问题已回答。Gate风险授权保持独立。

#### Scenario: Several actions are independently applicable
- **WHEN** 两个字段都能合法推进当前子目标
- **THEN** 允许任一合法动作顺序；如需分别核对候选适用性，同向判断独立于比较和完成题，不以固定历史轨迹规定唯一正确工具顺序。

#### Scenario: Execution has produced fresh readback
- **WHEN** SDK读回后需要语义判断子目标完成
- **THEN** 请求仅呈现完成判断所需事实，不同时要求选择待填写字段；完成不从动作可执行性答案推导。

#### Scenario: Feasibility answers are uncertain or stale
- **WHEN** 没有高置信适用候选、响应缺失，或两阶段之间材料/观察已变化
- **THEN** 不默认适用、不把未知当完成；按既有取证/协议/陈旧保护处理，并保留原始证据。

### Requirement: Tool choice precedes semantic argument construction

Dispatch SHALL 由JEV基于当前独立局部任务、相关观察和近期结果选择下一工具，再为所选工具构造参数；工具目录表达通用用途，不枚举整页所有完整调用。技术校验和确定性引用解析属于宿主，非机械的对象、动作、范围和参数歧义 SHALL 交JEV判断；新内容回专用PLAN生成。

#### Scenario: Several tools can advance the same local task
- **WHEN** 当前既可观察局部又可操作已知控件，尚需决定下一步
- **THEN** JEV选择下一工具；宿主不依据业务关键词或“出现弹窗”规则替它决定，也不把complete/no_match作为页面动作选项。

#### Scenario: Chosen tool has ambiguous parameters
- **WHEN** JEV选择执行工具，但两个同名目标可能承载不同备值
- **THEN** 仅构造该工具相关参数候选并交JEV消歧；语义关系未确认前不得因一个候选被筛掉而机械执行另一个。

#### Scenario: Required argument needs generated text
- **WHEN** 所选操作需要当前任务和明确已有数据没有提供的查询或输入内容
- **THEN** 回PLAN备值，不从intent用业务规则提取猜测，不要求JEV自由生成。

### Requirement: Tool routing has a separate acceptance threshold

工具路由Choice SHALL 使用选定项概率至少0.70且领先第二名至少0.20；具体动作参数Choice MUST 保持0.80/0.20。路由接受不得替代参数选择、新鲜度或执行校验，Noul与Gate独立。

#### Scenario: A clear route does not authorize uncertain arguments
- **WHEN** 执行工具路由概率0.79且差值满足要求，后续动作参数概率也为0.79
- **THEN** 接受工具路由并发出参数请求，但不派发该动作；参数题继续沿原低置信出口处理。

### Requirement: Decision primitives preserve their own result meaning

系统 SHALL 区分封闭选择、单维度比较与命题判定；按实际provider能力及各原语消费合同处理概率、等级、缺答和不确定性。比较结果本身 MUST NOT 作为执行许可或完成证明，不能将一种原语的confidence直接解释为另一种原语的成立概率。

#### Scenario: Highest score is still unsuitable
- **WHEN** 全部候选都不满足当前任务但存在相对最高分
- **THEN** 系统仍可拒选或补证，不自动执行最高分项。

#### Scenario: Result probability remains uncertain
- **WHEN** 结果命题没有达到该provider经验证的肯定或否定条件
- **THEN** 保持未确认并按证据/语义恢复处理，不把不确定当成完成或风险结论。

#### Scenario: Provider lacks a requested primitive
- **WHEN** 实际provider不支持所选原语或返回不相容结果
- **THEN** 记录能力/协议失败并保留进度，不能伪造原语调用或将替身成功计为真实验证。

## MODIFIED Requirements

#### Scenario: Primary outcome cannot override unresolved constraints
- **WHEN** 局部结果包含主结果及显式约束，主结果得到肯定而任一约束为未知或否定
- **THEN** 系统分别请求与保留每条条件的同向结果概率，仅所有条件成立才报告局部完成；任一确定违反为未满足，其余未确认。缺答是协议错误，不补默认通过，也不混入下一动作问题。


### Requirement: Bounded autonomous action selection

Dispatch SHALL 从专用PLAN的一个明确局部任务出发，由JEV选择工具、判断有歧义的参数并依据SDK读回连续推进，无需PLAN逐字段复核。JEV只做封闭决策；新内容和新任务理解交同一PLAN。观察/执行工具保持通用，智能决策属于AgentCore。

#### Scenario: Dynamic control
- **WHEN** 打开菜单后出现新的下拉或编辑表面，仍属于当前已知局部任务
- **THEN** JEV从新观察继续选择工具与参数，不重放旧句柄，不因表面变化一律回PLAN，也不要求PLAN预写点击树。

#### Scenario: Missing new content
- **WHEN** 页面推进需要现有任务没有的内容或新的任务理解
- **THEN** 携带当前任务与实际障碍返回专用PLAN获取下一批任务，不让JEV生成文本或普通ReAct代执行。

### Requirement: Readback governs progress

系统 SHALL 区分请求发送、SDK成功、效果读回、局部任务满足和对象保存；只有关联当前目标的新鲜完成证据才推进局部状态。本批完成 SHALL 返回PLAN根据原始需求、有效修改与新观察核对全局任务，不能以队列清空宣称整体完成。

#### Scenario: Search is not selection
- **WHEN** 搜索文本写入成功但实体尚未选定
- **THEN** 不得将选择实体的局部任务记为完成。

#### Scenario: Unknown effect
- **WHEN** 动作已发送但响应或即时读回不确定
- **THEN** 先观察对账；不能盲重发，也不能将未知直接解释为业务失败或重复风险。

#### Scenario: Batch finished but original requirement remains
- **WHEN** 当前局部任务已完成，而原始需求还有未处理对象或终点
- **THEN** PLAN重新观察并下发下一批或提出真实问题，不宣称整单完成，不要求逐字段额外PLAN复核。

### Requirement: Recovery follows failure ownership

系统 SHALL 将内容缺口/新理解交专用PLAN、局部低置信先交相关证据恢复、服务故障交技术恢复；补证仍无法语义决策时交PLAN重新拆解或备值。系统 SHALL 保持进度，不隐式切换普通ReAct执行，不通过全会话固定规划次数阻断真实新信息。

#### Scenario: Low confidence
- **WHEN** provider合法答案低于采纳标准
- **THEN** 可刷新或扩展相关证据，补证仍无法决策时回PLAN；完全相同输入不得忙循环，无有效证据/计划调整则明确保留进度待用户处理。

#### Scenario: Provider unavailable
- **WHEN** provider超时或限流且技术恢复未成功
- **THEN** 明确保留进度与技术原因，不调用PLAN修网络、不伪造调用、不声明完成。

#### Scenario: User chooses Agent
- **WHEN** 用户明确选择改用Agent
- **THEN** 先对账未知执行效果，再按独立模式选择处理；此后完成不计JEV自主成功。


### Requirement: Semantic binding precedes value execution

Dispatch MUST 在有语义歧义时由JEV确认局部任务与页面对象/字段匹配，再用该任务的明确value或已确认已有数据执行；SDK只提供能力与结构事实。绑定关联当前用户事实、任务、文档和对象实例，执行句柄从当前观察解析，不要求PLAN提供三层引用图。裁剪成单候选不构成语义匹配证据。

同名对象、行重排、重建或用户值/范围修订后 SHALL 核对当前适用性；位置线索与完成结论分开。不能按label或唯一项继承身份，也不能因任意DOM或批次版本变化全清仍有效证据。未绑定候选保留补证路径。

#### Scenario: Only visible field is incompatible
- **WHEN** 当前只有一个字段，但不能确认匹配本任务对象及字段含义
- **THEN** 不直接写入，允许拒选或补观察；数量为一不能代替语义绑定。

#### Scenario: Fresh binding permits deterministic write
- **WHEN** 已确认语义对应仍有效，当前观察能唯一解析目标且能力兼容
- **THEN** 所选执行工具的参数可机械复用已备值和该绑定，无需重复提绑定题；句柄、版本和独立授权检查仍生效。

#### Scenario: Recreated object with the same label
- **WHEN** 页面重建同名对象且无法确认与历史实例相同
- **THEN** 旧句柄不得写入，JEV依据新证据重新定位/确认；其他仍可证明有效的事实保留。

### Requirement: Aliyun decision provider remains selectable and isolated

Runtime SHALL允许本次运行选择decision-model-preview。AgentCore SHALL使用阿里云独立服务端密钥和端点，通过System One协议消费Choice、Noul及Score，保留真实概率与confidence；MUST NOT因切换provider修改工具题意或采纳门槛，也不得沿用其他provider价格推算费用。

#### Scenario: Select Aliyun for a JEV run

- **WHEN** 用户选择阿里云决策模型并启动JEV运行
- **THEN** 运行协议保留该模型，服务端调用对应端点，浏览器不接收密钥或端点；普通Agent仍使用原ReAct。

#### Scenario: Missing provider-specific output usage

- **WHEN** 阿里云有效决策响应仅返回input_tokens，没有output_tokens
- **THEN** 适配器可将无生成文本的output_tokens归一为0，同时仍验证输入用量和所有题目答案；缺失input_tokens或非法概率不可当成功。


## ADDED Requirements

### Requirement: Newly observed local work remains visible

Dispatch SHALL 保留动作之后新增或实际变化的页面元素及理解其归属所需的祖先/所属控件，即使这些元素不在旧锚点的子树内。结构关联以同文档唯一实例为依据；观察句柄变化本身不扩大上下文，无法唯一关联时不得无据裁掉。

#### Scenario: Entry opens a sibling editor
- **WHEN** 点击旧入口后SDK观察到兄弟区域中的新表单
- **THEN** 下一次工具路由及对应动作参数均可看到该表单与可执行元素，而不是只能看到旧入口。

#### Scenario: Existing element changes owner
- **WHEN** 同实例元素仅父级或optionFor归属改变
- **THEN** 保留该元素和新的归属证据；不得因名称和值未变而遗漏。

#### Scenario: Technical handles change without page changes
- **WHEN** 新观察仅更新观察ID/句柄，元素及结构事实不变
- **THEN** 不把整页当作新增内容；原局部视图仍成立。


### Requirement: Result evidence distinguishes identity and readable values

独立结果题 SHALL 按SDK实际身份关联同实例前后事实，保留未配对元素。当前读回可用性由观察是否存在值决定，空字符串是明确值，缺值不能猜成空。配对不构成完成或对象正确的语义结论。

#### Scenario: Same instance has a confirmed empty value
- **WHEN** 同实例当前值明确为空，旧值非空
- **THEN** 结果题获得明确前后值及当前可读事实，由JEV结合独立目标/约束判断，不把空值当缺读回。

#### Scenario: Different instances share labels or values
- **WHEN** 元素重建、归属改变或同名元素有相同值
- **THEN** 不按名称/目标值强行配对；保留实际归属和未配对事实，不能据此制造完成证据。

#### Scenario: Composite control submission payload is not a selected-value readback
- **WHEN** an SDK-observed combobox is implemented with a native button whose `value` is an empty or nonempty form-submission payload, without observed current-selection evidence
- **THEN** the observation SHALL omit a current selected value rather than treating the button payload as the business value; explicit selection evidence such as `aria-valuetext` remains available, and a native editable input's observed empty value remains an observed value

#### Scenario: Symmetric literal observations preserve whitespace
- **WHEN** before/current same-instance evidence contains an observed string or lacks a value readback
- **THEN** both sides SHALL distinguish observed literal values from absent readback, preserve the original string including whitespace, and MAY provide its Unicode code point count without deciding task fulfillment


### Requirement: 执行动作后独立判断结果并可返回PLAN
动作执行并读回后，Dispatch SHALL 直接提出独立结果问题，不再要求工具路由先选中结果检查。宿主 SHALL NOT 用回执或值相等替代JEV结果判断。低置信决策 SHALL 返回PLAN复核，不代表完成。

#### Scenario: 保存后检查并核对原始任务
- **WHEN** SDK执行页面动作并返回当前观察
- **THEN** Dispatch用当前与此前证据调用JEV结果题，保持原阈值
- **AND** 局部批次完成后PLAN核对原始用户终点，未保存反例不得完成

#### Scenario: 结果未知需要新规划
- **WHEN** JEV结果未知或路由/参数低置信
- **THEN** 返回PLAN并保留原因、当前观察和执行事实，不执行低置信动作也不宣告完成

### Requirement: Dispatch choices are not vetoed by probability thresholds

局部工具Dispatch SHALL 在协议校验通过后采用JEV返回的Choice选项，不因选中概率或领先差距低而自动回PLAN。概率保留为观测信息。该条取代旧局部Choice低置信返回规则；独立结果题、Gate、普通Agent及机械校验不变。

#### Scenario: Close competing legal actions
- **WHEN** 合法Choice选中当前候选但其概率低于旧0.70/0.80或领先不足0.20
- **THEN** Dispatch继续所选工具或动作参数消费，不产生LOW_CONFIDENCE交接；执行后独立读回。

#### Scenario: Refusal and invalid responses remain distinct
- **WHEN** 模型选中decline/return_plan，或响应引用非法候选、旧观察、畸形概率
- **THEN** 显式拒选仍交PLAN，非法/过期响应不执行；不能以取消阈值为由强制选任意页面动作。

#### Scenario: Uncertain result after attempted action
- **WHEN** JEV结果题不能确认实际结果
- **THEN** 按原结果策略携当前观察和执行事实回PLAN，不因动作已放行而宣告完成。


### Requirement: 局部纠错交接保留条件级语义
Dispatch SHALL 分别处理目标和有效用户限制的结果，不得仅据聚合unsatisfied继续循环。Choice SHALL 保持无概率否决。

#### Scenario: 已有条件表明需要重新规划
- **WHEN** JEV判定任一限制违反，或任一条件未知
- **THEN** 分别以CONSTRAINT_VIOLATED或RESULT_UNKNOWN返回PLAN并保留结果，不用新一次相同结果检查代替修复；限制违反优先

#### Scenario: 当前局部输入可自行重试
- **WHEN** 仅目标未满足且所有限制满足
- **THEN** JEV继续局部决策，不能把所有unsatisfied强制升级PLAN


#### Scenario: Evidence-supported correction is part of the original task
- **WHEN** valid execution evidence and the current page show unintended excess results caused by this task
- **THEN** PLAN SHALL treat supported correction as outstanding original work without requiring a separate cleanup request, while preserving legitimate existing and requested multiple objects
- **AND** no-history planning, Dispatch Choice adoption, independent Gate and ordinary Agent SHALL remain unchanged; no extra model vote or budget expansion is introduced


### Requirement: Local PLAN material and runtime share the accepted contract
PLAN SHALL reserve transient observation IDs for target, keep intent and constraints semantic, and attach only effective user restrictions applicable to the current task. JEV runtime SHALL consume the validated local tasks through dedicated PLAN/Dispatch with independent Gate and unchanged ordinary Agent ReAct.

#### Scenario: Localization does not become a semantic restriction
- **WHEN** PLAN copies a current observation ID into intent or constraints without an explicit user literal basis
- **THEN** the existing targeted repair receives the exact invalid field path before execution; ordinary business literals resembling IDs remain valid

#### Scenario: Revealing a surface precedes later work
- **WHEN** the user asks to open then fill a not-yet-visible surface and stop after filling
- **THEN** the reveal task contains no later fill completion condition, no speculative value and no unrelated global protection rule; the original request remains for the next PLAN batch

#### Scenario: Runtime resumes the same dedicated loop
- **WHEN** an actual runtime JEV task receives a valid answer or amendment after suspension
- **THEN** effective facts and real execution evidence reach the same PLAN, stale batches cannot execute, and actions still pass through the independent Gate and SDK request boundary

#### Scenario: User endpoint does not require all unrelated fields
- **WHEN** fresh PLAN review confirms the user's open-only or no-save endpoint
- **THEN** JEV may complete that request without requiring every visible required field or switching to ordinary Agent; the completion is not submission authorization


## ADDED Requirements

### Requirement: Preserve absence of prepared content in Dispatch input
The Dispatch input serializer SHALL omit task.value when the accepted PLAN task has no supplied value, SHALL preserve an explicit empty string and any supplied literal unchanged, and SHALL NOT synthesize a null value or infer a business action to decide tool routing.

#### Scenario: No prepared content on a local task
- **WHEN** an accepted PLAN local task has no value
- **THEN** JEV receives its intent and constraints without a task.value property
- **AND** JEV remains responsible for choosing whether execution or returning to PLAN is justified

#### Scenario: Explicit empty content is meaningful
- **WHEN** an accepted PLAN task supplies the empty string as its literal value
- **THEN** Dispatch preserves that empty string for a possible clear-input operation

#### Scenario: Missing input content is not invented
- **WHEN** the task needs user content that neither PLAN nor the user has supplied
- **THEN** absence of task.value does not authorize host-generated content or host-selected execution



### Requirement: Large page requests preserve evidence and reachable candidates
Dispatch SHALL construct provider-sized questions without silently losing task values, object identity, relationships or effective restriction evidence. A reduced representation SHALL expose its coverage; reversible representations SHALL retain a tested exact reconstruction. All original legal action candidates remain reachable when selection is decomposed.

#### Scenario: Expanded result questions exceed provider capacity
- **WHEN** a multi-proposition request is rejected for expanded input size
- **THEN** independent bounded requests may collect the same propositions under one fresh snapshot; missing, stale or failed answers cannot become completion and each real call remains observable

#### Scenario: Reversible capacity recovery yields an uncertain result
- **WHEN** an explicitly oversized result request is reissued with lossless evidence and complete original propositions but the aggregate remains unknown
- **THEN** Dispatch uses the existing PLAN reconciliation path without treating HTTP success as task completion or changing result thresholds
- **AND** adoption requires independent negative evidence checks and correct end-to-end SDK outcomes, accounting for the failed request, every child request and added PLAN cost

#### Scenario: Target and action choices are decomposed
- **WHEN** action combinations exceed practical provider capacity
- **THEN** JEV first selects among the complete supported target set and then its supported action arguments, retaining refusal and current handle validation; selecting a target does not itself execute anything

#### Scenario: A relevant result is outside the local region
- **WHEN** a portal, newly observed area or explicit protected object lies outside the initial target subtree
- **THEN** projection and expansion preserve the needed evidence; absence from a partial view is not proof of completion or compliance

#### Scenario: Even target candidates exceed expanded input capacity
- **WHEN** the full target-choice request exceeds provider capacity
- **THEN** bounded mechanical groups may expose every original candidate through a JEV-selected path with refusal at each layer; no group choice itself authorizes an action, and irreducibly oversized evidence returns the categorized failure

### Requirement: Input candidates reflect executable SDK capabilities
The SDK SHALL advertise input only for elements its generic input executor can actually edit. An ARIA widget role alone SHALL NOT establish text-editing capability. AgentCore retains all semantic action decisions and the ordinary Agent loop and independent Gate remain unchanged.

#### Scenario: Select-only ARIA combobox is not editable
- **WHEN** an observed button or noneditable container declares a combobox role
- **THEN** its legitimate click capability remains available but input is not advertised solely from the role

#### Scenario: Actual editable ARIA widget remains writable
- **WHEN** a native text control or contenteditable widget is enabled and writable
- **THEN** its input capability remains available and an input through its fresh SDK handle is verified by actual readback


## ADDED Requirements

### Requirement: Argument refusal preserves the decision phase for recovery
Dispatch SHALL 将参数拒选与工具路由退回、结果未知分开交同一PLAN，保留失败阶段及当前任务关联；拒选本身不等于完成，不触发普通Agent接管或概率门槛修改。

#### Scenario: Explicit parameter refusal
- **WHEN** JEV在动作参数题选择decline
- **THEN** PLAN获得PARAMETERS_DECLINED及参数阶段和新观察，按无进展恢复合同处理；不得以近义改写无限重试

#### Scenario: Supported correction follows a refusal
- **WHEN** 重新规划获得实质不同的当前目标/备值或新事实
- **THEN** JEV仍独立判断新参数，合法选择可以执行，阶段反馈不变成动作重复禁令
