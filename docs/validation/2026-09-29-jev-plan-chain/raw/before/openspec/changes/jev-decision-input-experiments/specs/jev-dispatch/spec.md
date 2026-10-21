## ADDED Requirements

### Requirement: Decision facts have traceable relevance

JEV 输入 SHALL 保留会改变当前合法下一动作的目标、对象关系、相关值、当前值、必要约束和近期执行效果。纯管理字段移到宿主；关系未知时允许较宽上下文，不按业务词永久剪枝。

#### Scenario: Selecting an opened dropdown
- **WHEN** 当前目标是匹配已打开控件的选项，存在同名候选
- **THEN** 请求保留该字段目标值、当前值、选项和区分父路径，其他无关对象金额可不发送

#### Scenario: Distinguishing similar rows
- **WHEN** 日期或金额是区分两个对象所必需的事实
- **THEN** 即使下一动作是 click 也保留这些值，不按操作类型一律删除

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
- **THEN** 同时验证 none 后分页、缺答、两题冲突、既有一致性采纳及错误高置信路径，不仅检查请求 JSON

#### Scenario: A visible entry can reveal the required controls
- **WHEN** 当前目标字段尚未显示，页面有与该目标相关的真实入口候选
- **THEN** 动作选择与可执行性问题都判断它是否是有证据支持的下一步，不要求该动作一次完成目标，也不编造点击后的控件；最终完成仍须新观察确认

#### Scenario: The only visible action is unrelated
- **WHEN** 当前候选集合中只有一个与目标无关的按钮
- **THEN** 系统仍能拒选并保持分页或取证出口，不因单候选或降低阈值而强制执行

### Requirement: Browser experiments preserve the historical coverage matrix

完整任务实验 SHALL 保留原十二类场景、每类至少三次及版本冻结的 Agent/旧 JEV/新 JEV 对照；覆盖清单和复用条件见本 change design 的 Browser coverage and evidence reuse。恢复 change 八类运行只能按实际触发证据逐类映射，未覆盖或缺比较组必须补测；单决策快照不能替代浏览器完整任务，同一 run 不重复计入总成功率或成本分母。

#### Scenario: Recovery suite lacks cascading or offscreen candidates
- **WHEN** 八类恢复记录没有实际触发级联字段或大页面/折叠/虚拟列表扩展
- **THEN** 将这些项保留为未覆盖并补跑差集，不能仅凭八类通过就宣称参数实验完整验收。

#### Scenario: Compatible evidence covers several classes
- **WHEN** 一个版本和初态相容的完整任务实际触发多个场景类，且各类有独立观察证据
- **THEN** 可在覆盖表复用该 run，分别核对每类重复次数；总成本和任务结果分母只计一次。
