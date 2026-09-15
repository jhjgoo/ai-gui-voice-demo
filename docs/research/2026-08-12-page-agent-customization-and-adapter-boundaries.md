# Page Agent 自定义能力与 Maycur Adapter 边界调研

> 调研日期：2026-08-12
> 源码基线：Alibaba Page Agent `d02db1ee7c41f5315beda88bab2fe935c580f662`
> 资料范围：仅使用 Page Agent 官方仓库、官方文档、CHANGELOG 和官方维护者 Issue 回复。

## 结论摘要

1. **Page Agent 默认是通用的 DOM Observe–Act，不需要预定义具体业务表单或字段。**它在每一步重新抽取 DOM，将可交互元素编号并生成简化 HTML，模型再使用编号调用 click、input、原生 select 和 scroll。
2. 但“通用”不等于“零组件知识”。底层已经内置原生控件、ARIA role、`contenteditable`、启发式 class/event 棐测、React value setter、同源 iframe 与 open Shadow DOM 等兼容逻辑。因此它更准确的定位是：**通用语义和启发式驱动的 fallback 执行器**。
3. 官方公开的 `customTools` 用于把 API、业务逻辑或复合动作作为 Agent 工具，并可覆盖内置工具；它不改变 DOM 脱水和元素识别，**不等价于页面组件 Adapter / component driver**。官方仓库当前也没有正式的 `customActions` API；若语境中的 “custom action” 指自定义工具，它应统一称为 `customTools`。
4. 自定义 `PageController` 是替换整个观察与执行后端，官方示例主要面向 Puppeteer / Playwright 等非浏览器环境；这是比组件 Adapter 更大的替换面。
5. React/Vue 并非天然问题，真正边界是组件最终暴露出的 DOM 语义与事件协议。组合式下拉框、树选择、日期控件、虚拟列表和富文本编辑器可能被通用 click/input 分步操作，但没有稳定的“设值”保证。官方仍有 Ant Design Vue TreeSelect 和 Element UI/Avue 下拉候选缺失的未解决 Issue。
6. 因此，Maycur 页面嵌入轨可以 P0 **不预定义字段组件**，以换取陌生表单泛化能力；但应明确它是 best-effort generic fallback，而非确定性表单引擎。最小 Maycur Adapter 只定义页面识别、活动层、等待稳定、错误事实和安全策略。若真实数据暴露某一类组件成为主要失败源，再以独立 component driver 渐进增强。
7. Page Agent 的“作为第三方 Agent 的眼和手”模式与 Maycur 架构接近：上层 Agent 将自然语言 instruction 整体委派给 Page Agent 内部循环。若 Maycur 的推理循环必须留在 AgentCore，则应复用其 PageController/DOM Observe–Act 思路，而不是直接照搬这一 handoff 形态。

## 1. 默认能力：通用 DOM Observe–Act

### 1.1 Observe：从真实 DOM 生成可供模型使用的页面状态

`PageController.getBrowserState()` 每次都会调用 `updateTree()`，返回 URL、标题、页面滚动信息和简化 HTML；`updateTree()` 重新抽取扁平 DOM 树、生成 index → DOM 引用映射，并将可交互元素序列化为模型上下文。[源码：PageController.ts L125-L164](https://github.com/alibaba/page-agent/blob/d02db1ee7c41f5315beda88bab2fe935c580f662/packages/page-controller/src/PageController.ts#L125-L164)、[L169-L218](https://github.com/alibaba/page-agent/blob/d02db1ee7c41f5315beda88bab2fe935c580f662/packages/page-controller/src/PageController.ts#L169-L218)

简化输出不是完整 HTML。它主要保留：

- 被判断为可见、顶层且可交互的元素；
- 元素周围用于表达语义的文本；
- `title`、`type`、`name`、`role`、`value`、`placeholder`、`aria-*`、`id`、`for`、`contenteditable` 等属性；
- 可滚动容器信息；
- 可选的 `nav`、`menu`、`header`、`footer`、`aside`、`dialog` 等语义标签。

每个交互元素被赋予 `[N]` 索引；模型动作引用的是该次 observation 的索引，而不是长期稳定 selector。[源码：dom/index.ts L193-L229](https://github.com/alibaba/page-agent/blob/d02db1ee7c41f5315beda88bab2fe935c580f662/packages/page-controller/src/dom/index.ts#L193-L229)、[L315-L416](https://github.com/alibaba/page-agent/blob/d02db1ee7c41f5315beda88bab2fe935c580f662/packages/page-controller/src/dom/index.ts#L315-L416)、[L496-L507](https://github.com/alibaba/page-agent/blob/d02db1ee7c41f5315beda88bab2fe935c580f662/packages/page-controller/src/dom/index.ts#L496-L507)

交互元素识别依赖通用规则，而非业务字段配置：

- 原生 `a/button/input/select/textarea/details/summary/label`；
- ARIA `button/menuitem/radio/checkbox/tab/switch/slider/spinbutton/combobox/searchbox/textbox/listbox/option` 等 role；
- `contenteditable`、`onclick`、`tabindex`、交互型 ARIA 属性；
- `btn/clickable/menu/item/entry/link` 等 class 启发式；
- 可见性、顶层遮挡、禁用/只读状态和事件监听器等判断。

[源码：dom_tree/index.js L851-L930](https://github.com/alibaba/page-agent/blob/d02db1ee7c41f5315beda88bab2fe935c580f662/packages/page-controller/src/dom/dom_tree/index.js#L851-L930)、[L1171-L1236](https://github.com/alibaba/page-agent/blob/d02db1ee7c41f5315beda88bab2fe935c580f662/packages/page-controller/src/dom/dom_tree/index.js#L1171-L1236)、[L1238-L1283](https://github.com/alibaba/page-agent/blob/d02db1ee7c41f5315beda88bab2fe935c580f662/packages/page-controller/src/dom/dom_tree/index.js#L1238-L1283)

这解释了为什么 Page Agent 可以直接在陌生页面工作：它匹配的是浏览器语义和 DOM 启发式，不是某个业务系统的字段 ID。

### 1.2 Act：内置的是少量原子页面动作

官方内置工具将模型动作转给 PageController：

| 内置工具 | 底层动作 | 能力边界 |
|---|---|---|
| `click_element_by_index` | `clickElement(index)` | 滚动到元素、模拟 pointer/mouse 事件并调用 `click()` |
| `input_text` | `inputText(index,text)` | 仅 input、textarea、部分 contenteditable |
| `select_dropdown_option` | `selectOption(index,text)` | 只接受原生 `<select>`，按 option 文本精确匹配 |
| `scroll` | 页面或指定元素/祖先容器滚动 | 容器发现含启发式 fallback |
| `scroll_horizontally` | 水平滚动 | 官方源码标记其表格场景能力有限 |
| `execute_javascript` | 任意脚本 | 实验性、默认不开启，有安全与数据脱敏绕过风险 |

[源码：core/tools/index.ts L93-L179](https://github.com/alibaba/page-agent/blob/d02db1ee7c41f5315beda88bab2fe935c580f662/packages/core/src/tools/index.ts#L93-L179)、[PageController.ts L241-L313](https://github.com/alibaba/page-agent/blob/d02db1ee7c41f5315beda88bab2fe935c580f662/packages/page-controller/src/PageController.ts#L241-L313)

点击不是浏览器 CDP 的 trusted input，而是页面内合成事件序列：先滚动、hit-test，依次派发 hover/press/release 事件，最后调用目标的 `click()`。[源码：actions.ts L57-L126](https://github.com/alibaba/page-agent/blob/d02db1ee7c41f5315beda88bab2fe935c580f662/packages/page-controller/src/actions.ts#L57-L126)

普通输入通过元素自身原型的原生 value setter 写值，然后派发 `input` 并 blur；这项实现明确考虑 React 受控输入和 iframe 元素。[源码：actions.ts L220-L232](https://github.com/alibaba/page-agent/blob/d02db1ee7c41f5315beda88bab2fe935c580f662/packages/page-controller/src/actions.ts#L220-L232)、[utils/index.ts L25-L43](https://github.com/alibaba/page-agent/blob/d02db1ee7c41f5315beda88bab2fe935c580f662/packages/page-controller/src/utils/index.ts#L25-L43)

原生 select 则直接设置 `select.value` 并派发 `change`；它不会直接驱动 div + popup 实现的 UI 框架 Select。[源码：actions.ts L234-L254](https://github.com/alibaba/page-agent/blob/d02db1ee7c41f5315beda88bab2fe935c580f662/packages/page-controller/src/actions.ts#L234-L254)

## 2. 官方各类“自定义能力”分别扩展什么

### 2.1 Custom tools：给 Agent 增加业务工具，不改变页面观察器

`customTools` 是 `name → { description, inputSchema, execute }`。它适合封装 `add_to_cart`、知识库查询、业务 API 或一个确定性复合动作，也可以用同名覆盖/移除 click、scroll 等内置工具。[官方文档源码：custom-tools/page.tsx L35-L109](https://github.com/alibaba/page-agent/blob/d02db1ee7c41f5315beda88bab2fe935c580f662/packages/website/src/pages/docs/features/custom-tools/page.tsx#L35-L109)、[类型定义：types.ts L19-L49](https://github.com/alibaba/page-agent/blob/d02db1ee7c41f5315beda88bab2fe935c580f662/packages/core/src/types.ts#L19-L49)

它**不等价于 component driver**：

- 注册 custom tool 不会让 DOM tree 额外识别某个不可见控件；
- 不会自动把组合式控件折叠成一个带 `getValue/setValue/options` 的字段模型；
- 不会替换 PageController 的 click/input/select 实现，除非开发者主动覆盖同名工具并自行写 DOM 逻辑；
- custom tool 输入由模型规划，运行成功信息默认只是工具返回字符串，不自带字段回读验证。

官方仓库截至该 commit 没有独立 `customActions` 配置或 API。因此，若“Page Agent 自定义 action”是泛指能力扩展，应落实为下面两种具体实现之一：

1. **custom tool**：Agent 可调用的业务/复合工具；
2. **覆盖内置 tool 或自定义 PageController**：真正改变观察/动作执行。

### 2.2 PageController config：调节通用 DOM 脱水，不是组件协议

公开配置包括：

- `interactiveBlacklist` / `interactiveWhitelist`：排除或强制加入具体 Element；
- `includeAttributes`：额外保留属性，支持 `data-*` 通配符；
- `keepSemanticTags`：保留少量结构标签；
- `viewportExpansion`、高亮与 mask 配置。

[源码：dom/index.ts L24-L37](https://github.com/alibaba/page-agent/blob/d02db1ee7c41f5315beda88bab2fe935c580f662/packages/page-controller/src/dom/index.ts#L24-L37)、[官方文档源码：page-controller/page.tsx L69-L120](https://github.com/alibaba/page-agent/blob/d02db1ee7c41f5315beda88bab2fe935c580f662/packages/website/src/pages/docs/advanced/page-controller/page.tsx#L69-L120)

这些配置可以补充 `data-field-code` 等稳定语义，或把被误判的元素加入观察树，但不能定义“如何操作 TreeSelect / DatePicker”。

### 2.3 自定义 PageController：替换整个 Observe–Act 后端

`PageAgentCore` 接受外部 PageController 实例；官方给出的自定义实现例子是 Puppeteer/Playwright，需要实现 `getBrowserState`、`clickElement`、`inputText`、`scroll` 等核心方法。[官方文档源码：page-controller/page.tsx L261-L290](https://github.com/alibaba/page-agent/blob/d02db1ee7c41f5315beda88bab2fe935c580f662/packages/website/src/pages/docs/advanced/page-controller/page.tsx#L261-L290)

它可以承载完整的 component driver，但这不是官方已有的“组件 Adapter 插槽”，而是自行实现整个控制器契约。Maycur 若只想修复一个下拉组件，直接替换整个 PageController 会使扩展面过大。

### 2.4 Instructions 与 custom system prompt：改变规划，不改变物理能力

- `instructions.system`：全局角色、规则与行为边界；
- `instructions.getPageInstructions(url)`：每一步按 URL 注入页面知识；
- `customSystemPrompt`：完全替换默认系统提示词，官方标记为实验性并警告错误 prompt 可能破坏行为。

[类型定义：types.ts L51-L67](https://github.com/alibaba/page-agent/blob/d02db1ee7c41f5315beda88bab2fe935c580f662/packages/core/src/types.ts#L51-L67)、[L150-L154](https://github.com/alibaba/page-agent/blob/d02db1ee7c41f5315beda88bab2fe935c580f662/packages/core/src/types.ts#L150-L154)、[官方 instructions 文档源码 L48-L118](https://github.com/alibaba/page-agent/blob/d02db1ee7c41f5315beda88bab2fe935c580f662/packages/website/src/pages/docs/features/custom-instructions/page.tsx#L48-L118)

它们可以告诉 Agent “先打开项目下拉框，再搜索并点击候选”，但如果候选没有进入 DOM tree，或控件拒绝合成事件，prompt 无法补足底层能力。

### 2.5 Handoff / 第三方 Agent：委派任务给内部 Agent loop

官方“接入第三方 Agent”方案把 Page Agent 注册为一个 `page_agent(instruction)` function，上层只传自然语言 instruction，随后调用 `pageAgent.execute()`；官方称其为上层 Agent 的“眼和手”。[官方文档源码：third-party-agent/page.tsx L13-L46](https://github.com/alibaba/page-agent/blob/d02db1ee7c41f5315beda88bab2fe935c580f662/packages/website/src/pages/docs/features/third-party-agent/page.tsx#L13-L46)

这是一种任务级 handoff：页面观察、动作拆解、重试和下一步规划仍在 Page Agent 内部循环。它与 Maycur 已确认的“AgentCore 持有唯一推理循环，SDK 只提供观察和原子动作”并不相同。后者更接近把 PageController 暴露为远程工具协议，而不是把整个 Page Agent 当工具。

## 3. 现代前端组件支持边界

### 3.1 React / Vue

Page Agent 不依赖框架虚拟 DOM，而操作浏览器最终 DOM，因此标准 input/button/ARIA 组件可泛化工作。代码还会把常见 React 根节点标为不可交互，以降低事件代理造成的假阳性。[源码：patches/react.ts L3-L16](https://github.com/alibaba/page-agent/blob/d02db1ee7c41f5315beda88bab2fe935c580f662/packages/page-controller/src/patches/react.ts#L3-L16)

但“React/Vue 兼容”不能推出“所有 React/Vue 组件兼容”。能否工作取决于：

- 交互节点是否可见并进入简化树；
- label/ARIA/text 能否表达业务语义；
- 合成 click/input/change 是否触发框架状态更新；
- popup/portal/虚拟滚动候选是否真的存在于 DOM；
- 每一步重观察时瞬态元素是否仍然存在。

### 3.2 `contenteditable`

官方实现明确标注“partial”：先派发 `beforeinput/input` 并直接改 `innerText`，回读失败时再用已废弃的 `execCommand` fallback。源码列出的经验是 React contenteditable、Quill 通常可用，Slate 需要 fallback；Monaco、CodeMirror、Draft.js 不受支持或无法通用控制。[源码：actions.ts L128-L219](https://github.com/alibaba/page-agent/blob/d02db1ee7c41f5315beda88bab2fe935c580f662/packages/page-controller/src/actions.ts#L128-L219)

CHANGELOG 也把这称为“better rich-text input support”，而不是完整支持。[CHANGELOG L174-L190](https://github.com/alibaba/page-agent/blob/d02db1ee7c41f5315beda88bab2fe935c580f662/docs/CHANGELOG.md#L174-L190)

### 3.3 Combobox、DatePicker、TreeSelect 与虚拟列表

- 对真正的 `<select>`，`select_dropdown_option` 是确定性的文本匹配。
- 对 div/input + popup 的 combobox，通用路径是“点击触发器 → 重新 observe → 点击候选”，而不是 `selectOption()`。
- 对日期控件同理：若有普通输入框可以写入且组件接受 input/blur，可以泛化；若必须点击年/月/日期网格，则依赖每层 DOM 的文本和可交互性。
- 对虚拟列表，只渲染当前窗口的候选；Agent 必须正确滚动目标容器并反复观察，不可能一次获得未挂载的全部候选。

官方当前仍有两个直接反例：Ant Design Vue TreeSelect 无法选择（[#601](https://github.com/alibaba/page-agent/issues/601)）；Element UI/Avue 把 popper 挂到 body 后，6 个可见候选只索引出部分候选（[#519](https://github.com/alibaba/page-agent/issues/519)）。官方路线图也把“Optimize for popular UI frameworks”列为未完成项（维护者路线图 [#272](https://github.com/alibaba/page-agent/issues/272)）。

仓库里存在一个尚未实际接入 PageController 的 `patchAntd()` 草稿，其注释正说明 Ant Design Select 的信息位于不可见 input、可能被 DOM 清洗遗漏；这进一步证明官方内部也将框架组件兼容视为需要补丁的领域，而非通用 DOM 已完全解决。[源码：patches/antd.ts L1-L19](https://github.com/alibaba/page-agent/blob/d02db1ee7c41f5315beda88bab2fe935c580f662/packages/page-controller/src/patches/antd.ts#L1-L19)

### 3.4 iframe

官方限制页明确支持单层同源 iframe，不支持嵌套或跨域 iframe。[官方限制文档源码 L85-L130](https://github.com/alibaba/page-agent/blob/d02db1ee7c41f5315beda88bab2fe935c580f662/packages/website/src/pages/docs/introduction/limitations/page.tsx#L85-L130)

源码会读取 `iframe.contentDocument`，把子树纳入同一扁平树，并在点击/指针位置中补偿 iframe 坐标；跨域访问异常只会被捕获并跳过。[源码：dom_tree/index.js L1667-L1684](https://github.com/alibaba/page-agent/blob/d02db1ee7c41f5315beda88bab2fe935c580f662/packages/page-controller/src/dom/dom_tree/index.js#L1667-L1684)、[utils/index.ts L25-L43](https://github.com/alibaba/page-agent/blob/d02db1ee7c41f5315beda88bab2fe935c580f662/packages/page-controller/src/utils/index.ts#L25-L43)

维护者进一步解释：跨域 iframe 除非每个 iframe 都嵌脚本并做状态转发，否则受浏览器同源策略限制；PageController 的解耦允许二次开发，但不适合放进核心库。[维护者回复 #320](https://github.com/alibaba/page-agent/issues/320#issuecomment-4096716015)

### 3.5 Shadow DOM

源码会进入 `node.shadowRoot.childNodes` 并对 open ShadowRoot 使用其自己的 `elementFromPoint` 做顶层命中判断，因此 **open shadow DOM 有通用抽取基础**。[源码：dom_tree/index.js L1018-L1035](https://github.com/alibaba/page-agent/blob/d02db1ee7c41f5315beda88bab2fe935c580f662/packages/page-controller/src/dom/dom_tree/index.js#L1018-L1035)、[L1699-L1705](https://github.com/alibaba/page-agent/blob/d02db1ee7c41f5315beda88bab2fe935c580f662/packages/page-controller/src/dom/dom_tree/index.js#L1699-L1705)

closed ShadowRoot 无法通过 `element.shadowRoot` 访问，源码自然无法穿透。官方限制文档没有承诺 Shadow DOM 的完整兼容，因此不应将源码中的遍历能力宣传为稳定支持契约。

## 4. 完全不预定义组件时的稳定性风险

Maycur 嵌入轨若只采用通用 DOM fallback，主要风险不是“Agent 不知道字段 API 名”，而是以下 Observe–Act 不确定性：

| 风险 | 具体表现 | 通用 fallback 能否自行恢复 |
|---|---|---|
| 语义丢失 | label 与控件分离、图标按钮无文本、业务含义只存在于视觉布局 | 有时可通过周围文本推断；无法保证 |
| 交互节点误判 | wrapper 被索引、真实 input 隐藏、可点击子节点未索引 | 可能通过 click + re-observe 尝试；易走错 |
| 组合控件协议 | Select/DatePicker/TreeSelect 需要多步交互或特定事件 | 可探索，但步骤更多、模型和时序敏感 |
| portal / 虚拟列表 | 候选挂到 body、只渲染窗口数据、滚错容器 | 需要循环滚动与观察；可能漏候选 |
| 瞬态层 | popup 动画、loading、候选快速出现消失 | 固定 step delay 不等于页面就绪条件 |
| 受控状态 | DOM 值变化但框架 store 未接受；blur 后回滚 | 若不回读会产生假成功 |
| 遮挡与层级 | 背景主表和最上层 Modal 同时入树 | 可能点击被遮挡元素或错误层 |
| 索引失效 | React 重渲染后旧 index / ref 失效 | 必须每个原子动作后重新 observe |
| 复杂编辑器 | Monaco/CodeMirror、绘图、拖拽、坐标操作 | 官方明确不支持 |
| 副作用重试 | 保存超时但实际已成功，重复点击会重复创建 | 通用 DOM 不能安全判断，必须暂停 |

官方限制页也直接指出：页面语义和可访问性影响理解准确率，反常识交互、纯视觉提示以及快速出现/消失元素都会降低成功率。[官方限制文档源码 L135-L154](https://github.com/alibaba/page-agent/blob/d02db1ee7c41f5315beda88bab2fe935c580f662/packages/website/src/pages/docs/introduction/limitations/page.tsx#L135-L154)

所以“不预定义组件”的真实产品承诺应该是：

> 对陌生表单提供低接入成本、可观察、可中断的通用执行能力；不承诺所有组件和所有版本都确定性成功。

## 5. Generic fallback、custom action/tool、component driver 的严格区别

| 概念 | 输入 | 执行机制 | 是否依赖业务/组件知识 | 典型用途 |
|---|---|---|---|---|
| **Generic fallback** | observation 中的元素 index + 原子动作 | 通用 click/input/native-select/scroll | 不依赖具体表单；依赖 HTML/ARIA/启发式 | 陌生页面探索与长尾自适应 |
| **Custom tool/action** | 有语义的工具参数，如 `productId`、`expenseId` | 开发者提供的 `execute()`，可以调 API 或组合 DOM 动作 | 通常依赖业务动作知识 | 确定性业务能力、复合动作、外部服务 |
| **Component driver** | 字段/控件句柄 + `setValue/open/readOptions/readValue` | 对某一组件实现的 DOM 结构和事件协议 | 依赖组件族，但不应依赖具体表单字段 | 提高高频复杂组件的观察和操作稳定性 |

三者不是互斥替代，而应形成逐级降级：

```text
业务专用 custom tool（若存在且授权）
        ↓ 不存在
已验证的 component driver（若命中组件族）
        ↓ 未命中
generic DOM fallback
        ↓ 无法确认
暂停并交给用户
```

Page Agent 官方目前明确提供第一层 custom tool 和第三层 generic fallback；第二层 component driver 并没有稳定公开插件接口，只存在底层内置兼容逻辑和个别 patch 痕迹。

## 6. 对 Maycur 双轨方案的建议

### 6.1 嵌入真实页面轨：让最小 Adapter 保持浅业务、深平台

P0 不预定义字段组件是合理的，尤其适合验证“能否操作新鲜陌生表单”。建议 `MaycurPageAdapter` 只包含：

```ts
interface MaycurPageAdapter {
  // 当前是否为每刻表单、主表或子表 Modal；只描述平台页面状态
  detectPageContext(observation: RawDomObservation): PageContext

  // 找出最上层活动 Modal / Drawer，避免跨层操作
  resolveActiveLayer(observation: RawDomObservation): ActiveLayer

  // loading、动画、DOM mutation 静默期；只判断技术稳定
  getStabilitySignals(): StabilitySignals

  // 从 ARIA/标准校验和少量每刻 DOM 方言提取“页面显示了什么错误”
  extractVisibleErrors(observation: RawDomObservation): VisiblePageError[]

  // 哪些页面动作允许、需要确认、禁止；不包含业务字段映射
  getSafetyPolicy(context: PageContext): PageSafetyPolicy
}
```

不放入 P0 Adapter 的内容：

- 申请单 A 的“项目字段 CSS selector”；
- 每一个 input/select/date picker 的预定义 driver；
- 接口字段名到页面字段的永久映射；
- 费用制度、预算、候选选择等业务判断；
- 保存是否业务成功的判断。

页面 observation 应保留标准 ARIA 和额外 `data-*`，但元素 handle 必须和 observation version 绑定；动作后重新观察，不持久化脆弱 selector。

### 6.2 何时才引入 component driver

不要因为“页面可能复杂”就先做一套每刻组件库。只有 demo / 小流量数据证明某类组件同时满足以下条件，才增加 driver：

1. 高频出现；
2. generic fallback 失败率显著；
3. DOM/事件协议在多个表单间稳定；
4. 有明确的回读或完成证据；
5. 维护收益高于让用户接管的成本。

例如 TreeSelect 若成为 30% 任务的单点失败，可以增加 `MaycurTreeSelectDriver`；这个 driver 应按组件特征动态匹配，而不是绑定某张申请单的字段 ID。未知版本或无法确认时仍退回 generic fallback。

### 6.3 Schema 辅助轨与嵌入轨如何共享沉淀

方案二可以复用原接口方案沉淀，但复用对象应是业务语义，而非页面 selector：

```text
Canonical FormSession / FormSchema
├── 字段业务语义、值、来源、置信度、候选与确认状态
├── 主表 / 子表结构、依赖关系、校验知识
├── Managed Demo Renderer：渲染自有表单，确定性展示 ARIA 与 AI 标记
└── Native Page Executor：运行时将业务字段与当前 DOM observation 匹配
```

技术预演 demo 先使用自有 renderer，可以控制组件、状态和数据，快速验证 AI + GUI + Voice 的交互闭环；它验证的是产品交互与协议，不足以证明每刻真实页面 generic fallback 的成功率。后者必须保留一组独立的嵌入轨验证用例。

### 6.4 推荐的 P0 验证拆分

| Demo | 验证目标 | 不应声称验证了什么 |
|---|---|---|
| 自有 Schema 表单 Demo | FormSession、语音/输入、AI 字段标记、候选确认、主/子表交互、用户接管 | 每刻真实页面兼容性 |
| 每刻真实页面 Spike | DOM observation、Modal 循环、通用 click/input、陌生组件失败与接管 | 自有表单经 API 真正创建单据 |
| Connector Stub | 自有表单到外部拉取/创建协议、幂等与错误结构 | 每刻生产接口已经具备完整能力 |

这能同时满足“方案二快速稳定演示”和“双轨不放弃页面自适应”，并避免为了 demo 稳定而把大量页面组件映射重新硬编码回来。

## 7. 最终判断

用户对方案一的理解基本正确，但需要校准一句话：

> 方案一更像 Page Agent 的**默认通用页面执行模式**；不是它的 custom tools 模式。

- 通用 DOM Observe–Act：Page Agent 默认能力，适合陌生页面和长尾；
- custom tools：开发者主动提供的确定性业务动作，可以绕过或组合 GUI；
- component driver：介于两者之间的组件兼容层，Page Agent 官方当前没有成熟的公开插件契约。

Maycur 最稳妥的架构不是在“完全通用”与“预定义所有组件”之间二选一，而是：

1. 自有 Schema 表单用于技术预演和高阶 AI 字段交互；
2. 真实页面嵌入轨默认使用 generic fallback；
3. Maycur Adapter P0 只补平台上下文、稳定性、错误事实和安全边界；
4. 用真实失败数据驱动少量 component driver；
5. 所有轨道共享 FormSession、字段证据和 AgentCore 协议，不共享脆弱 DOM selector。

## 一手资料索引

- [Alibaba Page Agent 官方仓库，固定 commit](https://github.com/alibaba/page-agent/tree/d02db1ee7c41f5315beda88bab2fe935c580f662)
- [PageController 官方源码](https://github.com/alibaba/page-agent/blob/d02db1ee7c41f5315beda88bab2fe935c580f662/packages/page-controller/src/PageController.ts)
- [DOM 抽取与简化官方源码](https://github.com/alibaba/page-agent/blob/d02db1ee7c41f5315beda88bab2fe935c580f662/packages/page-controller/src/dom/index.ts)
- [DOM tree 抽取官方源码](https://github.com/alibaba/page-agent/blob/d02db1ee7c41f5315beda88bab2fe935c580f662/packages/page-controller/src/dom/dom_tree/index.js)
- [页面动作官方源码](https://github.com/alibaba/page-agent/blob/d02db1ee7c41f5315beda88bab2fe935c580f662/packages/page-controller/src/actions.ts)
- [Custom tools 官方文档源码](https://github.com/alibaba/page-agent/blob/d02db1ee7c41f5315beda88bab2fe935c580f662/packages/website/src/pages/docs/features/custom-tools/page.tsx)
- [PageController 官方文档源码](https://github.com/alibaba/page-agent/blob/d02db1ee7c41f5315beda88bab2fe935c580f662/packages/website/src/pages/docs/advanced/page-controller/page.tsx)
- [第三方 Agent 集成官方文档源码](https://github.com/alibaba/page-agent/blob/d02db1ee7c41f5315beda88bab2fe935c580f662/packages/website/src/pages/docs/features/third-party-agent/page.tsx)
- [官方限制文档源码](https://github.com/alibaba/page-agent/blob/d02db1ee7c41f5315beda88bab2fe935c580f662/packages/website/src/pages/docs/introduction/limitations/page.tsx)
- [官方 CHANGELOG](https://github.com/alibaba/page-agent/blob/d02db1ee7c41f5315beda88bab2fe935c580f662/docs/CHANGELOG.md)
- [维护者 Roadmap v2 #272](https://github.com/alibaba/page-agent/issues/272)
- [维护者 iframe 边界说明 #320](https://github.com/alibaba/page-agent/issues/320#issuecomment-4096716015)
