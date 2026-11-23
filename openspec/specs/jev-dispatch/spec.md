# jev-dispatch

## Purpose

约束 JEV 在当前任务材料与实时页面能力之间自主推进子目标的行为，保持动作选择、目标完成、内容生成和技术恢复的职责清晰，并使候选覆盖、执行读回和模式隔离可以独立核验。

来源为 2026-09-21 共享动作索引、2026-09-23 角色分离及 2026-09-28 恢复契约。具体参数裁剪、可信对象进度增量已暂挂，见[归档索引](../../changes/archive/README.md)，不视为已部署优化；A/B/C 是实验方案，不是新增产品模式。恢复实验须先建立新的 current change，关联原未完成任务和证据，不改写原归档结论。

## Requirements

### Requirement: Shared complete action index

服务端 SHALL 保留当前观察的完整 PageActionIndex，并为 Agent 与 JEV 生成各自投影；别名、scope 和候选映射必须属于同一观察版本，结构父子关系不依赖遍历顺序。

#### Scenario: Large page projection
- **WHEN** 一页目标超过一次模型请求容量
- **THEN** 完整索引保留所有合法目标，投影提供覆盖/扩展记录；不得静默 top-K 丢弃正确候选或因为容量直接切普通 Agent。

#### Scenario: Stale scope
- **WHEN** 模型返回不属于当前动作空间的 scope ID
- **THEN** 系统不得执行该引用，保留诊断并使用新观察重建选择。

### Requirement: Bounded autonomous action selection

Dispatch SHALL 基于一个当前可推进目标、相关页面结构和已有备值选择动作，执行后从 SDK 读回继续，无需 PLAN 逐字段复核。JEV 只选择封闭候选，实际新内容由 PLAN 生成。

#### Scenario: Dynamic control
- **WHEN** 打开菜单后出现新的下拉或编辑表面
- **THEN** Dispatch 从新观察生成候选并继续当前目标，不能重放旧句柄或要求 PLAN 预写整个点击脚本。

#### Scenario: Missing new content
- **WHEN** 页面推进需要材料中没有的内容
- **THEN** Dispatch 提供目标和缺口回到同一 PLAN 局部修订；不会让 JEV 凭空生成文本。

### Requirement: Semantic binding precedes value execution

Dispatch MUST 先由 JEV 为字段意图判定匹配并建立绑定，再以该意图显式引用的值构造写入动作；SDK 只提供能力和对象/控件事实，不能按业务词代选。绑定关联 document、对象实例、字段意图和值修订，句柄从当前观察解析。只有绑定仍有效、当前目标唯一且机械能力兼容时，才可确定性执行已绑定写入；裁剪成一个候选不构成语义匹配证据。

同名新对象、行重排、页面重建或值修订后 SHALL 核对绑定同一性；无法证明时重新绑定，不按 label 复用，也不因任意 DOM revision 变化无差别重问所有绑定。未绑定的相关字段保留待判断，不能永久剪掉。

#### Scenario: Only visible field is incompatible
- **WHEN** 当前仅有一个可见字段，但不能确认它匹配当前对象的字段意图
- **THEN** 不直接写入；可拒选并补充观察，候选数量为一不能代替绑定判断。

#### Scenario: Fresh binding permits deterministic write
- **WHEN** 已确认绑定仍属于当前对象、意图和值修订，最新观察可唯一解析目标且能力兼容
- **THEN** 可用已备值构造确定性写入并读回，不为维持 JEV 调用次数重复问同一绑定题；普通句柄和授权校验仍生效。

#### Scenario: Recreated object with the same label
- **WHEN** 页面重建了同名对象且无法确认与历史绑定是同一实例
- **THEN** 旧绑定和句柄不能继续写入，重新定位/绑定；其他仍可证明有效的绑定保留。

来源：[Dispatch 方案 4.2](../../../docs/superpowers/specs/2026-09-24-jev-evidence-dispatch-options.md)、[开发验证计划 JEV-R2](../../../docs/superpowers/plans/2026-09-24-jev-development-validation.md)、[参数价值方案 5.3](../../../docs/superpowers/specs/2026-09-28-jev-parameter-business-value-optimization.md)。参数实验不得削弱此绑定前提；不是固定要求额外增加一种题型。

### Requirement: Completion and action choices are separate

系统 SHALL 区分目标状态、候选选择、无适用候选和观察覆盖；complete/no_match/more 不与真实页面动作竞争同一道动作题。独立可行性判断不得被当作 Gate。

完成判定 SHALL 独立于下一动作选择；不得把每轮 goal_state 作为强制前置门槛。完成证据不足本身不能阻断可独立判定适用性的下一动作，但“尚未完成”也不能反向证明任意动作适用。状态题频率由证据与实验确定，不写死成每动作一次。

#### Scenario: No applicable action
- **WHEN** 当前候选都不能推进目标
- **THEN** 系统能够拒选、扩展观察或报告阻塞，不能强迫选择第一项；无适用候选不等于全任务完成。

#### Scenario: Dependent questions
- **WHEN** 动作问题依赖目标状态问题的答案
- **THEN** 先处理状态再生成动作请求，不假装同批独立问题看到了彼此答案。

#### Scenario: Completion unknown but next action supported
- **WHEN** 暂不能确认子目标完成，但当前证据足以独立确认某个下一动作适用
- **THEN** Dispatch 可选择该动作并读取结果，不因完成题 uncertain 停止所有推进，也不要求 PLAN 逐项复核。

#### Scenario: Neither completion nor action is supported
- **WHEN** 完成状态未确认，当前证据也不能支持任何候选动作
- **THEN** 继续取证或按恢复归属报告阻塞，不把“还没完成”当作盲选动作的许可。

来源：[Dispatch 方案 5.6](../../../docs/superpowers/specs/2026-09-24-jev-evidence-dispatch-options.md)、[开发验证计划 JEV-R2](../../../docs/superpowers/plans/2026-09-24-jev-development-validation.md) 中移除每轮强制 goal_state 的约定。

### Requirement: Readback governs progress

系统 SHALL 区分请求发送、SDK 成功、效果读回、字段满足与对象保存；只有关联当前目标的完成证据才推进已完成状态，最终结果汇总全部目标及真正未解缺口。

#### Scenario: Search is not selection
- **WHEN** 搜索文本写入成功但实体尚未选定
- **THEN** 不得因此将选择实体的目标记为完成。

#### Scenario: Unknown effect
- **WHEN** 动作已发送但响应或即时读回不确定
- **THEN** 先观察对账；不能盲重发，也不能将未知直接解释为业务失败或重复风险。

### Requirement: Recovery follows failure ownership

系统 SHALL 将材料缺口交 PLAN、低置信或观察缺失交证据恢复、服务故障交技术恢复；保持进度并提供可继续等待，不隐式把 JEV 整单切换普通 ReAct。

#### Scenario: Low confidence
- **WHEN** 合法 provider 答案低于采纳标准
- **THEN** 刷新或扩展相关证据并重建候选；无新证据不重复相同请求，独立目标仍可推进，否则等待用户。

#### Scenario: Provider unavailable
- **WHEN** provider 超时或限流且有界技术重试未成功
- **THEN** 明确保留进度与技术原因；不得调用 PLAN 修网络、伪造 JEV 调用或声明完成。

#### Scenario: User chooses Agent
- **WHEN** 用户明确选择改用 Agent
- **THEN** 先对账未知执行效果，再按独立执行选择处理；此后完成不计 JEV 自主成功。
