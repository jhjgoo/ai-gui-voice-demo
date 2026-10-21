## ADDED Requirements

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

题意和题型改动 SHALL 保留当前集合均不适用时拒选与继续观察的能力，并同时测试正确采用覆盖、误采纳和所有候选可达性；不能靠删竞争项或降阈值制造提升。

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

Dispatch SHALL 分别请求候选可执行性、下一动作选择及按需目标完成判定。单次请求可以批量处理同类独立问题，但 MUST NOT 混入另一决策阶段，也不能假设同次其他问题已回答。Gate风险授权保持独立。

#### Scenario: Several actions are independently applicable
- **WHEN** 两个字段都能合法推进当前子目标
- **THEN** 分别判断各自可执行性，不要求二者争夺同题概率；下一动作排序另发请求，任一合法次序都能被验收。

#### Scenario: Execution has produced fresh readback
- **WHEN** SDK读回后需要语义判断子目标完成
- **THEN** 请求仅呈现完成判断所需事实，不同时要求选择待填写字段；完成不从动作可执行性答案推导。

#### Scenario: Feasibility answers are uncertain or stale
- **WHEN** 没有高置信适用候选、响应缺失，或两阶段之间材料/观察已变化
- **THEN** 不默认适用、不把未知当完成；按既有取证/协议/陈旧保护处理，并保留原始证据。
