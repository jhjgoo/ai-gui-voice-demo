# Spec Delta

## ADDED Requirements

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
