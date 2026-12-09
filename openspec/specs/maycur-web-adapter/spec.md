# Maycur Web Adapter

## Purpose

定义面向真实每刻（Maycur）Web 平台的独立 Page Adapter 行为契约，规范页面识别、主表与 Modal/Drawer 活动层事实补充、loading 与可见校验错误提取、高频复合组件原语计划、陌生页面安全降级及 Generic vs Adapter 量化对照验收标准。本能力只补充页面技术事实与机械组件原语，不持有业务会话或代替用户决策。

## Requirements

### Requirement: Maycur Web page detection and unknown page degradation

Maycur Web Adapter SHALL 先判断当前文档是否匹配受支持的每刻 Web 表单宿主特征；在非每刻页面或无法确认宿主结构时 MUST 返回未匹配结果并零副作用退回 Generic DOM 路径，不伪造控件、不阻断正常观察与执行。

#### Scenario: Adapter loads on an unrelated web page

- **WHEN** 宿主加载 Maycur Web Adapter 后在陌生站点或非每刻页面执行观察与动作
- **THEN** Adapter SHALL 不注入任何元素语义补丁、页面级补丁或原语计划，SDK 完整保持 Generic DOM 行为与通过率。

#### Scenario: Maycur page markup drifts partially

- **WHEN** 每刻 Web 某页面仅部分区域匹配已知结构，其余控件采用新结构或未知实现
- **THEN** Adapter SHALL 仅补充命中部分的技术事实，未命中区域继续保留 Generic DOM 原始观察与执行能力，不删除任何已有元素。

### Requirement: Maycur Web page level observation supplement

在匹配的每刻 Web 页面上，Adapter SHALL 补充页面级技术事实，包括当前活动层上下文（主表、Modal、Drawer 或悬浮层）、平台 loading/骨架屏阻塞状态，以及表单可见校验错误摘要；补充结果 MUST 来源于真实可见 DOM 节点，不得把页面错误解释为业务结论。

#### Scenario: Form shows platform loading mask or async spinner

- **WHEN** 每刻页面处于异步加载态（如主表初始化、远程下拉检索或子表 Modal 加载中）且可见平台 loading 指示器
- **THEN** 页面级观察补充 SHALL 将页面状态标记为 `loading`，防止 Agent 在不稳定 DOM 上盲目点击。

#### Scenario: Form displays inline validation errors

- **WHEN** 每刻表单字段下方或顶部存在可见校验错误提示
- **THEN** 页面级观察补充 SHALL 提取脱敏后的可见错误文案进入 `validationErrors`，供上层按真实页面事实决策，而不拦截或改写用户任务。

### Requirement: Maycur Web complex component primitive plans

Maycur Web Adapter SHALL 针对真实基线 trace 证明高频高摩擦的每刻复合控件（以日期/日期范围选择器、城市/远程搜索下拉选择器、顺序 Modal/Drawer 明细交互为首批候选范围）提供结构化语义补充与多步 Core 原语计划；每步原语 MUST 经由 SDK 现有机械执行器与最新观察执行，遵守未派发可回退、已派发或 uncertain 不重放的隔离规则，且禁止硬编码真实业务单据值或风险词规则。

#### Scenario: Composite picker reduces multi-turn round trips

- **WHEN** Agent 对已适配的每刻复合控件（如远程搜索下拉或日期选择器）发出带目标值的交互动作
- **THEN** Adapter SHALL 生成有序 Core 原语计划完成展开、筛选/定位与选择，并返回真实页面读回结果；若尚未派发任何原语即无法定位，则安全回退 Generic 执行。

#### Scenario: Composite picker fails after partial dispatch

- **WHEN** Adapter 原语计划已派发点击展开，后续在弹窗内未找到匹配选项或读回状态为 `uncertain`
- **THEN** SDK MUST 保留已派发结果与最新观察交回上层，不得回退 Generic 重放整步动作。

### Requirement: Generic vs Adapter paired acceptance evidence

Maycur Web Adapter Spike 的验收结论 MUST 建立在真实每刻 Web 典型单据的同条件 Generic 基线 vs Adapter 对照证据之上，并结合本地脱敏 DOM Fixture 回归与 Langfuse 双轨对账；单测通过或 Demo Fixture 改善不得替代真实每刻 Web 收益判定，且报告 MUST 诚实保留所有尝试、失败、退回与未覆盖边界（如 App/H5、M4 人工耗时门槛）。

#### Scenario: Paired run compares baseline and adapter on real Maycur Web

- **WHEN** 在相同真实每刻 Web 单据任务与模型配置下分别运行纯 Generic 模式与开启 Maycur Web Adapter 模式
- **THEN** 验收报告 SHALL 逐项对比任务完成正确性（独立页面终态 oracle）、LLM 轮次、Tool 步数、总耗时、输入/缓存 token 用量与失败重试次数，并记录实际构建与配置身份。
