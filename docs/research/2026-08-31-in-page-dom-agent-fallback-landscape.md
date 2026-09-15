# 页面内 IIFE DOM Agent：交互与兜底方案全景复核

- 调研日期：2026-08-31
- 范围：**同一页面、页面内 IIFE**。不假设浏览器扩展、DevTools/CDP 调试端口、WebDriver、远程浏览器进程或业务页面 class/字段规则。
- 问题：在通用 SDK 已有的 Observe → Act → Verify 基础上，能借鉴哪些成熟实现来提高复杂组件的发现与操作稳定性；哪些能力在 IIFE 边界内根本不可得。
- 方法：复核既有 Page-Agent / Midscene 调研，并阅读 Page-Agent、browser-use、Stagehand 的一手源码/官方文档，以及 Playwright、Chrome DevTools Protocol、WebDriver 和 Web 标准。

## 结论先行

这不是“再引入一个 Agent 框架”能解决的问题。各框架稳定性的共同来源是 **每个原子操作前重建当前交互面、以明确的可执行目标行动、把操作后的新事实带回下一轮**；差异在于它们取得事实和派发输入的权限层级不同。

在 IIFE 内，值得沉淀的是一套统一的 `Candidate → Preflight → Dispatch → Settle → Verify → Reobserve` 执行内核，而不是把 Page-Agent、Stagehand 或 browser-use 作为并列运行的黑盒兜底。原因如下：

1. Page-Agent 的页内 DOM `PageController` 动作策略可参考/局部移植；其完整 Agent loop 不能与现有 AgentCore 并行拥有决策权。
2. browser-use 的不少候选发现优势来自 CDP 的 Accessibility/DOMSnapshot/paint order 与 DevTools listener 枚举，IIFE 不能获得，不能承诺“复用”。
3. Stagehand 与 Playwright 的高稳定点击依赖其持有浏览器控制权；可借鉴“观察后执行、动作前 actionability、失败后受限 Agent fallback”的编排，不能在 IIFE 内获得其同等的受信任输入与跨域能力。
4. 因此本项目可做的最小正确增强是：**同一 handle 和同一 observation 版本下的多策略派发，以及按动作类型定义的验证证据**。验证未观察到，不等于动作失败，更不应自动再次点击。

这条路线仍是零业务侵入：候选、活跃层、命中、DOM 状态差异和可滚动性全部来自页面当前事实；没有“费用类型”“餐饮费”、页面 class 或平台字段映射。

---

## 1. 复核已有研究：哪些结论保持、哪些需要收紧

本项目已有两份直接相关的研究：

- [2026-08-25 Page-Agent / Midscene 能力调研](./2026-08-25-page-agent-midscene-sdk-capability-research.md)
- [2026-08-27 通用 DOM 可操作性发现与执行策略](./2026-08-27-dom-interactability-discovery-and-execution.md)

### 保持成立

- SDK 只表述 DOM 事实与原子操作；任务理解、恢复与是否请求人工确认属于 AgentCore。Page-Agent 自己也将页面控制与 Core loop 分层：其 controller 会生成本轮浏览器状态并按索引操作，[`PageController.ts` L125-L218](https://github.com/alibaba/page-agent/blob/d02db1ee7c41f5315beda88bab2fe935c580f662/packages/page-controller/src/PageController.ts#L125-L218)；Core 会把工具结果带入后续步骤，[`PageAgentCore.ts` L429-L467](https://github.com/alibaba/page-agent/blob/d02db1ee7c41f5315beda88bab2fe935c580f662/packages/core/src/PageAgentCore.ts#L429-L467)。
- 页面内 Click/Fill/Scroll 应走少量原子动作，而不是让模型或 SDK 直接理解业务字段。Stagehand 官方同样建议将多步骤拆成单步，复杂流程才由 Agent 编排，[`act.mdx` L47-L59](https://github.com/browserbase/stagehand/blob/537604af0e0eb2f4ee5d0cff55d7b00ae91d2a82/packages/docs/v3/basics/act.mdx#L47-L59)。
- 对 portal、弹层、虚拟列表、受控输入、同源 iframe，必须每步重新观察；旧句柄/旧索引不能跨重渲染复用。

### 新增发现

1. **不能把 browser-use 的“能识别事件监听器”当 IIFE 启发式。**它在 CDP `Runtime.evaluate` 中显式开启 DevTools command-line API，再使用 `getEventListeners`；源码自己也说明此函数只在 DevTools context 可用，[`service.py` L456-L567](https://github.com/browser-use/browser-use/blob/d379a328879f41cbece3b052fb5102c82032c2e5/browser_use/dom/service.py#L456-L567)。标准页面 JavaScript 没有枚举其他代码已注册 listener 的 API；DOM 标准只定义注册/移除 listener，[DOM Standard: EventTarget](https://dom.spec.whatwg.org/#interface-eventtarget)。
2. **“可见”与“能收到事件”必须拆开。**browser-use 同时取样式、bounds、cursor、pointer-events、paint order，[`enhanced_snapshot.py` L16-L29](https://github.com/browser-use/browser-use/blob/d379a328879f41cbece3b052fb5102c82032c2e5/browser_use/dom/enhanced_snapshot.py#L16-L29)；Playwright 的 actionability 也将 Visible、Stable、Receives Events、Enabled 分开检查，[Playwright actionability](https://playwright.dev/docs/actionability)。IIFE 虽没有 paint-order snapshot，仍可用 `elementFromPoint()` 与祖先/子树命中验证来补足“未被遮挡”。
3. **成功的机械派发与业务可见效果是两种不同结论。**Stagehand 的 `act()` 返回已执行的 selector/action 序列，[`act.mdx` L61-L83](https://github.com/browserbase/stagehand/blob/537604af0e0eb2f4ee5d0cff55d7b00ae91d2a82/packages/docs/v3/basics/act.mdx#L61-L83)；它的 fallback 是 direct `act()` 抛错后才交给 Agent 找新的多步路径，[`agent-fallbacks.mdx` L12-L47](https://github.com/browserbase/stagehand/blob/537604af0e0eb2f4ee5d0cff55d7b00ae91d2a82/packages/docs/v3/best-practices/agent-fallbacks.mdx#L12-L47)。因此 SDK 不应因为一个宽泛的 DOM fingerprint 未变化，就否定已经派发且可能成功的点击。

### 修正/收紧已有表述

- “借鉴 browser-use DOM service”应改为“借鉴其**证据模型**，不复用实现”。它依赖 CDP `Accessibility.getFullAXTree`、`DOMSnapshot.captureSnapshot` 和浏览器 session，[`service.py` L357-L380](https://github.com/browser-use/browser-use/blob/d379a328879f41cbece3b052fb5102c82032c2e5/browser_use/dom/service.py#L357-L380)、[`service.py` L569-L699](https://github.com/browser-use/browser-use/blob/d379a328879f41cbece3b052fb5102c82032c2e5/browser_use/dom/service.py#L569-L699)。这不是可塞入任意页面的依赖。
- “完全模拟真实用户点击”应改为“尽可能模拟事件协议”。页面脚本用 `dispatchEvent()` 创建的事件不是 trusted event；DOM 标准定义 event 的 `isTrusted`，脚本派发不会把它变成浏览器用户输入，[DOM Standard: `Event.isTrusted`](https://dom.spec.whatwg.org/#dom-event-istrusted)。若宿主明确拒绝非 trusted 输入，IIFE 不能以更多 mouse/pointer 事件绕过它。
- “等待页面稳定”不能等同于固定延迟或 `networkidle`。SPA 可能永远有轮询/埋点；IIFE 也无法观察所有网络请求。应只等待与该动作相关的、可观察的 settle 条件。

---

## 2. 市面实现的机制与 IIFE 可用性

| 实现/标准 | 一手证据 | 可直接用于页面 IIFE | 可借鉴 | IIFE 中不适用的部分 |
| --- | --- | --- | --- | --- |
| **Page-Agent PageController** | 点击先滚入可视区，按 pointer/mouse 序列并调用 `click()`；输入使用原生 value setter + input 事件，[`actions.ts` L57-L125](https://github.com/alibaba/page-agent/blob/d02db1ee7c41f5315beda88bab2fe935c580f662/packages/page-controller/src/actions.ts#L57-L125)、[`actions.ts` L220-L232](https://github.com/alibaba/page-agent/blob/d02db1ee7c41f5315beda88bab2fe935c580f662/packages/page-controller/src/actions.ts#L220-L232)。 | **局部可以。**DOM helper 和事件次序可适配进现有 executor；不应同时维护第二套索引/handle。 | 观察刷新、命中测试、原生 setter、失败作为下一轮上下文。 | 它的完整 `PageAgentCore` 自带 LLM、历史与循环，和 AgentCore 重叠；不应双 Agent。 |
| **browser-use DOM service** | 合成 DOM、AX tree、DOM snapshot；交互判定合并 native tag、ARIA、CDP listener、cursor，[`clickable_elements.py` L39-L42](https://github.com/browser-use/browser-use/blob/d379a328879f41cbece3b052fb5102c82032c2e5/browser_use/dom/serializer/clickable_elements.py#L39-L42)、[L174-L245](https://github.com/browser-use/browser-use/blob/d379a328879f41cbece3b052fb5102c82032c2e5/browser_use/dom/serializer/clickable_elements.py#L174-L245)。 | **不能直接。** | 分层证据、可见性/滚动/遮挡分离、为 observation 保留每种证据的来源。 | CDP AX、paint order、`isClickable`、DevTools listener、跨域 frame target。 |
| **Stagehand** | `observe()` 返回 `{description, method, arguments, selector}` 的结构化动作，[`observe.mdx` L64-L75](https://github.com/browserbase/stagehand/blob/537604af0e0eb2f4ee5d0cff55d7b00ae91d2a82/packages/docs/v3/basics/observe.mdx#L64-L75)；先 observe/validate 再 act，[`observe.mdx` L131-L154](https://github.com/browserbase/stagehand/blob/537604af0e0eb2f4ee5d0cff55d7b00ae91d2a82/packages/docs/v3/basics/observe.mdx#L131-L154)。 | **不能直接。**它要求 Stagehand page，或 Puppeteer/Playwright page，[`observe.mdx` L180-L210](https://github.com/browserbase/stagehand/blob/537604af0e0eb2f4ee5d0cff55d7b00ae91d2a82/packages/docs/v3/basics/observe.mdx#L180-L210)。 | 结构化 Candidate/Action、先确定性后 agent fallback、缓存必须与页面状态绑定。 | 内置模型定位、XPath selector 生成、浏览器控制、跨 frame/shadow 的浏览器级遍历。 |
| **Playwright** | 每个 Locator action 自动等待可见、稳定、接收事件、启用等检查，[官方 actionability 文档](https://playwright.dev/docs/actionability)；Locator 也会在每次 action 时重新定位，[官方 locators 文档](https://playwright.dev/docs/locators)。 | **不能直接。**需要 Node/Python 进程通过 CDP/浏览器协议控制页面。 | `Preflight` 检查清单、单次 action 的重定位语义、失败诊断字段。 | 浏览器级自动等待、真实输入派发、跨页面/跨域 frame、trace/video。 |
| **Chrome DevTools Protocol** | `Input.dispatchMouseEvent`、`Input.insertText` 等由调试客户端调用，[CDP Input domain](https://chromedevtools.github.io/devtools-protocol/tot/Input/)；DOMSnapshot/Accessibility 也是调试协议 domain。 | **不能。**页面 JS 不能自行连接浏览器调试端口。 | 对 debug 模式定义更细的输入/命中/坐标诊断字段。 | 受信任浏览器输入、全 AX tree、DOM snapshot、target/frame 管理。 |
| **WebDriver / Selenium** | WebDriver 规范定义 element interactability 和 Actions 输入源，[WebDriver §12.1 interactability](https://www.w3.org/TR/webdriver2/#interactability)、[§15 Actions](https://www.w3.org/TR/webdriver2/#actions)。 | **不能直接。**需要 WebDriver remote end。 | 将“元素可见”升级成“指针可交互”的概念；把输入序列与验证分离。 | OS/浏览器驱动层输入、窗口/多 tab 控制、文件选择等 privileged capability。 |

结论不是这些框架谁“更优”，而是权限层级不同：Page-Agent 一部分本身就在页面内；browser-use/Stagehand/Playwright/WebDriver 的稳定性包含浏览器控制进程所提供的能力。IIFE 只能借鉴其**状态机与证据标准**，不能声称同等物理能力。

---

## 3. 建议沉淀的通用 IIFE 执行内核

以下是与任意业务无关、可在页面中实现的最小策略。它不把“Select / DatePicker / 费用类型”写成特殊分支；组件只是由当前 DOM 暴露出的 role、状态、布局和可点击候选所组成的状态机。

```text
最新 DOM observation
  → Candidate discovery（从 active surface 收集候选与动作证据）
  → Preflight（当前 handle 是否仍有效、是否可命中/可写/可滚）
  → Dispatch（一次、可追踪的动作派发）
  → Settle（等待相关 DOM 条件或很短上限）
  → Verify（动作专属证据；结论不混同）
  → Reobserve（产生新 revision，交给 AgentCore）
```

### 3.1 Candidate discovery：输出证据，不输出伪确定性

对每个候选、每种可用动作分别记录以下事实，避免一个抽象分数掩盖“为什么可点”：

| 证据类别 | IIFE 可获得的通用事实 | 允许推出的动作 |
| --- | --- | --- |
| 原生契约 | `button/a/input/select/textarea/option/summary`、`disabled/readOnly`、`contenteditable` | click / fill / select / press |
| 可访问性 | `role`、`aria-expanded`、`aria-selected`、`aria-controls`、关联 label/name | click / select / expand |
| 布局与命中 | 非零 client rect、computed style、`pointer-events`、中心点 `elementFromPoint`、`cursor:pointer` | click 候选；须标记为推断 |
| 状态与结构 | 最上层 dialog/popover/menu/listbox、焦点、滚动范围、同名候选数量 | 表面隔离、scroll、消歧 |
| 内容 | 可见文本、placeholder、title、`aria-label` | 只用于命名/选择，不单独证明可点击 |

`active surface` 应始终优先最上层可命中的 dialog/popover/menu/listbox；portal 不依据某个组件库 class 识别，而依据其位置/层级、可见的可交互子孙和实际命中。已有 AntD portal 修复应继续沿用这一原则，而不是回退到 class 判断。

**不可引入的 browser-use 规则：**`has_js_click_listener`。它虽然很有价值，但依赖 DevTools API，且源码将全量扫描限制在 10,000 DOM 元素和 100 个 listener 结果以内以控制成本，[`service.py` L464-L564](https://github.com/browser-use/browser-use/blob/d379a328879f41cbece3b052fb5102c82032c2e5/browser_use/dom/service.py#L464-L564)。IIFE 只能把 `onclick` property、ARIA、cursor、命中与祖先关系当作证据。

### 3.2 Preflight：借鉴 Playwright，但明确 IIFE 的降级

每次派发前在**当前 observation revision**检查：

1. handle 指向的节点仍 `isConnected`，且在同一 document / 可访问的同源 frame；否则 `stale`。
2. 目标不是 `disabled`、`aria-disabled=true` 或不允许此动作的原生类型；否则 `rejected`。
3. 有可用 client rect、非 `display:none/visibility:hidden/opacity:0/pointer-events:none`；否则 `rejected`。
4. Click 的中心/候选点命中目标自身、其子孙或批准的可交互祖先；否则 `blocked-by-overlay`，附命中节点的通用诊断。
5. Fill 对 input/textarea/contenteditable 进行 focus 与读写能力检查；Scroll 只对真实有 `scrollHeight > clientHeight` 或横向溢出的最近容器派发。

这模拟 Playwright 的 actionability 目的，但不假装拥有它的自动等待或 trusted input。对于持续动画/遮罩，应以 `requestAnimationFrame` 连续两帧相同 rect、或 `MutationObserver` 观察目标/活跃层变化作为小范围 settle 条件；到短上限后返回 **已派发但尚未验证**，而不是重复点击。

### 3.3 Dispatch：同一个 action 只有一个派发记录

点击可采取不含业务判断的由强到弱策略，并在 trace 写明实际使用的策略：

1. 将目标滚至可见的最小范围，重新命中。
2. 聚焦可聚焦目标；在可命中的目标或其命中子节点派发 `pointerover → pointerenter → pointerdown → mousedown → pointerup → mouseup → click`，再调用 `.click()` 仅一次。
3. 若 wrapper 不命中但一个可交互祖先/子孙命中，选择命中节点，并记录 `retargetedTo` 的 DOM 事实；不选择任意“文本最近的元素”。

这与 Page-Agent 页内 action 的事件序列思路一致，[`actions.ts` L57-L126](https://github.com/alibaba/page-agent/blob/d02db1ee7c41f5315beda88bab2fe935c580f662/packages/page-controller/src/actions.ts#L57-L126)。但它必须保留“synthetic”标记，不能承诺可绕过 trusted-event 检查。

输入可复用 Page-Agent 的原型原生 `value` setter、`input`/`change`/`blur` 顺序，并在每次写入后读回值；其源码对 React 受控 input 已采用该方式，[`actions.ts` L220-L232](https://github.com/alibaba/page-agent/blob/d02db1ee7c41f5315beda88bab2fe935c580f662/packages/page-controller/src/actions.ts#L220-L232)。对 contenteditable 只能定义为 best effort；对文件选择、OS 原生控件及明确需 trusted input 的控件，应公开返回不支持/请求人工，而不是隐式执行 JavaScript 绕过。

### 3.4 Settle 与 post-action verification：以“观察证据”而非单一大 diff 定义成功

建议 `ActionResult` 将机械派发与效果验证分开：

```ts
type Dispatch = 'not-dispatched' | 'dispatched'
type Verification =
  | { state: 'confirmed'; evidence: Evidence[] }
  | { state: 'not-observed'; waitedMs: number; observation: PageObservation }
  | { state: 'blocked'; evidence: Evidence[] }

type Evidence =
  | { kind: 'value'; before?: string; after: string }
  | { kind: 'aria'; attribute: string; before?: string; after?: string }
  | { kind: 'surface'; before: SurfaceId[]; after: SurfaceId[] }
  | { kind: 'focus'; before?: ElementId; after?: ElementId }
  | { kind: 'scroll'; before: number; after: number }
  | { kind: 'node'; target: 'attached' | 'detached' }
  | { kind: 'url'; before: string; after: string }
```

各动作可确认的**通用**证据如下：

| 动作 | 可确认效果 | 不能强制要求的效果 |
| --- | --- | --- |
| `fill` / `select` | 控件 value/checked/selected、关联 ARIA/name、可见显示值回读 | 整页文本或全局 DOM 大幅变化 |
| `click` 打开器 | `aria-expanded`、新 active surface、焦点、候选出现 | URL/全局 surface 一定变化 |
| `click` option/tab/date | selected/checked/active descendant、显示值、旧 surface 关闭 | 立刻导航或 DOM 数量变化 |
| `scroll` | 同一容器 `scrollTop/scrollLeft` 改变，或其虚拟窗口内容改变 | 页面根滚动一定变化 |
| `click` 保存/提交 | URL、目标消失、成功消息、按钮 busy/disabled、表单状态 | 任意一个短时间 DOM diff；副作用不明时不能重试 |

这是对当前 `Expected DOM effect was not observed` 的根治方向：它应表达为 `dispatch=dispatched, verification=not-observed`，而非 `rejected` 或 `task.failed`。AgentCore 拿到新的 observation 后可选择下一步；对提交/删除等副作用动作，`not-observed` 必须默认暂停，不自动重派。

### 3.5 Fallback：只在确定“未派发”时切换策略

Stagehand 的模式是“先 direct action，失败后让 Agent 探索新的路径”，而不是对同一个按钮盲目重击，[`agent-fallbacks.mdx` L12-L25](https://github.com/browserbase/stagehand/blob/537604af0e0eb2f4ee5d0cff55d7b00ae91d2a82/packages/docs/v3/best-practices/agent-fallbacks.mdx#L12-L25)。对应到当前架构：

```text
preflight failed (未派发)
  → 在同一最新 surface 中尝试另一个“有独立证据”的 hit target
  → 仍失败：返回 rejected + observation，AgentCore 重规划

已派发 + confirmed
  → 成功，进入下一轮 observation

已派发 + not-observed
  → 不自动重派；返回不确定事实，AgentCore 决定继续观察/换路径/请求人工

已派发 + blocked
  → 返回遮挡/权限事实；不以重复 click 解决
```

限制“同一 action / 同一 revision 只派发一次”可取代目前过度宽泛的重复操作阻断：阻断的 key 应为 `{documentId, observationId, targetHandle, actionType, normalizedArguments}`，页面 revision 改变或用户接管后的新 observation 才允许重新评估。这样既防止 double-submit，也不会因为“打开下拉后看到新 option”而误拦后续选择。

---

## 4. 各机制在 IIFE 的可行性与预期收益边界

| 能力 | IIFE 可行性 | 可改善的失败类型 | 不能解决的失败类型 |
| --- | --- | --- | --- |
| active surface + portal 发现 | 高 | modal 外 portal、dropdown option 漏发现、背景误操作 | 候选未挂载的虚拟列表、跨域 frame |
| action-specific preflight | 高 | 被遮挡、disabled、不可滚动、旧 handle | listener 在祖先/框架私有层且无其他信号 |
| hit-tested pointer fallback | 高（合成事件） | wrapper/真实点击子节点不一致、依赖 pointer/mouse 次序的普通组件 | 仅接受 trusted input 的页面 |
| native setter + input/change/blur | 高 | React/Vue 普通受控 input 回读、普通 textarea | 编辑器私有模型、文件上传、OS pickers |
| MutationObserver + rAF settle | 高 | 动画后 popup、异步渲染、避免固定长等待 | 网络完成/业务后端成功本身 |
| action-specific verify | 高 | 成功点击被“全局 DOM 没变化”误判、无效重复 click | 业务上“请求已写入但页面没有任何事实” |
| browser-use AX/paint/listener | 无 | — | 必须 CDP/扩展/远程控制 |
| Playwright/CDP/WebDriver trusted input | 无 | — | 必须外部浏览器控制权限 |
| 视觉模型 | IIFE 内仅有限（Canvas/截图权限、模型服务另计） | Canvas/纯视觉文本、DOM 语义缺失 | 隐私、延迟、成本、跨域截图限制；不应作为当前 DOM bug 的默认兜底 |

这里的“高”仅表示技术可实现，并非保证自动化率。精确提升需要在 P0 DOM benchmark 中以场景 × 动作 × 证据记录度量：候选发现率、preflight 拦截的无效派发比例、已派发后 confirmed/not-observed 分布、人工接管率、重复派发率、端到端成功率和平均 settle 时长。没有这些样本，不能诚实地给出一个泛化的准确率提升百分点。

---

## 5. 不建议现在做的事情

1. **不直接 npm 依赖完整 page-agent / Stagehand / browser-use。**前两者各自持有 action/selector/LLM 或浏览器 session；并入会制造两个 page state、两个重试器和两份日志。browser-use 还是 Python+CDP 服务，不符合书签 IIFE 交付形式。
2. **不在 SDK 添加 AntD、Maycur 或业务字段 class matcher。**它能掩盖 demo 问题，却不能提高陌生页面的泛化率，也违反当前边界。
3. **不用固定秒数解决 `not-observed`。**这只会让正确操作变慢，且遇到后台轮询仍会不稳定。
4. **不把 listener monkey patch 当通用发现手段。**它只能看到 patch 后注册、会污染宿主行为，并无法恢复框架委托关系；browser-use 的 listener 路径明确依赖 DevTools API，不是这个问题的替代方案。
5. **不以“自动重试 click”作为自愈。**它对保存/提交可能重复创建数据。自愈应是重新观察后的新路径，而非同一派发的重复。

---

## 6. 后续设计输入（尚未进入开发）

如果决定立项，建议先以一个不扩展协议表面太多的内部执行契约进行 Spike：

```ts
interface InteractionStrategy {
  readonly id: 'native' | 'pointer-sequence' | 'value-setter' | 'scroll'
  canAttempt(target: Element, action: PageAction, facts: ElementFacts): Decision
  dispatch(target: Element, action: PageAction): Promise<DispatchTrace>
}

interface VerificationPlan {
  waitForRelevantSettle(before: Observation): Promise<void>
  verify(before: Observation, after: Observation, trace: DispatchTrace): Verification
}
```

`InteractionStrategy` 是 runtime 内部实现，不是组件/业务 Adapter API；唯一对 AgentCore 暴露的是当前已经需要的 observation、执行结果和可验证 trace。这样可以先验证“命中 + 事件序列 + 动作专属验证”是否解决复杂 Select/Date/portal 的真实样本，再决定是否投入更宽的 DOM serializer 或视觉能力。

### 建议的验证顺序

1. 为 demo 加入不绑定任何 class 的断言样例：portal Select、带 animation 的弹层、label-wrapper input、虚拟滚动列表、被遮罩的按钮、无视觉变化的 click、异步保存。
2. 先让每个样例产生 `dispatch` 与 `verification` 的可读 trace；没有 trace 的成功率数字不可信。
3. 再以现有真实页面 debug log 重放相同动作，确认 SDK 不通过“餐饮费/差旅”等业务词才能找到或操作元素。
4. 仅当 DOM 证据确实不足（Canvas、closed shadow、trusted-only、跨域）时，单列视觉/浏览器控制方案，不把它伪装为 IIFE fallback。

---

## 引用与版本固定

- Page-Agent commit：`d02db1ee7c41f5315beda88bab2fe935c580f662`（MIT）；其页内 controller/action 与 core 源码见文中行链。
- browser-use commit：`d379a328879f41cbece3b052fb5102c82032c2e5`；文中以其 DOM service 与 clickable detector 源码为准。该项目的 CDP 依赖是可行性判定的关键，而不是实现细节。
- Stagehand commit：`537604af0e0eb2f4ee5d0cff55d7b00ae91d2a82`；采用其 v3 官方文档，避免把营销层的“self-healing”表述解释为 IIFE 保证。
- [Playwright 官方 actionability 文档](https://playwright.dev/docs/actionability)、[Chrome DevTools Protocol Input domain](https://chromedevtools.github.io/devtools-protocol/tot/Input/)、[W3C WebDriver 2](https://www.w3.org/TR/webdriver2/)、[DOM Standard](https://dom.spec.whatwg.org/) 用来界定浏览器控制层与页面脚本层的权限边界。
