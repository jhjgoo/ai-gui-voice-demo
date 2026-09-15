# M2D：通用 PageController 能力追平与可靠执行设计

- 日期：2026-08-26
- 状态：已确认，待用户审阅后进入实施计划
- 前置：M2a 零侵入 Runtime、M2b 浮动协作入口、M2C 的协议去业务化与有限恢复边界，以及 [Page-Agent 与 Midscene SDK 页面能力调研](../../research/2026-08-25-page-agent-midscene-sdk-capability-research.md)

## 1. 结论与目标

M2D 将 SDK 的通用 DOM 感知和原子操作能力追平 Page-Agent 的成熟路径，并补齐本项目为远程 AgentCore 所必需的“可验证执行”闭环。它不把 Page-Agent 作为运行时依赖，不复制其浏览器内 LLM loop，也不把任何表单或平台业务语义放进 SDK。

目标链路保持不变：

```text
FormSession ──> FormExecutionCore / Platform Adapter ─┐
用户任务 ─────> AgentCore（服务端 ReAct）───────────────┼──> PageAction + ExpectedEffect
                                                       │
SDK PageController <── PageObservation / PageActionResult ── 宿主同一 document DOM
```

- **SDK**只观察真实 DOM、执行通用原子动作、验证可由 DOM 判断的技术事实。
- **AgentCore**选择动作、给出通用后置条件、决定重观察/重规划/询问用户；SDK 不内置 LLM 或重试策略。
- **FormExecutionCore / Platform Adapter**只在服务端把 `FormSession` 编译为通用动作；不得将字段编码、费用类型、平台选择规则传入 SDK。

M2D 的直接验收问题是：面对原生控件、ARIA 复合控件、可点击结构容器和滚动容器时，AgentCore 能得到完整、无业务污染的页面事实；动作失败时能获得可解释结果与新观察，而不是把任何失败吞成 `task.failed` 或伪装成功。

## 2. 范围与非目标

### 2.1 本期范围

1. 自有 `SameDocumentController` 的 DOM 抽取、可见性、可操作性、点击、输入、原生选择、滚动和焦点能力对齐 Page-Agent 的算法与测试思路。
2. 结构化 `PageObservation`：节点关系、状态、可用动作与滚动事实均来自当前 DOM。
3. 原子动作 `click | input | select | scroll | focus`，以及 AgentCore 提供的通用 `ExpectedEffect`。
4. Dialog/Modal 的 active surface、同 document 的开放 Shadow DOM、stale handle 与用户接管后的重新观察。
5. 可恢复失败分类和 AgentCore 有界 ReAct 恢复。
6. Debug 模式持续输出证据，便于真实 Maycur 页面 Spike 排查，但不改变正式运行路径。

### 2.2 明确不做

- SDK 内 LLM、Prompt、推理循环、隐藏思维链、`execute_javascript`、CSS selector 或任意脚本执行；
- 跨域 iframe、嵌套 iframe、多 Tab、跨路由持久自动化、浏览器扩展能力；
- 截图、坐标点击、Canvas、Native App 或 Midscene 多模态定位；
- 平台 selector、Maycur 特例、字段映射、`FormSession`、附件上传、自动提交或删除规则；
- 键盘导航和自由 `Enter`/快捷键输入。`focus` 仅作为低风险原子动作，后续如有真实页面证据再单独扩展键盘能力。

视觉能力后置是有意的边界：普通 JS SDK/书签无法可靠取得受控截图或产生真正用户事件。等宿主明确提供浏览器扩展、Native WebView 或 CDP 一类能力后，另立视觉 Spike；M2D 不以视觉兜底掩盖 DOM 执行问题。

## 3. 借鉴边界：Page-Agent 是行为基线，不是依赖

以 Page-Agent 固定提交 [`d02db1e`](https://github.com/alibaba/page-agent/tree/d02db1ee7c41f5315beda88bab2fe935c580f662) 的 `page-controller` 为主要行为基线：

- [DOM/ARIA 发现](https://github.com/alibaba/page-agent/blob/d02db1ee7c41f5315beda88bab2fe935c580f662/packages/page-controller/src/dom/dom_tree/index.js#L699-L957)；
- [点击的命中校正](https://github.com/alibaba/page-agent/blob/d02db1ee7c41f5315beda88bab2fe935c580f662/packages/page-controller/src/actions.ts#L64-L125)；
- [原生 setter 与富文本输入降级](https://github.com/alibaba/page-agent/blob/d02db1ee7c41f5315beda88bab2fe935c580f662/packages/page-controller/src/actions.ts#L131-L232)；
- [原生 select](https://github.com/alibaba/page-agent/blob/d02db1ee7c41f5315beda88bab2fe935c580f662/packages/page-controller/src/actions.ts#L238-L254)；
- [指定容器滚动](https://github.com/alibaba/page-agent/blob/d02db1ee7c41f5315beda88bab2fe935c580f662/packages/page-controller/src/actions.ts#L275-L417)。

实现选择遵循以下顺序：现有 Runtime 已等价的最小实现保留；缺口选择性移植或改写同一算法；若移植源码则保留 MIT 版权声明；每一处差异均由本项目的协议、用户接管或测试所必需。不得为了“完全追平”引入 Page-Agent 的 `PageAgentCore`、Panel 或依赖树。

Midscene 的价值仅作为后续视觉能力的参考：它的截图定位和重规划策略适用于 DOM 不能表达的界面，但不是 M2D 的默认路径，更不能成为本期失败时的隐式降级。

## 4. 页面事实模型

### 4.1 三类节点是描述，不是静态权限

每轮 `observe` 从当前页面建立临时索引。节点可以同时具备多种属性；`availableActions` 才是 SDK 对当前轮可执行动作的唯一权威。

| 节点类别 | 用途 | 常见例子 | 关键规则 |
| --- | --- | --- | --- |
| 直接操作节点 | 承载选择、输入、切换或打开动作 | button、link、input、`option`、`menuitem`、`tab` | 有 DOM 证据时暴露对应动作。 |
| 结构节点 | 表达复合控件/父子关系和状态 | listbox、menu、tree、grid、tablist、dialog | 不能仅因 role 推断不可点击；若有原生标签、`tabindex`、事件、pointer cursor 或命中证据，也可暴露 `click`/`focus`。 |
| 滚动节点 | 提供受限区域内的导航能力 | overflow 容器、全屏 Modal 内容区 | 基于 CSS 与实际溢出判断 `scroll`，不以 ARIA role 推断。 |

因此，`role=listbox` 是语义容器，`role=option` 才是通常的选择目标；但 listbox 若自己具备点击证据仍会得到 `click`。同理，menu/menuitem、tree/treeitem、grid/cell、tablist/tab、combobox/popup 与 dialog/内部控件都保留其真实层级和动作证据，而不是按 role 硬编码“容器不可操作”。

### 4.2 `PageObservation`

`PageObservation` 仍是一轮、同一页面版本的只读快照，所有 `ElementHandle` 只在该版本内有效。为控制体积，索引应包含直接操作节点、复合结构节点、可滚动节点及其必要父节点；不导出整个 DOM。

```ts
type AvailableAction = 'click' | 'input' | 'select' | 'scroll' | 'focus'

type PageElement = {
  handle: ElementHandle
  tagName: string
  role?: string
  accessibleName?: string
  parentHandle?: ElementHandle
  relation?: 'contains' | 'owns' | 'controls' | 'labelled-by'
  value?: string
  state?: {
    disabled?: boolean
    readOnly?: boolean
    checked?: boolean
    selected?: boolean
    expanded?: boolean
    required?: boolean
    activeDescendant?: string
  }
  availableActions: AvailableAction[]
  scroll?: { x: boolean; y: boolean; atStart: boolean; atEnd: boolean }
  choices?: Array<{ text: string; value: string; disabled: boolean }>
}

type PageObservation = {
  page: PageIdentity
  state: 'ready' | 'loading' | 'blocked'
  content: string
  elements: PageElement[]
  validationErrors: Array<{ message: string }>
}
```

`choices` 仍只来自原生 `<select>.options`，是 DOM 事实。自定义 listbox/menu/tree/grid 的项目以子节点 handles 表示，不能将某个平台业务候选伪装成 `choices`。`aria-activedescendant` 只回传当前 DOM 属性值，不能凭空推导子项。

### 4.3 发现、可见性与 active surface

观察器使用可组合的真实证据，而非单一 selector：原生表单/链接/按钮、`contenteditable`、ARIA role、`tabindex`、内联事件属性、已注册的事件线索、pointer cursor、可滚动性和可访问名称。它还必须：

1. 排除 SDK 自己的 Shadow DOM、`hidden`、`inert`、`aria-hidden=true`、不可布局或禁用节点；
2. 递归读取同 document 的**开放** Shadow Root；closed Shadow Root 不可观察，必须如实缺失；
3. 识别最前的可见 `dialog[open]` 或 `aria-modal=true` 作为 active surface；存在时不枚举背景目标；
4. 使用 `aria-labelledby`、原生关联 label、`aria-label`、name/title/placeholder 与可见文本产生名称；无名称则不猜；
5. 根据 overflow 计算容器可滚动性和边界，而不是根据 `listbox`、`dialog` 等 role 假定可滚动。

任何 Modal 开闭、页面标记变化、用户接管或重新观察都会使旧 handle 失效。

## 5. 原子动作与通用后置条件

### 5.1 `PageAction` 与 `ExpectedEffect`

AgentCore 下发一个通用动作，可附加一个只描述 DOM 技术事实的后置条件。`ExpectedEffect` 不是业务断言、selector 或字段映射；它不能包含“费用类型”“单据字段”等领域语言。

```ts
type ExpectedEffect =
  | { kind: 'value'; target: ElementHandle; equals: string }
  | { kind: 'state'; target: ElementHandle; key: 'checked' | 'selected' | 'expanded'; equals: boolean }
  | { kind: 'scroll'; target?: ElementHandle; moved: 'x' | 'y' | 'either' }

type PageAction =
  | { type: 'click'; target: ElementHandle; expectedEffect?: ExpectedEffect }
  | { type: 'input'; target: ElementHandle; value: string; expectedEffect?: ExpectedEffect }
  | { type: 'select'; target: ElementHandle; value: string; expectedEffect?: ExpectedEffect }
  | { type: 'scroll'; target?: ElementHandle; direction: 'up' | 'down' | 'left' | 'right'; amount: number; expectedEffect?: ExpectedEffect }
  | { type: 'focus'; target: ElementHandle; expectedEffect?: ExpectedEffect }
```

`select` 只用于原生 `<select>`，并按当前 `choices[].text` 精确匹配。ARIA option、menuitem、tab、checkbox 与 radio 都使用 `click`；可直接读取的状态变化可附加 `state` 后置条件。弹窗、下拉层及业务结果由下一轮 observation 判断。`focus` 不触发键盘事件，也不隐式提交。

### 5.2 动作执行语义

| 动作 | 最小可靠路径 | 成功验证 |
| --- | --- | --- |
| click | 滚入可视区 → hover/pointer/mouse 序列 → 以 `elementFromPoint()` 校正实际命中节点 → focus → click | 事件未被技术层拒绝；`ExpectedEffect` 仅回传 DOM 证据。 |
| input | 对 input/textarea 用 native value setter；发 `beforeinput`、`input`、`change`、`blur`；contenteditable 先走同一路径，失败才以 `execCommand` 降级 | 回读目标 value/text；后置条件仅回传 DOM 证据。 |
| select | 原生 selectedIndex setter + input/change | 当前选中项文本精确等于请求值。 |
| scroll | 对目标或其最近可滚动祖先滚动；无 target 时为页面；方向与量明确 | 比较实际 `scrollTop/scrollLeft` 位移，未移动不能报成功。 |
| focus | 滚入可视区后调用 focus | `document.activeElement` 或开放 Shadow Root 的 active element 与目标一致。 |

点击容器时的命中校正是通用事件兼容措施，不代表“点击容器即可选择子项”。AgentCore 要选择 listbox 项时必须下发 option handle；若点击容器实际命中子项，结果仍由后置条件和新观察验证。

### 5.3 结果协议

`PageActionResult` 统一回传新 observation（`uncertain` 除外），并增加通用后置条件的证据：

```ts
type PageActionResult =
  | { status: 'succeeded'; message: string; observation: PageObservation; effect?: 'satisfied' | 'not-observed' }
  | { status: 'rejected'; message: string; failure: { code: FailureCode }; observation: PageObservation }
  | { status: 'stale'; message: string; observation: PageObservation }
  | { status: 'blocked'; message: string; observation: PageObservation }
  | { status: 'uncertain'; message: string; observation: null }

type FailureCode =
  | 'OPTION_NOT_AVAILABLE'
  | 'ELEMENT_NOT_INTERACTABLE'
  | 'ELEMENT_TYPE_MISMATCH'
  | 'VALUE_NOT_APPLIED'
  | 'SCROLL_NOT_MOVED'
  | 'FOCUS_NOT_APPLIED'
```

- `succeeded`：原子动作已派发。若提供 `ExpectedEffect`，`effect` 为 `satisfied` 或 `not-observed`；后者不能否定已执行的动作。
- `rejected`：SDK 可证明技术动作未完成，例如未找到 option、输入回读失败或滚动未移动。
- `stale`：目标来自旧 observation 或已与当前 surface/DOM 脱离。
- `blocked`：通用安全策略或既有用户确认边界阻止动作；SDK 不执行。
- `uncertain`：动作可能产生部分副作用但 DOM 无法可靠判定；绝不自动重试。

未提供 `ExpectedEffect` 时，SDK 只验证该原子动作的最小技术结果；不推断业务是否“填写正确”。

## 6. AgentCore 的有界恢复

SDK 不作任何业务重试。AgentCore 收到结果后执行下列状态机：

```text
succeeded + satisfied/无 effect → 继续当前任务
succeeded + not-observed → 读取同一结果的新 observation，判断上一步目标后决定下一步；不得因此自动重放原动作
rejected  → 将失败码、后置条件证据和新 observation 写入工具历史 → LLM 重规划
stale     → 重新 observe → LLM 用新 handle 重定位
blocked   → waiting_user
uncertain → waiting_user，明确告知副作用不确定
```

恢复护栏：

1. 同一逻辑动作（动作类型、目标语义、值和 observation 版本）最多自动尝试一次；收到 `rejected` 后不得原样重放。
2. 同一目标连续两次可恢复失败，停止自动恢复并进入 `waiting_user`；不把用户协作问题升级为无限 LLM 调用。
3. `stale` 只允许重新观察和重新定位，不允许沿用旧 handle。
4. `blocked` 与 `uncertain` 永不自动重试；只能等待用户操作或新的明确任务。
5. Scripted validation 与 Agent inference 共用相同 `PageAction`/结果协议。前者只可依据新 observation 重定位同一个已编译意图，不能修改 `FormSession` 值。

过程面板仅展示可验证摘要：观察、目标、动作、结果、后置条件是否满足、重新观察或等待用户。它不展示原始模型隐藏推理链。

## 7. 安全、兼容与扩展边界

- 继续掩码密码值、排除 SDK UI，并保留用户接管使旧 handle 失效。
- SDK 只识别原生技术风险和既有显式确认边界；不以费用、单据或平台关键词阻断/放行 DOM 操作。
- 不接收 selector、XPath、任意 JavaScript 或平台自定义动作，避免 AgentCore 绕过 observation 和审计链路。
- M3 Platform Adapter 可以在服务端将 `FormSession` 编译为动作，也可以提供按需加载的 web driver；driver 必须仍输出/消费通用 `PageAction`、`PageObservation` 与 `PageActionResult`，不得改写 SDK 核心协议。
- 开放 Shadow DOM、同 document Modal 属于 M2D；closed Shadow DOM、跨域 iframe 和视觉定位均以“不可观察/不可执行”如实返回，而非猜测成功。

## 8. 验收与测试

### 8.1 Controller 与协议测试

1. 原生 input/textarea/select/checkbox/radio、`contenteditable`、button/link 的观察与动作回读。
2. `aria-labelledby`、`aria-activedescendant`、disabled/readOnly/expanded/selected、开放 Shadow DOM 与 SDK 自身 Shadow DOM 排除。
3. listbox 与 option、menu 与 menuitem、tree/treeitem、grid/cell、tablist/tab、combobox/popup、dialog/内部控件都保留层级；只有 DOM 证据决定每个节点的 `availableActions`。
4. 可点击 card/容器能得到 `click`；只可滚动的容器只得到 `scroll`；两者兼具时同时得到两个动作。
5. 点击命中校正、React value setter、富文本降级、指定容器滚动及实际位移、focus 回读。
6. `ExpectedEffect` 的 value/state/scroll 三类观测证据；未观察到效果仍为 `succeeded + not-observed`，不产生 failure code。
7. 旧 handle、Modal 切换、用户接管均返回/导致 `stale`，而不是点击旧目标。

### 8.2 AgentCore 与端到端验收

1. 首次错误点击 listbox 容器或错误 option 后，Core 收到真实节点和新 observation，改选当前 option 并继续。
2. 点击可操作结构容器、打开 Modal、在 active surface 内输入/保存、回到主表的同 document 流程可连续执行。
3. 输入后后置条件未满足会携带新 observation 作为 `succeeded + not-observed`；容器滚动未移动和同一操作连续两次技术失败才分别按 `rejected` 和 `waiting_user` 处理，不出现静默 `task.failed`。
4. Scripted validation 将预设 `FormSession` 编译为同一动作协议；Agent inference 对用户任务实时选择 DOM handle；SDK 构建产物不含平台、字段或费用业务字符串。
5. 真实 Maycur 页面手工 Spike 以 debug 日志输出 observation、目标 evidence、命中校正、动作结果和失败码；它是人工验收，不将真实模型结果写进 CI。

## 9. 完成标准与文档关系

M2D 完成时，SDK 的页面能力以 Page-Agent 的 DOM 可靠性为基线，同时保留本项目的零业务协议、浮动协作入口、用户接管和远程 AgentCore 边界。可复合控件不再因静态 role 漏掉 option 或错误禁用容器；原子动作都有可解释技术结果；AgentCore 能在有限边界内恢复而不陷入重复调用。

本设计承接 M2C 中尚未覆盖的 PageController 可靠性演进。M2C 的 V3 协议剥离、`FormSession` 服务端化和基本结果分类仍是有效前提；其历史设计与计划不删除、不回写。后续仅以本 M2D 设计生成新的实施计划，避免两份计划同时驱动同一 Controller 改造。
