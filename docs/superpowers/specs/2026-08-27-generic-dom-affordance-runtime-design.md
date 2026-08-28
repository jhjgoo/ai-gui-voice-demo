# Generic DOM Affordance Runtime 设计

- 日期：2026-08-27
- 状态：待书面评审
- 适用里程碑：M2D 后续通用 DOM 能力收口
- 实现边界：页面内 IIFE
- 研究依据：[通用网页 DOM 可操作性发现与执行策略调研](../../research/2026-08-27-dom-interactability-discovery-and-execution.md)
- 前置设计：[M2D PageController 能力追平设计](./2026-08-26-m2d-page-controller-parity-design.md)

## 1. 背景与问题

当前 Generic Runtime 已能观察并操作原生表单、部分 ARIA 控件、普通点击目标和滚动容器，但仍存在四类结构性问题：

1. `PageRuntime` 将节点发现、活动表面、动作推断、命中测试、事件派发和效果验证压在同一实现中，规则互相影响，修复一个组件容易破坏另一个组件。
2. `availableActions` 只说明“可以尝试什么”，没有说明该动作来自浏览器原生契约、作者声明还是结构推断，AgentCore 无法据此选择更稳的策略。
3. 点击已经派发成功但没有检测到预期 DOM 变化时，结果容易被解释为执行失败，造成等待、盲目重试和错误的重复操作拦截。
4. 当前候选发现依赖少量结构条件，容易漏掉无 ARIA 的卡片、唯一搜索结果、整行入口、Portal 浮层和复合控件内部项。

本设计将通用能力建立在 Web Platform 可观察事实之上，不识别 Maycur、费用、行程、字段编码或任何业务词。Maycur 页面剩余的组件知识由后续 Maycur Page Adapter 补齐，不进入 Generic Runtime。

## 2. 目标与验收原则

### 2.1 P0 目标

P0 需要完成：

1. 以逐动作 `Affordance` 取代单一“元素是否可操作”判断。
2. 遍历当前 document、open Shadow DOM 和同源 iframe 的 composed tree。
3. 建立活动 surface stack，正确处理原生 Modal、自定义 Dialog、Popover、Portal 和遮挡关系。
4. 以通用证据发现 native、declared 和 inferred 三类动作候选。
5. 统一执行前检查、滚动、稳定性、多点命中、派发和新 observation 返回。
6. 将“机械派发结果”和“DOM 效果是否可见”分开，不再把 `not-observed` 当作点击失败。
7. 增加通用 `pressKey`，支持 ARIA 复合控件的标准键盘交互。
8. 让 AgentCore 消费动作证据和结构关系，失败后重新观察、重新规划，不盲目重放旧动作。
9. 建立 fixture 与 benchmark，用实测数据校准发现率、动作成功率和端到端完成率。
10. 将现有 `/runtime` 升级为可切换原生基线与复杂 DOM 的攻防靶场，并让 Agent、Scripted 在 Generic 与 Adapter-assisted 两种执行配置下使用同一完成条件。

### 2.2 成功标准

以下是首轮工程验收线，不是当前实测结论：

| 指标 | P0 目标 |
| --- | --- |
| 支持页面中的可操作目标召回率 | ≥ 90% |
| 输出动作候选准确率 | ≥ 92% |
| 单步机械动作成功率 | ≥ 95% |
| 错误点击率 | ≤ 5% |
| 典型 6–10 步 fixture 任务自动完成率 | ≥ 75% |

真实 Maycur 页面只用于手工回归和 Adapter 需求采样，不作为 Generic Runtime 写入站点规则的理由。Generic Runtime 在 IIFE 支持范围内的端到端自动化率预期为 75%–88%；该区间必须由 benchmark 校准。

## 3. 非目标与硬边界

P0 不包含：

- Maycur selector、class token、字段名、表单编码或业务词规则；
- Maycur Page Adapter、Maycur Task Compiler 或 Component Driver 的实现；
- 将 Demo Page Adapter 仿真包当作生产 Maycur Adapter，或把它打入正式 SDK IIFE；
- CDP、浏览器扩展、Playwright 注入、桌面自动化或视觉模型；
- closed Shadow DOM、跨域 iframe、Canvas 内部元素和浏览器 chrome；
- 依赖 trusted user activation 的上传、剪贴板、支付、弹窗等动作；
- 监听器枚举、React Fiber 私有属性或框架版本探测；
- 任意 selector、XPath 或 JavaScript 从 AgentCore 直达页面执行；
- 原始模型隐藏思维链的展示。

遇到上述边界时，Runtime 必须返回明确的 `unsupported` 或 `blocked`，交还用户，而不是猜测成功。

## 4. 方案选择

### 4.1 采用：证据驱动的逐动作 Affordance

每个元素分别声明它对每种动作的证据：

```ts
type PageActionType =
  | 'click'
  | 'input'
  | 'select'
  | 'scroll'
  | 'pressKey'
  | 'focus'

type Affordance = {
  action: PageActionType
  source: 'native' | 'declared' | 'inferred'
  evidence: ActionEvidence[]
}
```

同一节点可以原生可滚动、由 ARIA 声明可选择、同时由结构推断可点击。动作证据彼此独立，不再把整个元素压成 `definite/candidate` 或一个无法解释的浮点置信度。

### 4.2 不采用：扩大 selector 和 role 白名单

继续添加 `role=listbox`、class 包含 `item` 或某个组件 selector，只能修复已知页面；它会把业务页面实现泄漏到 SDK，并持续制造新的例外。

### 4.3 不采用：直接复制 Page-Agent PageController

Page-Agent 的 observation version、hit test、原生 setter 和 Agent 重新观察值得借鉴，但其控制器协议、执行环境和宽松候选规则与本项目不同。直接引用会同时引入不需要的依赖和安全边界。本项目只复用经过验证的实现方式，不复制 package。

### 4.4 延后：视觉或浏览器级执行

视觉定位能覆盖 Canvas、跨域内容和 DOM 极度缺失的页面，但引入截图、坐标、模型成本和宿主权限问题。只有 Generic Runtime benchmark 证明 DOM 上限后，再建立独立视觉 fallback，不在 P0 混合两套定位真相。

## 5. 总体架构

P0 保留 `PageRuntime` 作为唯一对外门面，只做最小内部拆分：

```text
PageRuntime
├── DOM Observation：composed tree、surface、结构和 affordance
├── DOM Action Executor：preflight、scroll、hit test、dispatch、local verification
└── Runtime Safety：handle revision、用户接管、日志和协议转换
```

实现时最多新增两个内部模块：

- `DomObservation.ts`：负责一次 observation 内的遍历、命名、surface 和 affordance 输出；
- `DomActionExecutor.ts`：负责针对已有 handle 的机械执行与证据返回。

`PageRuntime.ts` 保留 document/revision 生命周期、协议适配、用户接管和日志编排。P0 不引入 DI 容器、规则注册中心、插件市场或只有一个实现的公共接口。

## 6. 页面与元素模型

### 6.1 一次性句柄

`ElementHandle` 继续以 `documentId + observationId + pageRevision + elementId` 标识一次 observation 中的节点。任何新 observation、document 变化或用户接管都会使旧 handle 失效。

同源 iframe 为其子 document 分配独立 `documentId`，并在 observation 中保留 frame 父子关系。跨域 iframe 只输出可见 frame 容器及 `unsupported` 边界，不尝试读取内部 DOM。

### 6.2 Composed tree

观察器按以下顺序建立 composed tree：

1. 当前 document 普通 DOM；
2. slot 分配后的 composed children；
3. open ShadowRoot；
4. 同源 iframe 的子 document；
5. Portal/Popover 等仍在 document 中但视觉位于上层的节点。

SDK 自己的 Shadow DOM root 始终排除。节点保留 parent/child、`owns`、`controls`、`labelled-by` 和 frame 关系，供 AgentCore 理解复合控件，不把关系文本转换成业务字段。

页面内注入的 IIFE 无法事后观察已经存在的 closed ShadowRoot，也无法可靠判断普通 host 是否包含 closed root。Core 不得为此改写 `Element.prototype.attachShadow` 等宿主原型，也不得伪造 `CLOSED_SHADOW_ROOT` 可见性。观察器只为平台实际暴露的边界（例如不可读的跨域 iframe）建立 `unsupportedBoundary`；closed root 内部节点既不枚举，也不广告 affordance。若任务因此缺少可执行目标，Agent 只能依据可观察到的缺口交还用户。

### 6.3 Surface stack

Surface 表示当前可能接收用户输入的视觉层，而不等于某个固定 role。观察器按可证明事实建立有序 stack：

1. 原生 `dialog.showModal()` / top-layer 行为和 inert 背景是强阻塞事实；
2. Popover、可见 Portal、自定义 Dialog 和遮罩通过 rect、z-order、hit test、focus 与背景遮挡组合识别；
3. `aria-modal=true` 仅是 declared evidence，不单独证明背景不可操作；
4. 只有背景被 inert、遮罩命中或多点 hit test 证明不可达时，才过滤背景动作；否则背景元素仍可保留。

每个元素记录所属 surface。执行前重新验证 surface 和命中关系，避免旧浮层关闭后继续点击旧 handle。

## 7. Affordance 协议

### 7.1 证据来源

| 来源 | 定义 | 示例 |
| --- | --- | --- |
| `native` | HTML/CSSOM 提供可验证的动作契约 | button click、input、原生 select、真实 overflow scroll |
| `declared` | 作者通过 ARIA、tabindex、DOM property 表达动作意图 | `role=option`、`aria-expanded`、`onclick` property |
| `inferred` | 多个通用结构事实支持一次可回退尝试 | 重复卡片、命名局部 tile、可命中整行入口 |

`ActionEvidence.kind` 使用封闭枚举，P0 至少包含：

- `native-element`
- `native-editable`
- `native-scroll-range`
- `aria-widget-role`
- `aria-interaction-state`
- `tab-focusable`
- `onclick-property`
- `pointer-cursor`
- `active-surface`
- `hit-test-contained`
- `repeated-sibling-group`
- `named-local-boundary`

证据只描述技术事实。class 和 `data-*` 可以用于计算结构相似度或输出 debug 信息，但不能因 token 含 `item`、`button`、`city` 等词直接产生动作。

### 7.2 Native 发现

最低覆盖：

- `button`、`a[href]`、`summary`、label 对应控件：`click`；
- `input`、`textarea`、`contenteditable`：`input`、`focus`；
- 原生 `select`：`select`、`focus`；
- checkbox/radio：`click`、`focus`；
- 有真实 overflow range 的元素：对应方向 `scroll`。

动作输出仍受 disabled、readonly、inert、visibility 和 surface 约束。

### 7.3 Declared 发现

ARIA widget role 输出其标准动作假设与状态，不把 role 当浏览器成功保证：

- button/link/tab/menuitem/treeitem/option：`click`、必要时 `pressKey`；
- combobox/textbox：`focus`、`input`、`pressKey`；
- listbox/menu/tree/grid：保留容器关系、focus 与 scroll；只有容器自身另有证据时才输出 click；
- `aria-selected/checked/expanded/disabled/controls/activedescendant` 作为状态和关系证据。

单独的 `tabindex=-1`、`aria-hidden=true`、class 或任意 `data-*` 不构成点击证据。

### 7.4 Inferred 发现

无语义节点必须先通过共同守卫：

1. attached、可见、非 inert，且位于当前可达 surface；
2. 有紧凑名称或直接文本；
3. 至少一个内缩采样点命中自身或 composed descendant；
4. 不是另一个已知动作目标的纯装饰后代；
5. 不包含多个相互独立的动作目标；
6. 不是占据大部分页面且无局部边界的布局容器。

通过共同守卫后，至少满足一个证据模式：

- 与可见 sibling 结构相近、文本不同，形成重复 item/card/row 组；
- onclick、tab focus、pointer cursor 或 ARIA interaction state 形成一致作者线索；
- 节点具有名称、局部 rect 和独立视觉边界，hit test 证明事件落在该局部区域。

单例搜索结果和整行入口可由第三种模式进入 inferred，不再强制要求重复 sibling。inferred click 仍是可回退尝试，不能自动用于绕过现有不可逆动作确认边界。

### 7.5 兼容迁移

`affordances` 成为新协议的事实来源；`availableActions` 在一个协议兼容期内由 `affordances.map(action)` 去重派生。AgentCore 优先读取 `affordances`，旧 Demo 和日志仍可读取 `availableActions`。完成所有调用方迁移后再单独删除兼容字段，本里程碑不同时做删除。

## 8. 动作执行模型

### 8.1 统一流水线

所有外部动作经过同一流水线：

```text
resolve handle
→ attached/current
→ visible
→ stable
→ enabled/editable
→ scroll into reachable area
→ receives events
→ dispatch
→ local verification
→ fresh observation
```

动作不允许从 AgentCore 直接携带 selector 或 JS，也不允许 Adapter 绕过该流水线。

### 8.2 稳定和滚动

- stable 使用两个连续 animation frame 的 rect 采样，位置和尺寸差均不超过 1 CSS px；最长等待 300ms，超时返回 `blocked/ELEMENT_NOT_STABLE`，不引入全局固定 sleep；
- 目标不在可点击区域时，优先滚动最近且有实际 range 的祖先，再回退 `scrollIntoView`；
- 滚动后重新计算 rect、surface 和 hit test；
- scroll 只有在 scroll position 实际变化时返回局部效果满足，否则 `rejected/SCROLL_NOT_MOVED`。

### 8.3 多点命中

点击依次采样中心与少量内缩点。命中节点必须是目标自身、目标的 composed descendant，或由 label/controls 明确关联的原生目标。若所有点都被无关节点遮挡，返回 `rejected/ELEMENT_NOT_INTERACTABLE`，并附带遮挡证据。

wrapper 内的 span/svg 命中属于合法后代，可作为实际 event target；不能因为中心点落在文本子节点就拒绝 wrapper。

### 8.4 动作原语

- `click`：沿现有 React 可接收的 pointer/mouse/click 路径派发一次，不重复触发 click；
- `input`：使用原生 value setter 或 contenteditable 文本路径，派发 input/change，并回读；
- `select`：只直接操作原生 select；自定义 listbox 使用 click/pressKey 组合；
- `pressKey`：支持 Enter、Space、Escape、Tab 和 Arrow 系列，目标可选；
- `scroll`：支持页面或已证明有 range 的容器；
- `focus`：保留为内部能力和兼容动作，不鼓励 Agent 单独规划无业务进展的 focus。

拖拽、文件上传和 trusted activation 在 P0 返回 unsupported。

## 9. 结果语义

执行结果必须分离三类事实：

```ts
type PageActionResult = {
  status: 'succeeded' | 'rejected' | 'stale' | 'blocked' | 'unsupported'
  dispatch: 'sent' | 'not-sent'
  effect: 'satisfied' | 'not-observed' | 'not-applicable'
  observation: PageObservation | null
  evidence: ExecutionEvidence
}
```

- `succeeded + sent`：preflight 通过且动作已经派发；
- `effect:satisfied`：value、checked、selected、expanded、focus 或 scroll 等局部效果可证明；
- `effect:not-observed`：动作已经派发，但预期 DOM 变化尚不可证明；这不是失败；
- `effect:not-applicable`：普通 click 没有可靠的局部后置条件；
- `rejected + not-sent`：disabled、readonly、遮挡、动作类型不匹配或滚动无位移等可证明失败；
- `stale + not-sent`：handle 已过期或节点已被替换；
- `blocked/unsupported + not-sent`：用户接管、安全边界或 IIFE 权限上限。

每个结果都带同次 fresh observation；只有 document 已卸载、跨域导航已经发生等无法再观察的异常才允许 `observation:null`。现有 `uncertain` 只在协议迁移期解析，新的执行器不再生成含糊的 uncertain。

`ExpectedEffect` 是 AgentCore 的可选观察提示，不是点击成功的硬门槛。即使 effect 未观察到，只要 dispatch 已发送，就不能自动补做同一原子动作。

## 10. AgentCore 消费规则

AgentCore 的工具描述和循环按以下规则调整：

1. 选择目标时优先 native，其次 declared，最后 inferred；但任务语义与当前 surface 始终优先于简单排序。
2. 只能请求目标 affordance 中存在的动作；自定义 listbox 不再发送原生 `select`。
3. `succeeded` 后读取结果携带的新 observation 决定下一步，不能因 `not-observed` 立即重复原动作。
4. `stale` 后只重新观察和重新规划，不复用旧 handle。
5. `rejected` 后允许一次基于新事实的不同策略，例如 click 改为 pressKey、滚动真实容器或选择内部 option。
6. 同一逻辑目标、同一动作、同一失败码连续两次后进入 `waiting_user`；handle 变化本身不能伪装成不同失败。
7. `unsupported`、trusted activation 或可观察到的跨域 iframe 边界直接请求用户接管；预先存在的 closed Shadow DOM 不伪造边界或内部目标，只能依据可观察到的任务缺口交还用户。

过程面板只展示简短可验证摘要，例如“识别为 ARIA option”“点击已派发，页面变化未立即确认”“目标已更新，正在重新观察”。不展示或伪造模型隐藏思维链。

## 11. 用户接管与 Safety Gateway

- AI 动作窗口外的真实用户输入继续使当前 observation 失效；
- 用户接管后 Generic Runtime 只允许重新观察，不自动恢复被中止的整单脚本；
- 密码、隐藏 SDK UI、不可逆动作确认和现有消息来源校验保持不变；
- 证据等级不能绕过安全规则，native click 也不代表可以自动提交或删除；
- debug 日志记录 affordance、采样点、命中节点、dispatch、effect 和耗时，不将 debug 策略混入正式结果语义。

## 12. 性能策略

P0 先保证正确性，再通过 benchmark 限定成本：

1. 一次 observation 只读取必要 computed style、rect 和 ARIA 状态，并在本轮缓存；
2. 先做廉价 DOM/visibility 过滤，再对候选做 hit test 和结构比较；
3. 文本和元素数量设置上限，优先保留 active surface 和可操作节点；
4. MutationObserver 只作为 revision 失效和诊断信号，不把任意 mutation 当作动作成功；
5. 不在 P0 建立长期 DOM 镜像或复杂增量 patch 协议；只有全量 observation 超过预算后再单独设计。

基准页的 P95 observation 时间和元素数量分布必须记录为基线，但不在没有测量前写死一个任意毫秒门槛。

## 13. Adapter 扩展缝

本里程碑固定生产 Adapter 边界，并只实现一个 fixture-scoped 的 Demo Page Adapter 来验证该边界：

- **Maycur Page Adapter** 位于浏览器侧，识别 Maycur 组件、surface、loading 和可见错误，并将复杂 DOM 归一化为逻辑控件；它不持有 `FormSession`。
- **Maycur Task Compiler** 位于服务端 Scripted 路径，将 `FormSession` 编译为页面意图；它不直接操作 DOM。
- **Component Driver** 位于 Page Adapter 内部，为 CityPicker、DatePicker、Select、Subform 等组件族生成受控动作计划。
- **Demo Page Adapter** 只识别本项目 adversarial fixture 的自定义组件，用于仿真 Page Adapter 和 Component Driver 的协作方式；它不得进入正式 IIFE 构建产物，也不代表 Maycur 适配已经完成。

未来 Adapter 只能通过两条缝参与：

1. 在 Generic observation 之上补充或归一化平台事实，同时保留原始证据和 handle 可追溯性；
2. 将组件意图编译成 Core 已支持的动作原语和后置条件，由 Core 的 Safety Gateway 与 Executor 执行。

Adapter 不直接派发 DOM 事件。只有在尚未执行任何原子动作时，组件计划才可返回“未处理”并降级 Generic Runtime；一旦执行过任一原子动作，就必须由同一计划依据新 observation 收口，不能让 Generic Runtime 重做。

该边界使 Generic Runtime 保持无业务侵入，也为 Maycur 的“最后几公里”提供可独立发布、可测试的增强点。

本节取代 2026-08-19 Platform Adapter 设计中“Adapter 直接 `execute()` DOM 动作”的部分；旧设计的受信加载、独立发布和失败隔离原则继续有效。服务端现有 Demo Maycur FormSession parser 是 Maycur Task Compiler 的前身，不等同于浏览器侧 Maycur Page Adapter。

## 14. `/runtime` 攻防靶场

### 14.1 页面场景

不新增第二套 Demo 应用。现有 `/runtime` 继续承载同一张费用表单，通过 URL 参数选择 DOM 实现：

```text
/runtime?fixture=baseline&adapter=off
/runtime?fixture=adversarial&adapter=off
/runtime?fixture=adversarial&adapter=demo
```

- `fixture=baseline`：保留当前原生 input、select 和 dialog，作为基础回归；
- `fixture=adversarial`：保持相同字段、候选值和完成条件，只替换为复杂、非原生组件；
- `adapter=off`：只使用 Generic DOM Affordance Runtime；
- `adapter=demo`：在相同 SDK Core 上启用 Demo Page Adapter；
- 无参数时默认 `fixture=adversarial&adapter=off`，优先暴露通用能力缺口。

Demo Page Adapter 由 `/runtime` 宿主集成通过本地受信 dynamic import 注入，URL 参数只选择已编译的 `off/demo` 配置；AgentCore 不能提供模块 URL。`baseline + adapter=demo` 不列入固定回归矩阵，因为它不能提供额外设计信息。页面只显示当前 fixture 与 adapter 状态，不增加独立的实验控制台。

### 14.2 Adversarial 组件矩阵

复杂场景保持一条真实、连续的填单路径：

| 逻辑字段/动作 | Adversarial DOM 实现 | 主要验证点 |
| --- | --- | --- |
| 报销标题 | React controlled input，输入后局部重渲染 | native setter、回读、stale handle |
| 法人实体 | 自定义 combobox + Portal listbox | surface、controls/owns、option 选择 |
| 费用承担部门 | 可展开 tree/treeitem | declared action、pressKey、层级关系 |
| 项目 | 异步搜索 + 虚拟列表 | 重新观察、真实滚动容器、虚拟项替换 |
| 币种 | 无 ARIA 的命名卡片组 | inferred click、重复结构、错误点击控制 |
| 添加费用明细 | 无原生 button 的命名 tile | 单例局部边界、hit test |
| 明细容器 | 自定义 Modal + 遮罩，不使用 `<dialog>` | active surface、Portal、背景阻断 |
| 费用类型 | 无语义重复卡片 | inferred 候选与文本选择 |
| 日期 | 自定义 date picker + grid | 打开后重观察、grid/cell、pressKey/click |
| 金额 | 格式化 controlled input | value setter、格式化后的局部验证 |
| 说明 | `contenteditable` | 通用文本输入与回读 |
| 保存明细 | 短暂 loading，关闭 Modal 并重渲染列表 | 动作已派发、异步效果、新 observation |

open Shadow DOM、同源 iframe 和跨域 iframe 不硬塞入主填单路径；它们继续由专用浏览器 fixture 覆盖，避免把 Demo 变成脱离真实业务页面的组件陈列页。

### 14.3 两种规划方式、一条执行主干

未来生产形态和 Demo 仿真保持同构：

```text
Scripted: FormSession → Demo Task Compiler → PageIntent ┐
                                                        ├→ Page Adapter / Component Driver
Agent:    自然语言 → LLM → PageIntent                  ┘  → SDK Core → 页面
```

- Agent 和 Scripted 的区别只存在于 PageIntent 之前；
- Scripted 不再写死目标一定是原生 `select`，也不保存 CSS selector 或旧 handle；
- Demo Task Compiler 负责把 Demo FormSession 转为“设置字段、选择候选、打开/保存明细”等页面意图；
- `adapter=off` 时，通用 Scripted Executor 根据当前 affordance 将 PageIntent 分解为 click/input/select/pressKey/scroll；
- `adapter=demo` 时，Agent 与 Scripted 共同复用 Demo Page Adapter 的归一化控件和 Component Driver；
- Component Driver 只生成 SDK Core 动作原语和后置条件，不直接调用 React state、DOM selector、测试 API 或 `dispatchEvent()`；
- 任一原子动作执行后都必须读取 fresh observation，Adapter 不得返回未处理并让 Generic Runtime 重做。

Demo Page Adapter 可以了解 adversarial fixture 的组件结构，正如未来 Maycur Page Adapter 可以了解 Maycur 组件；它不能读取 FormSession、任务文本或预期答案。这样才能独立测量 Adapter 带来的执行提升，而不是让脚本模式走隐藏捷径。

### 14.4 统一完成契约

所有固定回归使用同一份输入数据和完成条件：

- 主表字段值全部等于预期 FormSession；
- 费用明细数量、类型、日期、金额和说明一致；
- 明细 Modal 已关闭，页面不存在可见 validation error；
- 最终提交按钮未被自动触发；
- 任务状态到达 ready-for-submit，而非仅“最后一个动作已发送”。

E2E 可以读取 Demo 应用内部 state 进行确定性断言，但该 state 不进入 PageObservation、不暴露给 AgentCore，也不能被 Scripted Runner 或 Adapter 访问。用户可见页面同时展示最终值，便于手工验收。

### 14.5 固定回归矩阵

P0 只保留六条有区分度的路径：

| Fixture | Adapter | Agent | Scripted | 目的 |
| --- | --- | --- | --- | --- |
| baseline | off | 必跑 | 必跑 | 基础协议与表单回归 |
| adversarial | off | 必跑 | 必跑 | Generic Runtime 能力上限 |
| adversarial | demo | 必跑 | 必跑 | Adapter uplift 与完整生产链路仿真 |

每次运行记录完成状态、动作数、重新观察次数、rejected/stale 次数、用户接管次数和总耗时。`adapter=demo` 必须达到相同完成契约，且不得比 `adapter=off` 增加技术失败；动作数和耗时只记录基线，不在没有数据前设置伪精确门槛。

Scripted 六条中的三条路径进入默认 CI。Agent 三条路径由确定性模型桩覆盖循环和协议回归，并由真实模型 opt-in E2E 在里程碑验收时执行；真实模型调用不进入每次 PR 的默认 CI，避免把网络、配额和模型波动误判为 DOM 回归。

## 15. 测试与 Benchmark

### 15.1 Fixture 家族

至少建立以下无业务 fixture：

1. 原生表单：button、link、input、textarea、select、checkbox、radio、details；
2. ARIA 复合控件：combobox/listbox/option、menu、tree、tabs、grid；
3. 无语义候选：重复卡片、唯一结果、整行入口、嵌套图标和纯展示文本；
4. Surface：原生 dialog、自定义 modal、popover、portal、非阻塞浮层和遮罩；
5. DOM 边界：open Shadow DOM、slot、同源 iframe、跨域 iframe 占位；
6. 动态行为：虚拟列表、重渲染 stale、动画中目标、异步 popup、遮挡变化；
7. 编辑行为：React controlled input、contenteditable、只读、disabled、输入回读失败；
8. 负例：大布局容器、装饰文本、不可见节点、SDK 自身 UI、trusted activation。

### 15.2 测试分层

- 协议测试：affordance/evidence、pressKey、新结果语义和兼容字段；
- 单元测试：surface、composed relation、候选守卫、命中点和 failure code；
- 浏览器集成测试：真实事件、React setter、Shadow DOM、iframe、Portal、虚拟列表；
- AgentCore 测试：not-observed 不重放、stale 重规划、两次同因失败才等待用户；
- E2E：6–10 步通用表单任务，验证活动日志和最终 DOM；
- Demo matrix：执行第 14.5 节六条路径，验证统一完成契约和 Generic/Adapter 差异；
- 手工 Spike：真实 Maycur 页面只采集失败类型、耗时和 Adapter 候选，不反向污染 fixture。

### 15.3 指标采集

每个 fixture 标注真实可用动作集合，自动计算：

- discovery recall：应被发现的动作中实际输出比例；
- candidate precision：输出动作中实际可执行比例；
- mechanical success：dispatch 后局部机械结果成立比例；
- false click：点击了标注为纯内容或错误 surface 的比例；
- task completion：端到端任务无需人工接管完成比例；
- latency：observe、preflight、dispatch、fresh observation 的 P50/P95。

指标按 native/declared/inferred 和 fixture 家族拆分，避免总平均掩盖某类控件退化。

## 16. 实施切片与迁移顺序

书面规格确认后，实施计划按 TDD 拆为以下纵向切片：

实施采用三方隔离：SDK/AgentCore、Demo/Adapter 仿真、P0 Benchmark 分别由不同子代理负责。SDK 子代理不得读取 adversarial React 与 Demo Adapter 源码；Demo 子代理只能消费公开 Page Protocol/Page Adapter 契约，不得修改 SDK 启发式；Benchmark 子代理不参与前两条实现，只允许通过浏览器、公开协议和验收 state 做黑盒标注与回测。三条 Track 顺序集成，文件所有权不重叠；主代理只负责公共契约、集成和最终需求审计。

1. 固化当前 baseline 行为，补齐无语义卡片、surface、Shadow DOM、iframe 和结果语义的失败测试；
2. 扩展协议：`affordances/evidence`、`pressKey`、`dispatch/effect`，保留 `availableActions` 兼容；
3. 在同一 `ExpenseForm` 上实现 baseline/adversarial 两种 DOM 表现和统一 Completion Contract；
4. 提取 DOM Observation，完成 composed traversal、surface stack 和逐动作证据；
5. 提取 DOM Action Executor，完成稳定性、滚动、多点 hit test 和统一结果；
6. 改造 AgentCore 消费证据、fresh observation 和重复失败语义；
7. 将现有 Demo Scripted Runner 收敛为 Demo Task Compiler + 通用 PageIntent 执行，删除对控件原生类型的硬编码假设；
8. 实现仅供 fixture 使用的 Demo Page Adapter 和最少 Component Driver，并验证 Agent/Scripted 共用；
9. 建立 benchmark runner，执行六条固定路径、记录指标并修正 inferred 规则；
10. 执行全量协议、单元、浏览器集成和 E2E 回归，更新 M2D 验收文档。

每个切片都先写一个能证明当前缺陷的失败测试，再提交最小实现。不得在同一切片顺手实施 Maycur Adapter、视觉 fallback 或删除兼容字段。

## 17. 完成定义

满足以下条件后，Generic DOM Affordance Runtime 才算完成：

1. 协议、Runtime、AgentCore 和协作面板统一使用新结果语义；
2. fixture 家族覆盖全部 P0 页面边界，并输出分层 benchmark；
3. 达到第 2.2 节验收线，或对未达项提供可复现数据和明确降级边界；
4. SDK 构建产物不包含 Maycur selector、字段名或业务规则；
5. `not-observed` 不再触发错误失败或自动重复点击；
6. closed Shadow DOM 不伪造可见性或内部 affordance；跨域 iframe、Canvas 和 trusted activation 等可观察边界能明确交还用户；
7. Maycur Adapter 可以在不修改 Core 协议语义和 Safety Gateway 的前提下接入。
8. `/runtime` 可稳定切换 baseline/adversarial 和 off/demo adapter，并通过第 14.5 节六条固定路径。
9. Demo Page Adapter 不进入正式 IIFE 构建产物，且 Agent/Scripted 不存在直接读取 Demo state 或调用组件内部 API 的捷径。
10. 构建输出测试能证明 Demo Page Adapter 只存在于 Demo 宿主 bundle，AgentCore 不能远程选择或注入 Adapter 模块。
