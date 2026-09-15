# 通用网页 DOM 可操作性发现与执行策略调研

- 调研日期：2026-08-27
- 范围：HTML / WAI-ARIA / DOM 与 CSS 标准和官方文档、Chrome 与 React 官方资料，以及 Page-Agent、Midscene 官方源码与文档。
- 目的：为零业务侵入的 Web SDK 定义一套可解释的 DOM 发现与操作边界；它必须覆盖“无 ARIA 的 React 委托卡片”这类常见实现，但不能把具体站点、业务名或 CSS class 写进 SDK。

## 结论先行

不能从 DOM 中**证明**“任意可见文本都能点击”。浏览器标准并未提供页面脚本枚举其他代码通过 `addEventListener()` 注册的监听器的 API；React 又把大量事件统一委托到根容器，而非逐项挂在卡片 DOM 节点上。因此，`<div class="...">差旅报销单</div>` 没有 role、`tabindex`、内联 handler 或 `cursor:pointer` 时，SDK 既不应断言它“不可点”，也不能断言它“已知可点”。

正确的通用模型不是给整个元素打一个“可点 / 不可点”标签，而是为**每一种动作**记录证据来源。同一节点可能“原生可滚动、ARIA 声明可选择、结构上疑似可点击”，这些事实不能压成一个总置信度：

| 证据来源 | 含义 | 例子 | SDK 行为 |
| --- | --- | --- | --- |
| **浏览器原生（native）** | HTML / CSSOM 提供了可直接验证的动作契约。 | `<button>` 的 click、input 的 fill、原生 select 的 select、实际有溢出的容器的 scroll。 | 输出对应动作；执行前仍做 actionability check。 |
| **作者声明（declared）** | ARIA、`tabindex`、handler property 等表达了作者意图，但浏览器不保证作者实现完整。 | `role=option/tab/button`、`aria-expanded`、`onclick` property。 | 输出带声明证据的动作假设；执行后验证状态或重新观察。 |
| **结构推断（inferred）** | 没有标准动作契约，但多个非业务技术事实共同支持尝试。 | 可命中的重复卡片、独立命名 tile、`cursor:pointer` 与结构分组。 | 只输出与证据匹配的候选动作，不用浮点置信度伪装确定性。 |
| **内容（content）** | 只有文本或布局，不足以形成任何动作假设。 | 说明文字、普通 section、纯展示单元格。 | 保留结构与文本，不输出动作。 |

执行层只承诺**机械派发是否成功**。派发成功但没有立即可观测到预期页面变化时，返回 `succeeded + effect:not-observed + latestObservation`；Agent 根据新事实决定下一步。`rejected` 只表示目标已经失效、不可见、被遮挡、禁用、输入回读失败、滚动未移动等可证明的技术失败。这个边界既避免“成功点击被误报失败”，也避免把业务结果判断偷偷塞回 SDK。

## 1. DOM 的硬边界：为什么不能靠监听器发现“真正可点”

### 1.1 DOM 没有标准的已注册监听器枚举接口

`addEventListener()` 是向 `EventTarget` 注册 callback 的 API；标准 API 提供注册和移除，不提供“列出其他代码已注册 listener”的读取接口。[DOM Standard：`EventTarget` / event listener](https://dom.spec.whatwg.org/#interface-eventtarget)

Chrome DevTools Console 的 `getEventListeners()` 是 DevTools 的 console utility，不是页面 JavaScript 可依赖的 Web Platform API。[Chrome DevTools 文档](https://developer.chrome.com/docs/devtools/console/utilities/#geteventlisteners) 因而以下做法都不能成为 SDK 的通用发现前提：

- 查找 `onclick`：它只看得到 HTML attribute 或 DOM property，查不到 `addEventListener`；
- monkey-patch `addEventListener`：只能看到 patch **之后**的注册，可能破坏宿主、遗漏框架已初始化 listener，也不能可靠还原委托关系；
- 读取 React 私有属性、fiber 或 framework class：版本和构建产物相关，违反零侵入和跨框架目标。

### 1.2 React 委托进一步说明“节点无 listener”并不等于不可点击

React DOM 的官方源码 `listenToAllSupportedEvents(rootContainerElement)` 为 root container 注册各类原生事件，再在合成事件系统中分发；卡片子节点没有各自 listener 是正常现象。[React `DOMPluginEventSystem.js`](https://github.com/facebook/react/blob/main/packages/react-dom-bindings/src/events/DOMPluginEventSystem.js#L432-L461)

因此，真实 Maycur 卡片的结构：

```html
<div class="receipt-enter-modal-receipt-item">
  <span>差旅报销单</span>
</div>
```

没有原生或作者声明的动作证据，只能生成 `source: inferred` 的 click 动作假设，不能因为“没有 listener 被看见”过滤掉。反过来，也不能仅因 class 含 `item` 就声称它确定可点。

### 1.3 ARIA 有语义契约，但不会替应用附加行为

WAI-ARIA 定义 role / state / property 的无障碍语义；作者仍要实现对应的键盘交互和状态管理。以 button 为例，ARIA APG 明确给出了 Space / Enter 激活约定。[ARIA button pattern](https://www.w3.org/WAI/ARIA/apg/patterns/button/)

所以 `role=button` 是高质量的**作者声明证据**，不是浏览器自动附加 click 行为的保证。SDK 可为它输出 `click` 动作假设，并在执行时做命中测试、disabled 检查和结果观察；不能仅凭 role 宣布“操作必然有效”或“业务动作已经完成”。

## 2. 发现策略：先确定活动表面，再分层输出节点

### 2.1 第 0 层：建立一次 observation 的可用页面树

对每个 observation 生成短生命周期 handle（`documentId + observationId + elementId`），不要把 selector 或 DOM 引用跨 observation 当作稳定身份。这个原则与 Page-Agent 每轮重建 DOM tree 并以本轮索引执行的做法一致。[Page-Agent `PageController.getBrowserState`](https://github.com/alibaba/page-agent/blob/main/packages/page-controller/src/PageController.ts#L125-L218)

过滤不可达节点时，使用**多个**浏览器事实，而非一个 CSS selector：

1. `hidden`（实际未渲染）、`inert`、disabled/readonly（按操作类型）是拒绝或降级的强事实。`inert` 使子树不可聚焦且不接收用户输入。[HTML Standard：inert subtrees](https://html.spec.whatwg.org/multipage/interaction.html#inert-subtrees) **更正：不能仅因 `aria-hidden=true` 拒绝操作。** 它只将节点从 accessibility tree 排除，并不等价于 CSS 隐藏、`inert` 或 `disabled`；若其仍可见且可命中，仍可能收到 pointer 事件。[WAI-ARIA APG：隐藏与暴露内容](https://www.w3.org/WAI/ARIA/apg/practices/hidden-and-exposed/)
2. 检查 layout：非空 `getClientRects()`、`display !== none`、`visibility !== hidden`、有效 `pointer-events`。CSS `pointer-events:none` 会让命中测试穿透该元素。[MDN：`pointer-events`](https://developer.mozilla.org/en-US/docs/Web/CSS/pointer-events)
3. 检查 viewport / 可滚动祖先；不在 viewport 的元素可以作为“可滚至”候选，但不可直接宣称当前可点击。CSS overflow 与 `scrollHeight > clientHeight` 是滚动能力的技术事实。[MDN：`overflow`](https://developer.mozilla.org/en-US/docs/Web/CSS/overflow)
4. 以 `document.elementsFromPoint()`/`elementFromPoint()` 验证采样点上最上层命中元素。它返回 viewport 坐标处的顶层元素，适合发现被遮挡的目标或点击落在内部 icon/span 的情形。[MDN：`elementFromPoint`](https://developer.mozilla.org/en-US/docs/Web/API/Document/elementFromPoint)

`aria-hidden` 不该替代视觉可见性判断：它描述 accessibility tree 暴露，而 CSS/layout 和 hit test 才回答“鼠标/触摸能否落到这里”。反之，视觉可见并不意味着它在当前 modal 上层、也不意味着可接收 pointer。

### 2.2 第 1 层：收集原生契约与作者声明

输出下列节点及其*真实可用操作*：

| 证据类别 | 发现规则 | 操作，而非业务语义 |
| --- | --- | --- |
| HTML 原生 | 未禁用的 `button`、`a[href]`、`input`、`textarea`、`select`、`summary`、`label`、`details`。HTML 规范定义 interactive content 类别。[HTML Standard：interactive content](https://html.spec.whatwg.org/multipage/dom.html#interactive-content) | click / input / select / focus；`select` 仅适用于原生 `<select>`。 |
| 可编辑 | `contenteditable` 或原生可编辑控件。 | input，执行后回读 value/text。 |
| ARIA widget | `button`、`link`、`tab`、`option`、`menuitem*`、`checkbox`、`radio`、`switch`、`combobox`、`textbox`、`treeitem` 等，并同时输出 `aria-selected/checked/expanded/disabled/controls/activedescendant`。 | 按 widget 的 APG 键盘/选择契约决定 click、focus、input 或键盘动作；不把 container 与 item 混为一谈。 |
| 显式作者线索 | `tabindex >= 0` 搭配 action role，或可读取的 `onclick` property。 | 记录为 declared click；单独的 `tabindex=-1`、class 或任意 `data-*` 不是可点击证明。 |

无障碍名称应按 Accessible Name and Description Computation 规则从 `aria-label`、`aria-labelledby`、关联 label 与文本内容计算，并同时保留原始 role / 状态；它是页面提供的事实，不是 SDK 推导出的“费用类型”。[AccName 1.2](https://www.w3.org/TR/accname-1.2/)

### 2.3 第 2 层：显式建模复合控件和容器，而不是硬编码 role 黑名单

role 描述的是语义和关系，不能决定“容器永远可点 / 永远不可点”。SDK 应保留 parent/child relation 和 container metadata，并分开给容器与内部项取证：

| 结构 | 默认发现与操作原则 | 安全边界 |
| --- | --- | --- |
| `dialog` / `alertdialog` | 原生 `dialog.showModal()` 进入 top layer 且令同 document 其余部分 inert，可将其作为强 active-surface 边界；自定义 `role=dialog[aria-modal=true]` 仅是语义线索，仍须以命中/遮挡事实判断。 | dialog 本身不是“提交”按钮；只有自身有独立点击证据时才提供 click。APG modal dialog 要求焦点被约束在 dialog 中。[HTMLDialogElement `showModal`](https://developer.mozilla.org/en-US/docs/Web/API/HTMLDialogElement/showModal)；[ARIA modal dialog pattern](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/) |
| `tablist > tab > tabpanel` | `tab` 是切换目标；`tabpanel` 是内容关系/潜在滚动容器，内部控件与卡片独立发现。 | 不因在 tabpanel 中就给所有文本增加动作。APG 明确 tab 激活、tabpanel 关联的角色分工。[ARIA tabs pattern](https://www.w3.org/WAI/ARIA/apg/patterns/tabs/) |
| `listbox > option` / `menu > menuitem` / `tree > treeitem` / `grid > row/cell` | 优先暴露 child option/item/cell；同时保留 listbox/menu/tree/grid 的焦点、active descendant、overflow 与 scroll 能力。 | container 只有具备单独证据时才提供 click；比如可展开的 combobox / listbox 并非“不可操作”，但不能替代 option。APG listbox 定义 option 的选择行为。[ARIA listbox pattern](https://www.w3.org/WAI/ARIA/apg/patterns/listbox/) |
| 无 role 的 popup、卡片墙、虚拟列表 | 视为结构容器；读取重复项群、滚动事实与可命中性，进入第 3 层候选规则。 | 不按网站 class 名或业务词写 selector。 |

这解决当前例子的关键不是“识别 `receipt-enter-modal-receipt-item`”，而是 observation 能表达：*该项在 topmost dialog 的 active tabpanel 内；它与同级项具有重复结构和各自文本；其中心点可命中自身或后代*。

### 2.4 第 3 层：无语义控件的保守候选规则

重复同级结构只是常见证据模式，不能成为所有无语义控件的必要条件，否则单张可点击卡片、表格整行入口和唯一结果仍会漏检。候选生成应分成“共同守卫 + 至少一个证据模式”：

共同守卫：

1. 位于当前可交互 surface 内，不在 hidden / inactive tabpanel / inert subtree；
2. 自身具有非空名称，或可由直接文本后代得到紧凑文本；
3. 至少有一个 interior sample point 命中该节点或其 composed descendant；
4. 不是另一个已具动作证据目标的纯装饰子节点，也不包含多个相互独立的动作目标；
5. 不是占据大部分页面、没有局部边界的布局容器。

证据模式至少命中一个：

- 同父级存在结构相近、文本不同的可见 sibling，形成重复 item/card/row 组；
- `onclick` property、`tabindex`、`cursor:pointer`、交互 ARIA state 等作者线索形成一致指向；
- 节点是有名称、有独立边界的局部 tile/row，且命中与 composed containment 证明事件会落在该局部区域；这类单例候选仍保持 `inferred`，不得自动升级为不可逆动作。

class 和 `data-*` 只能用于比较结构相似性或记录原始事实，不能通过 `item`、`button`、业务词等 token 直接判定动作。输出应当明确到每个动作及其证据：

```ts
type Affordance = {
  action: PageActionType
  source: 'native' | 'declared' | 'inferred'
  evidence: Evidence[]
}

// 例：仅说明技术事实，不含“差旅/费用”等业务概念
{
  role: 'generic',
  accessibleName: '…',
  affordances: [{
    action: 'click',
    source: 'inferred',
    evidence: ['active-surface', 'hit-test', 'repeated-sibling-group', 'named-item']
  }],
  parentHandle: …,
  group: { kind: 'repeated-items', visibleCount: 5 }
}
```

模型可以基于任务和文本选择候选，但 SDK 日志、面板与测试始终能解释“为什么该 handle 被暴露”。候选分组也使 API 能在同一结构中的候选过多时请求用户选择或让 Agent 先滚动，而不是在聊天框猜测。

## 3. 执行策略：将“目标解析、派发、效果观察”拆开

### 3.1 动作前的可证明 preflight

`handle` 解析后重新检查：document / observation revision、`isConnected`、active surface、disabled/inert、可见 rect、scroll 需求和 hit-test。元素已经被重渲染或脱离 DOM 返回 `stale`；明确不可操作返回 `rejected`，不能继续对老 handle 盲点。

对于会滚出屏的目标，先对最近可滚动祖先或元素调用 `scrollIntoView`，然后重新取 rect 和命中点。不要因为它在 `listbox`、`dialog` 或 `tabpanel` 就猜一个滚动容器；用 CSS overflow 加实际尺寸来证明容器确实能滚动。

### 3.2 点击目标必须尊重命中测试

点击 wrapper 时，视觉命中往往落在它内部的 `span/svg`。应以命中的最深后代作为 event target，但只在它是请求 wrapper 的后代时接受；否则目标被浮层遮挡，返回 `ELEMENT_NOT_INTERACTABLE`。这是 Page-Agent 的实际做法：滚动、以中心点 hit-test、只在 hit target 属于请求元素时派发事件。[Page-Agent `clickElement`](https://github.com/alibaba/page-agent/blob/main/packages/page-controller/src/actions.ts#L57-L125)

采样不能只靠几何中心：对大卡片或中间有空白的按钮，依次尝试中心和少量内缩点；每次都要求命中元素与候选有 ancestor/descendant 关系。它仍是 DOM/hit-test 策略，不是视觉模型或网站 selector。

### 3.3 事件派发的现实边界

页面内 SDK 可以调用 `HTMLElement.click()` 或 dispatch pointer/mouse event；这适用于许多 React 委托 click 路径。`HTMLElement.click()` 会按元素激活行为派发 click，但它不是“完整真实指针手势”的替代；若组件依赖 pointerdown、drag、hover 或 trusted user activation，仍可能不响应。[MDN：`HTMLElement.click()`](https://developer.mozilla.org/en-US/docs/Web/API/HTMLElement/click)

但用 `dispatchEvent()` 创建的事件是 synthetic，`isTrusted` 为 `false`；浏览器或页面可对 upload、clipboard、popup、支付、反自动化等依赖 user activation 的操作拒绝它。[MDN：`Event.isTrusted`](https://developer.mozilla.org/en-US/docs/Web/API/Event/isTrusted) 因此操作器应：

- 对 click 按浏览器事件顺序做最小必要派发（pointer/mouse/focus/click），并让 React root 的委托事件有机会收到冒泡；
- 对原生 input/textarea 使用原型上的 native value setter，再派发 `input`/必要时 `change`，随后回读；Page-Agent 采用了同一 React 兼容思路。[Page-Agent `inputTextElement`](https://github.com/alibaba/page-agent/blob/main/packages/page-controller/src/actions.ts#L131-L232)
- 对原生 select 按真实 `option` 文本/value 设置并派发 `change`；不要把 div popup 冒充 `<select>`。[Page-Agent `selectOptionElement`](https://github.com/alibaba/page-agent/blob/main/packages/page-controller/src/actions.ts#L238-L254)
- 对需要 trusted user activation 或封闭 Shadow DOM / canvas / cross-origin iframe 的控件，显式返回 unsupported / blocked；不要伪造成功。视觉或浏览器扩展属于后续独立能力。

### 3.4 结果语义：不把“业务效果”误作“点击失败”

每次动作之后刷新 observation，返回三个相互独立的事实：

```ts
type ActionResult = {
  status: 'succeeded' | 'rejected' | 'stale' | 'blocked' | 'unsupported'
  dispatch: 'sent' | 'not-sent'
  effect: 'satisfied' | 'not-observed' | 'not-applicable'
  observation: PageObservation
  evidence: ExecutionEvidence
}
```

- `succeeded + effect:satisfied`：输入回读、checkbox/ARIA state、原生 select value 或 scroll position 等**可局部证明**的效果已出现。
- `succeeded + effect:not-observed`：点击/派发与 preflight 都通过，但页面没有可靠、立即可验证的效果。弹出浮层、异步请求、SPA 局部更新和无 DOM 差异都可能属于此项；Agent 读取同次最新 observation 决定下一步。
- `rejected`：操作没有被派发或前置条件明确不成立（遮挡、禁用、无此 action、input 回读不一致、scroll 未移动）。
- `stale`：handle 指向的 DOM 已变，不应在旧节点上重复操作。

不要使用“整页 marker 变化”作为普通 click 的硬成功条件。dialog 内浮层、选中高亮、网络延迟或 React 局部 state 都可以在同 document 内发生。Page-Agent 把控制器执行结果放回 Agent loop，并重新读取页面由下一轮判断目标；它没有把“未知 DOM effect”直接等价为 click rejected。[Page-Agent `PageController` action result](https://github.com/alibaba/page-agent/blob/main/packages/page-controller/src/PageController.ts#L244-L268)；[Page-Agent Core loop](https://github.com/alibaba/page-agent/blob/main/packages/core/src/PageAgentCore.ts#L251-L288)。

如需测量页面异步稳定性，可记录 dispatch、重新 observation、effect check 的耗时；不要在 SDK 内引入统一固定等待。`MutationObserver` 可作为下一次 observation 的触发/诊断辅助，但 mutation 的发生也不等价于业务动作成功。[MDN：`MutationObserver`](https://developer.mozilla.org/en-US/docs/Web/API/MutationObserver)

## 4. 与成熟框架的可借鉴原则

### Page-Agent

Page-Agent 的 DOM tree 提取明确综合了 native tag、ARIA role、`contenteditable`、inline event、cursor、scrollability、可见性和 hit test；源码注释还记录了其尝试 listener 等信号后，实践上更依赖多信号与 computed cursor 的经验。[`isInteractiveElement`](https://github.com/alibaba/page-agent/blob/main/packages/page-controller/src/dom/dom_tree/index.js#L691-L1006)

它并没有解决所有无语义框架控件：同一源码把 DOM event-listener 查找写成在 page context 中不可靠的 optional path，并回退到 inline event attributes。[同文件的 listener fallback](https://github.com/alibaba/page-agent/blob/main/packages/page-controller/src/dom/dom_tree/index.js#L901-L953) 这印证“把真实 listener 作为 discovery 真相”不可行。借鉴点是 observation version、hit test、真实控件操作和下一轮重新观察；不是复制其宽松的 `class` keyword 规则或把任意 `listbox` 一律当 click target。

### Midscene

Midscene 的 Web 能力默认基于 screenshot，并可按需携带 DOM；其面向任意界面时要求明确提供截图、尺寸和 action space。[Midscene basics](https://github.com/web-infra-dev/midscene/blob/main/apps/site/docs/en/basics.mdx#L89-L92)；[AbstractInterface integration](https://github.com/web-infra-dev/midscene/blob/main/apps/site/docs/en/integrate-with-any-interface.mdx#L305-L350)

它说明视觉/坐标是 DOM 表达不足时的一条补充路径，而非 DOM 候选规则的替代：引入截图、坐标精度、模型成本与隐私授权后，仍应保留明确的 action result 和 re-observation。当前 Web SDK 应先把上述 DOM 分层做到可解释、可回归；对于 canvas、跨域 iframe、trusted-only 控件，再独立立项视觉或浏览器扩展能力。

## 5. 对本项目的最小落地契约（非业务化）

1. **Observation 不是“可点击元素清单”。** 同时输出 `structure/content` 与 `actionable[]`；后者带 `interactability.evidence`、active-surface、父子关系、group 信息和可用 actions。这样 Agent 能理解 dialog/tab/panel 中的文本，SDK 又不会为每段文本发 handle。
2. **发现器按动作记录证据来源。** 原生契约、作者声明和结构推断分别输出；无语义项只有满足共同守卫与证据模式才生成 inferred action。仅保留 SDK 自身 root 等技术排除项，不提供会演变成站点 selector 包的业务 whitelist。
3. **执行器不信任发现器。** 每次用短生命周期 handle 重做 preflight、scroll、hit test；wrapper 的 hit child 只能在 descendant 条件满足时使用。
4. **协议拆开机械执行与业务效果。** 继续使用 `succeeded + not-observed` 这一结果，不把局部 UI 更新要求为整页 document revision。AgentCore 负责基于 fresh observation 规划，SDK 不做业务重试。
5. **测试以“构件族”而非 Maycur 页面命名。** 最小覆盖：native button/input/select；ARIA tabs/listbox/menu/dialog；React root 委托的无 role 重复 cards；遮挡 wrapper；inactive panel；滚动 card list；stale rerender；synthetic event 被拒绝的受限动作。真实 Maycur DOM 仅作为一个回归 fixture，不进入 discovery 规则。

这套策略的已知上限是刻意保留的：没有语义、没有可命中结构证据、又由 canvas/封闭 Shadow DOM/跨域 frame/可信用户手势控制的元素，不能由 DOM SDK 可靠自动发现或执行。此时应报告能力边界，而不是靠字符串、class 白名单或业务 Adapter 假装“通用”。

## 6. 对旧文结论的全面复核与修正

| 旧表述或易被误读的点 | 复核结论 | 更准确的规则 |
| --- | --- | --- |
| `aria-hidden=true` 的节点“不应作为可操作目标” | **不准确。** `aria-hidden` 是 accessibility tree 暴露规则，不会阻止 pointer、focus 或脚本 click。 | 把它作为“不要把该节点的文字作为无障碍名称来源”的信号；是否可操作由 `inert` / disabled、布局与命中测试决定。[ARIA APG：隐藏与暴露内容](https://www.w3.org/WAI/ARIA/apg/practices/hidden-and-exposed/) |
| ARIA role 就是确定的行为 | **过度简化。** role 给的是作者声明和辅助技术语义；页面仍可能漏实现键盘、状态或 click handler。 | role + state/relationship 是 declared addressability；执行前仍必须 actionability check，执行后观察真实状态。 |
| `HTMLElement.click()` 等于完整鼠标点击 | **不准确。** 它派发 click / 激活行为，不等同真实 pointer gesture。 | 只在 click 语义足够时使用；对 pointer/drag/hover 依赖控件必须使用对应事件或明确不支持。[MDN：`HTMLElement.click()`](https://developer.mozilla.org/en-US/docs/Web/API/HTMLElement/click) |
| 一个中心点 hit test 足够 | **不足。** WebDriver 的 in-view center 是成熟基线，但中心可能是 padding、内部遮罩或非可点击空白。 | 先用中心点，失败后只做有上限的内缩点采样；每次要求命中节点与目标存在 composed ancestor/descendant 关系。[WebDriver：pointer-interactable](https://www.w3.org/TR/webdriver2/#dfn-pointer-interactable) |
| `aria-modal=true` 必然阻断背景 | **不准确。** 这是 ARIA 语义；只有原生 `dialog.showModal()` 有浏览器 top layer / inert 保证。 | 对原生 modal 用强边界；自定义 modal 使用 z-order、命中、焦点与遮挡的综合事实。[　`showModal()`](https://developer.mozilla.org/en-US/docs/Web/API/HTMLDialogElement/showModal) |
| 可滚动 = `overflow` | **不足。** `overflow:auto` 不代表当前可滚，实际还取决于 `scrollHeight/clientHeight`、方向和 scroll position。 | 输出可滚方向、当前位置与边界；执行后只以 scroll position 或 fresh observation 证明滚动。 |
| DOM 变化代表点击成功 | **不成立。** 变化可能由 timer/动画/其他脚本造成；成功点击也可能无 DOM 变化。 | `dispatch` 与 `effect` 分离；把 DOM state 当局部、可证实的后置条件，不能当泛化业务完成判据。 |

## 7. 三棵树、多个 browsing context 与活动表面

### 7.1 DOM tree、composed tree、accessibility tree 不能混用

1. **DOM tree** 是 `parentNode` / `children` 所见的 document tree。普通 selector、`closest()` 和同级重复项分析主要运行在这里。
2. **Composed tree / rendered path** 还包括 slot 分发和可穿透的 open Shadow DOM。事件的 `composedPath()` 反映 listener 实际被调用的路径；closed shadow root 的内部节点不会暴露在该路径中。[MDN：`Event.composedPath()`](https://developer.mozilla.org/en-US/docs/Web/API/Event/composedPath)
3. **Accessibility tree** 是用户代理为辅助技术计算的语义投影，不是 DOM tree 的简单筛选。名称按 AccName 算法计算，且 `aria-hidden` 会影响该投影。[AccName 1.2](https://www.w3.org/TR/accname-1.2/) 页面内 SDK 不应假定可通过标准 Web API 枚举完整 AX tree；Chrome/浏览器自动化可通过特权的 CDP `Accessibility` domain 读取它，但这不属于 IIFE 的权限。[CDP Accessibility domain](https://chromedevtools.github.io/devtools-protocol/tot/Accessibility/)

因此一个通用 handle 至少应标明 `documentId`、其 DOM/composed parent、surface 和可见证据；不要把 accessibility role 伪装成 DOM tag，也不要因 accessibility tree 不含某节点而得出它无法接收事件。

### 7.2 Shadow DOM：open 可遍历，closed 是能力边界

对 `mode:"open"` 的 shadow host，页面脚本可以通过 `host.shadowRoot` 遍历内部 DOM；`mode:"closed"` 时该属性为 `null`，外部 SDK 无法可靠发现或定位内部控件。[MDN：Using shadow DOM](https://developer.mozilla.org/en-US/docs/Web/API/Web_components/Using_shadow_DOM)

- discovery：递归 open shadow root，并在 observation 中保持 host / shadow relation；不要把它 flatten 成普通 DOM 后丢失边界。
- action：hit-test 的事件目标可能是 shadow 内部子元素，须用 composed containment 判断，而不是仅 `Element.contains()` 的 light-DOM 假设。
- closed root：可把 host 作为可见内容或具有自身语义的候选；不能承诺操作其未暴露的内部 input/button。由 closed root 封装的控件应要求 host 对外提供标准 form-associated/ARIA API，或升级到浏览器特权/视觉路径。

### 7.3 iframe：同源、跨源与协议边界

同源 iframe 的 `contentDocument` 可访问；跨源时返回 `null` 或访问 `contentWindow.document` 抛错。[MDN：`HTMLIFrameElement.contentDocument`](https://developer.mozilla.org/en-US/docs/Web/API/HTMLIFrameElement/contentDocument)；[Same-origin policy](https://developer.mozilla.org/en-US/docs/Web/Security/Defenses/Same-origin_policy)

- 同源：每个 frame 建独立 `documentId`、坐标系和 observation version；父页面只把 iframe 当 frame boundary，进入子 frame 后重新发现和命中。不可把父 document 的 element handle 用到子 document。
- 跨源：IIFE 只能报告 `cross-origin-frame` 边界，不能读取或点击其内部。`postMessage` 只有在目标页面**明确协作**且双方校验 origin 的条件下才能形成协议，不能由 SDK 擅自假定。[MDN：`Window.postMessage`](https://developer.mozilla.org/en-US/docs/Web/API/Window/postMessage)
- 浏览器自动化工具可通过 WebDriver/CDP 的 frame context 取得更大权限；这解释了其覆盖范围更大，却不能被“复制进页面 SDK”。

### 7.4 Portal、top layer 与自定义浮层

React Portal 会把节点物理挂到另一处 DOM（常见为 `body`），但 React 事件仍按 React tree 冒泡，而不是 DOM ancestor 关系。[React `createPortal`](https://react.dev/reference/react-dom/createPortal) 因此 SDK 不能只遍历“发起按钮所在 form 的 DOM 子树”；每轮应该从 document root 构造 surface，并以几何/命中判定当前顶层。

原生 `dialog.showModal()` 进入 top layer，且同 document 其他区域会 inert；这是浏览器可证明的 modal 边界。[MDN：`showModal()`](https://developer.mozilla.org/en-US/docs/Web/API/HTMLDialogElement/showModal) 非原生 Ant/React popup、tooltip、drawer、portal 没有等价的标准 top-layer 信号：以可见 rect、z-order 下的 `elementsFromPoint()`、焦点位置、`aria-modal` / `aria-expanded` / `aria-controls` 关系组成 *surface candidate*，而不是相信 class 名。

## 8. 常见网页构件族覆盖矩阵

下表的“支持”表示在**标准或可证实的条件满足时**可执行，并非对任意第三方实现的无条件承诺。

| 构件族 | discovery / 动作 | 可证实结果 | 必须保留的边界 |
| --- | --- | --- | --- |
| 原生 button/link/input/textarea/select | tag、name、disabled/readonly、value/options；click / fill / select。 | value、checked、selected option、focus、scroll position。 | overlay、detached node、form validation、导航/网络结果仍需重观察。 |
| ARIA button/tab/menu/listbox/tree/grid | role、相关 state、`aria-controls` / `activedescendant`、child relation；优先 item 而非 container。 | `aria-selected`、`aria-expanded`、active descendant、focused item。 | role 无法保证作者实现了动作；container 是否点击仍按本身证据判断。[　APG patterns](https://www.w3.org/WAI/ARIA/apg/patterns/) |
| combobox / custom select | 先操作 combobox 或触发按钮，再在新 surface 中操作 option。 | `aria-expanded`、input value、selected option、popup 可见。 | 不把 `div` popup 当 native select；`aria-activedescendant` 代表焦点模型，不一定代表已选择。[　APG combobox](https://www.w3.org/WAI/ARIA/apg/patterns/combobox/) |
| date picker | 视为 `combobox + dialog + grid` 或原生 date input；将日期格作为 gridcell/button。 | value、`aria-selected` / current month、dialog close。 | 格式、禁用日期、时区、范围选择是页面状态，不能从日期文本猜。[　APG date-picker example](https://www.w3.org/WAI/ARIA/apg/patterns/combobox/examples/combobox-datepicker/) |
| 无 role 重复 card / tile | active surface + 名称 + sibling-shape + hit test → `source: inferred` 的 click。 | 只报告 dispatch；后续 action 用 fresh observation 决定。 | 静态信息卡也会满足部分结构，故不可改写成浏览器原生契约或自动做不可逆操作。 |
| 虚拟列表 / 无限滚动 | 只报告**当前挂载**节点及可滚容器；滚动后重新 observation / diff。 | scrollTop/scrollHeight 变化、出现新 mounted handles。 | DOM 不含的逻辑项目不可被发现；不能凭 `aria-setsize` 或总数编造未渲染 item。IntersectionObserver 只报告交叉，不证明数据加载完成。[MDN：Intersection Observer](https://developer.mozilla.org/en-US/docs/Web/API/Intersection_Observer_API) |
| contenteditable / rich text | 编辑 host、`beforeinput`/`input`、Selection，先实现最小文本写入。 | `textContent`/innerText 的回读与 input event。 | `beforeinput` 并非覆盖所有修改；富文本框架、IME、Monaco/Canvas editor 无统一 DOM 写入协议。[MDN：`beforeinput`](https://developer.mozilla.org/en-US/docs/Web/API/Element/beforeinput_event) |
| scroll container | `overflow` + actual overflow + rect + current position；scroll action 指向具体 container。 | position 是否向请求方向移动，或 fresh mounted items。 | `scrollIntoView()` 不等于业务“加载更多”；嵌套滚动要逐层重新命中。 |
| drag/drop、slider、地图、canvas | `draggable`、ARIA slider、pointer capture 等显式信号才暴露专用动作。 | 仅在 value / DOM state 可回读时确认。 | HTML DnD 要维护 drag data store；复杂拖拽/Canvas/地图没有通用页面内自动化承诺。[MDN：Drag operations](https://developer.mozilla.org/en-US/docs/Web/API/HTML_Drag_and_Drop_API/Drag_operations) |
| 文件上传、clipboard、popup、支付/认证 | 发现可呈现，但归为 gated action。 | 仅在浏览器/宿主实际反馈后确认。 | 常依赖 transient activation、系统 picker 或安全上下文；IIFE 不得伪造 user action。[　MDN：user activation](https://developer.mozilla.org/en-US/docs/Web/Security/Defenses/User_activation) |

## 9. 事件、输入与“真实用户手势”的边界

### 9.1 事件顺序不是一个可移植的万能配方

Pointer Events、UI Events 和浏览器默认动作共同决定实际序列；focus 是否随点击发生、pointer 与 mouse compatibility events、移动端 touch 映射均可能受元素和 UA 影响。页面 SDK 可以对 click 采用有限的 `pointerdown → mousedown → focus → pointerup → mouseup → click` 兼容序列，但应把它理解为**为了兼容 React 委托的 best effort**，不是浏览器级别的真实输入复刻。[Pointer Events](https://www.w3.org/TR/pointerevents3/)；[UI Events](https://www.w3.org/TR/uievents/)

输入同样应按目标类型分开：

- text input/textarea：native value setter 后 `input`；页面是否还要求 blur/change 是具体控件契约，SDK 可把它作为有限 fallback，但不能把 “触发 change” 当输入成功证明；
- `contenteditable`：editing host 是最近的非 editable 父级；`beforeinput` 有时不触发或不可取消，因此回读是必要但不能保证编辑器内部模型已接受。[MDN：`beforeinput`](https://developer.mozilla.org/en-US/docs/Web/API/Element/beforeinput_event)
- native select：真实 option / selected value + `change`；custom select：继续遵循 popup 中 option 的 click/focus 语义。

`focus`/`blur` 本身不冒泡，`focusin`/`focusout` 才冒泡；如需诊断委托式 focus 逻辑，日志应区分它们，不能假设父节点必定收到 `focus`。[MDN：`focus`](https://developer.mozilla.org/en-US/docs/Web/API/Element/focus_event)

### 9.2 `isTrusted` 与 transient user activation

脚本 `dispatchEvent()` 产生的 event 的 `isTrusted` 为 `false`。`HTMLElement.click()` 能触发元素的 activation behavior，但也不能让脚本任意获得人类手势；浏览器对 popup、clipboard、file picker、fullscreen 等能力检查 transient activation。[MDN：`Event.isTrusted`](https://developer.mozilla.org/en-US/docs/Web/API/Event/isTrusted)；[HTML Standard：tracking user activation](https://html.spec.whatwg.org/multipage/interaction.html#tracking-user-activation)

可由当前页面的 `navigator.userActivation.isActive` 读取 transient 状态，但它只是一个诊断事实，不能由 SDK 造出来。[MDN：`UserActivation`](https://developer.mozilla.org/en-US/docs/Web/API/UserActivation) 对此类 action 的正确产物是 `blocked: 'requires-user-activation'` 并把控制权交回用户，而不是 retry click。

### 9.3 命中与遮挡

`document.elementFromPoint(x,y)` 返回 viewport 坐标上最顶层元素；`elementsFromPoint` 提供 paint-order 栈，适合把“被遮挡”与“命中到了子 icon”分开诊断。[MDN：`elementsFromPoint`](https://developer.mozilla.org/en-US/docs/Web/API/Document/elementsFromPoint) WebDriver 的 Element Click 同样把 in-view center、paint order 与 obscuring-element 错误定义为 actionability 的组成部分。[WebDriver Element Click](https://www.w3.org/TR/webdriver2/#element-click)

这支持 SDK 的最小规则：少量点采样 + composed containment + 可解释 evidence；不需要也不应引入坐标模型推理或全屏截图来修复普通 DOM card。

## 10. 浏览器自动化框架的借鉴与不可照搬之处

| 框架 / 规格 | 一手事实 | 可借鉴 | 不能照搬到 IIFE 的部分 |
| --- | --- | --- | --- |
| WebDriver | Element Click 以 in-view center 的 pointer-interactability / paint order 为基线，并定义 `element click intercepted`、`element not interactable` 等错误。[规范](https://www.w3.org/TR/webdriver2/#element-click) | 错误分类、命中测试、短生命周期元素状态。 | remote end 拥有浏览器驱动权限、frame/window 切换和真实输入通道；页面脚本没有。 |
| Playwright | `locator.click()` 自动等待 unique、visible、stable、receives-events、enabled；断言另行 auto-retry。[官方 actionability](https://playwright.dev/docs/actionability) | 把“可动作前置条件”与“业务断言”分开；明确 `force` 是绕过检查而非默认路径。 | locator 可在重渲染后重新求值，且运行在 browser automation host；SDK handle 必须以 `stale` 交给上层重观察，不能静默重定位。 |
| Puppeteer | Locator 等待 DOM/visibility/enabled/two animation frames 的 stable box；`ElementHandle.click()` 滚动后以中心坐标调用 `Page.mouse`，detached 则 throw。[官方 guide](https://pptr.dev/guides/page-interactions)；[ElementHandle.click](https://pptr.dev/api/puppeteer.elementhandle.click) | 很小的 actionability 集合和 stale 分类。 | CDP `Input.dispatchMouseEvent` 是浏览器外部的调试协议能力，不是注入脚本可得权限。[Chrome：automation protocols](https://developer.chrome.com/blog/test-automation-evolution) |
| CDP | CDP 能检查 DOM/AX tree、跨 frame target 并 dispatch input，是 DevTools/extension/automation 的特权 API。[CDP](https://developer.chrome.com/docs/devtools/protocol-monitor) | 若未来做浏览器扩展，可将 CDP driver 实现为另一个 Platform Adapter。 | 不能在普通宿主页面注入后假定调用 CDP；也不能据此扩大 P0 SDK 权限。 |
| Page-Agent | 同时使用 native/ARIA/cursor/scroll/inline handler/hit-test；listener 检测在 page context 是 optional/unreliable。[源码](https://github.com/alibaba/page-agent/blob/main/packages/page-controller/src/dom/dom_tree/index.js#L691-L1006) | 多证据发现、DOM snapshot、click hit target、Observe → Think → Act。 | 其宽松 class heuristic、固定 wait、完整前端 Agent loop 和 optional JavaScript tool 不应混入本 SDK。 |
| Browser Use | 官方源码以 CDP DOM/AX snapshot 的 `has_js_click_listener` 作为一项证据，并回退到 tag/role/attribute/cursor；它还可在 snapshot 中穿透 shadow roots。[click detector](https://github.com/browser-use/browser-use/blob/main/browser_use/dom/serializer/clickable_elements.py) | 说明“AX/真实 listener”可作为**有 CDP 时**的强加分证据，而非唯一真相。 | IIFE 没有 CDP listener/AX snapshot；不能复制其 `search` class 等站点词启发式到通用 SDK。 |
| Stagehand | `observe()` 返回可在 act 前校验的结构化动作，支持 frame/shadow traversal；建议先 observe 再 act，且 action 可被验证。[官方 docs](https://docs.stagehand.dev/v3/basics/observe) | discovery 与 execution 解耦、关键动作前检查、失效时重新发现。 | 候选生成含模型/浏览器自动化能力；不能把其 selector 视为跨 observation 的稳定 IIFE handle。 |
| Midscene | 面向任意 UI 时使用 screenshot、尺寸和 action space；Web 可附加 DOM。[官方 integration](https://github.com/web-infra-dev/midscene/blob/main/apps/site/docs/en/integrate-with-any-interface.mdx#L305-L350) | DOM 不足时的独立视觉能力边界、动作报告。 | 不是 DOM heuristic 的常规 fallback；截图、坐标、模型、隐私与延迟必须单独立项。 |

**共同原则：**成熟框架都把“元素目前能否接收此动作”和“业务目标是否已达成”分开；差别主要来自权限模型。应吸收它们的 preflight 与结果分类，不应把 browser-driver 的重试/坐标/跨域能力误写成页面 SDK 的能力。

## 11. 性能与增量 observation：何时刷新，何时不要做全量重试

### 11.1 Snapshot 的正确粒度

- **动作前**：使用当前 observation handle；preflight 只读取目标、其祖先到 surface、相关 scroll container 与 hit-test 点，避免先全量扫描。
- **动作后**：产出一份 fresh observation；Agent 需要变化上下文时可看 active surface 与目标附近结构的 diff，而不是把整页每个元素重新传给模型。
- **发生 mutation / resize / scroll / focus 线索时**：标记本轮 observation 过期或 dirty；不要把 observer callback 直接解释为动作成功。

`MutationObserver` 只能报告其所观察 tree scope 内的 DOM tree、attribute 和 character-data mutation，且 callback 是异步批量通知；外层 document 的 observer 看不到 canvas、网络业务完成、CSS-only visual changes、closed shadow 内部或 application state 本身。[DOM Standard：MutationObserver](https://dom.spec.whatwg.org/#interface-mutationobserver) 所以它适合失效缓存与触发再观察，不适合 effect verdict。

`IntersectionObserver` 也只是异步交叉观察；它有根/嵌套 scroll container 的概念，却不保证元素可点击、未被覆盖或数据加载成功。[MDN：Intersection Observer](https://developer.mozilla.org/en-US/docs/Web/API/Intersection_Observer_API) 对虚拟/无限列表的最小循环应是 `scroll → measure moved → observe mounted items → decide next`，并设总步数/无新项上限。

### 11.2 不引入全局固定等待

Playwright/Puppeteer 的 auto-wait 是浏览器自动化框架里对特定 actionability 条件的有界等待，不是“点击后睡 300ms”。[Playwright actionability](https://playwright.dev/docs/actionability) 页面 SDK 可记录 `dispatchMs / observeMs / effectCheckMs`，必要时只对**已知技术条件**（例如元素稳定、input value 回读、scroll position）做上限明确的等待；普通 click 的业务后果交给下一轮 AgentCore observation。这样既降低每步延迟，也避免把 Maycur 的偶发时间假设固化成 SDK 行为。

## 12. 证据驱动、不过度设计的 SDK 通用模型

不需要新增“万能组件识别器”、站点 selector 包或二次 Agent。保留一个小内核，产出可验证事实：

```ts
type PageNode = {
  handle: ObservationHandle
  tree: { documentId: string; composedParent?: ObservationHandle; surfaceId: string }
  semantics: { tag: string; role?: string; name?: string; states: Record<string, string | boolean> }
  geometry: { rect?: DOMRect; visible: boolean; inViewport: boolean; hit: 'self' | 'descendant' | 'covered' | 'unknown' }
  affordances: Array<{
    action: PageActionType
    source: 'native' | 'declared' | 'inferred'
    evidence: string[]
  }>
  structure?: { repeatedSiblingCount?: number; scroll?: ScrollFacts; childHandles?: ObservationHandle[] }
}
```

其中只有以下五条固定流程：

1. **discover**：完整 document + open shadow root + 同源 frame 内发现；建立 surface、semantic、geometry、structure 事实。
2. **classify**：逐动作标记 native / declared / inferred 来源；没有动作证据的节点仍可作为 content 供页面理解。不给业务字段，也不依赖站点 class 名。
3. **execute**：handle 解析、preflight、scroll、hit-test、与动作类型匹配的最小事件/原生 API。
4. **report**：`dispatch`、`status`、`effect`、latest observation、证据与耗时独立返回；绝不把“DOM 没有变”写成 click 失败。
5. **replan**：SDK 到此结束；AgentCore 或 Script runner 根据 fresh facts 决定下一步、最多有限重试、需要确认时交给用户。

要验证的是构件族，而不是某个系统页面：同源 iframe、open/closed shadow、portal modal、原生 dialog、ARIA combobox/date grid、无语义重复 cards、虚拟列表、遮挡、重渲染 stale、gated action 各一个最小 fixture。Maycur 的真实 DOM 可以作为回归样本，但不应成为发现器中的词汇或 selector。

## 参考资料

- [DOM Standard — EventTarget](https://dom.spec.whatwg.org/#interface-eventtarget)
- [HTML Standard — interactive content](https://html.spec.whatwg.org/multipage/dom.html#interactive-content)
- [HTML Standard — inert subtrees](https://html.spec.whatwg.org/multipage/interaction.html#inert-subtrees)
- [WAI-ARIA APG — Button](https://www.w3.org/WAI/ARIA/apg/patterns/button/), [Tabs](https://www.w3.org/WAI/ARIA/apg/patterns/tabs/), [Listbox](https://www.w3.org/WAI/ARIA/apg/patterns/listbox/), [Combobox](https://www.w3.org/WAI/ARIA/apg/patterns/combobox/), [Modal dialog](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/), [隐藏与暴露内容](https://www.w3.org/WAI/ARIA/apg/practices/hidden-and-exposed/)
- [Accessible Name and Description Computation 1.2](https://www.w3.org/TR/accname-1.2/)
- [MDN — `elementFromPoint`](https://developer.mozilla.org/en-US/docs/Web/API/Document/elementFromPoint), [`elementsFromPoint`](https://developer.mozilla.org/en-US/docs/Web/API/Document/elementsFromPoint), [`pointer-events`](https://developer.mozilla.org/en-US/docs/Web/CSS/pointer-events), [`HTMLElement.click()`](https://developer.mozilla.org/en-US/docs/Web/API/HTMLElement/click), [`Event.isTrusted`](https://developer.mozilla.org/en-US/docs/Web/API/Event/isTrusted), [`MutationObserver`](https://developer.mozilla.org/en-US/docs/Web/API/MutationObserver), [`beforeinput`](https://developer.mozilla.org/en-US/docs/Web/API/Element/beforeinput_event), [Shadow DOM](https://developer.mozilla.org/en-US/docs/Web/API/Web_components/Using_shadow_DOM), [`composedPath`](https://developer.mozilla.org/en-US/docs/Web/API/Event/composedPath), [`showModal`](https://developer.mozilla.org/en-US/docs/Web/API/HTMLDialogElement/showModal), [same-origin iframe](https://developer.mozilla.org/en-US/docs/Web/API/HTMLIFrameElement/contentDocument), [Intersection Observer](https://developer.mozilla.org/en-US/docs/Web/API/Intersection_Observer_API), [UserActivation](https://developer.mozilla.org/en-US/docs/Web/API/UserActivation), [drag operations](https://developer.mozilla.org/en-US/docs/Web/API/HTML_Drag_and_Drop_API/Drag_operations)
- [Chrome DevTools — Console utilities / `getEventListeners`](https://developer.chrome.com/docs/devtools/console/utilities/#geteventlisteners)
- [React DOM event delegation source](https://github.com/facebook/react/blob/main/packages/react-dom-bindings/src/events/DOMPluginEventSystem.js#L432-L461), [React Portal](https://react.dev/reference/react-dom/createPortal)
- [Page-Agent DOM discovery source](https://github.com/alibaba/page-agent/blob/main/packages/page-controller/src/dom/dom_tree/index.js#L691-L1006), [action source](https://github.com/alibaba/page-agent/blob/main/packages/page-controller/src/actions.ts#L57-L254), [controller](https://github.com/alibaba/page-agent/blob/main/packages/page-controller/src/PageController.ts#L125-L268), [Core loop](https://github.com/alibaba/page-agent/blob/main/packages/core/src/PageAgentCore.ts#L251-L288)
- [Midscene Web / DOM basics](https://github.com/web-infra-dev/midscene/blob/main/apps/site/docs/en/basics.mdx#L89-L92), [AbstractInterface](https://github.com/web-infra-dev/midscene/blob/main/apps/site/docs/en/integrate-with-any-interface.mdx#L305-L350)
- [WebDriver 2 — element click / interactability](https://www.w3.org/TR/webdriver2/#element-click), [Pointer Events 3](https://www.w3.org/TR/pointerevents3/), [UI Events](https://www.w3.org/TR/uievents/)
- [Playwright — actionability](https://playwright.dev/docs/actionability), [Puppeteer — page interactions](https://pptr.dev/guides/page-interactions), [ElementHandle.click](https://pptr.dev/api/puppeteer.elementhandle.click)
- [Chrome DevTools Protocol](https://developer.chrome.com/docs/devtools/protocol-monitor), [CDP Accessibility domain](https://chromedevtools.github.io/devtools-protocol/tot/Accessibility/)
- [Browser Use clickable detector](https://github.com/browser-use/browser-use/blob/main/browser_use/dom/serializer/clickable_elements.py), [Stagehand observe](https://docs.stagehand.dev/v3/basics/observe)
