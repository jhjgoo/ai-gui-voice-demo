# 页面观察与机械执行

## Purpose

为同页 IIFE 提供可追溯的 DOM 观察、当前句柄执行和结果读回契约，使 AgentCore 能依据页面事实决定下一步。延续 M2C 协议去业务化、M2D 动态动作与 Generic DOM Affordance 的有效边界，替代旧 SDK 业务风控和固定动作防重规则；本规格不宣称真实 Maycur 或 App/H5 已验收。

## Requirements

### Requirement: Business Independent Page Runtime

SDK SHALL 只观察、执行并读回技术事实，不依据平台名、业务字段、URL 场景、按钮业务词或历史动作签名判断业务风险、语义防重、任务完成或下一步。智能决策属于 AgentCore，业务动作判断属于独立 Gate；SDK 保留当前句柄、可操作性、浏览器权限与显式授权约束。关联 TCON-ACT-01、TCON-GATE-01～09、R-RAK-02。

#### Scenario: Same label has a legitimate later use

- **WHEN** 新观察中出现可操作的同名按钮且上层再次下发当前句柄
- **THEN** SDK SHALL 按当前 DOM 和显式授权事实执行技术检查，不因曾点击同名目标或按钮含某业务词自行阻断、放行或改选目标。

#### Scenario: Business payload reaches page protocol

- **WHEN** 外部动作携带 selector、XPath、任意 JavaScript、FormSession 或 fieldCode
- **THEN** 协议 MUST 拒绝该输入，不将其解释为页面执行能力。

### Requirement: Composed Observation and Honest Boundaries

观察 SHALL 覆盖同 document DOM、slot、开放 Shadow DOM、可读取的同源 iframe 和 Portal，排除 SDK 自身 UI，掩码密码；名称、value、原生/ARIA 状态、required、真实原生 select choices、结构及 owner 关系只能来自页面证据。不可见、inert 或不可达目标不得广告可执行动作。关联 TCON-DOM-01、TCON-REQ-01。

#### Scenario: Composite control has owned options

- **WHEN** 当前页面包含 combobox、独立 Portal 和同名干扰文本
- **THEN** 观察 SHALL 保留 controls/owns/parent 等可证明关系，选项归属不得仅由名称相同推断；原生 choices 只能来自 select.options。

#### Scenario: Browser hides internal DOM

- **WHEN** 内容位于跨域 iframe、预先存在的 closed ShadowRoot 或 Canvas 内
- **THEN** SDK SHALL 如实保留可观察边界或缺口，不伪造内部元素、可操作句柄或成功；不得改写 attachShadow 以声称观察已存在的 closed root。

### Requirement: Surface Reachability Evidence

SDK SHALL 以 inert、top-layer、布局、遮挡和命中事实确定可达 surface；aria-modal 声明本身不等于背景被阻塞。执行前必须复核当前 surface，不能将局部浮层出现误认为整个页面已导航。

#### Scenario: Nonblocking popover remains open

- **WHEN** 页面出现非阻塞 Portal/popover 且背景控件仍可命中
- **THEN** SDK SHALL 保留仍可达背景动作；若遮罩或 inert 证明背景不可达，则移除其可执行动作。

### Requirement: Per Action Affordance Evidence

SDK SHALL 分别为 click、input、select、scroll、pressKey、focus 输出 native/declared/inferred 来源及封闭枚举证据，availableActions 由 affordances 去重派生。兼容旧 availableActions 的解析可标记 legacy，不得伪装为 native 证据。role、class/data token 或 tabindex=-1 单独不能证明点击能力。

#### Scenario: Structural container also supports clicking

- **WHEN** listbox 或其它结构容器有独立且当前有效的点击证据
- **THEN** SDK SHALL 暴露 click；仅有容器 role 或滚动范围时不得据此虚构 click。

#### Scenario: Inferred tile competes with decorative content

- **WHEN** 无语义节点通过可见、可达、局部命名、命中和边界检查，且有重复结构或独立局部边界证据
- **THEN** SDK SHALL 将其标记为 inferred；纯装饰后代、包含多个独立操作目标的大布局容器不得仅靠文字或 pointer 样式成为目标。

### Requirement: Observation Scoped Opaque Handles

每个执行句柄 SHALL 绑定 documentId、observationId、pageRevision、elementId；同源 frame 区分 document 身份。新观察、document/surface 变化、节点替换或用户接管使旧执行引用失效。稳定 instanceId 只能帮助关联事实，不能代替新句柄执行。

#### Scenario: Target rerenders before dispatch

- **WHEN** 动作引用旧 observation 或已脱离当前 DOM 的节点
- **THEN** SDK SHALL 返回 stale/not-sent 与可取得的新观察，不按名称寻找另一个目标悄悄执行。

#### Scenario: User takes over

- **WHEN** AI 动作窗口外的真实用户修改页面
- **THEN** SDK SHALL 使旧句柄失效并上报接管事实；Generic 恢复只重新观察，不自行恢复整单循环、推导 fieldCode 或覆盖用户值。

### Requirement: Bounded Initial Content Readiness

SDK SHALL 对初次空内容或此前仍 loading 的页面做最长 3 秒有界重扫，超时仍空时诚实报告 loading；已有页面外壳不等于任务所需表单加载完成。AgentCore 的 wait_page 属于独立决策层，不得用 SDK 固定睡眠替代。沿用 TCON-LOAD-01。

#### Scenario: Route changes before form mounts

- **WHEN** URL 已变化但初始观察尚无可操作内容
- **THEN** SDK SHALL 有界等待后重取真实页面；若内容仍未出现则返回 loading，而非声明任务完成。

### Requirement: Checked Mechanical Primitives

每个动作 SHALL 经当前句柄、attached、visible、stable、enabled/editable、滚动及命中检查，再派发和局部读回。点击使用合法自身/后代/明确关联目标的多点命中；输入使用原生 setter 或 contenteditable 事件路径；select 仅用于原生 select 并精确匹配当前选项文本；scroll 读回实际位移；focus 读回真实焦点。pressKey 限 Enter、Space、Escape、Tab 和方向键，不扩展为任意快捷键或 trusted activation。

#### Scenario: Center point is occluded

- **WHEN** 中心点被遮挡但合法内缩点能命中目标或 composed descendant
- **THEN** SDK SHALL 使用可证明的命中路径；所有点均被无关节点遮挡时不得向遮挡者派发动作。

#### Scenario: Custom listbox receives native select request

- **WHEN** 目标是 ARIA listbox 而非原生 select
- **THEN** SDK MUST 拒绝不匹配动作，并保留当前事实供 AgentCore 选择 click/pressKey 等已广告动作。

### Requirement: Dispatch and Effect Are Separate Facts

结果 SHALL 区分 status、dispatch、effect 和新 observation。rejected/stale/blocked/unsupported 的未派发结果为 not-sent；已派发动作不因未观察到效果改写为未发送。ExpectedEffect 仅接受 value、checked/selected/expanded state、scroll 技术条件，不能接受 surface 或业务断言。not-observed 不得触发 SDK 自动重放；普通 click 可为 not-applicable。现协议仍保留 uncertain 兼容/异常表达，不能称其已删除。

#### Scenario: Popup opens without page marker change

- **WHEN** 点击已派发，局部弹层出现而可选 effect 无法证实
- **THEN** SDK SHALL 返回 succeeded/sent、not-observed 及新 observation，不返回 EFFECT_NOT_OBSERVED 失败；AgentCore 使用同次新观察判断任务进展。

#### Scenario: Dispatch outcome cannot be determined

- **WHEN** 动作派发后遇到 document 卸载、接管或无法可靠读回的异常
- **THEN** SDK MUST 保留不确定性，不凭缺失证据断言未执行，不自行重试；上层先核对页面。当前 schema 对未知派发的表达限制记入迁移缺口，不由文档虚构新 wire 字段。

#### Scenario: Current value already matches requested value

- **WHEN** 同一当前 DOM 控件已精确满足请求值或显式局部 ExpectedEffect
- **THEN** SDK MAY 返回 succeeded/not-sent/satisfied 并提供 already-satisfied 技术证据；该短路不得延伸为跨对象、跨历史的业务防重判断。

### Requirement: Controlled Adapter Contribution

受信 Page Adapter SHALL 只补充真实 DOM 控件事实或生成当前 Core 原语计划，不读取任务答案、FormSession 或测试状态，不直接执行 DOM 事件。每步使用最新 observation 并经过同一机械执行路径；只有尚未派发任何原语时才可回退 Generic。生产 Maycur Adapter 未验收不能由 Demo Adapter 代替。

#### Scenario: Adapter partially dispatches then cannot continue

- **WHEN** Adapter 计划已派发至少一个原语，后续无法定位
- **THEN** SDK MUST 保留已有结果并交回上层处理，不返回未处理让 Generic 重做整步。

### Requirement: Explicit Authorization Without Business Inference

SDK SHALL 执行浏览器限制及宿主/受信 Adapter 明确声明的 requiresUserAuthorization，校验授权与当前动作、目标、revision 及有效期的一致性；不得自行解析提交、删除等业务文案决定授权。AgentCore 与独立 Gate 负责动作业务判断，协作问题呈现见 collaboration-interface。

#### Scenario: Authorization outlives the observed page

- **WHEN** 用户授权后页面 revision 或实际动作发生变化
- **THEN** SDK MUST 拒绝过期或不匹配授权，不把一次确认泛化为其它目标或任务的授权。

### Requirement: Terminal batch evidence

每个已接受的批工具请求 MUST 在连接仍可发送时返回一次同 requestId 结果。批执行与恢复观察均失败时 MUST 返回不确定结果，observation 允许为 null，不得伪造新观察或重放动作。stoppedAt SHALL 表示零基停止动作索引：动作失败时指失败项，下一项未发送时指该未发送项；完整完成时省略。

#### Scenario: Execution and recovery observation fail
- **WHEN** 批执行抛错且恢复观察也抛错
- **THEN** 返回一次不确定批结果及 null observation，上层保留未知派发事实并要求新观察。

#### Scenario: Second action fails
- **WHEN** 第一项成功而第二项失败
- **THEN** stoppedAt 为1，用户文案显示第2项，已有结果保留且后续项不执行。

#### Scenario: Gate stops the next action
- **WHEN** 第一项成功后 Gate 阻止第二项
- **THEN** stoppedAt 为1，第二项保持未派发，不能重放第一项。

#### Scenario: A later batch action throws
- **WHEN** 已有动作成功，后续动作在执行或读回中抛错
- **THEN** 批结果保留成功前缀及当前项的不确定结果，停止索引指向当前项，不能退化为从第一项开始的全批未知结果。

#### Scenario: Batch arrives during user takeover
- **WHEN** 接管期间收到批请求，且恢复观察成功或失败
- **THEN** 均返回一次匹配批请求类型的结果；观察失败使用 null，不执行批动作或丢失 requestId。

#### Scenario: Resume after a missing batch readback
- **WHEN** 批回执包含成功前缀及未知结果，但没有最终观察，随后同一任务恢复
- **THEN** journal 保留独立的不完整事务和本批统计，不污染上一事务；恢复不得清除这些事实或伪造观察。候选投影必须保留其未知派发与缺失读回信息。

### Requirement: Adapter failure isolation

单动作与批动作 SHALL 共用受信 Adapter 的原语计划语义；Adapter 补充观察失败不得丢失已获取的 Generic 页面事实。计划异常仅在未派发时可回退 Generic，部分派发后 MUST 保留进展且不得重放。

#### Scenario: Batch needs an adapter plan
- **WHEN** 批中的动作由 Adapter 提供有效原语计划
- **THEN** 按单动作相同路径执行、读回和失败处理。

#### Scenario: Supplement fails
- **WHEN** Adapter 补充观察抛错
- **THEN** 本实例后续采用安全 Generic 观察，返回真实页面事实而非整轮失败。

#### Scenario: Adapter dispatch is uncertain
- **WHEN** Adapter 原语返回 uncertain，无法证明未派发
- **THEN** 保留该不确定结果，不进入 Generic fallback 或重放动作。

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

### Requirement: Adapter manifest validation and page level observation

SDK 加载受信 `PageAdapter` 时 SHALL 校验其结构合法性（支持带 `manifest.id`、`manifest.version`、`manifest.apiVersion` 的声明及现有兼容形态；当声明不兼容的 `apiVersion` 时 MUST 拒绝启用并安全降级回 Generic 路径），并支持可选的页面级观察 Hook（`observePage`）在 Generic 观察之上补充页面阻塞状态（仅可收紧为 `loading`/`blocked` 或保留原态）与可见校验错误摘要。页面级 Hook 抛错时 MUST 按当前 document 禁用 Adapter 并保留完整 Generic 观察结果；Adapter 的加载、命中与降级状态 SHALL 以脱敏技术摘要写入本地诊断。

#### Scenario: Adapter declares an unsupported apiVersion

- **WHEN** 宿主加载的 Adapter 模块声明了不受支持的 `manifest.apiVersion`
- **THEN** SDK SHALL 拒绝激活该 Adapter、记录不兼容诊断原因，并在当前实例全程回退至 Generic DOM 路径。

#### Scenario: Page level observation hook throws an error

- **WHEN** Adapter 的页面级观察 Hook 在真实页面扫描时抛出异常
- **THEN** SDK SHALL 捕获异常、对当前 document 禁用该 Adapter，并返回未受损的 Generic `PageObservation`。

#### Scenario: Adapter supplements loading state and validation errors

- **WHEN** Adapter 的页面级观察 Hook 识别到平台 loading 遮罩或表单可见校验错误
- **THEN** SDK SHALL 将补充状态与去重后的可见错误合并进本次 `PageObservation`，同时保留 Generic 已发现的全部元素与交互区域。

## Migration and Evidence

本能力沿用 M2C/M2D、TCON-DOM-01、TCON-LOAD-01、TCON-ACT-01、TCON-GATE-01～09，不重编号。全文来源与被替代项见 `openspec/migration/sdk-review.md`。静态核对 `src/shared/page-protocol.ts`、`PageRuntime.ts`、`PageAdapter.ts`；本次仅迁移文档，未运行产品测试。跨域/closed DOM、真实 Maycur 复合控件与 App/H5 仍需独立验收。
