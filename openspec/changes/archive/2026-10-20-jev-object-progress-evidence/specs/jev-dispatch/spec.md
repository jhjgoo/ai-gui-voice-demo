# JEV Dispatch 对象进度

## Purpose

让用户在包含同名字段、重复明细及执行中修改的表单上，能够依据目标对象的真实读回持续推进填写，避免把其他对象的值或未经确认的尝试误认为已完成，并保留缺少证据时继续定位和观察的能力。

## ADDED Requirements

### Requirement: Progress belongs to the intended object

系统 SHALL 仅依据关联到目标对象与字段的有效读回，将该字段表示为已满足；相同标签、相同值或动作成功回包本身不得作为跨对象完成依据。

#### Scenario: Another row contains the expected amount
- **WHEN** 待填写明细尚无目标金额，而另一条明细的同名字段已显示该金额
- **THEN** 系统不得将待填写明细标为已满足，也不得因此跳过其填写

#### Scenario: The intended field has matching readback
- **WHEN** 当前对象身份明确且该字段的新读回符合用户要求
- **THEN** 系统能够把该字段作为已满足证据继续推进，无需为同一字段重新调用PLAN复核

#### Scenario: Saved summaries acquire inferred click affordances
- **WHEN** 已绑定对象的编辑页面经成功操作退出，新鲜观察能唯一关联同一对象的全部目标值，而结果摘要仅具有推断点击能力
- **THEN** 系统仍能依据对象读回确认完成；推断点击本身不能使保存证据失效，也不能使选项列表、编辑中字段、不同对象的拼接值或歧义摘要被当作已保存

#### Scenario: Existing summary survives a cancelled editor
- **WHEN** 创建目标执行前已有同值非编辑摘要，关闭编辑器后该摘要重新出现，包括 DOM 重建、无关文案变化或 stale 技术重试
- **THEN** 系统不能仅凭摘要再出现推断新对象已保存；前置摘要证据跨技术重试保留，相关材料修改时失效，无关目标的证据保留

### Requirement: Unknown progress permits evidence gathering

系统 SHALL 区分未确认与未满足，并在当前对象归属无法确认时保留继续定位或补充观察的路径；不得仅因未确认而认定任务完成或阻断所有后续观察。

#### Scenario: Two possible object owners remain
- **WHEN** 两个同名对象均可能关联当前任务，现有观察不能唯一确认归属
- **THEN** 系统保留不确定性，能够继续定位或取证，且不得凭猜测把任一对象标记完成

### Requirement: Changed facts invalidate only affected progress

系统 SHALL 在用户修改目标值或相关对象重建后重新核对受影响的进度，并保持不受影响且证据仍有效的对象进度。

#### Scenario: User changes the second object
- **WHEN** 第一对象已满足且未改变，用户只修改第二对象的目标金额
- **THEN** 第二对象按新值继续核对，第一对象不被覆盖或无依据地重做

#### Scenario: Filling does not prove saving
- **WHEN** 字段显示目标值，但用户要求保存对象且尚未观察到保存结果
- **THEN** 系统可以确认字段值状态，但不得宣称对象保存目标已完成

#### Scenario: Goal scope changes without a value change
- **WHEN** 用户只修改某目标允许操作的范围，字段值保持不变
- **THEN** 该目标旧绑定与完成依据重新确认，独立目标进度保留；旧答案不得覆盖新条件。


### Requirement: Task batches preserve facts without inheriting conclusions

批次替换 SHALL 保留真实执行、用户事实与读回历史，仅取代未执行指令。位置线索、当前语义适用性与完成结论 MUST 分离；新批次不自动证明旧结论有效，批ID变化也不能导致所有业务事实丢失。

#### Scenario: New restriction preserves an unchanged object
- **WHEN** 用户只改变第二对象值并说明第一对象不变
- **THEN** 第一对象位置/历史可作为证据保留，当前适用性按事实确认；不能因新增说明清空线索后把第一对象值写到第二对象。

#### Scenario: Identical value on a newly requested object
- **WHEN** 用户保持值不变但真正换了目标对象范围
- **THEN** 旧对象位置仅作历史，不直接执行或继承完成；依据新页面证据重新确认目标。

#### Scenario: Late effect belongs to superseded instructions
- **WHEN** 已发旧动作的结果在新批次后返回
- **THEN** 结果按真实身份记入历史/对账，不覆盖最新用户要求，也不授权未执行的旧动作。

### Requirement: Local verification distinguishes mechanical facts and semantic outcomes

系统 SHALL 仅在对象/字段归属已确认且仍有效时用机械读回确认精确值；对象归属、结果含义和有效条件的歧义交JEV独立结果问题。局部满足不由Score排名或动作成功推导，批后全局复核属于PLAN。

#### Scenario: Editor closed without saving a new object
- **WHEN** 编辑器取消后原有同值摘要重新出现
- **THEN** 新任务不得被判已保存；新对象真实保存和只填不保存的正常邻例分别按其终点接受。

#### Scenario: Fresh confirmed field needs no planner review
- **WHEN** 已确认当前字段和值/选择态正确且没有未决语义条件
- **THEN** 可据机械事实推进局部任务，无需PLAN逐项复核，不额外强制调用JEV维持调用数。
