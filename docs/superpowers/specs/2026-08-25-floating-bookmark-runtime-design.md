# 浮动书签 Runtime 与执行设置设计

- 日期：2026-08-25
- 状态：已实现并通过自动验收
- 取代：M2b 当前“桌面常驻侧栏 / 移动底部抽屉”的默认呈现

## 1. 问题与结论

当前 `/runtime` 虽然动态加载 IIFE，但加载后立即显示一个从页面顶部到底部的 `aside`。它证明了同 document 注入，却在视觉和行为上像宿主自带的页面功能：没有书签入口的“按需出现”，也没有 page-agent / Clicky 式悬浮交互。

同一时期，M1 Harness 中的「脚本 / Agent、模型、是否思考」被错误地留在 iframe 调试面板，M2 SDK Runtime 没有向 AgentCore 传递这些已选择的执行参数。SDK 不应运行 LLM，但它可以、也应当呈现执行设置并把用户选择交给 AgentCore。

结论：SDK 默认只呈现一个独立悬浮启动器；用户主动展开浮框后选择执行设置，再点击开始协作。所有模型推理仍只在 AgentCore 执行。

## 2. 范围与非目标

### 本期范围

1. **书签是一等入口**：书签的唯一动作是将既有 `ai-page-runtime.iife.js` 注入当前 document 并调用 `init()`；它不创建 iframe，不改写宿主 React/Vue 状态，也不自动开始任务。
2. **浮动 UI**：SDK 在一个既有 Shadow DOM root 内渲染收起启动器和展开浮框，不占用宿主布局。
3. **执行设置**：浮框在建立执行通道前让用户选择严格互斥的执行分支。`scripted` 必须显式填写完整 `FormSession JSON`，不显示任务描述、模型或思考；`agent` 必须填写自然语言任务描述，并选择 `deepseek-v4-pro | deepseek-v4-flash` 与 `thinking: boolean`，不显示 `FormSession` 输入。设置随 `page.register` 只读上送至 AgentCore。
4. **AgentCore 透传**：AgentCore 用经协议校验的设置创建本次 Runtime 任务，并在 `task.offered` 前确定执行方式。SDK 只显示已经选择的设置和 AgentCore 返回的可验证活动，不展示模型原始思维链。
5. **Demo 入口**：`/runtime` 是“本地 Demo 已执行书签”的快捷页，自动执行与书签相同的动态 IIFE 注入；真实书签仍由浏览器书签条触发。

### 非目标

- SDK 内调用模型、保存模型 Key、读取宿主 Cookie，或自行决定 Agent 行为；
- 新建第二份 Runtime、iframe、宿主业务回调或 FormSession 写入入口；
- 生产 Token 签发与 ADP 登录态集成；
- 语音输入、Adapter 字段语义与真实 Maycur 页面适配。

## 3. 交互模型

### 3.1 Web

```text
书签点击 / 正式 <script> / Demo /runtime
  → SDK 在 Shadow DOM 建立右下角圆形「AI」启动器（收起态）
  → 用户点击启动器
  → 右下角上方展开 360px 宽浮框；不挤压、重排或覆盖宿主表单布局
  → 用户填写当前执行分支所需输入，点击「开始协作」
  → SDK 建立 WebSocket，发送 sdk.hello + page.register(executionOptions)
  → AgentCore 校验、按该设置生成 task.offered
  → 用户点击「接收并执行」
  → AgentCore 下发 observe / execute；浮框显示活动、候选和接管状态
```

浮框有两种可见状态：

| 状态 | 可见元素 | 行为 |
| --- | --- | --- |
| 收起 | 固定右下角的圆形启动器；任务运行时带状态点 | 点击打开；不建立 WebSocket。 |
| 展开 | 固定于启动器上方的独立浮框，带关闭按钮、执行设置或协作内容 | 关闭仅收起 UI，不停止已运行任务；再次打开显示当前活动与状态。 |

首次展开、尚未开始时显示执行设置和「开始协作」。默认 `scripted` 显示必填 `FormSession JSON`；切到 `agent` 后仅显示必填任务描述、模型和思考。开始后设置锁定为本次任务的只读摘要，避免页面执行中切换模式或 Agent 参数。`task.failed` / 显式任务完成后恢复可编辑设置；此前选择保留在 SDK 内存中，但不写 `localStorage`。

本期 Web 浮框可固定于右下角，不做拖拽、吸边、跨标签同步或多窗口所有权。

### 3.2 H5/App

本期只实现 Web 浮框。SDK 的状态模型保持与 H5 兼容：后续 H5 以同一 Shadow DOM root 将收起启动器展开为底部抽屉，复用执行设置、活动流和协议，不重用 Web CSS。

## 4. 书签与 Demo 的关系

真实本地 Demo 书签使用如下行为（开发免 Token 时）：

```js
javascript:(()=>{const load=()=>window.MaycurAiPageRuntime.init({gatewayUrl:'ws://127.0.0.1:8001/runtime'});if(window.MaycurAiPageRuntime)return load();const s=document.createElement('script');s.src='http://127.0.0.1:5175/dist/ai-page-runtime.iife.js?t='+Date.now();s.onload=load;document.body.append(s)})()
```

它与 `/runtime` 的共同点是：动态加载相同 IIFE、调用相同 `init()`、最终只显示收起的启动器。区别仅是触发源：书签来自用户点击，`/runtime` 来自 Demo 页面脚本。生产书签先经 ADP 获得短期 Token，再把它仅以内存变量传给 `init()`；SDK 当前 WebSocket query transport 必须由网关和日志脱敏。

## 5. 协议与职责

新增严格的 Runtime 执行设置消息片段：

```ts
type RuntimeExecutionOptions =
  | {
      mode: 'scripted'
      formSession: FormSession
    }
  | {
      mode: 'agent'
      model: 'deepseek-v4-pro' | 'deepseek-v4-flash'
      thinking: boolean
      taskInput: string
    }

type PageRegister = {
  type: 'page.register'
  pageId: string
  execution: RuntimeExecutionOptions
}
```

- SDK 仅在用户点击浮框内的「开始协作」后创建 `RuntimeClient`，随后发送 `sdk.hello` 和该 `page.register`；它只收集并上送用户输入，不发送模型提示词、工具循环，也不调用 LLM。
- AgentCore 用严格 discriminated-union schema 校验 `execution`，然后创建对应运行。`scripted` 不接受 `taskInput`、模型或思考，且必须使用消息中显式提供的 `formSession`；`agent` 不接受 `formSession`，且必须有长度不超过 2,000 字符的 `taskInput`、模型和思考。多余字段、未知模型、无效模式或无效输入必须以 `page.rejected` 返回，且不创建任务。
- Server 在 `page.register` 处理阶段从消息获取选项；脚本模式不做 Fixture 静默兜底。为让当前 Demo 的 AgentCore 循环可运行，Agent 分支内部仍可临时使用 Fixture `FormSession`，但这不是生产上的会话来源，也不能反向暴露为 SDK 输入。
- `task.offered` 语义不变；用户仍需第二次点击「接收并执行」才能授予实际 DOM 写入。
- M1 Harness 保持自己的调试控件和 HTTP/SSE 协议，不与 M2 浮框共享组件；两者可共享 `RunOptions` 枚举和服务端模型校验。

## 6. UI 模块边界

`CollaborationOverlay` 拆为内部但紧邻的职责：

1. `FloatingLauncher`：只管理收起/展开、可访问名称、运行状态点；
2. `ExecutionSettings`：只管理内存态 `RuntimeExecutionOptions`、表单控件和开始回调；
3. 既有协作内容：任务摘要、接收、活动、候选和接管。

三者由 `CollaborationOverlay` 组合在同一个 Shadow DOM root；不导出给宿主，不引入 UI 框架或状态库。样式可内联或由同一 ShadowRoot 的 `<style>` 提供，但必须包含不透明背景、边框/阴影、键盘焦点可见性和手机安全区预留。

## 7. 验收条件

1. 对 `/` 或任意动态注入书签，成功 `init()` 后只存在一个收起的 `[data-maycur-ai-runtime]` 启动器；默认没有侧栏宽度、宿主布局变化或 WebSocket 连接。
2. 点击启动器后出现独立浮框；再次关闭只收起，任务若已经运行仍继续且启动器显示运行状态。
3. 浮框默认显示脚本模式和必填 `FormSession JSON`；切换到 Agent 后只显示必填任务描述、`deepseek-v4-pro | deepseek-v4-flash` 和思考开关。
4. 点击「开始协作」后，`page.register` 包含经严格 schema 验证的互斥 `execution`。脚本分支使用显式 `formSession`，Agent 分支使用任务描述、模型和思考；后者的 AgentCore 运行参数与上送值一致。
5. `task.offered`、接收执行、候选确认、活动流、用户接管和最终“由用户提交”边界继续成立；活动流不泄露原始思维链。
6. 无效 execution payload 被拒绝、没有任务/DOM 操作；既有 M1 Harness 模式切换不回归。
7. `/runtime` 的自动 IIFE 注入与手工书签注入都通过同一 E2E 流程；文档给出可复制的本地书签与生产安全差异。

## 8. 风险与取舍

- 将执行设置置于 SDK 不等于 SDK 有 LLM：SDK 只收集和上送当前分支的用户输入；模型 API Key、调用和思维链仍只在 AgentCore。
- 浮框关闭后仍执行可以满足“少干扰页面”的目标，但启动器必须显式显示任务中状态，避免用户误认为已经停止。
- 本期仅允许两种已验证模型，避免让 SDK 成为任意模型配置面板；后续模型注册表应属于 AgentCore 能力声明，而不是 SDK 静态枚举。
