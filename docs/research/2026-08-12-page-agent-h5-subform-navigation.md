# Page Agent 对 H5 子表单与跨页面操作的支持边界

> 调研日期：2026-08-12
> 核验基线：Alibaba `page-agent` 仓库提交 [`d02db1e`](https://github.com/alibaba/page-agent/tree/d02db1ee7c41f5315beda88bab2fe935c580f662)（2026-08-10）
> 范围：仅使用 Page Agent 官方仓库源码、官方文档、Changelog 与官方 Issue 回复。

## 结论先行

用户的记忆基本正确，但需要把“跨页面”拆开：

1. **PageAgent.js 能跨同一个 document 内的 SPA 路由和 DOM 子弹窗连续操作。**它每一步都会重新构建 DOM 树，URL 变化也会被 Agent loop 记录，因此 React/Vue 路由跳转本身不是任务边界。
2. **PageAgent.js 不能自然跨越 document reload。**普通链接导航、刷新或 H5 切换到新 document 时，承载 `PageAgentCore`、历史、iframe UI 和 `PageController` 的 JavaScript 上下文一起销毁。官方没有实现自动恢复历史或跨页会话接力。
3. **PageAgentExt 的 `MultiPageAgent` 可以跨普通网页导航及同一浏览器窗口内的多个标签页。**原因不是 PageAgent.js 获得了跨页能力，而是 Agent loop 运行在扩展侧栏/扩展页，页面 DOM 控制器由每次加载后重新注入的 content script 承担。
4. **同源单层 iframe 可读写；嵌套 iframe 与跨域 iframe 官方明确不支持。**普通 DOM 模态弹窗不是新页面，可操作；`window.open` 的独立浏览器窗口不在当前实现的控制范围内。
5. **官方仓库没有 Android WebView、WKWebView、App 页面栈或跨 WebView 支持实现。**因此不能把 Chrome 扩展的 MultiPageAgent 能力直接视为 App 可用能力。
6. 对每刻 App 来说，真正要补的不是一个“更强的 DOM Agent”，而是 **WebView 级 Page Runtime 调度层**：Agent 会话留在 ADP/AgentCore；每个当前可见 H5 document 注册自己的 `PageController`；原生容器负责页面/WebView 生命周期、路由上下文和消息转发。所有 DOM 句柄在页面或子页面切换后都必须作废并重新观察。

所以，对费用明细/行程明细应先按组件真实形态分类，不能统一当作“子表单”：

| 子表单形态 | P0 判断 |
|---|---|
| Web 同 document 的 DOM 弹窗/抽屉 | 可直接做 |
| Web 同源、单层 iframe | 可做，但必须专项回归 |
| Web 跨域 iframe 或独立窗口 | PageAgent.js 不可直接做 |
| App 同一 WebView 内 SPA 路由 | 可做，但每次路由后重新观察 |
| App 同一 WebView 的 document reload | 需要 SDK 重注入与服务端会话接力 |
| App 切换到另一个 WebView/原生页面 | 需要 App 容器桥接，Page Agent 原生方案不支持 |

## 1. PageAgent.js 与 PageAgentExt 是两个不同的运行模型

官方限制页明确把二者区分为：PageAgent.js “运行在页面内”，范围是“当前页面（为 SPA 设计）”；PageAgentExt 是浏览器扩展，范围是“任意网页、多标签页”，并增加新建、切换和关闭标签页能力。[官方限制页源码](https://github.com/alibaba/page-agent/blob/d02db1ee7c41f5315beda88bab2fe935c580f662/packages/website/src/pages/docs/introduction/limitations/page.tsx#L23-L79)

这一区分决定了跨页能力：

```mermaid
flowchart LR
    subgraph JS["PageAgent.js：与页面同生共死"]
        DOC["当前 document"]
        CORE["PageAgentCore / history"]
        PC["PageController / DOM refs"]
        DOC --- CORE
        DOC --- PC
    end

    subgraph EXT["PageAgentExt：Agent 与页面分离"]
        AGENT["扩展侧栏 / Hub 中的 MultiPageAgent"]
        SW["Extension service worker"]
        CS["当前页面 content script + PageController"]
        AGENT --> SW --> CS
    end
```

扩展官方页也明确说明：多页面任务、浏览器级导航与页面切换属于扩展能力；PageAgent.js 只负责页面内自动化。[Chrome 扩展官方文档源码](https://github.com/alibaba/page-agent/blob/d02db1ee7c41f5315beda88bab2fe935c580f662/packages/website/src/pages/docs/features/chrome-extension/page.tsx#L25-L55) [二者关系](https://github.com/alibaba/page-agent/blob/d02db1ee7c41f5315beda88bab2fe935c580f662/packages/website/src/pages/docs/features/chrome-extension/page.tsx#L92-L107)

## 2. 同一 SPA 内路由跳转：支持连续执行

`PageAgentCore.execute()` 是一个持续存在于当前 JS 上下文中的 Observe → Think → Action 循环；每一步都会重新调用 `pageController.getBrowserState()`。[核心循环](https://github.com/alibaba/page-agent/blob/d02db1ee7c41f5315beda88bab2fe935c580f662/packages/core/src/PageAgentCore.ts#L210-L375)

`PageController.getBrowserState()` 每次又会调用 `updateTree()`；后者清空旧 `selectorMap`，扫描当前 DOM，并建立新的索引到 DOM 节点引用。因此 SPA 路由切换、弹窗打开、列表更新之后，只要 document 没有销毁，下一轮观察就会看到新页面状态，而不是继续依赖旧 DOM 快照。[重新构建 DOM 树](https://github.com/alibaba/page-agent/blob/d02db1ee7c41f5315beda88bab2fe935c580f662/packages/page-controller/src/PageController.ts#L125-L209)

Core 还会比较相邻步骤的 URL；变化时向历史加入 `Page navigated to` 并等待 0.5 秒稳定。[URL 变化观察](https://github.com/alibaba/page-agent/blob/d02db1ee7c41f5315beda88bab2fe935c580f662/packages/core/src/PageAgentCore.ts#L538-L553) DOM 模块监听 `popstate`、`hashchange`、Navigation API，缺少 Navigation API 时还轮询 URL，路由变化时会立即清除旧高亮。[导航清理](https://github.com/alibaba/page-agent/blob/d02db1ee7c41f5315beda88bab2fe935c580f662/packages/page-controller/src/dom/index.ts#L539-L568)

由此可得：

- React Router/Vue Router 等保留同一 `window` 的路由切换，Agent loop 与历史保持；
- 路由后的 DOM 索引不会保持，下一轮会重新生成，这是正确行为；
- 页面稳定性仍取决于 `stepDelay` 和业务页面加载状态；Page Agent 只有固定等待及 `wait` 工具，没有业务级“子表单已加载”契约；
- 如果一次 action 点击后路由切换，而下一 action 使用的是重新观察产生的新索引，则可继续；外部 Agent 不应缓存并跨观察复用旧 index。

## 3. 普通导航与 document reload：PageAgent.js 的上下文会丢失

普通页面导航会销毁整个 document。PageAgent.js 的 `PageAgentCore`、内存历史、AbortController、Panel、PageController 和 DOM 引用都属于这个上下文；源码只有 `beforeunload` 清理高亮，没有持久化或恢复会话的实现。[卸载时仅清理高亮](https://github.com/alibaba/page-agent/blob/d02db1ee7c41f5315beda88bab2fe935c580f662/packages/page-controller/src/dom/index.ts#L548-L550)

官方维护者在“无需 Chrome 插件的多页面流程”Issue 中给出两个可能方向：

- 用同源 iframe wrapper，让 Agent 留在外层，frame 内只运行 controller；
- 每个页面都集成 Page Agent，通过 localStorage 或服务端保存状态，新页加载后创建新 Agent 并恢复历史。

但维护者同时指出刷新、多标签并发和错误唤醒会造成复杂边界，官方核心库当前没有实现；后端保存状态的架构可以自行二次开发。[官方维护者回复 #166](https://github.com/alibaba/page-agent/issues/166#issuecomment-4022849200) [后端状态接力回复](https://github.com/alibaba/page-agent/issues/166#issuecomment-4024449267)

因此，`Core` 能检测 URL 改变并不等于能跨 document reload。前者只在 Core 本身仍然存活时成立。

## 4. Web 子弹窗和 iframe

### 4.1 同 document 的模态弹窗/抽屉

如果所谓“子弹框”只是挂载在当前 document 中的 DOM（包括 Portal 到 `body`），它仍属于当前页面。下一轮 `updateTree()` 会重新扫描当前顶层交互元素，理论上可继续操作。

但业务上仍需验证：

- 弹窗是否使用语义化 input/select，还是自绘 Canvas；
- 下拉层是否被识别为顶层交互元素；
- 表格虚拟滚动是否只渲染当前可见行；
- 保存后弹窗关闭与父表回写是否存在异步延迟。

这些属于组件兼容性和页面稳定性问题，不属于跨页面问题。

### 4.2 同源 iframe

官方限制页将“同源 iframe（仅单层）”列为支持项，将“嵌套 iframe、跨域 iframe”列为不支持项。[官方限制表](https://github.com/alibaba/page-agent/blob/d02db1ee7c41f5315beda88bab2fe935c580f662/packages/website/src/pages/docs/introduction/limitations/page.tsx#L85-L129)

DOM 提取实现会访问 `iframe.contentDocument/contentWindow.document`，并将 iframe 的 child nodes 纳入同一棵 DOM 树；访问失败只警告并跳过。[iframe DOM 提取源码](https://github.com/alibaba/page-agent/blob/d02db1ee7c41f5315beda88bab2fe935c580f662/packages/page-controller/src/dom/dom_tree/index.js#L1667-L1684) 这也解释了同源限制：浏览器同源策略不允许父页读取跨域 frame 的 document。

同源 iframe 的“能看不能点”问题在 1.6.0 被官方修复，Changelog 将其描述为更可靠的同源 iframe DOM 提取与动作。[1.6.0 Changelog](https://github.com/alibaba/page-agent/blob/d02db1ee7c41f5315beda88bab2fe935c580f662/docs/CHANGELOG.md#L174-L180) [官方 Issue #237](https://github.com/alibaba/page-agent/issues/237#issuecomment-4103733356)

但“支持”不应理解为无限嵌套、跨域或任何第三方控件都可靠。P0 应明确限定为单层、同源，并对实际费用/行程组件做动作回归。

### 4.3 跨域 iframe

官方维护者明确回答：跨域 iframe 因浏览器限制不能直接读取或操作；若通过状态转发机制调度，需要基于 controller 解耦架构二次开发，不适合放入核心库。[Issue #269 官方回复](https://github.com/alibaba/page-agent/issues/269#issuecomment-4072811161) [Issue #320 官方回复](https://github.com/alibaba/page-agent/issues/320#issuecomment-4096716015)

对本项目而言，正确方案不是“穿透跨域”，而是在 iframe 内也部署受信任的 Page Runtime，然后通过父页面 SDK/AgentCore 路由消息；若无法在 frame 内部署，P0 就不能承诺自动操作。

### 4.4 独立浏览器窗口

`window.open` 打开的独立窗口不是 DOM 弹窗。维护者说明：JS 版只能操作页面内；扩展能操作同一窗口中的多个 tab，但独立弹窗窗口也不支持。[Issue #382 官方回复](https://github.com/alibaba/page-agent/issues/382#issuecomment-4175470276)

## 5. Chrome 扩展 MultiPageAgent 为什么能跨导航

扩展把 Agent loop 和页面控制器分离：

- `MultiPageAgent` 在扩展侧创建 `TabsController` 与 `RemotePageController`；每一步先同步标签页状态，再等待当前 tab 加载完成。[MultiPageAgent](https://github.com/alibaba/page-agent/blob/d02db1ee7c41f5315beda88bab2fe935c580f662/packages/extension/src/agent/MultiPageAgent.ts#L19-L83)
- `RemotePageController` 通过 `chrome.runtime.sendMessage` 将观察和动作发送给目标 tab 的 content script；点击后固定等待 1 秒，为导航启动留时间。[RemotePageController](https://github.com/alibaba/page-agent/blob/d02db1ee7c41f5315beda88bab2fe935c580f662/packages/extension/src/agent/RemotePageController.ts#L21-L164)
- content script 在当前 document 内按需创建新的 `PageController`，接收 `get_browser_state`、`click_element`、`input_text` 等远程动作。[content script controller](https://github.com/alibaba/page-agent/blob/d02db1ee7c41f5315beda88bab2fe935c580f662/packages/extension/src/agent/RemotePageController.content.ts#L1-L103)
- `TabsController` 轮询 Chrome 当前标签页状态，更新 URL、标题和 `loading/complete`；每步最多等待 4 秒离开 loading 状态。[标签页加载等待](https://github.com/alibaba/page-agent/blob/d02db1ee7c41f5315beda88bab2fe935c580f662/packages/extension/src/agent/TabsController.ts#L296-L378)
- 1.12.0 改为按需拉取 tab 状态，避免 MV3 service worker 被回收后长期连接失效。[1.12.0 Changelog](https://github.com/alibaba/page-agent/blob/d02db1ee7c41f5315beda88bab2fe935c580f662/docs/CHANGELOG.md#L8-L11)

导航后保持的是：

- 扩展侧的 `PageAgentCore` 实例；
- 当前 task、history、step 与模型 memory；
- 浏览器 tab ID 和扩展侧任务状态。

导航后不保持的是：

- 旧 document 的 PageController 实例；
- 旧 selectorMap、元素 index 与 DOM `ref`；
- 旧页面上的高亮和遮罩 DOM。

新 document 的 content script 重新创建 PageController，下一轮重新观察。也就是说，MultiPageAgent 的本质是 **Agent 会话跨页，页面执行端按页重建**。

此外，扩展多 tab 不是“任意窗口”控制。默认跟踪初始 tab 和任务创建/归组的 tab；`experimentalIncludeAllTabs` 才纳入同一窗口的所有未固定且允许 content script 的标签页。[TabsController 初始化](https://github.com/alibaba/page-agent/blob/d02db1ee7c41f5315beda88bab2fe935c580f662/packages/extension/src/agent/TabsController.ts#L32-L130) 官方也将其标注为实验性能力。[配置文档](https://github.com/alibaba/page-agent/blob/d02db1ee7c41f5315beda88bab2fe935c580f662/packages/website/src/pages/docs/features/chrome-extension/page.tsx#L185-L220)

## 6. App H5 WebView：不能直接照搬扩展版

在固定提交的官方仓库中搜索 `WebView`、`WKWebView`、Android、iOS，没有找到 Page Runtime、原生桥、页面栈或多 WebView 控制实现。官方支持文档也只区分页面内 JS 与 Chrome 扩展，没有宣称 App WebView 支持。

因此，应按 App 的实际导航方式判断：

| App 行为 | JS 上下文 | Page Agent 原理上的结果 |
|---|---|---|
| 同一 WebView、同一 document 的 SPA 路由 | 保持 | Core 与任务可继续，下一轮重建 DOM 索引 |
| 同一 WebView 加载新 URL/document | 销毁并新建 | 注入 SDK、UI 和本地 PageController 均丢失；必须重注入与接力 |
| 原生导航 push 到另一个 WebView | 原 WebView 可能隐藏或销毁 | 新 WebView 是另一个执行端，需要原生容器做路由注册与消息转发 |
| 跳到原生页面 | 没有 DOM | PageController 无法操作，需原生 capability adapter |

需要特别注意：若 SDK 的 AI iframe 也注入在 H5 document 中，document reload 不只会中断填单动作，还会同时销毁语音/任务条 UI。若任务和语音会话要跨页面存活，App 端更稳妥的承载位置是原生壳层或一个不会随业务 WebView 导航销毁的独立 UI WebView，而不是当前业务 document。

## 7. 对每刻 SDK/AgentCore 的建议

### 7.1 不照搬 PageAgent.js 的“Agent 与页面同生命周期”

本项目已经确定 Agent 推理循环位于 ADP/AgentCore，因此应借鉴 MultiPageAgent 的分离方式，而不是把 LLM loop 放回 JS SDK：

```mermaid
flowchart TB
    CORE["ADP / AgentCore\n持有 FormSession、计划、历史"]
    ROUTER["Page Runtime Router\n定位当前可见页面上下文"]
    W1["Web/H5 document A\nSDK PageController"]
    W2["子表单 document B\nSDK PageController"]
    NATIVE["App Native Bridge\nWebView 生命周期与前后台状态"]

    CORE <--> ROUTER
    ROUTER <--> W1
    ROUTER <--> W2
    ROUTER <--> NATIVE
```

AgentCore 保持：`FormSession`、业务计划、已填写证据、用户确认、操作历史和下一步。SDK Page Runtime 只保持当前 document 的观察与动作能力。

### 7.2 引入页面上下文，而不是跨页复用元素 index

建议动作协议至少携带：

```ts
interface PageContext {
  runtimeId: string        // 某个 SDK 注入实例
  webViewId?: string       // App 容器分配
  documentId: string       // 每次 document load 重新生成
  route: string
  visibility: 'active' | 'background' | 'destroyed'
  parentContextId?: string // 子页面/子表单来源
}

interface ElementHandle {
  documentId: string
  observationId: string
  elementId: string        // 仅在本次 observation 内有效
}
```

强制规则：

- route change 后重新观察；
- documentId change 后所有旧 ElementHandle 无条件失效；
- WebView change 后先等待新 runtime 注册并报告 ready；
- 一个动作只能针对 active context；
- 任何导航动作的结果只表示“导航已触发”，不表示目标子页面已经可操作；
- 必须等待 `context.ready + expected page signature` 后再继续。

这比 Page Agent 当前单纯依赖 URL 和固定等待更适合业务表单。

### 7.3 子表单采用能力分级

P0 不应承诺“通用子表单自动填”。建议启动一次组件盘点，并为每个组件登记：

```text
组件名 / Web实现 / App实现 / 是否同document / 是否iframe / 是否同源 /
是否新WebView / 页面识别特征 / 可执行动作 / 保存回写事件 / 已验证版本
```

然后分三级：

1. **L1：Inline/Modal Subform**
   同 document 的弹窗、抽屉、折叠区。SDK 重新观察后直接操作，作为 P0 主路径。
2. **L2：Routed Subform**
   同一 SPA 路由或同源单层 iframe。需要 `PageContext`、进入/保存/返回三段状态机，专项验证后开放。
3. **L3：External Subform**
   document reload、跨 WebView、跨域 iframe或原生页面。需要 App/宿主桥接或专用适配器；没有桥接时只导航并提示用户接管，不宣称自动填写。

### 7.4 费用明细/行程明细不要让 LLM逐字段探索

即使页面可操作，几十至 100 条明细用 Page Agent 的“一步一次 LLM + 一次 DOM 动作”会非常慢且昂贵。建议：

- AgentCore 先从 MCP 形成结构化明细数据；
- 平台 `FormExecutionCore` 识别费用/行程子表单类型和进入方式；
- SDK 暴露批量语义动作，如 `appendExpenseRows(rows)`、`fillCurrentSubform(data)`；
- 批量动作内部按组件适配执行并逐行验证，不让 LLM 为每个单元格选择 DOM index；
- Agent 只处理结构映射、歧义和失败恢复；
- AI 来源/依据随批量动作一起注入字段或行级标记。

Page Agent 适合做通用 fallback 和未知页面探索，但不应成为已知高频子表单的唯一执行路径。

## 8. 建议的 P0 范围与验证清单

### P0 可承诺

- Web：当前 document 的主表与 DOM 子弹窗；
- Web：经过白名单验证的同源单层 iframe；
- App/H5：当前 WebView、当前 document 内的主表与 SPA 子页面；
- 页面/路由切换后重新观察，不跨页面复用 DOM 句柄；
- SDK runtime 失联时 AgentCore 保留任务，UI 提示等待页面恢复或用户接管。

### P0 不承诺

- 任意跨域 iframe；
- 独立浏览器弹窗窗口；
- 未接 App Bridge 的跨 WebView 操作；
- 原生页面控件操作；
- document reload 后无感继续；
- 任意动态子表单零适配、100 条明细逐字段通用执行。

### 上线前必须实测

1. Web 费用明细弹窗：打开、批量填、保存、父表回写；
2. Web 行程明细弹窗：动态行、下拉候选、日期/城市级联；
3. 同源 iframe：输入、选择、点击、滚动、保存；
4. App 每种子表单：确认是 SPA route、reload、新 WebView 还是原生页；
5. App 返回主表后：runtime/context 是否恢复、父表数据是否回写；
6. 用户在子页面手动修改时：字段级接管是否跨 route 保留；
7. 页面被系统回收、刷新、退后台后：FormSession 恢复与 UI 提示；
8. 100 条明细：总耗时、页面渲染稳定性、失败重试和模型调用次数。

## 9. 最终判断

“Page Agent 不支持跨页面”对于 PageAgent.js 是一个基本正确但过于粗略的说法：

- **SPA route：支持连续执行；**
- **document reload：不支持无缝保持；**
- **Chrome tab/page：扩展版通过远程 controller 支持；**
- **App WebView：官方没有提供对应调度层。**

对本项目最有价值的不是移植 Chrome tab 管理代码，而是移植其架构思想：

> 让 Agent 会话独立于页面生命周期；页面/PageController 可以随 document 或 WebView 重建；每次切换后重新注册上下文、重新观察、重新生成句柄，再继续执行。

这套能力必须成为 JS SDK + App Native Bridge + AgentCore 的共同协议。若只增强当前 document 的 DOM 感知，Web 子弹窗可以跑通，但 App 子页面迟早会在 reload、跨 WebView 和生命周期回收处中断。
