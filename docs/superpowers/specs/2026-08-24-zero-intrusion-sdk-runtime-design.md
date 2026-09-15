# 零侵入同页 SDK Runtime 设计

> 本文是 M2a 设计基线；当前实现已扩展到 M2D、fallback、handoff、workspace/context 与协作工作台，详见 [`../CURRENT-BASELINE-2026-09.md`](../CURRENT-BASELINE-2026-09.md)。

- 日期：2026-08-24
- 状态：M2a 与 M2b 已实现并通过自动验收；作为 M3 Adapter Spike 的架构依据
- 取代：M1 Harness 中的 `iframe → postMessage → 宿主 toolBridge` 执行架构

## 1. 问题与结论

M1 已证明 `FormSession` 可以经 AgentCore 驱动页面工具，也证明全屏 Modal 子表单在同一 `document` 中可以连续操作。但 M1 把宿主 `App` 变成了执行桥：它需要创建 iframe、接收 `postMessage`、实例化 `PageRuntime`、回传 Tool Result。真实客户页面若也要这样改造，接入成本和耦合度都不可接受。

因此 M2 不修补 M1 桥，而是用以下结构替换：

```mermaid
sequenceDiagram
    participant U as 用户
    participant S as 同页 SDK Runtime
    participant A as AgentCore
    participant D as 宿主 DOM

    U->>S: 点击「开始协作」
    S->>A: WebSocket sdk.hello / page.register
    A-->>S: task.offered
    U->>S: 接收任务
    S->>A: task.accepted
    A-->>S: session.assigned（快照）
    A-->>S: tool.request(observe / execute)
    S->>D: 感知或操作当前 DOM
    S-->>A: tool.result（技术证据）
    A-->>S: session.patch / activity.append
    U->>D: 手动修改字段
    S-->>A: user.takeover（页面事实）
    A-->>S: task.paused
    U->>S: 明确点击继续协作
    S->>A: task.resume
    A-->>S: tool.request(observe)
```

SDK 必须在当前页面执行 DOM 操作；AgentCore 必须拥有任务、会话与下发控制权。两者缺一不可。

## 2. 角色与不变量

| 角色 | 负责 | 不负责 |
| --- | --- | --- |
| Main Agent | 向用户澄清单据、字段和材料；生成已确认 `FormSession` | DOM 感知、页面动作、后续执行循环 |
| AgentCore | canonical `FormSession`、执行状态机、LLM/脚本循环、工具命令、会话补丁 | 宿主 DOM Selector、平台 UI 细节、SDK UI 渲染 |
| SDK Runtime | 当前 DOM 的感知/操作、临时句柄、Safety Gateway、WebSocket、Shadow DOM UI、用户事实 | LLM、业务字段臆测、会话真相、最终提交 |
| 宿主 | 加载 SDK、调用一次 `init()` | 字段映射、业务回调、iframe 桥、会话同步、工具执行 |
| Platform Adapter（M3） | 平台字段/Modal/稳定信号的页面语义补充 | `FormSession`、业务候选、凭据、最终提交 |

必须始终成立：

1. AgentCore 是 `FormSession` 的单一写入者；SDK 缓存的是快照。
2. 每次页面动作只在当前 Active page 上执行；一个 session 同时至多绑定一个 Active page。
3. 页面句柄仅在 SDK 内部解释，页面改变、Modal 切换或用户接管后失效。
4. 任何不可逆动作都由 SDK Safety Gateway 拦截，不能被 Adapter 降级。
5. 用户手动操作优先于 Agent；SDK 不锁定、不回滚、不自动覆盖。

## 3. 接入与运行时边界

正式接入只需要静态受信脚本和一次初始化：

```html
<script src="https://static.example.com/ai-page-runtime.iife.js"></script>
<script>
  window.MaycurAiPageRuntime.init({
    gatewayUrl: 'wss://agent.example.com/runtime',
    bootstrapToken: 'short-lived-page-scoped-token',
    platformAdapter: { load: () => import('/assets/maycur-adapter.mjs') }
  })
</script>
```

`platformAdapter` 是可选的静态受信加载配置，不是业务回调；M2a 不使用它。生产 token 由接入方在页面打开时注入，至少绑定用户、页面来源和过期时间。SDK、Adapter、AgentCore 消息和协作 UI 都不得读取或暴露 Cookie、长期凭据或模型 API Key。

临时书签/扩展入口可以动态插入同一个 IIFE 文件。它们与正式脚本唯一的不同是 token 的发放与加载渠道；不得维护第二套 Runtime 或第二套 DOM 操作协议。

SDK 在 `document.body` 下创建一个宿主不可见的根节点，挂载 `ShadowRoot`。样式、浮动入口、Web 侧栏、H5 底部面板、字段高亮都在其中。它不改写宿主 React/Vue 状态，不要求宿主增加 DOM 标记。

## 4. Execution Channel

### 4.1 连接生命周期

1. `init()` 创建 UI，但不自动把页面注册为可执行页面。
2. 用户点击「开始协作」，SDK 使用 bootstrap token 连接 WebSocket，并发送 `sdk.hello` 和 `page.register`。
3. AgentCore 校验 token、页面来源与 session 归属，回复 `page.registered`。连接此时仅可接收任务摘要。
4. AgentCore 有可执行任务时推送 `task.offered`；用户接收后，SDK 发送 `task.accepted`。
5. AgentCore 将该连接绑定为 Active page，下发 `session.assigned`，之后才允许 `tool.request`。
6. 断线、页面卸载或用户拒绝时，AgentCore 释放 Active page 并暂停会话。用户接管只暂停任务，保留当前 Active page 绑定以便同一连接明确 `task.resume`；M2a 不做隐式重连恢复、事件回放或 SDK 轮询。

### 4.2 消息最小集

所有消息含 `protocolVersion: 2`、`messageId` 和 `type`，服务端与 SDK 都使用 Zod 校验。工具请求/结果还必须含 `sessionId`、`requestId`、`pageId` 与当前 `pageRevision`。

| 方向 | 消息 | 目的 |
| --- | --- | --- |
| SDK → AgentCore | `sdk.hello` | 传递 SDK 版本与页面技术信息，不传业务数据。 |
| SDK → AgentCore | `page.register` | 注册用户明确选择的执行页。连接关闭由服务端释放执行页。 |
| AgentCore → SDK | `page.registered` / `page.rejected` | 确认是否可作为 Active page 候选。 |
| AgentCore → SDK | `task.offered` | 只包含用户可读摘要与任务 ID；不包含完整会话。 |
| SDK → AgentCore | `task.accepted` / `task.declined` | 用户对当前页面执行的明确授权。 |
| AgentCore → SDK | `session.assigned` / `session.patch` | 下发只读会话快照或服务端生成的增量。 |
| AgentCore → SDK | `tool.request` | 下发 `observe` 或受控 `execute`。 |
| SDK → AgentCore | `tool.result` | 返回观察、动作结果和最新页面证据。 |
| SDK → AgentCore | `user.confirmation` | 发送用户的候选选择或补充值。 |
| SDK → AgentCore | `task.resume` | 用户明确要求从接管暂停态重新观察。 |
| SDK → AgentCore | `user.takeover` | 发送页面已被用户手改的事实，不能伪造字段编码。 |
| AgentCore → SDK | `activity.append`、`task.paused`、`task.resumed`、`task.failed`、`task.ready_for_submit` | 呈现可验证执行状态。 |

传输层不增加通用事件总线、RPC 框架、断线重放队列或客户端 Session Store。一个 WebSocket、一个通道登记表、一次在途工具请求已足够支撑 M2。

### 4.3 页面工具结果

沿用 M1 的 `PageObservation`、`PageAction` 与 `succeeded / failed / stale / uncertain / blocked` 语义，但不再经 iframe 转发。SDK 每次执行后重新观察；若不能确认动作结果，返回 `uncertain` 并暂停，绝不自动重复。

`ElementHandle` 仍包含 `documentId`、`observationId`、`pageRevision` 与内部 `elementId`。SDK 的真实索引、Selector 和 DOM 引用永不跨出 Runtime。页面 URL/Modal 层改变、用户接管或重新观察都会使不匹配的句柄返回 `stale`。

## 5. FormSession 与用户协作

Main Agent 在获得足够信息后创建 `FormSession` 并交给 AgentCore。AgentCore 持有 canonical 版本并生成如下会话变更：

```ts
type SessionPatch = {
  sessionId: string
  baseRevision: number
  revision: number
  ops: Array<
    | { type: 'set-status'; status: FormSession['status'] }
    | { type: 'set-field'; fieldCode: string; value: unknown }
    | { type: 'set-confirmation'; confirmationId: string; status: 'resolved' | 'pending' }
  >
}
```

SDK 不直接写 `FormSession`：

```text
用户选择候选
→ SDK user.confirmation
→ AgentCore 校验、更新 canonical session
→ AgentCore session.patch
→ SDK 更新显示并继续/暂停执行
```

Generic Runtime 对宿主手工修改只能报告 `user.takeover`（目标页面元素、页面 revision、事件类型和时间）。AgentCore 暂停并下发重新观察；只有 M3 Adapter 提供稳定语义时，才可将该页面事实准确关联到 `fieldCode`。

`FormSession` 的进入路径不是宿主页面调用。生产环境中 Main Agent 经 AgentCore 的内部服务接口创建任务；SDK 只在用户选定页面后注册和接收任务。Demo 可以用内存 Fixture 预置一条任务来验证该路径，但这个 Fixture 入口不得成为 SDK 或宿主 API。

## 6. 协作 UI 与可见性

- **Web：** 浮动入口默认收起；点击后打开右侧侧栏。Hover 可以显示最近几条动作摘要，但点击才进入完整侧栏。
- **App/H5：** 默认只显示不遮挡表单的入口；点击后从底部展开面板。移动端不使用 hover 交互。
- **活动流：** 展示「正在识别费用明细」「已填写报销标题」「需要确认所属项目」「用户已接管页面」等可验证事实，绝不展示 Chain of Thought。
- **候选：** 至多 4 个简单候选使用卡片快捷选择；更多候选或需表单上下文时，面板高亮并滚动到原生字段，由用户使用原生组件完成选择。
- **AI 标记：** 仅在写后重新观察确认成功时展示。M2b 只记录 AI/用户的操作归属和离散状态；百分比置信度、来源解释与标准表单的细粒度可解释性留给 I2。

## 7. 用户接管

SDK 在捕获阶段监听 `input` 与 `change`。由 SDK 正在执行的动作在短动作窗口内归因为 AI；窗口之外的可信用户事件归因为用户。`event.isTrusted` 是辅助证据，不单独决定归因。

一旦接管：

1. SDK 递增 `pageRevision` 并停止发送下一条动作结果后的继续请求。
2. SDK 上报 `user.takeover`，附带页面元素事实但不附带臆测 `fieldCode`。
3. AgentCore 将 task 置为 `paused`，下发暂停与活动状态，同时保留当前 Active page 绑定。
4. 用户可以继续人工填写；明确选择恢复后，SDK 发送 `task.resume`，AgentCore 才从最新观察重新建立页面事实。Generic Runtime 没有 Adapter 的字段语义时，恢复仅完成重新观察并保持等待用户，不能自动下发新的写操作；M3 Adapter 证明稳定映射后，才讨论安全的重新规划。

M2 不做反向监听页面差异、自动回填或冲突合并。用户优先是安全边界，而不是需要“修复”的异常。

## 8. 安全与失败处理

| 情况 | 行为 |
| --- | --- |
| Token、Origin、协议或会话归属不合法 | 拒绝 WebSocket 或消息，不创建 Active page。 |
| 没有 Active page | AgentCore 保持等待，不下发页面动作。 |
| 用户未接收任务 | 只允许展示任务摘要，不下发会话或工具请求。 |
| 工具超时/SDK 断线 | 中止在途工具、暂停任务，要求重新注册和观察。 |
| `stale` | AgentCore 重新观察后才重新规划。 |
| `failed` | AgentCore 根据最新 Observation 重新规划或请求用户。 |
| `uncertain` | 暂停，绝不自动重试。 |
| `blocked` | 展示安全边界，不尝试变通。 |
| 用户接管 | 立即暂停、不覆盖；仅在用户明确 `task.resume` 后重新观察。 |

M2 的 Demo 不做生产权限、租户隔离、断线恢复、审计后台、跨文档/跨路由执行或自动提交。这些不是“以后顺手加上”的配置项，必须由真实 M3/M4 失败和生产需求触发。

## 9. 与 Page Agent 的取舍

Page Agent 书签/IIFE 模式把 LLM、ReAct Loop、`PageController` 和 Panel 都放在页面内；其 Extension/MCP 通过本地 Hub 传递粗粒度 `execute/stop`。我们只借鉴“在当前 DOM 环境执行页面操作”的事实。

我们不复用其浏览器内 LLM/API Key 与本地 Hub 模型，原因是 `FormSession`、业务数据、权限和执行状态必须受 AgentCore 管控。我们的 WebSocket 协议也比其粗粒度任务协议多出任务接收、canonical Session 补丁和用户接管，但仅增加本设计列出的消息。

## 10. 里程碑验收

### M2a

- **自动验收完成。** 正式 `<script>` 和书签动态注入启动同一 IIFE Runtime。
- 默认宿主页不含 SDK import、业务 bridge、`postMessage` 工具转发或会话回写代码；M1 桥隔离在 `/harness`。
- SDK 只在用户明确启动后注册 Active page；任务经 `task.offered → task.accepted` 才执行。
- AgentCore 经 WebSocket 串行下发 `observe/execute`，SDK 回传类型受校验的结果。
- 指定页面工具的提交动作仍被 SDK 拦截。

### M2b

- **自动验收完成。** Web 侧栏和 H5 底部面板由 SDK Shadow DOM 注入，无宿主组件改造。
- 简单候选快捷确认、复杂候选表单内引导、可验证活动流均可用。
- AgentCore 是唯一 Session 写入者；SDK 候选只上报用户意图，后续执行使用 AgentCore 的 `session.patch` 后 canonical 值。
- 用户手改立即暂停，且恢复前经过重新观察；Generic Runtime 随后保持 `waiting_user`，不会恢复旧写操作或覆盖手改。
- 不出现原始思维链、语音、Adapter 业务逻辑或自动最终提交；本期未进行真实模型手工验收。
