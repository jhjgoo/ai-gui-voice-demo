# Clicky 与 Page Agent 深度技术调研

> 调研日期：2026-07-29
> 研究对象：Clicky 开源版与 Alibaba Page Agent
> 结论适用范围：本文只对固定版本的一手源码和官方文档负责，不用商业宣传反推未公开实现。

## 1. 结论摘要

Clicky 与 Page Agent 表面上都在做“AI 理解 GUI”，但开源实现并不属于同一类系统：

- **Clicky 开源版是系统级、语音优先的视觉解释与指向助手**。它捕获多块屏幕，把截图和语音转写交给 Claude Vision，一次性生成回答和 `POINT` 坐标，再用浮层把指针动画到目标位置。它没有 ReAct 循环，没有页面动作工具，也不会真的点击控件。
- **Page Agent 是网页内、DOM 文本驱动的执行 Agent**。它每一步重新观察页面 DOM，让 LLM 选择一个宏动作，执行后再次观察，直到完成、失败或达到步数上限；它能真实点击、输入、选择和滚动。
- 两者的核心差异不是“视觉与 DOM 哪个更好”，而是分处两个不同层次：**Clicky 解决 AI 如何自然地出现在现有 GUI 中，Page Agent 解决 AI 如何可靠地操作网页 GUI**。
- 对本项目而言，最值得采用的是组合路线：**用 Clicky 式的 GUI-first 入口与原位反馈，用 Page Agent 式的 DOM observation、可验证动作和 Controller 抽象**。Agent 推理仍留在独立 Agent 服务，JS SDK 只暴露页面能力并执行受控动作。
- 不建议把产品重新包装成覆盖任意桌面工作的通用 Computer Use。当前更有优势的方向是：**让 AI 成为业务页面上的“可见副驾驶”**——理解当前表单和用户焦点，补全已有上下文，建议或代填局部内容，高风险动作由用户确认。

## 2. 研究范围与证据边界

### 2.1 固定版本

| 项目               | 研究版本                                                                                                                          | 说明                                              |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| Clicky             | [`a80fa80721a8aebe51a170a7780705024ebc6e46`](https://github.com/farzaa/clicky/tree/a80fa80721a8aebe51a170a7780705024ebc6e46)      | 本文所有 Clicky 技术结论都来自该开源提交          |
| Page Agent main    | [`b7401a051c0ce1b1ec3f2713590a78585adf9ae1`](https://github.com/alibaba/page-agent/tree/b7401a051c0ce1b1ec3f2713590a78585adf9ae1) | 本文主要分析对象                                  |
| Page Agent release | [`v1.12.2`](https://github.com/alibaba/page-agent/releases/tag/v1.12.2)，commit `5485e8cffb44a1e3bdf7f58b3e5879b892c2e8dd`        | 截止调研日的最新发布版；main 可能包含尚未发布改动 |

### 2.2 Clicky 开源版与商业版必须分开

Clicky README 明确说明：仓库是 2026-04-27 之前的 V1，新功能转移到私有商业产品 HeyClicky。因此，商业版演示中出现的真实点击、后台 Agent、文件整理或跨应用自动化，**不能作为开源版架构的证据**。[README](https://github.com/farzaa/clicky/blob/a80fa80721a8aebe51a170a7780705024ebc6e46/README.md#L1-L20)

本文采取以下证据规则：

- “已实现”只用于可在固定提交源码或官方文档中定位的能力。
- 商业版公开展示但源码不可见的能力，只能记为“产品表面能力，技术实现不可验证”。
- 不使用第三方视频、测评或推测补齐商业版架构。

## 3. Clicky 开源版：语音驱动的屏幕解释与指向助手

### 3.1 实际执行链路

Clicky 是 macOS 菜单栏应用。用户通过全局按住说话触发语音输入；AssemblyAI 负责流式转写；提交问题后，应用捕获全部显示器画面并压缩为最长边约 1280 像素的 JPEG；随后把截图、问题和最近对话历史提交给 Claude。Claude 在普通文本回答中可生成 `[POINT:x,y:label:screenN]` 标记，客户端解析坐标，在透明浮层中绘制蓝色指针；最后把清理后的文本交给 ElevenLabs TTS。[官方架构说明](https://github.com/farzaa/clicky/blob/a80fa80721a8aebe51a170a7780705024ebc6e46/AGENTS.md#L6-L49)

```mermaid
sequenceDiagram
    actor U as 用户
    participant App as Clicky macOS App
    participant STT as AssemblyAI
    participant Screen as ScreenCaptureKit
    participant Claude as Claude Vision
    participant Overlay as 透明 Overlay
    participant TTS as ElevenLabs

    U->>App: 按住全局快捷键并说话
    App->>STT: 音频流
    STT-->>App: 实时 transcript
    U->>App: 松开/提交
    App->>Screen: 捕获所有显示器
    Screen-->>App: 多屏 JPEG
    App->>Claude: 问题 + 最近历史 + 多屏截图 + POINT 指令
    Claude-->>App: 单次流式文本回答 + POINT 标签
    App->>Overlay: 映射坐标并显示/移动指针
    Note over Overlay: ignoresMouseEvents = true，仅展示，不执行点击
    App->>TTS: 清理 POINT 后的回答文本
    TTS-->>App: 完整音频响应
    App-->>U: 语音回答 + 原位指向
```

关键实现证据：

- 唤起、转写提交和状态管理集中在 [`CompanionManager`](https://github.com/farzaa/clicky/blob/a80fa80721a8aebe51a170a7780705024ebc6e46/leanring-buddy/CompanionManager.swift#L464-L540)。
- 系统提示要求模型生成 `POINT` 标签，见 [`CompanionManager`](https://github.com/farzaa/clicky/blob/a80fa80721a8aebe51a170a7780705024ebc6e46/leanring-buddy/CompanionManager.swift#L542-L577)。
- 从截图、Claude 请求到 TTS 的主链路是一次问答，而不是循环决策，见 [`CompanionManager`](https://github.com/farzaa/clicky/blob/a80fa80721a8aebe51a170a7780705024ebc6e46/leanring-buddy/CompanionManager.swift#L579-L724)。
- 请求会带最近 10 轮历史，见 [`CompanionManager`](https://github.com/farzaa/clicky/blob/a80fa80721a8aebe51a170a7780705024ebc6e46/leanring-buddy/CompanionManager.swift#L684-L696)。
- 捕获对象是所有屏幕，图像缩放并编码为 JPEG，见 [`CompanionScreenCaptureUtility`](https://github.com/farzaa/clicky/blob/a80fa80721a8aebe51a170a7780705024ebc6e46/leanring-buddy/CompanionScreenCaptureUtility.swift#L27-L130)。
- Claude 请求包含全部截图和历史，并使用 SSE 读取文本流，见 [`ClaudeAPI`](https://github.com/farzaa/clicky/blob/a80fa80721a8aebe51a170a7780705024ebc6e46/leanring-buddy/ClaudeAPI.swift#L98-L211)。

### 3.2 它做了什么，也没有做什么

Clicky 的价值不只是“截图问模型”，而是把入口和反馈嵌回 GUI：全局快捷键、光标附近反馈、多屏上下文、指向用户正在看的目标、语音播报。这让 AI 更像界面上的陪伴者，而不是另开一个聊天框。

但其开源主链路没有：

- 观察—思考—动作—再观察的 Agent loop；
- click、type、scroll 等动作工具；
- 基于 macOS Accessibility Tree 的结构化控件定位与执行；
- 对动作结果的验证与错误恢复。

最直接的证据是浮层窗口设置了 `ignoresMouseEvents = true`，鼠标事件会穿透，它只负责展示和飞行动画，不负责替用户操作。[OverlayWindow 初始化](https://github.com/farzaa/clicky/blob/a80fa80721a8aebe51a170a7780705024ebc6e46/leanring-buddy/OverlayWindow.swift#L14-L53)、[指针动画](https://github.com/farzaa/clicky/blob/a80fa80721a8aebe51a170a7780705024ebc6e46/leanring-buddy/OverlayWindow.swift#L500-L599)

仓库虽有 `ElementLocationDetector.swift`，包含 Claude Computer Use 坐标检测思路，但在该固定版本的主链路中没有调用证据。不能因为文件存在，就认定 Clicky 已实现 Computer Use。

## 4. Page Agent：DOM 驱动的网页执行 Agent

### 4.1 实际执行链路

Page Agent 运行在网页 JavaScript 环境中。它不用截图和多模态模型，而是从 DOM 提取、裁剪并序列化页面状态，为可交互元素分配索引。`PageAgentCore` 把任务、历史和当前页面状态交给 LLM；LLM 每一步只返回一个宏工具调用；Controller 执行动作，然后 Core 重新观察页面并进入下一轮。[README 定位](https://github.com/alibaba/page-agent/blob/b7401a051c0ce1b1ec3f2713590a78585adf9ae1/README.md#L31-L49)、[Core 架构注释](https://github.com/alibaba/page-agent/blob/b7401a051c0ce1b1ec3f2713590a78585adf9ae1/packages/core/src/PageAgentCore.ts#L31-L60)

```mermaid
sequenceDiagram
    actor U as 用户/上游 Agent
    participant PA as PageAgentCore
    participant PC as PageController
    participant DOM as 宿主页面 DOM
    participant LLM as LLM

    U->>PA: execute(task)
    loop 每一步，最多 maxSteps=40
        PA->>PC: getBrowserState()
        PC->>DOM: 提取可见/交互 DOM并分配索引
        DOM-->>PC: 简化 DOM + selector map
        PC-->>PA: BrowserState
        PA->>LLM: task + history + 当前 DOM
        LLM-->>PA: 一个宏动作(tool call)
        PA->>PC: click/input/select/scroll/wait...
        PC->>DOM: 执行动作
        DOM-->>PC: 页面发生变化
        PC-->>PA: 动作结果
        Note over PA: 记录历史，延迟后重新观察
    end
    PA-->>U: done / ask_user / failure
```

关键实现证据：

- 循环的观察、Prompt 组装、工具执行和终止条件见 [`PageAgentCore`](https://github.com/alibaba/page-agent/blob/b7401a051c0ce1b1ec3f2713590a78585adf9ae1/packages/core/src/PageAgentCore.ts#L210-L375)。
- Prompt 同时包含历史与最新 DOM，见 [`PageAgentCore`](https://github.com/alibaba/page-agent/blob/b7401a051c0ce1b1ec3f2713590a78585adf9ae1/packages/core/src/PageAgentCore.ts#L579-L647)。
- 默认 `maxSteps=40`、`stepDelay=0.4s`，见 [`types.ts`](https://github.com/alibaba/page-agent/blob/b7401a051c0ce1b1ec3f2713590a78585adf9ae1/packages/core/src/types.ts#L10-L17) 与 [`types.ts`](https://github.com/alibaba/page-agent/blob/b7401a051c0ce1b1ec3f2713590a78585adf9ae1/packages/core/src/types.ts#L156-L160)。
- 内建动作包括 click、input、select、scroll、wait、ask_user 和 done；任意 JavaScript 是实验能力且默认关闭，见 [`tools`](https://github.com/alibaba/page-agent/blob/b7401a051c0ce1b1ec3f2713590a78585adf9ae1/packages/core/src/tools/index.ts#L38-L198)。
- DOM 提取、交互元素索引和 selector map 见 [`PageController`](https://github.com/alibaba/page-agent/blob/b7401a051c0ce1b1ec3f2713590a78585adf9ae1/packages/page-controller/src/PageController.ts#L125-L218)，动作执行见 [`PageController`](https://github.com/alibaba/page-agent/blob/b7401a051c0ce1b1ec3f2713590a78585adf9ae1/packages/page-controller/src/PageController.ts#L229-L398)。

### 4.2 Core、Controller 与 UI 的边界

Page Agent 的设计价值在于分层：

- `PageAgentCore` 负责推理循环、上下文、工具选择和终止。
- `PageController` 负责观察页面和执行动作。
- `PageAgent` 只是把 Core、Controller 与 Panel 组合起来。[PageAgent](https://github.com/alibaba/page-agent/blob/b7401a051c0ce1b1ec3f2713590a78585adf9ae1/packages/page-agent/src/PageAgent.ts#L5-L28)
- 默认 Panel 是底部文本任务入口，并不是核心能力的一部分。[Panel](https://github.com/alibaba/page-agent/blob/b7401a051c0ce1b1ec3f2713590a78585adf9ae1/packages/ui/src/panel/Panel.ts#L299-L327)

Controller 接口让同一 Core 可以适配浏览器内 DOM，也可替换为 Puppeteer、Playwright 或远端控制器。扩展版支持多标签页；MCP 形态则通过本地 Node 服务、WebSocket 与 Hub Tab 驱动浏览器扩展。[MCP 架构](https://github.com/alibaba/page-agent/blob/b7401a051c0ce1b1ec3f2713590a78585adf9ae1/packages/mcp/README.md#L37-L85)

## 5. 逐维度比较

| 维度       | Clicky 开源版                                                              | Page Agent                                                                   | 对本项目的含义                                                                          |
| ---------- | -------------------------------------------------------------------------- | ---------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| 运行平台   | macOS 原生菜单栏应用；系统级、多应用、多屏                                 | 浏览器页面内 JS；另有扩展与 MCP 形态                                         | JS SDK 应把目标限定为已嵌入的 H5/Web 页面，不承诺任意桌面应用                           |
| 感知输入   | 全部显示器截图 + 语音 transcript                                           | 当前页面简化 DOM、交互元素索引、页面元信息                                   | 业务页面优先 DOM；视觉只作为 Canvas、图表、无语义区域的降级能力                         |
| 上下文表示 | 图像 + 用户问题 + 最近 10 轮对话                                           | task + action history + 每步最新 DOM                                         | 不应把完整页面和长期记忆都塞进 SDK；由上游 Agent 管业务上下文，SDK 返回任务相关页面状态 |
| Agent loop | 无；一次 Claude Vision 问答                                                | 有；逐步 ReAct，执行后重新观察                                               | 推理循环可放在独立 AgentCore，但必须保留 observe/action/result 协议                     |
| 动作执行   | 无真实点击；只输出 POINT 并展示                                            | click、input、select、scroll、wait 等真实 DOM 动作                           | SDK 应提供受控原子动作，AgentCore 负责动作规划                                          |
| 交互入口   | 全局按住说话，贴近当前 GUI                                                 | 默认底部文本任务 Panel，也可直接 API 调用                                    | 借鉴 Clicky：焦点触发、选区/字段旁入口、快捷键；不把聊天框作为唯一入口                  |
| 语音       | 一等入口；AssemblyAI STT + ElevenLabs TTS                                  | 核心不包含语音                                                               | 语音应是可插拔输入，不是产品价值本身；尤其不应用语音复述大量结构化字段                  |
| 定位与高亮 | 模型生成屏幕坐标；透明浮层动画指向                                         | DOM 元素索引映射 selector；SimulatorMask 模拟 AI 光标并可阻断交互            | 用 DOM 锚点做稳定定位，高亮留在页面内；坐标只做降级                                     |
| 安全       | 无动作执行，误操作面较小；但采集和外传链路更长                             | 有真实动作；支持权限、脱敏和工具约束                                         | 需要“能力白名单 + 数据脱敏 + 动作风险策略 + 用户确认”，不能只靠提示词                   |
| 性能与成本 | 单次 LLM turn，但串联 STT、多屏截图上传、Vision、TTS                       | DOM 文本通常更轻，但每个动作至少一次 LLM 往返，长任务线性增长                | 高频表单应使用批量/语义动作减少步数；不要让模型逐字符、逐字段机械操作                   |
| 扩展性     | 高度耦合 macOS UI、三家外部 AI 服务和 Cloudflare Worker                    | Core/Controller/Tool 分层，Controller 可替换                                 | 借鉴协议分层，不直接移植其内置 Core 到 SDK                                              |
| 能力边界   | 能看见非结构化 GUI，但坐标易受分辨率、窗口和多屏映射影响；不能验证操作结果 | 擅长 DOM 页面；受 iframe、Shadow DOM、Canvas、虚拟列表、富文本和跨域边界影响 | 先明确可支持页面契约与降级策略，不能宣称“任意页面 100% 自动化”                          |

## 6. 安全与隐私判断

### 6.1 Clicky：操作风险低，但数据暴露面并不小

开源版不执行动作，因此不会因模型误判直接提交表单或删除数据。但一次交互会经过多类敏感数据：

- 麦克风音频发送到 AssemblyAI；客户端通过临时 token 建立 WebSocket。[STT 实现](https://github.com/farzaa/clicky/blob/a80fa80721a8aebe51a170a7780705024ebc6e46/leanring-buddy/AssemblyAIStreamingTranscriptionProvider.swift#L19-L84)
- 所有显示器截图、transcript 和历史发送给 Claude。
- 回答文本发送到 ElevenLabs；客户端实际用 `data(for:)` 等待完整响应后再播放，并非边合成边播放。[TTS 实现](https://github.com/farzaa/clicky/blob/a80fa80721a8aebe51a170a7780705024ebc6e46/leanring-buddy/ElevenLabsTTSClient.swift#L31-L68)
- Cloudflare Worker 提供三条上游代理路由。[Worker](https://github.com/farzaa/clicky/blob/a80fa80721a8aebe51a170a7780705024ebc6e46/worker/src/index.ts#L19-L140)
- App Sandbox 被关闭，意味着系统权限边界更宽。[Entitlements](https://github.com/farzaa/clicky/blob/a80fa80721a8aebe51a170a7780705024ebc6e46/leanring-buddy/leanring-buddy.entitlements#L5-L16)
- Analytics 会把 transcript 和 response 明文作为事件属性发送给 PostHog。[ClickyAnalytics](https://github.com/farzaa/clicky/blob/a80fa80721a8aebe51a170a7780705024ebc6e46/leanring-buddy/ClickyAnalytics.swift#L82-L103)

因此，不能把“没有点击权限”误等同于“隐私风险低”。对于企业业务系统，全屏截图还可能把与当前任务无关的财务、客户或个人信息一并带出。

### 6.2 Page Agent：有执行风险，现有保护仍不等于风险引擎

Page Agent 提供元素操作黑白名单和 DOM 内容脱敏钩子；其安全文档没有给出页面 URL 黑白名单。[权限文档](https://github.com/alibaba/page-agent/blob/b7401a051c0ce1b1ec3f2713590a78585adf9ae1/packages/website/src/pages/docs/advanced/security-permissions/page.tsx#L20-L85)、[数据脱敏](https://github.com/alibaba/page-agent/blob/b7401a051c0ce1b1ec3f2713590a78585adf9ae1/packages/website/src/pages/docs/features/data-masking/page.tsx#L10-L69)

需要准确理解其保障强度：

- 元素黑名单会在 DOM 抽取时将元素排除出可操作索引，但 click 执行函数本身不会再次做策略鉴权，源码还明确注释命中测试可能落到黑名单内的子元素。因此它是降低元素可达性的机制，尚不能当作完整的动作授权硬边界。[PageController](https://github.com/alibaba/page-agent/blob/b7401a051c0ce1b1ec3f2713590a78585adf9ae1/packages/page-controller/src/PageController.ts#L174-L219)、[clickElement](https://github.com/alibaba/page-agent/blob/b7401a051c0ce1b1ec3f2713590a78585adf9ae1/packages/page-controller/src/actions.ts#L64-L126)
- 文档中关于高风险操作先确认的行为，主要通过 instruction 约束模型；这不是一个能根据业务语义稳定判级的内建风险引擎。
- BYOK 模式下，页面数据会按配置发给用户选择的模型提供商；“SDK 本身不存储”不代表数据没有离开页面。[Terms & Privacy](https://github.com/alibaba/page-agent/blob/b7401a051c0ce1b1ec3f2713590a78585adf9ae1/docs/terms-and-privacy.md#L9-L75)

本项目若要执行真实业务动作，风险等级不应由 LLM 临场自判。建议由平台策略定义：

- **R0 只读**：读取字段、聚焦、高亮、解释校验规则，可自动执行。
- **R1 可逆编辑**：填值、选择、添加未提交的子表单行，可自动执行并实时展示变更。
- **R2 影响业务状态**：删除行、覆盖已有值、上传附件、触发联动查询，需要明确提示或可撤销机制。
- **R3 不可逆/对外生效**：提交、审批、付款、发送、删除单据，必须由用户在原 GUI 上确认；SDK 不接受 Agent 代确认。

这套分级应落到**动作能力定义和宿主策略**中，而不是让页面逐字段声明规则，也不是只写在 system prompt 中。

## 7. 性能与成本判断

### 7.1 Clicky

Clicky 每次问题只有一次 Claude Vision turn，推理步数固定；但端到端链路是串行组合：STT → 多屏截图与上传 → Claude Vision → TTS。多显示器和高信息密度截图会增加图像输入成本与上传耗时，TTS 客户端又在收到完整音频后才播放。

它适合“看一次、解释一次、指出位置”的短交互，不代表适合长链路自动化。

### 7.2 Page Agent

DOM 文本通常比多屏图片更省输入 token，也更容易精确引用交互元素；但每个动作至少要一次 LLM round-trip。任务耗时和模型成本会随步骤数近似线性增长，还叠加默认 `0.4s` 的步骤延迟。40 步上限是保护阈值，不是性能目标。

官方源码没有足以引用的统一 benchmark，因此本文不虚构“快多少”或“每单多少钱”。可以确定的是：如果用 Page Agent 逐字段探索动态表单，速度很可能不如用户熟练手填；要产生价值，必须减少模型决策次数，例如：

- 一次 observation 返回结构化字段组、子表单和当前校验错误；
- 提供 `fill_fields`、`append_subform_rows` 等确定性批量动作，而不只暴露 click/input；
- 相同页面结构复用已验证的字段语义映射，但以运行时 DOM 再校验，避免退化成僵硬规则引擎；
- 只在页面变化、联动结果不确定或校验失败时重新请求 AgentCore 决策。

## 8. 对本项目 AI+GUI / JS SDK 的组合建议

### 8.1 产品定义：从“AI 替你填表”改为“页面内业务副驾驶”

表单本身已经是高效的结构化交互。AI 不应强迫用户先在黑盒聊天框里完整复述一次信息，再把同样内容搬进表单。新的交互应围绕用户正在操作的页面展开：

- AI 感知当前页面、当前字段、用户选区和校验错误；
- 复用 main-agent 已知的业务上下文，提出局部补全或一键代填建议；
- 每次修改直接呈现在原表单，用户可以看见、纠正和接管；
- 遇到缺失信息，在对应字段旁询问，而不是开启一轮脱离页面的长对话；
- 提交等高风险动作仍使用宿主页面原有确认体验。

### 8.2 推荐分层

```mermaid
flowchart TB
    U["用户：原业务页面内交互"]
    Host["宿主业务页面"]
    SDK["JS SDK · Page Capability Layer"]
    Gateway["ADP / Client Tool Gateway"]
    Main["Main Agent · 业务理解与信息确认"]
    Core["AgentCore / FormExecutionCore · 任务规划与循环"]
    Policy["Policy Engine · 权限/风险/审计"]

    U <--> Host
    Host <--> SDK
    SDK -->|"observe: 页面/焦点/字段/错误"| Gateway
    Gateway --> Main
    Main -->|"确认完整的 FormSession / Task"| Core
    Core -->|"结构化 observe/action 协议"| Gateway
    Gateway --> Policy
    Policy -->|"允许的动作"| SDK
    SDK -->|"执行结果 + 新页面状态"| Gateway
    Gateway --> Core
    SDK -->|"原位高亮、diff、确认"| Host
```

职责边界建议：

| 层                                   | 应负责                                                                                | 不应负责                                                        |
| ------------------------------------ | ------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| Main Agent                           | 理解用户意图、利用企业/个人上下文、确认目标单据与业务信息、产出明确任务或 FormSession | 操心 DOM selector、坐标、逐步点击                               |
| AgentCore / 分平台 FormExecutionCore | 把业务任务转成页面能力调用；处理页面联动、子表单、错误恢复；维护 observe-action loop  | 在 JS SDK 内调用 LLM；依赖具体组件私有实现                      |
| ADP / Client Tool Gateway            | 会话路由、连接管理、鉴权、协议转换、审计、超时与取消                                  | 替代页面 Controller 或承担业务推理                              |
| JS SDK                               | 观察 DOM、维护元素句柄、执行受控原子/批量动作、返回结果、原位高亮与用户接管           | 持有长期业务记忆；运行完整 Agent 推理循环；代用户确认高风险操作 |
| 宿主页面                             | 提供现有表单与提交体验；可选注册少量业务适配器                                        | 为每个动态字段手工声明完整 AI 规则                              |

### 8.3 协议应围绕“能力”而不是 selector

AgentCore 不应生成 CSS selector 或 React 操作细节。SDK 应把页面转成稳定的、会话内可寻址的语义节点，并只接受结构化动作：

```ts
type PageObservation = {
  page: { url: string; title: string; platform?: string };
  focus?: { elementId: string; role: string; label?: string };
  elements: Array<{
    elementId: string; // 单次 observation/version 内稳定
    role: string;
    label?: string;
    value?: unknown;
    required?: boolean;
    disabled?: boolean;
    groupPath?: string[]; // 主表/子表/区块层级
    actions: string[];
  }>;
  validationErrors: Array<{ elementId?: string; message: string }>;
  version: string;
};

type PageAction =
  | { type: "focus"; elementId: string }
  | { type: "set_value"; elementId: string; value: unknown }
  | {
      type: "fill_fields";
      values: Array<{ elementId: string; value: unknown }>;
    }
  | { type: "append_rows"; groupId: string; rows: unknown[] }
  | { type: "click"; elementId: string }
  | { type: "request_confirmation"; action: PageAction; reason: string };

type ActionResult = {
  status: "succeeded" | "rejected" | "stale" | "failed";
  changed?: Array<{ elementId: string; before: unknown; after: unknown }>;
  observationVersion: string;
  error?: { code: string; message: string; recoverable: boolean };
};
```

这里最关键的是：

- `elementId` 是 SDK 基于 DOM 与组件适配生成的临时句柄，不把 selector 泄漏给 Agent。
- 每个动作携带 observation version；页面已变化时返回 `stale`，要求重新观察，防止点错对象。
- 批量动作先由 SDK 做本地确定性校验，再一次性应用并返回 diff，减少 LLM 往返。
- 平台特殊逻辑放在 `MaycurFormExecutionCore` 和可插拔页面 adapter 中；通用 SDK 只提供统一能力协议。

### 8.4 推荐交互形态

优先级从高到低：

1. **字段/区块旁的情境入口**：聚焦字段时出现“从发票带入”“按上次记录填写”“让 AI 解释错误”。
2. **页面选区与光标入口**：用户圈选或指向一个区域再提问，借鉴 Clicky 的局部上下文，而不是默认上传整页/整屏。
3. **可预览的批量填充**：AI 先在原表单中以高亮 diff 展示建议值，用户逐项接受或一次接受。
4. **轻量语音**：适合表达意图或补充一句非结构化说明，不让用户用语音逐个念日期、金额、编码和子表格。
5. **后台连续执行**：只用于已确认任务；前端持续显示当前步骤、允许暂停和接管。

## 9. 不可直接借鉴的部分

### 9.1 不直接照搬 Clicky

- **全屏/多屏截图默认上传**：企业页面会带出大量无关敏感信息；网页 DOM 已提供更精确的最小上下文。
- **三家外部 AI 服务串联**：增加延迟、成本、供应商与数据治理复杂度；语音不是填单核心价值。
- **让模型直接生成裸坐标**：分辨率、缩放、窗口移动和页面滚动都会让坐标失效。
- **把 POINT 当作可执行动作**：指向是建议，点击是副作用；两者需要完全不同的权限和确认机制。
- **把商业版演示当作技术设计依据**：核心执行代码未公开，无法评估其可靠性、安全边界和成本。

### 9.2 不直接照搬 Page Agent

- **底部黑盒任务面板**：会把已经高效的表单交互退化为聊天式委托；Panel 应被情境入口和原位反馈替代。
- **所有任务都走逐动作 ReAct**：高频表单会慢且贵；确定性字段写入、子表单批量填充应下沉到 SDK/adapter。
- **执行时全局遮罩、阻断用户交互**：Page Agent 的 SimulatorMask 会模拟 AI 光标并阻断页面交互，长任务体验像“电脑被接管”。[SimulatorMask](https://github.com/alibaba/page-agent/blob/b7401a051c0ce1b1ec3f2713590a78585adf9ae1/packages/page-controller/src/mask/SimulatorMask.ts#L23-L109) 本项目应支持分区锁定、暂停和随时接管。
- **仅靠 instruction 管高风险动作**：真实业务提交必须使用策略层和页面原生确认。
- **把任意 JavaScript 暴露给远端 Agent**：即使默认关闭，也不应在生产业务页作为通用逃生通道。
- **假设 DOM 可覆盖所有控件**：Canvas、跨域 iframe、复杂富文本、虚拟列表和 WebView bridge 都需要显式能力探测和降级。[官方限制](https://github.com/alibaba/page-agent/blob/b7401a051c0ce1b1ec3f2713590a78585adf9ae1/packages/website/src/pages/docs/introduction/limitations/page.tsx#L85-L153)

## 10. 建议的验证路线

先不要以“完成任意表单”为 MVP。用一个真实高频表单验证以下闭环：

1. SDK 能稳定返回主表、动态子表单、当前焦点、必填与校验错误。
2. Main Agent 基于已有上下文生成 FormSession，用户只确认业务事实，不确认 DOM 操作计划。
3. 分平台 FormExecutionCore 把 FormSession 转成少量批量语义动作。
4. SDK 在原页面展示填充 diff；用户可以接受、修改、撤销。
5. 页面联动后只把新增/变化部分返回 Core，避免每步传全量 DOM。
6. 提交必须回到宿主原生按钮和确认流程。

需要实际测量的指标不是单纯“自动填单成功率”，而是：

- 用户从打开页面到可提交状态的时间；
- AI 自动带入且未被用户修改的字段比例；
- 每单需要用户补问/确认的次数；
- 每单 LLM 决策步数和模型成本；
- 用户接管率、撤销率和错误提交率；
- 高频模板经过复用后，步骤和耗时是否显著下降。

如果 AI 只是把一次手填变成“描述需求—等待—反复确认—再检查”，它没有创造价值。组合 Clicky 与 Page Agent 的目的，不是制造更强的黑盒自动化，而是让 AI **在用户已经熟悉且高效的 GUI 中，利用上下文减少输入、减少查找、减少错误，同时保持可见和可控**。

## 11. 最终判断

Clicky 最值得学习的是交互哲学：AI 的入口、上下文和反馈都贴着用户当前 GUI。Page Agent 最值得学习的是执行架构：结构化观察、动作协议、Controller 分层以及每步执行后的重新验证。

本项目的目标形态不应是“把 Page Agent 塞进 JS SDK”，也不应是“复刻一个网页 Clicky”，而应是：

> **一个嵌入业务页面的 AI+GUI 能力层：前端负责精确感知、受控执行和原位反馈；独立 AgentCore 负责推理与分平台流程；Main Agent 负责理解用户和形成完整业务任务。**

这样既保留表单作为高效交互工具的优势，也让 AI 真正补上 GUI 缺少业务上下文和跨系统信息整合的部分。
