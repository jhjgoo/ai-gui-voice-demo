# jev-task-material

## Purpose

定义 JEV 专用 PLAN 对自然语言任务、业务对象、精确备值、真实信息缺口和多轮修订的责任，使员工的零散输入可以变成可验证的任务材料，并防止非法材料或无进展修订触发错误页面执行。

迁移依据：2026-09-23 PLAN/Gate/Dispatch 方案、2026-09-28 恢复及 PLAN 评测方案。现有材料与提示词已实现，但模型语义质量和完整任务验收未闭合，见[归档的恢复 change](../../changes/archive/2026-10-20-jev-recovery-acceptance/proposal.md)。以下是已确认的行为契约，不是本轮产品测试通过声明。

## Requirements

### Requirement: Dedicated semantic planning

系统 SHALL 仅在 JEV 模式调用专用 PLAN 理解需求、组织目标/对象/真实依赖和备值；材料不携带瞬态页面句柄、预设点击路径或页面完成结论。普通 Agent 保持既有 ReAct。

#### Scenario: Separate object outcomes
- **WHEN** 用户要求处理两个可独立验证的对象
- **THEN** 材料保留各自对象、值和结果要求，不把它们合成无归属的值列表，也不把每次点击变成业务目标。

#### Scenario: Action-only goal
- **WHEN** 用户只要求打开一个页面区域
- **THEN** PLAN 可以输出无 valueRefs 的目标，不编造必填内容。

### Requirement: Values and gaps follow user intent

系统 SHALL 保留明确用户值及来源；用户授权生成时由 PLAN 备好具体值，未授权的未知事实保持真实缺口。生产提示词不得含特定票据金额等 case 答案，gap 只阻塞关联目标。

#### Scenario: Authorized estimate
- **WHEN** 用户授权估值且存在足够约束
- **THEN** PLAN 生成相容值并记录生成来源，不把授权句本身写入字段，也不要求固定某个金额。

#### Scenario: Hidden option is not missing user fact
- **WHEN** 用户给出了实体但当前页面尚未展开选项
- **THEN** 系统让 Dispatch 获取页面证据，不因选项暂不可见再次索取同一值。

#### Scenario: Independent ready goal
- **WHEN** 一个目标缺用户事实而另一个已具备材料
- **THEN** 缺口不使整份材料永久进入 PLAN_UNRESOLVED。

### Requirement: Explicit field intent and value provenance

PLAN MUST 在 values 中声明每个待写入页面的值，并由所属目标的 valueRefs 和字段意图显式引用；一个字段意图关联一个值，多选用多个明确意图表达。对象归属、字段含义和值来源可追溯，不能把必需数据只藏在 hints/outcome 中，也不能由执行方通过字符串包含关系猜绑定。同字段的不同目标值须表达为修订或不同对象，不能成为轮流覆盖的指令。动作型目标可以没有字段值；控件名称、格式标点等非待写数据不因此被强制变成 valueRef。

#### Scenario: Value exists only in a hint
- **WHEN** 填写目标所需值只存在于 hints/outcome，而没有 values 声明和显式引用
- **THEN** 材料不能据此产生写入动作；将缺失路径交同一 PLAN 补齐，不能删除用户目标以通过校验。

#### Scenario: Same field meaning on different objects
- **WHEN** 两个对象具有同名字段且目标值不同
- **THEN** 两个字段意图分别关联其对象和值，不能把值交叉组合成任意可选写入；用户修改其中一个值只使相关意图、绑定和读回失效。

#### Scenario: Legacy material lacks explicit binding intent
- **WHEN** 旧材料缺少字段意图，但用户目标和值仍可恢复
- **THEN** 由同一 PLAN 局部归一化并保留无关有效进度，执行层不能静默从说明文本猜字段和值关系。

来源：[Dispatch 方案 4.1～4.2](../../../docs/superpowers/specs/2026-09-24-jev-evidence-dispatch-options.md)、[开发验证计划 JEV-R1](../../../docs/superpowers/plans/2026-09-24-jev-development-validation.md)。引用合法只证明结构一致；语义覆盖仍须真实 PLAN 评测。

### Requirement: Typed validation before dispatch

系统 MUST 在派发前校验结构、引用、依赖与 patch 版本，保留具体错误路径。非法材料只向同一 PLAN 提供定向修复上下文，不转普通页面 ReAct。

#### Scenario: Dangling reference
- **WHEN** 初始材料包含不存在的 valueRef
- **THEN** 该材料不得触发 SDK 执行；修复获得缺失引用路径和原草稿，同事实同错误的重复失败转为保留进度等待。

### Requirement: Versioned local revision

系统 SHALL 通过统一材料更新入口处理有效用户回答与 PLAN patch，只使受影响目标和依赖证据失效。展示包装、暂停继续、revision 单独变化不得视为新事实或阻塞已解除。

#### Scenario: Free answer
- **WHEN** 用户以自然语言补值或授权生成
- **THEN** 回答由同一 PLAN 解释为局部 patch；仅当前有效问题已声明 valueRef 的选项可机械引用。

#### Scenario: Late patch
- **WHEN** 旧 patch 在新用户修改后才返回
- **THEN** baseVersion 不匹配时不得覆盖新事实，未处理回答保留以便重新处理。

#### Scenario: No semantic repair
- **WHEN** patch 只提高 revision 而缺口和内容不变
- **THEN** 系统不得记为有效恢复进展或无休止请求相同 patch。
