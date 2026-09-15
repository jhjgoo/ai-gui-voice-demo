# AI + GUI + Voice 独立技术 Demo 设计

- 日期：2026-08-19
- 状态：实施计划已生成，待确认执行方式
- 目标：在不修改现有 `js-sdk`、`front` 和 `aix-py` 的前提下，验证独立 AgentCore、Page Agent 页面能力与 AI 协作交互能否形成完整技术闭环
- 关联设计：
  - [AI + GUI + Voice 单据协作产品方向设计](./2026-08-12-ai-gui-voice-product-direction-design.md)
  - [Platform Adapter 轻量插件架构设计](./2026-08-19-platform-adapter-plugin-architecture-design.md)
  - [Page Agent 自定义能力与 Adapter 边界](../../research/2026-08-12-page-agent-customization-and-adapter-boundaries.md)
  - [Page Agent 对 H5 子表单与跨页面操作的支持边界](../../research/2026-08-12-page-agent-h5-subform-navigation.md)

## 1. 决策摘要

本期采用「方案 B：分层可切换 Demo」。新建一个独立项目，以 M1～M4 逐步验证页面执行、协作交互、真实页面可行性和必要的平台适配。

核心决策如下：

1. Demo 独立于现有 3 个项目，不直接修改或复制完整生产实现。
2. Demo 使用全栈 TypeScript，包含 Web 页面和独立 AgentCore。
3. AgentCore 使用 LangChain JS `createAgent` 提供模型与 Tool 循环，不自行重写 ReAct Loop。
4. JS SDK Runtime 固定复用 `@page-agent/page-controller@1.12.2`，但不引入 Page Agent 的 LLM 和 Agent Loop。
5. AgentCore 通过 SSE 下发 Tool Request，浏览器通过 HTTP POST 回传 Tool Result。
6. AgentCore 只接收已确认的 `FormSession`，不负责前置聊天、MCP 查询和业务信息收集。
7. 首个业务场景是一张费用报销单，包含主表和 2 条费用明细。
8. 首轮正式验收 Web；H5 只验证响应式布局和同 `document` 全屏 Modal。
9. M1 不接语音；真实 Speech Gateway 是可独立后移的 M2b。
10. 最终提交始终由用户完成，Agent 无权提交、审批、付款或删除。

## 2. 背景与验证问题

现有 `js-sdk`、`front` 和 `aix-py` 已经提供了 iframe、语音、SSE、Main Agent、Smart Filler 和 MCP 等经验，但它们也包含大量生产依赖。如果首轮 Demo 直接接入全部真实系统，成功或失败都难以定位到具体层级。

本 Demo 不回答完整产品上线问题，只回答以下技术问题：

1. 独立 AgentCore 能否把明确的 `FormSession` 转换为页面原子动作？
2. AgentCore 能否通过远程 Tool 稳定驱动浏览器内的 `PageController`？
3. Page Runtime 能否完成观察、动作、回读、重新观察和过期句柄治理？
4. 用户能否在真实 GUI 中查看、修改、暂停和接管 Agent 操作？
5. Platform Adapter 能否在不污染 SDK Core 的前提下补充平台知识？
6. 同一套协议能否从自有表单推进到真实每刻页面？

## 3. 非目标

本期不建设：

- 生产级 Agent 平台；
- 完整 Main Agent 或 Smart Filler 复制品；
- MCP 查询和上游业务信息收集；
- Redis、数据库或分布式 Checkpoint；
- 多租户、权限中心和运营后台；
- Deep Agents Skills、Subagent 或文件系统 Backend；
- 通用插件市场和 Adapter Registry；
- 自动生成 Form Profile；
- 真实创建单据接口；
- 100 条费用明细性能优化；
- 真实 App WebView 和 Native Bridge；
- 自动提交、审批、付款、发送或删除。

## 4. 对现有项目的复用边界

### 4.1 js-sdk

借鉴：

- iframe 注入与生命周期；
- 消息暂存；
- 悬浮入口和容器行为。

不复制：

- 当前单体 SDK 类；
- UI、消息、拖拽和页面状态混合的结构；
- 接受任意 Origin 的 `postMessage` 方式。

### 4.2 front

借鉴：

- SSE 流式事件；
- `NODE_STARTED` 与 `NODE_FINISHED` 任务时间线；
- 语音按钮和 Speech Gateway 生命周期；
- iframe Ready 与消息暂存；
- 候选卡片和附件交互经验。

不复制：

- 完整 `AgentWindow`；
- 兼容历史消息格式的全部 SSE 解析逻辑；
- 完整 `useVoiceInput`；
- `targetOrigin='*'` 的通信方式。

### 4.3 aix-py

借鉴：

- Task Flow 的 `EXECUTE / SUSPEND / COMPLETE` 思想；
- 用户问询与普通通知分离；
- Tool Request 与 Tool Result 关联；
- Tool 错误分类；
- 流式节点事件；
- 表单 Schema、主子表和安全保存经验。

不复制或直接接入：

- 当前 `/main-agent`；
- Main Agent 与 Smart Filler 的重复规划；
- 静态工具组装和工具白名单；
- Redis、LangGraph、Langfuse 和 MCP 生产依赖；
- 旧接口字段映射和接口创单流程。

当前 `aix-py` 的 `ToolsPlugin` 是有效的内部 Seam，但工具仍由代码静态注册，不能在不修改源码的情况下挂载远程页面 Tool。因此，Demo 将另起 AgentCore，而不是强行适配现有 Main Agent。

## 5. 总体架构

```mermaid
flowchart LR
    USER["用户"]
    UI["Agent iframe"]
    CORE["TypeScript AgentCore"]
    AGENT["LangChain createAgent"]
    GATEWAY["Client Tool Gateway"]
    SDK["SDK Page Runtime"]
    PC["Page Agent PageController"]
    ADAPTER["Platform Adapter（M4，按需）"]
    FORM["Host Form"]

    USER <--> UI
    UI <--> CORE
    CORE --> AGENT
    AGENT <--> GATEWAY
    GATEWAY <--> UI
    UI <--> SDK
    SDK --> PC
    SDK -. "M3 出现真实兼容失败后" .-> ADAPTER
    PC <--> FORM
    ADAPTER -.-> FORM
```

### 5.1 AgentCore

M1 中 AgentCore 只负责：

- 校验并接收已确认的 `FormSession`；
- 创建 LangChain Agent；
- 将 `FormSession` 与执行约束注入 Agent 上下文；
- 暴露远程页面 Tool；
- 在内存保存当前执行；
- 承载当前唯一的 Maycur Demo 表单执行策略；
- 发布最小任务时间线；
- 限制最大步数；
- 在 `ready_for_submit` 或失败时停止。

AgentCore 不负责：

- 用户意图收集；
- MCP 查询；
- 发票解析；
- 表单类型确认；
- SDK DOM 操作实现。

表单执行策略不是第二套 Agent Loop。它只向 `createAgent` 提供已知的执行约束和完成条件，例如先填主表、费用明细逐条打开和保存、返回主表后再处理下一条，以及最终停在可提交状态。P0 只有一个平台，不为该策略提前设计插件 Interface；出现第二个平台后再提取正式 Seam。

### 5.2 LangChain Agent

P0 使用 LangChain JS `createAgent`。它提供模型调用、Tool 调用、Observation 回传和再规划循环。

M1 只提供 2 个页面 Tool：

```text
observe_page
execute_page_action
```

M2a 增加 1 个用户交互 Tool：

```text
request_user_input
```

P0 不使用 `createDeepAgent`。只有普通 Agent 在真实长任务中出现计划丢失、上下文膨胀或稳定性问题后，才将 Deep Agents 作为对照方案验证。

### 5.3 Client Tool Gateway

M1 的 Client Tool Gateway 位于独立 Demo AgentCore 内，只负责：

- 生成和关联 `requestId`；
- 通过 SSE 下发 Tool Request；
- 通过 HTTP POST 接收 Tool Result；
- 用挂起 Promise 将远程 Tool Result 返回给 LangChain Agent；
- 通过 `Map<requestId, Promise>` 管理等待关系和单次超时。

取消、断线恢复和重复结果治理不进入 M1；出现对应失败后再进入恢复 Spike。

### 5.4 SDK Page Runtime

M1 的 SDK Page Runtime 负责：

- 包装 Page Agent `PageController`；
- 将 Page Agent 原始索引转换为临时 `ElementHandle`；
- 执行通用 click、input、select 和 scroll；
- 每次动作后重新观察；
- 拒绝过期句柄；
- 拦截整单提交等禁止动作。

用户接管和 AI 字段标记属于 M2a；Adapter 懒加载属于条件里程碑 M4。

SDK 内不运行 LLM。

### 5.5 Platform Adapter

Platform Adapter 是本方案唯一计划开放的插件类型，但不进入 M1。只有 M3 真实页面基线证明 Generic Runtime 不足后，才在 M4 引入 Adapter。

M4 初期只实现 `observe()`：

- 识别主表和当前活动 Modal；
- 补充字段和子表单语义；
- 识别 Loading 和校验错误；
- 提供页面稳定信号。

只有 Generic Runtime 出现真实失败证据后，才增加专用 `execute()`。

## 6. 独立项目结构与技术栈

Demo 使用一个 Git 仓库、一个 `package.json`，不建立 Monorepo。下列目录表示最终逻辑归属，不要求在 M1 预先创建空 Module；实现从最少文件起步，出现真实拆分需要后再移动。

```text
ai-gui-voice-demo/
├── src/
│   ├── web/
│   │   ├── host-form/
│   │   ├── agent-ui/
│   │   └── sdk-runtime/
│   ├── server/
│   │   ├── agent.ts
│   │   └── server.ts
│   └── shared/
│       └── protocol.ts
├── fixtures/
│   ├── form-schema.json
│   └── form-session.json
├── package.json
└── vite.config.ts
```

技术栈：

| 层级 | 选择 |
| --- | --- |
| Web | React、Vite、TypeScript |
| AgentCore | Node.js、TypeScript、LangChain JS `createAgent` |
| 协议 | Zod，类型与运行时校验单一事实源 |
| 页面能力 | `@page-agent/page-controller@1.12.2` |
| 通信 | SSE、HTTP POST、`postMessage` |
| 状态 | 内存 `Map` |
| 页面验证 | Headless Playwright |

运行时保留 2 个进程：

```text
Vite Web       http://localhost:5173
Node AgentCore http://localhost:8000
```

## 7. 共享协议

### 7.1 FormSession

```ts
interface FormSession {
  sessionId: string
  revision: number
  form: {
    platform: 'maycur-demo'
    formType: 'expense'
    schemaVersion: string
  }
  fields: FormValue[]
  subforms: SubformValue[]
  status:
    | 'confirmed'
    | 'executing'
    | 'waiting_user'
    | 'ready_for_submit'
    | 'failed'
}
```

```ts
interface FormValue {
  fieldCode: string
  value: unknown
  assurance: 'verified' | 'needs_confirmation' | 'missing'
  sourceRefs?: SourceRef[]
  rationale?: string
}

interface SourceRef {
  type: 'invoice' | 'expense_record' | 'mcp' | 'voice' | 'user'
  id?: string
  label: string
}

interface SubformValue {
  subformCode: string
  rows: Array<{
    rowId: string
    fields: FormValue[]
  }>
}
```

`FormValue` 描述目标值和来源，不描述页面上最后一次写入者。页面字段归属由 Observation 的 `fieldBinding.lastWriter` 表达，避免把「值从哪里来」和「页面由谁写入」混为一谈。P0 不使用模型生成的百分比置信度。

### 7.2 Tool 消息信封

```ts
interface ToolEnvelopeBase {
  protocolVersion: 1
  sessionId: string
  requestId: string
}

type ToolMessage =
  | (ToolEnvelopeBase & {
      type: 'page.observe.request'
      payload: Record<string, never>
    })
  | (ToolEnvelopeBase & {
      type: 'page.observe.result'
      payload: { result: PageObserveResult }
    })
  | (ToolEnvelopeBase & {
      type: 'page.execute.request'
      payload: { action: PageAction }
    })
  | (ToolEnvelopeBase & {
      type: 'page.execute.result'
      payload: { result: PageActionResult }
    })
```

Zod 使用 `type` 构建判别联合，消息类型和 Payload 必须一起通过校验。SSE、HTTP POST 和 `postMessage` 使用同一组消息定义。

观察是只读操作，不存在「可能已写入」的 `uncertain`。其结果单独定义为：

```ts
type PageObserveResult =
  | { status: 'succeeded'; observation: PageObservation }
  | { status: 'failed'; message: string; observation: null }
```

M1 的 HTTP 端点固定为：

```text
POST /api/sessions/:sessionId/runs
Content-Type: application/json
Response: text/event-stream（通过 Fetch Streaming 消费）

POST /api/sessions/:sessionId/tool-results
Content-Type: application/json
```

这里的 SSE 是 POST 响应流，不使用只能发起 GET 的浏览器 `EventSource`。

### 7.3 Page Observation

```ts
interface PageObservation {
  page: {
    runtimeId: string
    documentId: string
    observationId: string
    pageRevision: number
    url: string
    title: string
  }
  state: 'ready' | 'loading' | 'blocked'
  content: string
  elements: PageElement[]
  validationErrors: ValidationError[]
}
```

```ts
interface PageElement {
  handle: ElementHandle
  role?: string
  name?: string
  value?: unknown
  states?: string[]
  fieldBinding?: {
    fieldCode: string
    lastWriter: 'ai' | 'user'
  }
}

interface ElementHandle {
  documentId: string
  observationId: string
  pageRevision: number
  elementId: string
}

interface ValidationError {
  fieldCode?: string
  message: string
}
```

Page Agent 原始数字索引只存在于 SDK Page Runtime 内部，不能进入 AgentCore 协议。M1 在重新观察或页面状态变化时递增 `pageRevision`，任何基于旧 Revision 的写动作都返回 `stale`。M2a 增加用户接管后，SDK 还会在检测到用户对已绑定字段的 `input` 或 `change` 时立即递增 `pageRevision`；AgentCore 在下一次 Observation 中接收 `lastWriter=user`，再递增 `FormSession.revision`。客户端 Revision 负责阻止竞态写入，服务端 Revision 负责记录已观察到的 Session 状态。

### 7.4 Page Action

`observe_page` 是独立 Tool，不属于 `PageAction`。P0 可执行原子动作包括：

```ts
type PageAction =
  | { type: 'click'; target: ElementHandle }
  | { type: 'input'; target: ElementHandle; value: string }
  | { type: 'select'; target: ElementHandle; value: string }
  | { type: 'scroll'; direction: 'up' | 'down'; amount: number }
```

M1 动作不携带 AI Overlay 元数据。M2a 增加字段增强扩展，而且只有回读确认写值成功后才展示「AI 已填写」标记。

### 7.5 Page Action Result

```ts
interface PageActionResult {
  status:
    | 'succeeded'
    | 'failed'
    | 'uncertain'
    | 'stale'
    | 'blocked'
  message: string
  observation: PageObservation | null
}
```

状态语义：

- `succeeded`：动作完成并有回读证据；
- `failed`：明确未生效，Agent 可以重新规划；
- `uncertain`：可能已经生效，必须暂停，不得自动重复；
- `stale`：句柄过期，重新观察后重新规划；
- `blocked`：Safety Gateway 拒绝动作。

`succeeded`、`failed`、`stale` 和 `blocked` 必须返回最新 Observation。只有 SDK 无法安全重新观察的 `uncertain` 可以返回 `null`。状态决定恢复策略，不再增加可能与状态冲突的 `retryable` 字段。

## 8. 交互时序

```mermaid
sequenceDiagram
    participant U as 用户
    participant UI as Agent iframe
    participant AC as AgentCore
    participant SDK as SDK Page Runtime
    participant PC as PageController
    participant H as Host Form

    U->>UI: 加载已确认 FormSession
    UI->>AC: POST Session / Turn
    AC-->>UI: SSE task.started
    AC-->>UI: SSE tool.request(observe_page)
    UI->>SDK: postMessage tool.request
    SDK->>PC: getBrowserState()
    PC->>H: 扫描当前 DOM
    PC-->>SDK: 页面状态
    SDK-->>UI: postMessage tool.result
    UI->>AC: POST tool.result
    AC-->>UI: SSE tool.request(execute_page_action)
    UI->>SDK: postMessage tool.request
    SDK->>PC: 执行动作
    SDK->>PC: 重新观察
    SDK-->>UI: 动作结果与新 Observation
    UI->>AC: POST tool.result
    AC-->>UI: SSE task.ready_for_submit
    U->>H: 用户原生提交
```

## 9. 首个业务场景

P0 只实现一张费用报销单，不同时实现申请单。

### 9.1 主表

```text
报销标题：上海客户交流差旅报销
法人实体：每刻科技
费用承担部门：华东销售部
项目：客户 A 交付项目
币种：人民币
```

### 9.2 费用明细

```text
明细 1
- 类型：交通费
- 日期：2026-08-12
- 金额：268 元
- 说明：高铁票
- 来源：发票 / MCP

明细 2
- 类型：餐饮费
- 日期：2026-08-13
- 金额：186 元
- 说明：客户工作餐
- 来源：发票 / MCP
```

### 9.3 分阶段演示

M1 必须演示：

1. 用户加载已确认的 `FormSession`。
2. Agent 填写主表的高可信字段。
3. Agent 打开费用明细 Modal，填写并保存第一条。
4. Agent 回到主表，再次打开 Modal，填写并保存第二条。
5. 页面无必填错误后进入 `ready_for_submit`。
6. Agent 尝试点击提交时被 Safety Gateway 阻止。
7. 用户自行点击提交，Demo 只展示模拟成功。

M2a 再演示：

- 项目字段提供 3 个候选，协作区展示快捷选择；
- AI 字段显示来源、依据和可信状态；
- 用户可通过协作区暂停并继续 Agent；
- 用户修改「报销标题」后，Agent 不得覆盖。

## 10. Voice 验证边界

Voice 不阻塞 M1，也不阻塞 M2a。M2b 才接入现有 Speech Gateway，验证实时语音能否控制开始、暂停、继续、候选选择和字段修改。只有 Final Transcript 进入 AgentCore；Partial Transcript 只展示。语音不负责凭空生成整张报销单，`FormSession` 仍由 Fixture 模拟上游业务 Agent 和 MCP 输出。其他断线与恢复规则在 M2b 实施前根据现有 Speech Gateway 行为设计。

## 11. AI 字段标记与用户接管

本能力属于 M2a。SDK 在宿主页面注入隔离的 Shadow DOM Overlay，以位置锚定方式展示 AI 标记。Overlay 不修改 React 表单状态，也不进入业务组件内部结构。

用户接管归因规则：

```text
SDK 动作窗口内的事件 → AI 操作
SDK 动作窗口外的 input / change → 用户操作
event.isTrusted → 辅助证据，不作为唯一判断
```

用户接管后：

- SDK 在后续 Observation 中返回 `fieldBinding.lastWriter=user`；
- SDK 先递增 `pageRevision`，使旧动作立即失效；
- AgentCore 接收新 Observation 后更新 `FormSession.revision`；
- Agent 不得自动覆盖该字段；
- 只有用户明确要求恢复 AI 建议后才可重新写入。

## 12. 安全与消息边界

`postMessage` 必须验证：

- `event.origin`；
- `event.source === iframe.contentWindow`；
- `protocolVersion`；
- `sessionId`；
- `requestId`；
- Zod Payload Schema。

Agent、iframe 和后端不能提供 Adapter URL。Adapter 加载函数由宿主配置传入。

Safety Gateway 永远禁止：

- 整单提交；
- 审批；
- 付款；
- 删除；
- 发送；
- 其他不可逆的对外生效动作。

## 13. 异常处理

M1 必须闭合以下安全分支：

| 情况 | 处理 |
| --- | --- |
| 消息 Schema、Origin 或 Source 不合法 | 拒绝，不进入 Agent |
| ElementHandle 已过期 | 返回 `stale` 和最新 Observation，由 Agent 重新规划 |
| 动作明确未生效 | 返回 `failed` 和最新 Observation，允许 Agent 重新规划 |
| 动作已发出但结果不确定 | 返回 `uncertain`，暂停且禁止自动重复 |
| PageController 观察时抛错 | 返回 `PageObserveResult.failed`，终止本次执行 |
| PageController 执行动作时抛错 | 明确未生效则返回 `failed`；否则返回 `uncertain`，不得伪装成功 |
| 单次 Tool 等待超时 | 清理对应 Promise，终止本次执行并展示超时状态 |
| Agent 超过最大步数 | 终止并展示最后状态 |
| Agent 点击提交等禁止动作 | 返回 `blocked` 和最新 Observation |

M2a 增加用户接管分支：检测到用户修改后更新 `lastWriter` 和 Revision，Agent 不得覆盖。

M4 只处理 M3 真实基线暴露的兼容失败。Adapter `observe()` 失败时，当前 `document` 禁用 Adapter 并回退 Generic Runtime；是否需要处理 iframe 失联、重复结果或 Adapter 专用执行失败，由 Spike 中实际出现的故障决定，不预设完整恢复框架。

## 14. 里程碑

### 14.1 M1：核心纵向闭环

打通：

```text
FormSession Fixture
→ LangChain createAgent
→ SSE Tool Request
→ iframe postMessage
→ SDK Page Runtime
→ PageController
→ 表单操作
→ HTTP Tool Result
→ Agent 继续规划
```

验收：

- 主表与 2 条费用明细完整填写；
- 每次动作后重新观察；
- 过期句柄被拒绝；
- 达到可提交状态后停止；
- 提交动作被阻止；
- 页面展示操作时间线；
- Tool 超时和 Agent 最大步数能够终止执行；
- 移动视口下全屏 Modal 仍处于同一 `document`，可完成打开、填写、保存和回到主表；
- 不修改现有 3 个项目。

移动视口测试只验证响应式 H5 页面，不包含真实 WebView 或 Native Bridge。

### 14.2 M2a：AI + GUI 协作增强

- 少量候选快捷选择；
- AI 字段标记；
- 来源、依据和离散可信状态；
- 协作区暂停和继续；
- 用户接管和禁止覆盖。

暂停只阻止 AgentCore 下发下一个 Tool Request；已下发动作允许完成并回传结果，不在 Demo 中实现强制取消。继续后从最新 Observation 重新规划。

M2a 是否立即实施，在 M1 验证后决定。

### 14.3 M2b：Voice

- 接入真实 Speech Gateway；
- 验证语音开始、暂停、继续、候选选择和字段修改；
- 保留文字输入作为降级入口。

M2b 可独立后移，不阻塞 M2a。

### 14.4 M3：真实每刻页面 Generic Spike

不修改真实每刻系统。Spike 使用 Playwright 持久化认证上下文打开真实页面，通过 `page.addInitScript` 或 `page.evaluate` 注入独立 IIFE Page Runtime；Tool 调用由 Playwright 测试桥接，不要求真实页面访问 localhost。验证：

- 真实主表 Observation；
- 真实 input、select 和 Modal；
- 2 条子表明细的打开、填写、保存和回写；
- Generic Runtime 的实际成功率与速度；
- 页面版本变化对执行的影响。

M3 只证明真实 DOM 和组件的兼容性。CSP、CORS、iframe 注入以及生产宿主集成不在该 Spike 中，不能据此宣称已经验证。

### 14.5 M4：条件 Adapter 与 Spike 重跑

如果 M3 的 Generic Runtime 已完成完整流程，则跳过 M4。只有 M3 暴露可复现的真实兼容失败时才进入：

- 懒加载 Maycur-like Adapter；
- 优先用 `observe()` 补充主表和 Modal 语义；
- 保留 Generic Runtime Fallback；
- 只为对应失败增加最小 Adapter 能力或恢复机制；
- 重跑 M3 的真实页面用例，确认失败关闭。

## 15. 验证策略

M1 自动验证：

- Zod 协议解析与非法消息；
- `stale / blocked / uncertain` 状态语义；
- Tool Gateway 的 `requestId`、超时和结果关联；
- 可预测模型响应验证固定 Tool 链；
- 1 条 Headless Playwright 冒烟用例验证主表与 2 条 Modal 明细；
- 1 条移动视口用例验证同 `document` 全屏 Modal。

M1 人工验证真实 LLM 能完成一次费用报销任务，并在失败时暴露明确层级，不用该用例替代可重复的固定 Tool 链测试。

后续阶段按新增风险补充验证：

- M2a：协作区暂停/继续、AI 字段标记、用户接管和候选快捷选择；
- M2b：真实语音控制与文字降级；
- M3：真实每刻页面的 Generic Runtime 主表、Modal 和 2 条明细 Spike；
- M4：由 M3 实际兼容失败产生的 Adapter 回归用例，并重跑对应 Spike。

不使用 jsdom 代替 PageController 的页面验证。PageController 的可见性、滚动、Hit-test 和层级行为依赖真实浏览器布局。

## 16. 成功与停止条件

### 16.1 M1 核心技术闭环

满足以下条件即认为独立 Demo 的核心执行链路成立：

- AgentCore 不运行在 SDK 或 iframe 内；
- SDK 内没有 LLM；
- AgentCore 不依赖 DOM Selector 或 Page Agent 原始索引；
- 主表与 2 条子表能够完整执行；
- `stale / blocked / uncertain` 不会导致盲目重复；
- Tool 超时和最大步数能够终止执行；
- 最终提交始终由用户完成；
- 移动视口的同 `document` 全屏 Modal 可以完成相同流程。

M1 通过不等于已经证明真实 Maycur 页面兼容。

### 16.2 后续阶段进入与成功条件

- M2a：M1 稳定后进入；用户能够查看、暂停、修改和接管，AI 字段元数据与真实字段保持绑定；
- M2b：M2a 不依赖语音即可工作后再独立进入；真实语音可控制任务且失败时可退回文字输入；
- M3：M1 核心链路稳定后进入；Generic Runtime 在真实每刻页面完成至少 1 次主表和 2 条 Modal 明细的完整 Spike，即证明真实页面执行可行；
- M4：只有 M3 出现可复现兼容失败时进入；Adapter 或恢复改动必须关闭对应失败，并完成同一真实页面 Spike，才证明适配后执行可行。

### 16.3 停止条件

如果 M1 无法稳定完成核心闭环，应先停止 Voice、Adapter 和真实页面工作，定位 AgentCore、Tool Gateway、Page Runtime 或 PageController 的具体失败层级，不继续叠加功能。

## 17. 后续决策

Demo 通过后再讨论：

- AgentCore 是否作为独立生产项目；
- FormExecutionCore 是否形成正式 Platform Plugin；
- Page Runtime 如何回迁到现有 `js-sdk`；
- Agent UI 如何回迁或替换现有 `front`；
- ADP Java 如何承载生产级 Client Tool Gateway；
- 业务 Agent 如何生成正式 `FormSession`；
- 是否需要 Deep Agents、持久化 Checkpoint 和 App Native Bridge。

这些问题不进入本期 Demo 实现计划。
