## ADDED Requirements

### Requirement: Effective goal constraints survive planning and revision

专用PLAN SHALL 将影响当前目标合法操作、对象范围及用户终点的条件保留为可被执行决策消费的当前目标约束及来源；不能只留在历史任务摘要，也不能将其当成待填字段或凭空缺口。普通Agent保持既有ReAct。

#### Scenario: Initial user restriction
- **WHEN** 用户要求修改对象并限制操作范围或要求只填写不保存
- **THEN** PLAN保留对应目标的有效条件，值与约束分开；执行决策获得这些条件。

#### Scenario: Partial patch preserves or replaces constraints
- **WHEN** 用户修改某目标的约束，或旧格式patch只修改值
- **THEN** 显式新约束替换旧约束，显式空集合撤销，省略约束字段保留已有条件；无关目标不受影响，过期patch拒绝。

#### Scenario: Legacy material compatibility
- **WHEN** 已有材料没有独立目标约束字段
- **THEN** 系统仍能读取已有格式，不凭空编造约束；新PLAN按当前合同输出，完整语义覆盖由真实模型与用户需求验证。
