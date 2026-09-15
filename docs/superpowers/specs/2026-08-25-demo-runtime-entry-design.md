# Demo Runtime 直接验收入口设计

- 日期：2026-08-25
- 状态：已实现并通过自动验收
- 关联：M2a 零侵入 SDK Runtime、M2b 协作交互

## 1. 问题

当前默认路由 `/` 有意只渲染宿主费用表单，不加载 SDK；这是零侵入宿主的正确基线，但它不能直接演示 M2 Runtime。书签示例还要求用户手工获得 `bootstrapToken`，而 Demo 没有 Token 签发入口，导致验收者无法完成「打开页面 → 注入 SDK → 开始协作」的闭环。

## 2. 决策与范围

本期增加一个只面向本地 Demo 的免鉴权运行模式和一个已注入 SDK 的验收路由。

- `DEMO_RUNTIME_AUTH=disabled` 时，AgentCore 仅接受来自配置的 `MAYCUR_ALLOWED_ORIGIN` 的 Runtime WebSocket，不校验 `token` query 参数。
- 缺省或其他任何 `DEMO_RUNTIME_AUTH` 值时，沿用现有强制 Token 校验；没有至少 32 字节的 `MAYCUR_RUNTIME_BOOTSTRAP_TOKEN` 仍返回 `401`。生产与常规测试不因本期变弱。
- `/runtime` 是 Demo 验收页。它渲染同一份 `ExpenseForm`，通过动态插入 `ai-page-runtime.iife.js` 并调用 `window.MaycurAiPageRuntime.init()` 来加载 SDK；它不直接 import Runtime 源码，不创建 iframe 或宿主工具桥。
- `/` 保持纯宿主，`/harness` 保持 M1 回归入口。
- 书签模式继续加载与 `/runtime` 完全相同的 IIFE；在 Demo 免鉴权模式中不传 `bootstrapToken`，在正式模式中仍传短期 Token。

本期不做 ADP 登录态集成、Token 签发 API、书签管理 UI、生产凭据存储或新的认证框架。

## 3. 方案对比

| 方案 | 做法 | 结论 |
| --- | --- | --- |
| A：Demo 显式免鉴权 + `/runtime` | 由环境变量显式放宽本机 Demo 的 Runtime 握手，验收页动态注入既有 IIFE。 | 采用。闭合验收路径且改动最小。 |
| B：开发 Token 签发 API | 新建 HTTP 接口向书签或验收页发放 Token。 | 不采用。会引入无真实登录态的伪鉴权与额外接口。 |
| C：把固定 Token 写入前端/书签 | 前端常量或书签包含 Token。 | 不采用。会错误示范生产安全边界，且仍需要手工复制。 |

## 4. 架构与交互

```text
浏览器打开 /runtime
  → RuntimeDemoPage 渲染 ExpenseForm
  → 动态加载 /dist/ai-page-runtime.iife.js
  → MaycurAiPageRuntime.init({ gatewayUrl })
  → SDK 注入 Shadow DOM 侧栏，显示「开始协作」
  → 用户点击后 WebSocket /runtime
  → AgentCore（DEMO_RUNTIME_AUTH=disabled）仅校验 Origin
  → task.offered → 用户接收 → 同页 DOM 操作
```

`/runtime` 与书签的共同点是「外部 IIFE 动态注入后在同一个 `document` 中操作宿主 DOM」；不同点仅是加载触发方式。SDK 不知道或分支判断 Demo 鉴权策略，认证决定留在 AgentCore 握手边界。

## 5. 接口与配置

### AgentCore

新增一个很小的认证策略判断：

```ts
const isDemoRuntimeAuthDisabled = process.env.DEMO_RUNTIME_AUTH === 'disabled'
const runtimeAuthorized = isDemoRuntimeAuthDisabled
  || (token !== null && validateBootstrapToken(token))
```

握手仍必须先满足：

```ts
request.headers.origin === allowedOrigin
url.pathname === '/runtime'
```

`DEMO_RUNTIME_AUTH=disabled` 是唯一允许 Token 为空的情况；测试可用 `AgentServerOptions.validateBootstrapToken` 覆盖既有生产式校验。

### SDK 初始化

将 `RuntimeInit.bootstrapToken` 改为可选。`RuntimeClient` 仅在值存在时向 WebSocket URL 添加 `token` 参数。现有携带 Token 的调用保持不变。

### `/runtime` 页面

开发服务器增加 `/runtime → /runtime.html` 路由，并新增 `runtime.html` 与 `src/web/runtime-demo.tsx`。页面只负责：

1. 渲染现有 `ExpenseForm`；
2. 根据当前 origin 计算 `ws://` 或 `wss://` Gateway URL；
3. 动态插入 `/dist/ai-page-runtime.iife.js`；
4. IIFE 可用后调用 `init({ gatewayUrl })`；
5. 卸载时调用返回的 `destroy()`。

页面不显示或存储 Token，不访问 `FormSession`，不拥有任何 DOM 执行逻辑。加载失败时显示可读的 Demo 错误信息，避免静默缺少协作 Panel。

## 6. 验收条件

1. 未配置 `DEMO_RUNTIME_AUTH=disabled` 时，无 Token Runtime 握手仍被服务器拒绝为 `401`。
2. 明确配置 `DEMO_RUNTIME_AUTH=disabled` 且 Origin 正确时，无 Token Runtime 可完成 `task.offered → accepted → ready_for_submit`。
3. 即使 Demo 模式开启，错误 Origin 仍被拒绝为 `403`。
4. `/` 不产生 `[data-maycur-ai-runtime]`，继续是纯宿主。
5. `/runtime` 自动注入唯一一个 `[data-maycur-ai-runtime]`，桌面端出现 Shadow DOM 内的「开始协作」侧栏，并能跑通已有 Fixture 的主表与 Modal 明细，不提交表单。
6. `/harness` 的 M1 模型/脚本回归不受影响。
7. README 明确区分本地免鉴权演示和生产短期 Token 契约，并给出 `/runtime`、`/`、`/harness` 三个入口。

## 7. 风险与边界

免鉴权只能在显式环境变量打开且 `allowedOrigin` 受限时使用；它不能以 `NODE_ENV=development` 自动启用，避免环境误配时悄悄放松认证。它不适用于真实客户页面、共享测试环境或生产环境。

这仍不是 Maycur Adapter 验证：页面使用的是既有 Demo 表单和 Generic Runtime，不增加字段映射、真实系统登录或业务提交能力。
