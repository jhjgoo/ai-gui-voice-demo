# Spec Delta

## ADDED Requirements

### Requirement: Evidence based interaction region observation

SDK SHALL 为当前可观察的复合交互提供通用区域边界、成员及可取得的活动依据。区域事实 MUST 来自当前 composed DOM、原生弹层状态、布局边界、实际焦点及显式 controls/owns 关系，不能从业务文字、网站、组件 class、目标值或历史意图推断。最近独立弹层内的网格、导航、标题和确认控件 SHALL 能作为同一区域被上层观察；双网格不得只报告其中一组。

可执行成员和 owner SHALL 引用当前 observation 中同 document 的真实节点；额外静态上下文不提供执行句柄。唯一 owner 不可证明时保持未知。`labelled-by` 不证明包含，当前焦点或可见性不等于字段归属。隐藏、inert、不可达或不可观察内容 MUST NOT 被伪造成可执行候选。

#### Scenario: Portal contains grid and navigation
- **WHEN** 可见 Portal 的独立边界内包含网格、外围导航和标题
- **THEN** 区域事实保留三者及当前活动依据，即使它们分属不同周行或没有 optionFor；不需要站点 Adapter 或日期文案规则。

#### Scenario: Conflicting owners and misleading labels
- **WHEN** 多个控件同名或 controls/owns 同时指向区域，且无法证明唯一 owner
- **THEN** 区域可以保留真实成员但 owner 未知；SDK 不按邻近、同名、最后一次点击或 z-index 选择业务字段。

#### Scenario: Native interactive table without an explicit grid role
- **WHEN** 当前原生 table 的子节点已有可执行能力，但表格没有显式 grid 角色
- **THEN** SDK SHALL 以当前表格结构建立复合区域候选，使用同样的独立弹层边界与活动事实；不得新增动作能力或从表格推断日期含义，普通业务表格仍受相同展示预算。

#### Scenario: Nested or unavailable surfaces
- **WHEN** 区域包含独立嵌套弹层，或目标位于跨域 frame、closed shadow、隐藏或未渲染部分
- **THEN** 保持独立边界并如实报告可观察范围，不沿标签关系合并、不制造缺失成员。

### Requirement: Region metadata preserves executable capabilities

区域描述 SHALL 是可选、向新服务端后向兼容的观察事实；不改变原动作原语、句柄有效期或共享对象身份。静态标题、禁用单元格及其他仅供上下文的节点 MUST 保留无动作状态，不能因为区域展示而成为可点击或可输入目标。

#### Scenario: Context-only member is included
- **WHEN** 为完整区域提供一个静态标题或没有可执行能力的禁用单元格
- **THEN** 上层能读取其当前内容与状态，但不能通过该成员获得新的执行能力。

#### Scenario: Legacy observation is received
- **WHEN** 新服务端收到没有区域扩展的旧 SDK 观察
- **THEN** 原协议仍可解析并维持原执行语义，缺失活动依据保持未知；不得将旧观察默认为已经具备完整区域保证。
